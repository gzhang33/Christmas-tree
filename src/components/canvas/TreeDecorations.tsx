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
import { getBoughPoint } from '../../fancy/boughGeometry';
import { treeMotion } from '../../utils/treeMotion';
import { useStore } from '../../store/useStore';

const createStarGeometry = (): THREE.ExtrudeGeometry => {
    const shape = new THREE.Shape();
    const outer = 1.04;
    const inner = 0.44;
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
        bevelSize: 0.06,
        bevelThickness: 0.06,
    });
    geo.center();
    return geo;
};


const createStarburstTexture = (): THREE.CanvasTexture => {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d')!;
    const cx = size / 2, cy = size / 2;
    g.globalCompositeOperation = 'lighter';
    // 中心暖金辉光
    const rad = g.createRadialGradient(cx, cy, 0, cx, cy, size * 0.42);
    rad.addColorStop(0, 'rgba(255, 244, 205, 0.95)');
    rad.addColorStop(0.12, 'rgba(255, 210, 110, 0.55)');
    rad.addColorStop(0.35, 'rgba(255, 176, 64, 0.16)');
    rad.addColorStop(1, 'rgba(255, 150, 40, 0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, size, size);

    // 衍射星芒光线（4 长 + 4 斜 + 16 细）
    const drawRay = (angle: number, len: number, width: number, alpha: number) => {
        g.save();
        g.translate(cx, cy);
        g.rotate(angle);
        const grad = g.createLinearGradient(0, 0, len, 0);
        grad.addColorStop(0, `rgba(255, 246, 214, ${alpha})`);
        grad.addColorStop(0.25, `rgba(255, 214, 120, ${alpha * 0.5})`);
        grad.addColorStop(1, 'rgba(255, 190, 80, 0)');
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(0, -width);
        g.lineTo(len, 0);
        g.lineTo(0, width);
        g.closePath();
        g.fill();
        g.restore();
    };
    for (let i = 0; i < 4; i++) drawRay((i * Math.PI) / 2, size * 0.47, 5.2, 0.92);
    for (let i = 0; i < 4; i++) drawRay((i * Math.PI) / 2 + Math.PI / 4, size * 0.31, 3.6, 0.62);
    for (let i = 0; i < 16; i++) drawRay((i * Math.PI) / 8 + 0.19, size * 0.21, 1.5, 0.32);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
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
    float twinkle = 0.62 + 0.26 * sin(uTime * 2.1 - aPhase * 6.2831) + 0.55 * pow(max(0.0, sin(uTime * 1.6 - aPhase * 0.85)), 12.0);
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
    const flareMatRef = useRef<THREE.SpriteMaterial>(null);
    const starburstTex = useMemo(createStarburstTexture, []);
    const lightsMatRef = useRef<THREE.ShaderMaterial>(null);
    const sparkle = useTexture('/textures/sparkle.png');

    const starGeometry = useMemo(() => createStarGeometry(), []);
    const starMaterial = useMemo(() => new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFD45E').multiplyScalar(1.35),
        toneMapped: false,
    }), []);

    React.useEffect(() => () => {
        starGeometry.dispose();
        starMaterial.dispose();
        starburstTex.dispose();
    }, [starGeometry, starMaterial, starburstTex]);

    const topY = PARTICLE_CONFIG.treeBottomY + PARTICLE_CONFIG.treeHeight;

    const lightsGeometry = useMemo(() => {
        const total = 520;
        const positions = new Float32Array(total * 3);
        const sizes = new Float32Array(total);
        const phases = new Float32Array(total);
        const colors = new Float32Array(total * 3);

        const gold = new THREE.Color('#FFD166');
        const warm = new THREE.Color('#FFAA3D');
        const red = new THREE.Color('#E83E50');
        const cream = new THREE.Color('#FFF1C9');
        const palette = [gold, gold, warm, gold, cream, gold, red];

        let seed = 8811;
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };

        for (let i = 0; i < total; i++) {
            const strandB = i >= 360;
            const frac = strandB ? (i - 360) / 159 : i / 359;
            const turns = strandB ? 5.0 : 8.5;
            const t = 0.04 + frac * 0.92;
            const angle = frac * turns * Math.PI * 2 + (strandB ? 2.1 : 0.3);
            const s = strandB ? 0.86 : 0.96;
            const bp = getBoughPoint(t, angle, s);
            // 枝间自然悬垂弧线（真实花彩灯串挂在枝头的垂坠感）
            const swag = Math.abs(Math.sin(frac * turns * Math.PI)) * (strandB ? 0.09 : 0.16);
            const pushR = strandB ? 0.06 : 0.15;

            positions[i * 3] = Math.cos(angle) * (bp.r + pushR);
            positions[i * 3 + 1] = bp.y + 0.06 - swag;
            positions[i * 3 + 2] = Math.sin(angle) * (bp.r + pushR);
            sizes[i] = (strandB ? 0.30 : 0.40) + rand() * 0.24;
            phases[i] = frac * turns;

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

        const t = state.clock.elapsedTime;
        if (starGroupRef.current) {
            const vis = starVis > 0.01;
            starGroupRef.current.visible = false; // 按需求统一下线树顶星星与星芒，仅保留暖金灯串
            if (vis) {
                const pulse = 1 + Math.sin(t * 2.1) * 0.04;
                starGroupRef.current.scale.setScalar(starVis * pulse);
                // 仅在可见时写入子网格旋转与材质，隐藏态零矩阵/材质更新
                if (starMeshRef.current) {
                    starMeshRef.current.rotation.y = Math.sin(t * 0.5) * 0.1;
                    starMeshRef.current.rotation.z = Math.sin(t * 0.42) * 0.06;
                }
                if (haloMatRef.current) {
                    haloMatRef.current.opacity = starVis * (0.40 + 0.1 * Math.sin(t * 1.8));
                }
                if (flareMatRef.current) {
                    flareMatRef.current.opacity = starVis * (0.78 + 0.14 * Math.sin(t * 1.35));
                    flareMatRef.current.rotation = Math.sin(t * 0.16) * 0.22;
                }
                if (lightsMatRef.current) {
                    lightsMatRef.current.uniforms.uTime.value = t;
                    lightsMatRef.current.uniforms.uPixelRatio.value = state.gl.getPixelRatio();
                    lightsMatRef.current.uniforms.uOpacity.value = starVis * 0.95;
                }
            }
        }
    });

    return (
        <>
            <group ref={starGroupRef} position={[0, topY + 0.22, 0]} visible={false}>
                <mesh ref={starMeshRef} geometry={starGeometry} raycast={() => null}>
                    <meshStandardMaterial color="#FFC63A" emissive="#FF9E1B" emissiveIntensity={0.42} metalness={0.85} roughness={0.22} />
                    <pointLight color="#FFC457" intensity={20} distance={16} decay={2} position={[0, -0.5, 0.8]} />
                </mesh>
                <sprite scale={[3.6, 3.6, 1]} raycast={() => null}>
                    <spriteMaterial
                        ref={haloMatRef}
                        map={sparkle}
                        color="#FFCB57"
                        transparent
                        opacity={0.45}
                        depthWrite={false}
                        blending={THREE.AdditiveBlending}
                    />
                </sprite>
                <sprite scale={[9.4, 9.4, 1]} raycast={() => null}>
                    <spriteMaterial
                        ref={flareMatRef}
                        map={starburstTex}
                        color="#FFE2A0"
                        transparent
                        opacity={0.8}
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
