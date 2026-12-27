/**
 * London Noel · 圣诞树高级装束与地面光影（V4.4 现代极简星环与攀升星尘版）
 * 1. 极细星环光线（TorusGeometry 发丝级细环，2 道盘旋攀升，非带状面片、无丝绸感）
 * 2. 有序螺旋攀升星尘流（3 条清晰流线等距排列的彗星亮核光粒，沿树冠外侧轨道持续向上爬升）
 * 3. 镜面霜雪冰湖地面（树影暖光倒影 + 接触暗角 AO + 钻石星霜闪烁，边缘完全渐隐）
 * 4. 前景大光圈散景雪（靠近镜头的柔焦雪花，营造电影镜头浅景深）
 * 全部为轻量 ShaderMaterial / 实例网格，星环 1 + 光珠流 4 + 地面 1 + 散景 1，全部轻量无面片带宽。
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useStore } from '../store/useStore';
import { treeMotion } from '../utils/treeMotion';
import { PARTICLE_CONFIG } from '../config/particles';
import { createRng } from './boughGeometry';

/* -------------------------------------------------------------------------- */
/* 1. 现代极简 · 极细攀升星环 + 有序螺旋攀升光粒流（共 2 draw calls）            */
/* -------------------------------------------------------------------------- */

const THIN_RING_VERT = /* glsl */ `
varying vec3 vLocal;
void main() {
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const THIN_RING_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uTint;
varying vec3 vLocal;
void main() {
  float ang = atan(vLocal.y, vLocal.x);
  // 细环上两段柔和流光（不画成宽丝带，只在发丝细线上移动亮度）
  float flow = pow(0.5 + 0.5 * sin(ang * 2.0 - uTime * 4.0), 3.0);
  float a = (0.42 + 0.58 * flow) * uOpacity;
  gl_FragColor = vec4(uTint * (0.9 + flow * 0.8), a);
}
`;

const STAR_DUST_VERT = /* glsl */ `
uniform float uTime;
uniform float uProjFactor;
uniform float uBottomY;
uniform float uHeight;
uniform float uLaneIndex;
uniform float uLaneCount;
attribute float aOffset; // 串内相对偏移（第 i 颗光珠在光珠串中的位置）
attribute float aRnd;
varying float vAlpha;
varying float vTone;
void main() {
  // 光珠列车模型：每串 14 颗光珠紧密集结，整串沿螺旋轨道从底到顶完整爬升
  // 不取模回卷：超出 [0,1] 的光珠直接隐藏，光珠串首尾依次驶入与穿出，绝无瞬移闪烁
  float headU = fract(uTime * 0.095 + uLaneIndex / uLaneCount + 0.13);
  float uRaw = headU - aOffset;
  float visFlag = step(0.0, uRaw) * step(uRaw, 1.0);
  float u = clamp(uRaw, 0.0, 1.0);
  float y = uBottomY - 0.8 + u * (uHeight + 2.0);

  // 树冠外侧干净螺旋轨道（半径约 envR + 1.15），脱离枝丛灯点，光珠轮廓清晰
  float envR = pow(max(0.0, 1.0 - min(u, 0.97)), 1.05) * 6.85 + 0.55;
  float r = envR + 1.15;
  float angle = u * 13.1947 + uLaneIndex * (6.2831853 / uLaneCount); // 随高度绕树 2.1 圈螺旋
  vec3 p = vec3(cos(angle) * r, y, sin(angle) * r);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  // 精灵画布对应世界尺寸约 0.78（其中实心光核直径约 0.28 世界单位 ≈ 8~10 CSS px，精致圆润不粗糊）
  gl_PointSize = 0.70 * uProjFactor / max(1.0, -mv.z);

  float edge = smoothstep(0.0, 0.045, uRaw) * (1.0 - smoothstep(0.92, 1.0, uRaw));
  float headBright = 1.0 - clamp(aOffset / 0.22, 0.0, 1.0) * 0.28; // 串头最亮，串尾略柔形成光流层次
  vAlpha = edge * visFlag * headBright;
  vTone = aRnd;
}
`;

const STAR_DUST_FRAG = /* glsl */ `
uniform float uOpacity;
varying float vAlpha;
varying float vTone;
void main() {
  // 亮核位于精灵上方 (0.5, 0.28)，下方拉出细长光束尾迹，视觉方向明确指向「向上攀升」
  vec2 p = (gl_PointCoord - vec2(0.5, 0.28)) * 2.0;
  float dCore = length(vec2(p.x * 1.08, p.y));
  float core = exp(-dCore * dCore * 42.0);
  float halo = 0.30 * exp(-dCore * dCore * 6.5);
  // 下方细光束尾迹（p.y > 0 向下延伸）：随距离快速变细变淡
  float tailW = max(0.0, p.y);
  float tail = step(0.0, p.y) * exp(-tailW * 2.6) * exp(-p.x * p.x / (0.014 + tailW * 0.04)) * 0.95;

  vec3 coreCol = vec3(1.0, 0.93, 0.76);
  vec3 tailCol = mix(vec3(1.0, 0.72, 0.28), vec3(1.0, 0.82, 0.48), vTone);
  vec3 col = coreCol * core * 1.7 + tailCol * (halo + tail);
  float a = (core + halo + tail) * vAlpha * uOpacity;
  if (a < 0.006) discard;
  gl_FragColor = vec4(col, a);
}
`;

const RING_COUNT = 2;
const LANES = 4;
const PER_LANE = 14;

const StarlightAscend: React.FC = () => {
  const groupRef = useRef<THREE.Group>(null);
  const ringImRef = useRef<THREE.InstancedMesh>(null);
  const ringMatRef = useRef<THREE.ShaderMaterial>(null);
  const dustMatRefs = useRef<Array<THREE.ShaderMaterial | null>>([]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const ringStatesRef = useRef<Array<{ k: number; u: number; x: number; y: number; z: number; r: number }>>([]);

  // 发丝级细环：管径仅为半径的 0.0045 倍（R=6 时线粗仅约 0.027 单位），杜绝一切宽面片与丝绸感
  const ringGeo = useMemo(() => {
    const g = new THREE.TorusGeometry(1, 0.0045, 8, 256);
    g.rotateX(Math.PI / 2);
    return g;
  }, []);

  // 4 串平行光珠队列（每串 14 颗紧密光珠），各自 uniform 道次偏移
  const dustGeos = useMemo(() => {
    const rng = createRng(20261228);
    return Array.from({ length: LANES }, () => {
      const positions = new Float32Array(PER_LANE * 3);
      const offsets = new Float32Array(PER_LANE);
      const rnds = new Float32Array(PER_LANE);
      for (let i = 0; i < PER_LANE; i++) {
        // 串内光珠间距约 0.0155（对应轨道弧长约 1.0 单位，尾迹相连又颗粒分明）
        offsets[i] = i * 0.0155;
        rnds[i] = rng();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      g.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 1));
      g.setAttribute('aRnd', new THREE.BufferAttribute(rnds, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 40);
      return g;
    });
  }, []);

  useEffect(() => () => { ringGeo.dispose(); dustGeos.forEach((g) => g.dispose()); }, [ringGeo, dustGeos]);

  const ringUniforms = useMemo(() => ({
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uTint: { value: new THREE.Color('#FFE6B8') },
  }), []);

  const dustUniformsArr = useMemo(() => {
    return Array.from({ length: LANES }, (_, i) => ({
      uTime: { value: 0 },
      uProjFactor: { value: 1000 },
      uOpacity: { value: 0 },
      uBottomY: { value: PARTICLE_CONFIG.treeBottomY },
      uHeight: { value: PARTICLE_CONFIG.treeHeight },
      uLaneIndex: { value: i },
      uLaneCount: { value: LANES },
    }));
  }, []);

  useEffect(() => {
    (window as unknown as Record<string, unknown>).__risingHalo = {
      sample: () => ringStatesRef.current.map((r) => ({ ...r })),
    };
  }, []);

  useFrame((state, delta) => {
    const im = ringImRef.current;
    const group = groupRef.current;
    if (!im || !group || !ringMatRef.current) return;
    const st = useStore.getState();
    const active = st.landingPhase === 'tree' || st.landingPhase === 'morphing';
    const targetOp = active ? Math.max(0, 1 - treeMotion.progress * 1.45) : 0;
    group.visible = targetOp > 0.015 && active;

    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    ringMatRef.current.uniforms.uTime.value = t;
    ringMatRef.current.uniforms.uOpacity.value += (targetOp - ringMatRef.current.uniforms.uOpacity.value) * (1 - Math.exp(-4 * dt));
    const curOp = ringMatRef.current.uniforms.uOpacity.value as number;

    // 精确透视点大小系数：viewportHeightPx / (2 * tan(fov/2))，除以 distance 得到像素
    const sizeH = state.gl.domElement.height; // drawingBufferHeight 含像素比，直接用物理像素高度
    const fovRad = THREE.MathUtils.degToRad((state.camera as THREE.PerspectiveCamera).fov || 45);
    const projFactor = (sizeH * 0.5) / Math.tan(fovRad * 0.5);
    for (let i = 0; i < LANES; i++) {
      const m = dustMatRefs.current[i];
      if (!m) continue;
      m.uniforms.uTime.value = t;
      m.uniforms.uProjFactor.value = projFactor;
      m.uniforms.uOpacity.value = curOp;
    }

    if (!group.visible) return;

    const bottomY = PARTICLE_CONFIG.treeBottomY;
    const topSpan = PARTICLE_CONFIG.treeHeight + 2.0;
    const states: Array<{ k: number; u: number; x: number; y: number; z: number; r: number }> = [];

    for (let k = 0; k < RING_COUNT; k++) {
      // 2 道极细星环在高度上错开半周期（约 11.4 秒一圈持续攀升）
      const u = (t * 0.088 + k * 0.5) % 1;
      const y = bottomY - 0.8 + u * topSpan;
      const envR = Math.pow(Math.max(0, 1 - Math.min(u, 0.97)), 1.05) * 6.85 + 0.55;
      const R = envR + 1.05;
      // 极细环中心仅作轻微公转偏移，倾角固定 11° 优雅稳定
      const orbitAngle = u * Math.PI * 4 + k * Math.PI;
      const cx = Math.cos(orbitAngle) * 0.25;
      const cz = Math.sin(orbitAngle) * 0.25;
      dummy.position.set(cx, y, cz);
      dummy.rotation.set(0.19, orbitAngle * 0.15, 0.07, 'XYZ');
      dummy.scale.set(R, R, R);
      dummy.updateMatrix();
      im.setMatrixAt(k, dummy.matrix);
      states.push({ k, u, x: cx, y, z: cz, r: R });
    }
    im.instanceMatrix.needsUpdate = true;
    ringStatesRef.current = states;
  });

  return (
    <group ref={groupRef} visible={false} raycast={() => null}>
      <instancedMesh ref={ringImRef} args={[ringGeo, undefined, RING_COUNT]} frustumCulled={false} raycast={() => null} renderOrder={4}>
        <shaderMaterial
          ref={ringMatRef}
          vertexShader={THIN_RING_VERT}
          fragmentShader={THIN_RING_FRAG}
          uniforms={ringUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </instancedMesh>
      {dustGeos.map((g, i) => (
        <points key={i} geometry={g} frustumCulled={false} raycast={() => null} renderOrder={5}>
          <shaderMaterial
            ref={(el) => { dustMatRefs.current[i] = el; }}
            vertexShader={STAR_DUST_VERT}
            fragmentShader={STAR_DUST_FRAG}
            uniforms={dustUniformsArr[i]}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      ))}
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

export const LondonTreeDressing: React.FC = () => {
  return (
    <>
      <StarlightAscend />
      <MirrorGround />
      <BokehSnow />
    </>
  );
};

export default LondonTreeDressing;
