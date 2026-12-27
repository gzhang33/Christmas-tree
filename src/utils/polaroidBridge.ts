/**
 * 树上拍立得挂饰 → 照片墙自动聚焦桥接（模块级内存状态，不写入 localStorage）
 * 点击树上拍立得：触发爆炸绽放照片墙，并记录目标 poolIdx；
 * 照片墙检测到该 poolIdx 对应卡片飞抵 orbit 后，自动执行与手动点击完全一致的放大/播放逻辑。
 */
export const polaroidBridge = {
    pendingPoolIdx: null as number | null,
    requestedAt: 0,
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
