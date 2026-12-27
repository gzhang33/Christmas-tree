/**
 * Ornaments3D - 真 3D 英伦立体挂饰（替代旧 2D 平面 PNG 贴片）
 *
 * 四类挂饰：
 * - BAUBLE：复古酒红金花 / 祖母绿金花 / 香槟金珠宝 3D 清漆玻璃球 + 立体金腰线、金顶帽、吊环
 * - FLAG：3D 金色旗杆 + 标准米字旗布料（微风吹拂波浪曲面 + 双面布料光照）
 * - BUS：真 3D 红色双层巴士（圆角烤漆车身、凸出玻璃窗带与红色窗柱、四轮金毂、车灯）
 * - CORGI：戴圣诞帽、围红绿条纹围巾的 3D 立体柯基（黑亮鼻头眼、金铃铛）
 *
 * 坐标与悬挂约定（全部共享同一刚体矩阵）：
 * - 每个挂饰实例局部原点 = 枝头挂点 pivot（钉在枝梢，绝不悬空）
 * - 挂饰模型统一平移到「挂环中心 = (0, -HANG_LEN, OUT_DX)」，吊线从局部 (0,0,0) 连至挂环上沿
 * - 实例矩阵 M = T(pivot) * R_y(rotY) * R_swing(rx, rz)，同时作用于本体与吊线（同一矩阵）
 *   → 吊线顶端严格固定在枝头 pivot 不动，本体随微风绕枝头轻柔摆动
 * - 位置生成时校验：本体包围球完全位于树冠外包络之外（不插枝叶）、挂饰间包围球不重叠（互不穿插）
 * - 全部按「类型 × 材质」合并 + InstancedMesh，共 12 个 draw call（含 1 个共享吊线批）；爆炸隐藏时 0 draw call、0 矩阵更新
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PARTICLE_CONFIG } from '../../config/particles';
import { getBoughPoint, sampleBoughEnvelope } from '../../fancy/boughGeometry';
import { useStore } from '../../store/useStore';
import { ASSET_CONFIG } from '../../config/assets';
import { polaroidBridge } from '../../utils/polaroidBridge';
import type { PhotoData } from '../../types';

export type Orn3DType = 'BAUBLE' | 'FLAG' | 'BUS' | 'CORGI' | 'POLAROID';

type Vec3 = [number, number, number];
const TAU = Math.PI * 2;
const HANG_LEN = 0.24;
const OUT_DX = 0.28;
const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);
const _snapPos = new THREE.Vector3();
const _snapQuat = new THREE.Quaternion();
const _snapScl = new THREE.Vector3();
const _snapFull = new THREE.Matrix4();
const _snapCardWorld = new THREE.Matrix4();
const _snapCenterLocal = new THREE.Matrix4().makeTranslation(0, -HANG_LEN - 0.374, OUT_DX);
const _frameDummy = new THREE.Object3D();
_frameDummy.rotation.order = 'YXZ';

const mulberry32 = (seed: number) => {
    let t = seed >>> 0;
    return () => {
        t += 0x6d2b79f5;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
};

// ---------- 几何工具（统一非索引、仅保留 position/normal[/color]，避免 merge 属性不一致） ----------
const _c = new THREE.Color();

const tag = (geo: THREE.BufferGeometry, hex?: string): THREE.BufferGeometry => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    for (const key of Object.keys(g.attributes)) {
        if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    _c.set(hex === undefined ? '#FFFFFF' : hex);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
        arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
};

const xf = (g: THREE.BufferGeometry, pos: Vec3 = [0, 0, 0], rot: Vec3 = [0, 0, 0], scale: Vec3 | number = 1): THREE.BufferGeometry => {
    const s: Vec3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const m = new THREE.Matrix4().compose(
        new THREE.Vector3(pos[0], pos[1], pos[2]),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ')),
        new THREE.Vector3(s[0], s[1], s[2]),
    );
    g.applyMatrix4(m);
    return g;
};

const box = (w: number, h: number, d: number, hex: string | undefined, pos: Vec3, rot: Vec3 = [0, 0, 0]) =>
    xf(tag(new THREE.BoxGeometry(w, h, d), hex), pos, rot);
const sph = (r: number, hex: string | undefined, pos: Vec3, scale: Vec3 | number = 1, seg = 16) =>
    xf(tag(new THREE.SphereGeometry(r, seg, Math.max(10, seg - 4)), hex), pos, [0, 0, 0], scale);
const cyl = (rt: number, rb: number, h: number, hex: string | undefined, pos: Vec3, rot: Vec3 = [0, 0, 0], seg = 16) =>
    xf(tag(new THREE.CylinderGeometry(rt, rb, h, seg), hex), pos, rot);
const tor = (R: number, tube: number, hex: string | undefined, pos: Vec3, rot: Vec3 = [0, 0, 0], seg = 36, tseg = 10, arc = TAU) =>
    xf(tag(new THREE.TorusGeometry(R, tube, tseg, seg, arc), hex), pos, rot);

const rodBetween = (a: Vec3, b: Vec3, r: number, seg = 8): THREE.BufferGeometry => {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    const g = tag(new THREE.CylinderGeometry(r, r, len, seg), undefined);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
    return g;
};

const merge = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    const out = mergeGeometries(list, false);
    if (!out) throw new Error('Ornaments3D merge failed len=' + list.length + ' :: ' + list.map((g,i) => i + ':[' + Object.keys(g.attributes).join(',') + ']').join(' '));
    list.forEach(g => g.dispose());
    out.computeBoundingSphere();
    return out;
};

// ---------- 纹理：复古金花球（等距圆柱投影，按纬度补偿圆纹不变形） ----------
const createVintageBaubleTexture = (baseTop: string, baseMid: string, baseBot: string): THREE.CanvasTexture => {
    const W = 1024, H = 512;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, baseBot);
    grad.addColorStop(0.3, baseMid);
    grad.addColorStop(0.55, baseTop);
    grad.addColorStop(1, baseBot);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    const gold = '#F7D67E';
    const goldDeep = '#C9963E';
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // 实心金箍带（上下宽金边 + 赤道上下细金边）
    const solidBand = (yFrac: number, hPx: number) => {
        const y = yFrac * H;
        g.fillStyle = goldDeep;
        g.fillRect(0, y - hPx / 2 - 2, W, hPx + 4);
        g.fillStyle = gold;
        g.fillRect(0, y - hPx / 2, W, hPx);
    };
    solidBand(0.09, 13);
    solidBand(0.91, 13);
    solidBand(0.34, 6);
    solidBand(0.66, 6);

    // 上下两排饱满金圈（夹在宽金带之间，纬度补偿不变形）
    const drawRow = (lat: number, count: number, radiusPx: number) => {
        const cosLat = Math.cos(lat);
        for (let i = 0; i < count; i++) {
            const cx = ((i + 0.5) / count) * W;
            const cy = H * (0.5 - lat / Math.PI);
            const rx = radiusPx / cosLat;
            const ry = radiusPx;
            g.strokeStyle = goldDeep;
            g.lineWidth = 9;
            g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.stroke();
            g.strokeStyle = gold;
            g.lineWidth = 6.5;
            g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.stroke();
            g.fillStyle = gold;
            g.beginPath(); g.ellipse(cx, cy, Math.max(3, rx * 0.26), ry * 0.26, 0, 0, TAU); g.fill();
        }
    };
    drawRow(1.12, 16, 24);
    drawRow(-1.12, 16, 24);

    // 赤道 8 朵饱满大金雪花 + 间隙金菱星
    const drawSnowflake = (cx: number, cy: number, R: number) => {
        g.save();
        g.translate(cx, cy);
        for (let k = 0; k < 8; k++) {
            g.save();
            g.rotate((k * Math.PI) / 4);
            g.strokeStyle = goldDeep;
            g.lineWidth = 9.5;
            g.beginPath();
            g.moveTo(0, 0); g.lineTo(0, -R);
            g.moveTo(-R * 0.3, -R * 0.48); g.lineTo(0, -R * 0.72); g.lineTo(R * 0.3, -R * 0.48);
            g.moveTo(-R * 0.2, -R * 0.74); g.lineTo(0, -R * 0.94); g.lineTo(R * 0.2, -R * 0.74);
            g.stroke();
            g.strokeStyle = gold;
            g.lineWidth = 6.2;
            g.stroke();
            g.restore();
        }
        g.fillStyle = gold;
        g.beginPath(); g.arc(0, 0, R * 0.18, 0, TAU); g.fill();
        g.restore();
    };
    const drawStar = (cx: number, cy: number, r: number) => {
        g.fillStyle = gold;
        g.beginPath();
        for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4 - Math.PI / 2;
            const rr = k % 2 === 0 ? r : r * 0.38;
            const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
            if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.closePath();
        g.fill();
    };
    for (let i = 0; i < 8; i++) {
        drawSnowflake((i / 8) * W, H * 0.5, 62);
        drawStar(((i + 0.5) / 8) * W, H * 0.5, 15);
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
};

// ---------- 纹理：标准英国米字旗（1:2 比例，精确斜十字顺时针错位） ----------
const createUnionJackTexture = (): THREE.CanvasTexture => {
    const W = 1024, H = 512;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d')!;

    g.fillStyle = '#1D2E68';
    g.fillRect(0, 0, W, H);

    // 白斜十字 St Andrew
    g.strokeStyle = '#F5F2EA';
    g.lineWidth = H / 5;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(W, H);
    g.moveTo(W, 0); g.lineTo(0, H);
    g.stroke();

    // 红斜十字 St Patrick：每个象限内，红线中心相对白斜线中心向固定侧偏移 H/15（垂直于斜线）
    // 标准规则：将斜线看作向量，左上→右下方向与右上→左下方向的红带偏移呈旋转对称
    const redW = H / 15;
    const off = H / 15;
    const ang = Math.atan2(H, W);
    // 向量 (+1,+1)（左上→右下方向，角度 +ang）：左侧法线 (-sin, cos) 指向左上方
    // 按英国国旗规范：左上象限（属于 +1,+1 斜线的左上端）红带偏下方；右下象限红带偏上方 → 即沿 y' 负/正：
    const quads: Array<{ clip: [number, number, number, number]; a: number; yOff: number }> = [
        { clip: [0, 0, W / 2, H / 2], a: ang, yOff: off },            // 左上象限：红带靠下（靠旗心顺时针侧）
        { clip: [W / 2, H / 2, W / 2, H / 2], a: ang, yOff: -off },   // 右下象限：旋转 180° 对称 → yOff 反向
        { clip: [W / 2, 0, W / 2, H / 2], a: -ang, yOff: -off },      // 右上象限
        { clip: [0, H / 2, W / 2, H / 2], a: -ang, yOff: off },       // 左下象限
    ];
    g.strokeStyle = '#C62839';
    g.lineWidth = redW;
    for (const q of quads) {
        g.save();
        g.beginPath();
        g.rect(q.clip[0], q.clip[1], q.clip[2], q.clip[3]);
        g.clip();
        g.translate(W / 2, H / 2);
        g.rotate(q.a);
        g.beginPath();
        g.moveTo(-W, q.yOff);
        g.lineTo(W, q.yOff);
        g.stroke();
        g.restore();
    }

    // 白正十字与红正十字
    g.fillStyle = '#F5F2EA';
    g.fillRect(W / 2 - H / 10, 0, H / 5, H);
    g.fillRect(0, H / 2 - H / 10, W, H / 5);
    g.fillStyle = '#C62839';
    g.fillRect(W / 2 - H / 30, 0, H / 15, H);
    g.fillRect(0, H / 2 - H / 30, W, H / 15);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
};

// 旗面波浪曲面（保留 uv 贴图）：x 从 0.024 到 0.024+w，上边在 yTop
const buildFlagCloth = (w: number, h: number, yTop: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(w, h, 24, 14);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i) + w / 2;
        const u = px / w;
        const py = pos.getY(i);
        const wave = Math.sin(u * Math.PI * 2.1 - 0.4) * (0.014 + 0.065 * u);
        const sag = -0.04 * u * u;
        pos.setXYZ(i, px + 0.024, yTop - h / 2 + py + sag, wave);
    }
    g.computeVertexNormals();
    const nonIdx = g.toNonIndexed();
    g.dispose();
    return nonIdx;
};

// ---------- 四类挂饰模型：以「挂环中心 ringPos」为基准建模，返回尚未平移的几何与挂环坐标 ----------
interface ModelParts {
    ringPos: Vec3;
    /** 相对挂环中心的包围球中心偏移（原始建模坐标系下，挂饰本体中心 - 挂环中心） */
    bodyOffsetFromRing: Vec3;
    boundRadius: number;
    /** 材质槽位名 → 合并几何（含本类金属件，或单独 gold 槽） */
    slots: Record<string, THREE.BufferGeometry>;
}

const buildBaubleModel = (): ModelParts => {
    const R = 0.31;
    const ringY = R + 0.11;
    const gold = merge([
        cyl(0.078, 0.108, 0.095, undefined, [0, R + 0.022, 0], [0, 0, 0], 24),
        tor(0.04, 0.011, undefined, [0, R + 0.10, 0], [0, 0, 0], 20, 8),
        tor(R * Math.cos(0.52) + 0.004, 0.009, undefined, [0, R * Math.sin(0.52), 0], [Math.PI / 2, 0, 0], 48, 8),
        tor(R * Math.cos(0.52) + 0.004, 0.009, undefined, [0, -R * Math.sin(0.52), 0], [Math.PI / 2, 0, 0], 48, 8),
    ]);
    return {
        ringPos: [0, ringY, 0],
        bodyOffsetFromRing: [0, -ringY, 0],
        boundRadius: R + 0.015,
        slots: {
            sphere: new THREE.SphereGeometry(R, 40, 28),
            gold,
        },
    };
};

const buildBusModel = (): ModelParts => {
    const RED = '#B81E2C';
    const CREAM = '#F3E8CF';
    const s = new THREE.Shape();
    s.moveTo(-0.50, -0.25);
    s.lineTo(0.46, -0.25);
    s.quadraticCurveTo(0.545, -0.25, 0.545, -0.15);
    s.lineTo(0.545, 0.22);
    s.quadraticCurveTo(0.545, 0.33, 0.42, 0.335);
    s.lineTo(-0.45, 0.335);
    s.quadraticCurveTo(-0.545, 0.33, -0.545, 0.24);
    s.lineTo(-0.545, -0.18);
    s.quadraticCurveTo(-0.545, -0.25, -0.50, -0.25);
    const shell = new THREE.ExtrudeGeometry(s, {
        depth: 0.42, bevelEnabled: true, bevelThickness: 0.028, bevelSize: 0.028, bevelSegments: 2, steps: 1, curveSegments: 10,
    });
    shell.translate(0, 0, -0.21);

    const paintParts: THREE.BufferGeometry[] = [tag(shell, RED)];
    for (const side of [-1, 1]) {
        // 经典 Routemaster 腰部奶油饰带（贴车壳直壁）
        paintParts.push(box(1.0, 0.028, 0.012, CREAM, [-0.01, 0.06, side * 0.239]));
        // 下层/上层独立红色窗柱（嵌在玻璃外表面，与车身齐平）
        for (const wx of [-0.31, -0.13, 0.05, 0.23]) {
            paintParts.push(box(0.028, 0.15, 0.014, RED, [wx, -0.04, side * 0.238]));
        }
        for (const wx of [-0.30, -0.10, 0.10, 0.30]) {
            paintParts.push(box(0.028, 0.145, 0.014, RED, [wx, 0.155, side * 0.238]));
        }
    }
    paintParts.push(box(0.012, 0.026, 0.36, CREAM, [0.574, 0.06, 0]));
    paintParts.push(box(0.012, 0.05, 0.27, CREAM, [0.574, 0.29, 0])); // 车头奶油路线牌框

    const glassParts = [
        box(0.84, 0.145, 0.014, undefined, [-0.04, -0.04, 0.235]),
        box(0.84, 0.145, 0.014, undefined, [-0.04, -0.04, -0.235]),
        box(0.88, 0.14, 0.014, undefined, [0, 0.155, 0.235]),
        box(0.88, 0.14, 0.014, undefined, [0, 0.155, -0.235]),
        box(0.012, 0.145, 0.31, undefined, [0.572, -0.04, 0]),
        box(0.012, 0.135, 0.31, undefined, [0.572, 0.155, 0]),
        box(0.012, 0.145, 0.31, undefined, [-0.572, -0.04, 0]),
        box(0.012, 0.135, 0.31, undefined, [-0.572, 0.155, 0]),
    ];

    const metalParts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
        for (const wx of [-0.34, 0.34]) {
            metalParts.push(cyl(0.118, 0.118, 0.075, '#1E2028', [wx, -0.235, side * 0.235], [Math.PI / 2, 0, 0], 22));
            metalParts.push(cyl(0.062, 0.062, 0.085, '#F0CB74', [wx, -0.235, side * 0.237], [Math.PI / 2, 0, 0], 16));
        }
        metalParts.push(sph(0.028, '#FFF2C6', [0.576, -0.15, side * 0.14], [0.6, 1, 1], 12));
        metalParts.push(sph(0.022, '#FF5A4E', [-0.576, -0.15, side * 0.14], [0.6, 1, 1], 10));
    }
    metalParts.push(box(0.03, 0.028, 0.44, '#E8C36A', [0.58, -0.235, 0]));
    metalParts.push(tor(0.046, 0.013, '#F0CB74', [0, 0.395, 0], [0, 0, 0], 20, 8)); // 挂环底 0.34 贴车顶 0.335

    const ringPos: Vec3 = [0, 0.395, 0];
    return {
        ringPos,
        bodyOffsetFromRing: [0, -ringPos[1] - 0.01, 0],
        boundRadius: 0.58,
        slots: {
            paint: merge(paintParts),
            glass: merge(glassParts),
            metal: merge(metalParts),
        },
    };
};

const buildCorgiModel = (): ModelParts => {
    const FUR = '#C97B3C';
    const FUR_DARK = '#B56830';
    const CREAM = '#F6EBD8';
    const PINK = '#E6AFA4';
    const SCARF_R = '#A81F30';
    const SCARF_G = '#1E6E4C';
    const HAT_R = '#C02032';

    const fur: THREE.BufferGeometry[] = [];
    const face: THREE.BufferGeometry[] = [];
    const gold: THREE.BufferGeometry[] = [];

    fur.push(sph(0.27, FUR, [0, -0.04, -0.02], [1.0, 1.06, 1.08], 20));
    fur.push(sph(0.21, CREAM, [0, -0.05, 0.11], [0.86, 1.02, 0.75], 16));
    fur.push(sph(0.10, FUR_DARK, [0, 0.06, -0.28], [0.75, 1.25, 0.9], 12));

    fur.push(cyl(0.055, 0.06, 0.22, CREAM, [-0.12, -0.28, 0.12], [0.08, 0, 0], 12));
    fur.push(cyl(0.055, 0.06, 0.22, CREAM, [0.12, -0.28, 0.12], [0.08, 0, 0], 12));
    fur.push(sph(0.068, CREAM, [-0.12, -0.385, 0.145], [1, 0.72, 1.3], 12));
    fur.push(sph(0.068, CREAM, [0.12, -0.385, 0.145], [1, 0.72, 1.3], 12));
    fur.push(cyl(0.06, 0.065, 0.19, CREAM, [-0.15, -0.27, -0.12], [-0.15, 0, 0], 10));
    fur.push(cyl(0.06, 0.065, 0.19, CREAM, [0.15, -0.27, -0.12], [-0.15, 0, 0], 10));

    fur.push(sph(0.255, FUR, [0, 0.26, 0.03], [1.06, 0.96, 0.98], 22));
    fur.push(sph(0.158, CREAM, [0, 0.19, 0.15], [1.02, 0.8, 0.95], 16));

    for (const side of [-1, 1]) {
        fur.push(xf(tag(new THREE.ConeGeometry(0.095, 0.29, 18), FUR), [side * 0.242, 0.55, 0.045], [0, 0, -side * 0.34], [1, 1, 0.46]));
        fur.push(xf(tag(new THREE.ConeGeometry(0.062, 0.20, 12), PINK), [side * 0.246, 0.545, 0.072], [0, 0, -side * 0.34], [1, 1, 0.32]));
    }

    // 圣诞帽：白帽檐 + 向后弯红帽身 + 帽尖白绒球（弯向后 -Z，帽尖位于 x=0 对称面）
    fur.push(tor(0.182, 0.04, CREAM, [0, 0.44, -0.035], [Math.PI / 2 + 0.10, 0, 0], 32, 12));
    const hatPts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) {
        const u = i / 14;
        hatPts.push(new THREE.Vector2(0.178 * Math.pow(1 - u, 0.78) + 0.004, u * 0.28));
    }
    const hatGeo = new THREE.LatheGeometry(hatPts, 28);
    const hp = hatGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
        const bend = Math.pow(Math.max(0, hp.getY(i) / 0.28), 2.2) * 0.085;
        hp.setZ(i, hp.getZ(i) - bend);
    }
    hatGeo.computeVertexNormals();
    fur.push(xf(tag(hatGeo, HAT_R), [0, 0.448, -0.035], [0.10, 0, 0]));
    const pomPos: Vec3 = [0, 0.715, -0.105];
    fur.push(sph(0.05, CREAM, pomPos, 1, 12));

    // 红绿条纹围巾
    const N_SEG = 16;
    for (let i = 0; i < N_SEG; i++) {
        const a = (i / N_SEG) * TAU - Math.PI / 2;
        const col = i % 2 === 0 ? SCARF_R : SCARF_G;
        const arc = new THREE.TorusGeometry(0.215, 0.044, 10, 5, (TAU / N_SEG) * 1.08);
        arc.applyMatrix4(new THREE.Matrix4().makeRotationZ(a));
        arc.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2 + 0.08));
        fur.push(xf(tag(arc, col), [0, 0.095, 0.03]));
    }
    fur.push(box(0.09, 0.22, 0.035, SCARF_R, [-0.055, -0.03, 0.255], [0.12, 0.15, 0.06]));
    fur.push(box(0.09, 0.04, 0.04, SCARF_G, [-0.055, -0.075, 0.26], [0.12, 0.15, 0.06]));
    fur.push(box(0.09, 0.04, 0.04, SCARF_G, [-0.055, -0.135, 0.268], [0.12, 0.15, 0.06]));
    fur.push(box(0.085, 0.17, 0.035, SCARF_G, [0.055, -0.01, 0.25], [0.10, -0.15, -0.05]));
    fur.push(box(0.088, 0.038, 0.04, SCARF_R, [0.055, -0.04, 0.256], [0.10, -0.15, -0.05]));

    face.push(sph(0.036, undefined, [0, 0.218, 0.28], 1, 14));
    face.push(sph(0.029, undefined, [-0.098, 0.29, 0.248], 1, 12));
    face.push(sph(0.029, undefined, [0.098, 0.29, 0.248], 1, 12));
    fur.push(sph(0.008, CREAM, [-0.09, 0.298, 0.272], 1, 6));
    fur.push(sph(0.008, CREAM, [0.106, 0.298, 0.272], 1, 6));

    // 金铃铛与帽尖挂环（挂环中心在帽尖绒球正上方 0.825）
    gold.push(sph(0.048, undefined, [0, 0.045, 0.30], 1, 14));
    const ringPos: Vec3 = [0, 0.79, pomPos[2]];
    gold.push(tor(0.04, 0.011, undefined, ringPos, [0, 0, 0], 18, 8));
    gold.push(rodBetween([0, pomPos[1] + 0.02, pomPos[2]], [0, ringPos[1] - 0.03, ringPos[2]], 0.009));

    return {
        ringPos,
        bodyOffsetFromRing: [0, -0.50 - ringPos[1], 0.04],
        boundRadius: 0.54,
        slots: {
            fur: merge(fur),
            face: merge(face),
            gold: merge(gold),
        },
    };
};

const buildFlagModel = (): ModelParts => {
    const yTop = 0.38;
    const topBallY = yTop + 0.05;
    const ringPos: Vec3 = [0, topBallY + 0.062, 0];
    const poleBottom = yTop - 0.60;
    const poleTop = topBallY;
    const gold = merge([
        cyl(0.016, 0.016, poleTop - poleBottom, undefined, [0, (poleTop + poleBottom) / 2, 0], [0, 0, 0], 12),
        sph(0.038, undefined, [0, topBallY, 0], 1, 14),
        cyl(0.025, 0.025, 0.03, undefined, [0, poleBottom, 0], [0, 0, 0], 12),
        tor(0.035, 0.01, undefined, ringPos, [0, 0, 0], 18, 8),
    ]);
    return {
        ringPos,
        bodyOffsetFromRing: [0.46, (yTop - 0.27) - ringPos[1], 0],
        boundRadius: 0.54,
        slots: {
            cloth: buildFlagCloth(0.92, 0.54, yTop),
            gold,
        },
    };
};

// ---------- 拍立得相纸挂饰（宽 0.52 高 0.624，上窄下宽白边与照片墙一致，金夹子夹住上沿） ----------
const POLAROID_PW = 0.52;
const POLAROID_PH = 0.624;

const buildPolaroidModel = (): ModelParts => {
    // 相纸卡纸：薄盒带真实厚度；非正面顶点 UV 收到纹理右上角纯色奶油白区域，单 draw call 解决正反面与侧面
    const card = new THREE.BoxGeometry(POLAROID_PW, POLAROID_PH, 0.012).toNonIndexed();
    const pos = card.attributes.position, nor = card.attributes.normal, uv = card.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
        if (nor.getZ(i) < 0.9) uv.setXY(i, 0.985, 0.985);
    }
    uv.needsUpdate = true;

    // 照片窗口平面：与卡纸白边严格对齐（窗口宽 0.86*PW 高 0.96*PW，中心上移 0.06*PW，贴在卡纸正面 z=0.006 之前）
    const photo = new THREE.PlaneGeometry(POLAROID_PW * 0.86, POLAROID_PW * 0.96)
        .translate(0, POLAROID_PW * 0.06, 0.0072);

    const topY = POLAROID_PH / 2;
    const ringY = topY + 0.062;
    const ringPos: Vec3 = [0, ringY, 0];
    const gold = merge([
        // 前后夹片夹住上白边
        box(0.068, 0.058, 0.011, undefined, [0, topY - 0.002, 0.011]),
        box(0.068, 0.058, 0.011, undefined, [0, topY - 0.002, -0.011]),
        // 夹子顶梁与小铆钉轴
        box(0.07, 0.016, 0.034, undefined, [0, topY + 0.024, 0]),
        cyl(0.008, 0.008, 0.042, undefined, [0, topY + 0.008, 0], [Math.PI / 2, 0, 0], 12),
        // 连接颈与挂环（挂环中心即 ringPos，吊线穿入环圈）
        cyl(0.008, 0.009, 0.026, undefined, [0, topY + 0.044, 0], [0, 0, 0], 10),
        tor(0.034, 0.0085, undefined, ringPos, [0, 0, 0], 22, 8),
    ]);

    return {
        ringPos,
        bodyOffsetFromRing: [0, -ringY, 0],
        boundRadius: Math.hypot(POLAROID_PW / 2, POLAROID_PH / 2) + 0.012,
        slots: { card, photo, gold },
    };
};

const createPolaroidCardTexture = (): THREE.CanvasTexture => {
    const W = 480, H = 576;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d')!;
    // 暖奶油相纸底（与照片墙 uFrameColor #FFFBF2 一致）
    g.fillStyle = '#FFFBF2';
    g.fillRect(0, 0, W, H);
    // 下白边中央烫金印记（窗口下沿在 0.85*H = 489.6，底边 576，中心约 533）
    g.fillStyle = '#B99245';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'italic 600 21px Georgia, "Times New Roman", serif';
    g.fillText('London Noel', W / 2, 533);
    // 两侧小烫金菱形
    const diamond = (x: number, y: number, r: number) => {
        g.beginPath();
        g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y);
        g.closePath(); g.fill();
    };
    diamond(W / 2 - 76, 533, 4.2);
    diamond(W / 2 + 76, 533, 4.2);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
};

// 与 CollagePhotoWall 完全一致的照片池顺序（官方 12 个回忆 + 去重后的用户上传图）
interface PolaroidPoolItem { id: string; url: string; videoUrl: string | null }
const buildPolaroidPool = (photos: PhotoData[] = []): PolaroidPoolItem[] => {
    const list: PolaroidPoolItem[] = ASSET_CONFIG.memories.map(m => ({
        id: m.id, url: m.image, videoUrl: m.video ?? null,
    }));
    const seen = new Set(list.map(p => p.url));
    for (const p of photos || []) {
        if (p?.url && !seen.has(p.url)) {
            seen.add(p.url);
            list.push({ id: p.id || p.url, url: p.url, videoUrl: null });
        }
    }
    return list;
};

const buildPolaroidAtlas = (pool: PolaroidPoolItem[]) => {
    const count = Math.max(1, Math.min(64, pool.length));
    const cols = 4;
    const rows = Math.ceil(count / cols);
    const cellW = 172, cellH = 192;
    const W = cols * cellW, H = rows * cellH;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d')!;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;

    const uvRects: Array<[number, number, number, number]> = [];
    const drawCellPlaceholder = (i: number) => {
        const col = i % cols, row = Math.floor(i / cols);
        const x = col * cellW, y = row * cellH;
        const grad = ctx.createLinearGradient(x, y, x, y + cellH);
        grad.addColorStop(0, '#F4E9D2');
        grad.addColorStop(1, '#E5CFA2');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, cellW, cellH);
    };
    for (let i = 0; i < count; i++) {
        const col = i % cols, row = Math.floor(i / cols);
        const uScale = cellW / W, vScale = cellH / H;
        uvRects[i] = [col * uScale, 1 - (row + 1) * vScale, uScale, vScale];
        drawCellPlaceholder(i);
    }
    tex.needsUpdate = true;

    // 图片异步加载完成后逐格 cover 重绘（暖色占位无黑闪）
    let disposed = false;
    for (let i = 0; i < count; i++) {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
            if (disposed) return;
            const col = i % cols, row = Math.floor(i / cols);
            const dx = col * cellW, dy = row * cellH;
            const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
            if (!iw || !ih) return;
            const ia = iw / ih, ca = cellW / cellH;
            let sw = iw, sh = ih, sx = 0, sy = 0;
            if (ia > ca) { sw = ih * ca; sx = (iw - sw) * 0.5; } else { sh = iw / ca; sy = (ih - sh) * 0.5; }
            ctx.drawImage(img, sx, sy, sw, sh, dx, dy, cellW, cellH);
            tex.needsUpdate = true;
        };
        img.src = pool[i].url;
    }
    return { tex, uvRects, dispose: () => { disposed = true; tex.dispose(); } };
};

// ---------- 位置与防穿模计算 ----------
interface Placement {
    type: Orn3DType;
    variant: number;
    pivot: [number, number, number];
    rotY: number;
    scale: number;
    phase: number;
    speed: number;
    ampX: number;
    ampZ: number;
    poolIdx?: number;
}

const buildPlacements = (maxCount: number, poolLen = 12) => {
    const rand = mulberry32(20251225);
    const models = {
        BAUBLE: buildBaubleModel(),
        BUS: buildBusModel(),
        CORGI: buildCorgiModel(),
        FLAG: buildFlagModel(),
        POLAROID: buildPolaroidModel(),
    };

    // 拍立得占比约 48%，其余英伦 3D 挂饰按比例填充（交错轮询入队）
    const polarCount = Math.max(4, Math.round(maxCount * 0.48));
    const rem = Math.max(0, maxCount - polarCount);
    const bCount = Math.round(rem * 0.45);
    const busCount = Math.round(rem * 0.22);
    const corgiCount = Math.round(rem * 0.17);
    const flagCount = Math.max(0, rem - bCount - busCount - corgiCount);
    const rawQuota: Array<{ type: Orn3DType; count: number; tMin: number; tMax: number }> = [
        { type: 'POLAROID', count: polarCount, tMin: 0.10, tMax: 0.86 },
        { type: 'BAUBLE', count: bCount, tMin: 0.08, tMax: 0.86 },
        { type: 'BUS', count: busCount, tMin: 0.18, tMax: 0.78 },
        { type: 'CORGI', count: corgiCount, tMin: 0.10, tMax: 0.64 },
        { type: 'FLAG', count: flagCount, tMin: 0.30, tMax: 0.88 },
    ];
    const qMap = Object.fromEntries(rawQuota.map(q => [q.type, q])) as Record<Orn3DType, typeof rawQuota[number]>;
    const queue: Orn3DType[] = [];
    for (let k = 0; k < maxCount + 12; k++) {
        for (const q of rawQuota) {
            if (q.count > 0 && queue.filter(t => t === q.type).length < q.count) queue.push(q.type);
        }
    }

    const items: Placement[] = [];
    const centers: Vec3[] = [];
    const radii: number[] = [];
    const minBranch = PARTICLE_CONFIG.treeBottomY;
    let polarSeq = 0;
    const safePoolLen = Math.max(1, poolLen);

    // 局部点 (x, y, z) 经实例矩阵（旋转 rotY + 缩放 scale + 平移 pivot）后的世界坐标
    const toWorld = (pivot: Vec3, rotY: number, scale: number, lx: number, ly: number, lz: number): Vec3 => {
        const c = Math.cos(rotY), s = Math.sin(rotY);
        return [
            pivot[0] + (lx * c + lz * s) * scale,
            pivot[1] + ly * scale,
            pivot[2] + (-lx * s + lz * c) * scale,
        ];
    };

    for (const type of queue) {
        const q = qMap[type];
        const mp = models[type];
        for (let att = 0; att < 500; att++) {
            const t = q.tMin + rand() * (q.tMax - q.tMin);
            const angle = rand() * TAU;
            const bp = getBoughPoint(t, angle, 1.0);
            // 拍立得枝头吊点外推到枝梢外侧，让相纸垂在枝簇外的空气里，远离内部树粒子光斑遮挡
            const pivotOut = type === 'POLAROID' ? bp.r + 0.30 : bp.r + 0.04;
            const pivot: Vec3 = [Math.cos(angle) * pivotOut, bp.y + 0.03, Math.sin(angle) * pivotOut];
            // 局部 +Z 沿径向朝外 → 巴士侧面朝外、柯基脸朝外、旗面正对树外
            const rotY = Math.PI / 2 - angle + (rand() - 0.5) * 0.22;
            const scale = 0.58 + rand() * 0.10; // 整体缩小至原尺寸约 62%，更显精致

            // 本体包围球世界中心（挂环局部位置 = (0, -HANG_LEN, OUT_DX)，本体再偏 bodyOffsetFromRing）
            const localBodyY = -HANG_LEN + mp.bodyOffsetFromRing[1];
            const localBodyZ = OUT_DX + mp.bodyOffsetFromRing[2];
            const cw = toWorld(pivot, rotY, scale, 0, localBodyY, localBodyZ);
            const br = mp.boundRadius * scale;

            // 1) 防树枝穿模：包围球整体位于其底部高度对应的树冠包络外
            const bottomY = cw[1] - br;
            const tBot = (bottomY - minBranch) / PARTICLE_CONFIG.treeHeight;
            if (tBot < 0.015) continue; // 不低于树底雪地面
            const envR = sampleBoughEnvelope(Math.min(0.99, tBot), angle).outerR;
            const horizR = Math.hypot(cw[0], cw[2]);
            if (horizR < envR + br + 0.08) continue;

            // 2) 挂饰间防互穿：包围球净距 ≥ 0.18
            let clash = false;
            for (let i = 0; i < centers.length; i++) {
                const c = centers[i];
                const dx = c[0] - cw[0], dy = c[1] - cw[1], dz = c[2] - cw[2];
                const minD = br + radii[i] + 0.14;
                if (dx * dx + dy * dy + dz * dz < minD * minD) { clash = true; break; }
            }
            if (clash) continue;

            centers.push(cw);
            radii.push(br);
            const poolIdx = type === 'POLAROID' ? (polarSeq++ % safePoolLen) : undefined;
            items.push({
                type,
                variant: type === 'BAUBLE' ? (rand() < 0.46 ? 0 : rand() < 0.5 ? 1 : 2) : 0,
                pivot,
                rotY,
                scale,
                phase: rand() * TAU,
                speed: type === 'POLAROID' ? 0.95 + rand() * 0.45 : 1.25 + rand() * 0.7,
                ampX: type === 'POLAROID' ? 0.016 + rand() * 0.010 : 0.032 + rand() * 0.022,
                ampZ: type === 'POLAROID' ? 0.014 + rand() * 0.009 : 0.028 + rand() * 0.022,
                poolIdx,
            });
            break;
        }
    }

    return { items, models };
};

// ---------- 组件 ----------
interface BatchSpec {
    key: string;
    type: Orn3DType;
    filterVariant?: number;
    slot: string;
    material: THREE.Material;
    isJewel?: boolean;
}

export const Ornaments3D: React.FC<{ maxCount: number; photos?: PhotoData[] }> = ({ maxCount, photos = [] }) => {
    const groupRef = useRef<THREE.Group>(null);
    const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
    const lineRef = useRef<THREE.InstancedMesh>(null);
    const { gl, camera } = useThree();
    const hoverItemRef = useRef<number>(-1);

    const pool = useMemo(() => buildPolaroidPool(photos), [photos]);

    const data = useMemo(() => {
        const { items, models } = buildPlacements(maxCount, pool.length);
        const atlas = buildPolaroidAtlas(pool);
        const cardTex = createPolaroidCardTexture();

        const vintageTex = createVintageBaubleTexture('#A82436', '#8F1929', '#690E1B');
        const greenTex = createVintageBaubleTexture('#2A8A6B', '#1B6A50', '#104536');
        const flagTex = createUnionJackTexture();

        const goldMat = new THREE.MeshStandardMaterial({ color: '#E8C36A', metalness: 1.0, roughness: 0.21, envMapIntensity: 1.2 });
        const vintageMat = new THREE.MeshPhysicalMaterial({
            map: vintageTex, metalness: 0.05, roughness: 0.20, clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.05,
        });
        const greenMat = new THREE.MeshPhysicalMaterial({
            map: greenTex, metalness: 0.05, roughness: 0.20, clearcoat: 1.0, clearcoatRoughness: 0.07, envMapIntensity: 1.05,
        });
        const jewelMat = new THREE.MeshPhysicalMaterial({
            color: '#FFFFFF', metalness: 0.80, roughness: 0.17, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.25,
        });
        const flagMat = new THREE.MeshPhysicalMaterial({
            map: flagTex, roughness: 0.68, metalness: 0.04, side: THREE.DoubleSide, envMapIntensity: 0.4,
            sheen: 0.4, sheenRoughness: 0.7, sheenColor: new THREE.Color('#FFF4DC'),
        });
        const busPaintMat = new THREE.MeshPhysicalMaterial({
            vertexColors: true, metalness: 0.22, roughness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.1, envMapIntensity: 1.1,
        });
        const busGlassMat = new THREE.MeshPhysicalMaterial({
            color: '#162338', metalness: 0.85, roughness: 0.09, clearcoat: 1.0, envMapIntensity: 1.35,
        });
        const busMetalMat = new THREE.MeshStandardMaterial({
            vertexColors: true, metalness: 0.70, roughness: 0.28, envMapIntensity: 1.15,
        });
        const furMat = new THREE.MeshStandardMaterial({
            vertexColors: true, roughness: 0.64, metalness: 0.03, envMapIntensity: 0.55,
        });
        const faceMat = new THREE.MeshPhysicalMaterial({
            color: '#17110E', roughness: 0.1, metalness: 0.1, clearcoat: 1.0, envMapIntensity: 1.2,
        });
        const cardMat = new THREE.MeshStandardMaterial({
            map: cardTex, roughness: 0.52, metalness: 0.02, envMapIntensity: 0.5,
            emissive: new THREE.Color('#FFF4DE'), emissiveIntensity: 0.12,
        });
        // 照片面材质：通过每实例 aUvRect 从共享图集采样各自照片（1 draw call 贴 N 张不同照片）
        // color 设为微暖高亮系数（不用 emissiveMap，避免未裁 UV 采样整图集串色），让照片在夜景中鲜明通透
        const photoMat = new THREE.MeshStandardMaterial({
            map: atlas.tex, roughness: 0.42, metalness: 0.02, envMapIntensity: 0.36,
        });
        photoMat.color.setRGB(1.24, 1.21, 1.15);
        photoMat.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec4 aUvRect;\nvarying vec4 vUvRect;')
                .replace('#include <uv_vertex>', '#include <uv_vertex>\nvUvRect = aUvRect;');
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec4 vUvRect;')
                .replace('#include <map_fragment>', [
                    '#ifdef USE_MAP',
                    'vec4 sampledDiffuseColor = texture2D( map, vUvRect.xy + clamp(vMapUv, 0.0, 1.0) * vUvRect.zw );',
                    'diffuseColor *= sampledDiffuseColor;',
                    '#endif',
                ].join('\n'));
        };
        photoMat.customProgramCacheKey = () => 'orn3d-polaroid-atlas-v1';

        // 把每个槽位的几何平移到「挂环中心位于 (0, -HANG_LEN, OUT_DX)」的枝头 pivot 局部系
        const placeAtRing = (g: THREE.BufferGeometry, ringPos: Vec3): THREE.BufferGeometry =>
            g.translate(-ringPos[0], -ringPos[1] - HANG_LEN, -ringPos[2] + OUT_DX);

        const placedGeos = new Set<THREE.BufferGeometry>();
        const placeSlot = (m: ModelParts, slot: string) => {
            const key = `${m.ringPos.join(',')}|${slot}`;
            void key;
            const g = m.slots[slot];
            if (placedGeos.has(g)) return g;
            placedGeos.add(g);
            return placeAtRing(g, m.ringPos);
        };

        const specs: BatchSpec[] = [
            { key: 'bauble-vintage', type: 'BAUBLE', filterVariant: 0, slot: 'sphere', material: vintageMat },
            { key: 'bauble-green', type: 'BAUBLE', filterVariant: 1, slot: 'sphere', material: greenMat },
            { key: 'bauble-jewel', type: 'BAUBLE', filterVariant: 2, slot: 'sphere', material: jewelMat, isJewel: true },
            { key: 'bauble-gold', type: 'BAUBLE', slot: 'gold', material: goldMat },
            { key: 'flag-cloth', type: 'FLAG', slot: 'cloth', material: flagMat },
            { key: 'flag-gold', type: 'FLAG', slot: 'gold', material: goldMat },
            { key: 'bus-paint', type: 'BUS', slot: 'paint', material: busPaintMat },
            { key: 'bus-glass', type: 'BUS', slot: 'glass', material: busGlassMat },
            { key: 'bus-metal', type: 'BUS', slot: 'metal', material: busMetalMat },
            { key: 'corgi-fur', type: 'CORGI', slot: 'fur', material: furMat },
            { key: 'corgi-face', type: 'CORGI', slot: 'face', material: faceMat },
            { key: 'corgi-gold', type: 'CORGI', slot: 'gold', material: goldMat },
            { key: 'polaroid-card', type: 'POLAROID', slot: 'card', material: cardMat },
            { key: 'polaroid-photo', type: 'POLAROID', slot: 'photo', material: photoMat },
            { key: 'polaroid-gold', type: 'POLAROID', slot: 'gold', material: goldMat },
        ];
        // 共享 geometry 引用去重：sphere 被 3 个材质共享同一份平移几何，其余各槽位独立
        const geometryMap = new Map<string, THREE.BufferGeometry>();
        const batchGeos = specs.map(s => {
            const m = models[s.type];
            const cacheKey = `${s.type}:${s.slot}`;
            if (!geometryMap.has(cacheKey)) {
                const src = m.slots[s.slot];
                geometryMap.set(cacheKey, placeAtRing(src.clone(), m.ringPos));
            }
            void placeSlot;
            return geometryMap.get(cacheKey)!;
        });

        // 共享吊线几何（局部从枝头 (0,0,0) 连至挂环上沿）
        const lineGeo = rodBetween([0, 0, 0], [0, -HANG_LEN + 0.035, OUT_DX], 0.0085, 7);

        const batchIndices = specs.map(s =>
            items.map((p, i) => {
                if (p.type !== s.type) return -1;
                if (s.filterVariant !== undefined && p.variant !== s.filterVariant) return -1;
                return i;
            }).filter(i => i >= 0)
        );
        const matrixPool = items.map(() => new THREE.Matrix4());

        // 宝石球配色
        const jewelPalette = ['#E3BE6B', '#DDA27E', '#DCE3EC', '#C9A24E'].map(h => new THREE.Color(h));
        const jewelColorByPIdx = new Map<number, THREE.Color>();
        items.forEach((p, i) => {
            if (p.type === 'BAUBLE' && p.variant === 2) {
                jewelColorByPIdx.set(i, jewelPalette[jewelColorByPIdx.size % jewelPalette.length]);
            }
        });

        return {
            items, specs, batchGeos, batchIndices, lineGeo, goldMat, jewelColorByPIdx, matrixPool, uvRects: atlas.uvRects,
            dispose: () => {
                vintageTex.dispose(); greenTex.dispose(); flagTex.dispose(); cardTex.dispose(); atlas.dispose();
                [goldMat, vintageMat, greenMat, jewelMat, flagMat, busPaintMat, busGlassMat, busMetalMat, furMat, faceMat, cardMat, photoMat].forEach(m => m.dispose());
                batchGeos.forEach(g => g.dispose());
            },
        };
    }, [maxCount, pool]);

    const closeupTarget = useRef<{ pos: THREE.Vector3; look: THREE.Vector3 } | null>(null);

    // 初始化实例色 + 挂饰调试句柄（仅本地测试读取）
    useLayoutEffect(() => {
        data.specs.forEach((s, bi) => {
            const im = meshRefs.current[bi];
            if (!im || !s.isJewel) return;
            data.batchIndices[bi].forEach((pIdx, k) => {
                const col = data.jewelColorByPIdx.get(pIdx);
                if (col) im.setColorAt(k, col);
            });
            if (im.instanceColor) im.instanceColor.needsUpdate = true;
        });

        // 绑定拍立得照片面的实例 UV 矩形属性（静态只写一次，useFrame 不更新）
        const photoBi = data.specs.findIndex(s => s.key === 'polaroid-photo');
        if (photoBi >= 0 && meshRefs.current[photoBi]) {
            const im = meshRefs.current[photoBi]!;
            const idxArr = data.batchIndices[photoBi];
            const uvArr = new Float32Array(idxArr.length * 4);
            idxArr.forEach((pIdx, k) => {
                const r = data.uvRects[data.items[pIdx].poolIdx ?? 0] || [0, 0, 1, 1];
                uvArr[k * 4] = r[0]; uvArr[k * 4 + 1] = r[1]; uvArr[k * 4 + 2] = r[2]; uvArr[k * 4 + 3] = r[3];
            });
            im.geometry.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(uvArr, 4));
        }
        const cardBi = data.specs.findIndex(s => s.key === 'polaroid-card');
        if (cardBi >= 0 && meshRefs.current[cardBi]) {
            const im = meshRefs.current[cardBi]!;
            im.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 60);
        }

        (window as unknown as Record<string, unknown>).__orn3d = {
            getStats: () => {
                const types: Record<string, number> = {};
                data.items.forEach(i => { types[i.type] = (types[i.type] || 0) + 1; });
                return { total: data.items.length, types, drawBatches: data.batchIndices.filter(a => a.length > 0).length + 1 };
            },
            // 找某类型中最靠近正前方（+Z 方向）的挂饰索引，返回其中心世界坐标（供相机微距实拍）
            getCloseupPoint: (type: Orn3DType) => {
                const group = groupRef.current;
                if (!group || !lineRef.current) return null;
                group.updateMatrixWorld(true);
                const localYMap: Record<Orn3DType, number> = {
                    BAUBLE: -HANG_LEN - 0.41,  // 球心在挂环下 ~0.41
                    BUS: -HANG_LEN - 0.40,     // 车中心在挂环下 ~0.40
                    CORGI: -HANG_LEN - 0.50,   // 头胸中心
                    FLAG: -HANG_LEN - 0.39,    // 旗面中心
                    POLAROID: -HANG_LEN - 0.374, // 拍立得相纸中心
                };
                const m = new THREE.Matrix4();
                const full = new THREE.Matrix4();
                let best: THREE.Vector3 | null = null;
                let bestScore = -Infinity;
                let bestScale = 1;
                data.items.forEach((p, idx) => {
                    if (p.type !== type) return;
                    lineRef.current!.getMatrixAt(idx, m);
                    full.multiplyMatrices(group.matrixWorld, m);
                    const v = new THREE.Vector3(0, localYMap[type], type === 'POLAROID' ? OUT_DX : 0).applyMatrix4(full);
                    const score = v.z + v.x * 0.25 - Math.abs(v.y - 0.5) * 0.35;
                    if (score > bestScore) { bestScore = score; best = v; bestScale = p.scale; }
                });
                if (!best) return null;
                const vv = best as THREE.Vector3;
                return { x: vv.x, y: vv.y, z: vv.z, scale: bestScale };
            },
            getPolaroidScreenTargets: () => {
                const im = (() => {
                    const bi = data.specs.findIndex(s => s.key === 'polaroid-card');
                    return bi >= 0 ? meshRefs.current[bi] : null;
                })();
                if (!im) return [];
                const v = new THREE.Vector3();
                const out: Array<{ x: number; y: number; poolIdx: number; id: string; scale: number }> = [];
                data.items.forEach((it, idx) => {
                    if (it.type !== 'POLAROID' || it.poolIdx === undefined) return;
                    const m = new THREE.Matrix4();
                    lineRef.current!.getMatrixAt(idx, m);
                    m.premultiply(groupRef.current!.matrixWorld);
                    v.set(0, -HANG_LEN - 0.374, OUT_DX).applyMatrix4(m);
                    v.project(camera);
                    if (v.z > 1) return;
                    const rect = gl.domElement.getBoundingClientRect();
                    const sx = (v.x * 0.5 + 0.5) * rect.width + rect.left;
                    const sy = (-v.y * 0.5 + 0.5) * rect.height + rect.top;
                    out.push({ x: sx, y: sy, poolIdx: it.poolIdx, id: pool[it.poolIdx]?.id || '', scale: it.scale });
                });
                return out;
            },
        };
    }, [data, pool, camera, gl]);

    // 拍立得挂饰点击与悬停（window 捕获阶段拦截，防止树下隐形代理锥抢先触发普通爆炸）
    useEffect(() => {
        const el = gl.domElement;
        const cardBi = data.specs.findIndex(s => s.key === 'polaroid-card');
        const cardIm = cardBi >= 0 ? meshRefs.current[cardBi] : null;
        if (!cardIm || cardBi < 0) return;

        const raycaster = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        let downX = 0, downY = 0;
        let lastHoverCheck = 0;

        const isTreeReady = () => {
            const st = useStore.getState();
            return !st.isExploded && st.landingPhase === 'tree' && st.treeMorphState === 'idle';
        };
        const isVisibleChain = (obj: THREE.Object3D) => {
            let o: THREE.Object3D | null = obj;
            while (o) { if (!o.visible) return false; o = o.parent; }
            return true;
        };
        const pickPolaroid = (clientX: number, clientY: number): number => {
            if (!isTreeReady() || !isVisibleChain(cardIm)) return -1;
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return -1;
            ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
            raycaster.setFromCamera(ndc, camera);
            const hits = raycaster.intersectObject(cardIm, false);
            for (const h of hits) {
                if (h.instanceId !== undefined) return data.batchIndices[cardBi][h.instanceId] ?? -1;
            }
            return -1;
        };
        const onPointerDown = (e: PointerEvent) => { downX = e.clientX; downY = e.clientY; };
        const onClickCapture = (e: MouseEvent) => {
            if (e.button !== 0) return;
            if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
            if (!isTreeReady()) return;
            const idx = pickPolaroid(e.clientX, e.clientY);
            if (idx < 0) return;
            const poolIdx = data.items[idx]?.poolIdx;
            if (poolIdx === undefined) return;
            e.stopPropagation();
            e.preventDefault();
            hoverItemRef.current = -1;
            el.style.cursor = 'default';
            polaroidBridge.requestOpen(poolIdx);
            useStore.getState().triggerExplosion();
        };
        const onPointerMove = (e: PointerEvent) => {
            const now = performance.now();
            if (now - lastHoverCheck < 50) return;
            lastHoverCheck = now;
            if (!isTreeReady()) {
                if (hoverItemRef.current !== -1) { hoverItemRef.current = -1; el.style.cursor = 'default'; }
                return;
            }
            const idx = pickPolaroid(e.clientX, e.clientY);
            if (idx !== hoverItemRef.current) {
                hoverItemRef.current = idx;
                el.style.cursor = idx >= 0 ? 'pointer' : 'default';
            }
        };
        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('click', onClickCapture, true);
        window.addEventListener('pointermove', onPointerMove, true);
        return () => {
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('click', onClickCapture, true);
            window.removeEventListener('pointermove', onPointerMove, true);
            hoverItemRef.current = -1;
        };
    }, [data, gl, camera]);

    useFrame((state) => {
        const group = groupRef.current;
        if (!group) return;
        const isExplodedNow = useStore.getState().isExploded;
        // 向上找 ornamentGroup（TreeParticles 中按爆炸进度控制 visible）
        let vis = group.visible;
        let p = group.parent;
        while (p && vis) {
            if (!p.visible) vis = false;
            p = p.parent;
        }
        // 爆炸第一帧即使整组已隐藏，也继续向下执行一次以保证拍立得实例矩阵全部清零
        if (!vis && !isExplodedNow) return;

        const time = state.clock.elapsedTime;
        const dummy = _frameDummy;
        const matByIdx = data.matrixPool;

        data.items.forEach((it, i) => {
            const swingX = Math.sin(time * it.speed + it.phase) * it.ampX;
            const swingZ = Math.cos(time * it.speed * 0.83 + it.phase * 1.3) * it.ampZ;
            const wantH = hoverItemRef.current === i ? 1 : 0;
            const prevH = (it as unknown as { _h?: number })._h ?? 0;
            const nh = prevH + (wantH - prevH) * 0.22;
            (it as unknown as { _h?: number })._h = nh;
            dummy.position.set(it.pivot[0], it.pivot[1], it.pivot[2]);
            dummy.rotation.set(swingX, it.rotY, swingZ);
            dummy.scale.setScalar(it.scale * (1 + 0.24 * nh));
            dummy.updateMatrix();
            matByIdx[i].copy(dummy.matrix);
        });

        // 非爆炸态：缓存拍立得相纸中心的真实世界位姿（含树自转和父级变换），供爆炸瞬间原地起飞
        if (!isExplodedNow && vis) {
            group.updateMatrixWorld(true);
            const snap: Array<{ poolIdx: number; pos: [number, number, number]; quat: [number, number, number, number]; cardScale: number }> = [];
            data.items.forEach((it, i) => {
                if (it.type !== 'POLAROID' || it.poolIdx === undefined) return;
                _snapFull.multiplyMatrices(group.matrixWorld, matByIdx[i]);
                _snapCardWorld.multiplyMatrices(_snapFull, _snapCenterLocal);
                _snapCardWorld.decompose(_snapPos, _snapQuat, _snapScl);
                snap.push({
                    poolIdx: it.poolIdx,
                    pos: [_snapPos.x, _snapPos.y, _snapPos.z],
                    quat: [_snapQuat.x, _snapQuat.y, _snapQuat.z, _snapQuat.w],
                    cardScale: (POLAROID_PW * _snapScl.x) / 1.18,
                });
            });
            polaroidBridge.takeoffSnapshot = snap;
        }

        const lm = lineRef.current;
        if (lm) {
            for (let i = 0; i < matByIdx.length; i++) {
                const hideThis = isExplodedNow && data.items[i]?.type === 'POLAROID';
                lm.setMatrixAt(i, hideThis ? ZERO_MATRIX : matByIdx[i]);
            }
            lm.instanceMatrix.needsUpdate = true;
        }

        data.batchIndices.forEach((indices, bi) => {
            const im = meshRefs.current[bi];
            if (!im) return;
            const isPolarBatch = data.specs[bi].type === 'POLAROID';
            for (let k = 0; k < indices.length; k++) {
                im.setMatrixAt(k, isExplodedNow && isPolarBatch ? ZERO_MATRIX : matByIdx[indices[k]]);
            }
            im.instanceMatrix.needsUpdate = true;
        });

        // 微距调试相机（仅在 URL hash 带 #ornCloseup=TYPE 时激活，不影响正常浏览）
        const params = new URLSearchParams(window.location.hash.replace(/^#/, '') || window.location.search.replace(/^\?/, ''));
        const q = params.get('ornCloseup') as Orn3DType | null;
        const st = state as unknown as { controls?: { enabled: boolean; target: THREE.Vector3; update: () => void } };
        if (!q || (q !== 'BUS' && q !== 'CORGI' && q !== 'BAUBLE' && q !== 'FLAG' && q !== 'POLAROID')) {
            if (closeupTarget.current) {
                closeupTarget.current = null;
                if (st.controls) st.controls.enabled = true;
            }
        } else {
            if (st.controls && st.controls.enabled) st.controls.enabled = false;
            const view = params.get('ornView') || 'front';
            const key = `${q}:${view}`;
            if (!closeupTarget.current || (closeupTarget.current as any).key !== key) {
                group.updateMatrixWorld(true);
                const pt = (window as any).__orn3d?.getCloseupPoint(q);
                if (pt) {
                    const center = new THREE.Vector3(pt.x, pt.y, pt.z);
                    const dir = view === 'side'
                        ? (q === 'POLAROID' ? new THREE.Vector3(0.55, 0.08, 1) : new THREE.Vector3(1, 0.18, 0.3))
                        : (q === 'POLAROID' ? new THREE.Vector3(0.12, 0.05, 1) : new THREE.Vector3(0.28, 0.1, 1));
                    const distFactor = q === 'POLAROID' ? 1.45 : 2.0;
                    const offset = dir.normalize().multiplyScalar(distFactor * ((pt as any).scale || 1));
                    closeupTarget.current = { pos: center.clone().add(offset), look: center, key } as any;
                }
            }
            if (closeupTarget.current) {
                state.camera.position.copy(closeupTarget.current.pos);
                state.camera.lookAt(closeupTarget.current.look);
                if (st.controls) st.controls.target.copy(closeupTarget.current.look);
            }
        }
    });

    return (
        <group ref={groupRef}>
            {data.specs.map((s, bi) =>
                data.batchIndices[bi].length > 0 ? (
                    <instancedMesh
                        key={s.key}
                        ref={el => { meshRefs.current[bi] = el; }}
                        args={[data.batchGeos[bi], s.material, data.batchIndices[bi].length]}
                        frustumCulled={false}
                        {...(s.key === 'polaroid-card' ? {} : { raycast: () => null })}
                    />
                ) : null
            )}
            <instancedMesh
                ref={lineRef}
                args={[data.lineGeo, data.goldMat, data.items.length]}
                frustumCulled={false}
                raycast={() => null}
            />
        </group>
    );
};
