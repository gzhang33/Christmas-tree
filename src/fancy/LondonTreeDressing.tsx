/**
 * London Noel · 圣诞树高级装束与地面光影
 * 1. 流光烫金缎带（随树旋转，贴合枝簇包络，缎面金属光泽 + 织金滚边 + 流动高光）
 * 2. 镜面霜雪冰湖地面（树影暖光倒影 + 接触暗角 AO + 钻石星霜闪烁，边缘完全渐隐）
 * 3. 前景大光圈散景雪（靠近镜头的大颗柔焦雪花，营造电影镜头浅景深）
 * 全部为轻量 ShaderMaterial，各 1 次 draw call。
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useStore } from '../store/useStore';
import { treeMotion } from '../utils/treeMotion';
import { PARTICLE_CONFIG } from '../config/particles';
import { getBoughPoint, createRng } from './boughGeometry';

/* -------------------------------------------------------------------------- */
/* 1. 流光烫金缎带                                                            */
/* -------------------------------------------------------------------------- */

const RIBBON_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const RIBBON_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;

void main() {
  // 缎带宽度方向纹理：中央柔亮、两侧织金滚边
  float across = vUv.y;
  float centerSheen = 0.62 + 0.38 * sin(across * 3.14159);
  float borderLine = smoothstep(0.36, 0.43, abs(across - 0.5)) * (1.0 - smoothstep(0.45, 0.48, abs(across - 0.5)));

  // 沿缎带流动的金属光泽带
  float flow = 0.5 + 0.5 * sin(vUv.x * 42.0 - uTime * 1.55 + across * 2.4);
  float sheen = pow(flow, 5.0);
  float fineWeave = 0.94 + 0.06 * sin(vUv.x * 1800.0);

  vec3 deepGold = vec3(0.24, 0.12, 0.02);
  vec3 midGold = vec3(0.78, 0.46, 0.10);
  vec3 brightGold = vec3(0.98, 0.74, 0.26);

  vec3 col = mix(deepGold, midGold, centerSheen) * fineWeave;
  col = mix(col, brightGold, sheen * 0.62);
  col += vec3(0.98, 0.84, 0.52) * borderLine * 0.22;

  // 细碎金箔星点闪烁（仅极少点微闪，不触发大面积泛白）
  float glintPhase = sin(vUv.x * 520.0 - uTime * 3.2 + across * 12.0);
  float glint = pow(max(0.0, glintPhase), 90.0);
  col += vec3(1.0, 0.90, 0.62) * glint * 0.45;

  gl_FragColor = vec4(col, uOpacity * 0.98);
}
`;

const GoldenRibbon: React.FC = () => {
  const groupRef = useRef<THREE.Group>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const geometry = useMemo(() => {
    const segs = 760;
    const turns = 4.15;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const uvs = new Float32Array((segs + 1) * 2 * 2);
    const indices: number[] = [];

    const pCenter = (t: number) => {
      const angle = t * turns * Math.PI * 2 + 0.6;
      // 顺滑外绕包络（不随单个枝瓣起伏，缎带成为连续丝滑的螺旋垂坠）
      const smoothR = Math.pow(1 - t, 1.05) * 6.85 + 0.55;
      const yTier = PARTICLE_CONFIG.treeBottomY + t * PARTICLE_CONFIG.treeHeight;
      return new THREE.Vector3(Math.cos(angle) * smoothR, yTier - 0.04, Math.sin(angle) * smoothR);
    };

    const tmpT = new THREE.Vector3();
    const tmpN = new THREE.Vector3();
    const tmpB = new THREE.Vector3();

    for (let i = 0; i <= segs; i++) {
      const tNorm = i / segs;
      const t = 0.028 + tNorm * 0.925;
      const c = pCenter(t);
      const cPrev = pCenter(Math.max(0.002, t - 0.003));
      const cNext = pCenter(Math.min(0.996, t + 0.003));
      tmpT.subVectors(cNext, cPrev).normalize();
      // 法向朝向树冠外上方，binormal 决定缎带宽度的展开方向（倾斜 30° 像真实缠绕缎带）
      const radialAngle = t * turns * Math.PI * 2 + 0.6;
      tmpN.set(Math.cos(radialAngle), 0.48, Math.sin(radialAngle)).normalize();
      tmpB.crossVectors(tmpT, tmpN).normalize();
      // 叠加绕切线的轻微翻滚扭转，产生丝带的翻折立体感
      const twist = Math.sin(tNorm * Math.PI * 6.0) * 0.22;
      const n2 = tmpN.clone().multiplyScalar(Math.cos(twist)).addScaledVector(tmpB, Math.sin(twist)).normalize();
      const b2 = new THREE.Vector3().crossVectors(tmpT, n2).normalize();

      // 缎带宽幅以竖向为主（垂坠式丝带），而不是水平铺开的圆盘
      const vUp = new THREE.Vector3(0, 1, 0).addScaledVector(tmpT, -tmpT.y).normalize();
      const rOut = new THREE.Vector3(Math.cos(radialAngle), 0.18, Math.sin(radialAngle)).normalize();
      const widthDir = vUp.clone().multiplyScalar(0.86).addScaledVector(rOut, 0.5).normalize();
      const halfW = (0.155 - 0.062 * t) * (0.95 + 0.05 * Math.sin(tNorm * 16.0));
      const left = c.clone().addScaledVector(widthDir, -halfW);
      const right = c.clone().addScaledVector(widthDir, halfW);

      const vi = i * 6;
      positions[vi] = left.x; positions[vi + 1] = left.y; positions[vi + 2] = left.z;
      positions[vi + 3] = right.x; positions[vi + 4] = right.y; positions[vi + 5] = right.z;

      const ui = i * 4;
      uvs[ui] = tNorm; uvs[ui + 1] = 0;
      uvs[ui + 2] = tNorm; uvs[ui + 3] = 1;

      if (i < segs) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uOpacity: { value: 0 } }), []);

  useFrame((state) => {
    const st = useStore.getState();
    const active = st.landingPhase === 'morphing' || st.landingPhase === 'tree';
    const targetOp = active ? Math.max(0, 1 - treeMotion.progress * 1.45) : 0;
    if (groupRef.current) {
      groupRef.current.visible = targetOp > 0.02 && (st.landingPhase === 'tree' || st.landingPhase === 'morphing');
      groupRef.current.rotation.y = treeMotion.rotationY;
    }
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      const cur = matRef.current.uniforms.uOpacity.value as number;
      matRef.current.uniforms.uOpacity.value = cur + (targetOp - cur) * 0.12;
    }
  });

  return (
    <group ref={groupRef} visible={false} raycast={() => null}>
      <mesh geometry={geometry} frustumCulled={false} raycast={() => null}>
        <shaderMaterial
          ref={matRef}
          vertexShader={RIBBON_VERT}
          fragmentShader={RIBBON_FRAG}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. 镜面霜雪冰湖地面                                                        */
/* -------------------------------------------------------------------------- */

const GROUND_VERT = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const GROUND_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uTreeColor;
varying vec3 vWorldPos;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 p = vWorldPos.xz;
  float d = length(p);
  // 边缘必须完全归零，无任何硬边圆盘感
  float edgeFade = 1.0 - smoothstep(5.5, 22.0, d);
  if (edgeFade < 0.005) discard;

  float ang = atan(p.y, p.x);

  // 1. 接触阴影 AO（紧贴树下礼盒与树干，让树“落地”）
  float contactAO = exp(-d * d * 0.055);

  // 2. 冰面柔光倒影：松树绿影与暖金灯点拉长的垂直/放射倒影波纹
  float streak = pow(0.5 + 0.5 * sin(ang * 26.0 + sin(d * 1.4 - uTime * 0.7) * 0.6), 4.0);
  float streak2 = pow(0.5 + 0.5 * sin(ang * 41.0 - uTime * 0.35), 8.0);
  float poolMask = exp(-d * d * 0.018);
  float ripple = 0.85 + 0.15 * sin(d * 7.0 - uTime * 1.6);

  vec3 iceDeep = vec3(0.02, 0.06, 0.13);
  vec3 treeRefl = uTreeColor * 0.42 * poolMask;
  vec3 goldRefl = vec3(0.96, 0.68, 0.24) * (streak * 0.55 + streak2 * 0.45) * poolMask * 0.42 * ripple;
  vec3 coolMoonRefl = vec3(0.22, 0.42, 0.72) * exp(-d * 0.11) * 0.28;

  // 3. 钻石星霜：冰面细小晶点在月光下眨眼
  vec2 cell = floor(p * 7.5);
  vec2 local = fract(p * 7.5) - 0.5;
  float h = hash21(cell);
  vec2 off = vec2(fract(h * 37.0), fract(h * 91.0)) - 0.5;
  float cd = length(local - off * 0.6);
  float twinkle = pow(0.5 + 0.5 * sin(uTime * (1.2 + h * 2.0) + h * 80.0), 10.0);
  float frostSpark = (1.0 - smoothstep(0.0, 0.10, cd)) * twinkle * step(0.72, h) * exp(-d * 0.10);

  // 冷蓝冰面底色 + 暖光倒影叠加，接触处压暗出体积
  vec3 col = iceDeep * 0.6 + treeRefl * 1.3 + goldRefl * 1.7 + coolMoonRefl * 0.8;
  col *= (1.0 - contactAO * 0.52);
  col += vec3(0.85, 0.93, 1.0) * frostSpark * 1.8;

  float alpha = clamp(0.36 * exp(-d * 0.11) + 0.34 * contactAO + poolMask * 0.32 + frostSpark * 0.9, 0.0, 0.90) * edgeFade * uOpacity;
  gl_FragColor = vec4(col, alpha);
}
`;

const MirrorGround: React.FC = () => {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uTreeColor: { value: new THREE.Color('#1F8A5B') },
  }), []);
  const colorTmp = useMemo(() => new THREE.Color(), []);

  useFrame((state, delta) => {
    const st = useStore.getState();
    const active = (st.landingPhase === 'morphing' || st.landingPhase === 'tree') && !st.isExploded;
    const targetOp = active ? Math.max(0, 1 - treeMotion.progress * 1.35) : 0;
    if (matRef.current) {
      const u = matRef.current.uniforms;
      u.uTime.value = state.clock.elapsedTime;
      u.uOpacity.value += (targetOp - u.uOpacity.value) * (1 - Math.exp(-4 * Math.min(delta, 0.05)));
      colorTmp.set(st.treeColor);
      (u.uTreeColor.value as THREE.Color).lerp(colorTmp, 1 - Math.exp(-5 * Math.min(delta, 0.05)));
    }
  });

  return (
    <mesh position={[0, -6.565, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3} raycast={() => null}>
      <planeGeometry args={[48, 48]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={GROUND_VERT}
        fragmentShader={GROUND_FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. 前景浅景深散景雪                                                        */
/* -------------------------------------------------------------------------- */

const BOKEH_VERT = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
attribute float aSize;
attribute float aPhase;
attribute float aSpeed;
varying float vAlpha;
void main() {
  vec3 p = position;
  float fall = uTime * aSpeed;
  p.y = mod(p.y + 16.0 - fall, 34.0) - 16.0;
  p.x += sin(uTime * 0.32 + aPhase * 6.2831) * 1.6 + sin(uTime * 0.13 + aPhase * 3.0) * 1.1;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (900.0 * aSize * uPixelRatio) / max(1.0, -mv.z);
  // 越靠近中心视线越少遮挡（中间柔和偏透明，边缘稍明显形成画框景深）
  float edgeWeight = clamp(abs(p.x) / 16.0, 0.25, 1.0);
  vAlpha = (0.016 + 0.020 * fract(aPhase * 13.7)) * edgeWeight * smoothstep(-15.5, -10.0, p.y) * (1.0 - smoothstep(12.0, 17.5, p.y));
}
`;

const BOKEH_FRAG = /* glsl */ `
uniform float uOpacity;
varying float vAlpha;
void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float r = length(uv) * 2.0;
  if (r > 1.0) discard;
  // 光学镜头失焦圆：中心均匀柔亮 + 极轻微边缘亮环 + 外圈羽化
  float disc = smoothstep(1.0, 0.82, r);
  float ring = 1.0 + 0.22 * exp(-pow((r - 0.78) * 7.0, 2.0));
  float a = disc * ring * vAlpha * uOpacity;
  gl_FragColor = vec4(vec3(0.90, 0.95, 1.0), a);
}
`;

const BokehSnow: React.FC = () => {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const geo = useMemo(() => {
    const count = 64;
    const rng = createRng(12252026);
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rng() - 0.5) * 38;
      positions[i * 3 + 1] = (rng() - 0.5) * 32;
      positions[i * 3 + 2] = 15 + rng() * 11; // 相机 z≈31.5，雪在镜头前 5~16 单位处
      sizes[i] = 0.55 + rng() * 1.05;
      phases[i] = rng();
      speeds[i] = 0.55 + rng() * 0.75;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 20), 40);
    return g;
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uPixelRatio: { value: 1 }, uOpacity: { value: 0 } }), []);

  useFrame((state, delta) => {
    if (!matRef.current) return;
    const st = useStore.getState();
    const active = st.landingPhase === 'tree' || st.landingPhase === 'morphing';
    const target = active ? 1 : 0;
    const u = matRef.current.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uPixelRatio.value = state.gl.getPixelRatio();
    u.uOpacity.value += (target - u.uOpacity.value) * (1 - Math.exp(-2.5 * Math.min(delta, 0.05)));
  });

  return (
    <points geometry={geo} frustumCulled={false} raycast={() => null} renderOrder={20}>
      <shaderMaterial
        ref={matRef}
        vertexShader={BOKEH_VERT}
        fragmentShader={BOKEH_FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        depthTest={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. 环绕圣诞树真实向上攀升的光环与螺旋星尘（2 draw calls，GPU/矩阵轻量驱动）  */
/* -------------------------------------------------------------------------- */

const HALO_VERT = /* glsl */ `
attribute float aFade;
varying vec3 vLocal;
varying float vFade;
void main() {
  vLocal = position;
  vFade = aFade;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const HALO_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
varying vec3 vLocal;
varying float vFade;
void main() {
  float r = length(vLocal.xz);
  float d = (r - 1.0) / 0.14;
  // 窄亮芯 + 宽柔光晕，边缘自然羽化
  float core = exp(-d * d * 14.0);
  float glow = 0.52 * exp(-d * d * 1.6);
  float ang = atan(vLocal.z, vLocal.x);
  // 沿环追逐的两道彗星流光
  float flow = pow(0.5 + 0.5 * sin(ang * 2.0 - uTime * 5.2), 5.0);
  float flow2 = pow(0.5 + 0.5 * sin(ang * 3.0 + uTime * 3.1 + 1.7), 8.0) * 0.5;
  float pulse = 0.78 + 0.22 * sin(uTime * 2.4 + ang);
  float energy = (core * (0.85 + 0.9 * flow + flow2) + glow * (0.6 + 0.7 * flow)) * pulse;
  vec3 deepGold = vec3(1.0, 0.56, 0.12);
  vec3 brightGold = vec3(1.0, 0.80, 0.42);
  vec3 col = mix(deepGold, brightGold, clamp(core * (0.45 + flow * 0.8), 0.0, 1.0)) * (0.86 + flow * 0.68);
  float a = clamp(energy, 0.0, 1.6) * vFade * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col * a, a);
}
`;

const SPIRAL_DUST_VERT = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
uniform float uBottomY;
uniform float uHeight;
attribute float aSeed;
attribute float aAngle;
attribute float aRnd;
varying float vAlpha;
varying float vWarm;
void main() {
  // 与主光环同一攀升节奏（0.075/s），自树底沿螺旋轨迹持续向上盘升
  float u = fract(aSeed + uTime * (0.075 + aRnd * 0.018));
  float y = uBottomY - 1.0 + u * (uHeight + 2.2);
  float envR = pow(max(0.0, 1.0 - min(u, 0.96)), 1.05) * 6.85 + 0.55;
  float ringOffset = 1.45 * (0.72 + 0.42 * aRnd);
  float r = envR + ringOffset * (aRnd < 0.42 ? 0.22 : 1.0);
  float orbitAngle = u * 12.56637 + aAngle;
  float wobble = sin(uTime * 1.4 + aSeed * 40.0) * 0.16;
  vec3 p = vec3(cos(orbitAngle) * (r + wobble), y, sin(orbitAngle) * (r + wobble));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = (12.0 + aRnd * 24.0) * uPixelRatio;
  gl_PointSize = size / max(2.0, -mv.z) * 14.0;
  float edge = smoothstep(0.0, 0.07, u) * (1.0 - smoothstep(0.83, 1.0, u));
  float tw = 0.65 + 0.35 * sin(uTime * 5.0 + aSeed * 90.0);
  vAlpha = edge * tw;
  vWarm = fract(aSeed * 17.3);
}
`;

const SPIRAL_DUST_FRAG = /* glsl */ `
uniform float uOpacity;
varying float vAlpha;
varying float vWarm;
void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float r = length(uv) * 2.0;
  if (r > 1.0) discard;
  float core = exp(-r * r * 9.0);
  float halo = 0.35 * exp(-r * r * 2.5);
  vec3 col = mix(vec3(1.0, 0.66, 0.22), vec3(1.0, 0.94, 0.74), vWarm);
  float a = (core + halo) * vAlpha * uOpacity * 0.85;
  gl_FragColor = vec4(col * a, a);
}
`;

const RING_COUNT = 4;

const RisingHalos: React.FC = () => {
  const groupRef = useRef<THREE.Group>(null);
  const ringImRef = useRef<THREE.InstancedMesh>(null);
  const ringMatRef = useRef<THREE.ShaderMaterial>(null);
  const dustMatRef = useRef<THREE.ShaderMaterial>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const ringStatesRef = useRef<Array<{ k: number; u: number; x: number; y: number; z: number; r: number }>>([]);

  const ringGeo = useMemo(() => {
    const g = new THREE.RingGeometry(0.86, 1.14, 192, 1);
    g.rotateX(-Math.PI / 2);
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(RING_COUNT).fill(0), 1);
    fade.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aFade', fade);
    return g;
  }, []);

  const dustGeo = useMemo(() => {
    const count = 1200;
    const rng = createRng(20261227);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const angles = new Float32Array(count);
    const rnds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      seeds[i] = rng();
      angles[i] = rng() * Math.PI * 2;
      rnds[i] = rng();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    g.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
    g.setAttribute('aRnd', new THREE.BufferAttribute(rnds, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 40);
    return g;
  }, []);

  useEffect(() => () => { ringGeo.dispose(); dustGeo.dispose(); }, [ringGeo, dustGeo]);

  const ringUniforms = useMemo(() => ({ uTime: { value: 0 }, uOpacity: { value: 0 } }), []);
  const dustUniforms = useMemo(() => ({
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uOpacity: { value: 0 },
    uBottomY: { value: PARTICLE_CONFIG.treeBottomY },
    uHeight: { value: PARTICLE_CONFIG.treeHeight },
  }), []);

  useEffect(() => {
    (window as unknown as Record<string, unknown>).__risingHalo = {
      sample: () => ringStatesRef.current.map((r) => ({ ...r })),
    };
  }, []);

  useFrame((state, delta) => {
    const im = ringImRef.current;
    const group = groupRef.current;
    if (!im || !group || !ringMatRef.current || !dustMatRef.current) return;
    const st = useStore.getState();
    const active = st.landingPhase === 'tree' || st.landingPhase === 'morphing';
    const targetOp = active ? Math.max(0, 1 - treeMotion.progress * 1.45) : 0;
    group.visible = targetOp > 0.015 && active;
    group.rotation.y = treeMotion.rotationY;

    const dt = Math.min(delta, 0.05);
    ringMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    ringMatRef.current.uniforms.uOpacity.value += (targetOp - ringMatRef.current.uniforms.uOpacity.value) * (1 - Math.exp(-4 * dt));
    dustMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    dustMatRef.current.uniforms.uPixelRatio.value = state.gl.getPixelRatio();
    dustMatRef.current.uniforms.uOpacity.value = ringMatRef.current.uniforms.uOpacity.value;
    if (!group.visible) return;

    const t = state.clock.elapsedTime;
    const bottomY = PARTICLE_CONFIG.treeBottomY;
    const topSpan = PARTICLE_CONFIG.treeHeight + 2.2;
    const fadeAttr = ringGeo.getAttribute('aFade') as THREE.InstancedBufferAttribute;
    const fadeArr = fadeAttr.array as Float32Array;
    const states: Array<{ k: number; u: number; x: number; y: number; z: number; r: number }> = [];

    for (let k = 0; k < RING_COUNT; k++) {
      // 相位均匀错开 1/4 周期，沿高度持续循环向上攀升（约 13.3 秒从树底攀到树尖）
      const u = (t * 0.075 + k / RING_COUNT) % 1;
      const y = bottomY - 1.0 + u * topSpan;
      const envR = Math.pow(Math.max(0, 1 - Math.min(u, 0.96)), 1.05) * 6.85 + 0.55;
      const R = envR + 1.45;
      // 光环中心沿螺旋小轨道绕树盘升，环面倾角同步进动，形成立体螺旋攀升感
      const orbitAngle = u * Math.PI * 4 + k * (Math.PI / 2);
      const orbitR = 0.36 * (1 - u * 0.5);
      const cx = Math.cos(orbitAngle) * orbitR;
      const cz = Math.sin(orbitAngle) * orbitR;
      dummy.position.set(cx, y, cz);
      dummy.rotation.set(
        Math.sin(orbitAngle * 0.5 + k * 0.8) * 0.11,
        orbitAngle * 0.3,
        Math.cos(orbitAngle * 0.5 + k * 0.8) * 0.11,
        'XYZ'
      );
      dummy.scale.set(R, 1, R);
      dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);

      const fade = Math.min(1, Math.max(0, u / 0.07)) * Math.min(1, Math.max(0, (1 - u) / 0.16));
      fadeArr[k] = fade;
      states.push({ k, u, x: cx, y, z: cz, r: R });
    }
    im.instanceMatrix.needsUpdate = true;
    fadeAttr.needsUpdate = true;
    ringStatesRef.current = states;
  });

  return (
    <group ref={groupRef} visible={false} raycast={() => null}>
      <instancedMesh ref={ringImRef} args={[ringGeo, undefined, RING_COUNT]} frustumCulled={false} raycast={() => null} renderOrder={4}>
        <shaderMaterial
          ref={ringMatRef}
          vertexShader={HALO_VERT}
          fragmentShader={HALO_FRAG}
          uniforms={ringUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </instancedMesh>
      <points geometry={dustGeo} frustumCulled={false} raycast={() => null} renderOrder={5}>
        <shaderMaterial
          ref={dustMatRef}
          vertexShader={SPIRAL_DUST_VERT}
          fragmentShader={SPIRAL_DUST_FRAG}
          uniforms={dustUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
};

// 旧静态贴树缎带不再挂载（避免与攀升光环叠圈显乱），保留代码供版本回溯
void GoldenRibbon;

export const LondonTreeDressing: React.FC = () => {
  return (
    <>
      <RisingHalos />
      <MirrorGround />
      <BokehSnow />
    </>
  );
};

export default LondonTreeDressing;
