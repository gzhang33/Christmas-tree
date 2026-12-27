/**
 * London Noel 专属礼盒配置（英伦蓝金 · 松绿 · 勃艮第酒红 · 象牙白）
 *
 * 零外部 GLB 模型加载：全部礼盒由程序化几何 + InstancedMesh 构建，彻底消除画风混杂与拉伸压扁。
 *
 * 穿模规避硬约束（坐标由离线几何求解器验证，并附带运行时自检）：
 * - 地面基准 FLOOR_Y = -6.565（与伦敦水面镜面平齐），礼盒底面紧贴地面，不插入地板也不悬空；
 * - 每盒（含旋转后四个角点）离树干中心的最小水平半径 rMin >= 7.75：
 *     · 底层松枝下垂外沿最大半径约 7.06 → 净空隙 >= 0.7 世界单位，绝不碰枝叶/粒子；
 *     · 金色缎带底圈半径约 7.23（y ≈ -5.11），而礼盒盒顶 <= -4.8 且 rMin >= 7.75，径向与高度双保险；
 *     · 树下发光粒子圆盘 treeBase 外半径仅 4.7 → 完全远离，不插粒子地毯；
 * - 非父子礼盒水平 OBB 净距 >= 0.18（实测 >= 0.45），蝴蝶结也绝不互碰；
 * - 下层需承托上盒的礼盒不装顶花结（只铺平整十字缎带），上盒底面高于下盒缎带顶面 0.006，完全坐落在下层盒盖内。
 */

export const GIFT_FLOOR_Y = -6.565;
export const GIFT_RIBBON_PROTRUDE = 0.018; // 缎带在盒盖顶面上方的高度（单位盒坐标已按 h 归一）
export const GIFT_CHILD_GAP = 0.024; // 静态参考净隙（子盒 yOff = 父盒 h + 0.024）

export type GiftPaperKey = 'burgundy' | 'emerald' | 'navy' | 'cream';
export type GiftRibbonKey = 'gold' | 'crimson';

export const GIFT_PAPER_HEX: Record<GiftPaperKey, string> = {
    burgundy: '#8E1B2E',
    emerald: '#17503B',
    navy: '#173263',
    cream: '#ECE0C6',
};

export interface GiftSpec {
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    /** 绕 Y 轴旋转弧度 */
    rot: number;
    /** 静态底面离地高度（运行时按父盒当前缩放动态贴合，杜绝叠放穿模） */
    yOff: number;
    /** 若放在另一礼盒上，填父盒在数组中的下标 */
    onIndex?: number;
    hasBow: boolean;
    paper: GiftPaperKey;
    ribbon: GiftRibbonKey;
}

/** 桌面端：左右两翼半环抱共 11 件（8 底盒 + 3 叠放），正前方留出通道避开底部提示条与 Dock */
export const DESKTOP_GIFT_SPECS: GiftSpec[] = [
    { x: -6.4, z: 5.73, w: 1.01, h: 0.88, d: 1.0, rot: -0.688, yOff: 0, hasBow: true, paper: 'burgundy', ribbon: 'gold' },
    { x: 7.64, z: 6.68, w: 1.19, h: 0.82, d: 0.92, rot: 0.724, yOff: 0, hasBow: true, paper: 'cream', ribbon: 'crimson' },
    { x: -8.68, z: 3.62, w: 1.31, h: 1.16, d: 1.03, rot: -1.515, yOff: 0, hasBow: false, paper: 'navy', ribbon: 'gold' },
    { x: 10.26, z: 4.05, w: 1.35, h: 0.74, d: 1.24, rot: 1.26, yOff: 0, hasBow: false, paper: 'emerald', ribbon: 'gold' },
    { x: -9.26, z: 6.25, w: 1.24, h: 0.87, d: 1.02, rot: -1.259, yOff: 0, hasBow: true, paper: 'cream', ribbon: 'crimson' },
    { x: 5.46, z: 6.39, w: 1.24, h: 1.04, d: 0.89, rot: 0.634, yOff: 0, hasBow: true, paper: 'navy', ribbon: 'gold' },
    { x: -4.61, z: 7.11, w: 0.95, h: 1.16, d: 1.03, rot: -0.419, yOff: 0, hasBow: true, paper: 'cream', ribbon: 'crimson' },
    { x: 7.93, z: 3.0, w: 1.33, h: 1.14, d: 1.02, rot: 1.493, yOff: 0, hasBow: false, paper: 'burgundy', ribbon: 'gold' },
    // 叠放层（严格位于对应父盒序号之后；有父盒的底盒 hasBow=false）
    { x: 10.26, z: 4.05, w: 0.94, d: 0.92, h: 0.56, rot: 1.442, yOff: +(0.74 + GIFT_CHILD_GAP).toFixed(4), onIndex: 3, hasBow: true, paper: 'cream', ribbon: 'crimson' },
    { x: 7.93, z: 3.0, w: 0.88, d: 0.61, h: 0.51, rot: 1.842, yOff: +(1.14 + GIFT_CHILD_GAP).toFixed(4), onIndex: 7, hasBow: true, paper: 'cream', ribbon: 'crimson' },
    { x: -8.68, z: 3.62, w: 0.95, d: 0.69, h: 0.54, rot: -1.806, yOff: +(1.16 + GIFT_CHILD_GAP).toFixed(4), onIndex: 2, hasBow: true, paper: 'burgundy', ribbon: 'gold' },
];

/** 手机端：前方弧形紧凑排列共 7 件（5 底盒 + 2 叠放），全落在窄屏可视与底部提示条上方 */
export const MOBILE_GIFT_SPECS: GiftSpec[] = [
    { x: -3.55, z: 7.85, w: 1.22, h: 0.86, d: 1.02, rot: -0.03, yOff: 0, hasBow: false, paper: 'burgundy', ribbon: 'gold' },
    { x: -1.72, z: 8.95, w: 1.02, h: 0.8, d: 0.94, rot: 0.2, yOff: 0, hasBow: true, paper: 'cream', ribbon: 'crimson' },
    { x: -0.25, z: 8.3, w: 0.92, h: 0.98, d: 0.88, rot: -0.24, yOff: 0, hasBow: true, paper: 'emerald', ribbon: 'gold' },
    { x: 1.45, z: 9.05, w: 1.08, h: 0.84, d: 0.92, rot: 0.12, yOff: 0, hasBow: true, paper: 'navy', ribbon: 'gold' },
    { x: 3.25, z: 8.4, w: 1.3, h: 1.06, d: 1.06, rot: -0.34, yOff: 0, hasBow: false, paper: 'cream', ribbon: 'crimson' },
    { x: -3.55, z: 7.85, w: 0.82, h: 0.56, d: 0.7, rot: 0.24, yOff: +(0.86 + GIFT_CHILD_GAP).toFixed(4), onIndex: 0, hasBow: true, paper: 'cream', ribbon: 'crimson' },
    { x: 3.25, z: 8.4, w: 0.88, h: 0.62, d: 0.72, rot: -0.08, yOff: +(1.06 + GIFT_CHILD_GAP).toFixed(4), onIndex: 4, hasBow: true, paper: 'burgundy', ribbon: 'gold' },
];

/**
 * 爆炸照片起飞出生点（原地可变数组，GiftBoxes 每次布局切换时原地刷新为当前可见礼盒的盒盖顶面，
 * 保证 CollagePhotoWall 引用不变也能拿到准确的礼盒顶部坐标）
 */
export const GIFT_SPAWN_POINTS: [number, number, number][] = DESKTOP_GIFT_SPECS
    .map((g, i) => ({ g, i }))
    .filter(({ g }) => g.yOff === 0)
    .map(({ g }) => [g.x, GIFT_FLOOR_Y + g.h, g.z] as [number, number, number]);
