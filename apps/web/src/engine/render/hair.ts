import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector2, Vector3,
  type Bone, type Object3D, type WebGLRenderer,
} from 'three';
import { createRandom, lerp } from '../core/math';

/** What the model file says about somebody's hair: the locks it grows in. Written by tools/build-characters.mjs. */
interface HairData {
  /** Points in each lock. */
  counts: number[];
  /** Base64 of STRIDE bytes per point: position, half the width of the lock, outward direction, weight of head and neck. */
  data: string;
  /** Colour in sRGB, and how much single hairs differ from it. */
  tone: [number, number, number];
  mixed: number;
  /** Share of the usual number of hairs. */
  thick: number;
}
const STRIDE = 14;
const POSITION = 1 / 16384;
const ACROSS = 0.02 / 127;
/** Metres. Thicker than a real hair, because a screen is coarser than an eye. */
const RADIUS = 0.00016;

/** Pixels in the height of the picture being drawn; keeps distant hairs from falling between pixels. */
const picture = { value: 1080 };
const size = new Vector2();
export function measure(renderer: WebGLRenderer): void {
  picture.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
}

/**
 * Light on hair (after Kajiya and Kay, with the two highlights of Marschner): it runs across the strands,
 * a sharp one from the surface and a coloured one, further towards the tip, from inside.
 */
const LIGHT = /* glsl */ `
vec3 hairAlong; float hairSeed; float hairShine;
void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 L = directLight.direction; vec3 H = normalize( L + geometryViewDir );
  float jitter = ( hairSeed - 0.5 ) * 0.22;
  float facing = saturate( ( dot( geometryNormal, L ) + 0.3 ) / 1.3 );
  float along = dot( hairAlong, L );
  float sharp = dot( normalize( hairAlong + geometryNormal * ( jitter - 0.07 ) ), H );
  float deep = dot( normalize( hairAlong + geometryNormal * ( jitter + 0.13 ) ), H );
  float first = pow( max( 0.0, 1.0 - sharp * sharp ), 60.0 );
  float second = pow( max( 0.0, 1.0 - deep * deep ), 9.0 );
  vec3 light = directLight.color * facing;
  reflectedLight.directDiffuse += light * sqrt( max( 0.0, 1.0 - along * along ) ) * RECIPROCAL_PI * material.diffuseColor;
  reflectedLight.directSpecular += light * ( vec3( 0.05 ) * first * ( 0.3 + 1.4 * hairSeed * hairSeed ) + ( material.diffuseColor * 0.6 + 0.0015 ) * second ) * hairShine;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`;

/** Flat locks with hairs painted on them: the mass underneath, and all there is on weak devices. */
function lockMaterial(material: MeshStandardMaterial, covered: boolean): void {
  material.alphaToCoverage = true;
  // Under real hairs it is only the dark between them.
  if (covered) {
    material.color.setScalar(0.4);
    material.roughness = 1;
  }
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>${LIGHT}`)
      .replace('#include <lights_physical_fragment>', /* glsl */ `#include <lights_physical_fragment>
        vec2 hairU = dFdx( vMapUv ); vec2 hairV = dFdy( vMapUv );
        vec3 hairT = ( dFdy( vViewPosition ) * hairU.x - dFdx( vViewPosition ) * hairV.x ) * sign( hairU.x * hairV.y - hairU.y * hairV.x );
        hairAlong = normalize( hairT + vec3( 0.0, 1e-7, 0.0 ) );
        hairSeed = fract( sin( floor( vMapUv.x * 220.0 ) * 12.9898 ) * 43758.5453 ); hairShine = ${covered ? '0.0' : '1.0'};`)
      // Its square ends must not show where the real hairs thin out.
      .replace('#include <alphatest_fragment>', `${covered ? 'if ( abs( fract( vMapUv.x * 4.0 ) - 0.5 ) * 2.0 > min( 1.0 - vMapUv.y * 1.25, 0.1 + vMapUv.y * 6.0 ) ) discard;' : ''}\n#include <alphatest_fragment>`);
  };
  material.customProgramCacheKey = () => `locks${covered}`;
}

/** Single hairs. Each is a line that the vertex shader widens to face the eye. */
function strandMaterial(tone: readonly [number, number, number], mixed: number): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ name: 'strands', roughness: 0.85, side: DoubleSide, alphaToCoverage: true, color: new Color().setRGB(tone[0] / 255, tone[1] / 255, tone[2] / 255, 'srgb') });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.picture = picture;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 strandDir; attribute vec4 strand; uniform float picture;
        varying vec3 vAlong; varying vec3 vStrand;`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
        vec3 along = strandDir.xyz;
        #ifdef USE_SKINNING
          along = ( skinMatrix * vec4( along, 0.0 ) ).xyz;
        #endif
        #ifdef USE_INSTANCING
          along = mat3( instanceMatrix ) * along;
        #endif
        vAlong = normalize( normalMatrix * along );`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        float hairWide = ${RADIUS.toFixed(6)} * strand.w * 2.0;
        float hairPixel = 1.1 * -mvPosition.z / ( projectionMatrix[ 1 ][ 1 ] * picture );
        vStrand = vec3( strand.y, strand.z, clamp( hairWide / max( hairPixel, 1e-6 ), 0.12, 1.0 ) );
        mvPosition.xyz += normalize( cross( vAlong, -mvPosition.xyz ) + vec3( 1e-6 ) ) * ( strand.x * 2.0 - 1.0 ) * max( hairWide, hairPixel );
        gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAlong; varying vec3 vStrand;')
      .replace('#include <map_fragment>', `diffuseColor.rgb *= ( 1.0 + ${mixed.toFixed(3)} * ( vStrand.x - 0.5 ) * 2.0 ) * ( 0.25 + 0.95 * vStrand.y );\ndiffuseColor.a = vStrand.z;`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>${LIGHT}`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nhairAlong = normalize( vAlong ); hairSeed = vStrand.x; hairShine = 0.25 + 0.75 * vStrand.y;');
  };
  material.customProgramCacheKey = () => `strands${mixed}`;
  return material;
}

interface Lock { p: Vector3[]; across: Vector3[]; out: Vector3[]; head: number[]; neck: number[] }

function locksOf({ counts, data }: HairData): Lock[] {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  let at = 0;
  return counts.map((count) => {
    const lock: Lock = { p: [], across: [], out: [], head: [], neck: [] };
    for (let i = 0; i < count; i++, at += STRIDE) {
      lock.p.push(new Vector3(view.getInt16(at, true), view.getInt16(at + 2, true), view.getInt16(at + 4, true)).multiplyScalar(POSITION));
      lock.across.push(new Vector3(view.getInt8(at + 6), view.getInt8(at + 7), view.getInt8(at + 8)).multiplyScalar(ACROSS));
      lock.out.push(new Vector3(view.getInt8(at + 9), view.getInt8(at + 10), view.getInt8(at + 11)).normalize());
      lock.head.push(view.getUint8(at + 12));
      lock.neck.push(view.getUint8(at + 13));
    }
    return lock;
  });
}

/** A point on the smooth curve through all points of a lock. */
function curve(points: readonly Vector3[], x: number, out: Vector3): Vector3 {
  const i = Math.min(points.length - 2, Math.floor(x));
  const t = x - i;
  const [a, b, c, d] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(points.length - 1, i + 2)]!];
  const [w0, w1, w2, w3] = [((2 - t) * t - 1) * t, ((3 * t - 5) * t) * t + 2, ((4 - 3 * t) * t + 1) * t, (t - 1) * t * t];
  return out.set(0, 0, 0).addScaledVector(a, w0 / 2).addScaledVector(b, w1 / 2).addScaledVector(c, w2 / 2).addScaledVector(d, w3 / 2);
}
const between = (list: readonly number[], x: number): number => {
  const i = Math.min(list.length - 2, Math.floor(x));
  return lerp(list[i]!, list[i + 1]!, x - i);
};

/** Splits every lock into single hairs that gather towards its tip and wander on the way. */
export function growStrands(hair: HairData, perLock: number, bones: readonly string[]): BufferGeometry {
  const random = createRandom(97);
  const locks = locksOf(hair);
  const each = Math.max(1, Math.round(perLock * hair.thick));
  const steps = locks.map((l) => Math.max(4, Math.min(26, (l.p.length - 1) * 2)));
  const vertices = steps.reduce((sum, s) => sum + (s + 1) * 2, 0) * each;
  const position = new Float32Array(vertices * 3);
  const normal = new Int8Array(vertices * 4);
  const direction = new Int8Array(vertices * 4);
  const strand = new Uint8Array(vertices * 4);
  const skinIndex = new Uint8Array(vertices * 4);
  const skinWeight = new Uint8Array(vertices * 4);
  const index = new Uint32Array(steps.reduce((sum, s) => sum + s * 6, 0) * each);
  const [headBone, neckBone, chestBone] = ['head', 'neck', 'chest'].map((b) => Math.max(0, bones.indexOf(b)));
  const [p, a, n, before, d] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  const line: Vector3[] = Array.from({ length: 27 }, () => new Vector3());
  let [v, f] = [0, 0];
  // One hair of every lock, then the next: any beginning of the list is an even, thinner head of hair.
  for (let k = 0; k < each; k++) locks.forEach((lock, l) => {
    const last = lock.p.length - 1;
    const count = steps[l]!;
    const from = (random() * 2 - 1) * 1.3;
    const to = lerp(from, Math.round(from * 1.2) / 1.5 + (random() - 0.5) * 0.3, 0.7);
    const stray = random() < 0.06;
    const height = random() ** 1.6 * 0.006 + (stray ? 0.004 : 0);
    const loose = (0.0006 + 0.0028 * random() ** 3) * (stray ? 4 : 1);
    const [f1, f2, a1, a2] = [0.5 + random() * 1.3, 0.4 + random(), random() * 6.28, random() * 6.28];
    const end = stray ? 0.45 + 0.5 * random() : 0.74 + 0.26 * Math.sqrt(random());
    const [seed, shade, thick] = [random(), 0.3 + 0.7 * Math.min(1, height / 0.0045) * (0.75 + 0.25 * random()), 0.7 + 0.6 * random()];
    for (let s = 0; s <= count; s++) {
      const t = s / count;
      const x = t * end * last;
      curve(lock.p, x, p);
      curve(lock.across, x, a);
      curve(lock.out, x, n).normalize();
      const free = Math.sqrt(t);
      line[s]!.copy(p).addScaledVector(a, lerp(from, to, t * t * (3 - 2 * t))).addScaledVector(n, height * Math.min(1, t * 5) + loose * free * 0.6 * (1 + Math.sin(x * f2 + a2)));
      const wide = a.length() || 1;
      line[s]!.addScaledVector(a, (loose * free * Math.sin(x * f1 + a1) * 1.6) / wide);
    }
    for (let s = 0; s <= count; s++) {
      const x = (s / count) * end * last;
      before.copy(line[Math.max(0, s - 1)]!);
      d.subVectors(line[Math.min(count, s + 1)]!, before).normalize();
      curve(lock.out, x, n).normalize();
      const [head, neck] = [Math.round(between(lock.head, x)), Math.round(between(lock.neck, x))];
      const taper = Math.min(1, 0.45 + s * 0.3) * (1 - 0.7 * (s / count) ** 4);
      for (let side = 0; side < 2; side++) {
        const o = v + s * 2 + side;
        line[s]!.toArray(position, o * 3);
        normal.set([n.x * 127, n.y * 127, n.z * 127, 0], o * 4);
        direction.set([d.x * 127, d.y * 127, d.z * 127, 0], o * 4);
        strand.set([side * 255, seed * 255, shade * 255, thick * taper * 127], o * 4);
        skinIndex.set([headBone!, neckBone!, chestBone!, 0], o * 4);
        skinWeight.set([head, neck, 255 - head - neck, 0], o * 4);
      }
      if (s < count) {
        const o = v + s * 2;
        index.set([o, o + 1, o + 2, o + 1, o + 3, o + 2], f);
        f += 6;
      }
    }
    v += (count + 1) * 2;
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 4, true));
  geometry.setAttribute('strandDir', new BufferAttribute(direction, 4, true));
  geometry.setAttribute('strand', new BufferAttribute(strand, 4, true));
  geometry.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4, true));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}

/** Gives a freshly loaded person, still standing as it was bound, its hair. */
export function addHair(person: Object3D, perLock: number): void {
  const near = person.getObjectByName('near');
  const locks = new Set<MeshStandardMaterial>();
  person.traverse((o) => { if (o instanceof SkinnedMesh && (o.material as MeshStandardMaterial).name === 'hair') locks.add(o.material as MeshStandardMaterial); });
  const hair = near?.userData.hair as HairData | undefined;
  for (const material of locks) lockMaterial(material, hair !== undefined && perLock > 0);
  // Every copy of the person would carry this along.
  if (near) delete near.userData.hair;
  if (!near || !hair || perLock <= 0) return;
  const bones: Bone[] = [];
  person.updateMatrixWorld(true);
  person.traverse((o) => { if ((o as Bone).isBone) bones.push(o as Bone); });
  const mesh = new SkinnedMesh(growStrands(hair, perLock, bones.map((b) => b.name)), strandMaterial(hair.tone, hair.mixed));
  mesh.name = 'strands';
  near.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  mesh.onBeforeRender = measure;
}
