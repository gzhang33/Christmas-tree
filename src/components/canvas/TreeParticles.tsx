/**
 * TreeParticles - 宇宙粒子圣诞树核心（单循环统一写入器）
 *
 * 设计要点：
 * - 粒子几何与颜色解耦：换色仅更新 aColor buffer，不重建 16 万粒子几何或材质
 * - 单一 useFrame(priority = -1)：指数阻尼驱动入场与爆炸消散，里程碑式同步 Zustand，不 60Hz 写 store
 * - 爆炸时 dissipateOnly=false、所有粒子 localProgress 提前到达 1 并裁剪出裁剪空间，不留 40% 残影
 * - 照片海交由 PhotoManagerOptimized 单循环驱动；UK 挂件用 4 个 InstancedMesh（4 draw calls）
 */
import React, { useMemo, useRef, useEffect, useLayoutEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useTexture } from '@react-three/drei';
import { AppConfig, PhotoData } from '../../types.ts';
import { useStore } from '../../store/useStore';
import { PARTICLE_CONFIG } from '../../config/particles';
import { COLOR_CONFIG } from '../../config/colors';
import { ASSET_CONFIG } from '../../config/assets';
import { ORNAMENT_CONFIG, type OrnamentType } from '../../config';
import { generatePhotoPositions } from '../../utils/photoUtils';
import { getTreeRadius, calculateErosionFactor } from '../../utils/treeUtils';
import { getResponsiveValue } from '../../utils/responsiveUtils';
import { GIFT_SPAWN_POINTS } from '../../config/giftBoxes';
import { treeMotion } from '../../utils/treeMotion';
import { PhotoManagerOptimized, type PhotoItem } from './PhotoManagerOptimized';
import { TreeDecorations } from './TreeDecorations';

import particleVertexShader from '../../shaders/particle.vert?raw';
import particleFragmentShader from '../../shaders/particle.frag?raw';

interface TreeParticlesProps {
    isExploded: boolean;
    config: AppConfig;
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
        const rings = 44;
        const segs = 32;
        const treeBottom = PARTICLE_CONFIG.treeBottomY;
        const treeHeight = PARTICLE_CONFIG.treeHeight;
        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];

        const cBottom = new THREE.Color('#021B12');
        const cTop = new THREE.Color('#0B4A2C');
        const tmp = new THREE.Color();

        for (let i = 0; i <= rings; i++) {
            const t = i / rings; // 0 bottom -> 1 top
            const yBase = treeBottom + t * treeHeight;
            const coneR = getTreeRadius(t) + Math.sin(yBase * 2.5) * 0.15;
            const rCore = Math.max(0.015, coneR * 0.86);
            // 与粒子裙边下垂抛物线一致（droop = distFromTrunk^2），内芯略低贴紧枝头内侧
            const yCore = yBase - 0.86 * 0.86;
            for (let j = 0; j <= segs; j++) {
                const angle = (j / segs) * Math.PI * 2;
                positions.push(Math.cos(angle) * rCore, yCore, Math.sin(angle) * rCore);
                tmp.copy(cBottom).lerp(cTop, t);
                // 朝前 +Z 略亮，背面略暗，产生柔和体积光感
                const lit = 0.72 + 0.36 * (Math.sin(angle) * 0.5 + 0.5);
                colors.push(tmp.r * lit, tmp.g * lit, tmp.b * lit);
            }
        }
        for (let i = 0; i < rings; i++) {
            for (let j = 0; j < segs; j++) {
                const a = i * (segs + 1) + j;
                const b = a + segs + 1;
                indices.push(a, b, a + 1, b, b + 1, a + 1);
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
        const { landingPhase, isExploded } = useStore.getState();
        const p = treeMotion.progress;
        const active = (landingPhase === 'morphing' || landingPhase === 'tree') && !isExploded;
        const scale = active ? THREE.MathUtils.clamp(1 - p * 1.4, 0, 1) : 0;
        m.visible = scale > 0.02;
        if (m.visible) m.scale.setScalar(scale);
    });

    return (
        <mesh ref={meshRef} geometry={geometry} visible={false} raycast={() => null}>
            <meshBasicMaterial vertexColors side={THREE.DoubleSide} depthWrite />
        </mesh>
    );
};

// 调色板槽位：0 base, 1 light, 2 deep, 3 warmGold, 4 cream
const computeEntityData = (particleCount: number) => {
    const cfg = PARTICLE_CONFIG;
    const count = Math.max(1000, Math.floor(particleCount * cfg.ratios.entity));
    const positions = new Float32Array(count * 3);
    const positionEnd = new Float32Array(count * 3);
    const controlPoints = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const randoms = new Float32Array(count);
    const branchAngles = new Float32Array(count);
    const photoFlags = new Float32Array(count);
    const erosion = new Float32Array(count);
    const slots = new Uint8Array(count);

    const rand = mulberry32(20261225);
    const { minScale, maxScale, tipBoost } = cfg.rendering.entity;
    const treeBottom = cfg.treeBottomY;
    const treeHeight = cfg.treeHeight;

    for (let i = 0; i < count; i++) {
        const t = Math.pow(rand(), 1.65);
        const y = treeBottom + t * treeHeight;
        const coneR = getTreeRadius(t) + Math.sin(y * 2.5) * 0.15;
        const branchAngle = rand() * Math.PI * 2;
        const isSurface = rand() > 0.25;
        const distFromTrunk = isSurface ? 0.95 + rand() * 0.05 : Math.pow(rand(), 0.5);
        const droop = distFromTrunk * distFromTrunk;
        const r = distFromTrunk * coneR;

        const x = Math.cos(branchAngle) * r + (rand() - 0.5) * 0.1;
        const z = Math.sin(branchAngle) * r + (rand() - 0.5) * 0.1;
        const finalY = y - droop + (rand() - 0.5) * 0.24;

        positions[i * 3] = x;
        positions[i * 3 + 1] = finalY;
        positions[i * 3 + 2] = z;

        erosion[i] = calculateErosionFactor(finalY);
        randoms[i] = rand();
        branchAngles[i] = branchAngle;
        photoFlags[i] = 0;

        const isInner = distFromTrunk < 0.34;
        const roll = rand();
        if (isInner) {
            slots[i] = roll < 0.78 ? 2 : 0;
            sizes[i] = minScale + rand() * (maxScale - minScale);
        } else {
            // 约 94% 松绿主色与深松绿，5.5% 暖金灯点、2% 浅金光点点缀枝头
            slots[i] = roll < 0.035 ? 3 : roll < 0.055 ? 4 : roll < 0.53 ? 0 : 1;
            const tipScale = isSurface ? 1.12 : 0.92;
            sizes[i] = (minScale + rand() * (maxScale - minScale) + (isSurface ? tipBoost * 0.4 : 0)) * tipScale;
            if (slots[i] === 3) sizes[i] *= 1.35;
        }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('positionStart', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('positionEnd', new THREE.BufferAttribute(positionEnd, 3));
    geometry.setAttribute('controlPoint', new THREE.BufferAttribute(controlPoints, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aScale', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1));
    geometry.setAttribute('aBranchAngle', new THREE.BufferAttribute(branchAngles, 1));
    geometry.setAttribute('aIsPhotoParticle', new THREE.BufferAttribute(photoFlags, 1));
    geometry.setAttribute('aErosionFactor', new THREE.BufferAttribute(erosion, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 40);

    return { geometry, slots, count };
};

const computeBaseData = (particleCount: number) => {
    const cfg = PARTICLE_CONFIG.treeBase;
    const count = Math.max(300, Math.floor(particleCount * PARTICLE_CONFIG.ratios.treeBase));
    const positions = new Float32Array(count * 3);
    const positionEnd = new Float32Array(count * 3);
    const controlPoints = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const randoms = new Float32Array(count);
    const branchAngles = new Float32Array(count);
    const photoFlags = new Float32Array(count);
    const erosion = new Float32Array(count);
    const slots = new Uint8Array(count);

    const rand = mulberry32(777);
    for (let i = 0; i < count; i++) {
        const angle = rand() * Math.PI * 2;
        const ratio = Math.pow(rand(), cfg.densityFalloff);
        const radius = cfg.innerRadius + ratio * (cfg.outerRadius - cfg.innerRadius);
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const y = cfg.centerY + (rand() - 0.5) * cfg.heightSpread;
        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;
        erosion[i] = calculateErosionFactor(y);
        randoms[i] = rand();
        branchAngles[i] = angle;
        sizes[i] = (0.35 + rand() * 0.35) * (1 - ratio * 0.45);
        slots[i] = rand() < 0.08 ? 3 : rand() < 0.5 ? 0 : 1;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('positionStart', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('positionEnd', new THREE.BufferAttribute(positionEnd, 3));
    geometry.setAttribute('controlPoint', new THREE.BufferAttribute(controlPoints, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aScale', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 1));
    geometry.setAttribute('aBranchAngle', new THREE.BufferAttribute(branchAngles, 1));
    geometry.setAttribute('aIsPhotoParticle', new THREE.BufferAttribute(photoFlags, 1));
    geometry.setAttribute('aErosionFactor', new THREE.BufferAttribute(erosion, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -6, 0), 25);

    return { geometry, slots };
};

const applyPalette = (geo: THREE.BufferGeometry, slots: Uint8Array, hex: string) => {
    const base = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    const mid = new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.05), Math.max(0.12, hsl.l * 0.84));
    const deep = new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.05), Math.max(0.06, hsl.l * 0.5));
    const goldGlint = new THREE.Color('#FFD27A');
    const palette = [base, mid, deep, COLOR_CONFIG.static.warmGold, goldGlint];

    const attr = geo.getAttribute('aColor') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < slots.length; i++) {
        const c = palette[slots[i]];
        arr[i * 3] = c.r;
        arr[i * 3 + 1] = c.g;
        arr[i * 3 + 2] = c.b;
    }
    attr.needsUpdate = true;
};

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

// 4 类 UK 挂件的 InstancedMesh 封装
const OrnamentInstances: React.FC<{
    items: Array<{ type: OrnamentType; position: [number, number, number]; rotY: number; scale: number }>;
    geometry: THREE.BufferGeometry;
}> = ({ items, geometry }) => {
    const urls = [
        ORNAMENT_CONFIG.imageMap.BUS!,
        ORNAMENT_CONFIG.imageMap.FLAG!,
        ORNAMENT_CONFIG.imageMap.CORGI!,
        ORNAMENT_CONFIG.imageMap.BAUBLE!,
    ];
    const textures = useTexture(urls) as THREE.Texture[];
    const types: OrnamentType[] = ['BUS', 'FLAG', 'CORGI', 'BAUBLE'];

    const materials = useMemo(() => {
        return types.map((_, idx) => {
            const tex = textures[idx];
            tex.colorSpace = THREE.SRGBColorSpace;
            return new THREE.MeshBasicMaterial({
                map: tex,
                alphaTest: 0.2,
                transparent: false,
                side: THREE.DoubleSide,
                toneMapped: false,
            });
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [textures[0], textures[1], textures[2], textures[3]]);

    useEffect(() => () => {
        materials.forEach(m => m.dispose());
    }, [materials]);

    const grouped = useMemo(() => {
        return types.map((t) => items.filter(it => it.type === t));
    }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

    const refs = [
        useRef<THREE.InstancedMesh>(null),
        useRef<THREE.InstancedMesh>(null),
        useRef<THREE.InstancedMesh>(null),
        useRef<THREE.InstancedMesh>(null),
    ];

    useLayoutEffect(() => {
        const dummy = new THREE.Object3D();
        grouped.forEach((list, idx) => {
            const im = refs[idx].current;
            if (!im) return;
            list.forEach((it, k) => {
                dummy.position.set(it.position[0], it.position[1], it.position[2]);
                dummy.rotation.set(-0.08, it.rotY, 0.04);
                dummy.scale.setScalar(it.scale);
                dummy.updateMatrix();
                im.setMatrixAt(k, dummy.matrix);
            });
            im.instanceMatrix.needsUpdate = true;
        });
    }, [grouped]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <>
            {grouped.map((list, idx) =>
                list.length > 0 ? (
                    <instancedMesh
                        key={types[idx]}
                        ref={refs[idx]}
                        args={[geometry, materials[idx], list.length]}
                        frustumCulled={false}
                        raycast={() => null}
                    />
                ) : null
            )}
        </>
    );
};

export const TreeParticlesComponent: React.FC<TreeParticlesProps> = ({
    isExploded,
    config,
    onParticlesClick,
    photos,
    visible = true,
}) => {
    const particleCount = useStore((s) => s.particleCount);
    const treeColor = useStore((s) => s.treeColor);
    const storePhotoCount = useStore((s) => s.photoCount);
    const photoCount = Math.max(1, Math.min(300, storePhotoCount || 100));

    const rotatingGroupRef = useRef<THREE.Group>(null);
    const ornamentGroupRef = useRef<THREE.Group>(null);

    const particleTexture = useTexture('/textures/sparkle.png');

    // 预加载 12 组照片缩略图（仅发起浏览器缓存请求，不创建材质或上传 GPU）
    useEffect(() => {
        const urls = photos.length > 0 ? photos.map(p => p.url) : ASSET_CONFIG.memories.map(m => m.image);
        urls.forEach(u => {
            const img = new Image();
            img.src = u;
        });
    }, [photos]);

    const entityData = useMemo(() => computeEntityData(particleCount), [particleCount]);
    const baseData = useMemo(() => computeBaseData(particleCount), [particleCount]);

    const entityMat = useMemo(
        () => createTreeMaterial(particleTexture, PARTICLE_CONFIG.rendering.entity.baseSize, PARTICLE_CONFIG.rendering.entity.brightness, false),
        [particleTexture]
    );
    const baseMat = useMemo(
        () => createTreeMaterial(particleTexture, PARTICLE_CONFIG.rendering.treeBase.baseSize, 0.9, false),
        [particleTexture]
    );

    // 颜色变化：只改 uniform 与 aColor 数组，0 几何重建、0 材质重编译
    useEffect(() => {
        applyPalette(entityData.geometry, entityData.slots, treeColor);
        entityMat.uniforms.uTreeColor.value.set(treeColor);
        applyPalette(baseData.geometry, baseData.slots, treeColor);
        baseMat.uniforms.uTreeColor.value.set(treeColor);
    }, [treeColor, entityData, baseData, entityMat, baseMat]);

    // 仅在本实例 geometry/material 卸载时释放
    useEffect(() => {
        const geoE = entityData.geometry;
        return () => geoE.dispose();
    }, [entityData]);
    useEffect(() => {
        const geoB = baseData.geometry;
        return () => geoB.dispose();
    }, [baseData]);
    useEffect(() => () => { entityMat.dispose(); baseMat.dispose(); }, [entityMat, baseMat]);

    // UK 挂件位置：精确匹配分支 droop 与 layerNoise，不随换色或粒子数变化重新洗牌
    const ornamentGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
    useEffect(() => () => ornamentGeometry.dispose(), [ornamentGeometry]);

    const maxOrnaments = useMemo(() => getResponsiveValue(PARTICLE_CONFIG.rendering.ornament.count), []);
    const ornamentItems = useMemo(() => {
        const items: Array<{ type: OrnamentType; position: [number, number, number]; rotY: number; scale: number }> = [];
        const rand = mulberry32(2025);
        let attempts = 0;
        while (items.length < maxOrnaments && attempts < 1500) {
            attempts++;
            const t = 0.1 + rand() * 0.84;
            const yBase = PARTICLE_CONFIG.treeBottomY + t * PARTICLE_CONFIG.treeHeight;
            const coneR = getTreeRadius(t) + Math.sin(yBase * 2.5) * 0.15;
            const angle = rand() * Math.PI * 2;
            const r = coneR * 1.06 + 0.24;
            const y = yBase - 0.86; // 补偿枝头自然下垂并挂在枝梢外沿
            const x = Math.cos(angle) * r;
            const z = Math.sin(angle) * r;

            // 按高度分布经典 UK 元素：顶旗、中巴士与旗、下部柯基与彩球
            let type: OrnamentType;
            const pick = rand();
            if (t > 0.78) type = 'FLAG';
            else if (t > 0.5) type = pick < 0.42 ? 'FLAG' : 'BUS';
            else type = pick < 0.34 ? 'CORGI' : 'BAUBLE';

            let tooClose = false;
            for (const it of items) {
                const dx = it.position[0] - x, dy = it.position[1] - y, dz = it.position[2] - z;
                if (dx * dx + dy * dy + dz * dz < 2.05) {
                    tooClose = true;
                    break;
                }
            }
            if (tooClose) continue;

            const sizeCoef = ORNAMENT_CONFIG.sizeCoefficients[type] || 1;
            const typeBase = type === 'BAUBLE' ? 0.62 : type === 'FLAG' ? 0.86 : type === 'BUS' ? 0.92 : 0.86;
            const baseSize = typeBase * sizeCoef * (0.92 + rand() * 0.2);
            items.push({
                type,
                position: [x, y, z],
                rotY: (Math.PI / 2 - angle) * 0.18, // 轻微外挑以正面朝镜头为主，避免侧视成细条
                scale: baseSize,
            });
        }
        return items;
    }, [maxOrnaments]);

    // 照片球位置与实例列表
    const viewAspect = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerWidth / window.innerHeight : 1.6;
    const photoPositions = useMemo(
        () => generatePhotoPositions(photoCount, viewAspect),
        [photoCount, viewAspect]
    );

    const photoItems: PhotoItem[] = useMemo(() => {
        const source = photos.length > 0
            ? photos.map(p => ({ id: p.id, url: p.url }))
            : ASSET_CONFIG.memories.map(m => ({ id: m.id, url: m.image }));
        const photoSizeScale = (config.photoSize || 1.5) / 1.5;

        return photoPositions.map((pos, i) => {
            const src = source[i % source.length];
            const mem = ASSET_CONFIG.memories.find(m => src.url.includes(m.id));
            return {
                instanceId: i,
                id: src.id || mem?.id || `photo-${i}`,
                url: src.url,
                videoUrl: mem?.video ?? null,
                position: [pos.x, pos.y, pos.z] as [number, number, number],
                rotation: pos.rotation,
                scale: pos.scale * photoSizeScale,
                startPosition: GIFT_SPAWN_POINTS[i % GIFT_SPAWN_POINTS.length],
            };
        });
    }, [photoPositions, photos, config.photoSize]);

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
        const rotSpeed = isExploded ? 0.015 : (config.rotationSpeed || 0.6) * 0.14;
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

        // 更新材质 uniform
        const p = treeMotion.progress;
        for (const mat of [entityMat, baseMat]) {
            mat.uniforms.uProgress.value = p;
            mat.uniforms.uTime.value = time;
            mat.uniforms.uIsEntrance.value = phase === 'morphing' ? 1 : 0;
            const targetAlpha = visible ? alphaRef.current : 0;
            mat.uniforms.uGlobalAlpha.value += (targetAlpha - mat.uniforms.uGlobalAlpha.value) * (1 - Math.exp(-6 * dt));
            // 爆炸闪光仅在刚开始消散的 0.1 秒内轻微闪烁，克制不刺眼
            mat.uniforms.uExplosionFlash.value = phase === 'tree' && store.isExploded
                ? Math.max(0, 0.35 - p * 2.2)
                : 0;
        }
        entityMat.uniforms.uTreeColor.value.set(store.treeColor);
    }, -1);

    return (
        <>
            <group ref={rotatingGroupRef}>
                <CoreFoliage />
                <points geometry={entityData.geometry} material={entityMat} frustumCulled={false} raycast={() => null} />
                <points geometry={baseData.geometry} material={baseMat} frustumCulled={false} raycast={() => null} />

                <group ref={ornamentGroupRef} visible={false}>
                    <OrnamentInstances items={ornamentItems} geometry={ornamentGeometry} />
                </group>

                <TreeDecorations />
            </group>

            {/* 树下不可见点击代理体：点击圣诞树本体即可绽放回忆（0 GPU 像素开销，O(1) 射线检测） */}
            <mesh
                position={[0, PARTICLE_CONFIG.treeBottomY + PARTICLE_CONFIG.treeHeight / 2, 0]}
                onClick={(e) => {
                    const st = useStore.getState();
                    if (!st.isExploded && st.landingPhase === 'tree') {
                        e.stopPropagation();
                        onParticlesClick();
                    }
                }}
                onPointerOver={() => {
                    const st = useStore.getState();
                    if (!st.isExploded && st.landingPhase === 'tree') document.body.style.cursor = 'pointer';
                }}
                onPointerOut={() => {
                    document.body.style.cursor = 'auto';
                }}
            >
                <coneGeometry args={[5.6, PARTICLE_CONFIG.treeHeight, 20, 1, true]} />
                <meshBasicMaterial visible={false} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>

            <PhotoManagerOptimized photos={photoItems} isExploded={isExploded} />
        </>
    );
};

export const TreeParticles = React.memo(TreeParticlesComponent);
export default TreeParticles;
