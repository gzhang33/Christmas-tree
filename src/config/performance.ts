/**
 * Performance & Camera & Scene Configuration
 * 性能、相机、场景与后期处理集中配置
 */

export const RESPONSIVE_BREAKPOINTS = {
    mobile: 768,
} as const;

export const PERFORMANCE_CONFIG = {
    particles: {
        defaultCount: {
            normal: 160000,
            compact: 80000,
        },
    },
    landing: {
        particleGenerationDensity: {
            normal: 2,
            compact: 3,
        },
    },
    camera: {
        driftSpeed: 0.15,
        idleThreshold: 2000,
        minDistance: 12,
    },
} as const;

export const CAMERA_CONFIG = {
    default: {
        position: {
            normal: [0, 1.4, 31.5] as readonly [number, number, number],
            compact: [0, 1.4, 36] as readonly [number, number, number],
        },
        lookAt: [0, -0.2, 0] as const,
        fov: 42,
    },
    photoView: {
        distance: 3.8,
        dampingSpeed: 4,
    },
    transition: {
        returnDampingSpeed: 3,
        returnAnimationDuration: 1.2,
        resetAnimationDuration: 1100,
    },
    limits: {
        maxDistance: 56.0,
        maxZPosition: 56.0,
    },
    explosionAnimation: {
        enabled: false,
        zoomOutDistance: 6.0,
        rotationAngle: Math.PI / 4,
        duration: 2.0,
        dampingSpeed: 2.0,
        rotationAxis: 'y' as const,
    },
    hoverVideo: {
        cameraDistance: 6.0,
        cameraHeightOffset: 0.5,
        transitionSpeed: 3.0,
    },
} as const;

export const SCENE_CONFIG = {
    orbitControls: {
        enablePan: false,
        minDistance: 11,
        autoRotateSpeed: 0.45,
        enableZoom: true,
        maxPolarAngle: Math.PI / 2 - 0.04,
        minPolarAngle: Math.PI * 0.16,
    },
    lighting: {
        ambient: {
            intensity: 0.85,
            color: '#DCE8FF',
        },
        mainSpot: {
            position: [8, 18, 12] as const,
            intensity: 1.4,
            color: '#FFE8C2',
            angle: 0.75,
            penumbra: 1,
            decay: 1.2,
            distance: 80,
        },
        fillSpot: {
            position: [-10, 10, 8] as const,
            intensity: 0.9,
            color: '#BFD9FF',
            angle: 0.7,
            penumbra: 1,
            decay: 1.2,
            distance: 70,
        },
        dimming: {
            targetFactorHovered: 0.35,
            targetFactorNormal: 1.0,
            lerpSpeed: 3.0,
        },
    },
    environment: {
        preset: 'city' as const,
        stars: {
            radius: 95,
            depth: 40,
            count: 2200,
            factor: 2.4,
            saturation: 0,
            fade: true,
            speed: 0.18,
        },
    },
    floor: {
        position: [0, -6.6, 0] as const,
        radius: 28,
        segments: 64,
        material: {
            color: '#0B1424',
            metalness: 0.35,
            roughness: 0.55,
            envMapIntensity: 0.4,
        },
    },
} as const;

export const POST_PROCESSING_CONFIG = {
    bloom: {
        primary: {
            luminanceThreshold: 0.74,
            luminanceSmoothing: 0.32,
            intensity: 0.44,
            radius: 0.55,
            mipmapBlur: true,
        },
        secondary: {
            luminanceThreshold: 0.92,
            luminanceSmoothing: 0.4,
            intensity: 0.3,
            radius: 0.35,
            mipmapBlur: true,
        },
    },
    vignette: {
        offset: 0.25,
        darkness: 0.55,
    },
    chromaticAberration: {
        normal: 0.00015,
        exploded: 0.00015,
        offset: {
            x: 0.00015,
            y: 0.00015,
        },
        radialModulation: false,
        modulationOffset: 0,
    },
    composer: {
        multisampling: 0,
    },
} as const;
