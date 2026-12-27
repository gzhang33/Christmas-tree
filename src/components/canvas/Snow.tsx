/**
 * Snow - 干净柔和的雪夜飘雪
 * 单 InstancedMesh（1 draw call），相机朝向 billboard 避免侧看白线，初始雪片已铺满视野。
 */
import React, { useMemo, useRef, useLayoutEffect } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useSnowTexture } from '../../hooks/useSnowTexture';
import { SNOW_CONFIG } from '../../config/snow';

interface SnowProps {
    count?: number;
    speed?: number;
    wind?: number;
}

interface FlakeData {
    x: number; y: number; z: number;
    speed: number;
    spin: number;
    spinSpeed: number;
    swayFreq: number;
    swayPhase: number;
    scale: number;
}

const SNOW_GROUP_Z = -12; // 整体后移，远离相机（相机 z≈30），杜绝贴脸糊屏大白块

export const Snow: React.FC<SnowProps> = ({ count = 800, speed = 1.0, wind = 0.5 }) => {
    const meshRef = useRef<THREE.InstancedMesh>(null);
    const texture = useSnowTexture();
    const dummy = useMemo(() => new THREE.Object3D(), []);
    const cfg = SNOW_CONFIG;

    const safeCount = Math.max(0, Math.min(2000, Math.floor(count)));

    const flakes = useMemo<FlakeData[]>(() => {
        const arr: FlakeData[] = [];
        const p = cfg.particles;
        for (let i = 0; i < safeCount; i++) {
            arr.push({
                x: (Math.random() - 0.5) * p.spawnArea.width,
                // 初始即铺满可见高度区间 [-9, +19]，加载第一帧就是漫天雪夜
                y: -9 + Math.random() * (p.spawnArea.height + 6),
                z: (Math.random() - 0.5) * p.spawnArea.depth,
                speed: p.velocity.min + Math.random() * (p.velocity.max - p.velocity.min),
                spin: Math.random() * Math.PI * 2,
                spinSpeed: (Math.random() - 0.5) * p.rotation.speedRange,
                swayFreq: p.sway.frequencyMin + Math.random() * (p.sway.frequencyMax - p.sway.frequencyMin),
                swayPhase: Math.random() * Math.PI * 2,
                scale: p.scale.min + Math.random() * (p.scale.max - p.scale.min),
            });
        }
        return arr;
    }, [safeCount, cfg]);

    useLayoutEffect(() => {
        if (!meshRef.current) return;
        for (let i = 0; i < flakes.length; i++) {
            const f = flakes[i];
            dummy.position.set(f.x, f.y, f.z);
            dummy.scale.setScalar(f.scale);
            dummy.updateMatrix();
            meshRef.current.setMatrixAt(i, dummy.matrix);
        }
        meshRef.current.instanceMatrix.needsUpdate = true;
    }, [flakes, dummy]);

    useFrame((state, delta) => {
        const mesh = meshRef.current;
        if (!mesh || !mesh.visible) return;
        const dt = Math.min(delta, 0.05);
        const time = state.clock.elapsedTime;
        const p = cfg.particles;
        const windCfg = cfg.animation.wind;
        const resetCfg = cfg.animation.reset;
        const windDrift = Math.sin(time * windCfg.xFrequency) * windCfg.xAmplitude + wind * windCfg.baseForce * 0.35;
        const camQuat = state.camera.quaternion;

        for (let i = 0; i < flakes.length; i++) {
            const f = flakes[i];
            f.y -= f.speed * speed * dt * 60;
            const swayX = Math.sin(time * f.swayFreq + f.swayPhase) * p.sway.xRange * 4 * dt * 60;
            f.x += (swayX + windDrift * dt * 60 * 0.25);
            f.spin += f.spinSpeed * dt * 60;

            if (f.y < resetCfg.yThreshold) {
                f.y = resetCfg.respawnYMin + Math.random() * (resetCfg.respawnYMax - resetCfg.respawnYMin);
                f.x = (Math.random() - 0.5) * p.spawnArea.width;
                f.z = (Math.random() - 0.5) * p.spawnArea.depth;
            }
            // 水平环绕包裹，避免风吹偏后一侧无雪
            if (f.x > p.spawnArea.width * 0.55) f.x -= p.spawnArea.width;
            if (f.x < -p.spawnArea.width * 0.55) f.x += p.spawnArea.width;

            // 朝向相机再绕自身法线旋转（无侧看细线）
            dummy.position.set(f.x, f.y, f.z + SNOW_GROUP_Z);
            dummy.quaternion.copy(camQuat);
            dummy.rotateZ(f.spin);
            dummy.scale.setScalar(f.scale);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
    });

    if (safeCount === 0) return null;

    return (
        <instancedMesh
            ref={meshRef}
            args={[undefined, undefined, safeCount]}
            frustumCulled={false}
            raycast={() => null}
        >
            <planeGeometry args={[cfg.geometry.planeWidth, cfg.geometry.planeHeight]} />
            <meshBasicMaterial
                map={texture}
                color="#F4F8FF"
                transparent={cfg.material.transparent}
                opacity={cfg.material.opacity}
                depthWrite={cfg.material.depthWrite}
                blending={THREE.NormalBlending}
                toneMapped={false}
            />
        </instancedMesh>
    );
};

export default Snow;
