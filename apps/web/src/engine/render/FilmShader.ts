/** Lens and film look: slight colour fringing, soft vignette, moving grain. */
export const FilmShader = {
  name: 'FilmShader',
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uMind: { value: 1 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uMind;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      // A failing mind bends the picture, splits its colours and drains it.
      float lost = clamp((0.62 - uMind) / 0.62, 0.0, 1.0);
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);
      vec2 uv = vUv + lost * 0.007 * vec2(sin(vUv.y * 11.0 + uTime * 1.3), cos(vUv.x * 9.0 + uTime * 1.1));
      float pulse = 0.5 + 0.5 * sin(uTime * 6.4);
      vec2 shift = centered * (r2 * 0.012 + lost * (0.008 + 0.006 * pulse));
      vec3 color = vec3(
        texture2D(tDiffuse, uv - shift).r,
        texture2D(tDiffuse, uv).g,
        texture2D(tDiffuse, uv + shift).b);
      color = mix(color, vec3(dot(color, vec3(0.3, 0.59, 0.11))), lost * 0.65);
      color *= 1.0 - smoothstep(0.12 - lost * 0.1, 0.62 - lost * 0.26, r2) * (0.75 + lost * 0.2);
      float grain = hash(gl_FragCoord.xy + fract(uTime) * 517.0) - 0.5;
      color += grain * (0.035 + lost * 0.07) * (1.0 - dot(color, vec3(0.33)) * 0.6);
      gl_FragColor = vec4(color, 1.0);
    }`,
};
