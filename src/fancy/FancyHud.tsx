import React, { useCallback, useEffect, useRef, useState, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Settings, Upload, X, RefreshCcw, Check, Volume2, VolumeX, Music, Sparkles, Camera, Palette, BookOpen } from 'lucide-react';
import { useFancy } from './FancyContext';
import { LondonMemoir } from './LondonMemoir';
import { FANCY_THEMES } from './themes';
import { fancyRuntime } from './runtime';
import { playChime } from './sound';
import { useStore } from '../store/useStore';
import { COLOR_CONFIG } from '../config/colors';
import { AUDIO_CONFIG } from '../config/audio';
import { INTERACTION_CONFIG } from '../config/interactions';
import { UIState } from '../types';

interface BurstItem {
  left: number;
  delay: number;
  dur: number;
  drift: string;
  color: string;
  size: number;
  star: boolean;
}

const SparkleSvg = ({ size = 14, color = 'currentColor' }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
    <path d="M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6L12 0z" />
  </svg>
);

export const FancyDomAtmosphere: React.FC = () => {
  return (
    <div className="pointer-events-none fixed inset-0 z-[45] overflow-hidden" aria-hidden="true">
      <div
        className="absolute -top-40 left-[6%] h-[78vh] w-56 origin-top rounded-full"
        style={{
          background: 'linear-gradient(180deg, rgba(255,216,140,0.12) 0%, rgba(255,190,90,0.03) 58%, transparent 100%)',
          filter: 'blur(26px)',
          transform: 'rotate(-18deg)',
          animation: 'fancyBeamSwayA 13s ease-in-out infinite',
          willChange: 'transform',
        }}
      />
      <div
        className="absolute -top-40 right-[6%] h-[78vh] w-56 origin-top rounded-full"
        style={{
          background: 'linear-gradient(180deg, rgba(255,216,140,0.11) 0%, rgba(255,190,90,0.028) 58%, transparent 100%)',
          filter: 'blur(26px)',
          transform: 'rotate(18deg)',
          animation: 'fancyBeamSwayB 15s ease-in-out 2s infinite',
          willChange: 'transform',
        }}
      />
      {['left-4 top-4 border-l border-t', 'right-4 top-4 border-r border-t', 'left-4 bottom-4 border-l border-b', 'right-4 bottom-4 border-r border-b'].map((cls) => (
        <div key={cls} className={`absolute h-10 w-10 border-[#E9C46A]/35 ${cls}`} />
      ))}
      <div className="absolute inset-0" style={{ boxShadow: 'inset 0 0 150px rgba(4,10,26,0.55)' }} />
    </div>
  );
};

/** 带本地即时反馈 + 节流提交的滑块：拖动时只重渲染这一行，不触发整棵 React 树或高频重建 */
const ThrottledSlider = memo<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
  throttleMs?: number;
  onCommit: (v: number) => void;
}>(({ label, value, min, max, step, format, throttleMs = 120, onCommit }) => {
  const [localVal, setLocalVal] = useState(value);
  const draggingRef = useRef(false);
  const lastCommitRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const latestValRef = useRef(value);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  useEffect(() => {
    if (!draggingRef.current) setLocalVal(value);
  }, [value]);

  useEffect(() => () => { if (timerRef.current !== null) window.clearTimeout(timerRef.current); }, []);

  const scheduleCommit = useCallback((v: number) => {
    latestValRef.current = v;
    const now = performance.now();
    const elapsed = now - lastCommitRef.current;
    if (elapsed >= throttleMs) {
      lastCommitRef.current = now;
      onCommitRef.current(v);
    } else if (timerRef.current === null) {
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        lastCommitRef.current = performance.now();
        onCommitRef.current(latestValRef.current);
      }, throttleMs - elapsed);
    }
  }, [throttleMs]);

  const flush = useCallback(() => {
    draggingRef.current = false;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    lastCommitRef.current = performance.now();
    onCommitRef.current(latestValRef.current);
  }, []);

  const accent = FANCY_THEMES.london.ui.accent;
  const muted = FANCY_THEMES.london.ui.muted;

  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px]" style={{ color: muted }}>
        <span>{label}</span>
        <span className="font-mono" style={{ color: accent }}>{format ? format(localVal) : `${localVal}`}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={localVal}
        aria-label={label}
        onPointerDown={() => { draggingRef.current = true; }}
        onPointerUp={flush}
        onPointerCancel={flush}
        onBlur={() => { if (draggingRef.current) flush(); }}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          latestValRef.current = v;
          setLocalVal(v);
          scheduleCommit(v);
        }}
        className="w-full cursor-pointer"
        style={{ accentColor: FANCY_THEMES.london.ui.sliderAccent }}
      />
    </div>
  );
});

/** 底部提示独立订阅布尔态：在重叠卡片间划过不会反复重渲染整个 HUD */
const BottomHint = memo<{ isExploded: boolean; treeMorphState: string; hintTree: string; textColor: string }>(
  ({ isExploded, treeMorphState, hintTree, textColor }) => {
    // 常驻挂载、不订阅悬停/播放状态：横扫照片缝隙不再卸载重挂提示条，也不触发全 HUD 重渲染
    const show = treeMorphState === 'idle' || !isExploded;

    return (
      <div
        className="pointer-events-none fixed inset-x-0 z-[56] flex justify-center px-4"
        style={{
          bottom: isExploded ? 'max(92px, calc(env(safe-area-inset-bottom, 0px) + 88px))' : 'max(86px, calc(env(safe-area-inset-bottom, 0px) + 82px))',
          opacity: show ? 1 : 0,
          transition: 'opacity 240ms ease',
        }}
      >
        <p
          data-ui-part="hint" className="rounded-full px-3.5 py-1.5 text-center text-[11px] tracking-wider backdrop-blur-md sm:text-xs"
          style={{
            color: textColor,
            background: isExploded ? 'rgba(8, 20, 46, 0.88)' : 'rgba(4, 10, 26, 0.58)',
            border: isExploded ? '1px solid rgba(233, 196, 106, 0.32)' : '1px solid rgba(233, 196, 106, 0.18)',
            textShadow: '0 1px 8px rgba(0,0,0,0.65)',
          }}
        >
          {isExploded ? '点击照片播放或放大 · 双击画面收回圣诞树' : hintTree}
        </p>
      </div>
    );
  }
);

interface FancyHudProps {
  uiState: UIState;
}

const trackShortNames: Record<string, string> = {
  none: '无音乐',
  'jingle-bells': '经典版',
  'jingle-bells-child': '童声版',
  'jingle-bells-classical': '古典版',
};

export const FancyHud: React.FC<FancyHudProps> = ({ uiState }) => {
  const { theme, activeMoodId, applyMood } = useFancy();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [memoirOpen, setMemoirOpen] = useState(false);

  useEffect(() => {
    fancyRuntime.openMemoir = (open: boolean) => setMemoirOpen(open);
    return () => { fancyRuntime.openMemoir = null; };
  }, []);

  useEffect(() => {
    fancyRuntime.memoirOpen = memoirOpen;
    if (memoirOpen) setDrawerOpen(false);
  }, [memoirOpen]);

  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 640 : false));
  const [bursts, setBursts] = useState<{ id: number; items: BurstItem[] }[]>([]);
  const uploadRef = useRef<HTMLInputElement>(null);

  const isExploded = useStore((s) => s.isExploded);
  const treeMorphState = useStore((s) => s.treeMorphState);
  const userName = useStore((s) => s.userName);
  const treeColor = useStore((s) => s.treeColor);
  const magicDustColor = useStore((s) => s.magicDustColor);
  const particleCount = useStore((s) => s.particleCount);
  const photoCount = useStore((s) => s.photoCount);
  const selectedAudioId = useStore((s) => s.selectedAudioId);

  const setTreeColor = useStore((s) => s.setTreeColor);
  const setMagicDustColor = useStore((s) => s.setMagicDustColor);
  const setParticleCount = useStore((s) => s.setParticleCount);
  const setPhotoCount = useStore((s) => s.setPhotoCount);
  const setSelectedAudioId = useStore((s) => s.setSelectedAudioId);
  const triggerExplosion = useStore((s) => s.triggerExplosion);
  const resetExplosion = useStore((s) => s.resetExplosion);

  useEffect(() => {
    let raf = 0;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setIsMobile(window.innerWidth < 640));
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
  }, []);

  useEffect(() => {
    fancyRuntime.openDrawer = setDrawerOpen;
    return () => { fancyRuntime.openDrawer = null; };
  }, []);

  useEffect(() => {
    fancyRuntime.muted = uiState.isMuted || selectedAudioId === 'none';
  }, [uiState.isMuted, selectedAudioId]);

  const handleExplodeToggle = useCallback(() => {
    if (useStore.getState().isExploded) {
      resetExplosion();
      playChime('soft');
    } else {
      triggerExplosion();
      playChime('burst');
    }
  }, [resetExplosion, triggerExplosion]);

  const handleMusicToggle = useCallback(() => {
    const curAudio = useStore.getState().selectedAudioId;
    if (curAudio === 'none') {
      setSelectedAudioId('jingle-bells-classical');
      if (uiState.isMuted) uiState.toggleMute();
      return;
    }
    uiState.toggleMute();
  }, [setSelectedAudioId, uiState]);

  const spawnSparkles = useCallback(() => {
    playChime('burst');
    const palette = ['#E9C46A', '#FFF1C2', '#E22D44', '#FFD166'];
    const items: BurstItem[] = Array.from({ length: isMobile ? 26 : 44 }, (_, i) => ({
      left: Math.random() * 96 + 2,
      delay: Math.random() * 0.55,
      dur: 2.1 + Math.random() * 1.2,
      drift: `${(Math.random() - 0.5) * 140}px`,
      color: palette[i % palette.length],
      size: 5 + Math.random() * 8,
      star: i % 3 !== 0,
    }));
    const id = Date.now() + Math.random();
    setBursts((prev) => [...prev.slice(-2), { id, items }]);
    window.setTimeout(() => setBursts((prev) => prev.filter((b) => b.id !== id)), 3600);
  }, [isMobile]);

  const ui = theme.ui;
  const fonts = theme.fonts;
  const copy = theme.copy;

  const pillSurface: React.CSSProperties = {
    background: 'rgba(11, 27, 63, 0.92)',
    border: '1.5px solid rgba(233,196,106,0.58)',
    boxShadow: '0 6px 0 rgba(4,10,26,0.55), 0 18px 40px rgba(0,0,0,0.45)',
    backdropFilter: 'blur(10px)',
  };

  const iconBtnClass = 'flex h-10 w-10 items-center justify-center rounded-xl transition-all active:translate-y-[2px] sm:h-11 sm:w-11';
  const iconBtnStyle: React.CSSProperties = { ...pillSurface, color: '#E9C46A', borderRadius: 12 };

  const drawerSurface: React.CSSProperties = {
    background: 'linear-gradient(180deg, rgba(13,30,68,0.98), rgba(8,20,46,0.98))',
    border: '2px solid rgba(233,196,106,0.62)',
    boxShadow: 'inset 0 0 0 3px rgba(8,20,46,1), inset 0 0 0 4px rgba(233,196,106,0.22), 0 28px 80px rgba(0,0,0,0.65)',
  };

  const primaryBtnStyle: React.CSSProperties = {
    background: ui.btnBg,
    color: ui.btnText,
    boxShadow: '0 4px 0 #7A0F1D',
    border: '1px solid rgba(242,193,78,0.6)',
  };

  const ranges = INTERACTION_CONFIG.controls.ranges;
  const showBottomDock = !drawerOpen && !memoirOpen;

  return (
    <div style={{ fontFamily: fonts.body }} data-fancy-hud="london">
      {/* 左上伦敦黄铜铭牌（英伦雪夜专属，不提供主题切换） */}
      <AnimatePresence>
        {!isExploded && !drawerOpen && !memoirOpen && treeMorphState === 'idle' && (
          <motion.div
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.35 }}
            className="fixed left-4 top-4 z-[60] sm:left-5 sm:top-5"
            data-testid="theme-switcher"
          >
            <div
              data-ui-part="badge" className="relative rounded-2xl px-4 py-2.5"
              style={{
                background: 'linear-gradient(160deg, rgba(22,44,86,0.92), rgba(9,22,50,0.94))',
                border: '1.5px solid rgba(233,196,106,0.65)',
                boxShadow: '0 6px 0 rgba(4,10,26,0.55), inset 0 1px 0 rgba(255,241,194,0.22)',
              }}
            >
              <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.26em]" style={{ color: ui.accent }}>
                <span className="h-1.5 w-1.5 rounded-full bg-[#E9C46A]" />
                {copy.cardKicker}
              </div>
              <div className="mt-0.5 text-sm font-semibold tracking-wider" style={{ color: ui.text, fontFamily: fonts.heading }}>
                {(copy.ownerName || userName) ? `${copy.ownerName || userName} · ${theme.name}` : `${theme.name} · ${copy.badge}`}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 右上：音乐 & 工坊开关 */}
      <AnimatePresence>
        {!drawerOpen && !memoirOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3 }}
            className="fixed right-4 top-4 z-[60] flex items-center gap-2.5 sm:right-5 sm:top-5"
          >
            <button
              type="button"
              onClick={handleMusicToggle}
              data-ui-part="icon-btn" className={iconBtnClass}
              style={iconBtnStyle}
              aria-label={!uiState.isMuted && selectedAudioId !== 'none' ? '静音背景音乐' : '播放背景音乐'}
              title={!uiState.isMuted && selectedAudioId !== 'none' ? '静音' : '播放音乐'}
              data-testid="hud-music"
            >
              {!uiState.isMuted && selectedAudioId !== 'none' ? (
                <span className="flex h-4 items-end gap-[2.5px]" aria-hidden="true">
                  <span className="fancy-eq-bar h-full w-[3px] rounded-full bg-current" />
                  <span className="fancy-eq-bar h-full w-[3px] rounded-full bg-current" style={{ animationDelay: '0.22s' }} />
                  <span className="fancy-eq-bar h-full w-[3px] rounded-full bg-current" style={{ animationDelay: '0.44s' }} />
                </span>
              ) : (
                <VolumeX size={18} />
              )}
            </button>
            <button
              type="button"
              onClick={() => { setDrawerOpen(true); playChime('soft'); }}
              data-ui-part="icon-btn" className={iconBtnClass}
              style={iconBtnStyle}
              aria-label="打开圣诞工坊"
              title={copy.drawerTitle}
              data-testid="hud-drawer-toggle"
            >
              <Settings size={19} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 底部提示 */}
      {showBottomDock && (
        <BottomHint isExploded={isExploded} treeMorphState={treeMorphState} hintTree={copy.hintTree} textColor={ui.text} />
      )}

      {/* 底部 Dock */}
      <AnimatePresence>
        {showBottomDock && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            transition={{ duration: 0.32, ease: 'easeOut' }}
            className="fixed inset-x-0 bottom-0 z-[60] flex justify-center px-3"
            style={{ paddingBottom: 'max(18px, calc(env(safe-area-inset-bottom, 0px) + 14px))' }}
          >
            <div data-ui-part="dock" className="flex items-center gap-2 rounded-2xl px-2.5 py-2 sm:gap-3 sm:px-3.5" style={pillSurface}>
              <button
                type="button"
                onClick={handleExplodeToggle}
                data-ui-part="primary-btn" className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold tracking-wider transition-transform hover:scale-[1.03] active:scale-[0.98] sm:px-5 sm:text-sm"
                style={primaryBtnStyle}
                data-testid="hud-explode"
              >
                {isExploded ? <RefreshCcw size={15} /> : <Sparkles size={15} />}
                <span>{isExploded ? copy.dockRestore : copy.dockExplode}</span>
              </button>

              <button
                type="button"
                onClick={() => { playChime('soft'); setMemoirOpen(true); }}
                data-ui-part="secondary-btn" className="flex items-center gap-1.5 rounded-xl border border-[#E9C46A]/45 bg-[#10234C]/80 px-3 py-2.5 text-xs font-semibold tracking-wider text-[#F6DA8E] transition hover:bg-[#193668] sm:px-4 sm:text-sm"
                data-testid="hud-memoir"
                title="打开圣诞回忆年鉴"
              >
                <BookOpen size={15} />
                <span>回忆年鉴</span>
              </button>

              {!isMobile && !isExploded && (
                <>
                  <span className="h-6 w-px bg-white/15" aria-hidden="true" />
                  <div className="flex items-center gap-2">
                    {theme.moods.map((m) => {
                      const active = activeMoodId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => applyMood(m)}
                          title={m.name}
                          aria-label={`切换氛围：${m.name}`}
                          className="relative flex h-8 w-8 items-center justify-center rounded-full transition-transform hover:scale-110"
                        >
                          <span
                            className={`h-6 w-6 rounded-full transition-all ${active ? 'ring-2 ring-white ring-offset-2 ring-offset-black/40 scale-105' : 'ring-1 ring-white/25'}`}
                            style={{ background: `linear-gradient(135deg, ${m.swatch[0]} 0%, ${m.swatch[1]} 55%, ${m.swatch[2]} 100%)` }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {!isExploded && (
                <>
                  <span className="hidden h-6 w-px bg-white/15 sm:block" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={spawnSparkles}
                    className="hidden h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/10 sm:flex"
                    style={{ color: ui.accent }}
                    title="撒一把圣诞星尘"
                    aria-label="撒一把圣诞星尘"
                    data-testid="hud-sparkle"
                  >
                    <Sparkles size={18} />
                  </button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 工坊抽屉（英伦雪夜专属） */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ opacity: 0, y: isMobile ? 32 : 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: isMobile ? 24 : 8, scale: 0.98 }}
            transition={{ duration: 0.26, ease: 'easeOut' }}
            className={
              isMobile
                ? 'fancy-scroll fixed inset-x-3 bottom-3 z-[65] max-h-[62dvh] overflow-y-auto rounded-3xl p-5'
                : 'fancy-scroll fixed right-5 top-5 z-[65] max-h-[calc(100dvh-32px)] w-[336px] overflow-y-auto rounded-3xl p-5'
            }
            data-ui-part="drawer" style={{ ...drawerSurface, fontFamily: fonts.body }}
            data-testid="fancy-drawer"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full" style={{ background: `${ui.accent}22`, color: ui.accent }}>
                  <Sparkles size={16} />
                </span>
                <div>
                  <h2 className="text-base font-semibold tracking-wider" style={{ color: ui.text, fontFamily: fonts.heading }}>
                    {copy.drawerTitle}
                  </h2>
                  <p className="text-[10px] tracking-wider" style={{ color: ui.muted }}>
                    {theme.enName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/10"
                style={{ color: ui.text }}
                aria-label="关闭控制面板"
                data-testid="drawer-close"
              >
                <X size={18} />
              </button>
            </div>

            <button
              type="button"
              onClick={handleExplodeToggle}
              className="mb-5 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold tracking-widest"
              style={primaryBtnStyle}
            >
              {isExploded ? <RefreshCcw size={14} /> : <Camera size={14} />}
              {isExploded ? copy.dockRestore : copy.dockExplode}
            </button>

            <button
              type="button"
              onClick={() => { setDrawerOpen(false); setMemoirOpen(true); playChime('soft'); }}
              className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold tracking-widest transition hover:bg-white/10"
              style={{ borderColor: 'rgba(233,196,106,0.45)', color: ui.accent }}
              data-testid="drawer-memoir"
            >
              <BookOpen size={14} />
              翻开圣诞回忆年鉴
            </button>

            <div className="mb-5">
              <p className="mb-2.5 text-xs tracking-wider" style={{ color: ui.muted }}>一键氛围配方</p>
              <div className="grid grid-cols-3 gap-2">
                {theme.moods.map((m) => {
                  const active = activeMoodId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => applyMood(m)}
                      className="group rounded-xl border p-2 text-left transition-all"
                      style={{
                        borderColor: active ? ui.accent : 'rgba(255,255,255,0.1)',
                        background: active ? `${ui.accent}14` : 'rgba(0,0,0,0.22)',
                      }}
                    >
                      <div
                        className="mb-2 flex h-12 w-full items-center justify-center overflow-hidden rounded-xl"
                        style={{ background: `linear-gradient(135deg, ${m.swatch[0]} 0%, ${m.swatch[1]} 58%, ${m.swatch[2]} 100%)` }}
                      >
                        <SparkleSvg size={14} color="rgba(255,255,255,0.9)" />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-medium" style={{ color: ui.text }}>
                        <span className="truncate">{m.name}</span>
                        {active && <Check size={12} style={{ color: ui.accent }} className="shrink-0" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mb-5 space-y-3 rounded-2xl bg-black/20 p-3">
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px]" style={{ color: ui.muted }}>
                  <span className="flex items-center gap-1"><Palette size={12} />松枝颜色</span>
                  <span className="font-mono text-[10px]" style={{ color: ui.accent }}>{treeColor}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_CONFIG.tree.presets.map((p) => (
                    <button
                      key={p.hex}
                      type="button"
                      onClick={() => setTreeColor(p.hex)}
                      title={p.name}
                      aria-label={`松枝色 ${p.name}`}
                      className={`h-6 w-6 rounded-full transition-transform hover:scale-110 ${treeColor.toLowerCase() === p.hex.toLowerCase() ? 'ring-2 ring-white ring-offset-2 ring-offset-transparent' : ''}`}
                      style={{ backgroundColor: p.hex }}
                    />
                  ))}
                  <label className="relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/10 text-white/80">
                    <input type="color" value={treeColor} onChange={(e) => setTreeColor(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label="自定义松枝颜色" />
                    <Palette size={12} />
                  </label>
                </div>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px]" style={{ color: ui.muted }}>
                  <span>星尘光环颜色</span>
                  <span className="font-mono text-[10px]" style={{ color: ui.accent }}>{magicDustColor}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_CONFIG.magicDust.presets.map((p) => (
                    <button
                      key={p.hex}
                      type="button"
                      onClick={() => setMagicDustColor(p.hex)}
                      title={p.name}
                      aria-label={`光环色 ${p.name}`}
                      className={`h-6 w-6 rounded-full transition-transform hover:scale-110 ${magicDustColor.toLowerCase() === p.hex.toLowerCase() ? 'ring-2 ring-white ring-offset-2 ring-offset-transparent' : ''}`}
                      style={{ backgroundColor: p.hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="mb-5 space-y-3">
              <ThrottledSlider
                label="松枝粒子数量"
                value={particleCount}
                min={ranges.particleCount.min}
                max={300000}
                step={ranges.particleCount.step}
                throttleMs={140}
                onCommit={setParticleCount}
              />
              <ThrottledSlider
                label="照片海数量"
                value={photoCount}
                min={ranges.photoCount.min}
                max={Math.max(ranges.photoCount.max, 300)}
                step={ranges.photoCount.step}
                throttleMs={110}
                onCommit={setPhotoCount}
              />
              <ThrottledSlider
                label="雪花密度"
                value={uiState.config.snowDensity}
                min={0}
                max={2000}
                step={100}
                throttleMs={90}
                onCommit={(v) => uiState.updateConfig('snowDensity', v)}
              />
              <ThrottledSlider
                label="圣诞树旋转速度"
                value={uiState.config.rotationSpeed}
                min={ranges.rotationSpeed.min}
                max={ranges.rotationSpeed.max}
                step={ranges.rotationSpeed.step}
                format={(v) => v.toFixed(1)}
                throttleMs={90}
                onCommit={(v) => uiState.updateConfig('rotationSpeed', v)}
              />
            </div>

            <div className="mb-5">
              <div className="mb-2 flex items-center gap-1.5 text-xs" style={{ color: ui.muted }}>
                <Music size={13} style={{ color: ui.accent }} />
                <span>背景音乐</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {AUDIO_CONFIG.options.map((o) => {
                  const active = selectedAudioId === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        setSelectedAudioId(o.id);
                        if (o.id !== 'none' && uiState.isMuted) uiState.toggleMute();
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs transition"
                      style={{
                        borderColor: active ? ui.accent : 'rgba(255,255,255,0.1)',
                        background: active ? `${ui.accent}18` : 'rgba(0,0,0,0.22)',
                        color: active ? ui.text : ui.muted,
                      }}
                    >
                      {o.id !== 'none' && <Volume2 size={12} />}
                      {trackShortNames[o.id] || o.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between text-xs" style={{ color: ui.muted }}>
                <span>专属照片</span>
                <span>已加入 {uiState.photos.length} 张</span>
              </div>
              <button
                type="button"
                onClick={() => uploadRef.current?.click()}
                className="flex w-full flex-col items-center gap-1.5 rounded-2xl border border-dashed py-3.5 transition hover:bg-white/5"
                style={{ borderColor: `${ui.accent}55`, color: ui.text }}
              >
                <Upload size={18} style={{ color: ui.accent }} />
                <span className="text-xs">上传你们的照片（仅本机预览）</span>
              </button>
              <input
                ref={uploadRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  if (!files.length) return;
                  const urls = await Promise.all(
                    files.map(
                      (f) =>
                        new Promise<string>((resolve) => {
                          const r = new FileReader();
                          r.onload = () => resolve(String(r.result || ''));
                          r.onerror = () => resolve('');
                          r.readAsDataURL(f);
                        })
                    )
                  );
                  uiState.addPhotos(urls.filter(Boolean));
                  e.target.value = '';
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="pointer-events-none fixed inset-0 z-[55] overflow-hidden" aria-hidden="true">
        {bursts.map((b) => (
          <React.Fragment key={b.id}>
            {b.items.map((it, i) => (
              <div
                key={i}
                className="absolute -top-4"
                style={{
                  left: `${it.left}%`,
                  ['--drift' as string]: it.drift,
                  animation: `fancyFall ${it.dur}s cubic-bezier(0.22, 0.6, 0.36, 1) ${it.delay}s forwards`,
                }}
              >
                {it.star ? (
                  <SparkleSvg size={it.size + 5} color={it.color} />
                ) : (
                  <div className="rounded-full" style={{ width: it.size, height: it.size, background: it.color, boxShadow: `0 0 12px ${it.color}` }} />
                )}
              </div>
            ))}
          </React.Fragment>
        ))}
      </div>

      <AnimatePresence>
        {memoirOpen && <LondonMemoir uiState={uiState} onClose={() => setMemoirOpen(false)} />}
      </AnimatePresence>
    </div>
  );
};

export default FancyHud;
