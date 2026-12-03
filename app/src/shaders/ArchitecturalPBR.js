import * as THREE from 'three';

const NOISE_GLSL = /* glsl */ `
float auraHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float auraNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(auraHash(i + vec3(0,0,0)), auraHash(i + vec3(1,0,0)), f.x),
        mix(auraHash(i + vec3(0,1,0)), auraHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(auraHash(i + vec3(0,0,1)), auraHash(i + vec3(1,0,1)), f.x),
        mix(auraHash(i + vec3(0,1,1)), auraHash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float auraFbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * auraNoise(p);
    p = p * 2.03 + vec3(13.1, 7.7, 5.3);
    a *= 0.5;
  }
  return v;
}

mat3 auraGetTangentFrame(vec3 eye_pos, vec3 surf_norm, vec2 uv) {
  vec3 q0 = dFdx(eye_pos);
  vec3 q1 = dFdy(eye_pos);
  vec2 st0 = dFdx(uv);
  vec2 st1 = dFdy(uv);
  vec3 N = surf_norm;
  vec3 q1perp = cross(q1, N);
  vec3 q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float scale = (det == 0.0) ? 0.0 : inversesqrt(det);
  return mat3(T * scale, B * scale, N);
}

vec3 auraDecodeRGBM(vec4 c) {
  return c.rgb * (c.a * 8.0);
}

void auraEvalTiles(
  vec3 wp,
  vec3 wn,
  vec4 tileP,
  vec4 reliefP,
  out vec2 uvShift,
  out float albVar,
  out float rghVar,
  out float cavMask,
  out vec3 slopeWorld,
  out float detailFade
) {
  uvShift = vec2(0.0);
  albVar = 1.0;
  rghVar = 0.0;
  cavMask = 1.0;
  slopeWorld = vec3(0.0);

  vec3 an = abs(wn);
  vec2 p;
  vec3 tU;
  vec3 tV;
  if (an.y >= an.x && an.y >= an.z) {
    p = wp.xz;
    tU = vec3(1.0, 0.0, 0.0);
    tV = vec3(0.0, 0.0, 1.0);
  } else if (an.x >= an.y && an.x >= an.z) {
    p = wp.zy;
    tU = vec3(0.0, 0.0, 1.0);
    tV = vec3(0.0, 1.0, 0.0);
  } else {
    p = wp.xy;
    tU = vec3(1.0, 0.0, 0.0);
    tV = vec3(0.0, 1.0, 0.0);
  }

  float distCam = length(cameraPosition - wp);
  detailFade = 1.0 - smoothstep(5.5, 19.0, distCam);

  if (tileP.x > 0.001 && tileP.y > 0.001) {
    float row = floor(p.y / tileP.y);
    float px = p.x + mod(row, 2.0) * tileP.w * tileP.x;
    vec2 q = vec2(px, p.y) / tileP.xy;
    vec2 cid = floor(q);
    vec2 f = fract(q);

    float h1 = auraHash(vec3(cid, 1.37));
    float h2 = auraHash(vec3(cid, 5.91));
    uvShift = vec2(h1, h2) * 0.55;
    albVar = 1.0 + (h1 - 0.5) * 0.05;
    rghVar = (h2 - 0.5) * 0.04;

    float dx = min(f.x, 1.0 - f.x) * tileP.x;
    float dy = min(f.y, 1.0 - f.y) * tileP.y;
    float sx = f.x < 0.5 ? -1.0 : 1.0;
    float sy = f.y < 0.5 ? -1.0 : 1.0;
    float groutW = tileP.z;
    float bevelW = 0.0055;
    float dMin = min(dx, dy);
    float groutMask = (1.0 - smoothstep(groutW * 0.45, groutW, dMin)) * detailFade;

    float bx = smoothstep(groutW + bevelW, groutW, dx) * (1.0 - smoothstep(0.0, groutW * 0.85, dx));
    float by = smoothstep(groutW + bevelW, groutW, dy) * (1.0 - smoothstep(0.0, groutW * 0.85, dy));
    vec2 g2 = vec2(sx * bx, sy * by) * (0.24 * detailFade);
    slopeWorld += g2.x * tU + g2.y * tV;

    cavMask *= mix(1.0, 0.78, groutMask);
    albVar = mix(albVar, 0.78, groutMask);
    rghVar = mix(rghVar, 0.30, groutMask);
  }

  // Silky smooth analytic low-frequency hand-trowel plaster undulation (zero high-freq speckles!)
  if (reliefP.x > 0.01) {
    float eps = 0.06;
    float f0 = auraFbm(wp * 1.45);
    float fx = auraFbm((wp + tU * eps) * 1.45);
    float fy = auraFbm((wp + tV * eps) * 1.45);
    vec2 tSlope = vec2((fx - f0) / eps, (fy - f0) / eps) * (reliefP.x * 0.14 * detailFade);
    slopeWorld -= tSlope.x * tU + tSlope.y * tV;
  }
}
`;

function createDummyTexture(r, g, b, a = 255) {
  const data = new Uint8Array([r, g, b, a]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const DUMMY_WHITE = createDummyTexture(255, 255, 255, 255);
export const DUMMY_NORMAL = createDummyTexture(128, 128, 255, 255);
export const DUMMY_ARM = createDummyTexture(255, 200, 0, 255);
export const DUMMY_LM = createDummyTexture(45, 45, 45, 32);

/**
 * Creates a MeshPhysicalMaterial patched for:
 *  - 3-mood Cycles RGBM lightmap blending via UV1 (attribute uv1)
 *  - Seamless A/B PBR material morphing with 3D organic noise frontier & champagne glow
 */
export function createArchitecturalMaterial({
  lightmaps = null,
  useLightmap = true,
  waveMode = 0,
  initialMat = null,
  textures = null,
} = {}) {
  const lm = lightmaps || { morning: DUMMY_LM, golden: DUMMY_LM, night: DUMMY_LM };
  const texA = textures || { diff: DUMMY_WHITE, nor: DUMMY_NORMAL, arm: DUMMY_ARM };

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 1.0,
    clearcoat: 0.001, // enables USE_CLEARCOAT path dynamically
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.0,
  });

  mat.defines = {
    USE_UV: '',
    USE_UV1: '',
  };

  const uniforms = {
    uLmMorning: { value: lm.morning || DUMMY_LM },
    uLmGolden: { value: lm.golden || DUMMY_LM },
    uLmNight: { value: lm.night || DUMMY_LM },
    uLmWeights: { value: new THREE.Vector3(0.0, 1.0, 0.0) },
    uLmIntensity: { value: 0.88 },
    uUseLightmap: { value: useLightmap ? 1.0 : 0.0 },

    uMapA: { value: texA.diff || DUMMY_WHITE },
    uNorA: { value: texA.nor || DUMMY_NORMAL },
    uArmA: { value: texA.arm || DUMMY_ARM },
    uTintA: { value: new THREE.Color(initialMat?.tint || '#ffffff') },
    uRepeatA: { value: initialMat?.repeat ?? 0.5 },
    uRoughA: { value: initialMat?.roughness ?? 0.75 },
    uMetalA: { value: initialMat?.metalness ?? 0.0 },
    uClearcoatA: { value: initialMat?.clearcoat ?? 0.08 },
    uTileA: { value: new THREE.Vector4(...(initialMat?.tile || [0, 0, 0, 0])) },
    uReliefA: { value: new THREE.Vector4(...(initialMat?.relief || [0.12, 0.16, 0.5, 0.08])) },

    uMapB: { value: texA.diff || DUMMY_WHITE },
    uNorB: { value: texA.nor || DUMMY_NORMAL },
    uArmB: { value: texA.arm || DUMMY_ARM },
    uTintB: { value: new THREE.Color(initialMat?.tint || '#ffffff') },
    uRepeatB: { value: initialMat?.repeat ?? 0.5 },
    uRoughB: { value: initialMat?.roughness ?? 0.75 },
    uMetalB: { value: initialMat?.metalness ?? 0.0 },
    uClearcoatB: { value: initialMat?.clearcoat ?? 0.08 },
    uTileB: { value: new THREE.Vector4(...(initialMat?.tile || [0, 0, 0, 0])) },
    uReliefB: { value: new THREE.Vector4(...(initialMat?.relief || [0.12, 0.16, 0.5, 0.08])) },

    uWaveActive: { value: 0.0 },
    uWaveProgress: { value: 0.0 },
    uWaveRadius: { value: 0.0 },
    uWaveOrigin: { value: new THREE.Vector3(0, 0, 0) },
    uWaveMode: { value: waveMode },
    uWaveEdgeColor: { value: new THREE.Color('#f4d396') },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.7).normalize() },
  };

  mat.userData.auraUniforms = uniforms;
  mat.customProgramCacheKey = () => 'aura-arch-pbr-v3';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <uv_pars_vertex>',
        `#include <uv_pars_vertex>
varying vec2 vAuraUv;
varying vec2 vAuraLmUv;
varying vec3 vAuraWorldPos;
varying vec3 vAuraWorldNorm;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
vAuraUv = uv;
vAuraLmUv = uv1;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 auraWp = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  auraWp = instanceMatrix * auraWp;
#endif
auraWp = modelMatrix * auraWp;
vAuraWorldPos = auraWp.xyz;
vAuraWorldNorm = normalize( ( modelMatrix * vec4( objectNormal, 0.0 ) ).xyz );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vAuraUv;
varying vec2 vAuraLmUv;
varying vec3 vAuraWorldPos;
varying vec3 vAuraWorldNorm;

uniform sampler2D uLmMorning;
uniform sampler2D uLmGolden;
uniform sampler2D uLmNight;
uniform vec3 uLmWeights;
uniform float uLmIntensity;
uniform float uUseLightmap;

uniform sampler2D uMapA;
uniform sampler2D uNorA;
uniform sampler2D uArmA;
uniform vec3 uTintA;
uniform float uRepeatA;
uniform float uRoughA;
uniform float uMetalA;
uniform float uClearcoatA;
uniform vec4 uTileA;
uniform vec4 uReliefA;

uniform sampler2D uMapB;
uniform sampler2D uNorB;
uniform sampler2D uArmB;
uniform vec3 uTintB;
uniform float uRepeatB;
uniform float uRoughB;
uniform float uMetalB;
uniform float uClearcoatB;
uniform vec4 uTileB;
uniform vec4 uReliefB;

uniform float uWaveActive;
uniform float uWaveProgress;
uniform float uWaveRadius;
uniform vec3 uWaveOrigin;
uniform float uWaveMode;
uniform vec3 uWaveEdgeColor;
uniform vec3 uSunDir;

${NOISE_GLSL}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float auraMask = 0.0;
float auraEdge = 0.0;
if (uWaveActive > 0.5) {
  float n = auraFbm(vAuraWorldPos * 1.35) * 0.52 + auraFbm(vAuraWorldPos * 3.4) * 0.18;
  float distVal = 0.0;
  if (uWaveMode < 0.5) {
    distVal = distance(vAuraWorldPos, uWaveOrigin) + n * 0.85;
  } else if (uWaveMode < 1.5) {
    float waterfallDrop = max(0.0, 0.92 - vAuraWorldPos.y) * 1.35;
    distVal = abs(vAuraWorldPos.x - uWaveOrigin.x) + abs(vAuraWorldPos.z - uWaveOrigin.z) * 0.45 + waterfallDrop + n * 0.42;
  } else {
    distVal = vAuraWorldPos.y * 1.15 + distance(vAuraWorldPos.xz, uWaveOrigin.xz) * 0.16 + n * 0.55;
  }
  float feather = 0.09;
  auraMask = 1.0 - smoothstep(uWaveRadius - feather, uWaveRadius + feather, distVal);
  float band = smoothstep(0.26, 0.0, abs(distVal - uWaveRadius));
  auraEdge = band * smoothstep(0.0, 0.06, uWaveProgress) * (1.0 - smoothstep(0.86, 1.0, uWaveProgress));
}

vec2 tileShiftA;
float tileAlbA, tileRghA, cavA, detailFadeA;
vec3 slopeWorldA;
auraEvalTiles(vAuraWorldPos, normalize(vAuraWorldNorm), uTileA, uReliefA, tileShiftA, tileAlbA, tileRghA, cavA, slopeWorldA, detailFadeA);

vec2 baseUvA = vAuraUv * uRepeatA;
vec2 dUvxA = dFdx(baseUvA);
vec2 dUvyA = dFdy(baseUvA);
vec2 uvA = baseUvA + tileShiftA;

#ifdef FLAT_SHADED
  vec3 auraGeoNorm = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
#else
  vec3 auraGeoNorm = normalize( vNormal );
  #ifdef DOUBLE_SIDED
    auraGeoNorm *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
#endif
mat3 auraTbn = auraGetTangentFrame(-vViewPosition, auraGeoNorm, vAuraUv);
vec3 vViewN = normalize(vViewPosition);
vec2 vTsXy = vec2(dot(vViewN, auraTbn[0]), dot(vViewN, auraTbn[1]));

if (uReliefA.y > 0.01 && detailFadeA > 0.01) {
  float hScanA = textureGrad(uArmA, uvA, dUvxA, dUvyA).r;
  vec2 pShiftA = clamp(vTsXy * ((hScanA - 0.5) * uReliefA.y * 0.012 * detailFadeA), vec2(-0.008), vec2(0.008));
  uvA += pShiftA;
}

vec3 colA = textureGrad(uMapA, uvA, dUvxA, dUvyA).rgb * uTintA * tileAlbA;
vec3 armA = textureGrad(uArmA, uvA, dUvxA, dUvyA).rgb;

vec2 uvB = vAuraUv * uRepeatB;
vec2 dUvxB = dFdx(uvB);
vec2 dUvyB = dFdy(uvB);
vec3 slopeWorldB = slopeWorldA;
float reliefNormBlend = uReliefA.z;
vec3 finalCol = colA;
vec3 finalArm = armA;
float finalCav = cavA;
float auraRough = clamp(armA.g * uRoughA + tileRghA, 0.06, 0.98);
float auraMetal = uMetalA;
float auraCoat = uClearcoatA;

if (auraMask > 0.001) {
  vec2 tileShiftB;
  float tileAlbB, tileRghB, cavB, detailFadeB;
  auraEvalTiles(vAuraWorldPos, normalize(vAuraWorldNorm), uTileB, uReliefB, tileShiftB, tileAlbB, tileRghB, cavB, slopeWorldB, detailFadeB);
  uvB = uvB + tileShiftB;
  if (uReliefB.y > 0.01 && detailFadeB > 0.01) {
    float hScanB = textureGrad(uArmB, uvB, dUvxB, dUvyB).r;
    vec2 pShiftB = clamp(vTsXy * ((hScanB - 0.5) * uReliefB.y * 0.012 * detailFadeB), vec2(-0.008), vec2(0.008));
    uvB += pShiftB;
  }
  vec3 colB = textureGrad(uMapB, uvB, dUvxB, dUvyB).rgb * uTintB * tileAlbB;
  vec3 armB = textureGrad(uArmB, uvB, dUvxB, dUvyB).rgb;
  finalCol = mix(colA, colB, auraMask);
  finalArm = mix(armA, armB, auraMask);
  finalCav = mix(cavA, cavB, auraMask);
  reliefNormBlend = mix(uReliefA.z, uReliefB.z, auraMask);
  float roughB = clamp(armB.g * uRoughB + tileRghB, 0.06, 0.98);
  auraRough = mix(auraRough, roughB, auraMask);
  auraMetal = mix(uMetalA, uMetalB, auraMask);
  auraCoat = mix(uClearcoatA, uClearcoatB, auraMask);
}

float microAo = mix(0.68, 1.0, finalArm.r) * finalCav;
diffuseColor.rgb *= finalCol * microAo;
`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = auraRough;`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `float metalnessFactor = auraMetal;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
vec3 nA = textureGrad(uNorA, uvA, dUvxA, dUvyA).xyz * 2.0 - 1.0;
vec3 nFinal = nA;
vec3 slopeBlend = slopeWorldA;
if (auraMask > 0.001) {
  vec3 nB = textureGrad(uNorB, uvB, dUvxB, dUvyB).xyz * 2.0 - 1.0;
  nFinal = normalize(mix(nA, nB, auraMask));
  slopeBlend = mix(slopeWorldA, slopeWorldB, auraMask);
}
nFinal.xy *= (1.15 + reliefNormBlend * 0.55);
vec3 tileSlopeView = (viewMatrix * vec4(slopeBlend, 0.0)).xyz;
normal = normalize(auraTbn * normalize(nFinal) + tileSlopeView);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += uWaveEdgeColor * auraEdge * 2.4;`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat = saturate(auraCoat);
#endif`
      )
      .replace(
        '#include <lights_fragment_maps>',
        `#if defined( RE_IndirectDiffuse )
  if (uUseLightmap > 0.5) {
    vec3 lmM = auraDecodeRGBM(texture2D(uLmMorning, vAuraLmUv));
    vec3 lmG = auraDecodeRGBM(texture2D(uLmGolden, vAuraLmUv));
    vec3 lmN = auraDecodeRGBM(texture2D(uLmNight, vAuraLmUv));
    vec3 lmSum = lmM * uLmWeights.x + lmG * uLmWeights.y + lmN * uLmWeights.z;
    irradiance += lmSum * PI * uLmIntensity;
  }
  #if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
    float iblDiffScale = (uUseLightmap > 0.5) ? 0.06 : 1.0;
    iblIrradiance += getIBLIrradiance( geometryNormal ) * iblDiffScale;
  #endif
#endif

#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  #ifdef USE_ANISOTROPY
    radiance += getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
  #else
    radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
  #endif
  #ifdef USE_CLEARCOAT
    clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
  #endif
#endif`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
if (uUseLightmap > 0.5) {
  // Preserve crisp Cycles shadows while letting direct sun sculpt photographic normal maps & tile bevels!
  reflectedLight.directDiffuse *= 0.22;
}`
      );
  };

  return mat;
}
