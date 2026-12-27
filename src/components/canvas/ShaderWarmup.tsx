import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';

/**
 * ShaderWarmup - 入场文字阶段提前并行编译场景着色器（不阻塞主线程、不越权调用 gl.render）
 */
export const ShaderWarmup: React.FC = () => {
    const { gl, scene, camera } = useThree();
    const doneRef = useRef(false);

    useEffect(() => {
        if (doneRef.current) return;
        let cancelled = false;
        const raf = requestAnimationFrame(() => {
            if (cancelled) return;
            try {
                if (typeof (gl as any).compileAsync === 'function') {
                    (gl as any).compileAsync(scene, camera).then(() => { doneRef.current = true; }).catch(() => {});
                } else {
                    gl.compile(scene, camera);
                    doneRef.current = true;
                }
            } catch {
                doneRef.current = true;
            }
        });
        return () => {
            cancelled = true;
            cancelAnimationFrame(raf);
        };
    }, [gl, scene, camera]);

    return null;
};
