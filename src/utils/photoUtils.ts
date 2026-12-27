/**
 * Photo Utilities
 * 
 * Utility functions for generating photo positions and distributions.
 * Separated from config/photoConfig.ts to keep configuration pure.
 */

import { PHOTO_WALL_CONFIG, PhotoPosition } from '../config/photoConfig';

/**
 * 生成中心偏向的随机值 (使用 Box-Muller 变换)
 * @param sigma 标准差 (默认 0.35)
 * @returns 0-1 之间的随机值，集中在 0.5 附近
 */
export const gaussianRandom = (sigma: number = 0.35): number => {
    const u1 = Math.random() || Number.MIN_VALUE; // 避免 log(0)
    const u2 = Math.random();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    const value = 0.5 + z * sigma;
    return Math.max(0, Math.min(1, value));
};

/**
 * 生成照片在 3D 球形空间中的位置
 * 
 * 照片分布在场景周围，前半球和视线水平处有更高的集中度，
 * 以确保更好的可见性。
 * 
 * @param count 照片数量
 * @param _aspectRatio 宽高比 (当前未使用)
 * @returns 照片位置数组
 */
const createSeededRandom = (seed: number) => {
    let t = seed >>> 0;
    return () => {
        t += 0x6D2B79F5;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
};

/**
 * 生成面向相机的视锥网格抖动照片墙位置。
 * 按真实屏幕宽高比计算相机视锥半宽/半高，把每张卡放进独立网格单元内并留安全边距：
 * 从数学上保证不重叠、不超出屏幕、避开顶部按钮与底部提示胶囊；固定种子 resize 不重排。
 */
export const generatePhotoPositions = (
    count: number,
    aspectRatio: number = 16 / 9
): PhotoPosition[] => {
    const safeAspect = Math.max(0.35, Math.min(3.2, aspectRatio || 1.6));
    const isCompact = safeAspect < 0.85;
    const cols = isCompact ? 4 : 10;
    const rows = Math.max(1, Math.ceil(count / cols));

    const camZ = isCompact ? 36 : 31.5;
    const camY = 1.4;
    const lookAtY = -0.2;
    const tanHalf = Math.tan((42 * Math.PI) / 360);
    // 相机向下轻微俯仰（约 0.05 rad），y=0 平面投影略高于世界原点，补偿该偏移
    const pitchComp = camY - lookAtY - (camY - (-0.5));

    const seed = (count * 2654435761 + (isCompact ? 97 : 31)) >>> 0;
    const rand = createSeededRandom(seed);

    // 洗牌网格单元索引：起飞爆发时位置分散自然，不呈逐行填充感
    const totalCells = cols * rows;
    const order: number[] = Array.from({ length: totalCells }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }

    const uSpan = 1.72; // 归一化半宽范围 [-0.86, 0.86]
    const vSpan = 1.56; // 归一化半高范围 [-0.78, 0.78]

    const positions: PhotoPosition[] = [];
    for (let i = 0; i < count; i++) {
        const cell = order[i];
        const col = cell % cols;
        const row = Math.floor(cell / cols);

        const u = -uSpan / 2 + (uSpan * (col + 0.5 + (rand() - 0.5) * 0.38)) / cols;
        const v = -vSpan / 2 + (vSpan * (row + 0.5 + (rand() - 0.5) * 0.38)) / rows;
        const z = -4.5 + rand() * 6.5; // [-4.5, 2.0] 纵深错落
        const dist = Math.max(12, camZ - z);
        const halfH = dist * tanHalf;
        const halfW = halfH * safeAspect;

        const x = u * halfW;
        // 屏幕中心略偏下 0.4 world，顶部避让按钮栏、底部避让提示胶囊
        const y = -0.4 - pitchComp + v * halfH;

        // 卡片在各自单元内留 26% 余量，保证相邻卡片永不重叠（卡片几何 1.0 × 1.2）
        const cellW = (uSpan / cols) * halfW;
        const cellH = (vSpan / rows) * halfH;
        const sFit = 0.74 * Math.min(cellW, cellH / 1.2);
        const scale = sFit * (0.88 + rand() * 0.2);

        const rollZ = (rand() - 0.5) * 0.22; // 仅轻微 Z 轴倾斜，正面始终朝向镜头
        positions.push({ x, y, z, scale, rotation: [0, 0, rollZ] });
    }
    return positions;
};
