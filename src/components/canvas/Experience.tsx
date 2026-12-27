import React, { useRef, useEffect } from 'react';
import { OrbitControls as DreiOrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { TreeParticles } from './TreeParticles';
import { LondonTreeDressing } from '../../fancy/LondonTreeDressing';
import { CameraController } from './CameraController';
import { useStore } from '../../store/useStore';
import { PhotoData } from '../../types';
import { GlobalVideoController } from './GlobalVideoController';
import { CAMERA_CONFIG, SCENE_CONFIG } from '../../config';
import { getResponsiveValue } from '../../utils/responsiveUtils';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

interface ExperienceProps {
    rotationSpeed: number;
    photos: PhotoData[];
    onToggleExplosion: () => void;
    visible?: boolean;
}

/**
 * Experience - 场景编排（零 Zustand React 订阅版）
 * 爆炸、悬停、聚焦、复位锁、着陆阶段统一在 useFrame(-2) 通过 getState() 读取并直接写 Three/Drei 对象，
 * 爆炸/收拢/照片悬停/点击特写/视频播放全程 0 次 Experience React 重渲染、0 次 Canvas 子树 diff。
 */
export const Experience = React.memo(({ rotationSpeed, photos, onToggleExplosion, visible = true }: ExperienceProps) => {
    const { camera } = useThree();
    const controlsRef = useRef<OrbitControlsImpl>(null);
    const resetAnimRef = useRef<{
        startTime: number;
        startPos: THREE.Vector3;
        startTarget: THREE.Vector3;
    } | null>(null);
    const defaultLookRef = useRef(new THREE.Vector3(...CAMERA_CONFIG.default.lookAt));
    const prevExplodedRef = useRef<boolean>(useStore.getState().isExploded);

    // 初始化相机朝向（与 OrbitControls target 一致，旋转不跑偏）
    useEffect(() => {
        camera.position.set(...(getResponsiveValue(CAMERA_CONFIG.default.position) as [number, number, number]));
        camera.lookAt(defaultLookRef.current);
        if (controlsRef.current) {
            controlsRef.current.target.copy(defaultLookRef.current);
            controlsRef.current.update();
        }
    }, [camera, defaultLookRef]);

    // 组件卸载时释放复位锁，杜绝锁死相机
    useEffect(() => () => {
        useStore.getState().setResetLock(false);
    }, []);

    useFrame(() => {
        const controls = controlsRef.current;
        const st = useStore.getState();
        const isExploded = st.isExploded;

        // 爆炸 true -> false：启动 1100ms 相机平滑归位（performance.now 计时）
        if (prevExplodedRef.current && !isExploded) {
            resetAnimRef.current = {
                startTime: performance.now(),
                startPos: camera.position.clone(),
                startTarget: controls ? controls.target.clone() : defaultLookRef.current.clone(),
            };
            st.setResetLock(true);
        }
        prevExplodedRef.current = isExploded;

        if (controls) {
            controls.autoRotate = false;
            controls.autoRotateSpeed = SCENE_CONFIG.orbitControls.autoRotateSpeed;
        }

        const anim = resetAnimRef.current;
        if (anim) {
            if (controls) controls.enabled = false;
            const duration = CAMERA_CONFIG.transition.resetAnimationDuration || 1100;
            const p = Math.min((performance.now() - anim.startTime) / duration, 1);
            const e = 1 - Math.pow(1 - p, 3);
            const defPosArr = getResponsiveValue(CAMERA_CONFIG.default.position) as readonly [number, number, number];
            camera.position.set(
                anim.startPos.x + (defPosArr[0] - anim.startPos.x) * e,
                anim.startPos.y + (defPosArr[1] - anim.startPos.y) * e,
                anim.startPos.z + (defPosArr[2] - anim.startPos.z) * e
            );
            camera.lookAt(defaultLookRef.current);
            if (controls) {
                controls.target.lerpVectors(anim.startTarget, defaultLookRef.current, e);
                controls.update();
            }
            if (p >= 1) {
                resetAnimRef.current = null;
                useStore.getState().setResetLock(false);
            }
            return;
        }

        if (controls) {
            controls.enabled =
                visible &&
                st.landingPhase === 'tree' &&
                !st.isResetLocked;
        }
    }, -2);

    return (
        <>
            <DreiOrbitControls
                ref={controlsRef}
                makeDefault
                enabled={false}
                enableDamping
                dampingFactor={0.06}
                enableRotate={true}
                enablePan={SCENE_CONFIG.orbitControls.enablePan}
                minDistance={SCENE_CONFIG.orbitControls.minDistance}
                maxDistance={CAMERA_CONFIG.limits.maxDistance}
                minPolarAngle={SCENE_CONFIG.orbitControls.minPolarAngle}
                maxPolarAngle={SCENE_CONFIG.orbitControls.maxPolarAngle}
                enableZoom={SCENE_CONFIG.orbitControls.enableZoom}
                autoRotate={false}
                autoRotateSpeed={SCENE_CONFIG.orbitControls.autoRotateSpeed}
            />

            <TreeParticles
                rotationSpeed={rotationSpeed}
                onParticlesClick={onToggleExplosion}
                photos={photos}
                visible={visible}
            />

            <LondonTreeDressing />

            <CameraController />
            <GlobalVideoController />
        </>
    );
});
