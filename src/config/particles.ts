/**
 * Particle System Configuration
 * 粒子系统配置：尺寸、分布、爆炸消散参数
 */
export const TREE_SHAPE_CONFIG = {
    maxRadius: 6,
    radiusScale: 1.0,
    minRadius: 0.0,
    layers: 6,
    maxRDisplay: 5.5,
} as const;

export const PARTICLE_CONFIG = {
    treeHeight: 14,
    treeBottomY: -5.5,

    rendering: {
        entity: {
            baseSize: 0.4,
            minScale: 0.32,
            maxScale: 0.88,
            tipBoost: 0.18,
            brightness: 0.95,
        },
        ornament: {
            count: {
                normal: 72,
                compact: 32,
            },
            scale: 1.0,
        },
        treeBase: {
            baseSize: 0.45,
        },
    },

    ratios: {
        entity: 0.97,
        magicDust: 0.0,
        treeBase: 0.03,
    },

    minCounts: {
        entity: 1000,
        magicDust: 0,
    },

    // 爆炸消散：所有粒子在 uProgress=1 之前完全消散（不残留树影）
    dissipation: {
        dissipateOnly: false,
        coreLayerRatio: 0.0,
        progressMultiplier: 2.7,
        noiseInfluence: 0.22,
        heightInfluence: 0.35,
        speedVariation: 0.4,
        upForce: 15.0,
        driftAmplitude: 3.2,
        growPeakProgress: 0.3,
        growAmount: 0.3,
        shrinkAmount: 0.85,
        fadeStart: 0.2,
        fadeEnd: 0.88,
    },

    magicDust: {
        spiralTurns: 1.7,
        radiusOffset: 4.9,
        ascentSpeed: 0.16,
        reformDelay: 0.0,
        rotationSpeed: 0.15,
        colors: ['#F5C451', '#FFE7A3', '#E8B84B'],
        minSize: 0.2,
        maxSize: 0.58,
        radiusVariation: 0.2,
        angleVariation: 0.5,
        flickerFreq: 2.4,
    },

    animation: {
        enableBreathing: false,
        breatheFrequency1: 0.6,
        breatheFrequency2: 1.2,
        breatheFrequency3: 0.4,
        breatheAmplitude1: 0.05,
        breatheAmplitude2: 0.03,
        breatheAmplitude3: 0.02,
        swayFrequency: 0.45,
        swayAmplitude: 0.08,
        // 指数阻尼速率（单位：1/秒，exp(-speed * dt)）
        dampingSpeedExplosion: 2.7,
        dampingSpeedReset: 3.1,
        dampingSpeedEntrance: 2.9,
    },

    treeBase: {
        enabled: true,
        centerY: -6.52,
        innerRadius: 0.3,
        outerRadius: 4.7,
        heightSpread: 0.24,
        densityFalloff: 0.6,
    },

    performance: {
        useOptimizedPhotoManager: true,
        enableDebugLogs: false,
        monitorInterval: 5000,
        maxVisiblePerFrame: { normal: 100, compact: 100 },
        maxHidePerFrame: { normal: 100, compact: 100 },
        precomputeConstants: true,
        texture: {
            useOptimizedLoader: true,
            useProgressiveLoading: true,
            enableLOD: true,
            defaultQuality: 'medium' as const,
            preloadQuality: 'preview' as const,
            maxConcurrentLoads: { normal: 6, compact: 3 },
            enableMobileOptimization: true,
        },
        cache: {
            maxMemoryMB: { normal: 512, compact: 256 },
            maxEntries: { normal: 64, compact: 32 },
            evictionBatchSize: 5,
            enableDebugLogs: false,
        },
    },
} as const;
