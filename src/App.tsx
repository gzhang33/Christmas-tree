import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { LandingFlowController } from './components/ui/LandingFlowController';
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
import { FancyProvider } from './fancy/FancyContext';
import { FancyHud, FancyDomAtmosphere } from './fancy/FancyHud';
import { DemoBridge } from './fancy/DemoBridge';
import './index.css';

function App() {
    const isExploded = useStore((s) => s.isExploded);
    const landingPhase = useStore((s) => s.landingPhase);
    const setActiveParticleCount = useStore((s) => s.setActiveParticleCount);

    useBackgroundHandler();

    const [photos, setPhotos] = useState<PhotoData[]>([]);
    const [showPerformance, setShowPerformance] = useState(false);
    const [performanceData, setPerformanceData] = useState({ fps: 60, frameTime: 16.67 });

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

    useEffect(() => {
        const active = landingPhase === 'morphing' || landingPhase === 'tree';
        const pc = useStore.getState().particleCount;
        setActiveParticleCount((active ? pc + 3000 : 0) + Math.floor(config.snowDensity || 0));
    }, [config.snowDensity, landingPhase, setActiveParticleCount]);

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
        const st = useStore.getState();
        if (st.landingPhase !== 'tree') return;
        if (st.isExploded) st.resetExplosion();
        else st.triggerExplosion();
    }, []);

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

    const handlePerformanceUpdate = useCallback((data: any) => {
        if (!showPerformance) return;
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
            <FancyProvider>
                <div className="relative w-full h-screen overflow-hidden bg-[#060B16]">
                    <SceneContainer
                        uiState={uiState}
                        config={config}
                        onPerformanceUpdate={handlePerformanceUpdate}
                    />

                    <FancyDomAtmosphere />
                    {landingPhase === 'tree' && <FancyHud uiState={uiState} />}

                    <LandingFlowController onPhaseChange={handlePhaseChange} onAudioResume={unmute} />
                    <UsernameTransition />
                    <LandingTitle />
                    <BackgroundMusicPlayer isMuted={isMuted} />
                    <PerformanceOverlay visible={showPerformance} data={performanceData} />
                    <DemoBridge />
                </div>
            </FancyProvider>
        </LandingFlowProvider>
    );
}

export default App;
