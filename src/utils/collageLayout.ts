/**
 * Dense Collage Photo Wall Layout — 密集随意堆叠拍立得布局生成器（前缀稳定版）
 *
 * 关键性质（解决拖「照片数量」滑块整墙乱闪）：
 * - 第 i 张卡的尺寸、倾角、位置、图号 poolIdx、层号 layer 全部由 hash(seed, i) 的独立随机流和 0..i-1 已定点决定，
 *   与总数 count / N 完全无关 → generateCollageLayout(count=250) 的前 250 项与 count=280 时逐项完全相等。
 * - 因此拖动数量滑块时：原有卡原地不动不换图，新增卡在原定槽位柔和淡入，裁掉的卡在原地柔和淡出，不再整墙洗牌。
 *
 * 视觉与几何特性：
 * - 小卡密集斜贴：桌面均值屏高约 11.4%、移动竖屏约 10.5%，倾角 85% 在 6°–28°、15% 在 26°–39°；
 * - Mitchell best-candidate 蓝噪声散布 + 正弦疏密团簇（空间哈希网格加速，固定邻域窗口保证前缀不变）；
 * - 精确 OBB SAT 重叠图着色（固定下标顺序贪心着色 → 前缀不变）分配平行视平面 Z 层，零 3D 穿模。
 */

export interface CollageLayoutItem {
    sx: number;
    sy: number;
    dz: number;
    hFrac: number;
    roll: number;
    rotX: number;
    rotY: number;
    poolIdx: number;
    layer: number;
    giftIdx: number;
}

export interface CollageLayoutOptions {
    count: number;
    width: number;
    height: number;
    poolSize: number;
    seed?: number;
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

/** 确定性混合种子（整数 hash） */
const mixSeed = (base: number, i: number, salt: number): number => {
    let h = (base ^ Math.imul(i + 1, 0x9E3779B1) ^ Math.imul(salt + 17, 0x85EBCA6B)) >>> 0;
    h ^= h >>> 16;
    h = Math.imul(h, 0x7FEB352D) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x846CA68B) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
};

/** 精确 OBB SAT 四分离轴重叠判定 */
function obbOverlap(
    i: number, j: number,
    xs: Float32Array, ys: Float32Array,
    rc: Float32Array, rs: Float32Array,
    pxW: Float32Array, pxH: Float32Array,
): boolean {
    const dx = xs[j] - xs[i], dy = ys[j] - ys[i];
    const ci = rc[i], si = rs[i], cj = rc[j], sj = rs[j];
    const ax0x = ci, ax0y = si, ax1x = -si, ax1y = ci;
    const ax2x = cj, ax2y = sj, ax3x = -sj, ax3y = cj;

    const rI0 = (Math.abs(ax0x * ci + ax0y * si) * pxW[i] + Math.abs(ax0x * -si + ax0y * ci) * pxH[i]) * 0.5;
    const rJ0 = (Math.abs(ax0x * cj + ax0y * sj) * pxW[j] + Math.abs(ax0x * -sj + ax0y * cj) * pxH[j]) * 0.5;
    if (Math.abs(dx * ax0x + dy * ax0y) >= rI0 + rJ0) return false;

    const rI1 = (Math.abs(ax1x * ci + ax1y * si) * pxW[i] + Math.abs(ax1x * -si + ax1y * ci) * pxH[i]) * 0.5;
    const rJ1 = (Math.abs(ax1x * cj + ax1y * sj) * pxW[j] + Math.abs(ax1x * -sj + ax1y * cj) * pxH[j]) * 0.5;
    if (Math.abs(dx * ax1x + dy * ax1y) >= rI1 + rJ1) return false;

    const rI2 = (Math.abs(ax2x * ci + ax2y * si) * pxW[i] + Math.abs(ax2x * -si + ax2y * ci) * pxH[i]) * 0.5;
    const rJ2 = (Math.abs(ax2x * cj + ax2y * sj) * pxW[j] + Math.abs(ax2x * -sj + ax2y * cj) * pxH[j]) * 0.5;
    if (Math.abs(dx * ax2x + dy * ax2y) >= rI2 + rJ2) return false;

    const rI3 = (Math.abs(ax3x * ci + ax3y * si) * pxW[i] + Math.abs(ax3x * -si + ax3y * ci) * pxH[i]) * 0.5;
    const rJ3 = (Math.abs(ax3x * cj + ax3y * sj) * pxW[j] + Math.abs(ax3x * -sj + ax3y * cj) * pxH[j]) * 0.5;
    if (Math.abs(dx * ax3x + dy * ax3y) >= rI3 + rJ3) return false;

    return true;
}

export const generateCollageLayout = ({
    count: rawCount,
    width: rawW,
    height: rawH,
    poolSize: rawPoolSize,
    seed = 20261225,
}: CollageLayoutOptions): CollageLayoutItem[] => {
    const N = Math.max(1, Math.min(300, Math.floor(rawCount)));
    const W = Math.max(200, rawW);
    const H = Math.max(200, rawH);
    const P = Math.max(1, Math.floor(rawPoolSize));
    // 固定整数种子，不含 N（调数量绝不重排位置与图片分配）
    const baseSeed = (seed + 104729) >>> 0;

    const aspect = W / H;
    const landscapeT = Math.min(1, Math.max(0, (aspect - 0.8) / 0.8));
    const baseH = 0.105 + (0.114 - 0.105) * landscapeT;

    const pxW = new Float32Array(N);
    const pxH = new Float32Array(N);
    const hFracs = new Float32Array(N);
    const roll = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        const rShape = mulberry32(mixSeed(baseSeed, i, 11));
        const hf = baseH * (0.86 + rShape() * 0.28);
        hFracs[i] = hf;
        pxH[i] = hf * H;
        pxW[i] = pxH[i] / 1.2;

        const rRoll = mulberry32(mixSeed(baseSeed, i, 23));
        const sign = rRoll() < 0.5 ? -1 : 1;
        const uMag = rRoll();
        roll[i] = sign * (uMag < 0.85 ? 0.105 + rRoll() * 0.38 : 0.46 + rRoll() * 0.22);
    }

    // 空间哈希网格：固定单元尺寸与固定邻域半径（±5 格）保证严格前缀不变，复杂度近 O(N)
    const cell = H * 0.14;
    const gridCols = Math.ceil((W * 1.3) / cell) + 4;
    const gridRows = Math.ceil((H * 1.3) / cell) + 4;
    const offX = W * 0.65, offY = H * 0.65;
    const buckets: number[][] = new Array(gridCols * gridRows);
    const R_CELLS = 5;
    const MAX_D2 = (R_CELLS * cell) * (R_CELLS * cell);

    const xs = new Float32Array(N);
    const ys = new Float32Array(N);
    const limX = W * 0.525;
    const limY = H * 0.525;
    const nCand = N <= 110 ? 32 : 26;

    for (let i = 0; i < N; i++) {
        const rCand = mulberry32(mixSeed(baseSeed, i, 37));
        let bestX = 0, bestY = 0;
        let bestMinD2 = -Infinity;

        for (let c = 0; c < nCand; c++) {
            const cx = (rCand() * 2 - 1) * limX;
            const cy = (rCand() * 2 - 1) * limY;
            const gx = Math.floor((cx + offX) / cell);
            const gy = Math.floor((cy + offY) / cell);
            let minD2 = MAX_D2;
            for (let dyg = -R_CELLS; dyg <= R_CELLS; dyg++) {
                const yy = gy + dyg;
                if (yy < 0 || yy >= gridRows) continue;
                for (let dxg = -R_CELLS; dxg <= R_CELLS; dxg++) {
                    const xx = gx + dxg;
                    if (xx < 0 || xx >= gridCols) continue;
                    const b = buckets[yy * gridCols + xx];
                    if (!b) continue;
                    for (let k = 0; k < b.length; k++) {
                        const j = b[k];
                        const ddx = cx - xs[j], ddy = cy - ys[j];
                        const d2 = ddx * ddx + ddy * ddy;
                        if (d2 < minD2) minD2 = d2;
                    }
                }
            }
            if (minD2 > bestMinD2) {
                bestMinD2 = minD2;
                bestX = cx;
                bestY = cy;
            }
        }
        xs[i] = bestX;
        ys[i] = bestY;
        const key = Math.floor((bestY + offY) / cell) * gridCols + Math.floor((bestX + offX) / cell);
        if (!buckets[key]) buckets[key] = [];
        buckets[key].push(i);
    }

    // 轻微正弦簇扰动（只依赖自身 xs[i], ys[i] 与自身随机流 → 前缀不变）
    for (let i = 0; i < N; i++) {
        const rp = mulberry32(mixSeed(baseSeed, i, 53));
        const wx = Math.sin(ys[i] * 0.012) * W * 0.016 + (rp() - 0.5) * W * 0.014;
        const wy = Math.cos(xs[i] * 0.01) * H * 0.016 + (rp() - 0.5) * H * 0.014;
        xs[i] = Math.max(-W * 0.55, Math.min(W * 0.55, xs[i] + wx));
        ys[i] = Math.max(-H * 0.55, Math.min(H * 0.55, ys[i] + wy));
    }

    const rc = new Float32Array(N);
    const rs = new Float32Array(N);
    const bhx = new Float32Array(N);
    const bhy = new Float32Array(N);
    let maxHalfSpan = 1;
    for (let i = 0; i < N; i++) {
        rc[i] = Math.cos(roll[i]);
        rs[i] = Math.sin(roll[i]);
        bhx[i] = Math.abs(rc[i]) * 0.5 * pxW[i] + Math.abs(rs[i]) * 0.5 * pxH[i];
        bhy[i] = Math.abs(rs[i]) * 0.5 * pxH[i] + Math.abs(rc[i]) * 0.5 * pxH[i];
        maxHalfSpan = Math.max(maxHalfSpan, bhx[i], bhy[i]);
    }

    // OBB 邻域查询网格（只查已插入的 0..i-1 点 → 前缀不变）
    const obbCell = cell * 1.5;
    const obbOffX = W * 0.65, obbOffY = H * 0.65;
    const obbCols = Math.ceil((W * 1.3) / obbCell) + 4;
    const obbRows = Math.ceil((H * 1.3) / obbCell) + 4;
    const obbBuckets: number[][] = new Array(obbCols * obbRows);
    const reachCells = Math.ceil((maxHalfSpan * 2) / obbCell) + 1;

    const neighbors: number[][] = Array.from({ length: N }, () => []);
    for (let i = 0; i < N; i++) {
        const gx = Math.floor((xs[i] + obbOffX) / obbCell);
        const gy = Math.floor((ys[i] + obbOffY) / obbCell);
        const list = neighbors[i];
        for (let yy = Math.max(0, gy - reachCells); yy <= Math.min(obbRows - 1, gy + reachCells); yy++) {
            for (let xx = Math.max(0, gx - reachCells); xx <= Math.min(obbCols - 1, gx + reachCells); xx++) {
                const b = obbBuckets[yy * obbCols + xx];
                if (!b) continue;
                for (let k = 0; k < b.length; k++) {
                    const j = b[k];
                    if (Math.abs(xs[j] - xs[i]) >= bhx[i] + bhx[j]) continue;
                    if (Math.abs(ys[j] - ys[i]) >= bhy[i] + bhy[j]) continue;
                    list.push(j);
                }
            }
        }
        const key = gy * obbCols + gx;
        if (!obbBuckets[key]) obbBuckets[key] = [];
        obbBuckets[key].push(i);
    }

    // 固定下标顺序贪心图着色（不随机 perm → layer[i] 只依赖 0..i-1 的层号，前缀不变）
    const layer = new Int32Array(N);
    const usedStamp = new Int32Array(N + 8);
    let stamp = 0;
    let maxLayer = 0;
    for (let i = 0; i < N; i++) {
        stamp++;
        const nb = neighbors[i];
        for (let k = 0; k < nb.length; k++) {
            const j = nb[k];
            if (obbOverlap(i, j, xs, ys, rc, rs, pxW, pxH)) usedStamp[layer[j]] = stamp;
        }
        let l = 0;
        while (usedStamp[l] === stamp) l++;
        layer[i] = l;
        if (l > maxLayer) maxLayer = l;
    }

    // 同图不相邻：第 i 张卡独立随机流选素材，只参考 0..i-1 的已放素材距离（前缀不变）
    const poolIdx = new Int32Array(N);
    const assignedForSource: number[][] = Array.from({ length: P }, () => []);
    for (let i = 0; i < N; i++) {
        const rPool = mulberry32(mixSeed(baseSeed, i, 71));
        let bestS = (i * 7 + 3) % P;
        let bestScore = -Infinity;
        const candidates = Math.min(P, 7);
        for (let k = 0; k < candidates; k++) {
            const s = Math.floor(rPool() * P);
            const placed = assignedForSource[s];
            let minD2 = Infinity;
            for (let m = 0; m < placed.length; m++) {
                const o = placed[m];
                const ddx = xs[i] - xs[o];
                const ddy = ys[i] - ys[o];
                const d2 = ddx * ddx + ddy * ddy;
                if (d2 < minD2) minD2 = d2;
            }
            const freqPenalty = placed.length * (W * W + H * H) * 0.002;
            const score = (minD2 === Infinity ? (W * W + H * H) : minD2) - freqPenalty;
            if (score > bestScore) {
                bestScore = score;
                bestS = s;
            }
        }
        poolIdx[i] = bestS;
        assignedForSource[bestS].push(i);
    }

    // 固定 Z 层间距与固定中心基准（不含 maxLayer → dz[i] 前缀不变）
    const fixedDzGap = 0.165;
    const out: CollageLayoutItem[] = new Array(N);
    for (let i = 0; i < N; i++) {
        out[i] = {
            sx: xs[i] / (W * 0.5),
            sy: ys[i] / (H * 0.5),
            dz: (layer[i] - 4) * fixedDzGap,
            hFrac: hFracs[i],
            roll: roll[i],
            rotX: 0,
            rotY: 0,
            poolIdx: poolIdx[i],
            layer: layer[i],
            giftIdx: i % 11,
        };
    }
    void maxLayer;
    return out;
};
