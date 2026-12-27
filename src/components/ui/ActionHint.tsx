import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { INTERACTION_CONFIG } from '../../config';

interface ActionHintProps {
    isVisible: boolean;
    text: string;
    subText?: string;
    position?: 'bottom-left' | 'bottom-right' | 'bottom-center';
    onClick?: () => void;
    onDoubleClick?: () => void;
}

const bodyFont = "'WDXL Lubrifont SC', 'PingFang SC', 'Microsoft YaHei', sans-serif";

export const ActionHint: React.FC<ActionHintProps> = ({
    isVisible,
    text,
    subText,
    position = 'bottom-center',
    onClick,
    onDoubleClick,
}) => {
    const { animation } = INTERACTION_CONFIG.clickPrompt;

    const positionStyle: React.CSSProperties = {
        bottom: 'max(22px, calc(env(safe-area-inset-bottom, 0px) + 18px))',
        ...(position === 'bottom-center'
            ? { left: 0, right: 0, display: 'flex', justifyContent: 'center' }
            : position === 'bottom-left'
                ? { left: 24 }
                : { right: 24 }),
    };

    const isInteractive = !!(onClick || onDoubleClick);

    return (
        <div className={`fixed z-50 pointer-events-none ${position === 'bottom-center' ? 'px-3' : ''}`} style={positionStyle}>
            <AnimatePresence>
                {isVisible && (
                    <motion.div
                        className={`${isInteractive ? 'pointer-events-auto cursor-pointer' : ''} select-none`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 6 }}
                        transition={{ duration: animation.fadeDuration || 0.35, ease: 'easeOut' }}
                        onClick={onClick}
                        onDoubleClick={onDoubleClick}
                    >
                        <div className="rounded-full border border-[#F5C451]/30 bg-[#0A1526]/78 px-4 py-2 shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-md transition-colors duration-200 hover:border-[#F5C451]/55">
                            <div className="flex flex-col items-center gap-0.5 text-center whitespace-nowrap">
                                <p className="text-[13px] sm:text-sm text-[#FFF3D6] tracking-wider" style={{ fontFamily: bodyFont }}>
                                    {text}
                                </p>
                                {subText && (
                                    <p className="text-[11px] text-[#F5C451]/80 tracking-wide" style={{ fontFamily: bodyFont }}>
                                        {subText}
                                    </p>
                                )}
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default ActionHint;
