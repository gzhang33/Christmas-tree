import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Environment, Lightformer, Stars } from '@react-three/drei';
import { Experience } from '../canvas/Experience';
import { Snow } from '../canvas/Snow';
import { CinematicEffects } from '../canvas/CinematicEffects';
import { Floor } from '../canvas/Floor';
import { SnowFloor } from '../canvas/SnowFloor';
import { ShaderWarmup } from '../canvas/ShaderWarmup';
import { UniversalParticleSystemComponent } from '../canvas/UniversalParticleSystem';
import { ScatterText3D } from '../canvas/ScatterText3D';
import { usePerformanceMonitor, PerformanceData } from '../canvas/PerformanceMonitor';
import { UIState, AppConfig } from '../../types';
import { useStore } from '../../store/useStore';
import { CAMERA_CONFIG, SCENE_CONFIG } from '../../config';
import { getResponsiveValue } from '../../utils/responsiveUtils';
import { ErrorBoundary } from '../utils/ErrorBoundary';
import { GiftBoxes } from '../canvas/GiftBoxes';
import { LANDING_CONFIG } from '../../config/landing';

interface SceneContainerProps {
    uiState: UIState;
    config: AppConfig;
    estimatedParticleCount: number;
    onPerformanceUpdate: (data: Partial<PerformanceData>) => void;
}

const PerformanceMonitorWrapper: React.FC<{
    particleCount: number;
    onUpdate: (data: Partial<PerformanceData>) => void;
}> = ({ particleCount, onUpdate }) => {
    const { TrackerComponent, updateData } = usePerformanceMonitor();
    const onUpdateRef = useRef(onUpdate);

    useEffect(() => { onUpdateRef.current = onUpdate; }, [onUpdate]);
    useEffect(() => { onUpdateRef.current({ particleCount }); }, [particleCount]);

    return (
        <TrackerComponent
            onUpdate={(data) => {
                updateData(data);
                onUpdateRef.current({ ...data, particleCount });
            }}
        />
    );
};

/**
 * DynamicDPRController
 * - 走 R3F 原生 setDpr（同步 EffectComposer 渲染目标尺寸），绝不绕过 setPixelRatio 导致 composer 与画布失配
 * - 稳态桌面 min(devicePixelRatio, 1.5) 保证画面锐利（基线卡在 0.9 导致 1296×810 模糊），移动 1.0
 * - 形变过渡期间最多降到 1.0（不低于 1.0），且只在目标值变化时 setDpr
 */
const DynamicDPRController: React.FC = () => {
    const { setDpr } = useThree();
    const landingPhase = useStore((s) => s.landingPhase);
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

    const steadyDPR = isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    const targetDPR = landingPhase === 'morphing' ? Math.min(steadyDPR, 1) : steadyDPR;

    useEffect(() => {
        setDpr(targetDPR);
    }, [targetDPR, setDpr]);

    return null;
};

const FrameloopController: React.FC = () => {
    const isAppInBackgroundStore = useStore((s) => s.isAppInBackground);
    const { invalidate } = useThree();

    useEffect(() => {
        if (!window.__IS_BACKGROUND__ && !isAppInBackgroundStore) invalidate();
    }, [isAppInBackgroundStore, invalidate]);

    useFrame(() => {
        if (!window.__IS_BACKGROUND__ && !isAppInBackgroundStore) invalidate();
    });

    return null;
};

/**
 * SceneEnvironment - 100% 本地程序化光照与反射（零外部 HDRI 下载）
 * - Lightformer 烘焙一张 64px 立方环境贴图：给 GLB 礼盒与金属装饰温润的暖金/月光反射
 * - 星空 Stars 与三盏冷暖柔光 + 树心暖金点光
 */
const SceneEnvironment: React.FC = () => {
    const keyLightRef = useRef<THREE.DirectionalLight>(null);

    useFrame((_, delta) => {
        const st = useStore.getState();
        const hovered = st.hoveredPhotoInstanceId !== null || !!st.playingVideoInHover;
        const factor = hovered ? 0.62 : 1.0;
        if (keyLightRef.current) {
            keyLightRef.current.intensity = THREE.MathUtils.lerp(
                keyLightRef.current.intensity,
                SCENE_CONFIG.lighting.mainSpot.intensity * factor,
                1 - Math.exp(-4 * delta)
            );
        }
    });

    return (
        <>
            <ambientLight intensity={0.8} color="#DCE8FF" />
            <directionalLight ref={keyLightRef} position={[8, 18, 12]} intensity={1.4} color="#FFE8C2" />
            <directionalLight position={[-10, 10, 8]} intensity={0.85} color="#BFD9FF" />
            <pointLight position={[0, 1.2, 3.2]} intensity={14} distance={24} decay={2} color="#FFBE55" />

            <Environment resolution={64} frames={1}>
                <Lightformer form="rect" intensity={2.2} color="#FFE3B0" position={[6, 10, 8]} scale={[8, 8, 1]} />
                <Lightformer form="rect" intensity={1.4} color="#C9DEFF" position={[-8, 6, -6]} scale={[10, 10, 1]} />
                <Lightformer form="ring" intensity={1.6} color="#FFF1D0" position={[0, 14, 4]} scale={[6, 6, 1]} />
                <Lightformer form="rect" intensity={1.0} color="#FFCF7A" position={[0, -6, 10]} scale={[12, 3, 1]} />
            </Environment>

            <Stars
                radius={SCENE_CONFIG.environment.stars.radius}
                depth={SCENE_CONFIG.environment.stars.depth}
                count={SCENE_CONFIG.environment.stars.count}
                factor={SCENE_CONFIG.environment.stars.factor}
                saturation={SCENE_CONFIG.environment.stars.saturation}
                fade={SCENE_CONFIG.environment.stars.fade}
                speed={SCENE_CONFIG.environment.stars.speed}
            />
        </>
    );
};

export const SceneContainer: React.FC<SceneContainerProps> = React.memo(({
    uiState,
    config,
    estimatedParticleCount,
    onPerformanceUpdate,
}) => {
    const landingPhase = useStore((s) => s.landingPhase);
    const userName = useStore((s) => s.userName);
    const lastMissClickRef = useRef(0);

    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== 'undefined' && window.innerWidth < LANDING_CONFIG.title.breakpoints.mobile
    );

    useEffect(() => {
        const onResize = () => setIsMobile(window.innerWidth < LANDING_CONFIG.title.breakpoints.mobile);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    const responsiveTitle = isMobile
        ? LANDING_CONFIG.textParticle.text.compact
        : LANDING_CONFIG.textParticle.text.normal;

    const showTreeWorld = landingPhase === 'text' || landingPhase === 'morphing' || landingPhase === 'tree';
    const showGround = landingPhase === 'morphing' || landingPhase === 'tree';

    return (
        <div className="absolute inset-0 z-40">
            <ErrorBoundary name="SceneCanvas">
                <Canvas
                    camera={{
                        position: getResponsiveValue(CAMERA_CONFIG.default.position) as [number, number, number],
                        fov: CAMERA_CONFIG.default.fov,
                        near: 0.1,
                        far: 240,
                    }}
                    dpr={isMobile ? 1 : Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 1.5)}
                    frameloop="demand"
                    gl={{
                        antialias: false,
                        toneMapping: THREE.ACESFilmicToneMapping,
                        toneMappingExposure: 1.06,
                        alpha: false,
                        powerPreference: 'high-performance',
                        stencil: false,
                        depth: true,
                    }}
                    onPointerMissed={(e) => {
                        const st = useStore.getState();
                        const now = performance.now();
                        // 双击背景还原（忽略双击回放中途或锁定状态）
                        if (st.isExploded && !st.isResetLocked && now - lastMissClickRef.current < 450) {
                            lastMissClickRef.current = 0;
                            st.resetExplosion();
                            document.body.style.cursor = 'auto';
                        } else {
                            lastMissClickRef.current = now;
                        }
                        st.setActivePhoto(null);
                        st.setHoveredPhoto(null);
                        st.setPlayingVideoInHover(null);
                        // 单击空白也可退出无视频照片的特写，复位锁定交给 CameraController 归还
                        void e;
                    }}
                >
                    <color attach="background" args={['#060B16']} />
                    <fog attach="fog" args={['#060B16', 48, 150]} />

                    <DynamicDPRController />
                    <SceneEnvironment />

                    <Snow
                        count={Math.max(0, Math.floor(config.snowDensity || 0))}
                        speed={config.snowSpeed}
                        wind={config.windStrength}
                    />

                    <React.Suspense fallback={null}>
                        <UniversalParticleSystemComponent title={responsiveTitle} username={userName || ''} />
                    </React.Suspense>

                    {/* 礼盒从 'text' 阶段后台预加载（内部 scale=0 不可见），'morphing' 时随树成形而升起 */}
                    {showTreeWorld && (
                        <React.Suspense fallback={null}>
                            <GiftBoxes />
                        </React.Suspense>
                    )}
                    {showGround && (
                        <>
                            <Floor />
                            <SnowFloor count={1000} opacity={0.22} />
                        </>
                    )}

                    {/* 'text' 阶段预挂载树体以预编译 shader 与上传顶点缓冲（visible=false, uGlobalAlpha=0） */}
                    {showTreeWorld && (
                        <React.Suspense fallback={null}>
                            <Experience
                                uiState={uiState}
                                visible={landingPhase === 'morphing' || landingPhase === 'tree'}
                            />
                            <ShaderWarmup />
                        </React.Suspense>
                    )}

                    <ScatterText3D />

                    <PerformanceMonitorWrapper
                        particleCount={estimatedParticleCount}
                        onUpdate={onPerformanceUpdate}
                    />
                    <FrameloopController />
                    <CinematicEffects />
                </Canvas>
            </ErrorBoundary>
        </div>
    );
});
