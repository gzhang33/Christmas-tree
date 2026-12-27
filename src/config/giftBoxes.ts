/**
 * GiftBoxes Configuration
 * 树下礼盒布局：6 款 GLB 各出现一次，互不重叠，底面贴合雪地 y = -6.6。
 */

export const GIFT_MODELS: string[] = [
    '/models/a_gift_box.glb',
    '/models/fnaf_gift_box.glb',
    '/models/gift_box(1).glb',
    '/models/gift_box(2).glb',
    '/models/gift_box.glb',
    '/models/gift_box_2.glb',
];

export interface GiftBoxConfig {
    modelIndex: number;
    x: number;
    z: number;
    w: number;
    h: number;
    rotation: number;
}

export const GIFT_BOX_CONFIGS: GiftBoxConfig[] = [
    { modelIndex: 0, x: -4.4, z: 3.2, w: 1.55, h: 1.42, rotation: 0.32 },
    { modelIndex: 1, x: -2.3, z: 4.9, w: 1.22, h: 1.18, rotation: -0.24 },
    { modelIndex: 2, x: 0.3, z: 5.6, w: 1.42, h: 1.28, rotation: 0.12 },
    { modelIndex: 3, x: 3.0, z: 4.7, w: 1.52, h: 1.36, rotation: -0.3 },
    { modelIndex: 4, x: 4.9, z: 2.6, w: 1.28, h: 1.12, rotation: 0.42 },
    { modelIndex: 5, x: -5.2, z: 0.2, w: 1.3, h: 1.45, rotation: 0.58 },
];

export const GIFT_FLOOR_Y = -6.58;

/** 照片飞出起点：每个礼盒顶面中心（世界坐标） */
export const GIFT_SPAWN_POINTS: [number, number, number][] = GIFT_BOX_CONFIGS.map(g => [
    g.x,
    GIFT_FLOOR_Y + g.h + 0.15,
    g.z,
]);

export function calculateGiftPosition(
    config: { r?: number; ang?: number; x?: number; z?: number; h?: number },
    treeBaseCenterY: number
): [number, number, number] {
    if (typeof config.x === 'number' && typeof config.z === 'number') {
        return [config.x, GIFT_FLOOR_Y, config.z];
    }
    const r = config.r || 4;
    const ang = config.ang || 0;
    return [Math.cos(ang) * r, treeBaseCenterY, Math.sin(ang) * r];
}
