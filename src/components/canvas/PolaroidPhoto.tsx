/**
 * PolaroidPhoto - 纯展示拍立得卡片（自身无 useFrame，所有动画由 PhotoManagerOptimized 单循环驱动）
 *
 * 生命周期安全：
 * - 材质在组件内创建一次，仅卸载时 dispose，切换 url 只换 map 纹理，绝不互相提前归还/释放
 * - 共享 PlaneGeometry 不在实例卸载时 dispose
 * - 常挂载，通过 group.visible 控制显隐，首次爆炸不发生百个对象同时编译/挂载风暴
 */
import React, { useMemo, useRef, useEffect, useCallback } from 'react';
import * as THREE from 'three';
import { useStore } from '../../store/useStore';
import { getVideoTexture, getVideoElement, initVideoSingleton } from '../../utils/videoSingleton';

export interface PolaroidHandle {
    group: THREE.Group;
    frameMat: THREE.MeshBasicMaterial;
    photoMat: THREE.ShaderMaterial;
    imageTex: THREE.Texture;
}

interface CachedTexture {
    tex: THREE.Texture;
    aspect: number | null;
    listeners: Set<() => void>;
}

const textureCache = new Map<string, CachedTexture>();

const makeWarmPlaceholder = (): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 4;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#F6D68B';
    ctx.fillRect(0, 0, 4, 4);
    return c;
};

const getCachedTexture = (url: string): CachedTexture => {
    const hit = textureCache.get(url);
    if (hit) return hit;

    const tex = new THREE.Texture(makeWarmPlaceholder());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;

    const entry: CachedTexture = { tex, aspect: null, listeners: new Set() };
    textureCache.set(url, entry);

    new THREE.TextureLoader().load(
        url,
        (loaded) => {
            const img = loaded.image as HTMLImageElement;
            tex.image = img;
            tex.needsUpdate = true;
            if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
                entry.aspect = img.naturalWidth / img.naturalHeight;
            }
            entry.listeners.forEach(fn => fn());
            loaded.dispose(); // 纹理未上传 GPU，安全释放包装引用；tex.image 共享同一 HTMLImageElement
        },
        undefined,
        () => { /* 单张图加载失败保留暖金占位，不报错 */ }
    );

    return entry;
};

const QUAD_ASPECT = 0.86 / 0.96;

const applyCoverUv = (mat: THREE.ShaderMaterial, aspect: number) => {
    if (!aspect || !Number.isFinite(aspect) || aspect <= 0) return;
    let sx = 1, sy = 1;
    if (aspect > QUAD_ASPECT) sx = QUAD_ASPECT / aspect;
    else sy = aspect / QUAD_ASPECT;
    (mat.uniforms.uUvScale.value as THREE.Vector2).set(sx, sy);
    (mat.uniforms.uUvOffset.value as THREE.Vector2).set((1 - sx) * 0.5, (1 - sy) * 0.5);
};

const frameGeometry = new THREE.PlaneGeometry(1.0, 1.2);
const photoGeometry = new THREE.PlaneGeometry(0.86, 0.96);

const PHOTO_VERT = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PHOTO_FRAG = `
uniform sampler2D map;
uniform float opacity;
uniform float uDevelop;
uniform float uHover;
uniform vec2 uUvScale;
uniform vec2 uUvOffset;
varying vec2 vUv;
void main() {
    vec2 uv = vUv * uUvScale + uUvOffset;
    vec4 tex = texture2D(map, uv);
    // 未显影时是一张温润的暖金光卡，随 uDevelop 渐显真实照片
    vec3 warmCard = mix(vec3(0.96, 0.76, 0.38), vec3(1.0, 0.91, 0.68), vUv.y);
    vec3 col = mix(warmCard, tex.rgb, clamp(uDevelop, 0.0, 1.0));
    col *= 1.0 + uHover * 0.08;
    gl_FragColor = vec4(col, opacity);
}
`;

interface PolaroidPhotoProps {
    instanceId: number;
    url: string;
    hasVideo: boolean;
    registerHandle: (instanceId: number, handle: PolaroidHandle | null) => void;
    onHoverIn: (instanceId: number) => void;
    onHoverOut: (instanceId: number) => void;
    onSelect: (instanceId: number) => void;
}

export const PolaroidPhoto: React.FC<PolaroidPhotoProps> = React.memo(({
    instanceId,
    url,
    hasVideo,
    registerHandle,
    onHoverIn,
    onHoverOut,
    onSelect,
}) => {
    const groupRef = useRef<THREE.Group>(null);
    const cached = useMemo(() => getCachedTexture(url), [url]);

    const { frameMat, photoMat } = useMemo(() => {
        const fm = new THREE.MeshBasicMaterial({
            color: '#FFFBF2',
            transparent: true,
            opacity: 0,
            depthWrite: true,
            toneMapped: false,
        });
        const pm = new THREE.ShaderMaterial({
            vertexShader: PHOTO_VERT,
            fragmentShader: PHOTO_FRAG,
            uniforms: {
                map: { value: cached.tex },
                opacity: { value: 0 },
                uDevelop: { value: 0 },
                uHover: { value: 0 },
                uUvScale: { value: new THREE.Vector2(1, 1) },
                uUvOffset: { value: new THREE.Vector2(0, 0) },
            },
            transparent: true,
            depthWrite: false,
            toneMapped: false,
        } as THREE.ShaderMaterialParameters & { toneMapped?: boolean });
        return { frameMat: fm, photoMat: pm };
    }, [cached]);

    // 材质随 url 变化时更新照片纹理（不销毁重建材质）
    useEffect(() => {
        photoMat.uniforms.map.value = cached.tex;
        applyCoverUv(photoMat, cached.aspect ?? QUAD_ASPECT);
        const onReady = () => {
            // 若当前未在播放视频，恢复照片纹理与比例
            const st = useStore.getState();
            const isVideoHere = st.playingVideoInHover?.instanceId === instanceId ||
                (st.activePhoto?.instanceId === instanceId);
            if (!isVideoHere) photoMat.uniforms.map.value = cached.tex;
            applyCoverUv(photoMat, cached.aspect ?? QUAD_ASPECT);
        };
        cached.listeners.add(onReady);
        return () => { cached.listeners.delete(onReady); };
    }, [cached, photoMat, instanceId]);

    // 视频贴图切换：使用全局唯一 VideoTexture，卸载/关闭时恢复照片纹理并释放监听
    const isVideoActive = useStore((s) =>
        s.playingVideoInHover?.instanceId === instanceId ||
        (hasVideo && s.activePhoto?.instanceId === instanceId)
    );
    const videoUrl = useStore((s) =>
        s.playingVideoInHover?.instanceId === instanceId ? s.playingVideoInHover.videoUrl : undefined
    );

    useEffect(() => {
        if (!isVideoActive) {
            photoMat.uniforms.map.value = cached.tex;
            applyCoverUv(photoMat, cached.aspect ?? QUAD_ASPECT);
            return;
        }
        initVideoSingleton();
        const vt = getVideoTexture();
        if (!vt) return;
        photoMat.uniforms.map.value = vt;
        const ve = getVideoElement();
        const syncVideoAspect = () => {
            if (ve && ve.videoWidth > 0 && ve.videoHeight > 0) {
                applyCoverUv(photoMat, ve.videoWidth / ve.videoHeight);
            }
        };
        syncVideoAspect();
        ve?.addEventListener('loadedmetadata', syncVideoAspect);
        return () => {
            ve?.removeEventListener('loadedmetadata', syncVideoAspect);
            photoMat.uniforms.map.value = cached.tex;
            applyCoverUv(photoMat, cached.aspect ?? QUAD_ASPECT);
        };
    }, [isVideoActive, videoUrl, photoMat, cached]);

    // 仅卸载时释放本实例材质（共享 geometry 不释放）
    useEffect(() => {
        return () => {
            frameMat.dispose();
            photoMat.dispose();
        };
    }, [frameMat, photoMat]);

    // 注册句柄供管理器单循环驱动
    useEffect(() => {
        if (!groupRef.current) return;
        const group = groupRef.current;
        group.userData.interactive = false;
        registerHandle(instanceId, { group, frameMat, photoMat, imageTex: cached.tex });
        return () => registerHandle(instanceId, null);
    }, [instanceId, frameMat, photoMat, cached, registerHandle]);

    const isInteractive = useCallback(() => {
        const g = groupRef.current;
        return !!(g && g.visible && g.userData.interactive === true);
    }, []);

    return (
        <group
            ref={groupRef}
            visible={false}
            onPointerOver={(e) => {
                if (!isInteractive()) return;
                e.stopPropagation();
                onHoverIn(instanceId);
            }}
            onPointerOut={() => {
                if (!isInteractive()) return;
                onHoverOut(instanceId);
            }}
            onClick={(e) => {
                if (!isInteractive()) return;
                e.stopPropagation();
                onSelect(instanceId);
            }}
        >
            <mesh geometry={frameGeometry} material={frameMat} position={[0, 0, -0.004]} />
            <mesh geometry={photoGeometry} material={photoMat} position={[0, 0.06, 0]} />
        </group>
    );
});

export default PolaroidPhoto;
