/**
 * NameInputModal - 圣诞雪夜姓名输入弹窗
 * 100% 本地字体，深海军蓝半透明卡片 + 暖金描边，不使用 emoji（零外部字体解析请求）
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { z } from 'zod';
import { INTERACTION_CONFIG } from '../../config';

interface NameInputModalProps {
    onSubmit: (name: string) => Promise<void>;
    isVisible: boolean;
}

const { validation, errorMessages } = INTERACTION_CONFIG.nameInput;

const nameSchema = z
    .string()
    .trim()
    .min(validation.minLength, { message: errorMessages.empty })
    .max(validation.maxLength, { message: errorMessages.tooLong(validation.maxLength) })
    .regex(validation.pattern, { message: errorMessages.invalidChars });

const bodyFont = "'WDXL Lubrifont SC', 'PingFang SC', 'Microsoft YaHei', sans-serif";

const SnowFlakeIcon: React.FC<{ size?: number; className?: string }> = ({ size = 20, className = '' }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
            d="M12 2v20M3.34 7l17.32 10M3.34 17L20.66 7M12 6l-2.5-2.5M12 6l2.5-2.5M12 18l-2.5 2.5M12 18l2.5 2.5M6.5 9.2L3.2 8.5M6.5 9.2l-.7-3.3M17.5 14.8l3.3.7M17.5 14.8l.7 3.3M6.5 14.8l-3.3.7M6.5 14.8l-.7 3.3M17.5 9.2l3.3-.7M17.5 9.2l.7-3.3"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
        />
    </svg>
);

export const NameInputModal: React.FC<NameInputModalProps> = ({ onSubmit, isVisible }) => {
    const [inputValue, setInputValue] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (isVisible && inputRef.current) {
            const t = setTimeout(() => inputRef.current?.focus(), 120);
            return () => clearTimeout(t);
        }
    }, [isVisible]);

    const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        setInputValue(e.target.value);
        if (error) setError(null);
    }, [error]);

    const handleSubmit = useCallback(async () => {
        const result = nameSchema.safeParse(inputValue);
        if (!result.success) {
            setError(result.error.issues[0]?.message || '请输入名字');
            return;
        }
        setIsSubmitting(true);
        try {
            await onSubmit(result.data);
        } catch {
            setError(errorMessages.submitFailed);
            setIsSubmitting(false);
        }
    }, [inputValue, onSubmit]);

    const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleSubmit();
        }
    }, [handleSubmit]);

    const isButtonDisabled = isSubmitting || inputValue.trim().length === 0;

    return (
        <AnimatePresence>
            {isVisible && (
                <motion.div
                    className="fixed inset-0 z-50 flex items-center justify-center px-4"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="modal-title"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.35 }}
                >
                    <div className="absolute inset-0 bg-[#040A14]/70 backdrop-blur-[3px]" />

                    <motion.div
                        className="relative w-full max-w-[430px] rounded-[28px] border border-[#F5C451]/25 bg-[#0B1628]/88 px-6 py-9 sm:px-10 sm:py-11 text-center shadow-[0_30px_90px_rgba(0,0,0,0.65),0_0_50px_rgba(245,196,81,0.07)] backdrop-blur-xl"
                        initial={{ y: 24, opacity: 0, scale: 0.97 }}
                        animate={{ y: 0, opacity: 1, scale: 1 }}
                        exit={{ y: -16, opacity: 0, scale: 0.98 }}
                        transition={{ duration: 0.45, ease: 'easeOut' }}
                    >
                        {/* 柔和顶部暖金光晕 */}
                        <div
                            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#F5C451]/60 to-transparent"
                            aria-hidden="true"
                        />

                        <div className="mb-5 flex justify-center">
                            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#F5C451]/30 bg-[#F5C451]/10 text-[#F5C451] shadow-[0_0_28px_rgba(245,196,81,0.22)]">
                                {/* 小星星 SVG */}
                                <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M12 2l2.95 6.05 6.55.95-4.75 4.65 1.12 6.55L12 17.15 6.13 20.2l1.12-6.55L2.5 9l6.55-.95L12 2z" />
                                </svg>
                            </div>
                        </div>

                        <h1
                            id="modal-title"
                            className="text-3xl sm:text-4xl text-[#FFF3D6] mb-2 tracking-wide"
                            style={{ fontFamily: "'Mountains of Christmas', 'Great Vibes', serif", fontWeight: 700 }}
                        >
                            Merry Christmas
                        </h1>
                        <p className="text-[#DCE8F5]/80 text-base sm:text-lg mb-1" style={{ fontFamily: bodyFont }}>
                            写下你的名字，点亮今夜的圣诞树
                        </p>
                        <p className="text-xs text-[#F5C451]/60 tracking-[0.16em] mb-7" style={{ fontFamily: "'Great Vibes', serif" }}>
                            A little Christmas magic, made just for you
                        </p>

                        <div className="relative mb-7">
                            <input
                                ref={inputRef}
                                type="text"
                                value={inputValue}
                                onChange={handleInputChange}
                                onKeyDown={handleKeyDown}
                                placeholder="你的名字（中英文或数字）"
                                maxLength={validation.maxLength}
                                aria-invalid={!!error}
                                aria-describedby={error ? 'name-error' : undefined}
                                disabled={isSubmitting}
                                className="w-full rounded-2xl border border-[#F5C451]/25 bg-[#07101F]/80 px-5 py-3.5 text-center text-lg text-[#FFF7E6] outline-none transition-all duration-300 placeholder:text-[#B8C7D9]/40 focus:border-[#F5C451]/75 focus:bg-[#0A1528] focus:ring-4 focus:ring-[#F5C451]/10"
                                style={{ fontFamily: bodyFont }}
                            />
                            <AnimatePresence>
                                {error && (
                                    <motion.p
                                        id="name-error"
                                        role="alert"
                                        initial={{ opacity: 0, y: -4 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -4 }}
                                        className="absolute left-0 right-0 top-full mt-2 text-xs text-[#FF9C9C]"
                                        style={{ fontFamily: bodyFont }}
                                    >
                                        {error}
                                    </motion.p>
                                )}
                            </AnimatePresence>
                        </div>

                        <motion.button
                            type="button"
                            onClick={handleSubmit}
                            aria-busy={isSubmitting}
                            disabled={isButtonDisabled}
                            whileHover={!isButtonDisabled ? { scale: 1.03 } : undefined}
                            whileTap={!isButtonDisabled ? { scale: 0.97 } : undefined}
                            className="group relative inline-flex items-center justify-center gap-2.5 rounded-full px-10 py-3.5 text-base font-medium tracking-widest text-[#1A1408] transition-all duration-300 disabled:cursor-not-allowed disabled:opacity-45"
                            style={{
                                fontFamily: bodyFont,
                                background: 'linear-gradient(135deg, #F7D47A 0%, #F5C451 45%, #E5A935 100%)',
                                boxShadow: isButtonDisabled
                                    ? 'none'
                                    : '0 10px 32px rgba(245, 196, 81, 0.28), inset 0 1px 0 rgba(255,255,255,0.45)',
                            }}
                        >
                            {isSubmitting ? (
                                <>
                                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#1A1408]/30 border-t-[#1A1408]" />
                                    <span>正在点亮…</span>
                                </>
                            ) : (
                                <>
                                    <span>点亮圣诞树</span>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="transition-transform duration-300 group-hover:translate-x-0.5">
                                        <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                                    </svg>
                                </>
                            )}
                        </motion.button>

                        <div className="pointer-events-none mt-8 flex items-center justify-center gap-6 text-[#9ADBBF]/40" aria-hidden="true">
                            <SnowFlakeIcon size={14} />
                            <span className="h-1 w-1 rounded-full bg-[#F5C451]/40" />
                            <SnowFlakeIcon size={14} />
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default NameInputModal;
