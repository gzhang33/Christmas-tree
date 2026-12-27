/**
 * Photo Configuration
 * 照片海分布与卡片尺寸配置
 */
export const PHOTO_WALL_CONFIG = {
    count: {
        normal: 100,
        compact: 32,
    },
    distribution: {
        radiusMin: 8,
        radiusMax: 14.5,
        polarAngleMin: -0.38,
        polarAngleMax: 0.62,
        frontBias: 0.66,
    },
    dimensions: {
        width: 1.0,
        height: 1.2,
        scaleMin: 0.62,
        scaleMax: 0.96,
        angularPadding: 0.16,
    },
    morphTiming: {
        startDelay: 0.04,
        morphDuration: 1.3,
        staggerDelay: 0.0085,
        fadeOutDuration: 0.45,
    },
} as const;

export interface PhotoPosition {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotation: [number, number, number];
}
