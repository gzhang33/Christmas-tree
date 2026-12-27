import React, { useState, useEffect } from 'react';
import { Settings, Upload, Camera, X, Wand2, RefreshCcw, Palette, Share2, Check, AlertCircle, Music, User, Volume2, VolumeX } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from '../../store/useStore';
import { UIState } from '../../types.ts';
import { COLOR_CONFIG } from '../../config/colors';
import { INTERACTION_CONFIG } from '../../config';
import { AUDIO_CONFIG } from '../../config/audio';
import { MusicSelect } from './MusicSelect';

interface ControlsProps {
    uiState: UIState;
    onOpenChange?: (open: boolean) => void;
}

const bodyFont = "'WDXL Lubrifont SC', 'PingFang SC', 'Microsoft YaHei', sans-serif";

export const Controls: React.FC<ControlsProps> = ({ uiState, onOpenChange }) => {
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        onOpenChange?.(isOpen);
        return () => onOpenChange?.(false);
    }, [isOpen, onOpenChange]);
    const [isCopied, setIsCopied] = useState(false);

    const treeColor = useStore((s) => s.treeColor);
    const particleCount = useStore((s) => s.particleCount);
    const isExploded = useStore((s) => s.isExploded);
    const magicDustColor = useStore((s) => s.magicDustColor);
    const selectedAudioId = useStore((s) => s.selectedAudioId);
    const setTreeColor = useStore((s) => s.setTreeColor);
    const setParticleCount = useStore((s) => s.setParticleCount);
    const setMagicDustColor = useStore((s) => s.setMagicDustColor);
    const setSelectedAudioId = useStore((s) => s.setSelectedAudioId);
    const userName = useStore((s) => s.userName);
    const setUserName = useStore((s) => s.setUserName);
    const triggerExplosion = useStore((s) => s.triggerExplosion);
    const resetExplosion = useStore((s) => s.resetExplosion);
    const photoCount = useStore((s) => s.photoCount);
    const setPhotoCount = useStore((s) => s.setPhotoCount);

    const [localParticleCount, setLocalParticleCount] = useState(particleCount);
    const [localPhotoCount, setLocalPhotoCount] = useState(photoCount);

    useEffect(() => { setLocalParticleCount(particleCount); }, [particleCount]);
    useEffect(() => { setLocalPhotoCount(photoCount); }, [photoCount]);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (localParticleCount !== particleCount) setParticleCount(localParticleCount);
        }, INTERACTION_CONFIG.controls.debounce.particleCountDelay);
        return () => clearTimeout(timer);
    }, [localParticleCount, setParticleCount, particleCount]);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (localPhotoCount !== photoCount) setPhotoCount(localPhotoCount);
        }, INTERACTION_CONFIG.controls.debounce.particleCountDelay);
        return () => clearTimeout(timer);
    }, [localPhotoCount, setPhotoCount, photoCount]);

    const { updateConfig, addPhotos, photos, isMuted, toggleMute } = uiState;
    const [isUploading, setIsUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [failedUploads, setFailedUploads] = useState<string[]>([]);

    const readFilesAsDataUrls = async (files: File[]): Promise<string[]> =>
        Promise.all(
            files.map(file =>
                new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onload = (e) => resolve(e.target?.result as string);
                    reader.onerror = () => resolve('');
                    reader.readAsDataURL(file);
                })
            )
        );

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files || e.target.files.length === 0) return;
        const files = Array.from(e.target.files);
        setIsUploading(true);
        setUploadProgress(0);
        setFailedUploads([]);

        try {
            const { uploadToCloudinary } = await import('../../utils/cloudinaryUtils');
            const uploadedUrls: string[] = [];
            const failed: string[] = [];
            const progressMap = new Map<number, number>();
            const batchSize = INTERACTION_CONFIG.controls.upload.batchSize;

            const bumpProgress = (index: number, pct: number) => {
                progressMap.set(index, pct);
                const total = Array.from(progressMap.values()).reduce((a, b) => a + b, 0);
                setUploadProgress(Math.round(total / files.length));
            };

            for (let i = 0; i < files.length; i += batchSize) {
                const batch = files.slice(i, i + batchSize);
                await Promise.all(batch.map(async (file, bi) => {
                    const index = i + bi;
                    try {
                        const url = await uploadToCloudinary(file, (percent) => bumpProgress(index, percent));
                        uploadedUrls.push(url);
                    } catch {
                        failed.push(file.name);
                        const dataUrls = await readFilesAsDataUrls([file]);
                        if (dataUrls[0]) uploadedUrls.push(dataUrls[0]);
                        bumpProgress(index, 100);
                    }
                }));
            }

            if (failed.length > 0) setFailedUploads(failed);
            if (uploadedUrls.length > 0) addPhotos(uploadedUrls);
        } catch {
            const fallback = (await readFilesAsDataUrls(files)).filter(Boolean);
            addPhotos(fallback);
            setFailedUploads(files.map(f => f.name));
        } finally {
            setIsUploading(false);
            setUploadProgress(0);
            e.target.value = '';
        }
    };

    const handleToggleExplosion = () => {
        if (isExploded) resetExplosion();
        else triggerExplosion();
    };

    const handleShare = () => {
        const hasLocalPhotos = photos.some(p => p.url.startsWith('data:'));
        if (hasLocalPhotos) {
            alert('提示：部分照片仅保存在本机，分享链接打开后可能看不到这些照片。上传云端后再分享可永久访问。');
        }
        const url = uiState.generateShareUrl();
        navigator.clipboard.writeText(url)
            .then(() => {
                setIsCopied(true);
                setTimeout(() => setIsCopied(false), INTERACTION_CONFIG.controls.toast.copySuccessDuration);
            })
            .catch(() => alert('链接复制失败，请手动复制地址栏链接'));
    };

    return (
        <div className="pointer-events-none fixed inset-y-0 right-0 z-50 flex flex-col items-end p-3.5 sm:p-5 gap-3" style={{ fontFamily: bodyFont }}>
            {/* 右上角常驻按钮：静音 + 打开/关闭面板（关闭面板后仅此两颗圆钮存在，无悬浮孤儿控件） */}
            <div className="pointer-events-auto flex items-center gap-2.5">
                <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                    title={isMuted ? '开启背景音乐' : '静音'}
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-[#F5C451]/35 bg-[#0B1628]/82 text-[#FFE7B8] backdrop-blur-xl shadow-[0_6px_22px_rgba(0,0,0,0.4)] transition-all hover:border-[#F5C451]/70 hover:bg-[#10233D]"
                >
                    {isMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
                </button>

                <button
                    type="button"
                    onClick={() => setIsOpen(v => !v)}
                    aria-label={isOpen ? 'Close controls panel' : 'Open controls panel'}
                    title={isOpen ? '收起设置' : '打开圣诞工坊'}
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-[#F5C451]/35 bg-[#0B1628]/82 text-[#FFE7B8] backdrop-blur-xl shadow-[0_6px_22px_rgba(0,0,0,0.4)] transition-all hover:border-[#F5C451]/70 hover:bg-[#10233D]"
                >
                    {isOpen ? <X size={20} /> : <Settings size={20} />}
                </button>
            </div>

            {/* 主面板：关闭时完全透明且不响应鼠标 */}
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.96, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, y: 8 }}
                        transition={{ duration: 0.22, ease: 'easeOut' }}
                        className="pointer-events-auto relative w-[min(330px,88vw)] max-h-[calc(100vh-96px)] overflow-y-auto custom-scrollbar rounded-3xl border border-[#F5C451]/25 bg-[#0A1526] p-5 text-white shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
                    >
                        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[#F5C451]/45 to-transparent" aria-hidden="true" />

                        <h2 className="mb-5 flex items-center gap-2 text-lg text-[#FFF3D6] tracking-wider">
                            <Wand2 size={19} className="text-[#F5C451]" />
                            <span>圣诞工坊</span>
                        </h2>

                        {/* 操作区 */}
                        <div className="mb-6 space-y-3">
                            <p className="text-xs text-[#9ADBBF] tracking-wider">互动</p>
                            <div className="flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={handleToggleExplosion}
                                    aria-label={isExploded ? 'Rebuild the tree' : 'Explode the tree'}
                                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2A8C5E] to-[#D49B2A] py-2.5 px-4 text-xs font-semibold tracking-widest text-white shadow-md transition-all hover:brightness-110"
                                >
                                    {isExploded ? <RefreshCcw size={15} /> : <Camera size={15} />}
                                    {isExploded ? '还原圣诞树' : '绽放回忆'}
                                </button>

                                <button
                                    type="button"
                                    onClick={handleShare}
                                    className={`flex h-10 w-10 items-center justify-center rounded-full border transition-all ${
                                        isCopied
                                            ? 'border-emerald-400/60 text-emerald-300 bg-emerald-500/10'
                                            : 'border-white/20 text-white/80 hover:border-[#F5C451]/60 hover:text-[#F5C451]'
                                    }`}
                                    title={isCopied ? '链接已复制' : '分享这份圣诞夜'}
                                    aria-label="Share Memory"
                                >
                                    {isCopied ? <Check size={16} /> : <Share2 size={16} />}
                                </button>
                            </div>
                            {isCopied && <p className="text-xs text-[#9ADBBF]">分享链接已复制到剪贴板</p>}
                        </div>

                        {/* 装扮设置 */}
                        <div className="mb-6 space-y-4">
                            <p className="text-xs text-[#9ADBBF] tracking-wider">装扮</p>

                            <div className="space-y-2">
                                <label className="flex items-center justify-between text-xs text-white/75">
                                    <span className="flex items-center gap-1.5"><User size={14} className="text-[#F5C451]" />你的名字</span>
                                    <span className="text-[11px] text-white/40">{(userName || '').length}/{INTERACTION_CONFIG.nameInput.validation.maxLength}</span>
                                </label>
                                <input
                                    type="text"
                                    value={userName || ''}
                                    onChange={(e) => setUserName(e.target.value)}
                                    maxLength={INTERACTION_CONFIG.nameInput.validation.maxLength}
                                    className="w-full rounded-xl border border-white/12 bg-[#07111F]/75 px-3.5 py-2 text-sm text-white outline-none focus:border-[#F5C451]/60"
                                    placeholder="输入名字"
                                />
                            </div>

                            {/* 松枝配色预设 */}
                            <div className="space-y-2">
                                <label className="flex items-center justify-between text-xs text-white/75">
                                    <span>松枝颜色</span>
                                    <span className="text-[11px] font-mono text-[#F5C451]">{treeColor.substring(0, 7)}</span>
                                </label>
                                <div className="flex flex-wrap items-center gap-2.5">
                                    {COLOR_CONFIG.tree.presets.map(({ hex, name }) => (
                                        <button
                                            key={hex}
                                            type="button"
                                            onClick={() => setTreeColor(hex)}
                                            aria-label={`Select color ${name}`}
                                            title={name}
                                            className={`h-8 w-8 rounded-full border-2 transition-all ${
                                                treeColor.toLowerCase().startsWith(hex.toLowerCase())
                                                    ? 'border-white scale-110 shadow-[0_0_12px_rgba(255,255,255,0.4)]'
                                                    : 'border-transparent opacity-80 hover:opacity-100'
                                            }`}
                                            style={{ backgroundColor: hex }}
                                        />
                                    ))}
                                    <div className="relative h-8 w-8">
                                        <input
                                            type="color"
                                            value={treeColor}
                                            onChange={(e) => setTreeColor(e.target.value)}
                                            className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                                            aria-label="Custom color picker"
                                        />
                                        <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-white/10">
                                            <Palette size={15} className="text-white/80" />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* 光环暖色 */}
                            <div className="space-y-2">
                                <label className="flex items-center justify-between text-xs text-white/75">
                                    <span>暖金光环颜色</span>
                                    <span className="text-[11px] font-mono text-[#F5C451]">{magicDustColor.substring(0, 7)}</span>
                                </label>
                                <div className="flex flex-wrap items-center gap-2.5">
                                    {COLOR_CONFIG.magicDust.presets.map(({ hex, name }) => (
                                        <button
                                            key={hex}
                                            type="button"
                                            onClick={() => setMagicDustColor(hex)}
                                            aria-label={`Select magic dust color ${name}`}
                                            title={name}
                                            className={`h-7 w-7 rounded-full border-2 transition-all ${
                                                magicDustColor.toLowerCase().startsWith(hex.toLowerCase())
                                                    ? 'border-white scale-110 shadow-[0_0_12px_rgba(255,255,255,0.4)]'
                                                    : 'border-transparent opacity-80 hover:opacity-100'
                                            }`}
                                            style={{ backgroundColor: hex }}
                                        />
                                    ))}
                                </div>
                            </div>

                            {/* 滑块 */}
                            <div className="space-y-3 pt-1">
                                <div className="space-y-1.5">
                                    <label className="flex justify-between text-xs text-white/70">
                                        <span>松枝粒子数量</span>
                                        <span className="font-mono text-[#F5C451]">{localParticleCount.toLocaleString()}</span>
                                    </label>
                                    <input
                                        type="range"
                                        min={INTERACTION_CONFIG.controls.ranges.particleCount.min}
                                        max={INTERACTION_CONFIG.controls.ranges.particleCount.max}
                                        step={INTERACTION_CONFIG.controls.ranges.particleCount.step}
                                        value={localParticleCount}
                                        onChange={(e) => setLocalParticleCount(parseInt(e.target.value, 10))}
                                        className="w-full accent-[#F5C451] cursor-pointer"
                                        aria-label="Adjust particle count"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="flex justify-between text-xs text-white/70">
                                        <span>照片海数量</span>
                                        <span className="font-mono text-[#F5C451]">{localPhotoCount.toLocaleString()}</span>
                                    </label>
                                    <input
                                        type="range"
                                        min={INTERACTION_CONFIG.controls.ranges.photoCount.min}
                                        max={INTERACTION_CONFIG.controls.ranges.photoCount.max}
                                        step={INTERACTION_CONFIG.controls.ranges.photoCount.step}
                                        value={localPhotoCount}
                                        onChange={(e) => setLocalPhotoCount(parseInt(e.target.value, 10))}
                                        className="w-full accent-[#F5C451] cursor-pointer"
                                        aria-label="Adjust photo count"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="flex justify-between text-xs text-white/70">
                                        <span>圣诞树旋转速度</span>
                                        <span className="font-mono text-[#F5C451]">{uiState.config.rotationSpeed.toFixed(1)}</span>
                                    </label>
                                    <input
                                        type="range"
                                        min={INTERACTION_CONFIG.controls.ranges.rotationSpeed.min}
                                        max={INTERACTION_CONFIG.controls.ranges.rotationSpeed.max}
                                        step={INTERACTION_CONFIG.controls.ranges.rotationSpeed.step}
                                        value={uiState.config.rotationSpeed}
                                        onChange={(e) => updateConfig('rotationSpeed', parseFloat(e.target.value))}
                                        className="w-full accent-[#F5C451] cursor-pointer"
                                        aria-label="Adjust rotation speed"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="flex justify-between text-xs text-white/70">
                                        <span>照片卡片大小</span>
                                        <span className="font-mono text-[#F5C451]">{uiState.config.photoSize.toFixed(1)}</span>
                                    </label>
                                    <input
                                        type="range"
                                        min={INTERACTION_CONFIG.controls.ranges.photoSize.min}
                                        max={INTERACTION_CONFIG.controls.ranges.photoSize.max}
                                        step={INTERACTION_CONFIG.controls.ranges.photoSize.step}
                                        value={uiState.config.photoSize}
                                        onChange={(e) => updateConfig('photoSize', parseFloat(e.target.value))}
                                        className="w-full accent-[#F5C451] cursor-pointer"
                                        aria-label="Adjust photo scale"
                                    />
                                </div>
                            </div>

                            {/* 背景音乐（在面板内部，收起面板即一并收起） */}
                            <div className="space-y-2 pt-1">
                                <label className="flex items-center gap-1.5 text-xs text-white/75">
                                    <Music size={14} className="text-[#F5C451]" />
                                    <span>背景音乐</span>
                                </label>
                                <MusicSelect
                                    options={AUDIO_CONFIG.options}
                                    value={selectedAudioId}
                                    onChange={setSelectedAudioId}
                                />
                            </div>
                        </div>

                        {/* 上传专属照片 */}
                        <div className="space-y-3">
                            <p className="text-xs text-[#9ADBBF] tracking-wider">专属照片（{photos.length}）</p>
                            <label className="group relative flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-dashed border-[#F5C451]/35 bg-[#07111F]/60 p-4 transition-all hover:border-[#F5C451]/70 hover:bg-[#0D1B30]">
                                <Upload size={20} className="text-[#F5C451]" />
                                <span className="text-xs text-[#FFF3D6]">{isUploading ? `正在上传 ${uploadProgress}%` : '上传你和TA的照片'}</span>
                                <span className="text-[10px] text-white/45">默认展示专属回忆，上传后可换成自己的照片</span>
                                <input
                                    type="file"
                                    multiple
                                    accept="image/*"
                                    onChange={handleFileUpload}
                                    disabled={isUploading}
                                    className="hidden"
                                    aria-label="Upload photos"
                                />
                            </label>

                            <AnimatePresence>
                                {failedUploads.length > 0 && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0 }}
                                        className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-xs text-red-100"
                                        role="alert"
                                    >
                                        <div className="flex items-center gap-2 mb-1 font-medium">
                                            <AlertCircle size={14} className="text-red-300" />
                                            <span>{failedUploads.length} 张上传云端失败，已保存在本地预览</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setFailedUploads([])}
                                            className="mt-1 text-[11px] text-red-200 underline"
                                        >
                                            知道了
                                        </button>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {photos.length > 0 && (
                                <div className="grid max-h-28 grid-cols-4 gap-2 overflow-y-auto custom-scrollbar">
                                    {photos.map((p) => (
                                        <div key={p.id} className="aspect-square overflow-hidden rounded-lg ring-1 ring-white/20">
                                            <img src={p.url} alt="preview" className="h-full w-full object-cover" />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default Controls;
