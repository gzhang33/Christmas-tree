import React from 'react';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { POST_PROCESSING_CONFIG } from '../../config';

/**
 * CinematicEffects - 单通道 Bloom（mipmapBlur 柔化）+ Vignette
 * - 移除二次 Bloom 与全屏 ChromaticAberration 色差（减少 2 次全屏 pass 且画面更干净）
 * - 常挂载不切换 EffectComposer，避免黑屏重初始化
 */
export const CinematicEffects: React.FC = () => {
    const { bloom, vignette, composer } = POST_PROCESSING_CONFIG;

    return (
        <EffectComposer multisampling={composer.multisampling}>
            <Bloom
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
