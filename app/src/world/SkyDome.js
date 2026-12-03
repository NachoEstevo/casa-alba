import * as THREE from 'three';

/**
 * Cinema-grade procedural GPU Atmospheric SkyDome for Villa Aura:
 * Smoothly blends Morning (cobalt sky + wispy cirrus clouds),
 * Golden Hour (Mediterranean apricot/lavender sunset + sun aureole),
 * and Midnight (obsidian-indigo sky, diagonal Milky Way nebula band,
 * fwidth-stabilized 3-layer sub-pixel pinpoint starfield, & crescent Moon).
 * Renders inside main camera AND both planar mirrors!
 */
export class SkyDome {
  constructor(scene) {
    const geo = new THREE.SphereGeometry(185, 48, 32);
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: true,
      uniforms: {
        uWeights: { value: new THREE.Vector3(0.0, 1.0, 0.0) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.25, 0.85).normalize() },
        uMoonDir: { value: new THREE.Vector3(0.58, 0.14, 0.80).normalize() },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uWeights; // (morning, golden, night)
        uniform vec3 uSunDir;
        uniform vec3 uMoonDir;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash13(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        vec3 hash33(vec3 p) {
          p = vec3(
            dot(p, vec3(127.1, 311.7, 74.7)),
            dot(p, vec3(269.5, 183.3, 246.1)),
            dot(p, vec3(113.5, 271.9, 124.6))
          );
          return fract(sin(p) * 43758.5453123);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash13(vec3(i, 0.0));
          float b = hash13(vec3(i + vec2(1.0, 0.0), 0.0));
          float c = hash13(vec3(i + vec2(0.0, 1.0), 0.0));
          float d = hash13(vec3(i + vec2(1.0, 1.0), 0.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm2(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            s += a * noise2(p);
            p = p * 2.04 + vec2(17.1, 9.2);
            a *= 0.5;
          }
          return s;
        }

        vec3 starLayer(vec3 dir, float scale, float density, float pxW, float time) {
          vec3 p = dir * scale;
          vec3 id = floor(p);
          vec3 center = id + 0.15 + 0.70 * hash33(id);
          float prob = hash13(id + scale * 0.17);
          if (prob < density) return vec3(0.0);

          float d = length(p - center);
          // Stabilize star core to sub-pixel / crisp 1-2px radius via screen derivatives
          float coreR = max(0.010, pxW * scale * 0.65);
          float core = exp(-pow(d / coreR, 2.2));
          float mag = pow((prob - density) / max(1e-4, 1.0 - density), 2.3);
          float twinkle = 0.84 + 0.16 * sin(time * (1.2 + prob * 2.5) + prob * 90.0);

          // Realistic blackbody temperature tints (warm amber -> ivory -> blue-white)
          float temp = hash13(id * 2.31);
          vec3 starCol = temp < 0.25 ? vec3(1.0, 0.84, 0.66)
                        : temp > 0.72 ? vec3(0.76, 0.88, 1.0)
                        : vec3(0.98, 0.98, 1.0);
          return starCol * core * (0.28 + 1.85 * mag) * twinkle;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, -1.0, 1.0);
          float h = clamp(elev, 0.0, 1.0);
          float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);

          // 1. Morning Mediterranean Sky + Subtle Cirrus
          vec3 mZenith = vec3(0.10, 0.30, 0.68);
          vec3 mMid = vec3(0.32, 0.56, 0.85);
          vec3 mHoriz = vec3(0.74, 0.86, 0.95);
          vec3 morningCol = mix(mHoriz, mMid, pow(h, 0.42));
          morningCol = mix(morningCol, mZenith, pow(h, 1.15));
          morningCol += vec3(1.0, 0.94, 0.80) * pow(sunCos, 24.0) * 0.32;
          morningCol += vec3(1.0, 0.97, 0.90) * smoothstep(0.9992, 0.99985, dot(dir, normalize(uSunDir))) * 3.5;

          // 2. Golden Hour Mallorca Sunset Sky
          vec3 gZenith = vec3(0.11, 0.20, 0.44);
          vec3 gMid = vec3(0.56, 0.46, 0.58);
          vec3 gHoriz = vec3(0.96, 0.64, 0.38);
          vec3 goldenCol = mix(gHoriz, gMid, pow(h, 0.35));
          goldenCol = mix(goldenCol, gZenith, pow(h, 1.05));
          goldenCol += vec3(1.0, 0.62, 0.24) * pow(sunCos, 7.0) * 0.48 * (1.0 - smoothstep(0.0, 0.55, h));
          goldenCol += vec3(1.0, 0.82, 0.48) * smoothstep(0.9985, 0.9997, dot(dir, normalize(uSunDir))) * 3.2;

          // Soft atmospheric wispy cirrus clouds for Morning & Golden
          if (elev > 0.025) {
            vec2 cloudUv = dir.xz / (elev + 0.16) * 0.95 + vec2(uTime * 0.0025, 0.0);
            float cNoise = fbm2(cloudUv);
            float cMask = smoothstep(0.52, 0.84, cNoise) * smoothstep(0.025, 0.16, elev);
            vec3 cMorning = vec3(0.96, 0.98, 1.0);
            vec3 cGolden = mix(vec3(0.78, 0.62, 0.64), vec3(1.0, 0.80, 0.55), pow(sunCos, 3.0));
            morningCol = mix(morningCol, cMorning, cMask * 0.28);
            goldenCol = mix(goldenCol, cGolden, cMask * 0.42);
          }

          // 3. Midnight Starry Mediterranean Sky
          vec3 nZenith = vec3(0.0008, 0.0018, 0.006);
          vec3 nMid = vec3(0.0022, 0.0055, 0.016);
          vec3 nHoriz = vec3(0.006, 0.013, 0.032);
          vec3 nightCol = mix(nHoriz, nMid, pow(h, 0.36));
          nightCol = mix(nightCol, nZenith, pow(h, 1.05));

          // Milky Way diagonal dust & star-cloud band
          float horizonVis = smoothstep(0.015, 0.14, elev);
          float bandCoord = dir.x * 0.55 + dir.y * 0.68 - dir.z * 0.48;
          float band = exp(-pow(bandCoord * 3.1, 2.0));
          float mwNoise = fbm2(vec2(dir.x * 5.0 + dir.z * 3.5, dir.y * 6.0));
          nightCol += vec3(0.020, 0.032, 0.070) * band * (0.45 + 0.85 * mwNoise) * horizonVis;

          // Crisp 3-layer sub-pixel GPU pinpoint starfield (anti-aliased via fwidth)
          float pxW = max(length(fwidth(dir)), 0.0008);
          vec3 stars = vec3(0.0);
          stars += starLayer(dir, 145.0, 0.958, pxW, uTime) * 1.45;
          stars += starLayer(dir + 0.37, 235.0, 0.972, pxW, uTime) * 1.10;
          stars += starLayer(dir - 0.51, 340.0, 0.982, pxW, uTime) * 0.85;
          // Slightly dimmer stars right at atmospheric extinction near sea horizon
          float starExt = smoothstep(0.01, 0.16, elev);
          nightCol += stars * starExt;

          // Analytic Crescent Moon + Atmospheric Indigo Halo
          vec3 moonDir = normalize(uMoonDir);
          float mCos = dot(dir, moonDir);
          float mHalo = pow(max(mCos, 0.0), 42.0) * 0.24 + pow(max(mCos, 0.0), 6.0) * 0.025;
          nightCol += vec3(0.55, 0.72, 1.0) * mHalo;
          if (mCos > 0.9996) {
            float mDisk = smoothstep(0.99974, 0.99982, mCos);
            vec3 offsetMoon = normalize(moonDir + vec3(-0.008, 0.004, 0.0));
            float cut = smoothstep(0.99972, 0.99980, dot(dir, offsetMoon));
            float crescent = clamp(mDisk * (1.0 - cut * 0.96), 0.0, 1.0);
            nightCol += vec3(1.8, 1.9, 2.1) * crescent + vec3(0.06, 0.08, 0.12) * mDisk * 0.4;
          }

          // Blend mood skies & darken lower hemisphere below horizon cleanly
          vec3 sky = morningCol * uWeights.x + goldenCol * uWeights.y + nightCol * uWeights.z;
          vec3 nadirCol = mix(vec3(0.04, 0.10, 0.16), vec3(0.01, 0.02, 0.045), uWeights.z);
          sky = mix(nadirCol, sky, smoothstep(-0.04, 0.005, elev));

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = 'SkyDome';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }

  update(cameraPos, moodWeights, sunDir, time) {
    if (cameraPos) this.mesh.position.copy(cameraPos);
    this.mat.uniforms.uWeights.value.set(
      moodWeights.morning,
      moodWeights.golden,
      moodWeights.night
    );
    if (sunDir) this.mat.uniforms.uSunDir.value.copy(sunDir).normalize();
    this.mat.uniforms.uTime.value = time;
  }
}
