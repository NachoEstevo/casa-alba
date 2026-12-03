import * as THREE from 'three';

/**
 * Patches any MeshStandardMaterial / MeshPhysicalMaterial with a world/local
 * organic fBM dissolve effect and champagne-gold glowing transition rim.
 * Used for furniture swap materialization and Dollhouse roof cutaway.
 */
export function patchDissolveMaterial(mat, { yMin = 0.0, yMax = 1.6, rimColor = '#f4d396' } = {}) {
  if (!mat || mat.userData.dissolveUniforms) return mat?.userData?.dissolveUniforms;

  const uniforms = {
    uDissolve: { value: 0.0 }, // 0 = solid, 1 = fully dissolved
    uDissolveYMin: { value: yMin },
    uDissolveYMax: { value: Math.max(yMin + 0.1, yMax) },
    uDissolveInvert: { value: 0.0 }, // 0 = dissolve top-down or bottom-up smoothly
    uDissolveRimColor: { value: new THREE.Color(rimColor) },
  };

  mat.userData.dissolveUniforms = uniforms;
  const prevCache = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () => `${prevCache}|aura-dissolve-v1`;

  const prevCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vDissolveLocalPos;
varying vec3 vDissolveWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vDissolveLocalPos = transformed;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 dwPos = modelMatrix * vec4( transformed, 1.0 );
vDissolveWorldPos = dwPos.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vDissolveLocalPos;
varying vec3 vDissolveWorldPos;
uniform float uDissolve;
uniform float uDissolveYMin;
uniform float uDissolveYMax;
uniform float uDissolveInvert;
uniform vec3 uDissolveRimColor;

float dHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float dNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dHash(i + vec3(0,0,0)), dHash(i + vec3(1,0,0)), f.x),
        mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x),
        mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
float dRim = 0.0;
if (uDissolve > 0.001) {
  float hNorm = clamp((vDissolveLocalPos.y - uDissolveYMin) / (uDissolveYMax - uDissolveYMin), 0.0, 1.0);
  if (uDissolveInvert > 0.5) hNorm = 1.0 - hNorm;
  float n = dNoise(vDissolveWorldPos * 3.8) * 0.55 + dNoise(vDissolveWorldPos * 9.5) * 0.25;
  float field = mix(hNorm, n, 0.42);
  float cutoff = uDissolve * 1.14 - 0.06;
  if (field < cutoff) discard;
  dRim = smoothstep(0.085, 0.0, field - cutoff) * smoothstep(0.0, 0.05, uDissolve) * (1.0 - smoothstep(0.92, 1.0, uDissolve));
}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += uDissolveRimColor * dRim * 2.5;`
      );
  };

  mat.needsUpdate = true;
  return uniforms;
}
