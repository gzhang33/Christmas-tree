import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { POST_PROCESSING_CONFIG } from '../../config';
import { fancyRuntime } from '../../fancy/runtime';

export const CinematicEffects: React.FC = () => {
    const { bloom, vignette, composer } = POST_PROCESSING_CONFIG;
    const bloomRef = useRef<{ intensity: number } | null>(null);

    useFrame((_, delta) => {
        if (!bloomRef.current) return;
        const dt = Math.min(delta, 0.05);
        const k = 1 - Math.exp(-4 * dt);
        bloomRef.current.intensity += (fancyRuntime.bloomIntensity - bloomRef.current.intensity) * k;
    });

    return (
        <EffectComposer multisampling={composer.multisampling}>
            <Bloom
                ref={bloomRef as never}
                luminanceThreshold={bloom.primary.luminanceThreshold}
                luminanceSmoothing={bloom.primary.luminanceSmoothing}
                mipmapBlur={bloom.primary.mipmapBlur}
                intensity={bloom.primary.intensity}
                radius={bloom.primary.radius}
            />
            <Vignette
                offset={vignette.offset}
                darkness={vignette.darkness}
                blendFunction={BlendFunction.NORMAL}
            />
        </EffectComposer>
    );
};

export default CinematicEffects;
