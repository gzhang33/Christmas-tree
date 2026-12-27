import { ASSET_CONFIG } from './assets';

/**
 * Scatter Text Configuration
 * 圣诞祝福漂浮字（本地化 WOFF 字体，纯中文短语，不触发 emoji/CDN 字体解析）
 */
export const SCATTER_BLESSINGS = [
    '圣诞快乐',
    '平安喜乐',
    '万事顺意',
    '岁岁平安',
    '心想事成',
    '福气满满',
    '好运常伴',
    '冬日温暖',
    '星光璀璨',
    '灯火可亲',
    '瑞雪兆丰年',
    '金辉闪耀',
    '与爱同行',
    '新岁无忧',
    '欢喜顺遂',
] as const;

export const SCATTER_CONFIG = {
    twoDimensional: {
        instanceCount: 14,
        positionRange: { xMin: 10, xMax: 90, yMin: 15, yMax: 85 },
        animation: { staggerDelay: 0.1, fadeInDuration: 0.6, floatDuration: 4.0 },
        drift: { xRange: [-60, 60], yRange: [-45, 45] },
        font: {
            family: "'WDXL Lubrifont SC', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif",
            sizeRange: [16, 24],
        },
        colors: [
            'rgba(245, 196, 81, 0.85)',
            'rgba(255, 231, 163, 0.82)',
            'rgba(255, 243, 214, 0.78)',
        ],
    },

    threeDimensional: {
        instanceCount: 14,
        positionRange: {
            xMin: -20,
            xMax: 20,
            yMin: 5,
            yMax: 17,
            zMin: -12,
            zMax: 6,
        },
        animation: {
            staggerDelay: 0.05,
            fadeInDuration: 0.9,
            driftSpeed: 0.22,
        },
        font: {
            size: 0.92,
            sizeVariance: 0.2,
            url: ASSET_CONFIG.fonts.chinese,
        },
        colors: [
            '#F5C451',
            '#FFE39A',
            '#FFF3D6',
            '#F6B93B',
        ],
        mobile: {
            entranceDelay: 120,
            enableFontPrewarm: false,
        },
    },
} as const;
