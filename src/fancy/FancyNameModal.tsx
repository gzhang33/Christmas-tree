import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useFancy } from './FancyContext';
import { playChime } from './sound';

interface FancyNameModalProps {
  isVisible: boolean;
  onSubmit: (name: string) => void;
}

export const FancyNameModal: React.FC<FancyNameModalProps> = ({ isVisible, onSubmit }) => {
  const { theme } = useFancy();
  const [value, setValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { copy, fonts, ui } = theme;

  useEffect(() => {
    if (isVisible) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 520);
      return () => window.clearTimeout(t);
    }
  }, [isVisible]);

  const submit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting) return;
    const clean = value.trim().slice(0, 24) || '旅人';
    setSubmitting(true);
    playChime('light');
    window.setTimeout(() => {
      onSubmit(clean);
      setSubmitting(false);
    }, 420);
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.55 } }}
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto px-4 py-8"
          style={{
            background:
              'radial-gradient(ellipse at 50% 42%, rgba(12,30,66,0.45) 0%, rgba(4,10,26,0.78) 75%)',
          }}
        >
          <motion.div
            initial={{ y: 30, opacity: 0, rotateZ: -1.6, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, rotateZ: -1.1, scale: 1 }}
            exit={{ y: -26, opacity: 0, scale: 1.04, transition: { duration: 0.42 } }}
            transition={{ type: 'spring', stiffness: 170, damping: 22, delay: 0.1 }}
            className="relative my-auto w-full max-w-[430px]"
          >
            <div className="absolute -inset-3 rounded-[24px] bg-[#E9C46A]/10 blur-xl" aria-hidden="true" />

            <form
              onSubmit={submit}
              className="relative overflow-hidden rounded-[18px] px-7 pb-7 pt-6 shadow-[0_30px_80px_rgba(0,0,0,0.65)] sm:px-8"
              style={{
                background: 'linear-gradient(172deg, #FBF5E8 0%, #F3E8D2 62%, #EADBC0 100%)',
                color: '#1A2C52',
                fontFamily: fonts.body,
              }}
            >
              {/* 打孔边 */}
              <div className="pointer-events-none absolute inset-y-0 left-2.5 flex flex-col justify-between py-3" aria-hidden="true">
                {Array.from({ length: 18 }).map((_, i) => (
                  <span key={i} className="h-1.5 w-1.5 rounded-full bg-[#081226]" />
                ))}
              </div>
              <div className="pointer-events-none absolute inset-y-0 right-2.5 flex flex-col justify-between py-3" aria-hidden="true">
                {Array.from({ length: 18 }).map((_, i) => (
                  <span key={i} className="h-1.5 w-1.5 rounded-full bg-[#081226]" />
                ))}
              </div>

              <div className="mx-2 flex items-center justify-between border-b border-dashed border-[#1A2C52]/25 pb-3">
                <span className="text-[10px] font-semibold tracking-[0.24em] text-[#1A2C52]/70">{copy.cardKicker}</span>
                <span className="font-serif text-xs font-bold tracking-widest text-[#C81D34]">NO. 1225</span>
              </div>

              <div className="mx-2 mt-5 text-center">
                <p className="font-serif text-[11px] italic tracking-[0.2em] text-[#1A2C52]/60">London Noel · Winter Wonderland</p>
                <h1 className="mt-2 text-[22px] font-bold leading-snug tracking-wide text-[#132447] sm:text-[24px]" style={{ fontFamily: fonts.heading }}>
                  {copy.heading}
                </h1>
              </div>

              <div className="mx-2 mt-6">
                <label htmlFor="london-passenger-name" className="mb-2 block text-center text-xs font-medium tracking-widest text-[#1A2C52]/70">
                  {copy.placeholder}
                </label>
                <input
                  ref={inputRef}
                  id="london-passenger-name"
                  aria-label="姓名输入"
                  value={value}
                  maxLength={24}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="写下你的名字"
                  className="w-full rounded-xl border-2 border-[#1A2C52]/20 bg-[#FFFDF8]/90 px-4 py-3.5 text-center text-lg font-semibold tracking-widest text-[#132447] outline-none transition placeholder:text-sm placeholder:font-normal placeholder:text-[#1A2C52]/35 focus:border-[#C81D34]/70"
                  style={{ fontFamily: fonts.heading }}
                />
              </div>

              <div className="mx-2 mt-6">
                <button
                  type="submit"
                  data-testid="modal-cta"
                  disabled={submitting}
                  className="group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl py-3.5 text-sm font-bold tracking-[0.2em] transition-transform active:translate-y-[2px]"
                  style={{
                    background: 'linear-gradient(180deg, #D81E37 0%, #B41328 100%)',
                    color: '#FFF8EA',
                    boxShadow: '0 4px 0 #7C0B19, 0 10px 20px rgba(180,19,40,0.26)',
                    fontFamily: fonts.heading,
                  }}
                >
                  <span>{submitting ? '正在检票…' : `${copy.cta} →`}</span>
                </button>
              </div>

              <div className="mx-2 mt-5 flex items-center justify-between text-[10px] tracking-wider text-[#1A2C52]/55">
                <span>HYDE PARK · LONDON</span>
                <span className="font-serif italic">Admit One</span>
              </div>

              {/* 邮戳 */}
              <div
                className="pointer-events-none absolute right-5 top-11 flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#C81D34]/35 text-center text-[8px] font-semibold leading-tight tracking-wider text-[#C81D34]/40"
                style={{ transform: 'rotate(14deg)' }}
                aria-hidden="true"
              >
                LONDON
                <br />
                DEC 25
              </div>
            </form>

            <p className="mt-4 text-center text-[11px] tracking-widest text-[#E2D7C0]/65">
              凭票入场 · 今晚的圣诞树与回忆只为你点亮
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default FancyNameModal;
