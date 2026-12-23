import {
  HalfFloatType, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, Vector2, Vector3, WebGLRenderTarget,
  type MeshStandardMaterial, type Object3D, type Scene, type WebGLRenderer,
} from 'three';

/**
 * A true mirror image of the scene, blended into glossy parts of a floor at y = 0.
 * Rougher spots read a blurrier copy, so puddles are sharp and scuffed vinyl is hazy.
 */
export class FloorReflection {
  enabled = false;
  private readonly target = new WebGLRenderTarget(2, 2, {
    type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, samples: 0,
  });
  private readonly camera = new PerspectiveCamera();
  private readonly matrix = new Matrix4();
  private readonly uniforms = {
    tMirror: { value: this.target.texture },
    uMirrorMatrix: { value: this.matrix },
    uMirrorStrength: { value: 0 },
  };
  private readonly size = new Vector2();
  private readonly forward = new Vector3();
  private readonly up = new Vector3();
  private readonly floors: Object3D[] = [];

  patch(material: MeshStandardMaterial): void {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uMirrorMatrix;\nvarying vec4 vMirror;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMirror = uMirrorMatrix * modelMatrix * vec4(transformed, 1.0);');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform sampler2D tMirror;\nuniform float uMirrorStrength;\nvarying vec4 vMirror;',
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
          if (uMirrorStrength > 0.0) {
            vec3 bump = normal - nonPerturbedNormal;
            vec2 mirrorUv = vMirror.xy / vMirror.w + bump.xy * 0.045;
            float gloss = 1.0 - smoothstep(0.08, 0.62, roughnessFactor);
            float grazing = pow(1.0 - saturate(dot(normalize(vViewPosition), nonPerturbedNormal)), 3.0);
            vec3 mirror = textureLod(tMirror, mirrorUv, roughnessFactor * 6.5).rgb;
            outgoingLight += min(mirror, vec3(4.0)) * gloss * mix(0.07, 0.75, grazing) * uMirrorStrength;
          }
          #include <opaque_fragment>`,
        );
    };
    material.customProgramCacheKey = () => 'floor-reflection';
  }

  /** The floor itself must not appear in its own mirror image. */
  addFloor(mesh: Object3D): void {
    this.floors.push(mesh);
  }

  render(renderer: WebGLRenderer, scene: Scene, view: PerspectiveCamera): void {
    this.uniforms.uMirrorStrength.value = this.enabled ? 1 : 0;
    if (!this.enabled) return;
    renderer.getDrawingBufferSize(this.size);
    const width = Math.max(2, this.size.x >> 1);
    const height = Math.max(2, this.size.y >> 1);
    if (width !== this.target.width || height !== this.target.height) this.target.setSize(width, height);

    const { camera } = this;
    view.getWorldDirection(this.forward);
    this.up.set(0, 1, 0).applyQuaternion(view.quaternion);
    camera.position.set(view.position.x, -view.position.y, view.position.z);
    camera.up.set(this.up.x, -this.up.y, this.up.z).negate();
    camera.lookAt(view.position.x + this.forward.x, -view.position.y - this.forward.y, view.position.z + this.forward.z);
    camera.projectionMatrix.copy(view.projectionMatrix);
    camera.projectionMatrixInverse.copy(view.projectionMatrixInverse);
    camera.updateMatrixWorld();
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.matrix.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);

    const { autoUpdate } = renderer.shadowMap;
    const previous = renderer.getRenderTarget();
    for (const floor of this.floors) floor.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(previous);
    renderer.shadowMap.autoUpdate = autoUpdate;
    for (const floor of this.floors) floor.visible = true;
  }

  dispose(): void {
    this.target.dispose();
  }
}
