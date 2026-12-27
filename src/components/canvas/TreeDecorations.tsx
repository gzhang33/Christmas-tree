/**
 * TreeDecorations - 顶部暖金星星与松枝暖光灯串
 * 星顶 2 个 draw call + 灯串 1 个 Points draw call；爆炸消散时平滑隐藏，不触发 React 重渲染。
 */
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { PARTICLE_CONFIG } from '../../config/particles';
import { getTreeRadius } from '../../utils/treeUtils';
import { treeMotion } from '../../utils/treeMotion';
import { useStore } from '../../store/useStore';

const createStarGeometry = (): THREE.ExtrudeGeometry => {
    const shape = new THREE.Shape();
    const outer = 0.92;
    const inner = 0.39;
    for (let i = 0; i < 10; i++) {
        const angle = Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? outer : inner;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.04,
        bevelThickness: 0.04,
    });
    geo.center();
    return geo;
};

const FAIRY_VERT = `
uniform float uTime;
uniform float uPixelRatio;
attribute float aSize;
attribute float aPhase;
attribute vec3 aLightColor;
varying vec3 vColor;
varying float vAlpha;
void main() {
    float twinkle = 0.68 + 0.32 * sin(uTime * 2.3 - aPhase * 6.2831);
    vColor = aLightColor * (1.15 + twinkle * 0.75);
    vAlpha = twinkle;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (520.0 * aSize * uPixelRatio) / -mv.z;
    gl_PointSize = max(gl_PointSize, 1.5);
}
`;

const FAIRY_FRAG = `
uniform sampler2D uMap;
uniform float uOpacity;
varying vec3 vColor;
varying float vAlpha;
void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float a = tex.a * vAlpha * uOpacity;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
}
`;

export const TreeDecorations: React.FC = () => {
    const starGroupRef = useRef<THREE.Group>(null);
    const starMeshRef = useRef<THREE.Mesh>(null);
    const haloMatRef = useRef<THREE.SpriteMaterial>(null);
    const lightsMatRef = useRef<THREE.ShaderMaterial>(null);
    const sparkle = useTexture('/textures/sparkle.png');

    const starGeometry = useMemo(() => createStarGeometry(), []);
    const starMaterial = useMemo(() => new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFC53D').multiplyScalar(1.18),
        toneMapped: false,
    }), []);

    React.useEffect(() => () => {
        starGeometry.dispose();
        starMaterial.dispose();
    }, [starGeometry, starMaterial]);

    const topY = PARTICLE_CONFIG.treeBottomY + PARTICLE_CONFIG.treeHeight;

    const lightsGeometry = useMemo(() => {
        const count = 260;
        const positions = new Float32Array(count * 3);
        const sizes = new Float32Array(count);
        const phases = new Float32Array(count);
        const colors = new Float32Array(count * 3);

        const gold = new THREE.Color('#FFD166');
        const warm = new THREE.Color('#FFB347');
        const red = new THREE.Color('#E84855');
        const cream = new THREE.Color('#FFF1C9');
        const palette = [gold, gold, warm, gold, red, cream];

        let seed = 8811;
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };

        for (let i = 0; i < count; i++) {
            const frac = i / (count - 1);
            const t = 0.04 + frac * 0.93; // 从树底到树顶的连续灯串螺旋
            const yBase = PARTICLE_CONFIG.treeBottomY + t * PARTICLE_CONFIG.treeHeight;
            const coneR = getTreeRadius(t) + Math.sin(yBase * 2.5) * 0.15;
            const turns = 7.5;
            const angle = frac * turns * Math.PI * 2;
            const r = Math.max(0.12, coneR * 1.01 + 0.08);
            // 与树粒子一致的下垂量（droop = distFromTrunk^2 ≈ 1.0）
            const y = yBase - 1.0 + Math.sin(angle * 2.0) * 0.06;

            positions[i * 3] = Math.cos(angle) * r;
            positions[i * 3 + 1] = y;
            positions[i * 3 + 2] = Math.sin(angle) * r;
            sizes[i] = 0.38 + rand() * 0.2;
            phases[i] = frac * 7.5 + rand() * 0.25;

            const c = palette[i % palette.length];
            colors[i * 3] = c.r;
            colors[i * 3 + 1] = c.g;
            colors[i * 3 + 2] = c.b;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
        geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
        geo.setAttribute('aLightColor', new THREE.BufferAttribute(colors, 3));
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 20);
        return geo;
    }, []);

    const fairyUniforms = useMemo(() => ({
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uPixelRatio: { value: 1 },
        uMap: { value: sparkle },
    }), [sparkle]);

    React.useEffect(() => {
        fairyUniforms.uMap.value = sparkle;
    }, [sparkle, fairyUniforms]);

    useFrame((state) => {
        const { landingPhase } = useStore.getState();
        const progress = treeMotion.progress;
        const active = landingPhase === 'morphing' || landingPhase === 'tree';
        // 星星在树接近成形时点亮（progress < 0.25），爆炸开始立刻收起
        const starVis = active ? THREE.MathUtils.clamp(1 - progress / 0.24, 0, 1) : 0;

        if (starGroupRef.current) {
            starGroupRef.current.visible = starVis > 0.01;
            if (starGroupRef.current.visible) {
                const pulse = 1 + Math.sin(state.clock.elapsedTime * 2.1) * 0.04;
                starGroupRef.current.scale.setScalar(starVis * pulse);
            }
        }
        if (starMeshRef.current) {
            starMeshRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.5) * 0.1;
            starMeshRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 0.42) * 0.06;
        }
        if (haloMatRef.current) {
            haloMatRef.current.opacity = starVis * (0.42 + 0.1 * Math.sin(state.clock.elapsedTime * 1.8));
        }
        if (lightsMatRef.current) {
            lightsMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
            lightsMatRef.current.uniforms.uPixelRatio.value = state.gl.getPixelRatio();
            lightsMatRef.current.uniforms.uOpacity.value = starVis * 0.95;
        }
    });

    return (
        <>
            <group ref={starGroupRef} position={[0, topY + 0.22, 0]} visible={false}>
                <mesh ref={starMeshRef} geometry={starGeometry} material={starMaterial} raycast={() => null} />
                <sprite scale={[4.5, 4.5, 1]} raycast={() => null}>
                    <spriteMaterial
                        ref={haloMatRef}
                        map={sparkle}
                        color="#FFCB57"
                        transparent
                        opacity={0.5}
                        depthWrite={false}
                        blending={THREE.AdditiveBlending}
                    />
                </sprite>
            </group>

            <points geometry={lightsGeometry} frustumCulled={false} raycast={() => null}>
                <shaderMaterial
                    ref={lightsMatRef}
                    vertexShader={FAIRY_VERT}
                    fragmentShader={FAIRY_FRAG}
                    uniforms={fairyUniforms}
                    transparent
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                />
            </points>
        </>
    );
};

export default TreeDecorations;
