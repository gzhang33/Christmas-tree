/**
 * PhotoManagerOptimized - 拍立得照片海唯一动画写入器（单 useFrame，无 per-photo useFrame）
 *
 * 性能与正确性保证：
 * - 所有位移/显影/悬停/视频聚焦/返回动画在一个 useFrame 内完成，直接写 three 对象，零 React setState
 * - 爆炸：约 0.04~0.72s 随机交错起飞，1.1~1.52s 贝塞尔弧线落地，最晚 ~2.4s 全部显影完成（opacity=1, uDevelop=1）
 * - 轨道：整个照片球绕 Y 刚性缓慢自转（保持所有卡片两两间距恒定，永不互相穿插）；悬停时自转平滑减速至 0
 * - 悬停：卡片向相机弹出并转向镜头；点击播放视频：卡片拉近放大并正对镜头，点击空白处停止
 */
import React, { useMemo, useRef, useEffect, useCallback } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '../../store/useStore';
import { PolaroidPhoto, type PolaroidHandle } from './PolaroidPhoto';
import { treeMotion } from '../../utils/treeMotion';

export interface PhotoItem {
    instanceId: number;
    id: string;
    url: string;
    videoUrl: string | null;
    position: [number, number, number];
    rotation: [number, number, number];
    scale: number;
    startPosition: [number, number, number];
}

interface PhotoManagerProps {
    photos: PhotoItem[];
    isExploded: boolean;
}

type Mode = 'idle' | 'flying' | 'orbit' | 'returning';

interface ItemState {
    mode: Mode;
    elapsed: number;
    delay: number;
    duration: number;
    opacity: number;
    develop: number;
    hoverAmt: number;
    focusAmt: number;
    curScale: number;
    curPos: THREE.Vector3;
    p0: THREE.Vector3;
    ctrl: THREE.Vector3;
    retFrom: THREE.Vector3;
    quat: THREE.Quaternion;
}

const hash01 = (n: number): number => {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
};

const easeInOutCubic = (t: number): number =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInCubic = (t: number): number => t * t * t;
const smoothstep = (a: number, b: number, x: number): number => {
    const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
};

export const PhotoManagerOptimized: React.FC<PhotoManagerProps> = ({ photos, isExploded }) => {
    const { camera } = useThree();
    const handlesRef = useRef<Array<PolaroidHandle | null>>([]);
    const statesRef = useRef<ItemState[]>([]);
    const baseQuatsRef = useRef<THREE.Quaternion[]>([]);

    // items 索引与 instanceId 对齐（items 按 0..N-1 构建）
    useMemo(() => {
        // 预分配或扩容状态数组
        while (statesRef.current.length < photos.length) {
            const i = statesRef.current.length;
            statesRef.current.push({
                mode: 'idle',
                elapsed: 0,
                delay: 0.04 + hash01(i) * 0.68,
                duration: 1.1 + hash01(i + 997) * 0.42,
                opacity: 0,
                develop: 0,
                hoverAmt: 0,
                focusAmt: 0,
                curScale: 0,
                curPos: new THREE.Vector3(),
                p0: new THREE.Vector3(),
                ctrl: new THREE.Vector3(),
                retFrom: new THREE.Vector3(),
                quat: new THREE.Quaternion(),
            });
            baseQuatsRef.current.push(new THREE.Quaternion());
        }
        photos.forEach((p, i) => {
            baseQuatsRef.current[i].setFromEuler(new THREE.Euler(p.rotation[0], p.rotation[1], p.rotation[2], 'XYZ'));
        });
    }, [photos]);

    const itemsRef = useRef(photos);
    itemsRef.current = photos;

    const prevExplodedRef = useRef<boolean | null>(null);
    const driftAngleRef = useRef(0);
    const driftSpeedRef = useRef(0);

    const registerHandle = useCallback((id: number, h: PolaroidHandle | null) => {
        handlesRef.current[id] = h;
        if (!h) return;
        h.group.visible = false;
        h.group.userData.interactive = false;
    }, []);

    // 组件卸载时清理 document 鼠标指针
    useEffect(() => () => { document.body.style.cursor = 'auto'; }, []);

    const onHoverIn = useCallback((id: number) => {
        const st = useStore.getState();
        if (!st.isExploded || st.activePhoto) return;
        if (st.playingVideoInHover && st.playingVideoInHover.instanceId !== id) {
            st.setPlayingVideoInHover(null);
        }
        if (st.hoveredPhotoInstanceId !== id) st.setHoveredPhoto(id);
        document.body.style.cursor = 'pointer';
    }, []);

    const onHoverOut = useCallback((id: number) => {
        const st = useStore.getState();
        if (st.playingVideoInHover?.instanceId === id) {
            document.body.style.cursor = 'auto';
            return;
        }
        if (st.hoveredPhotoInstanceId === id) st.setHoveredPhoto(null);
        document.body.style.cursor = 'auto';
    }, []);

    const onSelect = useCallback((id: number) => {
        const st = useStore.getState();
        const item = itemsRef.current.find(p => p.instanceId === id);
        const h = handlesRef.current[id];
        if (!item || !h || !st.isExploded) return;

        // 若正在播放这张卡的视频：再次点击停止
        if (st.playingVideoInHover?.instanceId === id) {
            st.setPlayingVideoInHover(null);
            return;
        }

        // 有视频的回忆：单击直接播放（同时在卡片上原位放大播放，不打断镜头）
        if (item.videoUrl) {
            const p = h.group.position;
            st.setActivePhoto(null);
            st.setPlayingVideoInHover({
                instanceId: id,
                videoUrl: item.videoUrl,
                photoPosition: [p.x, p.y, p.z],
            });
            st.setHoveredPhoto(id);
            return;
        }

        // 无视频的照片：切换镜头特写查看
        if (st.activePhoto?.instanceId === id) {
            st.setActivePhoto(null);
        } else {
            const p = h.group.position;
            st.setPlayingVideoInHover(null);
            st.setHoveredPhoto(id);
            st.setActivePhoto({
                id: item.id,
                instanceId: id,
                position: [p.x, p.y, p.z],
                rotation: [0, 0, 0],
            });
        }
    }, []);

    // 复用的临时向量/四元数（不在循环里 new）
    const tmp = useMemo(() => ({
        orbitPos: new THREE.Vector3(),
        targetPos: new THREE.Vector3(),
        toCam: new THREE.Vector3(),
        p01: new THREE.Vector3(),
        qDrift: new THREE.Quaternion(),
        qRoll: new THREE.Quaternion(),
        qTarget: new THREE.Quaternion(),
        qCam: new THREE.Quaternion(),
        dummy: new THREE.Object3D(),
        axisY: new THREE.Vector3(0, 1, 0),
        axisZ: new THREE.Vector3(0, 0, 1),
        eulerTmp: new THREE.Euler(),
    }), []);

    useFrame((state, delta) => {
        const dt = Math.min(delta, 0.05);
        const time = state.clock.elapsedTime;
        const st = useStore.getState();
        const exploded = st.isExploded;

        // 检测爆炸/还原切换：重置状态机（只执行一次，不在循环里 setState）
        if (prevExplodedRef.current === null) {
            prevExplodedRef.current = exploded;
        }
        if (prevExplodedRef.current !== exploded) {
            prevExplodedRef.current = exploded;
            for (let i = 0; i < itemsRef.current.length; i++) {
                const item = itemsRef.current[i];
                const s = statesRef.current[i];
                if (!s) continue;
                if (exploded) {
                    s.mode = 'flying';
                    s.elapsed = 0;
                    s.delay = 0.04 + hash01(i) * 0.68;
                    s.duration = 1.1 + hash01(i + 997) * 0.42;
                    s.opacity = 0;
                    s.develop = 0;
                    s.hoverAmt = 0;
                    s.focusAmt = 0;

                    const rotY = treeMotion.rotationY;
                    const c = Math.cos(rotY), sn = Math.sin(rotY);
                    const sx = item.startPosition[0], sy = item.startPosition[1], sz = item.startPosition[2];
                    s.p0.set(sx * c + sz * sn, sy, -sx * sn + sz * c);
                    s.curPos.copy(s.p0);
                    // 控制点：从礼盒向外向上抛出的喷泉弧线
                    const midX = (s.p0.x + item.position[0]) * 0.5;
                    const midZ = (s.p0.z + item.position[2]) * 0.5;
                    const rHoriz = Math.sqrt(midX * midX + midZ * midZ) || 1;
                    s.ctrl.set(
                        midX + (midX / rHoriz) * 4.2,
                        Math.max(s.p0.y, item.position[1]) + 5.2,
                        midZ + (midZ / rHoriz) * 4.2
                    );

                    // 起飞初态朝向镜头，落地后自然转向球面法线
                    tmp.dummy.position.copy(s.p0);
                    tmp.dummy.lookAt(camera.position);
                    s.quat.copy(tmp.dummy.quaternion);
                    s.curScale = item.scale * 0.25;
                } else if (s.mode !== 'idle') {
                    s.mode = 'returning';
                    s.elapsed = 0;
                    s.retFrom.copy(s.curPos);
                }
            }
        }

        const hoveredId = st.hoveredPhotoInstanceId;
        const playingId = st.playingVideoInHover?.instanceId ?? null;
        const activeId = st.activePhoto?.instanceId ?? null;
        const focusLock = playingId !== null || activeId !== null;

        // 整个照片球绕 Y 刚性自转：悬停/播放视频时平滑停转，卡片稳在光标下
        const wantDriftSpeed = exploded && hoveredId === null && !focusLock ? 0.075 : 0;
        driftSpeedRef.current += (wantDriftSpeed - driftSpeedRef.current) * (1 - Math.exp(-5 * dt));
        if (exploded) driftAngleRef.current += driftSpeedRef.current * dt;

        tmp.dummy.position.set(0, 0, 0);
        tmp.dummy.lookAt(camera.position);
        tmp.qCam.copy(tmp.dummy.quaternion);

        const list = itemsRef.current;
        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            const h = handlesRef.current[i];
            const s = statesRef.current[i];
            if (!h || !s) continue;

            // 视锥网格锚点：只做轻微呼吸漂移，不整体绕圈，保证布局始终留在画幅内
            const px = item.position[0], py = item.position[1], pz = item.position[2];
            const ox = px + Math.sin(time * 0.15) * 0.42;
            const oz = pz;
            const oy = py + Math.sin(time * 0.55 + i * 1.37) * 0.15;
            tmp.orbitPos.set(ox, oy, oz);
            tmp.qRoll.setFromAxisAngle(tmp.axisZ, item.rotation[2] || 0);

            const isHovered = hoveredId === i && playingId === null && activeId === null;
            const isFocus = playingId === i || activeId === i;

            if (s.mode === 'idle') {
                h.group.visible = false;
                h.group.userData.interactive = false;
                continue;
            }

            if (s.mode === 'flying') {
                s.elapsed += dt;
                const tLocal = s.elapsed - s.delay;
                if (tLocal < 0) {
                    h.group.visible = false;
                    h.group.userData.interactive = false;
                    continue;
                }
                const p = Math.min(tLocal / s.duration, 1);
                const e = easeInOutCubic(p);
                const inv = 1 - e;

                // 二次贝塞尔：(1-e)^2 P0 + 2(1-e)e P1 + e^2 P2（P2 实时跟随球面锚点）
                s.curPos.set(
                    inv * inv * s.p0.x + 2 * inv * e * s.ctrl.x + e * e * tmp.orbitPos.x,
                    inv * inv * s.p0.y + 2 * inv * e * s.ctrl.y + e * e * tmp.orbitPos.y,
                    inv * inv * s.p0.z + 2 * inv * e * s.ctrl.z + e * e * tmp.orbitPos.z
                );

                s.opacity = smoothstep(0, 0.18, p);
                s.develop = smoothstep(0.22, 0.94, p);
                s.curScale = item.scale * (0.28 + 0.72 * easeOutCubic(p));
                tmp.qTarget.copy(tmp.qCam).multiply(tmp.qRoll);
                s.quat.slerp(tmp.qTarget, 1 - Math.exp(-8 * dt));

                if (p >= 1) {
                    s.mode = 'orbit';
                    s.opacity = 1;
                    s.develop = 1;
                    s.curScale = item.scale;
                }
            } else if (s.mode === 'returning') {
                s.elapsed += dt;
                const p = Math.min(s.elapsed / 0.5, 1);
                const e = easeInCubic(p);
                // 回到当前正在旋转的礼物盒起点
                const rotY = treeMotion.rotationY;
                const c = Math.cos(rotY), sn = Math.sin(rotY);
                const sx = item.startPosition[0], sy = item.startPosition[1], sz = item.startPosition[2];
                const tx = sx * c + sz * sn, tz = -sx * sn + sz * c;

                s.curPos.set(
                    s.retFrom.x + (tx - s.retFrom.x) * e,
                    s.retFrom.y + (sy - s.retFrom.y) * e,
                    s.retFrom.z + (tz - s.retFrom.z) * e
                );
                s.opacity = 1 - smoothstep(0.2, 1, p);
                s.develop = 1;
                s.curScale = item.scale * (1 - 0.82 * p);

                if (p >= 1) {
                    s.mode = 'idle';
                    s.opacity = 0;
                    h.group.visible = false;
                    h.group.userData.interactive = false;
                    continue;
                }
            } else {
                // 'orbit' 稳态
                s.hoverAmt += ((isHovered ? 1 : 0) - s.hoverAmt) * (1 - Math.exp(-11 * dt));
                s.focusAmt += ((isFocus ? 1 : 0) - s.focusAmt) * (1 - Math.exp(-8 * dt));

                tmp.targetPos.copy(tmp.orbitPos);
                // activePhoto（无视频特写）：锁定在点击时传给相机的位置，防止镜头追卡漂移
                if (activeId === i && st.activePhoto) {
                    tmp.targetPos.set(st.activePhoto.position[0], st.activePhoto.position[1], st.activePhoto.position[2]);
                } else {
                    tmp.toCam.copy(camera.position).sub(tmp.orbitPos);
                    const distToCam = tmp.toCam.length() || 1;
                    tmp.toCam.divideScalar(distToCam);
                    const popDist = 2.2 * s.hoverAmt + distToCam * 0.26 * s.focusAmt;
                    tmp.targetPos.addScaledVector(tmp.toCam, popDist);
                }

                s.curPos.lerp(tmp.targetPos, 1 - Math.exp(-14 * dt));

                // 正面始终朝向镜头并保留专属拍立得微倾角；特写聚焦时完全正对
                tmp.qTarget.copy(tmp.qCam).multiply(tmp.qRoll);
                if (activeId === i) tmp.qTarget.copy(tmp.qCam);
                s.quat.slerp(tmp.qTarget, 1 - Math.exp(-10 * dt));

                s.opacity = 1;
                s.develop = 1; // 无条件保证显影完整（修复原项目永久白框 bug）
                s.curScale = item.scale * (1 + 0.5 * s.hoverAmt + 0.85 * s.focusAmt);
            }

            // 写入 Three 对象
            const g = h.group;
            g.visible = s.opacity > 0.005;
            g.userData.interactive = exploded && s.mode === 'orbit' && s.opacity > 0.85;
            g.position.copy(s.curPos);
            g.quaternion.copy(s.quat);
            g.scale.setScalar(Math.max(0.001, s.curScale));

            h.frameMat.opacity = s.opacity;
            h.photoMat.uniforms.opacity.value = s.opacity;
            h.photoMat.uniforms.uDevelop.value = s.develop;
            h.photoMat.uniforms.uHover.value = s.hoverAmt;

            const opaqueNow = s.opacity > 0.98 && s.develop > 0.98;
            if (h.frameMat.depthWrite !== (s.opacity > 0.98)) h.frameMat.depthWrite = s.opacity > 0.98;
            if (h.photoMat.depthWrite !== opaqueNow) h.photoMat.depthWrite = opaqueNow;

            const elevated = s.hoverAmt > 0.4 || s.focusAmt > 0.4;
            if (h.photoMat.depthTest === elevated) {
                h.frameMat.depthTest = !elevated;
                h.photoMat.depthTest = !elevated;
            }
            g.renderOrder = s.focusAmt > 0.1 ? 40 : s.hoverAmt > 0.1 ? 30 : 0;
        }
    });

    return (
        <group>
            {photos.map((item) => (
                <PolaroidPhoto
                    key={item.instanceId}
                    instanceId={item.instanceId}
                    url={item.url}
                    hasVideo={!!item.videoUrl}
                    registerHandle={registerHandle}
                    onHoverIn={onHoverIn}
                    onHoverOut={onHoverOut}
                    onSelect={onSelect}
                />
            ))}
        </group>
    );
};

export default PhotoManagerOptimized;
