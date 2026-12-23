import type { InputMode } from '../input/types';

export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityProfile {
  tier: QualityTier;
  maxPixelRatio: number;
  /** Bloom, grain and lens effects. Without them the UI adds a plain CSS vignette. */
  postProcessing: boolean;
  /** Multisampling of the post-processing buffer. */
  samples: number;
  shadows: boolean;
  /** Soft contact shadows in corners. */
  ambientOcclusion: boolean;
  /** Mirror image in the wet floor. */
  reflections: boolean;
  /** Largest surface picture sent to the graphics card. */
  textureSize: number;
  /** Single hairs drawn for each lock. Without any, hair is painted on. */
  strands: number;
  /** Real point lights shared by all lamps on the train. */
  lampLights: number;
}

export const QUALITY: Readonly<Record<QualityTier, QualityProfile>> = {
  low: { tier: 'low', maxPixelRatio: 1, postProcessing: false, samples: 0, shadows: false, ambientOcclusion: false, reflections: false, textureSize: 512, strands: 3, lampLights: 2 },
  medium: { tier: 'medium', maxPixelRatio: 1.5, postProcessing: false, samples: 0, shadows: false, ambientOcclusion: false, reflections: true, textureSize: 512, strands: 4, lampLights: 3 },
  high: { tier: 'high', maxPixelRatio: 2, postProcessing: true, samples: 4, shadows: true, ambientOcclusion: true, reflections: true, textureSize: 1024, strands: 14, lampLights: 5 },
};

export interface DeviceHints {
  mode: InputMode;
  gpu: string;
  cores: number;
  /** GB, where the browser reports it. */
  memory: number | undefined;
}

export function chooseTier({ mode, gpu, cores, memory }: DeviceHints): QualityTier {
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return 'low';
  if (mode === 'touch') return cores >= 6 && (memory ?? 4) >= 4 ? 'medium' : 'low';
  if (/intel/i.test(gpu) && !/arc/i.test(gpu)) return 'medium';
  return cores >= 4 ? 'high' : 'medium';
}
