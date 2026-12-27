/**
 * UniversalParticleSystem - 单一时间轴驱动的「文字 → 光环螺旋」粒子系统
 *
 * 消除旧版“残字穿过树体”根因：
 * - 统一由本组件在 useFrame 内推进 forming → visible → reforming → dust 时间轴
 * - visible 持续 displayDuration 后立即进入 reforming，并在同一帧将 landingPhase 切为 'morphing'
 * - reformDuration (1.8s) 内文字粒子从文字平面飞入半径位于树体之外的暖金螺旋（radiusOffset 3.6）
 * - 从 input 阶段常挂载并预编译/预上传，切换阶段只改 uniform，不重建对象、不用 setTimeout
 */
import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTexture } from '@react-three/drei';
import { useStore } from '../../store/useStore';
import { LANDING_CONFIG } from '../../config/landing';
import { PARTICLE_CONFIG, TREE_SHAPE_CONFIG } from '../../config/particles';
import { useUniversalParticleSystem } from '../../hooks/useUniversalParticleSystem';
import universalParticleVertexShader from '../../shaders/universalParticle.vert?raw';
import universalParticleFragmentShader from '../../shaders/universalParticle.frag?raw';
import { getResponsiveValue } from '../../utils/responsiveUtils';

interface UniversalParticleSystemProps {
    title?: string | readonly string[];
    username?: string;
}

type Stage = 'hidden' | 'forming' | 'visible' | 'reforming' | 'dust';

export const UniversalParticleSystemComponent = React.memo(({
    title = 'Merry Christmas',
    username = 'Friend',
}: UniversalParticleSystemProps) => {
    const pointsRef = useRef<THREE.Points>(null);
    const materialRef = useRef<THREE.ShaderMaterial>(null);
    const geometryRef = useRef<THREE.BufferGeometry>(null);
    const sparkleTexture = useTexture('/textures/sparkle.png');
    const { clock } = useThree();

    const landingPhase = useStore((s) => s.landingPhase);
    const magicDustColor = useStore((s) => s.magicDustColor);
    const landingPhaseRef = useRef(landingPhase);
    landingPhaseRef.current = landingPhase;

    const config = LANDING_CONFIG.textParticle;
    const baseSize = getResponsiveValue(config.baseSize);

    const attributes = useUniversalParticleSystem({
        title,
        username,
        dustColors: PARTICLE_CONFIG.magicDust.colors,
    });

    const uniforms = useMemo(() => ({
        uTime: { value: 0 },
        uPhase: { value: 0 },
        uProgress: { value: 0 },
        uBaseSize: { value: baseSize },
        uMap: { value: sparkleTexture },
        uGlobalAlpha: { value: 0 },
        uTextColor: {
            value: new THREE.Color(
                config.colors.title.r / 255,
                config.colors.title.g / 255,
                config.colors.title.b / 255
            )
        },
        uDustColor: { value: new THREE.Color(PARTICLE_CONFIG.magicDust.colors[1] || '#F5C451') },
        uTreeHeight: { value: PARTICLE_CONFIG.treeHeight },
        uTreeBottomY: { value: PARTICLE_CONFIG.treeBottomY },
        uSpiralTurns: { value: PARTICLE_CONFIG.magicDust.spiralTurns },
        uRadiusOffset: { value: PARTICLE_CONFIG.magicDust.radiusOffset },
        uMaxRadius: { value: TREE_SHAPE_CONFIG.maxRadius },
        uRadiusScale: { value: TREE_SHAPE_CONFIG.radiusScale },
        uMinRadius: { value: TREE_SHAPE_CONFIG.minRadius },
        uDisperseUpForce: { value: config.disperse.upwardForce },
        uDisperseDriftAmp: { value: config.disperse.driftAmplitude },
        uDisperseNoiseScale: { value: config.disperse.noiseScale },
        uDisperseFadeStart: { value: config.disperse.fadeStart },
        uDisperseFadeEnd: { value: config.disperse.fadeEnd },
        uAscentSpeed: { value: PARTICLE_CONFIG.magicDust.ascentSpeed },
        uDustFlickerFreq: { value: PARTICLE_CONFIG.magicDust.flickerFreq },
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [sparkleTexture, baseSize]);

    useEffect(() => {
        if (materialRef.current) {
            materialRef.current.uniforms.uDustColor.value.set(magicDustColor);
        }
    }, [magicDustColor]);

    const stageRef = useRef<Stage>('hidden');
    const stageStartRef = useRef<number>(0);
    const initRef = useRef<boolean>(false);

    // 根据 landingPhase 同步舞台（唯一外部入口为 LandingFlowController 设置 'entrance'）
    useEffect(() => {
        const now = clock.elapsedTime;
        const store = useStore.getState();
        if (landingPhase === 'input') {
            stageRef.current = 'hidden';
        } else if (landingPhase === 'entrance') {
            stageRef.current = 'forming';
            stageStartRef.current = now;
            store.setTextParticlePhase('forming');
        } else if (landingPhase === 'morphing') {
            if (stageRef.current !== 'reforming' && stageRef.current !== 'dust') {
                stageRef.current = 'reforming';
                stageStartRef.current = now;
                store.setTextParticlePhase('reforming');
            }
        } else if (landingPhase === 'tree') {
            // 若外部直接进入 tree，确保光环进入持续 dust 状态
            if (stageRef.current !== 'dust' && stageRef.current !== 'reforming') {
                stageRef.current = 'dust';
                store.setTextParticlePhase('dust');
            }
        }
    }, [landingPhase, clock]);

    useFrame((state, delta) => {
        const mat = materialRef.current;
        const pts = pointsRef.current;
        if (!mat || !pts) return;

        const dt = Math.min(delta, 0.05);
        const time = state.clock.elapsedTime;
        const lp = landingPhaseRef.current;

        // 首次帧初始化时间基准
        if (!initRef.current) {
            initRef.current = true;
            stageStartRef.current = time;
            if (lp === 'entrance') stageRef.current = 'forming';
        }

        const store = useStore.getState();
        const anim = config.animation;
        const formDuration = getResponsiveValue(anim.formDuration);
        const displayDuration = anim.displayDuration;
        const reformDuration = anim.reformDuration;

        let phaseNum = 0;
        let progress = 0;

        switch (stageRef.current) {
            case 'hidden': {
                mat.uniforms.uGlobalAlpha.value = 0;
                pts.visible = false;
                return;
            }
            case 'forming': {
                phaseNum = 0;
                progress = Math.min((time - stageStartRef.current) / formDuration, 1);
                if (progress >= 1) {
                    stageRef.current = 'visible';
                    stageStartRef.current = time;
                    store.setTextParticlePhase('visible');
                    if (lp === 'entrance') store.setLandingPhase('text');
                    phaseNum = 1;
                    progress = 1;
                }
                break;
            }
            case 'visible': {
                phaseNum = 1;
                progress = 1;
                if (time - stageStartRef.current >= displayDuration) {
                    stageRef.current = 'reforming';
                    stageStartRef.current = time;
                    store.setTextParticlePhase('reforming');
                    store.setLandingPhase('morphing');
                    phaseNum = 4;
                    progress = 0;
                }
                break;
            }
            case 'reforming': {
                phaseNum = 4;
                progress = Math.min((time - stageStartRef.current) / reformDuration, 1);
                if (progress >= 1) {
                    stageRef.current = 'dust';
                    store.setTextParticlePhase('dust');
                    phaseNum = 5;
                    progress = 1;
                }
                break;
            }
            case 'dust': {
                phaseNum = 5;
                progress = 1;
                break;
            }
        }

        // 爆炸时收起光环避免干扰照片海，还原时平滑恢复
        const targetAlpha = store.isExploded ? 0 : 1;
        const curAlpha = mat.uniforms.uGlobalAlpha.value as number;
        const nextAlpha = curAlpha + (targetAlpha - curAlpha) * (1 - Math.exp(-4 * dt));

        pts.visible = nextAlpha > 0.004;
        mat.uniforms.uGlobalAlpha.value = nextAlpha;
        mat.uniforms.uTime.value = time;
        mat.uniforms.uPhase.value = phaseNum;
        mat.uniforms.uProgress.value = progress;
    });

    return (
        <points ref={pointsRef} visible={false} frustumCulled={false} raycast={() => null}>
            <bufferGeometry ref={geometryRef}>
                <bufferAttribute attach="attributes-position" count={attributes.count} array={attributes.positions} itemSize={3} />
                <bufferAttribute attach="attributes-aPositionText" count={attributes.count} array={attributes.positions} itemSize={3} />
                <bufferAttribute attach="attributes-aSpiralT" count={attributes.count} array={attributes.spiralT} itemSize={1} />
                <bufferAttribute attach="attributes-aRandom" count={attributes.count} array={attributes.randoms} itemSize={1} />
                <bufferAttribute attach="attributes-aColor" count={attributes.count} array={attributes.colors} itemSize={3} />
                <bufferAttribute attach="attributes-aSize" count={attributes.count} array={attributes.sizes} itemSize={1} />
                <bufferAttribute attach="attributes-aFlickerPhase" count={attributes.count} array={attributes.flickerPhases} itemSize={1} />
                <bufferAttribute attach="attributes-aIsText" count={attributes.count} array={attributes.types} itemSize={1} />
            </bufferGeometry>
            <shaderMaterial
                ref={materialRef}
                vertexShader={universalParticleVertexShader}
                fragmentShader={universalParticleFragmentShader}
                uniforms={uniforms}
                transparent
                depthWrite={false}
                blending={THREE.AdditiveBlending}
            />
        </points>
    );
});

export default UniversalParticleSystemComponent;
