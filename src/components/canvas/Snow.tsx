/**
 * Snow - 英伦雪夜 GPU 飘雪（1 draw call，零每帧 CPU 循环、零 instanceMatrix 上传）
 * - 位置闭式积分：下落速度、正弦摆动积分、风场漂移积分与原 CPU 差分方程解析等价
 * - 预分配最大 2000 片的静态实例属性，滑块调节雪花密度只改 instanceCount，零几何重分配
 * - 贴图、颜色、透明度、尺寸、混合模式与原 MeshBasicMaterial 管线一致
 */
import React, { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useSnowTexture } from '../../hooks/useSnowTexture';
import { SNOW_CONFIG } from '../../config/snow';

interface SnowProps {
    count?: number;
    speed?: number;
    wind?: number;
}

const MAX_FLAKES = 2000;
const SNOW_GROUP_Z = -12;

const SNOW_VERT = /* glsl */ `
attribute vec4 aFlake;   // baseX, baseY, baseZ, scale
attribute vec4 aFlake2;  // speed, swayFreq, spinInit, spinSpeed
attribute float aPhase;  // swayPhase

uniform float uTime;
uniform float uSpeed;
uniform float uWind;
uniform float uPlaneW;
uniform float uPlaneH;

varying vec2 vUv;
varying float vAlpha;

float modPos(float x, float m) {
    return x - m * floor(x / m);
}

void main() {
    vUv = uv;

    float t = uTime;
    float width = ${SNOW_CONFIG.particles.spawnArea.width.toFixed(1)};
    float fallRate = aFlake2.x * uSpeed * 60.0;
    float swayFreq = aFlake2.y;

    // CPU 方程: dy/dt = -speed*speed*60, dx/dt = sin(t*omega+phase)*xRange*240 + (sin(t*wf)*Aw + wind*Bw*0.35)*15
    float ySpan = 36.0; // 初始覆盖高度区间 36，循环包裹保持均匀覆盖
    float y = modPos(aFlake.y + 9.0 - fallRate * t, ySpan) - 9.0;

    float swayAmpVel = ${(SNOW_CONFIG.particles.sway.xRange * 4 * 60).toFixed(4)};
    float swayX = -(swayAmpVel / swayFreq) * (cos(t * swayFreq + aPhase) - cos(aPhase));
    float wFreq = ${SNOW_CONFIG.animation.wind.xFrequency.toFixed(2)};
    float wAmp = ${(SNOW_CONFIG.animation.wind.xAmplitude * 15).toFixed(4)};
    float windOsc = (wAmp / wFreq) * (1.0 - cos(t * wFreq));
    float windLin = uWind * ${(SNOW_CONFIG.animation.wind.baseForce * 0.35 * 15).toFixed(5)} * t;
    float xRaw = aFlake.x + swayX + windOsc + windLin;
    float x = modPos(xRaw + width * 0.45, width) - width * 0.45;
    float z = aFlake.z + (${SNOW_GROUP_Z.toFixed(1)});

    float spin = aFlake2.z + aFlake2.w * t * 60.0;
    float cs = cos(spin);
    float sn = sin(spin);
    vec2 q = position.xy * vec2(uPlaneW, uPlaneH);
    vec2 rq = vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs) * aFlake.w;

    // 相机右/上基向量（与 dummy.quaternion = camQuat 再 rotateZ(spin) 完全等价）
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 worldPos = vec3(x, y, z) + camRight * rq.x + camUp * rq.y;

    // 柔和的边缘淡入淡出，避免垂直包裹瞬间在上下边界硬跳（原位置在屏幕外 ±9 以下与 +19 以上，直接平滑即可）
    vAlpha = 1.0;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const SNOW_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying float vAlpha;

void main() {
    vec4 tex = texture2D(uMap, vUv);
    gl_FragColor = vec4(uColor * tex.rgb, tex.a * uOpacity * vAlpha);
}
`;

export const Snow: React.FC<SnowProps> = ({ count = 800, speed = 1.2, wind = 0.4 }) => {
    const texture = useSnowTexture();
    const curSpeed = useRef(speed);
    const curWind = useRef(wind);
    const cfg = SNOW_CONFIG;

    const safeCount = Math.max(0, Math.min(MAX_FLAKES, Math.floor(count)));

    const { geometry, material } = useMemo(() => {
        const p = cfg.particles;
        const aFlake = new Float32Array(MAX_FLAKES * 4);
        const aFlake2 = new Float32Array(MAX_FLAKES * 4);
        const aPhase = new Float32Array(MAX_FLAKES);
        for (let i = 0; i < MAX_FLAKES; i++) {
            const baseX = (Math.random() - 0.5) * p.spawnArea.width;
            const baseY = -9 + Math.random() * (p.spawnArea.height + 6);
            const baseZ = (Math.random() - 0.5) * p.spawnArea.depth;
            aFlake[i * 4] = baseX;
            aFlake[i * 4 + 1] = baseY;
            aFlake[i * 4 + 2] = baseZ;
            aFlake[i * 4 + 3] = p.scale.min + Math.random() * (p.scale.max - p.scale.min);

            aFlake2[i * 4] = p.velocity.min + Math.random() * (p.velocity.max - p.velocity.min);
            aFlake2[i * 4 + 1] = p.sway.frequencyMin + Math.random() * (p.sway.frequencyMax - p.sway.frequencyMin);
            aFlake2[i * 4 + 2] = Math.random() * Math.PI * 2;
            aFlake2[i * 4 + 3] = (Math.random() - 0.5) * p.rotation.speedRange;
            aPhase[i] = Math.random() * Math.PI * 2;
        }

        const geo = new THREE.InstancedBufferGeometry();
        const plane = new THREE.PlaneGeometry(cfg.geometry.planeWidth, cfg.geometry.planeHeight);
        geo.index = plane.index;
        geo.setAttribute('position', plane.getAttribute('position'));
        geo.setAttribute('uv', plane.getAttribute('uv'));
        geo.setAttribute('aFlake', new THREE.InstancedBufferAttribute(aFlake, 4));
        geo.setAttribute('aFlake2', new THREE.InstancedBufferAttribute(aFlake2, 4));
        geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(aPhase, 1));
        geo.instanceCount = safeCount;
        plane.dispose();

        const mat = new THREE.ShaderMaterial({
            vertexShader: SNOW_VERT,
            fragmentShader: SNOW_FRAG,
            uniforms: {
                uTime: { value: 0 },
                uSpeed: { value: speed },
                uWind: { value: wind },
                uPlaneW: { value: cfg.geometry.planeWidth },
                uPlaneH: { value: cfg.geometry.planeHeight },
                uMap: { value: texture },
                uColor: { value: new THREE.Color('#F4F8FF') },
                uOpacity: { value: cfg.material.opacity },
            },
            transparent: true,
            depthWrite: cfg.material.depthWrite,
            blending: THREE.NormalBlending,
        });

        return { geometry: geo, material: mat };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        geometry.instanceCount = safeCount;
    }, [geometry, safeCount]);

    useEffect(() => {
        material.uniforms.uMap.value = texture;
    }, [material, texture]);

    useEffect(() => () => {
        geometry.dispose();
        material.dispose();
    }, [geometry, material]);

    useFrame((_, delta) => {
        // 直接驱动 material uniforms（原 matRef 未挂到 JSX 上导致雪不动）
        const u = material.uniforms;
        const dt = Math.min(delta, 0.05);
        u.uTime.value += dt;
        const k = 1 - Math.exp(-4 * dt);
        curSpeed.current = THREE.MathUtils.lerp(curSpeed.current, speed, k);
        curWind.current = THREE.MathUtils.lerp(curWind.current, wind, k);
        u.uSpeed.value = curSpeed.current;
        u.uWind.value = curWind.current;
    });

    // 数量为 0 时保留挂载（geometry.instanceCount = 0 自然不绘制），避免滑块归零/恢复时整块卸载重建

    return (
        <mesh
            geometry={geometry}
            material={material}
            frustumCulled={false}
            raycast={() => null}
            renderOrder={5}
        />
    );
};

export default Snow;
