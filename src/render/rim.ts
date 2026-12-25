import type { MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';
/** A soft light round the outline, so everyone stands out from the background like a toy under a lamp. */
export function rim<T extends MeshStandardMaterial>(mat: T, more?: (s: WebGLProgramParametersWithUniforms) => void, strength = 0.45): T {
  mat.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1.0, 0.72, 0.5) * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0) * ${strength.toFixed(2)};`);
    more?.(s);
  };
  if (more) mat.customProgramCacheKey = () => 'rim+' + strength + more.toString().length;
  return mat;
}
