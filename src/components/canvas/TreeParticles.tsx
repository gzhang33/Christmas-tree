/**
 * TreeParticles - 宇宙粒子圣诞树核心（单循环统一写入器）
 *
 * 设计要点：
 * - 粒子几何与颜色解耦：换色仅更新 aColor buffer，不重建 16 万粒子几何或材质
 * - 单一 useFrame(priority = -1)：指数阻尼驱动入场与爆炸消散，里程碑式同步 Zustand，不 60Hz 写 store
 * - 爆炸时 dissipateOnly=false、所有粒子 localProgress 提前到达 1 并裁剪出裁剪空间，不留 40% 残影
 * - 粒子几何交由 useTreeGeometries（内联 Worker 异步计算 + 零拷贝回传）；照片墙交由 CollagePhotoWall 单 draw call 驱动
 */
import React, { useMemo, useRef, useEffect, useLayoutEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useTexture } from '@react-three/drei';
import { AppConfig, PhotoData } from '../../types.ts';
import { useStore } from '../../store/useStore';
import { PARTICLE_CONFIG } from '../../config/particles';
import { COLOR_CONFIG } from '../../config/colors';
import { Ornaments3D } from './Ornaments3D';
import { getBoughPoint, TIER_COUNT } from '../../fancy/boughGeometry';
import { getResponsiveValue } from '../../utils/responsiveUtils';
import { treeMotion } from '../../utils/treeMotion';
import { CollagePhotoWall } from './CollagePhotoWall';
import { TreeDecorations } from './TreeDecorations';
import { useTreeGeometries } from './useTreeGeometries';
import { applyPaletteFast } from './treeGeometryData';

import particleVertexShader from '../../shaders/particle.vert?raw';
import particleFragmentShader from '../../shaders/particle.frag?raw';

interface TreeParticlesProps {
    isExploded?: boolean;
    rotationSpeed: number;
    onParticlesClick: () => void;
    photos: PhotoData[];
    visible?: boolean;
}

const mulberry32 = (seed: number) => {
    let t = seed >>> 0;
    return () => {
        t += 0x6D2B79F5;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
};


// 松枝内部深色内芯：消除星点穿透树冠、赋予树冠立体厚度（1 个不透明 draw call，先写深度再画表面粒子）
const CoreFoliage: React.FC = () => {
    const meshRef = useRef<THREE.Mesh>(null);
    const geometry = useMemo(() => {
        // 每层枝裙下方的内层暗叶裙面：完全贴合 boughGeometry 的扇形分枝与下垂曲线，
        // 让层与层之间保留深色阴影沟槽，不再是一个平滑圆锥。
        const vSegs = 6;
        const segs = 72;
        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];
        const cInner = new THREE.Color('#011209');
        const cOuter = new THREE.Color('#0A3B25');
        const tmp = new THREE.Color();

        for (let tier = 0; tier < TIER_COUNT; tier++) {
            const tLip = tier / TIER_COUNT + 0.003;
            const tTop = Math.min(0.995, (tier + 0.97) / TIER_COUNT);
            const baseVertex = positions.length / 3;
            for (let vi = 0; vi <= vSegs; vi++) {
                const v = vi / vSegs; // 0 = 高处内侧树干连接处，1 = 外层枝裙底沿
                const t = tTop + (tLip - tTop) * v;
                const s = 0.26 + 0.58 * v; // 半径 s ≤ 0.84，藏在外层松针粒子内侧
                for (let j = 0; j <= segs; j++) {
                    const angle = (j / segs) * Math.PI * 2;
                    const pt = getBoughPoint(t, angle, s);
                    // 内衬略往下沉 0.08，贴在外针叶下方
                    positions.push(pt.x, pt.y - 0.09, pt.z);
                    tmp.copy(cInner).lerp(cOuter, v);
                    const lit = (0.62 + 0.38 * (Math.sin(angle) * 0.5 + 0.5)) * (0.8 + 0.3 * v);
                    colors.push(tmp.r * lit, tmp.g * lit, tmp.b * lit);
                }
            }
            for (let vi = 0; vi < vSegs; vi++) {
                for (let j = 0; j < segs; j++) {
                    const a = baseVertex + vi * (segs + 1) + j;
                    const b = a + segs + 1;
                    indices.push(a, b, a + 1, b, b + 1, a + 1);
                }
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        return geo;
    }, []);

    React.useEffect(() => () => geometry.dispose(), [geometry]);

    useFrame(() => {
        const m = meshRef.current;
        if (!m) return;
        const { landingPhase } = useStore.getState();
        const p = treeMotion.progress;
        const inTree = landingPhase === 'morphing' || landingPhase === 'tree';
        // 内芯随爆炸进度平滑缩小，不在点击瞬间整棵硬切消失
        const scale = inTree ? THREE.MathUtils.clamp(1 - p * 2.4, 0, 1) : 0;
        m.visible = scale > 0.005;
        if (m.visible) m.scale.setScalar(scale);
    });

    return (
        <mesh ref={meshRef} geometry={geometry} visible={false} raycast={() => null}>
            <meshBasicMaterial vertexColors side={THREE.DoubleSide} depthWrite />
        </mesh>
    );
};

// 调色板槽位：0 base, 1 light, 2 deep, 3 warmGold, 4 cream
const createTreeMaterial = (map: THREE.Texture | null, baseSize: number, brightness: number, additive: boolean) => {
    const a = PARTICLE_CONFIG.animation;
    const d = PARTICLE_CONFIG.dissipation;
    return new THREE.ShaderMaterial({
        vertexShader: particleVertexShader,
        fragmentShader: particleFragmentShader,
        uniforms: {
            uProgress: { value: 1 },
            uTime: { value: 0 },
            uTreeColor: { value: new THREE.Color(COLOR_CONFIG.tree.default) },
            uBaseSize: { value: baseSize },
            uBrightness: { value: brightness },
            uBreatheFreq1: { value: a.breatheFrequency1 },
            uBreatheFreq2: { value: a.breatheFrequency2 },
            uBreatheFreq3: { value: a.breatheFrequency3 },
            uBreatheAmp1: { value: a.breatheAmplitude1 },
            uBreatheAmp2: { value: a.breatheAmplitude2 },
            uBreatheAmp3: { value: a.breatheAmplitude3 },
            uSwayFreq: { value: a.swayFrequency },
            uSwayAmp: { value: a.swayAmplitude },
            uDissipateOnly: { value: d.dissipateOnly ? 1 : 0 },
            uCoreLayerRatio: { value: d.coreLayerRatio },
            uIsEntrance: { value: 0 },
            uProgressMultiplier: { value: d.progressMultiplier },
            uNoiseInfluence: { value: d.noiseInfluence },
            uHeightInfluence: { value: d.heightInfluence },
            uUpForce: { value: d.upForce },
            uDriftAmplitude: { value: d.driftAmplitude },
            uGrowPeakProgress: { value: d.growPeakProgress },
            uGrowAmount: { value: d.growAmount },
            uShrinkAmount: { value: d.shrinkAmount },
            uFadeStart: { value: d.fadeStart },
            uFadeEnd: { value: d.fadeEnd },
            uExplosionFlash: { value: 0 },
            uSpeedVariation: { value: d.speedVariation },
            uMap: { value: map },
            uGlobalAlpha: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
};

export const TreeParticlesComponent: React.FC<TreeParticlesProps> = ({
    rotationSpeed,
    onParticlesClick,
    photos,
    visible = true,
}) => {
    const particleCount = useStore((s) => s.particleCount);
    const treeColor = useStore((s) => s.treeColor);

    const rotatingGroupRef = useRef<THREE.Group>(null);
    const ornamentGroupRef = useRef<THREE.Group>(null);

    const particleTexture = useTexture('/textures/sparkle.png');

    // Worker 异步计算几何（首次同步，后续防抖后台线程计算 + 零拷贝回传）
    const { entityGeo, baseGeo } = useTreeGeometries(particleCount);

    const entityMat = useMemo(
        () => createTreeMaterial(particleTexture, PARTICLE_CONFIG.rendering.entity.baseSize, PARTICLE_CONFIG.rendering.entity.brightness, false),
        [particleTexture]
    );
    const baseMat = useMemo(
        () => createTreeMaterial(particleTexture, PARTICLE_CONFIG.rendering.treeBase.baseSize, 0.9, false),
        [particleTexture]
    );

    // 颜色变化或几何更新：只写预计算槽位列表的 aColor 与 uniform，零重算几何
    useEffect(() => {
        applyPaletteFast(entityGeo, treeColor);
        entityMat.uniforms.uTreeColor.value.set(treeColor);
        applyPaletteFast(baseGeo, treeColor);
        baseMat.uniforms.uTreeColor.value.set(treeColor);
    }, [treeColor, entityGeo, baseGeo, entityMat, baseMat]);
    useEffect(() => () => { entityMat.dispose(); baseMat.dispose(); }, [entityMat, baseMat]);

    const maxOrnaments = useMemo(() => getResponsiveValue(PARTICLE_CONFIG.rendering.ornament.count), []);

    // 进度与阻尼状态（局部 ref，零 60Hz Zustand 写入）
    const progressRef = useRef<number>(1);
    const targetRef = useRef<number>(0);
    const rotAngleRef = useRef<number>(0);
    const alphaRef = useRef<number>(0);
    const prevLandingRef = useRef<string>(useStore.getState().landingPhase);
    const prevMorphDirRef = useRef<'out' | 'in' | null>(null);

    useFrame((state, delta) => {
        const dt = Math.min(delta, 0.05);
        const time = state.clock.elapsedTime;
        const store = useStore.getState();
        const phase = store.landingPhase;
        const a = PARTICLE_CONFIG.animation;

        let target: number = targetRef.current;
        let speed: number = a.dampingSpeedExplosion;

        // 进入入场形变阶段：从满天星尘（progress = 1）凝聚为树
        if (phase === 'morphing' && prevLandingRef.current !== 'morphing') {
            progressRef.current = 1;
            treeMotion.progress = 1;
            prevMorphDirRef.current = 'in';
            if (store.treeMorphState !== 'morphing-in') store.setTreeMorphState('morphing-in');
        }
        prevLandingRef.current = phase;

        if (phase === 'text' || phase === 'input' || phase === 'entrance') {
            progressRef.current = 1;
            target = 1;
            speed = a.dampingSpeedEntrance;
            alphaRef.current = 0;
        } else if (phase === 'morphing') {
            target = 0;
            speed = a.dampingSpeedEntrance;
            alphaRef.current += (1 - alphaRef.current) * (1 - Math.exp(-3.5 * dt));
        } else {
            // 'tree' 阶段（以及任何异常 fallback）
            target = store.isExploded ? 1 : 0;
            speed = store.isExploded ? a.dampingSpeedExplosion : a.dampingSpeedReset;
            alphaRef.current += (1 - alphaRef.current) * (1 - Math.exp(-4 * dt));

            const wantDir: 'out' | 'in' = store.isExploded ? 'out' : 'in';
            if (Math.abs(target - progressRef.current) < 0.008) {
                progressRef.current = target;
                if (store.treeMorphState !== 'idle') {
                    store.setTreeMorphState('idle');
                    store.setTreeProgress(target);
                }
                prevMorphDirRef.current = null;
            } else {
                prevMorphDirRef.current = wantDir;
                const morphState = wantDir === 'out' ? 'morphing-out' : 'morphing-in';
                if (store.treeMorphState !== morphState) store.setTreeMorphState(morphState);
            }
        }

        // 指数阻尼：帧率无关的平滑收敛
        progressRef.current += (target - progressRef.current) * (1 - Math.exp(-speed * dt));

        // 到达入场终态：直接进入 'tree'，消除 50ms 延迟与额外循环
        if (phase === 'morphing' && progressRef.current < 0.012) {
            progressRef.current = 0;
            alphaRef.current = 1;
            treeMotion.progress = 0;
            entityMat.uniforms.uProgress.value = 0;
            baseMat.uniforms.uProgress.value = 0;
            entityMat.uniforms.uGlobalAlpha.value = visible ? 1 : 0;
            baseMat.uniforms.uGlobalAlpha.value = visible ? 1 : 0;
            store.setLandingPhase('tree');
            store.setTreeMorphState('idle');
            store.setTreeProgress(0);
        } else {
            treeMotion.progress = progressRef.current;
        }

        // 树体缓慢旋转（乘 dt，帧率无关）
        const isExpNow = store.isExploded;
        const rotSpeed = isExpNow ? 0.015 : (rotationSpeed || 0.6) * 0.14;
        rotAngleRef.current += dt * rotSpeed;
        treeMotion.rotationY = rotAngleRef.current;
        if (rotatingGroupRef.current) rotatingGroupRef.current.rotation.y = rotAngleRef.current;

        // 挂件透明度/显隐：随粒子消散平滑缩小消失，不参与点击
        if (ornamentGroupRef.current) {
            const ornVis = (phase === 'tree' || phase === 'morphing') ? THREE.MathUtils.clamp(1 - treeMotion.progress / 0.22, 0, 1) : 0;
            ornamentGroupRef.current.visible = ornVis > 0.02 && visible;
            if (ornamentGroupRef.current.visible) {
                const s = 0.4 + 0.6 * ornVis;
                ornamentGroupRef.current.scale.setScalar(s);
            }
        }

        // 更新材质 uniform（展开两个材质，零数组字面量分配）
        const p = treeMotion.progress;
        const targetAlpha = visible ? alphaRef.current : 0;
        const alphaEase = 1 - Math.exp(-6 * dt);
        const flashVal = phase === 'tree' && isExpNow ? Math.max(0, 0.12 - p * 1.1) : 0;
        const isEnt = phase === 'morphing' ? 1 : 0;

        entityMat.uniforms.uProgress.value = p;
        entityMat.uniforms.uTime.value = time;
        entityMat.uniforms.uIsEntrance.value = isEnt;
        entityMat.uniforms.uGlobalAlpha.value += (targetAlpha - entityMat.uniforms.uGlobalAlpha.value) * alphaEase;
        entityMat.uniforms.uExplosionFlash.value = flashVal;

        baseMat.uniforms.uProgress.value = p;
        baseMat.uniforms.uTime.value = time;
        baseMat.uniforms.uIsEntrance.value = isEnt;
        baseMat.uniforms.uGlobalAlpha.value += (targetAlpha - baseMat.uniforms.uGlobalAlpha.value) * alphaEase;
        baseMat.uniforms.uExplosionFlash.value = flashVal;
    }, -1);

    return (
        <>
            <group ref={rotatingGroupRef}>
                <CoreFoliage />
                <points geometry={entityGeo} material={entityMat} frustumCulled={false} raycast={() => null} />
                <points geometry={baseGeo} material={baseMat} frustumCulled={false} raycast={() => null} />

                <group ref={ornamentGroupRef} visible={false}>
                    <Ornaments3D maxCount={maxOrnaments} photos={photos} />
                </group>

                <TreeDecorations />
            </group>

            {/* 树下不可见点击代理体：点击圣诞树本体即可绽放回忆（0 GPU 像素开销，O(1) 射线检测） */}
            <mesh
                position={[0, PARTICLE_CONFIG.treeBottomY + PARTICLE_CONFIG.treeHeight / 2, 0]}
                raycast={function (this: THREE.Mesh, rc: THREE.Raycaster, intersects: THREE.Intersection[]) {
                    const st = useStore.getState();
                    if (st.isExploded || st.landingPhase !== 'tree' || !visible) return;
                    THREE.Mesh.prototype.raycast.call(this, rc, intersects);
                }}
                onClick={(e) => {
                    const st = useStore.getState();
                    if (!st.isExploded && st.landingPhase === 'tree') {
                        e.stopPropagation();
                        onParticlesClick();
                    }
                }}
            >
                <coneGeometry args={[5.6, PARTICLE_CONFIG.treeHeight, 20, 1, true]} />
                <meshBasicMaterial visible={false} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>

            <CollagePhotoWall photos={photos} />
        </>
    );
};

export const TreeParticles = React.memo(TreeParticlesComponent);
export default TreeParticles;
