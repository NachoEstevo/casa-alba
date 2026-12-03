import * as THREE from 'three';

/**
 * Animated infinity pool water surface (Fresnel reflections, multi-octave normal ripples,
 * weir overflow sheet, and underwater turquoise absorption) + animated caustic projection
 * + Coastal Mediterranean Sea horizon plane beyond the infinity weir.
 */
export function createPoolWaterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.7).normalize() },
      uSunColor: { value: new THREE.Color('#fff2dc') },
      uSkyColor: { value: new THREE.Color('#9ecbe0') },
      uDeepColor: { value: new THREE.Color('#093c47') },
      uShallowColor: { value: new THREE.Color('#1f7d8a') },
      uPoolLight: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float ripple = sin(pos.x * 2.1 + uTime * 1.4) * cos(pos.z * 2.4 - uTime * 1.1) * 0.006;
        pos.y += ripple;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform float uPoolLight;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      float waveHeight(vec2 p, float t) {
        float h = 0.0;
        h += sin(p.x * 2.7 + p.y * 1.4 + t * 1.5) * 0.35;
        h += sin(p.x * -3.9 + p.y * 3.1 - t * 1.9) * 0.25;
        h += sin(p.x * 6.8 + p.y * -5.2 + t * 2.6) * 0.14;
        h += cos(p.x * 11.2 + p.y * 9.6 - t * 3.1) * 0.07;
        return h;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float eps = 0.04;
        float h0 = waveHeight(p, uTime);
        float hx = waveHeight(p + vec2(eps, 0.0), uTime);
        float hz = waveHeight(p + vec2(0.0, eps), uTime);
        vec3 N = normalize(vec3((h0 - hx) * 0.55, 1.0, (h0 - hz) * 0.55));
        vec3 V = normalize(cameraPosition - vWorldPos);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.2);
        fresnel = clamp(0.08 + fresnel * 0.88, 0.0, 0.95);

        vec3 R = reflect(-V, N);
        float skyGrad = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 envRefl = mix(uDeepColor * 0.5, uSkyColor, pow(skyGrad, 0.85));

        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 260.0) * 2.6;

        float c1 = sin(p.x * 3.5 + uTime * 1.3 + sin(p.y * 2.8 - uTime)) * 0.5 + 0.5;
        float c2 = cos(p.y * 4.2 - uTime * 1.6 + cos(p.x * 3.1 + uTime)) * 0.5 + 0.5;
        float caustic = pow(c1 * c2, 3.0) * (0.28 + 0.42 * uPoolLight);

        vec3 waterBody = mix(uDeepColor, uShallowColor, 0.40 + caustic * 0.55);
        waterBody += vec3(0.14, 0.65, 0.78) * uPoolLight * 0.25;

        vec3 col = mix(waterBody, envRefl, fresnel) + uSunColor * spec;
        float alpha = mix(0.62, 0.92, fresnel);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createPoolCausticsOverlayMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.34 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec3 vWorldPos;

      float causticPattern(vec2 uv, float t) {
        vec2 p = uv * 1.35;
        float v = 0.0;
        for (int i = 0; i < 3; i++) {
          float fi = float(i) + 1.0;
          p += vec2(sin(p.y * fi + t * 0.75), cos(p.x * fi - t * 0.65)) * 0.45;
          v += abs(sin(p.x + p.y));
        }
        return pow(clamp(1.0 - v / 3.0, 0.0, 1.0), 3.4);
      }

      void main() {
        float c = causticPattern(vWorldPos.xz, uTime);
        vec3 col = vec3(0.38, 0.86, 0.94) * c * uIntensity;
        gl_FragColor = vec4(col, c * uIntensity);
      }
    `,
  });
}

export function createMediterraneanSeaMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSkyColor: { value: new THREE.Color('#c88b62') },
      uDeepSea: { value: new THREE.Color('#092438') },
      uSunDir: { value: new THREE.Vector3(0.4, 0.25, 0.85).normalize() },
      uSunColor: { value: new THREE.Color('#ffbe78') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepSea;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz * 0.28;
        float w1 = sin(p.x * 1.8 + p.y * 0.9 + uTime * 0.7) * cos(p.y * 2.1 - uTime * 0.55);
        float w2 = sin(p.x * 4.2 - p.y * 3.1 - uTime * 1.1);
        vec3 N = normalize(vec3((w1 * 0.04 + w2 * 0.015), 1.0, (w1 * 0.06 - w2 * 0.02)));
        vec3 V = normalize(cameraPosition - vWorldPos);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        fresnel = clamp(0.08 + fresnel * 0.85, 0.0, 0.92);

        vec3 H = normalize(uSunDir + V);
        float glint = pow(max(dot(N, H), 0.0), 180.0) * 1.9;
        float distFade = smoothstep(18.0, 110.0, length(vWorldPos.xz));

        vec3 sea = mix(uDeepSea, uSkyColor, fresnel * 0.48);
        sea = mix(sea, uSkyColor * 0.72, distFade * 0.45) + uSunColor * glint;
        gl_FragColor = vec4(sea, 1.0);
      }
    `,
  });
}
