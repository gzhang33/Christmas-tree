/**
 * London Noel · 圣诞回忆年鉴（真实照片/实况短片回忆录画廊）
 * - 数据全部来自 ASSET_CONFIG.memories（12 项：1 组纯照片、11 组照片+MP4 实况短片），不虚构日期/地点/故事
 * - 展签级视觉：深海军丝绒底 + 黄铜双线框 + 火漆印 + 象牙棉纸手记页 + 环境光晕染（Ambilight）
 * - 交互：网格筛选、视频播放/暂停/进度条点选拖动/原声切换/高清原图切换/全屏、键盘 ← → 翻页与空格暂停、Esc 关闭
 * - 手记：标题与文字自动保存到 localStorage（仅本机），可一键导出 .txt 回忆手账
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Play, Pause, Volume2, VolumeX, Maximize2, BookOpen, Film, Image as ImageIcon,
  ChevronLeft, ChevronRight, Download, Check, Sparkles, PenLine,
} from 'lucide-react';
import { ASSET_CONFIG } from '../config/assets';
import type { UIState } from '../types';
import { useStore } from '../store/useStore';
import { playChime } from './sound';

type MemoryItem = { id: string; image: string; video: string | null };
type NoteMap = Record<string, { title: string; note: string }>;

const STORAGE_KEY = 'london-noel-memoir-notes-v1';
const SERIF_EN = "'Playfair Display', 'Didot', Georgia, 'Times New Roman', serif";
const SERIF_ZH = "'Songti SC', 'STSong', 'Noto Serif SC', 'Source Han Serif SC', Georgia, serif";

const readNotes = (): NoteMap => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const pad2 = (n: number) => String(n).padStart(2, '0');
const fmtTime = (sec: number) => {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const s = Math.floor(sec);
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
};

interface LondonMemoirProps {
  uiState: UIState;
  onClose: () => void;
}

type FilterKey = 'all' | 'video' | 'photo';

export const LondonMemoir: React.FC<LondonMemoirProps> = ({ uiState, onClose }) => {
  const memories = ASSET_CONFIG.memories as unknown as readonly MemoryItem[];
  const userName = useStore((s) => s.userName);
  const setPlayingVideoInHover = useStore((s) => s.setPlayingVideoInHover);

  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedId, setSelectedId] = useState<string>(memories[0].id);
  const [viewMode, setViewMode] = useState<'video' | 'photo'>(() => (memories[0].video ? 'video' : 'photo'));
  const [videoMuted, setVideoMuted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [curTime, setCurTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [notes, setNotes] = useState<NoteMap>(readNotes);
  const [savedFlash, setSavedFlash] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 820 : false));

  const videoRef = useRef<HTMLVideoElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const bgmMutedForVideoRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  // 动态计数（真实从资产清单统计）
  const counts = useMemo(() => {
    const v = memories.filter((m) => !!m.video).length;
    const p = memories.length - v;
    return { all: memories.length, video: v, photo: p };
  }, [memories]);

  const filtered = useMemo(() => {
    if (filter === 'video') return memories.filter((m) => !!m.video);
    if (filter === 'photo') return memories.filter((m) => !m.video);
    return memories;
  }, [memories, filter]);

  const currentIndex = Math.max(0, filtered.findIndex((m) => m.id === selectedId));
  const current = filtered[currentIndex] || filtered[0] || memories[0];
  const globalIndex = memories.findIndex((m) => m.id === current.id);
  const currentNote = notes[current.id] || { title: '', note: '' };

  // 切筛选后若当前项不在结果里，自动选中第一项
  useEffect(() => {
    if (!filtered.some((m) => m.id === selectedId) && filtered[0]) {
      setSelectedId(filtered[0].id);
      setViewMode(filtered[0].video ? 'video' : 'photo');
    }
  }, [filtered, selectedId]);

  // 切换条目时重置视图与播放进度；有短片默认播短片
  useEffect(() => {
    setViewMode(current.video ? 'video' : 'photo');
    setCurTime(0);
    setDuration(0);
    setIsPlaying(!!current.video);
  }, [current.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 打开年鉴时：收起控制抽屉、停掉照片海悬停视频
  useEffect(() => {
    setPlayingVideoInHover(null);
    const onResize = () => setIsMobile(window.innerWidth < 820);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      // 关闭时若我们为了播放短片原声暂停了 BGM，恢复背景音乐
      if (bgmMutedForVideoRef.current) {
        bgmMutedForVideoRef.current = false;
        const st = uiState.isMuted;
        if (st) uiState.toggleMute();
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 同步 video muted 属性（React 对 muted 属性不总会同步到 DOM）
  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = videoMuted;
  }, [videoMuted, viewMode, current.id]);

  // 关闭年鉴/关闭原声时恢复 BGM
  useEffect(() => {
    if (videoMuted && bgmMutedForVideoRef.current) {
      bgmMutedForVideoRef.current = false;
      if (uiState.isMuted) uiState.toggleMute();
    }
  }, [videoMuted, uiState]);

  const toggleVideoSound = useCallback(() => {
    setVideoMuted((prev) => {
      const next = !prev;
      if (!next) {
        // 打开短片原声：暂停背景圣诞歌避免混音
        if (!uiState.isMuted) {
          uiState.toggleMute();
          bgmMutedForVideoRef.current = true;
        }
        if (videoRef.current && videoRef.current.paused) {
          void videoRef.current.play().catch(() => {});
        }
      }
      return next;
    });
    playChime('soft');
  }, [uiState]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, []);

  const goTo = useCallback((dir: number) => {
    const nextIdx = (currentIndex + dir + filtered.length) % filtered.length;
    setSelectedId(filtered[nextIdx].id);
    playChime('soft');
  }, [currentIndex, filtered]);

  // 键盘导航（输入框聚焦时不拦截空格与左右键）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      const typing = tag === 'INPUT' || tag === 'TEXTAREA';
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (typing) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(-1);
      } else if (e.key === ' ' && viewMode === 'video' && current.video) {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [goTo, onClose, togglePlay, viewMode, current.video]);

  const updateCurrentNote = (patch: Partial<{ title: string; note: string }>) => {
    setNotes((prev) => {
      const old = prev[current.id] || { title: '', note: '' };
      const next = { ...prev, [current.id]: { ...old, ...patch } };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    setSavedFlash(true);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setSavedFlash(false), 1400);
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const v = videoRef.current;
    if (!v || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    v.currentTime = ratio * duration;
    setCurTime(v.currentTime);
  };

  const enterFullscreen = () => {
    const el = viewerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      void el.requestFullscreen().catch(() => {});
    }
  };

  const exportJournal = () => {
    const now = new Date();
    const lines: string[] = [
      'LONDON NOEL · 圣诞回忆年鉴手账',
      `主人：${userName || '未署名'}    导出时间：${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
      '（手记内容仅保存在你的浏览器本机，本文件由你主动导出）',
      '',
      '========================================',
      '',
    ];
    memories.forEach((m, idx) => {
      const n = notes[m.id] || { title: '', note: '' };
      lines.push(`NO.${pad2(idx + 1)}  ${n.title.trim() || `片段 ${pad2(idx + 1)}`}`);
      lines.push(`素材编号：${m.id}    类型：${m.video ? '实况短片 + 照片' : '静态照片'}`);
      lines.push(`手记：${n.note.trim() || '（还没有写下文字）'}`);
      lines.push('');
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `圣诞回忆年鉴-${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    playChime('soft');
  };

  const notedCount = useMemo(() => Object.values(notes).filter((n) => (n.title && n.title.trim()) || (n.note && n.note.trim())).length, [notes]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.28 }}
      className="fixed inset-0 z-[80] flex flex-col overflow-hidden"
      style={{
        background: 'radial-gradient(ellipse at 50% 18%, rgba(20, 40, 84, 0.78) 0%, rgba(5, 12, 30, 0.90) 70%)',
        backdropFilter: 'blur(15px) saturate(1.12)',
        WebkitBackdropFilter: 'blur(15px) saturate(1.12)',
        fontFamily: SERIF_ZH,
        color: '#F6ECD6',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="圣诞回忆年鉴"
      data-testid="memoir-overlay"
    >
      <style>{`
        .ln-memoir-scroll::-webkit-scrollbar { width: 5px; height: 5px; }
        .ln-memoir-scroll::-webkit-scrollbar-thumb { background: rgba(233,196,106,0.32); border-radius: 99px; }
        .ln-memoir-scroll::-webkit-scrollbar-track { background: transparent; }
        .ln-paper {
          background-color: #FBF3E0;
          background-image:
            repeating-linear-gradient(0deg, transparent 0px, transparent 27px, rgba(120, 98, 58, 0.13) 27px, rgba(120, 98, 58, 0.13) 28px),
            radial-gradient(circle at 12% 8%, rgba(255,255,255,0.7), transparent 50%),
            radial-gradient(circle at 92% 95%, rgba(206, 178, 120, 0.18), transparent 55%);
        }
        .ln-brass-frame {
          background: linear-gradient(165deg, rgba(13, 27, 58, 0.94), rgba(6, 14, 32, 0.96));
          border: 1px solid rgba(233, 196, 106, 0.42);
          box-shadow: inset 0 0 0 3px rgba(6, 14, 32, 0.95), inset 0 0 0 4px rgba(233, 196, 106, 0.18), 0 24px 60px rgba(0,0,0,0.45);
        }
        .ln-wax {
          background: radial-gradient(circle at 35% 30%, #E04456 0%, #B81F36 38%, #7E0F21 80%, #5A0815 100%);
          box-shadow: 0 3px 10px rgba(120, 10, 28, 0.45), inset 0 2px 3px rgba(255, 180, 180, 0.35), inset 0 -3px 5px rgba(60, 0, 10, 0.55);
        }
        .ln-plate-tag { font-family: 'SF Mono', ui-monospace, Menlo, monospace; }
      `}</style>

      {/* 顶部展签栏 */}
      <header className="relative flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 pt-3.5 pb-2 sm:px-7 sm:pt-5 sm:pb-3">
        <div className="flex items-center gap-3">
          <span className="ln-wax flex h-10 w-10 items-center justify-center rounded-full text-[#FFE6B8] sm:h-11 sm:w-11" aria-hidden="true">
            <Sparkles size={17} />
          </span>
          <div>
            <div className="flex items-baseline gap-2.5">
              <h1 className="text-lg font-bold tracking-[0.14em] text-[#FBEFD2] sm:text-2xl" style={{ fontFamily: SERIF_ZH }}>
                圣诞回忆年鉴
              </h1>
              <span className="hidden text-[11px] tracking-[0.26em] text-[#E9C46A]/80 md:inline" style={{ fontFamily: SERIF_EN }}>
                LONDON NOEL ARCHIVE
              </span>
            </div>
            <p className="mt-0.5 text-[10px] tracking-[0.14em] text-[#C8D6F2]/70 sm:text-[11px]" style={{ fontFamily: SERIF_EN }}>
              {userName ? `${userName} 的专属珍藏` : 'A Christmas Keepsake'} · 十二帧真实影像
              {notedCount > 0 ? ` · 已写 ${notedCount} 则手记` : ''}
            </p>
          </div>
        </div>

        {/* 筛选器 */}
        <div className="order-3 flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-[#E9C46A]/22 bg-[#061027]/70 p-1 sm:order-none sm:w-auto">
          {([
            { k: 'all' as FilterKey, label: `全部 ${counts.all}`, icon: BookOpen },
            { k: 'video' as FilterKey, label: `实况短片 ${counts.video}`, icon: Film },
            { k: 'photo' as FilterKey, label: `照片 ${counts.photo}`, icon: ImageIcon },
          ]).map((t) => {
            const Icon = t.icon;
            const active = filter === t.k;
            return (
              <button
                key={t.k}
                type="button"
                onClick={() => { setFilter(t.k); playChime('soft'); }}
                className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs transition-all sm:flex-none ${active ? 'font-semibold text-[#101B36]' : 'text-[#E9D9B0]/80 hover:text-[#FBEFD2]'}`}
                style={active ? { background: 'linear-gradient(135deg, #F3D287, #D9A84E)', boxShadow: '0 2px 10px rgba(233,196,106,0.25)' } : {}}
                data-testid={`memoir-filter-${t.k}`}
              >
                <Icon size={12} />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* 右上动作 */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportJournal}
            className="flex items-center gap-1.5 rounded-xl border border-[#E9C46A]/40 bg-[#10244C]/80 px-2.5 py-2 text-[11px] tracking-wider text-[#F4D890] transition hover:bg-[#193466] sm:px-3"
            title="把写好的标题与手记导出为 txt 文件"
            data-testid="memoir-export"
          >
            <Download size={13} />
            <span className="hidden sm:inline">导出回忆手账</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E9C46A]/35 bg-[#10244C]/80 text-[#F4D890] transition hover:bg-[#C81E3A] hover:text-white"
            aria-label="合上回忆年鉴"
            title="合上回忆年鉴（Esc）"
            data-testid="memoir-close"
          >
            <X size={17} />
          </button>
        </div>
      </header>

      {/* 主体：桌面双栏（左展台+手记，右索引），移动端纵向滚动 */}
      <div className={`ln-memoir-scroll flex min-h-0 flex-1 gap-4 overflow-y-auto px-4 pb-4 pt-1 sm:px-7 sm:pb-6 ${isMobile ? 'flex-col' : 'grid'}`}
        style={!isMobile ? { gridTemplateColumns: 'minmax(0, 1.56fr) minmax(290px, 1fr)' } : {}}
      >
        {/* 左列 */}
        <div className="flex min-h-0 flex-col gap-3">
          {/* 展签舞台 */}
          <div
            ref={viewerRef}
            className={`ln-brass-frame relative flex flex-col overflow-hidden rounded-2xl ${isMobile ? 'h-[36dvh] min-h-[236px]' : 'min-h-0 flex-1'}`}
            data-testid="memoir-viewer"
          >
            {/* Ambilight 环境光晕背景 */}
            <img
              key={`amb-${current.id}`}
              src={current.image}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-25 blur-3xl"
            />

            {/* 展台顶部铭牌 */}
            <div className="relative z-10 flex items-center justify-between px-3.5 pt-3 pb-1.5 sm:px-5 sm:pt-3.5">
              <div className="flex items-center gap-2 text-[11px] tracking-[0.18em] text-[#E9C46A] ln-plate-tag">
                <span>PLATE {pad2(globalIndex + 1)}</span>
                <span className="text-[#E9C46A]/35">/</span>
                <span className="text-[#E9C46A]/55">{pad2(memories.length)}</span>
              </div>

              <div className="flex items-center gap-2">
                {current.video ? (
                  <div className="flex rounded-lg border border-[#E9C46A]/25 bg-black/35 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setViewMode('video')}
                      className={`rounded-md px-2.5 py-1 transition ${viewMode === 'video' ? 'bg-[#E9C46A] font-semibold text-[#102042]' : 'text-[#F4E5C0]/80'}`}
                      data-testid="memoir-mode-video"
                    >
                      实况短片
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('photo')}
                      className={`rounded-md px-2.5 py-1 transition ${viewMode === 'photo' ? 'bg-[#E9C46A] font-semibold text-[#102042]' : 'text-[#F4E5C0]/80'}`}
                      data-testid="memoir-mode-photo"
                    >
                      高清原图
                    </button>
                  </div>
                ) : (
                  <span className="rounded-md border border-[#E9C46A]/30 bg-black/35 px-2 py-1 text-[10px] tracking-wider text-[#F4D890]">
                    原始静态照片
                  </span>
                )}
                <button
                  type="button"
                  onClick={enterFullscreen}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E9C46A]/25 bg-black/35 text-[#F4D890] transition hover:bg-black/60"
                  title="全屏欣赏"
                  aria-label="全屏欣赏"
                >
                  <Maximize2 size={12} />
                </button>
              </div>
            </div>

            {/* 媒体主画面（contain 完整保留竖版构图，绝不裁切） */}
            <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center px-3 py-1.5 sm:px-6 sm:py-2">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`${current.id}-${viewMode}`}
                  initial={{ opacity: 0, scale: 0.985, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.99 }}
                  transition={{ duration: 0.24, ease: 'easeOut' }}
                  className="flex h-full max-h-full w-full items-center justify-center"
                >
                  {viewMode === 'video' && current.video ? (
                    <video
                      ref={videoRef}
                      src={current.video}
                      poster={current.image}
                      autoPlay
                      loop
                      playsInline
                      muted={videoMuted}
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                      onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
                      onTimeUpdate={(e) => setCurTime(e.currentTarget.currentTime)}
                      className="max-h-full max-w-full rounded-lg object-contain shadow-[0_18px_48px_rgba(0,0,0,0.55)]"
                      data-testid="memoir-video"
                    />
                  ) : (
                    <img
                      src={current.image}
                      alt={currentNote.title.trim() || `回忆照片 ${pad2(globalIndex + 1)}`}
                      className="max-h-full max-w-full rounded-lg object-contain shadow-[0_18px_48px_rgba(0,0,0,0.55)]"
                      data-testid="memoir-image"
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* 底部媒体控制条 */}
            <div className="relative z-10 flex items-center gap-2.5 px-3.5 pb-3 pt-1.5 sm:px-5 sm:pb-3.5">
              {viewMode === 'video' && current.video ? (
                <>
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E9C46A] text-[#102042] transition hover:scale-105"
                    aria-label={isPlaying ? '暂停短片' : '播放短片'}
                    title="播放 / 暂停（空格）"
                    data-testid="memoir-play-toggle"
                  >
                    {isPlaying ? <Pause size={13} /> : <Play size={13} className="ml-0.5" />}
                  </button>
                  <div
                    className="group flex h-6 flex-1 cursor-pointer items-center"
                    onClick={handleSeek}
                    role="slider"
                    aria-label="短片播放进度"
                    aria-valuenow={Math.round(curTime)}
                    aria-valuemin={0}
                    aria-valuemax={Math.round(duration)}
                  >
                    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/12 transition-all group-hover:h-2.5">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#D9A84E] to-[#F7DC96]"
                        style={{ width: `${duration ? Math.min(100, (curTime / duration) * 100) : 0}%` }}
                      />
                    </div>
                  </div>
                  <span className="ln-plate-tag shrink-0 text-[10px] text-[#D8E2F7]/80">
                    {fmtTime(curTime)} / {fmtTime(duration)}
                  </span>
                  <button
                    type="button"
                    onClick={toggleVideoSound}
                    className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-[10px] transition ${videoMuted ? 'border-white/15 bg-white/5 text-[#D8E2F7]' : 'border-[#E9C46A]/65 bg-[#E9C46A]/20 text-[#FFE7A8]'}`}
                    title={videoMuted ? '开启短片原声（会自动暂停背景圣诞歌避免混音）' : '静音短片'}
                    data-testid="memoir-sound-toggle"
                  >
                    {videoMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                    <span className="hidden md:inline">{videoMuted ? '开原声' : '原声中'}</span>
                  </button>
                </>
              ) : (
                <div className="flex w-full items-center justify-between text-[11px] text-[#D8E2F7]/75">
                  <span>高清原始画面 · 完整比例展示</span>
                  <a
                    href={current.image}
                    download={`${current.id}.webp`}
                    className="flex items-center gap-1 rounded-lg border border-[#E9C46A]/35 px-2.5 py-1 text-[11px] text-[#F4D890] transition hover:bg-white/5"
                  >
                    <Download size={11} />
                    保存这张原图
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* 象牙棉纸手记页 */}
          <div className={`ln-paper relative shrink-0 rounded-2xl px-4 py-3 text-[#1E2A44] shadow-[0_18px_44px_rgba(0,0,0,0.38)] sm:px-6 sm:py-4 ${isMobile ? '' : 'sm:min-h-[126px]'}`}
            style={{ border: '1px solid rgba(196, 156, 82, 0.55)' }}
            data-testid="memoir-note-card"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="ln-plate-tag shrink-0 rounded-md bg-[#A51E32] px-2 py-0.5 text-[10px] font-semibold tracking-wider text-[#FFF3D6]">
                  NO.{pad2(globalIndex + 1)}
                </span>
                <input
                  type="text"
                  value={currentNote.title}
                  maxLength={40}
                  onChange={(e) => updateCurrentNote({ title: e.target.value })}
                  onFocus={(e) => { if (isMobile) setTimeout(() => e.currentTarget.scrollIntoView({ block: 'center', behavior: 'smooth' }), 280); }}
                  placeholder={`给这一帧起个名字…`}
                  aria-label="这一帧回忆的标题"
                  data-testid="memoir-title-input"
                  className="w-full min-w-0 border-b border-dashed border-[#8A734B]/35 bg-transparent pb-0.5 text-base font-bold tracking-wide text-[#1A2640] outline-none transition focus:border-[#A51E32] placeholder:font-normal placeholder:text-[#6D6657]/65 sm:text-lg"
                  style={{ fontFamily: SERIF_ZH }}
                />
              </div>
              <div className="flex shrink-0 items-center gap-1 text-[10px] text-[#7A6A48]">
                {savedFlash ? <Check size={11} className="text-[#2C7A4B]" /> : <PenLine size={11} />}
                <span className="hidden sm:inline">{savedFlash ? '已自动存到本机' : '仅保存在本机浏览器'}</span>
              </div>
            </div>
            <textarea
              value={currentNote.note}
              maxLength={300}
              rows={isMobile ? 1 : 2}
              onChange={(e) => updateCurrentNote({ note: e.target.value })}
              onFocus={(e) => { if (isMobile) setTimeout(() => e.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 280); }}
              placeholder={isMobile ? "写下此刻的心情或那天的小事…" : "写下这一刻的心情：那天发生了什么，或只是此刻看着它的温柔…"}
              aria-label="这一帧回忆的手记文字"
              data-testid="memoir-note-input"
              className="ln-memoir-scroll mt-1.5 w-full resize-none bg-transparent text-xs leading-7 text-[#24324F] outline-none placeholder:text-[#7A705E]/65 sm:text-[13px]"
              style={{ fontFamily: SERIF_ZH }}
            />
          </div>
        </div>

        {/* 右列：索引册页 */}
        <div className="ln-brass-frame flex min-h-0 flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-[#E9C46A]/18 px-4 py-3">
            <div className="text-xs tracking-[0.2em] text-[#E9C46A]" style={{ fontFamily: SERIF_ZH }}>
              回忆索引册页
            </div>
            <span className="text-[10px] text-[#C8D6F2]/60" style={{ fontFamily: SERIF_EN }}>
              {filtered.length} PIECES
            </span>
          </div>

          {/* 桌面网格 / 移动横向胶片 */}
          <div
            className={`ln-memoir-scroll ${isMobile ? 'flex gap-2.5 overflow-x-auto px-3 py-3' : 'grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-2.5 overflow-y-auto p-3'}`}
            data-testid="memoir-index-grid"
          >
            {filtered.map((m) => {
              const realIdx = memories.findIndex((x) => x.id === m.id);
              const active = m.id === current.id;
              const n = notes[m.id];
              const hasNote = !!(n && ((n.title && n.title.trim()) || (n.note && n.note.trim())));
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => { setSelectedId(m.id); playChime('soft'); }}
                  className={`group relative overflow-hidden rounded-xl text-left transition-all ${isMobile ? 'w-24 shrink-0' : 'w-full'} ${active ? 'ring-2 ring-[#E9C46A] ring-offset-2 ring-offset-[#0A1938]' : 'opacity-82 hover:opacity-100'}`}
                  style={{
                    background: active ? 'rgba(233,196,106,0.14)' : 'rgba(3, 9, 24, 0.55)',
                    border: `1px solid ${active ? 'rgba(233,196,106,0.65)' : 'rgba(233,196,106,0.16)'}`,
                  }}
                  data-testid={`memoir-card-${m.id}`}
                >
                  <div className="relative aspect-square w-full overflow-hidden">
                    <img
                      src={m.image}
                      alt={`片段 ${pad2(realIdx + 1)}`}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/78 via-black/10 to-transparent" />
                    {/* 编号小金牌 */}
                    <span className="ln-plate-tag absolute left-1.5 top-1.5 rounded bg-[#0A1938]/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#F4D890]">
                      {pad2(realIdx + 1)}
                    </span>
                    {/* 媒体类型标 */}
                    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-[#FFE5A3]">
                      {m.video ? <Play size={9} className="ml-0.5" /> : <ImageIcon size={9} />}
                    </span>
                    <div className="absolute inset-x-1.5 bottom-1.5 flex items-center gap-1">
                      <span className="truncate text-[10px] font-medium tracking-wide text-[#FFF4DC]">
                        {n?.title?.trim() || `片段 ${pad2(realIdx + 1)}`}
                      </span>
                      {hasNote && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#E9C46A]" title="已写手记" />}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 底部翻页 */}
          <div className="flex items-center justify-between border-t border-[#E9C46A]/18 px-3 py-2.5">
            <button
              type="button"
              onClick={() => goTo(-1)}
              className="flex items-center gap-1 rounded-lg border border-[#E9C46A]/30 bg-white/5 px-2.5 py-1.5 text-xs text-[#F4E5C0] transition hover:bg-white/10"
              data-testid="memoir-prev"
            >
              <ChevronLeft size={14} />
              上一帧
            </button>
            <span className="ln-plate-tag text-[10px] text-[#C8D6F2]/55">
              {isMobile ? `${currentIndex + 1} / ${filtered.length}` : '← → 翻页 · 空格暂停'}
            </span>
            <button
              type="button"
              onClick={() => goTo(1)}
              className="flex items-center gap-1 rounded-lg border border-[#E9C46A]/30 bg-white/5 px-2.5 py-1.5 text-xs text-[#F4E5C0] transition hover:bg-white/10"
              data-testid="memoir-next"
            >
              下一帧
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default LondonMemoir;
