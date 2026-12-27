import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { Controls } from './components/ui/Controls';
import { DebugStore } from './components/ui/DebugStore';
import { LandingFlowController } from './components/ui/LandingFlowController';
import { ActionHint } from './components/ui/ActionHint';
import { LandingTitle } from './components/ui/LandingTitle';
import UsernameTransition from './components/ui/UsernameTransition';
import { BackgroundMusicPlayer } from './components/ui/BackgroundMusicPlayer';
import { AppConfig, PhotoData, UIState } from './types';
import { PerformanceOverlay } from './components/canvas/PerformanceMonitor';
import { useStore } from './store/useStore';
import { LandingFlowProvider } from './contexts/LandingFlowContext';
import { SceneContainer } from './components/layout/SceneContainer';
import { useShareSystem } from './hooks/useShareSystem';
import { PHOTO_WALL_CONFIG } from './config/photoConfig';
import { getResponsiveValue } from './utils/responsiveUtils';
import { initGlobalGyroscope } from './hooks/useGyroscope';
import { useBackgroundHandler } from './hooks/useBackgroundHandler';
import './index.css';

function App() {
    const particleCount = useStore((s) => s.particleCount);
    const isExploded = useStore((s) => s.isExploded);
    const triggerExplosion = useStore((s) => s.triggerExplosion);
    const resetExplosion = useStore((s) => s.resetExplosion);
    const landingPhase = useStore((s) => s.landingPhase);
    const hoveredPhotoInstanceId = useStore((s) => s.hoveredPhotoInstanceId);
    const activePhoto = useStore((s) => s.activePhoto);
    const playingVideoInHover = useStore((s) => s.playingVideoInHover);
    const treeMorphState = useStore((s) => s.treeMorphState);
    const setActiveParticleCount = useStore((s) => s.setActiveParticleCount);

    useBackgroundHandler();

    const [photos, setPhotos] = useState<PhotoData[]>([]);
    const [showPerformance, setShowPerformance] = useState(false);
    const showPerfRef = useRef(showPerformance);
    showPerfRef.current = showPerformance;
    const [performanceData, setPerformanceData] = useState({ fps: 60, frameTime: 16.67 });
    const [controlsOpen, setControlsOpen] = useState(false);
    const handleControlsOpenChange = useCallback((open: boolean) => setControlsOpen(open), []);

    const [config, setConfig] = useState<AppConfig>({
        snowDensity: 800,
        rotationSpeed: 0.6,
        photoSize: 1.5,
        explosionRadius: 30,
        snowSpeed: 1.2,
        windStrength: 0.4,
        photoCount: getResponsiveValue(PHOTO_WALL_CONFIG.count),
    });

    const [isMuted, setIsMuted] = useState(false);
    const toggleMute = useCallback(() => setIsMuted(prev => !prev), []);
    const unmute = useCallback(async () => { setIsMuted(false); }, []);

    const { generateShareUrl } = useShareSystem({ photos, config, setPhotos, setConfig });

    const estimatedParticleCount = useMemo(
        () => Math.floor(particleCount + config.snowDensity + 3400),
        [particleCount, config.snowDensity]
    );

    // 里程碑式更新展示粒子数（不订阅每帧进度）
    useEffect(() => {
        const active = landingPhase === 'morphing' || landingPhase === 'tree';
        setActiveParticleCount((active ? particleCount + 3000 : 0) + Math.floor(config.snowDensity || 0));
    }, [particleCount, config.snowDensity, landingPhase, setActiveParticleCount]);

    useEffect(() => initGlobalGyroscope(), []);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === '`' || e.key === 'F3') {
                e.preventDefault();
                setShowPerformance(v => !v);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    const updateConfig = useCallback((key: keyof AppConfig, value: any) => {
        setConfig(prev => ({ ...prev, [key]: value }));
    }, []);

    const toggleExplosion = useCallback(() => {
        if (useStore.getState().landingPhase !== 'tree') return;
        if (isExploded) resetExplosion();
        else triggerExplosion();
    }, [isExploded, triggerExplosion, resetExplosion]);

    const addPhotos = useCallback((input: FileList | string[]) => {
        const newPhotos: PhotoData[] = input instanceof FileList
            ? Array.from(input).map(file => ({ id: Math.random().toString(36).slice(2, 9), url: URL.createObjectURL(file) }))
            : input.map(url => ({ id: Math.random().toString(36).slice(2, 9), url }));
        setPhotos(prev => [...prev, ...newPhotos]);
    }, []);

    const photosRef = useRef<PhotoData[]>(photos);
    photosRef.current = photos;
    const prevPhotosRef = useRef<PhotoData[]>([]);

    useEffect(() => {
        const prev = prevPhotosRef.current;
        const currentIds = new Set(photos.map(p => p.id));
        prev.forEach(p => { if (!currentIds.has(p.id)) URL.revokeObjectURL(p.url); });
        prevPhotosRef.current = [...photos];
    }, [photos]);

    useEffect(() => () => {
        photosRef.current.forEach(p => URL.revokeObjectURL(p.url));
    }, []);

    // 只在性能浮层打开时接收并落 state，避免每 0.5s 让整棵 App 树重渲染
    const handlePerformanceUpdate = useCallback((data: any) => {
        if (!showPerfRef.current) return;
        setPerformanceData(prev => ({ ...prev, ...data }));
    }, []);

    const uiState: UIState = useMemo(() => ({
        isExploded,
        toggleExplosion,
        photos,
        addPhotos,
        config,
        updateConfig,
        isMuted,
        toggleMute,
        generateShareUrl,
    }), [isExploded, toggleExplosion, photos, addPhotos, config, updateConfig, isMuted, toggleMute, generateShareUrl]);

    const handlePhaseChange = useCallback(() => {}, []);

    return (
        <LandingFlowProvider>
            <div className="relative w-full h-screen overflow-hidden bg-[#060B16]">
                <SceneContainer
                    uiState={uiState}
                    config={config}
                    estimatedParticleCount={estimatedParticleCount}
                    onPerformanceUpdate={handlePerformanceUpdate}
                />

                {landingPhase === 'tree' && <Controls uiState={uiState} onOpenChange={handleControlsOpenChange} />}

                {/* 提示互斥显示：树态引导点击圣诞树，照片海态引导点击回忆与双击还原 */}
                <ActionHint
                    isVisible={landingPhase === 'tree' && !isExploded && !controlsOpen}
                    text="轻触圣诞树"
                    subText="绽放这份专属回忆"
                    position="bottom-center"
                    onClick={triggerExplosion}
                />
                <ActionHint
                    isVisible={landingPhase === 'tree' && isExploded && treeMorphState === 'idle' && !hoveredPhotoInstanceId && !activePhoto && !playingVideoInHover && !controlsOpen}
                    text="双击背景，回到圣诞树"
                    subText="点击照片播放回忆"
                    position="bottom-center"
                    onDoubleClick={resetExplosion}
                />

                <DebugStore performanceData={performanceData} />

                <LandingFlowController onPhaseChange={handlePhaseChange} onAudioResume={unmute} />
                <UsernameTransition />
                <LandingTitle />
                <BackgroundMusicPlayer isMuted={isMuted} />
                <PerformanceOverlay visible={showPerformance} data={performanceData} />
            </div>
        </LandingFlowProvider>
    );
}

export default App;
