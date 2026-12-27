/**
 * CollagePhotoWall - 密集随意堆叠拍立得照片墙（单 InstancedBufferGeometry + 1 次 draw call）
 *
 * 设计要点：
 * - 白框、阴影、照片窗口、显影暖色、视频切换全部在一个 ShaderMaterial 内完成 → 156~300 张也只有 1 draw call
 * - 卡片平行于默认相机视平面（只做面内 roll + 固定 Z 层间间距 0.22）→ 任意不同层卡片在 3D 中绝不相交
 * - 图集 CPU cover-crop 到精确 43:48 单元并做 12px 边缘外扩，mipmap 不串色
 * - 自定义解析 OBB raycast：只把「绘制顺序最靠上（视觉最上层）」的一张卡交给 R3F 原生事件
 * - 树态全部 idle 时 mesh.visible = false：0 draw call、0 CPU 循环
 */
import React, { useMemo, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useStore } from '../../store/useStore';
import { polaroidBridge } from '../../utils/polaroidBridge';
import { ASSET_CONFIG } from '../../config/assets';
import { CAMERA_CONFIG } from '../../config';
import { PARTICLE_CONFIG } from '../../config/particles';
import { GIFT_SPAWN_POINTS } from '../../config/giftBoxes';
import { getResponsiveValue } from '../../utils/responsiveUtils';
import { generateCollageLayout, type CollageLayoutItem } from '../../utils/collageLayout';
import {
    getVideoTexture,
    getVideoElement,
} from '../../utils/videoSingleton';
import type { PhotoData } from '../../types.ts';

const QUAD_ASPECT = 0.86 / 0.96; // 43 / 48
const CELL_K_DESKTOP = 12; // 516 x 576（精确 43:48）
const CELL_K_MOBILE = 9;   // 387 x 432
const GUTTER = 12;
const COLS = 4;
const DEPTH_STEP = 0.22; // 与 collageLayout 保持一致的层间距（此处仅从 layout dz 读取，不重复计算）

const hash01 = (n: number) => {
    const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return s - Math.floor(s);
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a: number, b: number, x: number) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInCubic = (t: number) => t * t * t;

interface PoolItem {
    id: string;
    url: string;
    videoUrl: string | null;
}

type CardMode = 'idle' | 'flying' | 'orbit' | 'returning' | 'fading';
const MODE_CODE: Record<CardMode, number> = { idle: 0, flying: 1, orbit: 2, returning: 3, fading: 4 };

type LayoutExt = CollageLayoutItem & { _basePos?: THREE.Vector3; _baseQuat?: THREE.Quaternion; _baseScale?: number };

interface CardState {
    mode: CardMode;
    modeCode: number;
    time: number;
    delay: number;
    duration: number;
    p0: THREE.Vector3;
    ctrl: THREE.Vector3;
    retFrom: THREE.Vector3;
    curPos: THREE.Vector3;
    targetPos: THREE.Vector3;
    quat: THREE.Quaternion;
    curScale: number;
    opacity: number;
    develop: number;
    hoverAmt: number;
    focusAmt: number;
    useVideoAmt: number;
    phase: number;
    // 枝头拍立得原地起飞专用状态
    useTreeStart: boolean;
    treeStartScale: number;
    startQuat: THREE.Quaternion;
    // 预计算的拾取用 OBB 数据
    rx: number; ry: number; rz: number;
    ux: number; uy: number; uz: number;
    nx: number; ny: number; nz: number;
}

const makeCardState = (idx: number): CardState => ({
    mode: 'idle',
    modeCode: 0,
    time: 0,
    delay: 0.03 + hash01(idx) * 0.52,
    duration: 1.05 + hash01(idx + 997) * 0.38,
    p0: new THREE.Vector3(),
    ctrl: new THREE.Vector3(),
    retFrom: new THREE.Vector3(),
    curPos: new THREE.Vector3(),
    targetPos: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    curScale: 1,
    opacity: 0,
    develop: 1,
    hoverAmt: 0,
    focusAmt: 0,
    useVideoAmt: 0,
    phase: hash01(idx + 51) * Math.PI * 2,
    useTreeStart: false,
    treeStartScale: 1,
    startQuat: new THREE.Quaternion(),
    rx: 1, ry: 0, rz: 0,
    ux: 0, uy: 1, uz: 0,
    nx: 0, ny: 0, nz: 1,
});

// 模块级图片 Promise 缓存（跨爆炸/收拢只加载一次）
const imageCache = new Map<string, Promise<HTMLImageElement>>();
function loadImage(url: string): Promise<HTMLImageElement> {
    let p = imageCache.get(url);
    if (!p) {
        p = new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.decoding = 'async';
            img.onload = () => resolve(img);
            img.onerror = (e) => reject(e);
            img.src = url;
        });
        imageCache.set(url, p);
    }
    return p;
}

function drawCoverToCanvas(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    dx: number,
    dy: number,
    dw: number,
    dh: number
) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    const ia = iw / ih;
    let sw = iw, sh = ih, sx = 0, sy = 0;
    if (ia > QUAD_ASPECT) {
        sw = ih * QUAD_ASPECT;
        sx = (iw - sw) * 0.5;
    } else {
        sh = iw / QUAD_ASPECT;
        sy = (ih - sh) * 0.5;
    }
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawGutterExtrude(ctx: CanvasRenderingContext2D, tmp: HTMLCanvasElement, x: number, y: number, w: number, h: number, g: number) {
    // 主区域
    ctx.drawImage(tmp, x, y, w, h);
    // 上下左右边缘条带（从 tmp 拷贝各自 12px 外扩区域——直接从 tmp 源像素映射，避免二次缩放模糊）
    ctx.drawImage(tmp, 0, 0, w, 1, x, y - g, w, g); // 上边
    ctx.drawImage(tmp, 0, h - 1, w, 1, x, y + h, w, g); // 下边
    ctx.drawImage(tmp, 0, 0, 1, h, x - g, y, g, h); // 左边
    ctx.drawImage(tmp, w - 1, 0, 1, h, x + w, y, g, h); // 右边
    // 四角：1x1 角像素直接 drawImage 拉伸到 g x g，零 getImageData 回读、零色差
    ctx.drawImage(tmp, 0, 0, 1, 1, x - g, y - g, g, g);
    ctx.drawImage(tmp, w - 1, 0, 1, 1, x + w, y - g, g, g);
    ctx.drawImage(tmp, 0, h - 1, 1, 1, x - g, y + h, g, g);
    ctx.drawImage(tmp, w - 1, h - 1, 1, 1, x + w, y + h, g, g);
}

const VERT = /* glsl */ `
attribute vec4 aPosScale;
attribute vec4 aQuat;
attribute vec4 aState;
attribute vec4 aUvRect;

varying vec2 vLocal;
varying vec4 vState;
varying vec4 vUvRect;

vec3 qrot(vec4 q, vec3 v) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void main() {
    vLocal = position.xy;
    vState = aState;
    vUvRect = aUvRect;
    vec3 localPos = vec3(position.xy, 0.0) * aPosScale.w;
    vec3 wp = aPosScale.xyz + qrot(aQuat, localPos);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform sampler2D uVideoMap;
uniform float uVideoAspect;
uniform vec3 uFrameColor;
uniform float uShadowStrength;

varying vec2 vLocal;
varying vec4 vState;
varying vec4 vUvRect;

float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
    // 所有 fwidth 在任何分支外计算，保证导数一致
    float dCard = sdRoundBox(vLocal, vec2(0.5, 0.6), 0.012);
    float aaCard = max(fwidth(dCard), 0.0008);
    vec2 pUv = vec2((vLocal.x + 0.43) / 0.86, (vLocal.y + 0.42) / 0.96);
    float winD = min(min(pUv.x, 1.0 - pUv.x), min(pUv.y, 1.0 - pUv.y));
    float aaWin = max(max(fwidth(pUv.x), fwidth(pUv.y)), 0.0012);

    float cardMask = 1.0 - smoothstep(-aaCard, aaCard, dCard);
    float dSh = sdRoundBox(vLocal - vec2(0.024, -0.036), vec2(0.5, 0.6), 0.025);
    float shSoft = 1.0 - smoothstep(-0.02, 0.07, dSh);
    float aSh = shSoft * (1.0 - cardMask) * uShadowStrength;
    float aSurf = cardMask;

    // 相框暖白（线性空间 #FFFBF2 与 V2 完全一致）
    vec3 frameCol = uFrameColor;

    // 显影：与 V2 PHOTO_FRAG 完全一致的暖金渐变
    vec2 auv = vUvRect.xy + clamp(pUv, 0.0, 1.0) * vUvRect.zw;
    vec3 texPhoto = texture2D(uAtlas, auv).rgb;
    vec3 warmCard = mix(vec3(0.96, 0.76, 0.38), vec3(1.0, 0.91, 0.68), clamp(pUv.y, 0.0, 1.0));
    vec3 photoCol = mix(warmCard, texPhoto, clamp(vState.y, 0.0, 1.0));
    photoCol *= 1.0 + vState.z * 0.08;

    // 视频（cover 裁切 + 与照片交叉淡入，避免黑闪与比例拉伸）
    float qAsp = 0.8958333;
    float vAsp = max(uVideoAspect, 0.05);
    float sx = vAsp > qAsp ? (qAsp / vAsp) : 1.0;
    float sy = vAsp > qAsp ? 1.0 : (vAsp / qAsp);
    vec2 vuv = vec2((pUv.x - 0.5) * sx + 0.5, (pUv.y - 0.5) * sy + 0.5);
    vec3 vidCol = texture2D(uVideoMap, clamp(vuv, 0.0, 1.0)).rgb;
    vidCol *= 1.0 + vState.z * 0.08;

    vec3 photoWinCol = mix(photoCol, vidCol, clamp(vState.w, 0.0, 1.0));
    float winMask = smoothstep(-aaWin, aaWin, winD);
    vec3 surfCol = mix(frameCol, photoWinCol, winMask);

    // Porter-Duff OVER：卡片叠在阴影之上，阴影只落在空白处与下层卡片上
    vec3 shadowCol = vec3(0.004, 0.007, 0.016);
    float aTot = aSurf + aSh * (1.0 - aSurf);
    vec3 premul = surfCol * aSurf + shadowCol * aSh * (1.0 - aSurf);
    vec3 outCol = premul / max(aTot, 0.00001);
    gl_FragColor = vec4(outCol, aTot * vState.x);
}
`;

export interface CollagePhotoWallProps {
    photos: PhotoData[];
}

export const CollagePhotoWall: React.FC<CollagePhotoWallProps> = ({ photos }) => {
    const photoCountRaw = useStore((s) => s.photoCount);
    const count = Math.max(1, Math.min(300, photoCountRaw || 156));
    const { camera, size, gl } = useThree();

    const meshRef = useRef<THREE.Mesh>(null);
    const materialRef = useRef<THREE.ShaderMaterial | null>(null);
    const geometryRef = useRef<THREE.InstancedBufferGeometry | null>(null);
    const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const videoCtxRef = useRef<CanvasRenderingContext2D | null>(null);
    const videoCanvasTexRef = useRef<THREE.CanvasTexture | null>(null);
    const lastVideoTimeRef = useRef<number>(-1);
    const anyCardVideoFadingRef = useRef<boolean>(false);
    const atlasTexRef = useRef<THREE.CanvasTexture | null>(null);
    const videoPlaceholderRef = useRef<THREE.DataTexture | null>(null);
    const layoutRef = useRef<CollageLayoutItem[]>([]);
    const fullLayoutRef = useRef<{ w: number; h: number; pSize: number; items: LayoutExt[] } | null>(null);
    const hoverOutTimerRef = useRef<number | null>(null);
    const lastCursorRef = useRef<string>('default');
    const lastVideoUploadMsRef = useRef(0);
    const lastVideoUrlRef = useRef('');
    const hasVideoFrameUploadedRef = useRef(false);
    const uploadCountRef = useRef(0);
    const statesRef = useRef<CardState[]>([]);
    const uvRectsRef = useRef<Float32Array>(new Float32Array(320 * 4));
    const poolRef = useRef<PoolItem[]>([]);
    const layoutMsRef = useRef(0);
    const layoutSizeRef = useRef({ w: 0, h: 0, count: 0 });
    const prevExplodedRef = useRef(false);
    const lastHoverIdRef = useRef<number | null>(null);
    const poolCellsRef = useRef<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null>(null);
    const atlasCanvasRef = useRef<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; cw: number; ch: number; cellW: number; cellH: number; cell: number } | null>(null);

    // 排序预分配缓冲
    const sortScratch = useMemo(() => ({
        order: new Int32Array(300),
        keys: new Float64Array(300),
    }), []);

    // 素材池：12 个官方回忆（含各自 videoUrl）+ 用户额外上传图
    const pool = useMemo<PoolItem[]>(() => {
        const list: PoolItem[] = ASSET_CONFIG.memories.map((m) => ({
            id: m.id,
            url: m.image,
            videoUrl: m.video ?? null,
        }));
        const seen = new Set(list.map((p) => p.url));
        for (const p of photos || []) {
            if (p?.url && !seen.has(p.url)) {
                seen.add(p.url);
                list.push({ id: p.id || p.url, url: p.url, videoUrl: null });
            }
        }
        poolRef.current = list;
        return list;
    }, [photos]);

    // 初始几何 & 材质 & 属性缓冲
    const { geometry, material } = useMemo(() => {
        const basePlane = new THREE.PlaneGeometry(1.18, 1.38);
        const geo = new THREE.InstancedBufferGeometry();
        geo.index = basePlane.index;
        geo.setAttribute('position', basePlane.getAttribute('position'));
        geo.setAttribute('uv', basePlane.getAttribute('uv'));
        basePlane.dispose();

        const posScale = new THREE.InstancedBufferAttribute(new Float32Array(320 * 4), 4);
        const quatAttr = new THREE.InstancedBufferAttribute(new Float32Array(320 * 4), 4);
        const stateAttr = new THREE.InstancedBufferAttribute(new Float32Array(320 * 4), 4);
        const uvRectAttr = new THREE.InstancedBufferAttribute(new Float32Array(320 * 4), 4);
        posScale.setUsage(THREE.DynamicDrawUsage);
        quatAttr.setUsage(THREE.DynamicDrawUsage);
        stateAttr.setUsage(THREE.DynamicDrawUsage);
        uvRectAttr.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('aPosScale', posScale);
        geo.setAttribute('aQuat', quatAttr);
        geo.setAttribute('aState', stateAttr);
        geo.setAttribute('aUvRect', uvRectAttr);
        geo.instanceCount = 0;
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 200);

        const placeholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
        placeholder.needsUpdate = true;
        videoPlaceholderRef.current = placeholder;

        const mat = new THREE.ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            uniforms: {
                uAtlas: { value: null },
                uVideoMap: { value: placeholder },
                uVideoAspect: { value: 0.8958333 },
                uFrameColor: { value: new THREE.Color('#FFFBF2') },
                uShadowStrength: { value: 0.38 },
            },
            transparent: true,
            depthWrite: false,
            depthTest: true,
            toneMapped: false,
            blending: THREE.NormalBlending,
        });
        const vc = document.createElement('canvas');
        vc.width = 430; vc.height = 480; // 固定画布尺寸，切换不同分辨率视频不再触发纹理重分配
        const vctx = vc.getContext('2d');
        const vtex = new THREE.CanvasTexture(vc);
        vtex.colorSpace = THREE.SRGBColorSpace;
        vtex.minFilter = THREE.LinearFilter;
        vtex.magFilter = THREE.LinearFilter;
        vtex.generateMipmaps = false;
        videoCanvasRef.current = vc;
        videoCtxRef.current = vctx;
        videoCanvasTexRef.current = vtex;
        geometryRef.current = geo;
        materialRef.current = mat;
        return { geometry: geo, material: mat };
    }, []);

    // 构建 / 更新图集（pool 变化或首次时）
    const buildAtlas = useCallback(() => {
        const glCtx = gl.getContext() as WebGL2RenderingContext;
        const compact = size.width < 768;
        const k = compact ? CELL_K_MOBILE : CELL_K_DESKTOP;
        const cellW = 43 * k;
        const cellH = 48 * k;
        const items = poolRef.current;
        const rows = Math.max(1, Math.ceil(items.length / COLS));
        const cw = COLS * (cellW + 2 * GUTTER);
        const ch = rows * (cellH + 2 * GUTTER);

        let holder = atlasCanvasRef.current;
        if (!holder || holder.cw !== cw || holder.ch !== ch || holder.cellW !== cellW) {
            const canvas = document.createElement('canvas');
            canvas.width = cw;
            canvas.height = ch;
            const ctx = canvas.getContext('2d')!;
            holder = { canvas, ctx, cw, ch, cellW, cellH, cell: 0 };
            atlasCanvasRef.current = holder;
        }
        const { canvas, ctx } = holder;
        ctx.clearRect(0, 0, cw, ch);
        ctx.fillStyle = '#F5EFE4';
        ctx.fillRect(0, 0, cw, ch);

        if (!poolCellsRef.current || poolCellsRef.current.canvas.width !== cellW || poolCellsRef.current.canvas.height !== cellH) {
            const tmp = document.createElement('canvas');
            tmp.width = cellW;
            tmp.height = cellH;
            poolCellsRef.current = { canvas: tmp, ctx: tmp.getContext('2d')! };
        }
        const tmpCanvas = poolCellsRef.current.canvas;
        const tmpCtx = poolCellsRef.current.ctx;

        if (!atlasTexRef.current) {
            const tex = new THREE.CanvasTexture(canvas);
            tex.flipY = true;
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.generateMipmaps = true;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
            tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
            atlasTexRef.current = tex;
            if (materialRef.current) materialRef.current.uniforms.uAtlas.value = tex;
        }

        const strideX = cellW + 2 * GUTTER;
        const strideY = cellH + 2 * GUTTER;
        const uvArr = uvRectsRef.current;

        items.forEach((item, idx) => {
            const col = idx % COLS;
            const row = Math.floor(idx / COLS);
            const xOuter = col * strideX;
            const yOuter = row * strideY;
            const xIn = xOuter + GUTTER;
            const yIn = yOuter + GUTTER;

            // 先画暖色占位，图加载完成后重绘该格
            tmpCtx.fillStyle = '#EFE6D6';
            tmpCtx.fillRect(0, 0, cellW, cellH);
            drawGutterExtrude(ctx, tmpCanvas, xIn, yIn, cellW, cellH, GUTTER);

            // 把 canvas 内边距安全区 UV 算给实例（43:48 精确比例，pUv 直接映射）
            // 注意每个实例用的 poolIdx 可能不同，这里先把第 idx 格写到临时记录，稍后按 poolIdx 赋给每张卡
            (item as PoolItem & { _uv?: [number, number, number, number] })._uv = [
                (xIn + 0.5) / cw,
                1 - (yIn + cellH - 0.5) / ch,
                (cellW - 1) / cw,
                (cellH - 1) / ch,
            ];

            loadImage(item.url)
                .then((img) => {
                    if (!poolCellsRef.current || atlasCanvasRef.current !== holder) return;
                    tmpCtx.fillStyle = '#EFE6D6';
                    tmpCtx.fillRect(0, 0, cellW, cellH);
                    drawCoverToCanvas(tmpCtx, img, 0, 0, cellW, cellH);
                    ctx.clearRect(xOuter, yOuter, strideX, strideY);
                    drawGutterExtrude(ctx, tmpCanvas, xIn, yIn, cellW, cellH, GUTTER);
                    if (atlasTexRef.current) atlasTexRef.current.needsUpdate = true;
                })
                .catch(() => {
                    // 加载失败保留暖色占位
                });
        });

        // 把 pool 的 uv 写入所有卡的布局（在 layout 计算后同步调用 syncUvRects）
        void glCtx;
    }, [gl, size.width]);

    const syncUvRects = useCallback(() => {
        const items = poolRef.current;
        const uvArr = uvRectsRef.current;
        const layout = layoutRef.current;
        for (let i = 0; i < layout.length; i++) {
            const it = items[layout[i].poolIdx % Math.max(1, items.length)] as (PoolItem & { _uv?: number[] }) | undefined;
            const uv = it?._uv;
            const o = i * 4;
            if (uv) {
                uvArr[o] = uv[0];
                uvArr[o + 1] = uv[1];
                uvArr[o + 2] = uv[2];
                uvArr[o + 3] = uv[3];
            } else {
                uvArr[o] = 0; uvArr[o + 1] = 0; uvArr[o + 2] = 1; uvArr[o + 3] = 1;
            }
        }
        const attr = geometry.getAttribute('aUvRect') as THREE.InstancedBufferAttribute;
        attr.needsUpdate = true;
    }, [geometry]);

    // 布局计算 + 基准位置/缩放/姿态（前缀稳定 300 槽位缓存：调数量时已有卡原地不动不换图）
    const computeLayout = useCallback(() => {
        const t0 = performance.now();
        const w = Math.max(1, size.width);
        const h = Math.max(1, size.height);
        const pSize = poolRef.current.length || 1;

        const camPosArr = getResponsiveValue(CAMERA_CONFIG.default.position) as readonly [number, number, number];
        const camPos = new THREE.Vector3(camPosArr[0], camPosArr[1], camPosArr[2]);
        const target = new THREE.Vector3(...CAMERA_CONFIG.default.lookAt);
        const F = target.clone().sub(camPos).normalize();
        const R = new THREE.Vector3().crossVectors(F, new THREE.Vector3(0, 1, 0)).normalize();
        const U = new THREE.Vector3().crossVectors(R, F).normalize();
        const m4 = new THREE.Matrix4().lookAt(camPos, target, new THREE.Vector3(0, 1, 0));
        const qCam = new THREE.Quaternion().setFromRotationMatrix(m4);

        const D = target.distanceTo(camPos);
        const tanHalf = Math.tan(THREE.MathUtils.degToRad(CAMERA_CONFIG.default.fov || 42) / 2);
        const aspect = w / h;
        baseFrameRef.current = { camPos, F, R, U, qCam, D, tanHalf, aspect };

        const cache = fullLayoutRef.current;
        if (!cache || cache.w !== w || cache.h !== h || cache.pSize !== pSize) {
            // 一次性算满 300 个槽位并缓存，之后拖照片数量滑块零布局重算
            const allItems = generateCollageLayout({ count: 300, width: w, height: h, poolSize: pSize }) as LayoutExt[];
            const zAxis = new THREE.Vector3(0, 0, 1);
            for (const it of allItems) {
                const dist = D - it.dz;
                const halfH = dist * tanHalf;
                const halfW = halfH * aspect;
                it._basePos = camPos.clone().addScaledVector(F, dist).addScaledVector(R, it.sx * halfW).addScaledVector(U, it.sy * halfH);
                it._baseScale = (it.hFrac * 2 * halfH) / 1.2;
                const qRoll = new THREE.Quaternion().setFromAxisAngle(zAxis, it.roll);
                it._baseQuat = qCam.clone().multiply(qRoll);
            }
            fullLayoutRef.current = { w, h, pSize, items: allItems };
        }
        const fullItems = fullLayoutRef.current!.items;
        const layout = fullItems.slice(0, count);
        layoutRef.current = layout;
        layoutMsRef.current = performance.now() - t0;
        layoutSizeRef.current = { w, h, count };

        const states = statesRef.current;
        while (states.length < 300) states.push(makeCardState(states.length));

        // 已处于爆炸态时调整数量：保留卡完全不打断；新增/恢复卡原位平滑淡入；被裁掉的卡标记原地淡出
        if (useStore.getState().isExploded && prevExplodedRef.current) {
            for (let i = 0; i < states.length; i++) {
                const st = states[i];
                const ext = fullItems[i];
                if (!ext || !ext._basePos) continue;
                if (i < count) {
                    if (st.mode === 'fading') {
                        // 淡出中途又加回来：保持当前位置/缩放/透明度向 1 平滑恢复，不跳变
                        st.mode = 'orbit';
                        st.modeCode = MODE_CODE.orbit;
                    } else if (st.mode === 'idle' || st.mode === 'returning') {
                        st.mode = 'orbit';
                        st.modeCode = MODE_CODE.orbit;
                        st.curPos.copy(ext._basePos);
                        st.curScale = ext._baseScale ?? 1;
                        st.quat.copy(ext._baseQuat!);
                        st.opacity = 0;
                        st.develop = 1; // 已显影完成直接出彩色照片，不再 sepia 显影闪一下
                        st.hoverAmt = 0;
                        st.focusAmt = 0;
                        st.useVideoAmt = 0;
                        st.time = 1; // 跳过 flying 起飞延迟（直接进入 orbit 的透明度渐显）
                    }
                    // 已是 orbit 或 flying 的卡：完全不动它的位置、姿态、缩放或透明度
                } else {
                    if (st.mode === 'orbit' || st.mode === 'flying') {
                        st.mode = 'fading';
                        st.modeCode = MODE_CODE.fading;
                        st.time = 0;
                    }
                }
            }
        }

        syncUvRects();
        if (useStore.getState().isExploded && meshRef.current) meshRef.current.visible = true;
    }, [count, size.width, size.height, syncUvRects]);

    // 基准相机参考帧
    const baseFrameRef = useRef<{
        camPos: THREE.Vector3;
        F: THREE.Vector3;
        R: THREE.Vector3;
        U: THREE.Vector3;
        qCam: THREE.Quaternion;
        D: number;
        tanHalf: number;
        aspect: number;
    } | null>(null);

    // 首次与尺寸/数量变化时计算布局与图集
    useEffect(() => {
        computeLayout();
    }, [computeLayout]);

    useEffect(() => {
        buildAtlas();
        syncUvRects();
    }, [buildAtlas, pool, syncUvRects]);

    // 图集纹理与占位纹理卸载释放
    useEffect(() => {
        return () => {
            atlasTexRef.current?.dispose();
            atlasTexRef.current = null;
            videoPlaceholderRef.current?.dispose();
            videoPlaceholderRef.current = null;
        };
    }, []);

    // 复用的临时向量与四元数（模块/实例级，零 60Hz 分配）
    const tmp = useMemo(() => ({
        qCam: new THREE.Quaternion(),
        qRoll: new THREE.Quaternion(),
        qTmp: new THREE.Quaternion(),
        axisZ: new THREE.Vector3(0, 0, 1),
        m4: new THREE.Matrix4(),
        pos: new THREE.Vector3(),
        dir: new THREE.Vector3(),
        focusPos: new THREE.Vector3(),
        camF: new THREE.Vector3(),
        camU: new THREE.Vector3(),
        startPos: new THREE.Vector3(),
        proj: new THREE.Vector3(),
        ray: new THREE.Ray(),
        hitPt: new THREE.Vector3(),
        planeN: new THREE.Vector3(),
        diff: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
    }), []);

    // 解析四边形 OBB 相交，只返回视觉最上层的一张卡（供 mesh.raycast 与调试 API 共用）
    const pickTopCard = useCallback((raycaster: THREE.Raycaster): { cardId: number; t: number } | null => {
        const mesh = meshRef.current;
        if (!mesh || !mesh.visible) return null;
        const stStore = useStore.getState();
        if (!stStore.isExploded) return null;

        const states = statesRef.current;
        const n = states.length;
        const ro = raycaster.ray.origin;
        const rd = raycaster.ray.direction;

        let bestId = -1;
        let bestDrawPos = -1;
        let bestT = Infinity;

        for (let i = 0; i < n; i++) {
            const s = states[i];
            if (s.modeCode !== 2 || s.opacity < 0.85) continue; // 仅 orbit 且显影/可见的卡可交互
            // 平面法线 n
            const nx = s.nx, ny = s.ny, nz = s.nz;
            const denom = rd.x * nx + rd.y * ny + rd.z * nz;
            if (Math.abs(denom) < 1e-5) continue;
            const ox = s.curPos.x - ro.x, oy = s.curPos.y - ro.y, oz = s.curPos.z - ro.z;
            const t = (ox * nx + oy * ny + oz * nz) / denom;
            if (t <= 0 || t > 400) continue;
            const px = ro.x + rd.x * t - s.curPos.x;
            const py = ro.y + rd.y * t - s.curPos.y;
            const pz = ro.z + rd.z * t - s.curPos.z;
            const lx = px * s.rx + py * s.ry + pz * s.rz;
            const ly = px * s.ux + py * s.uy + pz * s.uz;
            const hs = 0.5 * s.curScale;
            if (Math.abs(lx) > hs || Math.abs(ly) > hs * 1.2) continue;

            // 谁绘制在最上层谁被点中（hover > focus > 普通，已在 drawSlot 反映）
            const drawPos = (s as CardState & { drawSlot?: number }).drawSlot ?? 0;
            if (drawPos > bestDrawPos || (drawPos === bestDrawPos && t < bestT)) {
                bestDrawPos = drawPos;
                bestT = t;
                bestId = i;
            }
        }
        return bestId >= 0 ? { cardId: bestId, t: bestT } : null;
    }, []);

    // 把自定义解析 raycast 挂到 mesh 上（只推入 1 个命中，保证 R3F 按 instanceId 精确触发 Over/Out/Click）
    const customRaycast = useCallback(function (this: THREE.Mesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) {
        const hit = pickTopCard(raycaster);
        if (!hit) return;
        tmp.hitPt.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, hit.t);
        intersects.push({
            distance: hit.t,
            point: tmp.hitPt.clone(),
            object: this,
            instanceId: hit.cardId,
        } as THREE.Intersection);
    }, [pickTopCard, tmp]);

    useEffect(() => {
        if (meshRef.current) {
            meshRef.current.raycast = customRaycast as unknown as THREE.Mesh['raycast'];
            meshRef.current.frustumCulled = false;
            meshRef.current.renderOrder = 12;
        }
    }, [customRaycast]);

    // 复刻 V2 悬停与点击语义（与 store / GlobalVideoController 完全兼容）
    const clearHoverTimer = useCallback(() => {
        if (hoverOutTimerRef.current !== null) {
            window.clearTimeout(hoverOutTimerRef.current);
            hoverOutTimerRef.current = null;
        }
    }, []);

    const handleHoverIn = useCallback((id: number) => {
        clearHoverTimer();
        const st = useStore.getState();
        if (!st.isExploded) return;
        // 有照片特写或视频正在播放时：保持当前聚焦卡不动，移开鼠标不打断播放
        if (st.activePhoto || st.playingVideoInHover) return;
        if (st.hoveredPhotoInstanceId !== id) st.setHoveredPhoto(id);
    }, [clearHoverTimer]);

    const handleHoverOut = useCallback((id: number) => {
        const st = useStore.getState();
        if (st.activePhoto || st.playingVideoInHover) return;
        // 65ms 宽限去抖：跨过密集照片间的几像素缝隙时不取消/重设悬停，杜绝悬停放大抖动与状态抖动
        if (st.hoveredPhotoInstanceId !== id) return;
        clearHoverTimer();
        hoverOutTimerRef.current = window.setTimeout(() => {
            hoverOutTimerRef.current = null;
            const s2 = useStore.getState();
            if (s2.isExploded && !s2.activePhoto && !s2.playingVideoInHover && s2.hoveredPhotoInstanceId === id) {
                s2.setHoveredPhoto(null);
            }
        }, 65);
    }, [clearHoverTimer]);

    const handleSelect = useCallback((id: number) => {
        const st = useStore.getState();
        if (!st.isExploded) return;
        const li = fullLayoutRef.current?.items[id] || layoutRef.current[id];
        const it = li ? poolRef.current[li.poolIdx % poolRef.current.length] : null;
        const s = statesRef.current[id];
        if (!it || !s) return;

        if (st.playingVideoInHover?.instanceId === id) {
            st.setPlayingVideoInHover(null);
            return;
        }
        if (it.videoUrl) {
            st.setActivePhoto(null);
            st.setPlayingVideoInHover({
                instanceId: id,
                videoUrl: it.videoUrl,
                photoPosition: [s.curPos.x, s.curPos.y, s.curPos.z],
            });
            st.setHoveredPhoto(id);
        } else {
            if (st.activePhoto?.instanceId === id) {
                st.setActivePhoto(null);
            } else {
                st.setPlayingVideoInHover(null);
                st.setHoveredPhoto(id);
                st.setActivePhoto({
                    id: it.id,
                    instanceId: id,
                    position: [s.curPos.x, s.curPos.y, s.curPos.z],
                    rotation: [0, 0, 0],
                });
            }
        }
    }, []);

    const onPointerOver = useCallback((e: ThreeEvent<PointerEvent>) => {
        if (e.instanceId === undefined || e.instanceId === null) return;
        e.stopPropagation();
        const id = e.instanceId;
        lastHoverIdRef.current = id;
        handleHoverIn(id);
    }, [handleHoverIn]);

    const onPointerOut = useCallback((e: ThreeEvent<PointerEvent>) => {
        const id = e.instanceId;
        if (id === undefined || id === null) {
            const prev = lastHoverIdRef.current;
            lastHoverIdRef.current = null;
            if (prev !== null) handleHoverOut(prev);
            return;
        }
        if (lastHoverIdRef.current === id) lastHoverIdRef.current = null;
        handleHoverOut(id);
    }, [handleHoverOut]);

    const onClick = useCallback((e: ThreeEvent<MouseEvent>) => {
        if (e.delta > 4) return; // 拖拽视角不触发点击
        e.stopPropagation();
        if (e.instanceId !== undefined && e.instanceId !== null) {
            handleSelect(e.instanceId);
        }
    }, [handleSelect]);



    // 双击画布任意位置（含密集卡片表面）直接收回圣诞树，避免满屏堆叠找不到空白缝隙
    useEffect(() => {
        const canvasEl = gl.domElement;
        const onDbl = (e: MouseEvent) => {
            const st = useStore.getState();
            if (st.isExploded && !st.isResetLocked) {
                e.stopPropagation();
                st.resetExplosion();
            }
        };
        canvasEl.addEventListener('dblclick', onDbl);
        return () => canvasEl.removeEventListener('dblclick', onDbl);
    }, [gl]);

    // Esc 关闭当前特写 / 视频播放
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                const st = useStore.getState();
                if (st.isExploded) {
                    st.setActivePhoto(null);
                    st.setPlayingVideoInHover(null);
                    st.setHoveredPhoto(null);
                }
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // 跨桌面/移动断点切换视口时自动适配照片默认数量（156 <-> 66）
    const prevCompactRef = useRef(size.width < 768);
    useEffect(() => {
        const compact = size.width < 768;
        if (prevCompactRef.current !== compact) {
            prevCompactRef.current = compact;
            useStore.getState().setPhotoCount(compact ? 92 : 280);
        }
    }, [size.width]);

    useEffect(() => () => {
        clearHoverTimer();
        gl.domElement.style.cursor = 'default';
    }, [clearHoverTimer, gl]);

    // 主循环（优先级 1：在 TreeParticles -1 和相机之后执行，使用最新相机位姿）
    useFrame((state, delta) => {
        const mesh = meshRef.current;
        const geo = geometryRef.current;
        const mat = materialRef.current;
        const bf = baseFrameRef.current;
        if (!mesh || !geo || !mat || !bf) return;

        const stStore = useStore.getState();
        const exploded = stStore.isExploded;

        // 光标集中管理：只在状态真正改变时写一次 canvas.style.cursor，绝不写 body（横扫缝隙不再 25 次/秒光标闪烁）
        const wantCursor = exploded && (stStore.hoveredPhotoInstanceId !== null || stStore.playingVideoInHover !== null || stStore.activePhoto !== null) ? 'pointer' : 'default';
        if (lastCursorRef.current !== wantCursor) {
            lastCursorRef.current = wantCursor;
            gl.domElement.style.cursor = wantCursor;
        }

        const fullItems = fullLayoutRef.current?.items;
        if (!fullItems) return;
        const dt = Math.min(delta, 0.05);
        const time = state.clock.elapsedTime;
        const n = layoutRef.current.length;

        // 树态完全空闲：隐藏 mesh，0 draw call，零循环开销（visible 每帧自愈，不依赖一次性挂载标记）
        if (!exploded && !prevExplodedRef.current) {
            if (mesh.visible || geo.instanceCount !== 0) {
                mesh.visible = false;
                geo.instanceCount = 0;
            }
            return;
        }

        // 爆炸 false -> true：优先将树上真实拍立得从枝头原位直接起飞，其余卡片随后从礼盒起飞汇入
        if (exploded && !prevExplodedRef.current) {
            mesh.visible = true;
            const treePoses = polaroidBridge.takeoffSnapshot || [];
            const pLenPool = poolRef.current.length || 1;
            // 一对一认领匹配：每张枝头拍立得最多对应一张照片墙卡片，保证同一张相纸原地飞起
            const matchedTree = new Int32Array(statesRef.current.length).fill(-1);
            const claimedTree = new Uint8Array(treePoses.length);
            for (let i = 0; i < n; i++) {
                const lay0 = fullItems[i];
                if (!lay0 || !lay0._basePos) continue;
                const wantPool = lay0.poolIdx % pLenPool;
                for (let k = 0; k < treePoses.length; k++) {
                    if (claimedTree[k] || treePoses[k].poolIdx !== wantPool) continue;
                    matchedTree[i] = k;
                    claimedTree[k] = 1;
                    break;
                }
            }

            for (let i = 0; i < statesRef.current.length; i++) {
                const s = statesRef.current[i];
                if (i >= n) {
                    s.mode = 'idle';
                    s.modeCode = MODE_CODE.idle;
                    s.opacity = 0;
                    s.useTreeStart = false;
                    continue;
                }
                const lay = fullItems[i];
                if (!lay._basePos) continue;
                const treeK = matchedTree[i];
                s.mode = 'flying';
                s.modeCode = MODE_CODE.flying;
                s.time = 0;
                s.hoverAmt = 0;
                s.focusAmt = 0;
                s.useVideoAmt = 0;

                if (treeK >= 0) {
                    const tp = treePoses[treeK];
                    s.useTreeStart = true;
                    s.p0.set(tp.pos[0], tp.pos[1], tp.pos[2]);
                    s.treeStartScale = tp.cardScale;
                    s.delay = 0.01 + hash01(i * 7 + 3) * 0.12;
                    s.duration = 1.12 + hash01(i + 331) * 0.34;
                    // 弧线先向枝头外侧空气舒展（摆脱枝丛遮挡），再平滑汇入照片墙位置
                    const horizR = Math.hypot(s.p0.x, s.p0.z) || 1;
                    const outX = s.p0.x / horizR, outZ = s.p0.z / horizR;
                    s.ctrl.set(
                        s.p0.x * 0.45 + lay._basePos.x * 0.55 + outX * 3.6,
                        Math.max(s.p0.y, lay._basePos.y) + 3.2 + outX * 0.6,
                        s.p0.z * 0.45 + lay._basePos.z * 0.55 + outZ * 3.6
                    );
                } else {
                    // 树冠本体起飞：其余照片从树冠包络立体表面向外绽放飞向镜头，整棵树同步化作照片海（无白卡纸堆）
                    s.useTreeStart = false;
                    const tCrown = 0.06 + 0.86 * hash01(i * 13 + 7);
                    const angCrown = i * 2.39996323 + hash01(i * 19 + 5) * 0.45;
                    const rCrown = (Math.pow(1 - tCrown, 1.05) * 6.85 + 0.55) * 0.96;
                    s.p0.set(
                        Math.cos(angCrown) * rCrown,
                        PARTICLE_CONFIG.treeBottomY + tCrown * PARTICLE_CONFIG.treeHeight,
                        Math.sin(angCrown) * rCrown
                    );
                    s.treeStartScale = (lay._baseScale ?? 1) * 0.42;
                    s.delay = hash01(i * 11 + 17) * 0.20;
                    s.duration = 1.05 + hash01(i + 997) * 0.36;
                    // 初始朝向沿树冠径向朝外，仿佛本来就长在树枝上
                    tmp.dir.set(Math.cos(angCrown), 0.32, Math.sin(angCrown)).normalize();
                    s.startQuat.setFromUnitVectors(tmp.up.set(0, 0, 1), tmp.dir);
                    tmp.up.set(0, 1, 0);
                    const outX = Math.cos(angCrown), outZ = Math.sin(angCrown);
                    s.ctrl.set(
                        s.p0.x * 0.5 + lay._basePos.x * 0.5 + outX * 3.0,
                        Math.max(s.p0.y, lay._basePos.y) + 3.6,
                        s.p0.z * 0.5 + lay._basePos.z * 0.5 + outZ * 3.0
                    );
                }
                s.curPos.copy(s.p0);
                s.curScale = s.treeStartScale;
                s.startQuat.normalize();
                s.quat.copy(s.startQuat);
                // 全程彩色清晰相纸直接移动，不再显影空白卡纸、不再透明闪烁
                s.opacity = 1;
                s.develop = 1;
            }
            prevExplodedRef.current = true;
        }

        // 爆炸 true -> false：非 idle 的卡进入收拢飞回礼盒
        if (!exploded && prevExplodedRef.current) {
            for (let i = 0; i < statesRef.current.length; i++) {
                const s = statesRef.current[i];
                if (s.modeCode === 0) continue;
                const lay = fullItems[i];
                const gp = GIFT_SPAWN_POINTS[(lay ? lay.giftIdx : i) % GIFT_SPAWN_POINTS.length];
                s.p0.set(gp[0], gp[1], gp[2]);
                s.retFrom.copy(s.curPos);
                s.time = 0;
                s.duration = 0.5;
                s.mode = 'returning';
                s.modeCode = MODE_CODE.returning;
            }
            stStore.setHoveredPhoto(null);
            stStore.setPlayingVideoInHover(null);
            stStore.setActivePhoto(null);
            prevExplodedRef.current = false;
        }


        // 当前相机四元数（供悬停/聚焦正对镜头）
        tmp.qCam.copy(camera.quaternion);
        camera.getWorldDirection(tmp.camF);
        tmp.camU.set(0, 1, 0).applyQuaternion(tmp.qCam);

        const hoveredId = exploded ? stStore.hoveredPhotoInstanceId : null;
        const playingId = exploded && stStore.playingVideoInHover ? stStore.playingVideoInHover.instanceId : null;
        const activeId = exploded && stStore.activePhoto ? stStore.activePhoto.instanceId : null;

        // 视频纹理与宽高比：经 2D canvas drawImage 转绘为 CanvasTexture（规避 macOS 硬解 VideoTexture 直传的 IOSurface 重影/色度错位）
        const videoEl = getVideoElement();
        if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
            const vc = videoCanvasRef.current;
            const vctx = videoCtxRef.current;
            const vtex = videoCanvasTexRef.current;
            // 画布固定 430×480（宽高比 0.8958333 与着色器 qAsp 精确一致 → sx=sy=1 不拉伸），预做 cover 裁剪居中构图
            mat.uniforms.uVideoAspect.value = 0.8958333;
            if (vc && vctx && vtex) {
                const nowMs = performance.now();
                const curUrl = videoEl.currentSrc || videoEl.src || '';
                const urlChanged = curUrl !== lastVideoUrlRef.current;
                const curT = videoEl.currentTime;
                const anyVideoActive = playingId !== null || stStore.playingVideoInHover !== null;
                const needsVideoTex = anyVideoActive || anyCardVideoFadingRef.current;
                // 只在视频确有新解码帧且距上次上传超过 31ms（≈30fps 上限）时上传；交叉淡入由 GPU uniform 混合，不重复上传同一帧
                const dueForUpload = urlChanged || hasVideoFrameUploadedRef.current === false || (nowMs - lastVideoUploadMsRef.current >= 31);
                if (needsVideoTex && videoEl.readyState >= 2 && (urlChanged || curT !== lastVideoTimeRef.current) && dueForUpload) {
                    const vw = videoEl.videoWidth;
                    const vh = videoEl.videoHeight;
                    const cw = vc.width, ch = vc.height;
                    const scaleCover = Math.max(cw / vw, ch / vh);
                    const sw = cw / scaleCover, sh = ch / scaleCover;
                    const sx0 = (vw - sw) * 0.5, sy0 = (vh - sh) * 0.5;
                    vctx.drawImage(videoEl, sx0, sy0, sw, sh, 0, 0, cw, ch);
                    vtex.needsUpdate = true;
                    lastVideoTimeRef.current = curT;
                    lastVideoUrlRef.current = curUrl;
                    lastVideoUploadMsRef.current = nowMs;
                    hasVideoFrameUploadedRef.current = true;
                    uploadCountRef.current += 1;
                }
                if (mat.uniforms.uVideoMap.value !== vtex && needsVideoTex && hasVideoFrameUploadedRef.current) {
                    mat.uniforms.uVideoMap.value = vtex;
                }
            }
        }

        const posScaleAttr = geo.getAttribute('aPosScale') as THREE.InstancedBufferAttribute;
        const quatAttr = geo.getAttribute('aQuat') as THREE.InstancedBufferAttribute;
        const stateAttr = geo.getAttribute('aState') as THREE.InstancedBufferAttribute;
        const uvRectAttr = geo.getAttribute('aUvRect') as THREE.InstancedBufferAttribute;
        const psArr = posScaleAttr.array as Float32Array;
        const qArr = quatAttr.array as Float32Array;
        const stArr = stateAttr.array as Float32Array;
        const uvArr = uvRectAttr.array as Float32Array;

        const { order, keys } = sortScratch;
        let activeCount = 0;
        let anyVideoFadingFrame = false;

        // 焦点卡距相机的目标距离与屏幕占比
        const distFocus = Math.max(9.5, bf.D * 0.36);
        const focusHFrac = 0.48;

        for (let i = 0; i < statesRef.current.length; i++) {
            const s = statesRef.current[i];
            const lay = fullItems[i];
            if (!lay || !lay._basePos || !lay._baseQuat || !lay._baseScale) continue;

            const included = i < n;
            if (!included && s.mode !== 'returning' && s.mode !== 'idle') {
                s.mode = 'fading';
                s.modeCode = MODE_CODE.fading;
            }

            const isHovered = included && hoveredId === i && playingId === null && activeId === null;
            const isFocus = included && (playingId === i || activeId === i);
            const poolItem = poolRef.current[lay.poolIdx % poolRef.current.length];
            const hasVideoFocus = (isFocus && !!poolItem?.videoUrl) || playingId === i;

            if (s.mode === 'flying' && included) {
                s.time += dt;
                const p = clamp01((s.time - s.delay) / s.duration);
                if (s.time < s.delay) {
                    // 起飞蓄势：保持起点枝头/树冠原位、原姿态、原大小和彩色照片
                    s.opacity = 1;
                    s.develop = 1;
                    s.curPos.copy(s.p0);
                    s.curScale = s.treeStartScale;
                    s.quat.copy(s.startQuat);
                } else {
                    const e = easeInOutCubic(p);
                    const inv = 1 - e;
                    s.curPos.set(
                        inv * inv * s.p0.x + 2 * inv * e * s.ctrl.x + e * e * lay._basePos.x,
                        inv * inv * s.p0.y + 2 * inv * e * s.ctrl.y + e * e * lay._basePos.y,
                        inv * inv * s.p0.z + 2 * inv * e * s.ctrl.z + e * e * lay._basePos.z
                    );
                    // 整树相纸直接移动飞入照片墙：全程不透明彩色，不重新显影、不跳变
                    s.opacity = 1;
                    s.develop = 1;
                    s.curScale = s.treeStartScale + (lay._baseScale - s.treeStartScale) * easeOutCubic(p);
                    s.quat.slerpQuaternions(s.startQuat, lay._baseQuat, e);
                    if (p >= 1) {
                        s.mode = 'orbit';
                        s.modeCode = MODE_CODE.orbit;
                        s.curPos.copy(lay._basePos);
                        s.quat.copy(lay._baseQuat);
                        s.curScale = lay._baseScale;
                        s.opacity = 1;
                        s.develop = 1;
                    }
                }
            } else if (s.mode === 'returning') {
                s.time += dt;
                const p = clamp01(s.time / s.duration);
                const e = easeInCubic(p);
                s.curPos.lerpVectors(s.retFrom, s.p0, e);
                s.opacity = 1 - smoothstep(0.15, 1, p);
                s.develop = 1;
                s.curScale = lay._baseScale * (1 - 0.72 * e);
                s.hoverAmt = 0;
                s.focusAmt = 0;
                s.useVideoAmt = 0;
                if (p >= 1) {
                    s.mode = 'idle';
                    s.modeCode = MODE_CODE.idle;
                    s.opacity = 0;
                }
            } else if (s.mode === 'orbit') {
                // 悬停与聚焦阻尼
                const targetHover = isHovered ? 1 : 0;
                const targetFocus = isFocus ? 1 : 0;
                s.hoverAmt += (targetHover - s.hoverAmt) * (1 - Math.exp(-12 * dt));
                s.focusAmt += (targetFocus - s.focusAmt) * (1 - Math.exp(-9 * dt));

                // 基准位置（固定堆叠构图 + 极轻微呼吸）
                tmp.pos.copy(lay._basePos);
                const breathAmp = 0.016 * (1 - s.focusAmt);
                tmp.pos.x += Math.sin(time * 0.55 + s.phase) * breathAmp;
                tmp.pos.y += Math.cos(time * 0.48 + s.phase * 1.31) * breathAmp;

                // 悬停抬起：沿「相机 -> 卡片」视线方向朝相机拉近，放大 1.34x，投影位置不漂 → 绝不抖动
                if (s.hoverAmt > 0.0005) {
                    tmp.dir.copy(camera.position).sub(tmp.pos);
                    const dLen = tmp.dir.length() || 1;
                    tmp.dir.divideScalar(dLen);
                    tmp.pos.addScaledVector(tmp.dir, 3.1 * s.hoverAmt);
                }

                // 聚焦：平滑飞到相机正前方稍高处，完整展现照片/视频且不被邻卡遮挡
                if (s.focusAmt > 0.0005) {
                    tmp.focusPos
                        .copy(camera.position)
                        .addScaledVector(tmp.camF, distFocus)
                        .addScaledVector(tmp.camU, distFocus * bf.tanHalf * 0.08);
                    tmp.pos.lerp(tmp.focusPos, easeOutCubic(s.focusAmt));
                }

                s.curPos.lerp(tmp.pos, 1 - Math.exp(-15 * dt));

                // 目标缩放
                const focusScale = (focusHFrac * 2 * distFocus * bf.tanHalf) / 1.2;
                const targetScale =
                    lay._baseScale *
                    (1 + 0.34 * s.hoverAmt) * (1 - smoothstep(0, 1, s.focusAmt)) +
                    focusScale * smoothstep(0, 1, s.focusAmt);
                s.curScale += (targetScale - s.curScale) * (1 - Math.exp(-13 * dt));

                // 目标姿态：常态 = 基准 qCam0*roll（保留微倾角），悬停/聚焦正对当前镜头
                tmp.qRoll.setFromAxisAngle(tmp.axisZ, lay.roll * (1 - s.focusAmt));
                tmp.qTmp.copy(tmp.qCam).multiply(tmp.qRoll);
                s.quat.slerp(tmp.qTmp, 1 - Math.exp(-10 * dt));

                s.opacity = Math.min(1, s.opacity + dt * 4.5);
                s.develop = Math.min(1, s.develop + dt * 5);

                // 视频纹理淡入：仅在确实在播且视频帧就绪后切入，杜绝黑帧闪烁
                const videoReady = hasVideoFocus && videoEl && videoEl.readyState >= 2 && !videoEl.paused;
                const wantVideo = videoReady ? 1 : 0;
                s.useVideoAmt += (wantVideo - s.useVideoAmt) * (1 - Math.exp(-(wantVideo > 0 ? 16 : 14) * dt));
                if (s.useVideoAmt > 0.002) anyVideoFadingFrame = true;
            }

            if (!included && s.mode === 'fading') {
                // 原地柔和淡出（不飞走、不瞬移），淡出期间 modeCode=4 不参与拾取，不挡下层卡片点击
                s.opacity = Math.max(0, s.opacity * Math.exp(-11 * dt) - dt * 1.2);
                s.hoverAmt *= Math.exp(-14 * dt);
                s.focusAmt *= Math.exp(-14 * dt);
                s.useVideoAmt *= Math.exp(-14 * dt);
                s.curScale *= Math.exp(-1.2 * dt);
                s.develop = 1;
                if (s.opacity < 0.004) {
                    s.mode = 'idle';
                    s.modeCode = MODE_CODE.idle;
                    s.opacity = 0;
                    s.hoverAmt = 0;
                    s.focusAmt = 0;
                    s.useVideoAmt = 0;
                }
            }

            if (s.opacity <= 0.002 || s.modeCode === 0) continue;

            // 预计算 OBB 轴供 raycast 使用（同时记录 drawSlot 供命中排序）
            const q = s.quat;
            const x2 = q.x + q.x, y2 = q.y + q.y, z2 = q.z + q.z;
            const xx = q.x * x2, xy = q.x * y2, xz = q.x * z2;
            const yy = q.y * y2, yz = q.y * z2, zz = q.z * z2;
            const wx = q.w * x2, wy = q.w * y2, wz = q.w * z2;
            s.rx = 1 - (yy + zz); s.ry = xy + wz; s.rz = xz - wy;
            s.ux = xy - wz; s.uy = 1 - (xx + zz); s.uz = yz + wx;
            s.nx = xz + wy; s.ny = yz - wx; s.nz = 1 - (xx + yy);

            // 计算优先级与距离平方排序键：priority 0=普通，1=悬停，2=聚焦（聚焦最后画=最上层）
            const prio = isFocus || s.focusAmt > 0.35 ? 2 : isHovered || s.hoverAmt > 0.25 ? 1 : 0;
            const dx = s.curPos.x - camera.position.x;
            const dy = s.curPos.y - camera.position.y;
            const dz = s.curPos.z - camera.position.z;
            const distSq = Math.min(999999, dx * dx + dy * dy + dz * dz);
            // 普通卡按 Z 层叠顺序画（离默认相机越远越先画）→ 密集遮挡关系严格符合物理前后！
            const depthKey = s.modeCode === MODE_CODE.orbit ? lay.dz * 1000 : -distSq * 0.1;
            keys[i] = prio * 1e7 + depthKey;

            order[activeCount] = i;
            activeCount++;
        }

        // 内联插入排序（每帧近似有序，O(N)，零比较器闭包分配）
        for (let a = 1; a < activeCount; a++) {
            const val = order[a];
            const kv = keys[val];
            let b = a - 1;
            while (b >= 0 && keys[order[b]] > kv) {
                order[b + 1] = order[b];
                b--;
            }
            order[b + 1] = val;
        }

        // 按排好序的绘制顺序写入实例属性槽位 0..activeCount-1，并标记每张卡的 drawSlot
        for (let slot = 0; slot < activeCount; slot++) {
            const id = order[slot];
            const s = statesRef.current[id] as CardState & { drawSlot?: number };
            s.drawSlot = slot;
            const o = slot * 4;
            psArr[o] = s.curPos.x;
            psArr[o + 1] = s.curPos.y;
            psArr[o + 2] = s.curPos.z;
            psArr[o + 3] = s.curScale;

            qArr[o] = s.quat.x;
            qArr[o + 1] = s.quat.y;
            qArr[o + 2] = s.quat.z;
            qArr[o + 3] = s.quat.w;

            stArr[o] = s.opacity;
            stArr[o + 1] = s.develop;
            stArr[o + 2] = s.hoverAmt;
            stArr[o + 3] = s.useVideoAmt;

            const uo = id * 4;
            uvArr[o] = (uvRectsRef.current[uo]);
            uvArr[o + 1] = uvRectsRef.current[uo + 1];
            uvArr[o + 2] = uvRectsRef.current[uo + 2];
            uvArr[o + 3] = uvRectsRef.current[uo + 3];
        }

        anyCardVideoFadingRef.current = anyVideoFadingFrame;
        // 树上拍立得挂饰点击后：等目标 poolIdx 对应的卡片飞抵 orbit，自动复用 handleSelect 放大或播放视频
        if (exploded && polaroidBridge.pendingPoolIdx !== null) {
            if (performance.now() - polaroidBridge.requestedAt > 6000 || stStore.activePhoto || stStore.playingVideoInHover) {
                polaroidBridge.clear();
            } else {
                const pLen = poolRef.current.length || 1;
                const targetPool = polaroidBridge.pendingPoolIdx;
                for (let i = 0; i < n; i++) {
                    const lay = fullItems[i];
                    if (!lay || (lay.poolIdx % pLen) !== targetPool) continue;
                    const s = statesRef.current[i];
                    if (s && s.mode === 'orbit') {
                        polaroidBridge.clear();
                        handleSelect(i);
                    }
                    break;
                }
            }
        }
        geo.instanceCount = activeCount;
        geo.setDrawRange(0, Infinity);
        posScaleAttr.needsUpdate = true;
        quatAttr.needsUpdate = true;
        stateAttr.needsUpdate = true;
        uvRectAttr.needsUpdate = true;

        // 所有卡收拢完毕且当前未爆炸：隐藏 mesh，0 draw call
        if (!exploded && activeCount === 0) {
            mesh.visible = false;
            geo.instanceCount = 0;
        } else if (!mesh.visible) {
            // Suspense 重显示或其它外部副作用误改 visible 时下一帧立即自愈
            mesh.visible = true;
        }
    }, 1);

    // 调试与自动化验证 API（生产无副作用，不进入 React 渲染循环）
    useEffect(() => {
        const api = {
            getStats: () => {
                const mesh = meshRef.current;
                const geo = geometryRef.current;
                const st = useStore.getState();
                const modes: Record<string, number> = { idle: 0, flying: 0, orbit: 0, returning: 0, fading: 0 };
                for (let i = 0; i < statesRef.current.length; i++) {
                    const stMode = statesRef.current[i]?.mode || 'idle';
                    if (stMode !== 'idle') modes[stMode] = (modes[stMode] || 0) + 1;
                    else if (i < layoutRef.current.length) modes.idle += 1;
                }
                const layers = new Set(layoutRef.current.map((l) => l.layer));
                let minDz = Infinity, maxDz = -Infinity;
                for (const l of layoutRef.current) {
                    if (l.dz < minDz) minDz = l.dz;
                    if (l.dz > maxDz) maxDz = l.dz;
                }
                return {
                    count: layoutRef.current.length,
                    poolSize: poolRef.current.length,
                    visible: !!mesh?.visible,
                    drawInstances: geo?.instanceCount ?? 0,
                    drawCalls: mesh?.visible && (geo?.instanceCount ?? 0) > 0 ? 1 : 0,
                    hoveredId: st.hoveredPhotoInstanceId,
                    playingId: st.playingVideoInHover?.instanceId ?? null,
                    activeId: st.activePhoto?.instanceId ?? null,
                    activePhotoId: st.activePhoto?.id ?? null,
                    playingVideoUrl: st.playingVideoInHover?.videoUrl ?? null,
                    layerCount: layers.size,
                    zSpanWorld: Number.isFinite(minDz) ? maxDz - minDz : 0,
                    layoutMs: Number(layoutMsRef.current.toFixed(2)),
                    treeTakeoffCount: statesRef.current.slice(0, layoutRef.current.length).filter((s) => s.useTreeStart).length,
                    modes,
                    videoUploads: uploadCountRef.current,
                };
            },
            getTreeTakeoffSample: () => {
                const out: Array<{ i: number; poolIdx: number; p0: number[]; pos: number[]; scale: number; mode: string; opacity: number }> = [];
                for (let i = 0; i < layoutRef.current.length; i++) {
                    const s = statesRef.current[i];
                    if (!s.useTreeStart || s.mode === 'idle') continue;
                    out.push({
                        i,
                        poolIdx: fullLayoutRef.current?.items[i]?.poolIdx ?? -1,
                        p0: [s.p0.x, s.p0.y, s.p0.z],
                        pos: [s.curPos.x, s.curPos.y, s.curPos.z],
                        scale: s.curScale,
                        mode: s.mode,
                        opacity: s.opacity,
                    });
                }
                return out;
            },
            // 计算每张卡在当前真实相机视角下的可见面积占比（5x5 网格采样点被更高层卡覆盖的比例）
            measureVisibility: () => {
                const mesh = meshRef.current;
                if (!mesh || !mesh.visible) return null;
                const n = layoutRef.current.length;
                const states = statesRef.current;
                // 按 drawSlot 从高到低（视觉上层 -> 下层）顺序测试
                const byDraw = Array.from({ length: n }, (_, i) => i).sort(
                    (a, b) => ((states[b] as any)?.drawSlot ?? -1) - ((states[a] as any)?.drawSlot ?? -1)
                );
                const NDC = new THREE.Vector3();
                const frac = new Float32Array(n);
                const localPts: [number, number][] = [];
                for (let gx = 0; gx < 5; gx++) {
                    for (let gy = 0; gy < 5; gy++) {
                        localPts.push([(-0.4 + (gx / 4) * 0.8), (-0.5 + (gy / 4) * 1.0)]);
                    }
                }
                for (let rank = 0; rank < byDraw.length; rank++) {
                    const id = byDraw[rank];
                    const s = states[id];
                    if (!s || s.modeCode !== 2 || s.opacity < 0.9) continue;
                    let visiblePts = 0;
                    for (const [ux, uy] of localPts) {
                        // 世界坐标点 = curPos + right*(ux*scale) + up*(uy*scale)
                        const wx = s.curPos.x + s.rx * ux * s.curScale + s.ux * uy * s.curScale;
                        const wy = s.curPos.y + s.ry * ux * s.curScale + s.uy * uy * s.curScale;
                        const wz = s.curPos.z + s.rz * ux * s.curScale + s.uz * uy * s.curScale;
                        NDC.set(wx, wy, wz).project(camera);
                        if (Math.abs(NDC.x) > 1 || Math.abs(NDC.y) > 1) continue;
                        // 检查是否有更高绘制顺序的卡覆盖此点（屏幕点反投影射线交其它卡 OBB）
                        let covered = false;
                        const ox = NDC.x, oy = NDC.y;
                        // 使用相机射线做精确测试
                        const testVec = new THREE.Vector3(ox, oy, 0.5).unproject(camera);
                        const dir = testVec.sub(camera.position).normalize();
                        for (let r2 = 0; r2 < rank; r2++) {
                            const oid = byDraw[r2];
                            const os = states[oid];
                            if (!os || os.modeCode !== 2 || os.opacity < 0.5) continue;
                            const denom = dir.x * os.nx + dir.y * os.ny + dir.z * os.nz;
                            if (Math.abs(denom) < 1e-6) continue;
                            const t = ((os.curPos.x - camera.position.x) * os.nx + (os.curPos.y - camera.position.y) * os.ny + (os.curPos.z - camera.position.z) * os.nz) / denom;
                            if (t <= 0) continue;
                            const hx = camera.position.x + dir.x * t - os.curPos.x;
                            const hy = camera.position.y + dir.y * t - os.curPos.y;
                            const hz = camera.position.z + dir.z * t - os.curPos.z;
                            const lx = hx * os.rx + hy * os.ry + hz * os.rz;
                            const ly = hx * os.ux + hy * os.uy + hz * os.uz;
                            if (Math.abs(lx) <= 0.5 * os.curScale && Math.abs(ly) <= 0.6 * os.curScale) {
                                covered = true;
                                break;
                            }
                        }
                        if (!covered) visiblePts++;
                    }
                    frac[id] = visiblePts / localPts.length;
                }
                const vals = Array.from(frac).filter((_, i) => states[i]?.modeCode === 2);
                const mean = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
                const buried = vals.filter((v) => v < 0.06).length;
                const good = vals.filter((v) => v >= 0.3).length;
                return {
                    orbitCount: vals.length,
                    meanVisibleFrac: Number(mean.toFixed(3)),
                    buriedCount: buried,
                    clearEnoughCount: good,
                };
            },
            // 找一张视频卡或指定 pool 卡的屏幕中心坐标，供自动化测试精确点击
            findCardScreenPoint: (opts?: { hasVideo?: boolean; poolId?: string; excludeIds?: number[] }) => {
                const mesh = meshRef.current;
                if (!mesh || !mesh.visible) return null;
                const st = useStore.getState();
                if (!st.isExploded) return null;
                const exclude = new Set(opts?.excludeIds || []);
                // 从视觉最上层往下找一张满足条件且当前未被遮挡中心点的卡
                const states = statesRef.current;
                const candidates = layoutRef.current
                    .map((lay, i) => ({ i, lay, s: states[i], item: poolRef.current[lay.poolIdx % poolRef.current.length], drawSlot: (states[i] as any)?.drawSlot ?? -1 }))
                    .filter((c) =>
                        c.s && c.s.modeCode === 2 && c.s.opacity > 0.95 &&
                        !exclude.has(c.i) &&
                        (opts?.poolId ? c.item?.id === opts.poolId : opts?.hasVideo === undefined ? true : opts.hasVideo ? !!c.item?.videoUrl : !c.item?.videoUrl)
                    )
                    .sort((a, b) => b.drawSlot - a.drawSlot);

                const rc = new THREE.Raycaster();
                for (const c of candidates) {
                    // 尝试中心或局部偏移点，找该卡自己可见的位置
                    for (const [ox, oy] of [[0, 0], [-0.2, 0.2], [0.2, -0.15], [-0.2, -0.2], [0.2, 0.2]]) {
                        const s = c.s;
                        const wx = s.curPos.x + s.rx * ox * s.curScale + s.ux * oy * s.curScale;
                        const wy = s.curPos.y + s.ry * ox * s.curScale + s.uy * oy * s.curScale;
                        const wz = s.curPos.z + s.rz * ox * s.curScale + s.uz * oy * s.curScale;
                        tmp.proj.set(wx, wy, wz).project(camera);
                        if (Math.abs(tmp.proj.x) > 0.88 || Math.abs(tmp.proj.y) > 0.82) continue;
                        const rect0 = gl.domElement.getBoundingClientRect();
                        const sx0 = rect0.left + ((tmp.proj.x + 1) / 2) * rect0.width;
                        const sy0 = rect0.top + ((1 - tmp.proj.y) / 2) * rect0.height;
                        // 确保该屏幕点未被黄铜铭牌、底部 dock、音乐按钮或抽屉等 DOM 遮挡
                        const topEl = document.elementFromPoint(sx0, sy0);
                        if (!topEl || topEl.tagName !== 'CANVAS') continue;
                        rc.setFromCamera(new THREE.Vector2(tmp.proj.x, tmp.proj.y), camera);
                        const hit = pickTopCard(rc);
                        if (hit && hit.cardId === c.i) {
                            const rect = gl.domElement.getBoundingClientRect();
                            return {
                                cardId: c.i,
                                poolId: c.item?.id,
                                videoUrl: c.item?.videoUrl,
                                x: Math.round(rect.left + ((tmp.proj.x + 1) / 2) * rect.width),
                                y: Math.round(rect.top + ((1 - tmp.proj.y) / 2) * rect.height),
                            };
                        }
                    }
                }
                return null;
            },
            // 验证默认机位下 basePos 投影回屏幕 NDC 是否严格等于 (sx, sy)
            verifyProjection: () => {
                const layout = layoutRef.current;
                const bf = baseFrameRef.current;
                if (!bf) return null;
                // 用默认机位临时相机矩阵验证，不干扰当前相机
                const cam = new THREE.PerspectiveCamera(CAMERA_CONFIG.default.fov, bf.aspect, 0.1, 1000);
                cam.position.copy(bf.camPos);
                cam.lookAt(new THREE.Vector3(...CAMERA_CONFIG.default.lookAt));
                cam.updateMatrixWorld(true);
                cam.updateProjectionMatrix();
                const v = new THREE.Vector3();
                let maxNdcErr = 0;
                let maxScaleErr = 0;
                for (const lay of layout as Array<CollageLayoutItem & { _basePos?: THREE.Vector3; _baseScale?: number }>) {
                    if (!lay._basePos) continue;
                    v.copy(lay._basePos).project(cam);
                    maxNdcErr = Math.max(maxNdcErr, Math.abs(v.x - lay.sx), Math.abs(v.y - lay.sy));
                    const dist = bf.D - lay.dz;
                    const halfH = dist * bf.tanHalf;
                    const projectedHeightFrac = ((lay._baseScale || 0) * 1.2) / (2 * halfH);
                    maxScaleErr = Math.max(maxScaleErr, Math.abs(projectedHeightFrac - lay.hFrac));
                }
                return { maxNdcError: Number(maxNdcErr.toExponential(2)), maxScaleError: Number(maxScaleErr.toExponential(2)) };
            },
        };
        (window as any).__collage = api;
        return () => {
            delete (window as any).__collage;
        };
    }, [camera, gl, pickTopCard, tmp]);

    return (
        <mesh
            ref={meshRef}
            geometry={geometry}
            material={material}
            frustumCulled={false}
            onPointerOver={onPointerOver}
            onPointerOut={onPointerOut}
            onClick={onClick}
        />
    );
};

// 树自转角度占位（保留扩展接口；礼盒出生点在 XZ 平面近似一致）
const currentTreeRotY = 0;

export default CollagePhotoWall;
