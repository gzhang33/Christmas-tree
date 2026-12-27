/**
 * Landing Page Configuration
 * 落地页粒子文字与动画配置
 */
export const LANDING_CONFIG = {
    colors: {
        title: ['#F5C451', '#FFE7A3', '#22A06B', '#C92A35'],
        username: ['#F5C451', '#FFE7A3', '#FFF3D6'],
    },

    title: {
        breakpoints: {
            mobile: 768,
        },
    },

    textParticle: {
        text: {
            normal: 'Merry Christmas',
            compact: 'Merry Christmas',
            lineSpacing: 1.08,
        },
        typography: {
            titleFont: "'Mountains of Christmas', 'Saira Stencil One', sans-serif",
            usernameFont: "'Great Vibes', cursive",
            samplingFontSize: 110,
            usernameScale: 0.42,
        },
        density: {
            normal: 2,
            compact: 3,
        },
        baseSize: {
            normal: 0.42,
            compact: 0.62,
        },
        animation: {
            formDuration: {
                normal: 1.35,
                compact: 1.15,
            },
            displayDuration: 2.5,
            disperseDuration: 1.5,
            reformDuration: 1.6,
        },
        disperse: {
            upwardForce: 4.0,
            driftAmplitude: 2.2,
            noiseScale: 0.45,
            fadeStart: 0.3,
            fadeEnd: 0.85,
        },
        colors: {
            title: { r: 245, g: 196, b: 81 },
            username: { r: 255, g: 243, b: 214 },
        },
        layout: {
            worldWidth: {
                normal: 16.5,
                compact: 13.5,
            },
            titleY: {
                normal: 4.6,
                compact: 5.4,
            },
            usernameY: {
                normal: 1.2,
                compact: 1.2,
            },
            zOffset: 0,
        },
    },
} as const;
