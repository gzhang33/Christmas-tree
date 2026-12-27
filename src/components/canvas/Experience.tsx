import React, { useRef, useEffect } from 'react';
import { OrbitControls as DreiOrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { TreeParticles } from './TreeParticles';
import { CameraController } from './CameraController';
import { useStore } from '../../store/useStore';
import { UIState } from '../../types';
import { GlobalVideoController } from './GlobalVideoController';
import { CAMERA_CONFIG, SCENE_CONFIG } from '../../config';
import { getResponsiveValue } from '../../utils/responsiveUtils';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

interface ExperienceProps {
    uiState: UIState;
    visible?: boolean;
}

export const Experience = React.memo(({ uiState, visible = true }: ExperienceProps) => {
    const { config, isExploded, toggleExplosion, photos } = uiState;
    const hoveredPhotoInstanceId = useStore((s) => s.hoveredPhotoInstanceId);
    const activePhoto = useStore((s) => s.activePhoto);
    const playingVideoInHover = useStore((s) => s.playingVideoInHover);
    const isResetLocked = useStore((s) => s.isResetLocked);
    const landingPhase = useStore((s) => s.landingPhase);

    const { camera } = useThree();
    const controlsRef = useRef<OrbitControlsImpl>(null);
    const resetAnimRef = useRef<{
        startTime: number;
        startPos: THREE.Vector3;
        targetPos: THREE.Vector3;
    } | null>(null);
    const defaultLook = new THREE.Vector3(...CAMERA_CONFIG.default.lookAt);

    // 初始化相机朝向（与 OrbitControls target 一致，旋转不跑偏）
    useEffect(() => {
        camera.position.set(...(getResponsiveValue(CAMERA_CONFIG.default.position) as [number, number, number]));
        camera.lookAt(defaultLook);
        if (controlsRef.current) {
            controlsRef.current.target.copy(defaultLook);
            controlsRef.current.update();
        }
    }, [camera]); // eslint-disable-line react-hooks/exhaustive-deps

    // 还原圣诞树时平滑把相机拉回默认机位（performance.now 计时，带兜底解锁）
    const prevExplodedRef = useRef(isExploded);
    useEffect(() => {
        if (prevExplodedRef.current && !isExploded) {
            resetAnimRef.current = {
                startTime: performance.now(),
                startPos: camera.position.clone(),
                targetPos: new THREE.Vector3(...(getResponsiveValue(CAMERA_CONFIG.default.position) as [number, number, number])),
            };
        }
        prevExplodedRef.current = isExploded;
    }, [isExploded, camera]);

    // 组件卸载时释放复位锁，杜绝锁死相机
    useEffect(() => () => {
        useStore.getState().setResetLock(false);
        document.body.style.cursor = 'auto';
    }, []);

    useFrame(() => {
        const anim = resetAnimRef.current;
        if (!anim) return;
        const duration = CAMERA_CONFIG.transition.resetAnimationDuration || 1100;
        const p = Math.min((performance.now() - anim.startTime) / duration, 1);
        const e = 1 - Math.pow(1 - p, 3);

        camera.position.lerpVectors(anim.startPos, anim.targetPos, e);
        camera.lookAt(defaultLook);

        if (p >= 1) {
            resetAnimRef.current = null;
            if (controlsRef.current) {
                controlsRef.current.target.copy(defaultLook);
                controlsRef.current.update();
            }
            useStore.getState().setResetLock(false);
        }
    });

    const controlsEnabled =
        visible &&
        landingPhase === 'tree' &&
        !activePhoto &&
        !playingVideoInHover &&
        !isResetLocked;

    return (
        <>
            <DreiOrbitControls
                ref={controlsRef}
                makeDefault
                enabled={controlsEnabled}
                enableDamping
                dampingFactor={0.06}
                enableRotate={true}
                enablePan={SCENE_CONFIG.orbitControls.enablePan}
                minDistance={SCENE_CONFIG.orbitControls.minDistance}
                maxDistance={CAMERA_CONFIG.limits.maxDistance}
                minPolarAngle={SCENE_CONFIG.orbitControls.minPolarAngle}
                maxPolarAngle={SCENE_CONFIG.orbitControls.maxPolarAngle}
                enableZoom={SCENE_CONFIG.orbitControls.enableZoom}
                autoRotate={isExploded && hoveredPhotoInstanceId === null && !activePhoto && !playingVideoInHover && landingPhase === 'tree'}
                autoRotateSpeed={SCENE_CONFIG.orbitControls.autoRotateSpeed}
            />

            <TreeParticles
                isExploded={isExploded}
                config={config}
                onParticlesClick={toggleExplosion}
                photos={photos}
                visible={visible}
            />

            <CameraController />
            <GlobalVideoController />
        </>
    );
});
