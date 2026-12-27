/**
 * Floor - 无边框柔和雪夜月光池与树下暖金光晕（径向透明渐变，无硬地平线）
 */
import React, { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useStore } from '../../store/useStore';
import { SCENE_CONFIG } from '../../config';
import { treeMotion } from '../../utils/treeMotion';

const createRadialAlphaTexture = (): THREE.CanvasTexture => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.52)');
    grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.24)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.08)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
};

const createWarmGlowTexture = (): THREE.CanvasTexture => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 218, 130, 0.75)');
    grad.addColorStop(0.26, 'rgba(245, 196, 81, 0.36)');
    grad.addColorStop(0.58, 'rgba(180, 160, 110, 0.1)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
};

export const Floor: React.FC = () => {
    const snowGlowRef = useRef<THREE.MeshBasicMaterial>(null);
    const warmGlowRef = useRef<THREE.MeshBasicMaterial>(null);

    const radialTex = useMemo(() => createRadialAlphaTexture(), []);
    const warmTex = useMemo(() => createWarmGlowTexture(), []);
    useEffect(() => () => { radialTex.dispose(); warmTex.dispose(); }, [radialTex, warmTex]);

    useFrame((_, delta) => {
        const { landingPhase, isExploded } = useStore.getState();
        const active = (landingPhase === 'morphing' || landingPhase === 'tree') && !isExploded;
        const presence = active ? THREE.MathUtils.clamp(1 - treeMotion.progress * 1.4, 0, 1) : 0;
        const k = Math.min(delta * 3, 1);
        if (snowGlowRef.current) {
            snowGlowRef.current.opacity = THREE.MathUtils.lerp(snowGlowRef.current.opacity, presence * 0.42, k);
        }
        if (warmGlowRef.current) {
            warmGlowRef.current.opacity = THREE.MathUtils.lerp(warmGlowRef.current.opacity, presence * 0.62, k);
        }
    });

    return (
        <group position={SCENE_CONFIG.floor.position as [number, number, number]} raycast={() => null}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} raycast={() => null}>
                <planeGeometry args={[62, 62]} />
                <meshBasicMaterial
                    ref={snowGlowRef}
                    map={radialTex}
                    color="#3B6A9E"
                    transparent
                    opacity={0}
                    depthWrite={false}
                />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0.8]} raycast={() => null}>
                <planeGeometry args={[19, 19]} />
                <meshBasicMaterial
                    ref={warmGlowRef}
                    map={warmTex}
                    transparent
                    opacity={0}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                />
            </mesh>
        </group>
    );
};
