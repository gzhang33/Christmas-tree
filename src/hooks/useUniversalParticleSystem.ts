/**
 * useUniversalParticleSystem Hook
 * 采样本地自托管 "Mountains of Christmas" 字体生成文字粒子，并为其分配树外光环螺旋参数。
 */
import { useMemo, useRef, useState, useEffect } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { LANDING_CONFIG } from '../config/landing';
import { PARTICLE_CONFIG } from '../config/particles';
import { getResponsiveValue } from '../utils/responsiveUtils';

interface TextParticleData {
    positions: Float32Array;
    spiralT: Float32Array;
    randoms: Float32Array;
    count: number;
}

interface UniversalParticleSystemConfig {
    title: string | readonly string[];
    username?: string;
    dustColors?: readonly string[];
    lineSpacing?: number;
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

function generateTextParticles(
    text: string,
    fontSize: number,
    fontFamily: string,
    density: number,
    worldWidth: number,
    yOffset: number,
    rand: () => number
): TextParticleData {
    const canvas = new OffscreenCanvas(1024, 256);
    const ctx = canvas.getContext('2d');
    if (!ctx) return { positions: new Float32Array(0), spiralT: new Float32Array(0), randoms: new Float32Array(0), count: 0 };

    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    const metrics = ctx.measureText(text);
    const textWidth = Math.max(1, metrics.width);
    const canvasWidth = Math.ceil(textWidth + 24);
    const canvasHeight = Math.ceil(fontSize * 1.3 + 20);
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'white';
    ctx.fillText(text, canvasWidth / 2, canvasHeight / 2);

    const pixels = ctx.getImageData(0, 0, canvasWidth, canvasHeight).data;
    let particleCount = 0;
    for (let y = 0; y < canvasHeight; y += density) {
        for (let x = 0; x < canvasWidth; x += density) {
            if (pixels[(y * canvasWidth + x) * 4 + 3] > 128) particleCount++;
        }
    }

    const positions = new Float32Array(particleCount * 3);
    const spiralT = new Float32Array(particleCount);
    const randoms = new Float32Array(particleCount);
    const scale = worldWidth / canvasWidth;

    let idx = 0;
    for (let y = 0; y < canvasHeight; y += density) {
        for (let x = 0; x < canvasWidth; x += density) {
            if (pixels[(y * canvasWidth + x) * 4 + 3] > 128) {
                positions[idx * 3] = ((x / canvasWidth) - 0.5) * worldWidth;
                positions[idx * 3 + 1] = ((0.5 - y / canvasHeight) * canvasHeight * scale) + yOffset;
                positions[idx * 3 + 2] = 0;
                spiralT[idx] = rand();
                randoms[idx] = rand();
                idx++;
            }
        }
    }
    return { positions, spiralT, randoms, count: particleCount };
}

function generateMultilineTextParticles(
    lines: string[],
    fontSize: number,
    fontFamily: string,
    density: number,
    worldWidth: number,
    yOffset: number,
    lineSpacing: number,
    rand: () => number
): TextParticleData {
    if (lines.length === 0) {
        return { positions: new Float32Array(0), spiralT: new Float32Array(0), randoms: new Float32Array(0), count: 0 };
    }

    const tempCanvas = new OffscreenCanvas(1024, 256);
    const tempCtx = tempCanvas.getContext('2d')!;
    tempCtx.font = `700 ${fontSize}px ${fontFamily}`;
    const lineMetrics = lines.map(line => ({
        text: line,
        width: Math.ceil(Math.max(1, tempCtx.measureText(line).width) + 24),
        height: Math.ceil(fontSize * 1.25 + 16),
    }));

    const maxLineWidth = Math.max(...lineMetrics.map(m => m.width));
    const pixelToWorldScale = worldWidth / maxLineWidth;
    const worldLineSpacing = fontSize * 1.25 * pixelToWorldScale * lineSpacing;
    const topY = yOffset + ((lines.length - 1) * worldLineSpacing) / 2;

    const cache: Array<{ pixels: Uint8ClampedArray; width: number; height: number; worldW: number; worldY: number }> = [];
    let total = 0;
    lineMetrics.forEach((m, i) => {
        const c = new OffscreenCanvas(m.width, m.height);
        const ctx = c.getContext('2d')!;
        ctx.font = `700 ${fontSize}px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'white';
        ctx.fillText(m.text, m.width / 2, m.height / 2);
        const img = ctx.getImageData(0, 0, m.width, m.height);
        for (let y = 0; y < m.height; y += density) {
            for (let x = 0; x < m.width; x += density) {
                if (img.data[(y * m.width + x) * 4 + 3] > 128) total++;
            }
        }
        cache.push({
            pixels: img.data,
            width: m.width,
            height: m.height,
            worldW: m.width * pixelToWorldScale,
            worldY: topY - i * worldLineSpacing,
        });
    });

    const positions = new Float32Array(total * 3);
    const spiralT = new Float32Array(total);
    const randoms = new Float32Array(total);
    let idx = 0;
    for (const line of cache) {
        for (let y = 0; y < line.height; y += density) {
            for (let x = 0; x < line.width; x += density) {
                if (line.pixels[(y * line.width + x) * 4 + 3] > 128) {
                    positions[idx * 3] = ((x / line.width) - 0.5) * line.worldW;
                    positions[idx * 3 + 1] = line.worldY + (0.5 - y / line.height) * (line.height * pixelToWorldScale);
                    positions[idx * 3 + 2] = 0;
                    spiralT[idx] = rand();
                    randoms[idx] = rand();
                    idx++;
                }
            }
        }
    }
    return { positions, spiralT, randoms, count: total };
}

export function useUniversalParticleSystem({
    title,
    dustColors = PARTICLE_CONFIG.magicDust.colors,
}: UniversalParticleSystemConfig) {
    const { viewport } = useThree();
    const [fontsReady, setFontsReady] = useState(false);

    // 预加载本地 700 字重字体完成后再采样，避免退回系统默认字体
    useEffect(() => {
        let alive = true;
        const loadPromises = [
            document.fonts.load('700 110px "Mountains of Christmas"'),
            document.fonts.load('400 110px "Mountains of Christmas"'),
        ];
        Promise.all(loadPromises)
            .catch(() => {})
            .finally(() => { if (alive) setFontsReady(true); });
        return () => { alive = false; };
    }, []);

    const isCompact = typeof window !== 'undefined' && window.innerWidth < 768;
    // 光环尘埃独立预算：不随树粒子滑块改变数量，避免拖动滑块触发 UPCS 重建
    const dustBudget = isCompact ? 1800 : 3000;

    const config = LANDING_CONFIG.textParticle;
    const density = getResponsiveValue(config.density);
    const baseWorldWidth = getResponsiveValue(config.layout.worldWidth);
    const titleY = getResponsiveValue(config.layout.titleY);

    const cachedWorldWidthRef = useRef<number>(-1);
    if (cachedWorldWidthRef.current < 0 && viewport.width > 0) {
        cachedWorldWidthRef.current = Math.round(Math.min(baseWorldWidth, viewport.width * 0.88) * 10) / 10;
    }
    const worldWidth = cachedWorldWidthRef.current > 0 ? cachedWorldWidthRef.current : baseWorldWidth;

    const titleKey = typeof title === 'string' ? title : title.join('|');

    const attributes = useMemo(() => {
        const fontFamily = config.typography.titleFont;
        const fontSize = config.typography.samplingFontSize;
        const lineSpacing = config.text.lineSpacing;
        const rand = mulberry32(20261225);

        const titleData = typeof title === 'string'
            ? generateTextParticles(title, fontSize, fontFamily, density, worldWidth, titleY, rand)
            : generateMultilineTextParticles([...title], fontSize, fontFamily, density, worldWidth, titleY, lineSpacing, rand);

        const textParticleCount = titleData.count;
        const totalCount = Math.max(textParticleCount, dustBudget);

        const allPositions = new Float32Array(totalCount * 3);
        const allSpiralT = new Float32Array(totalCount);
        const allRandoms = new Float32Array(totalCount);
        const allTypes = new Float32Array(totalCount);

        allPositions.set(titleData.positions, 0);
        allSpiralT.set(titleData.spiralT, 0);
        allRandoms.set(titleData.randoms, 0);
        for (let i = 0; i < textParticleCount; i++) allTypes[i] = 1.0;

        for (let i = textParticleCount; i < totalCount; i++) {
            // 额外光环粒子初始藏于文字云团附近，PH_VISIBLE 阶段 aIsText=0 自动隐藏
            allPositions[i * 3] = (rand() - 0.5) * 18;
            allPositions[i * 3 + 1] = titleY + (rand() - 0.5) * 8;
            allPositions[i * 3 + 2] = (rand() - 0.5) * 6;
            allSpiralT[i] = (i - textParticleCount) / Math.max(1, totalCount - textParticleCount);
            allRandoms[i] = rand();
            allTypes[i] = 0.0;
        }

        const colors = new Float32Array(totalCount * 3);
        const sizes = new Float32Array(totalCount);
        const flickerPhases = new Float32Array(totalCount);
        const baseC = new THREE.Color(dustColors[1] || dustColors[0] || '#F5C451');
        const minSize = PARTICLE_CONFIG.magicDust.minSize;
        const maxSize = PARTICLE_CONFIG.magicDust.maxSize;
        for (let i = 0; i < totalCount; i++) {
            colors[i * 3] = baseC.r;
            colors[i * 3 + 1] = baseC.g;
            colors[i * 3 + 2] = baseC.b;
            sizes[i] = minSize + rand() * (maxSize - minSize);
            flickerPhases[i] = rand() * Math.PI * 2;
        }

        return {
            positions: allPositions,
            spiralT: allSpiralT,
            randoms: allRandoms,
            colors,
            sizes,
            flickerPhases,
            types: allTypes,
            count: totalCount,
            textParticleCount,
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [titleKey, density, worldWidth, titleY, dustBudget, fontsReady]);

    return attributes;
}

export type UniversalParticleAttributes = ReturnType<typeof useUniversalParticleSystem>;
