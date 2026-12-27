/**
 * GiftBoxes Component
 * 树下 3D 礼盒：使用本地优化后的 GLB，入场随树成形浮现，爆炸时随之收起。
 */
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useStore } from '../../store/useStore';
import { GIFT_MODELS, GIFT_BOX_CONFIGS, GIFT_FLOOR_Y } from '../../config/giftBoxes';
import { treeMotion } from '../../utils/treeMotion';

interface PreparedGift {
    object: THREE.Object3D;
    position: [number, number, number];
    rotationY: number;
}

const PreparedGiftMesh: React.FC<{ item: PreparedGift }> = React.memo(({ item }) => {
    return <primitive object={item.object} position={item.position} rotation={[0, item.rotationY, 0]} />;
});
PreparedGiftMesh.displayName = 'PreparedGiftMesh';

export const GiftBoxes: React.FC = () => {
    const groupRef = useRef<THREE.Group>(null);
    const giftGltfs = useGLTF(GIFT_MODELS);
    const isExploded = useStore((s) => s.isExploded);
    const isExplodedRef = useRef(isExploded);
    isExplodedRef.current = isExploded;

    const gltfArray = useMemo(() => (Array.isArray(giftGltfs) ? giftGltfs : [giftGltfs]), [giftGltfs]);

    // 准备模型：每个模型独立 clone 材质/组，归一化到底面中心为原点
    const preparedGifts = useMemo<PreparedGift[]>(() => {
        return GIFT_BOX_CONFIGS.map((cfg): PreparedGift | null => {
            const src = gltfArray[cfg.modelIndex % gltfArray.length];
            if (!src?.scene) return null;
            const clone = src.scene.clone(true);

            // 共享几何体，仅克隆并固定材质为不透明（避免透明排序闪烁）
            const matMap = new Map<string, THREE.Material>();
            clone.traverse((child) => {
                const mesh = child as THREE.Mesh;
                if (!mesh.isMesh) return;
                const convert = (m: THREE.Material) => {
                    const existing = matMap.get(m.uuid);
                    if (existing) return existing;
                    const c = m.clone();
                    c.transparent = false;
                    c.opacity = 1;
                    c.needsUpdate = true;
                    matMap.set(m.uuid, c);
                    return c;
                };
                mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
            });

            const box = new THREE.Box3().setFromObject(clone);
            const size = new THREE.Vector3();
            box.getSize(size);
            const sx = size.x > 0.001 ? cfg.w / size.x : 1;
            const sy = size.y > 0.001 ? cfg.h / size.y : 1;
            const sz = size.z > 0.001 ? cfg.w / size.z : 1;
            clone.scale.set(sx, sy, sz);

            const box2 = new THREE.Box3().setFromObject(clone);
            const center = new THREE.Vector3();
            box2.getCenter(center);
            // 将模型的底面中心平移到父节点原点
            clone.position.x -= center.x;
            clone.position.z -= center.z;
            clone.position.y -= box2.min.y;

            const wrapper = new THREE.Group();
            wrapper.add(clone);
            return {
                object: wrapper as THREE.Group,
                position: [cfg.x, 0, cfg.z] as [number, number, number],
                rotationY: cfg.rotation,
            };
        }).filter((g): g is PreparedGift => g !== null);
    }, [gltfArray]);

    // 单循环控制整体缩放与可见性：仅在树态出现，爆炸时收起，不触发 React 重渲染
    useFrame(() => {
        const g = groupRef.current;
        if (!g) return;
        const { landingPhase } = useStore.getState();
        const activeInPhase = landingPhase === 'morphing' || landingPhase === 'tree';
        // progress = 0 表示树完全成形；progress 越大越靠近爆炸消散态
        const treePresence = activeInPhase ? THREE.MathUtils.clamp(1 - treeMotion.progress * 1.9, 0, 1) : 0;
        const targetScale = activeInPhase && !isExplodedRef.current
            ? THREE.MathUtils.smoothstep(treePresence, 0, 1)
            : THREE.MathUtils.smoothstep(treePresence, 0, 1);
        g.visible = targetScale > 0.015;
        if (g.visible) {
            const s = targetScale;
            g.scale.set(s, s, s);
            g.position.y = GIFT_FLOOR_Y - 0.01;
        }
    });

    if (preparedGifts.length === 0) return null;

    return (
        <group ref={groupRef} position={[0, GIFT_FLOOR_Y, 0]} visible={false} raycast={() => null}>
            {preparedGifts.map((item, i) => (
                <PreparedGiftMesh key={i} item={item} />
            ))}
        </group>
    );
};

export default GiftBoxes;
