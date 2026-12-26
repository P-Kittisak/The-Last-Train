import { ShaderChunk } from 'three';

/** Share of a lamp's light that every metre of stale air throws towards the eye. */
const DENSITY = 0.034;
const MARK = '// lamp haze';

/**
 * Air that catches the light of every point light: the exact sum of what a view ray gathers
 * from a lamp up to the surface it hits. Needs no extra pass, so phones get it too.
 * Only indoors: the title screen has a moon, a directional light, and keeps its own look.
 */
const HAZE = /* glsl */ `
#if defined( STANDARD ) && defined( USE_FOG ) && NUM_POINT_LIGHTS > 0 && NUM_DIR_LIGHTS == 0
${MARK}
{
  float hazeReach = length( vViewPosition );
  vec3 hazeRay = - vViewPosition / hazeReach;
  vec3 haze = vec3( 0.0 );
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
    {
      vec3 toLamp = pointLights[ i ].position;
      float along = dot( toLamp, hazeRay );
      float aside = max( 0.14, sqrt( max( 0.0, dot( toLamp, toLamp ) - along * along ) ) );
      haze += pointLights[ i ].color * ( atan( ( hazeReach - along ) / aside ) + atan( along / aside ) ) / aside;
    }
  }
  #pragma unroll_loop_end
  // Seen through thin glass the air in front of it is just as thick.
  outgoingLight += haze * ${(DENSITY / (4 * Math.PI)).toFixed(6)} / max( diffuseColor.a, 0.25 );
}
#endif
`;

const SHADE = 'RE_Direct( directLight, geometryPosition';
const LIT = 'if ( directLight.visible && directLight.color.r + directLight.color.g + directLight.color.b > 0.0 ) ';

/**
 * three.js shades every light in full at every pixel, also where it does not reach or is in shadow.
 * On this train that is most of them. The picture stays the same.
 */
export function skipUnlit(): void {
  if (!ShaderChunk.lights_fragment_begin.includes(LIT)) ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replaceAll(SHADE, LIT + SHADE);
}

/** Teaches every lit, fogged material about haze. Call before anything is compiled. */
export function installHaze(): void {
  if (!ShaderChunk.opaque_fragment.includes(MARK)) ShaderChunk.opaque_fragment = HAZE + ShaderChunk.opaque_fragment;
}
