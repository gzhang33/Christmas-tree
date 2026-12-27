import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { FANCY_THEMES } from './themes';
import { fancyRuntime } from './runtime';
import { LondonBackdropAll } from './LondonBackdrop';
import { getYoungLook } from './youngLooks';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uWeights;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uMoonGlowCol;
uniform vec3 uMoonDiscCol;
uniform vec3 uHorizonGlowCol;
varying vec3 vDir;

float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

float auroraRibbon(vec2 uv, float t, float seed, float baseY, float amp) {
  float wave = baseY + sin(uv.x * 1.85 + t * 0.13 + seed) * amp
             + sin(uv.x * 4.3 - t * 0.19 + seed * 2.0) * (amp * 0.36)
             + sin(uv.x * 9.1 + t * 0.08 + seed * 3.7) * (amp * 0.11);
  float dy = uv.y - wave;
  float lower = exp(-max(-dy, 0.0) * 28.0);
  float upper = exp(-max(dy, 0.0) * 5.0);
  float rays = 0.55 + 0.45 * sin(uv.x * 68.0 + sin(uv.x * 14.0 + t * 0.42) * 4.0);
  rays = pow(rays, 1.7) * 0.6 + 0.4;
  return lower * upper * rays * exp(-abs(uv.x) * 0.2);
}

void main() {
  vec3 d = normalize(vDir);
  float az = atan(d.x, -d.z);
  float el = d.y;
  vec2 uv = vec2(az, el);
  vec3 col = mix(uSkyHorizon, uSkyTop, smoothstep(-0.18, 0.74, el));

  float starW = clamp(uWeights.x + uWeights.z, 0.0, 1.0);
  if (starW > 0.01 && el > 0.02) {
    vec2 sg = vec2(az * 92.0, el * 135.0);
    vec2 cell = floor(sg);
    vec2 f = fract(sg) - 0.5;
    float h = hash21(cell);
    if (h > 0.935) {
      vec2 off = vec2(hash11(h * 91.0), hash11(h * 37.0)) - 0.5;
      float ds = length(f - off * 0.55);
      float tw = 0.5 + 0.5 * sin(uTime * 1.7 + h * 60.0);
      float s = smoothstep(0.17, 0.0, ds) * tw * starW * smoothstep(0.02, 0.24, el);
      col += vec3(0.82, 0.92, 1.0) * s * 0.7;
    }
  }

  if (uWeights.x > 0.005) {
    float a1 = auroraRibbon(uv, uTime, 0.0, 0.31, 0.085);
    float a2 = auroraRibbon(uv, uTime, 2.4, 0.47, 0.11);
    float a3 = auroraRibbon(uv, uTime, 5.1, 0.21, 0.06);
    vec3 mint = vec3(0.14, 0.95, 0.62);
    vec3 cyan = vec3(0.12, 0.72, 0.95);
    vec3 violet = vec3(0.56, 0.32, 0.98);
    vec3 c1 = mix(mint, cyan, clamp((uv.y - 0.2) * 4.0, 0.0, 1.0));
    vec3 c2 = mix(cyan, violet, 0.6);
    vec3 aur = c1 * a1 * 0.52 + c2 * a2 * 0.32 + mint * a3 * 0.26;
    float horMask = smoothstep(0.02, 0.15, el);
    col += aur * horMask * uWeights.x;
    col += mint * exp(-abs(el - 0.05) * 11.0) * 0.07 * uWeights.x;
  }

  if (uWeights.y > 0.005) {
    float flick = 0.9 + 0.07 * sin(uTime * 2.7) * sin(uTime * 1.3) + 0.03 * sin(uTime * 7.1);
    float glow = exp(-pow(length(vec2(az * 1.45, (el + 0.16) * 1.95)), 2.0) * 4.6);
    col += vec3(0.95, 0.30, 0.07) * glow * 0.115 * flick;
    col += vec3(1.0, 0.58, 0.16) * exp(-abs(el + 0.16) * 10.0) * 0.045 * flick;
    vec3 bokeh = vec3(0.0);
    for (int i = 0; i < 22; i++) {
      float fi = float(i);
      float h1 = hash11(fi * 13.7 + 1.0);
      float h2 = hash11(fi * 7.3 + 4.0);
      float h3 = hash11(fi * 3.1 + 9.0);
      float speed = 0.006 + h3 * 0.009;
      float px = (h1 - 0.5) * 3.5;
      float py = mod(h2 * 1.1 + uTime * speed, 1.1) - 0.34;
      float r = 0.03 + h3 * 0.055;
      float dd = length(vec2(az, el) - vec2(px, py)) / r;
      if (dd < 1.0) {
        float disc = 1.0 - smoothstep(0.0, 1.0, dd);
        vec3 bc = h3 < 0.33 ? vec3(1.0, 0.38, 0.12) : (h3 < 0.7 ? vec3(1.0, 0.72, 0.28) : vec3(0.92, 0.18, 0.2));
        bokeh += bc * disc * (0.035 + h1 * 0.045);
      }
    }
    col += bokeh * uWeights.y;
  }

  if (uWeights.z > 0.005) {
    // 城市暖琥珀色地平辉光 + 高空冷蓝渐变
    col += uHorizonGlowCol * exp(-abs(el - 0.015) * 19.0) * 0.085;
    col += vec3(0.18, 0.34, 0.62) * exp(-abs(el - 0.14) * 7.0) * 0.06;

    // 冬夜薄云带（柔化夜空层次）
    float cloud = sin(az * 5.0 + uTime * 0.014) * 0.5 + sin(az * 11.0 - uTime * 0.009 + 1.7) * 0.3 + sin(az * 23.0 + uTime * 0.02) * 0.2;
    cloud = smoothstep(0.15, 0.85, cloud * 0.5 + 0.5) * exp(-abs(el - 0.24) * 9.0);
    col += vec3(0.16, 0.25, 0.44) * cloud * 0.12;

    // 月亮与银蓝月晕（左上方伦敦眼之上晴空，按 az/el 可见范围精确定位）
    vec2 mpos = vec2(az + 0.42, el - 0.175);
    float md = length(mpos);
    col += uMoonGlowCol * exp(-md * 9.0) * 0.20;
    col += uMoonGlowCol * 1.3 * exp(-md * 38.0) * 0.24;
    float disc = 1.0 - smoothstep(0.0145, 0.0168, md);
    float crater = 0.95 + 0.05 * sin(mpos.x * 360.0) * cos(mpos.y * 310.0);
    col = mix(col, uMoonDiscCol * crater, disc * 0.95);

    // 自城市地标向夜空放射的斜向体积探照光束（真实伦敦跨年/冬夜探照灯角度）
    float b1 = exp(-pow(abs(el - (az + 0.52) * (0.95 + 0.28 * sin(uTime * 0.09))) / 0.045, 2.0));
    float b2 = exp(-pow(abs(el - (0.36 - az) * (0.85 + 0.24 * sin(uTime * 0.075 + 2.0))) / 0.05, 2.0));
    float b3 = exp(-pow(abs(el - (az + 0.18) * (1.35 + 0.32 * cos(uTime * 0.06 + 1.1))) / 0.04, 2.0));
    float bMask = smoothstep(0.01, 0.09, el) * (1.0 - smoothstep(0.28, 0.62, el));
    col += vec3(0.44, 0.62, 0.95) * (b1 * 0.75 + b2 * 0.65 + b3 * 0.5) * 0.026 * bMask;
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

const LondonSkyDome: React.FC = () => {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const { camera } = useThree();

  const uniforms = useMemo(() => {
    const lk = getYoungLook();
    const w = lk ? lk.skyWeights : [0, 0, 1];
    const mg = lk ? lk.moonGlowCol : [0.38, 0.56, 0.95];
    const md = lk ? lk.moonDiscCol : [0.95, 0.97, 1.0];
    const hg = lk ? lk.horizonGlowCol : [1.0, 0.62, 0.24];
    return {
      uTime: { value: 0 },
      uWeights: { value: new THREE.Vector3(w[0], w[1], w[2]) },
      uSkyTop: { value: new THREE.Color(FANCY_THEMES.london.scene.skyTop) },
      uSkyHorizon: { value: new THREE.Color(FANCY_THEMES.london.scene.skyHorizon) },
      uMoonGlowCol: { value: new THREE.Vector3(mg[0], mg[1], mg[2]) },
      uMoonDiscCol: { value: new THREE.Vector3(md[0], md[1], md[2]) },
      uHorizonGlowCol: { value: new THREE.Vector3(hg[0], hg[1], hg[2]) },
    };
  }, []);

  useFrame((state) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    if (meshRef.current) meshRef.current.position.copy(camera.position);
  });

  return (
    <mesh ref={meshRef} renderOrder={-1000} frustumCulled={false} raycast={() => null}>
      <sphereGeometry args={[112, 36, 24]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={SKY_VERT}
        fragmentShader={SKY_FRAG}
        side={THREE.BackSide}
        depthWrite={false}
        depthTest={false}
      />
    </mesh>
  );
};

const LondonAtmosphere: React.FC = () => {
  const { scene } = useThree();

  useEffect(() => {
    const bg = new THREE.Color(FANCY_THEMES.london.scene.bg);
    scene.background = bg;
    const fog = new THREE.Fog(bg.getHex(), 52, 155);
    scene.fog = fog;
    fancyRuntime.bloomIntensity = FANCY_THEMES.london.scene.bloom;
    return () => {
      scene.fog = null;
    };
  }, [scene]);

  return <pointLight position={[-8, 13, -9]} intensity={10} color={FANCY_THEMES.london.ui.accent} distance={50} decay={2} />;
};

export const FancySceneAtmosphere: React.FC = () => {
  return (
    <>
      <LondonSkyDome />
      <LondonAtmosphere />
      <LondonBackdropAll />
    </>
  );
};
