/**
 * 树上拍立得挂饰 ↔ 照片墙桥接（模块级内存状态，不写入 localStorage）
 * 1. 点击树上拍立得：触发爆炸绽放照片墙，并记录目标 poolIdx，飞抵 orbit 后自动 handleSelect。
 * 2. 爆炸起飞衔接：非爆炸态由 Ornaments3D 每帧缓存拍立得在枝头的真实世界位姿；
 *    爆炸瞬间 Ornaments3D 立即将树上拍立得实例及吊线置零隐藏（同一帧），
 *    CollagePhotoWall 随后以快照中的枝头位置/朝向/尺寸作为起飞初值让相纸原地飞入照片墙。
 */

export interface TreePolaroidPose {
    poolIdx: number;
    pos: [number, number, number];
    quat: [number, number, number, number];
    cardScale: number; // 相对照片墙几何宽 1.18 的缩放初值
}

export const polaroidBridge = {
    pendingPoolIdx: null as number | null,
    requestedAt: 0,
    takeoffSnapshot: [] as TreePolaroidPose[],
    requestOpen(poolIdx: number) {
        this.pendingPoolIdx = poolIdx;
        this.requestedAt = performance.now();
    },
    clear() {
        this.pendingPoolIdx = null;
    },
};

if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).__polaroidBridge = polaroidBridge;
}
