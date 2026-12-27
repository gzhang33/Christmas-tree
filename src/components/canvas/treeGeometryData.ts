import * as THREE from 'three';
import { PARTICLE_CONFIG } from '../../config/particles';
import { COLOR_CONFIG } from '../../config/colors';
import { calculateErosionFactor } from '../../utils/treeUtils';
import { getBoughPoint, TIER_COUNT } from '../../fancy/boughGeometry';

const mulberry32 = (seed: number) => {
    let t = seed >>> 0;
    return () => {
        t += 0x6D2B79F5;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
};

export interface TreePartArrays {
    positions: Float32Array;
    sizes: Float32Array;
    randoms: Float32Array;
    branchAngles: Float32Array;
    photoFlags: Float32Array;
    erosion: Float32Array;
    slots: Uint8Array;
    count: number;
}

/** 与 V2 computeEntityData 循环顺序与公式完全一致，仅输出纯 TypedArray（可无拷贝转移给 Worker） */
export const computeEntityArrays = (particleCount: number): TreePartArrays => {
    const cfg = PARTICLE_CONFIG;
    const count = Math.max(1000, Math.floor(particleCount * cfg.ratios.entity));
    const positions = new Float32Array(count * 3);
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
    void treeBottom;
    void treeHeight;

    for (let i = 0; i < count; i++) {
        const k = Math.floor(rand() * TIER_COUNT);
        const u = Math.pow(rand(), 1.28);
        const t = Math.min(0.995, Math.max(0.004, (k + u) / TIER_COUNT));
        const branchAngle = rand() * Math.PI * 2;
        const isOuter = rand() < 0.77;
        const s = isOuter ? (0.83 + rand() * 0.17) : (0.30 + rand() * 0.53);
        const bp = getBoughPoint(t, branchAngle, s);

        const x = bp.x + (rand() - 0.5) * 0.065;
        const y = bp.y + (rand() - 0.5) * 0.085;
        const z = bp.z + (rand() - 0.5) * 0.065;

        positions[i * 3] = x;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = z;

        erosion[i] = calculateErosionFactor(y);
        randoms[i] = rand();
        branchAngles[i] = branchAngle;
        photoFlags[i] = 0;

        const roll = rand();
        const isInner = s < 0.40;
        if (isInner) {
            slots[i] = roll < 0.80 ? 2 : 0;
            sizes[i] = minScale * 0.9 + rand() * (maxScale - minScale) * 0.8;
        } else if (!isOuter && roll < 0.11) {
            slots[i] = 3;
            sizes[i] = (minScale + maxScale * 0.45) * 1.35;
        } else {
            const frostChance = 0.05 + 0.085 * t + (bp.lobe > 0.75 ? 0.035 : 0);
            if (roll < frostChance && isOuter && s > 0.88) {
                slots[i] = 5;
                sizes[i] = (minScale + rand() * (maxScale - minScale) * 0.8) * 1.12;
            } else if (roll < frostChance + 0.038) {
                slots[i] = 3;
                sizes[i] = (minScale + maxScale * 0.5) * 1.45;
            } else if (roll < frostChance + 0.054) {
                slots[i] = 4;
                sizes[i] = (minScale + maxScale * 0.5) * 1.32;
            } else {
                slots[i] = rand() < (isOuter ? 0.56 : 0.40) ? 1 : 0;
                sizes[i] = (minScale + rand() * (maxScale - minScale) + tipBoost * 0.3) * (isOuter ? 1.06 : 0.92);
            }
        }
    }

    return { positions, sizes, randoms, branchAngles, photoFlags, erosion, slots, count };
};

/** 与 V2 computeBaseData 完全一致 */
export const computeBaseArrays = (particleCount: number): TreePartArrays => {
    const cfg = PARTICLE_CONFIG.treeBase;
    const count = Math.max(300, Math.floor(particleCount * PARTICLE_CONFIG.ratios.treeBase));
    const positions = new Float32Array(count * 3);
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

    return { positions, sizes, randoms, branchAngles, photoFlags, erosion, slots, count };
};

/**
 * 构建 BufferGeometry：
 * - position 与 positionStart 共享同一 BufferAttribute（值恒等、着色器只读），positionEnd 与 controlPoint 同理共享零数组
 *   → 静态顶点显存与上传量减少 40%，画面数值完全一致
 * - 预计算各调色板槽位的索引表（Int32Array），后续换色只遍历对应槽位
 */
export const buildTreeGeometryFromArrays = (d: TreePartArrays, kind: 'entity' | 'base'): THREE.BufferGeometry => {
    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(d.positions, 3);
    const zeroAttr = new THREE.BufferAttribute(new Float32Array(d.count * 3), 3);
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('positionStart', posAttr);
    geometry.setAttribute('positionEnd', zeroAttr);
    geometry.setAttribute('controlPoint', zeroAttr);
    const colors = new Float32Array(d.count * 3);
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aScale', new THREE.BufferAttribute(d.sizes, 1));
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(d.randoms, 1));
    geometry.setAttribute('aBranchAngle', new THREE.BufferAttribute(d.branchAngles, 1));
    geometry.setAttribute('aIsPhotoParticle', new THREE.BufferAttribute(d.photoFlags, 1));
    geometry.setAttribute('aErosionFactor', new THREE.BufferAttribute(d.erosion, 1));
    geometry.boundingSphere = kind === 'entity'
        ? new THREE.Sphere(new THREE.Vector3(0, 2, 0), 40)
        : new THREE.Sphere(new THREE.Vector3(0, -6, 0), 25);

    // Precompute per-slot index lists for O(matching) color updates
    const lists: (Int32Array | null)[] = [null, null, null, null, null, null];
    const counts = new Int32Array(6);
    for (let i = 0; i < d.count; i++) counts[d.slots[i]]++;
    const cursors = new Int32Array(6);
    for (let s = 0; s < 6; s++) {
        lists[s] = counts[s] > 0 ? new Int32Array(counts[s]) : new Int32Array(0);
    }
    for (let i = 0; i < d.count; i++) {
        const s = d.slots[i];
        lists[s]![cursors[s]++] = i;
    }
    geometry.userData.slotLists = lists;
    return geometry;
};

export const applyPaletteFast = (geo: THREE.BufferGeometry, hex: string) => {
    const base = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    const mid = new THREE.Color().setHSL((hsl.h + 0.012) % 1, Math.min(1, hsl.s * 1.02), Math.min(0.68, hsl.l * 1.24 + 0.025));
    const deep = new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.08), Math.max(0.05, hsl.l * 0.46));
    const goldGlint = new THREE.Color('#FFE39E');
    const frost = new THREE.Color('#D9F5EB');
    const palette = [base, mid, deep, COLOR_CONFIG.static.warmGold, goldGlint, frost];

    const attr = geo.getAttribute('aColor') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const lists = geo.userData.slotLists as (Int32Array | null)[] | undefined;
    if (lists) {
        for (let s = 0; s < 6; s++) {
            const list = lists[s];
            if (!list) continue;
            const c = palette[s];
            const r = c.r, g = c.g, b = c.b;
            for (let k = 0; k < list.length; k++) {
                const i3 = list[k] * 3;
                arr[i3] = r;
                arr[i3 + 1] = g;
                arr[i3 + 2] = b;
            }
        }
    } else {
        for (let i = 0; i < arr.length / 3; i++) {
            const c = palette[0];
            arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
        }
    }
    attr.needsUpdate = true;
};

/** 稳定哈希（用于核验 Worker 与主线程计算结果逐位一致） */
export const hashPositions = (positions: Float32Array): string => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < positions.length; i++) {
        const v = Math.round(positions[i] * 100000);
        h ^= v & 0xffff;
        h = Math.imul(h, 16777619) >>> 0;
        h ^= (v >>> 16) & 0xffff;
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16);
};
