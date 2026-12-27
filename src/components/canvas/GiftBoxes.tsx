/**
 * GiftBoxes — London Noel 程序化英伦礼盒（零外部 GLB、6 draw calls、零穿模）
 *
 * 渲染结构（全部 InstancedMesh，按数量只占 6 次绘制调用）：
 *   1. paperInst      —— 盒身 + 微凸盒盖合并为一个单位几何（原点位于盒底中心），instanceColor 给英伦纸色 + 细腻压纹
 *   2. goldRibbonInst —— 香槟金金属缎带十字带（严格偏离盒壁，绝不共面 z-fighting）
 *   3. redRibbonInst  —— 酒红丝绒缎带十字带
 *   4. goldBowInst    —— 香槟金蝴蝶结（双立体环 + 中心结 + 两条垂尾）
 *   5. redBowInst     —— 酒红蝴蝶结
 *   6. shadowInst     —— 地面/盒盖软接触阴影（比镜面略高 12mm，不与地面共面闪烁）
 *
 * 穿模防护：
 * - 每个礼盒只围绕自身底面中心缩放与升降（不随父级 0 点缩放移动 XZ），叠放子盒实时骑在父盒当前盒盖顶面；
 * - 圣诞树爆炸/收拢、检票入场全程按 treeMotion.progress 连续缩放，爆炸完成（progress>0.28）后整组 visible=false（0 draw calls）。
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useStore } from '../../store/useStore';
import { treeMotion } from '../../utils/treeMotion';
import {
    DESKTOP_GIFT_SPECS,
    MOBILE_GIFT_SPECS,
    GIFT_FLOOR_Y,
    GIFT_RIBBON_PROTRUDE,
    GIFT_PAPER_HEX,
    GIFT_SPAWN_POINTS,
    type GiftSpec,
} from '../../config/giftBoxes';

const LID_FRAC = 0.14;
const LID_OVER = 0.055;
const LID_HALF_X = 0.5 * (1 + LID_OVER); // 0.5275
const SHADOW_Y_OFFSET = 0.012; // 高于镜面 12mm，杜绝 z-fighting

function tintGeo(geo: THREE.BufferGeometry, v: number): THREE.BufferGeometry {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
}

/** 单位礼盒（原点 = 盒底中心，尺寸 1×1×1；含盒盖微凸边，合并为 1 个 geometry） */
function buildBoxUnitGeo(): THREE.BufferGeometry {
    const bodyH = 1 - LID_FRAC;
    const body = new THREE.BoxGeometry(1, bodyH, 1);
    body.translate(0, bodyH * 0.5, 0);
    const lid = new THREE.BoxGeometry(1 + LID_OVER, LID_FRAC, 1 + LID_OVER);
    lid.translate(0, 1 - LID_FRAC * 0.5, 0);
    const merged = mergeGeometries([tintGeo(body, 0.9), tintGeo(lid, 1.04)], false)!;
    merged.computeVertexNormals();
    return merged;
}

/** 单位十字缎带（原点 = 盒底中心；外侧偏离盒壁至少 6mm，不共面；顶面高度 = GIFT_RIBBON_PROTRUDE） */
function buildRibbonUnitGeo(): THREE.BufferGeometry {
    const bw = 0.135;
    const thick = 0.011;
    const parts: THREE.BufferGeometry[] = [];
    const bodyOut = 0.5 + 0.0065;
    const lidOut = LID_HALF_X + 0.0065;
    const bodyYTop = 1 - LID_FRAC - 0.004;
    const lidYTop = 1.007;

    // 4 条盒身竖带（贴盒身外侧）
    for (const s of [-1, 1]) {
        const gx = new THREE.BoxGeometry(thick, bodyYTop, bw);
        gx.translate(s * bodyOut, bodyYTop * 0.5, 0);
        parts.push(gx.toNonIndexed());
        const gz = new THREE.BoxGeometry(bw, bodyYTop, thick);
        gz.translate(0, bodyYTop * 0.5, s * bodyOut);
        parts.push(gz.toNonIndexed());

        // 4 条盒盖竖带（跨过盒盖微凸边）
        const lidBandH = lidYTop - bodyYTop + 0.004;
        const lgx = new THREE.BoxGeometry(thick, lidBandH, bw);
        lgx.translate(s * lidOut, bodyYTop + lidBandH * 0.5 - 0.002, 0);
        parts.push(lgx.toNonIndexed());
        const lgz = new THREE.BoxGeometry(bw, lidBandH, thick);
        lgz.translate(0, bodyYTop + lidBandH * 0.5 - 0.002, s * lidOut);
        parts.push(lgz.toNonIndexed());
    }

    // 顶面十字两条（覆盖到盒盖边外侧一点，自然转折）
    const topY = 1.007 + thick * 0.5; // 顶面最高点约 1.018
    const span = LID_HALF_X * 2 + 0.004;
    const tx = new THREE.BoxGeometry(bw, thick, span);
    tx.translate(0, topY, 0);
    parts.push(tx.toNonIndexed());
    const tz = new THREE.BoxGeometry(span, thick, bw);
    tz.translate(0, topY, 0);
    parts.push(tz.toNonIndexed());

    const merged = mergeGeometries(parts, false)!;
    merged.computeVertexNormals();
    return merged;
}

/** 立体蝴蝶结（局部原点 = 缎带顶面中心 (0,0,0)，最大半径约 0.34，不超出盒盖边缘） */
function buildBowUnitGeo(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];

    // 左右两个饱满环：用闭合曲线 TubeGeometry 做扁平丝带环
    for (const side of [-1, 1]) {
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            // 泪滴形环：外圈宽、近结处窄
            const rx = Math.sin(a) * (0.155 + 0.045 * (0.5 - 0.5 * Math.cos(a)));
            const ry = (1 - Math.cos(a)) * 0.088;
            pts.push(new THREE.Vector3(side * (0.035 + Math.abs(rx)), ry, 0));
        }
        const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
        const tube = new THREE.TubeGeometry(curve, 36, 0.036, 8, true);
        tube.scale(1, 1, 0.68); // 丝带扁一点，不像圆香肠
        // 环整体向外倾斜约 32°，根部微微上翘
        const m = new THREE.Matrix4().makeRotationZ(side * -0.38);
        m.setPosition(side * 0.11, 0.025, 0);
        tube.applyMatrix4(m);
        parts.push(tube.toNonIndexed());
    }

    // 中心结
    const knot = new THREE.SphereGeometry(0.056, 14, 10);
    knot.scale(1.1, 0.9, 1.0);
    knot.translate(0, 0.055, 0);
    parts.push(knot.toNonIndexed());

    // 两条垂尾（平铺于盒盖上的丝带尾巴，V 口造型由两片微窄盒条叠成斜角）
    for (const side of [-1, 1]) {
        const tail = new THREE.BoxGeometry(0.072, 0.011, 0.29);
        const m = new THREE.Matrix4().makeRotationY(side * 0.52);
        m.setPosition(side * 0.12, 0.006, 0.11);
        tail.applyMatrix4(m);
        parts.push(tail.toNonIndexed());
    }

    const merged = mergeGeometries(parts, false)!;
    merged.computeVertexNormals();
    return merged;
}

/** 细腻礼盒压纹贴图（近乎白色中性明度，由 instanceColor 提供纸色，避免洗掉英伦深色） */
function createPaperTexture(): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);
    // 细斜纹织物质感 + 极浅金色菱格暗纹
    ctx.strokeStyle = 'rgba(205,190,160,0.28)';
    ctx.lineWidth = 1;
    for (let i = -size; i < size * 2; i += 6) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + size, size); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(214,192,140,0.35)';
    ctx.lineWidth = 1.4;
    const step = 32;
    for (let y = 0; y <= size; y += step) {
        for (let x = 0; x <= size; x += step) {
            ctx.beginPath();
            ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 6, y); ctx.closePath();
            ctx.stroke();
        }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2.5, 2.5);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

/** 柔和椭圆接触阴影贴图 */
function createShadowTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.5);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

export const GiftBoxes: React.FC = () => {
    const { size } = useThree();
    const isCompact = size.width < 768;
    const specs = isCompact ? MOBILE_GIFT_SPECS : DESKTOP_GIFT_SPECS;

    const paperRef = useRef<THREE.InstancedMesh>(null);
    const goldRibbonRef = useRef<THREE.InstancedMesh>(null);
    const redRibbonRef = useRef<THREE.InstancedMesh>(null);
    const goldBowRef = useRef<THREE.InstancedMesh>(null);
    const redBowRef = useRef<THREE.InstancedMesh>(null);
    const shadowRef = useRef<THREE.InstancedMesh>(null);
    const groupRef = useRef<THREE.Group>(null);

    const assets = useMemo(() => {
        const boxGeo = buildBoxUnitGeo();
        const ribbonGeo = buildRibbonUnitGeo();
        const bowGeo = buildBowUnitGeo();
        const shadowGeo = new THREE.PlaneGeometry(1, 1);
        shadowGeo.rotateX(-Math.PI / 2);
        const paperTex = createPaperTexture();
        const shadowTex = createShadowTexture();

        const paperMat = new THREE.MeshStandardMaterial({
            color: '#FFFFFF',
            map: paperTex,
            roughness: 0.46,
            metalness: 0.08,
            envMapIntensity: 0.85,
            vertexColors: true,
        });
        const goldMat = new THREE.MeshStandardMaterial({
            color: '#E7BF66',
            metalness: 0.84,
            roughness: 0.23,
            emissive: new THREE.Color('#3B2808'),
            emissiveIntensity: 0.12,
            envMapIntensity: 1.45,
        });
        const crimsonMat = new THREE.MeshStandardMaterial({
            color: '#AE1E35',
            metalness: 0.26,
            roughness: 0.33,
            emissive: new THREE.Color('#26050A'),
            emissiveIntensity: 0.1,
            envMapIntensity: 1.1,
        });
        const shadowMat = new THREE.MeshBasicMaterial({
            color: '#020714',
            map: shadowTex,
            transparent: true,
            opacity: 0.58,
            depthWrite: false,
        });

        const palette: Record<string, THREE.Color> = {};
        (Object.keys(GIFT_PAPER_HEX) as Array<keyof typeof GIFT_PAPER_HEX>).forEach((k) => {
            palette[k] = new THREE.Color(GIFT_PAPER_HEX[k]);
        });
        return { boxGeo, ribbonGeo, bowGeo, shadowGeo, paperMat, goldMat, crimsonMat, shadowMat, palette, disposables: [boxGeo, ribbonGeo, bowGeo, shadowGeo, paperMat, goldMat, crimsonMat, shadowMat, paperTex, shadowTex] };
    }, []);

    useEffect(() => () => {
        assets.disposables.forEach((d) => (d as { dispose: () => void }).dispose());
    }, [assets]);

    // 原点礼盒顶出生点与当前布局同步（原地刷新 GIFT_SPAWN_POINTS，供 CollagePhotoWall 起飞/收拢使用）
    useEffect(() => {
        GIFT_SPAWN_POINTS.length = 0;
        const tops = specs
            .map((g, idx) => ({ g, idx }))
            .filter(({ g }) => g.onIndex === undefined)
            .map(({ g, idx }) => {
                const child = specs.find((s) => s.onIndex === idx);
                const topY = child ? child.yOff + child.h + 0.25 : g.h + 0.22;
                return [g.x, GIFT_FLOOR_Y + topY, g.z] as [number, number, number];
            });
        tops.forEach((p) => GIFT_SPAWN_POINTS.push(p));
    }, [specs]);

    // 颜色只需在布局切换时写一次（instanceColor 静态，不每帧写）
    useEffect(() => {
        const pm = paperRef.current;
        if (!pm) return;
        specs.forEach((sp, i) => {
            pm.setColorAt(i, assets.palette[sp.paper]);
        });
        if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
    }, [specs, assets]);

    const tmp = useMemo(() => ({
        m: new THREE.Matrix4(),
        p: new THREE.Vector3(),
        q: new THREE.Quaternion(),
        e: new THREE.Euler(),
        s: new THREE.Vector3(),
    }), []);

    const scaleFactors = useMemo(() => new Float32Array(DESKTOP_GIFT_SPECS.length), []);

    useFrame(() => {
        const group = groupRef.current;
        const pm = paperRef.current;
        const gr = goldRibbonRef.current;
        const rr = redRibbonRef.current;
        const gb = goldBowRef.current;
        const rb = redBowRef.current;
        const sm = shadowRef.current;
        if (!group || !pm || !gr || !rr || !gb || !rb || !sm) return;

        const st = useStore.getState();
        const inTreeWorld = st.landingPhase === 'tree' || st.landingPhase === 'morphing';
        const progress = treeMotion.progress;

        // 礼盒随树成形升起，随爆炸开始在前 28% 进度内原地缩回地面；爆炸后整组隐藏 0 draw calls
        const baseVis = inTreeWorld ? THREE.MathUtils.clamp(1 - progress / 0.28, 0, 1) : 0;
        if (baseVis <= 0.002) {
            group.visible = false;
            (window as any).__giftStats = { visible: false, layout: isCompact ? 'mobile' : 'desktop', boxCount: 0, drawCalls: 0 };
            return;
        }
        group.visible = true;

        let goldRibbonN = 0, redRibbonN = 0, goldBowN = 0, redBowN = 0, shadowN = 0;
        const n = specs.length;

        for (let i = 0; i < n; i++) {
            const sp: GiftSpec = specs[i];
            // 轻微错峰升起/回落（子盒与其父盒保持相近节奏）
            const stagger = (i % 4) * 0.035 + (sp.onIndex !== undefined ? 0.06 : 0);
            const raw = THREE.MathUtils.clamp((baseVis - stagger) / Math.max(0.05, 1 - stagger), 0, 1);
            const sf = raw * raw * (3 - 2 * raw); // smoothstep，柔和
            scaleFactors[i] = sf;

            const sxz = sp.w > 0 ? sf : sf;
            const bodySY = sf;
            const baseY = sp.onIndex === undefined
                ? GIFT_FLOOR_Y
                : GIFT_FLOOR_Y + (specs[sp.onIndex].h + GIFT_RIBBON_PROTRUDE) * scaleFactors[sp.onIndex] + 0.004;

            tmp.p.set(sp.x, baseY, sp.z);
            tmp.e.set(0, sp.rot, 0);
            tmp.q.setFromEuler(tmp.e);
            tmp.s.set(sp.w * sxz, sp.h * bodySY, sp.d * sxz);
            tmp.m.compose(tmp.p, tmp.q, tmp.s);
            pm.setMatrixAt(i, tmp.m);

            // 缎带跟随礼盒同一变换（厚度与盒高同步缩放，叠放时仍保持平整）
            tmp.m.compose(tmp.p, tmp.q, tmp.s);
            if (sp.ribbon === 'gold') { gr.setMatrixAt(goldRibbonN++, tmp.m); }
            else { rr.setMatrixAt(redRibbonN++, tmp.m); }

            if (sp.hasBow) {
                // 蝴蝶结等比缩放，不随盒子宽高压扁
                const childRibbonTopY = baseY + (sp.h + GIFT_RIBBON_PROTRUDE) * bodySY - 0.002;
                const bowS = Math.min(sp.w, sp.d) * 0.98 * sf;
                tmp.p.set(sp.x, childRibbonTopY, sp.z);
                tmp.s.set(bowS, bowS, bowS);
                tmp.m.compose(tmp.p, tmp.q, tmp.s);
                if (sp.ribbon === 'gold') { gb.setMatrixAt(goldBowN++, tmp.m); }
                else { rb.setMatrixAt(redBowN++, tmp.m); }
            }

            // 接触阴影（底盒投在地面，子盒投在父盒盖上）
            const shY = sp.onIndex === undefined ? GIFT_FLOOR_Y + SHADOW_Y_OFFSET : baseY + 0.0008;
            const shScale = sp.onIndex === undefined ? 1.3 : 1.08;
            tmp.p.set(sp.x, shY, sp.z);
            tmp.s.set(sp.w * shScale * sf, 1, sp.d * shScale * sf);
            tmp.m.compose(tmp.p, tmp.q, tmp.s);
            sm.setMatrixAt(shadowN++, tmp.m);
        }

        pm.count = n;
        gr.count = goldRibbonN;
        rr.count = redRibbonN;
        gb.count = goldBowN;
        rb.count = redBowN;
        sm.count = shadowN;

        for (const inst of [pm, gr, rr, gb, rb, sm]) {
            inst.instanceMatrix.needsUpdate = true;
        }

        (window as any).__giftStats = {
            visible: true,
            layout: isCompact ? 'mobile' : 'desktop',
            boxCount: n,
            bowCount: goldBowN + redBowN,
            drawCalls: 1 + (goldRibbonN > 0 ? 1 : 0) + (redRibbonN > 0 ? 1 : 0) + (goldBowN > 0 ? 1 : 0) + (redBowN > 0 ? 1 : 0) + (shadowN > 0 ? 1 : 0),
            minScaleFactor: Number(Math.min(...Array.from(scaleFactors.slice(0, n))).toFixed(4)),
        };
    });

    // 隐藏状态不占用 GPU 绘制；raycast 全部关闭，礼盒不拦截点击
    const noRaycast = useMemo(() => () => null, []);

    return (
        <group ref={groupRef} visible={false}>
            <instancedMesh ref={paperRef} args={[assets.boxGeo, assets.paperMat, 16]} frustumCulled={false} raycast={noRaycast} />
            <instancedMesh ref={goldRibbonRef} args={[assets.ribbonGeo, assets.goldMat, 16]} frustumCulled={false} raycast={noRaycast} />
            <instancedMesh ref={redRibbonRef} args={[assets.ribbonGeo, assets.crimsonMat, 16]} frustumCulled={false} raycast={noRaycast} />
            <instancedMesh ref={goldBowRef} args={[assets.bowGeo, assets.goldMat, 16]} frustumCulled={false} raycast={noRaycast} />
            <instancedMesh ref={redBowRef} args={[assets.bowGeo, assets.crimsonMat, 16]} frustumCulled={false} raycast={noRaycast} />
            <instancedMesh ref={shadowRef} args={[assets.shadowGeo, assets.shadowMat, 16]} frustumCulled={false} renderOrder={2} raycast={noRaycast} />
        </group>
    );
};

export default GiftBoxes;
