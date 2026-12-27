/**
 * UsernameTransition - 入场阶段在粒子 "Merry Christmas" 上方柔和浮现专属问候
 * 纯展示组件：只随 landingPhase 变化，不推进任何阶段，不抢占粒子文字焦点
 */
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStore } from '../../store/useStore';

export const UsernameTransition: React.FC = () => {
    const landingPhase = useStore((s) => s.landingPhase);
    const userName = useStore((s) => s.userName);

    const visible = (landingPhase === 'entrance' || landingPhase === 'text') && !!userName;
    const raw = userName || '';
    const displayName = /^[a-z]/.test(raw) ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;

    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    key="welcome-greeting"
                    className="fixed inset-x-0 top-[14%] z-40 flex justify-center pointer-events-none px-4"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.7, ease: 'easeOut' }}
                >
                    <div
                        className="flex items-center gap-3 text-center"
                        style={{
                            fontFamily: "'WDXL Lubrifont SC', 'PingFang SC', sans-serif",
                            color: '#FFE7B8',
                            fontSize: 'clamp(1.15rem, 2.3vw, 1.7rem)',
                            letterSpacing: '0.12em',
                            textShadow: '0 0 24px rgba(245, 196, 81, 0.45), 0 2px 12px rgba(0,0,0,0.6)',
                        }}
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="#F5C451" aria-hidden="true" className="opacity-80">
                            <path d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6L12 1z" />
                        </svg>
                        <span>{displayName} 的圣诞夜</span>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="#F5C451" aria-hidden="true" className="opacity-80">
                            <path d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6L12 1z" />
                        </svg>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default UsernameTransition;
