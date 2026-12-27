/**
 * LandingTitle - 仅保留屏幕阅读器 / SEO 不可见语义标题
 * 可见文字由 3D 粒子 "Merry Christmas" 与 UsernameTransition 渲染，不再推进入场阶段。
 */
import React from 'react';
import { useStore } from '../../store/useStore';

export const LandingTitle: React.FC = () => {
    const userName = useStore((s) => s.userName);
    return (
        <div
            style={{
                position: 'absolute',
                width: 1,
                height: 1,
                padding: 0,
                margin: -1,
                overflow: 'hidden',
                clip: 'rect(0, 0, 0, 0)',
                whiteSpace: 'nowrap',
                border: 0,
            }}
        >
            <h1>Merry Christmas</h1>
            {userName && <h2>{userName}</h2>}
        </div>
    );
};

export default LandingTitle;
