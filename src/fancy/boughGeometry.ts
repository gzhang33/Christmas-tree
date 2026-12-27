/**
 * London Noel · 冷杉扇形分枝几何（统一坐标源）
 * 外粒子、内层暗叶 CoreFoliage、UK 挂件、灯串与金色缎带全部共用同一套 bough 函数，
 * 保证装饰物挂在枝头外沿、内芯贴合每层枝裙下方，不会出现悬空或穿插。
 */
import { PARTICLE_CONFIG } from '../config/particles';

export const TIER_COUNT = 11;

export type BoughSample = {
  x: number;
  y: number;
  z: number;
  r: number;
  outerR: number;
  lobe: number;
  u: number;
  tierIdx: number;
};

/** 确定性随机数 */
export const createRng = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let r = Math.imul(s ^ (s >>> 15), 1 | s);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
};

const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const branchCountForTier = (tierIdx: number) => 14 + (tierIdx % 3);

/** 给定高度 t（0 底 → 1 顶）与方位角 angle，返回扇形分枝外沿半径及枝瓣信息 */
export const sampleBoughEnvelope = (tRaw: number, angle: number) => {
  const t = Math.min(0.998, Math.max(0.002, tRaw));
  const raw = t * TIER_COUNT;
  const tierIdx = Math.min(TIER_COUNT - 1, Math.floor(raw));
  const u = raw - tierIdx; // 0 = 该层枝裙外唇下沿，1 = 该层顶部收拢处

  // 整体高度包络（底宽顶窄，微抛物线）
  const heightEnvelope = Math.pow(1 - t, 1.06) * 6.15;
  // 每层枝裙喇叭展开曲线：底部枝唇张开，上部向树干收拢
  const tierFlare = 0.68 + 0.42 * Math.pow(1 - u, 0.62);

  // 黄金角错位轮生：每层分枝相对上层旋转 137.5°，避免垂直圆柱感
  const bCount = branchCountForTier(tierIdx);
  const tierOffset = tierIdx * GOLDEN_ANGLE;
  const phase = ((angle - tierOffset) * bCount) / TAU;
  const sector = phase - Math.floor(phase);
  const lobe = Math.sin(sector * Math.PI); // 1 = 枝瓣中心，0 = 枝间 V 形缝隙

  // 枝瓣丰满度 + 枝间深 V 凹槽（外缘形成真实冷杉枝簇锯齿轮廓）
  const lobeProfile = 0.82 + 0.22 * Math.pow(lobe, 0.52);
  const gapIndent = 1 - 0.13 * Math.pow(1 - lobe, 2.0);

  const outerR = heightEnvelope * tierFlare * lobeProfile * gapIndent;
  return { outerR, lobe, u, tierIdx };
};

/**
 * 计算沿分枝径向位置 s（0 树干 → 1 枝头）上的三维坐标。
 * 曲线特征：枝头自然下垂，最外梢微向上翘（冷杉 J 型枝梢弧线）。
 */
export const getBoughPoint = (t: number, angle: number, s: number): BoughSample => {
  const env = sampleBoughEnvelope(t, angle);
  const r = env.outerR * s;
  const yTier = PARTICLE_CONFIG.treeBottomY + t * PARTICLE_CONFIG.treeHeight;
  const heightScale = (1.12 - 0.42 * t) * (0.80 + 0.26 * (1 - env.u));
  const droopAndCurl = (-0.96 * s * s + 0.46 * Math.pow(s, 7)) * heightScale;
  // 枝瓣基部微微隆起、枝梢下垂
  const y = yTier + droopAndCurl + (1 - s) * 0.06;
  return {
    x: Math.cos(angle) * r,
    y,
    z: Math.sin(angle) * r,
    r,
    outerR: env.outerR,
    lobe: env.lobe,
    u: env.u,
    tierIdx: env.tierIdx,
  };
};
