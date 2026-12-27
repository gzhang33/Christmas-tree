/**
 * 每帧共享的 3D 动画状态（绕过 React/Zustand 订阅，避免 60Hz 重渲染）。
 * TreeParticles 在 useFrame(priority = -1) 中写入，其余读取方直接读取最新值。
 */
export const treeMotion = {
    /** 0 = 完整圣诞树，1 = 完全消散/爆炸态 */
    progress: 1,
    /** 树形旋转组当前的 Y 轴角度（弧度） */
    rotationY: 0,
    /** 挂件显隐系数：0 隐藏，1 显示 */
    ornamentVisibility: 0,
    /** 场景是否处于爆炸后的照片海阶段 */
    explodedBlend: 0,
};
