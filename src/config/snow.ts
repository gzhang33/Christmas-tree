/**
 * 雪花效果配置（干净柔和的真实雪片，不触发泛光、不贴脸糊屏）
 */
export const SNOW_CONFIG = {
    texture: {
        canvasSize: 128,
        lineWidth: 5,
        lineCap: 'round' as CanvasLineCap,
        shadowBlur: 3,
        shadowColor: 'white',
        strokeColor: 'rgba(255,255,255,0.95)',
        centerX: 64,
        centerY: 64,
        radius: 44,
        branches: 6,
        branchSize: 12,
        innerVBranchPosition: 0.4,
        innerVBranchExtend: 0.6,
        outerVBranchPosition: 0.7,
        outerVBranchExtend: 0.88,
        outerVBranchScale: 0.8,
    },

    particles: {
        spawnArea: {
            width: 68,
            height: 30,
            depth: 40,
        },
        velocity: {
            min: 0.018,
            max: 0.042,
        },
        rotation: {
            speedRange: 0.025,
        },
        sway: {
            xRange: 0.012,
            zRange: 0.012,
            frequencyMin: 0.8,
            frequencyMax: 2.0,
        },
        scale: {
            min: 0.075,
            max: 0.21,
        },
    },

    animation: {
        wind: {
            baseForce: 0.03,
            timeModulation: 0.4,
            xFrequency: 0.8,
            xAmplitude: 0.008,
            zScale: 0.2,
            respawnOffset: 6,
        },
        reset: {
            yThreshold: -9.5,
            respawnYMin: 13,
            respawnYMax: 20,
        },
        sway: {
            frequencyScale: 0.8,
        },
    },

    material: {
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        side: 2,
        blending: 1, // THREE.NormalBlending：雪片柔白发光边缘自然，不叠加成光斑
    },

    geometry: {
        planeWidth: 1,
        planeHeight: 1,
    },
} as const;

export const SNOW_DEFAULTS = {
    count: 900,
    speed: 1.0,
    wind: 0.5,
} as const;
