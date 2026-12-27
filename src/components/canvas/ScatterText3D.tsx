/**
 * ScatterText3D - 爆炸照片海背后的暖金中文祝福字
 * 按当前屏幕宽高比计算视锥半宽/半高，均布在外环椭圆上并置于照片后方 (z = -7.5)，
 * 不超出屏幕边缘、彼此不重叠、营造前后景深。仅首次爆炸挂载一次 Text 图集后复用。
 */
import React, { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { useStore } from '../../store/useStore';
import { SCATTER_CONFIG } from '../../config';
import { SCATTER_BLESSINGS } from '../../config/scatter';

const CONFIG = SCATTER_CONFIG.threeDimensional;

interface ScatterItem {
    id: number;
    text: string;
    x: number;
    y: number;
    z: number;
    fontSize: number;
    color: string;
}

export const ScatterText3D: React.FC = () => {
    const isExploded = useStore((s) => s.isExploded);
    const landingPhase = useStore((s) => s.landingPhase);
    const { size } = useThree();

    const aspect = size.width > 0 && size.height > 0 ? size.width / size.height : 1.6;
    const isNarrow = aspect < 1.0;
    const count = isNarrow ? 6 : 10;

    const items: ScatterItem[] = useMemo(() => {
        const zPlane = -7.5;
        const camZ = isNarrow ? 36 : 31.5;
        const dist = camZ - zPlane;
        const halfH = dist * Math.tan(THREE.MathUtils.degToRad(21));
        const halfW = halfH * Math.max(0.35, aspect);

        let seed = 1225 + (isNarrow ? 7 : 0);
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };

        const list: ScatterItem[] = [];
        for (let i = 0; i < count; i++) {
            // 均匀错开角度，避开正上方顶部按钮与正下方提示胶囊
            const angle = (i / count) * Math.PI * 2 + (isNarrow ? 0.45 : 0.22) + (rand() - 0.5) * 0.14;
            const rx = halfW * (isNarrow ? 0.36 : 0.52);
            const ry = halfH * 0.64;
            const x = Math.cos(angle) * rx;
            const y = Math.sin(angle) * ry - 0.4;
            const fontSize = (isNarrow ? 0.5 : 0.8) * (0.92 + rand() * 0.18);
            const color = CONFIG.colors[i % CONFIG.colors.length];
            list.push({
                id: i,
                text: SCATTER_BLESSINGS[(i * 3) % SCATTER_BLESSINGS.length],
                x,
                y,
                z: zPlane + (rand() - 0.5) * 1.2,
                fontSize,
                color,
            });
        }
        return list;
    }, [count, isNarrow, aspect]);

    const hasExplodedOnceRef = useRef(false);
    if (isExploded && landingPhase === 'tree' && !hasExplodedOnceRef.current) {
        hasExplodedOnceRef.current = true;
    }

    const groupRefs = useRef<Array<THREE.Group | null>>([]);
    const matRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
    const rootGroupRef = useRef<THREE.Group>(null);
    const progressRef = useRef(0);

    useFrame((state, delta) => {
        const st = useStore.getState();
        const active = st.isExploded && st.landingPhase === 'tree';
        const target = active ? 1 : 0;
        progressRef.current += (target - progressRef.current) * (1 - Math.exp(-(active ? 4.5 : 6) * delta));

        if (rootGroupRef.current) {
            rootGroupRef.current.visible = progressRef.current > 0.01;
            if (!rootGroupRef.current.visible) return;
        }

        const time = state.clock.elapsedTime;
        const pGlobal = progressRef.current;

        for (let i = 0; i < items.length; i++) {
            const g = groupRefs.current[i];
            const m = matRefs.current[i];
            if (!g || !m) continue;
            const it = items[i];

            const local = THREE.MathUtils.clamp((pGlobal - i * 0.03) / 0.85, 0, 1);
            const eased = 1 - Math.pow(1 - local, 3);
            m.opacity = eased * 0.55;

            const x = it.x * (0.85 + 0.15 * eased);
            const y = it.y * (0.85 + 0.15 * eased) + Math.sin(time * 0.45 + i * 1.7) * 0.22;
            g.position.set(x, y, it.z);
            g.quaternion.copy(state.camera.quaternion);
        }
    });

    if (!hasExplodedOnceRef.current) return null;

    return (
        <group ref={rootGroupRef} visible={false} raycast={() => null}>
            {items.map((it) => (
                <group key={it.id} ref={(el) => { groupRefs.current[it.id] = el; }}>
                    <Text
                        font={CONFIG.font.url}
                        fontSize={it.fontSize}
                        color={it.color}
                        anchorX="center"
                        anchorY="middle"
                        characters={SCATTER_BLESSINGS.join('')}
                        raycast={() => null}
                    >
                        {it.text}
                        <meshBasicMaterial
                            ref={(el) => { matRefs.current[it.id] = el; }}
                            transparent
                            opacity={0}
                            depthWrite={false}
                            side={THREE.DoubleSide}
                            toneMapped={false}
                        />
                    </Text>
                </group>
            ))}
        </group>
    );
};

export default ScatterText3D;
