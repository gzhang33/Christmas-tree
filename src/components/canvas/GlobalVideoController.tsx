import { useEffect } from 'react';
import { useStore } from '../../store/useStore';
import { ASSET_CONFIG } from '../../config/assets';
import { playVideo, stopVideo, initVideoSingleton, disposeVideoSingleton } from '../../utils/videoSingleton';

/**
 * GlobalVideoController
 * 将全局唯一 HTMLVideoElement 与交互状态同步（悬停/点击播放优先于特写照片），零多余渲染。
 */
export const GlobalVideoController = () => {
    const activePhoto = useStore((state) => state.activePhoto);
    const playingVideoInHover = useStore((state) => state.playingVideoInHover);
    const isExploded = useStore((state) => state.isExploded);

    useEffect(() => {
        initVideoSingleton();
        return () => { disposeVideoSingleton(); };
    }, []);

    useEffect(() => {
        if (!isExploded) {
            stopVideo();
            return;
        }

        if (playingVideoInHover) {
            void playVideo(playingVideoInHover.videoUrl).catch(() => { /* 自动播放被拦截时保持静音或忽略 */ });
            return;
        }

        if (activePhoto) {
            const memory = ASSET_CONFIG.memories.find(m => m.id === activePhoto.id);
            if (memory && memory.video) {
                void playVideo(memory.video).catch(() => {});
                return;
            }
        }

        stopVideo();
    }, [activePhoto, playingVideoInHover, isExploded]);

    return null;
};
