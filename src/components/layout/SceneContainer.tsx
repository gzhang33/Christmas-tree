import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';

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
import { FancySceneAtmosphere } from '../../fancy/FancySky';

interface SceneContainerProps {
    uiState: UIState;
    config: AppConfig;
    onPerformanceUpdate: (data: Partial<PerformanceData>) => void;
}

const PerformanceMonitorWrapper: React.FC<{
    onUpdate: (data: Partial<PerformanceData>) => void;
}> = React.memo(({ onUpdate }) => {
    const { gl, camera } = useThree();
    const onUpdateRef = useRef(onUpdate);
    onUpdateRef.current = onUpdate;
    const frameCount = useRef(0);
    const lastTime = useRef(performance.now());
    const fpsHistory = useRef<number[]>([]);

    useFrame(() => {
        frameCount.current++;
        const now = performance.now();
        const delta = now - lastTime.current;
        if (delta >= 500) {
            const fps = Math.round((frameCount.current * 1000) / delta);
            fpsHistory.current.push(fps);
            if (fpsHistory.current.length > 10) fpsHistory.current.shift();
            let sum = 0;
            for (let i = 0; i < fpsHistory.current.length; i++) sum += fpsHistory.current[i];
            const avgFps = Math.round(sum / fpsHistory.current.length);
            const info = gl.info;
            onUpdateRef.current({
                fps: avgFps,
                frameTime: Math.round((delta / frameCount.current) * 100) / 100,
                particleCount: useStore.getState().particleCount,
                cameraPosition: {
                    x: Number(camera.position.x.toFixed(2)),
                    y: Number(camera.position.y.toFixed(2)),
                    z: Number(camera.position.z.toFixed(2)),
                },
                resolution: `${gl.domElement.width}x${gl.domElement.height}`,
                textureCount: info.memory?.textures ?? 0,
                shaderCount: info.programs?.length ?? 0,
            });
            frameCount.current = 0;
            lastTime.current = now;
        }
    });

    return null;
});

/**
 * DynamicDPRController
 * - 走 R3F 原生 setDpr（同步 EffectComposer 渲染目标尺寸），绝不绕过 setPixelRatio 导致 composer 与画布失配
 * - 稳态桌面 min(devicePixelRatio, 1.5) 保证画面锐利（基线卡在 0.9 导致 1296×810 模糊），移动 1.0
 * - 形变过渡期间最多降到 1.0（不低于 1.0），且只在目标值变化时 setDpr
 */
// 固定 DPR：不在成树/爆炸切换时 setDpr，消除全屏清晰度跳变与 EffectComposer 缓冲重分配
const DynamicDPRController: React.FC = () => null;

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
    // 主光强恒定，不再随鼠标在密集照片缝隙间进出而全屏变暗/变亮（横扫闪烁根因）
    return (
        <>
            <ambientLight intensity={0.8} color="#DCE8FF" />
            <directionalLight position={[8, 18, 12]} intensity={1.4} color="#FFE8C2" />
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

const SceneProbe: React.FC = () => {
    const { scene, gl, camera } = useThree();
    useEffect(() => { (window as unknown as Record<string, unknown>).__scene = scene; (window as unknown as Record<string, unknown>).__r3f = { gl, camera, scene }; }, [scene, gl, camera]);
    return null;
};

const SceneContainerMemo = React.memo<SceneContainerProps>(({

    uiState,
    config,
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
                    <FancySceneAtmosphere />
                    <SceneProbe />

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
                                rotationSpeed={config.rotationSpeed}
                                photos={uiState.photos}
                                onToggleExplosion={uiState.toggleExplosion}
                                visible={landingPhase === 'morphing' || landingPhase === 'tree'}
                            />
                            <ShaderWarmup />
                        </React.Suspense>
                    )}

                    <ScatterText3D />

                    <PerformanceMonitorWrapper onUpdate={onPerformanceUpdate} />
                    <FrameloopController />
                    <CinematicEffects />
                </Canvas>
            </ErrorBoundary>
        </div>
    );
});

export const SceneContainer: React.FC<SceneContainerProps> = React.memo(
    (props) => <SceneContainerMemo {...props} />,
    (prev, next) => (
        prev.config === next.config
        && prev.onPerformanceUpdate === next.onPerformanceUpdate
        && prev.uiState.photos === next.uiState.photos
        && prev.uiState.config.rotationSpeed === next.uiState.config.rotationSpeed
        && prev.uiState.toggleExplosion === next.uiState.toggleExplosion
    )
);
