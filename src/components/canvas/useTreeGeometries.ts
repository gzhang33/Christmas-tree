/**
 * useTreeGeometries - 树粒子几何异步生成 Hook（内联 Web Worker 优先，失败/超时自动主线程兜底）
 *
 * - 首次挂载同步构建一次保证首帧就有正确树形（与 V2 完全一致的位置与调色板）
 * - 滑块改变 particleCount 时防抖 140ms 发给内联 Worker 在独立线程纯数组计算，transfer 零拷贝传回
 * - 主线程只做 O(N) 包装 BufferAttribute 与 slotLists + 上色（零贝塞尔/采样重算）
 * - 暴露 window.__treeGeoStats / __treeGeoVerifyHash 供实测验证 Worker 与主线程结果位级一致
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import TreeGeometryWorker from '../../workers/treeGeometry.worker?worker&inline';
import { useStore } from '../../store/useStore';
import {
    computeEntityArrays,
    computeBaseArrays,
    buildTreeGeometryFromArrays,
    applyPaletteFast,
    hashPositions,
} from './treeGeometryData';

export interface TreeGeometries {
    entityGeo: THREE.BufferGeometry;
    baseGeo: THREE.BufferGeometry;
}

const applyCurrentPalette = (entityGeo: THREE.BufferGeometry, baseGeo: THREE.BufferGeometry) => {
    const hex = useStore.getState().treeColor;
    applyPaletteFast(entityGeo, hex);
    applyPaletteFast(baseGeo, hex);
};

function buildOnMainThread(particleCount: number, mode: string, workerComputeMs = 0): TreeGeometries {
    const t0 = performance.now();
    const entity = computeEntityArrays(particleCount);
    const base = computeBaseArrays(particleCount);
    const t1 = performance.now();
    const entityGeo = buildTreeGeometryFromArrays(entity, 'entity');
    const baseGeo = buildTreeGeometryFromArrays(base, 'base');
    applyCurrentPalette(entityGeo, baseGeo);
    const t2 = performance.now();
    (window as any).__treeGeoStats = {
        mode,
        particleCount,
        workerComputeMs: Number(workerComputeMs.toFixed(2)),
        mainComputeMs: Number((t1 - t0).toFixed(2)),
        mainThreadBuildApplyMs: Number((t2 - t1).toFixed(2)),
        positionHash: hashPositions(entity.positions),
        updatedAt: Date.now(),
    };
    return { entityGeo, baseGeo };
}

export function useTreeGeometries(particleCount: number): TreeGeometries {
    const [geos, setGeos] = useState<TreeGeometries>(() => {
        const g = buildOnMainThread(particleCount, 'sync-init');
        (window as any).__treeGeoVerifyHash = (n: number) => hashPositions(computeEntityArrays(n).positions);
        return g;
    });

    const workerRef = useRef<Worker | null>(null);
    const workerFailedRef = useRef(false);
    const reqIdRef = useRef(1);
    const lastBuiltCountRef = useRef(particleCount);
    const committedRef = useRef<TreeGeometries>(geos);

    // 创建 Worker 单例（组件卸载时终止）
    useEffect(() => {
        let w: Worker | null = null;
        try {
            w = new TreeGeometryWorker();
            workerRef.current = w;
        } catch (err) {
            console.warn('[tree-geometry] Worker 构造失败，使用主线程兜底', err);
            workerFailedRef.current = true;
            workerRef.current = null;
        }
        return () => {
            if (w) {
                try { w.terminate(); } catch { /* noop */ }
            }
            workerRef.current = null;
        };
    }, []);

    // particleCount 变化：防抖后交 Worker 计算
    useEffect(() => {
        if (particleCount === lastBuiltCountRef.current) return;

        const timer = window.setTimeout(() => {
            if (particleCount === lastBuiltCountRef.current) return;
            const reqId = ++reqIdRef.current;
            const w = workerRef.current;

            // 安全看门狗：Worker 若 3 秒未响应，主线程兜底并标记失败，之后不再卡死
            let watchdog: number | undefined;
            const runFallback = () => {
                if (reqId !== reqIdRef.current) return;
                lastBuiltCountRef.current = particleCount;
                workerFailedRef.current = true;
                try { w?.terminate(); } catch { /* noop */ }
                if (workerRef.current === w) workerRef.current = null;
                const next = buildOnMainThread(particleCount, 'fallback');
                setGeos(next);
            };

            if (w && !workerFailedRef.current) {
                w.onmessage = (ev: MessageEvent) => {
                    const data = ev.data;
                    if (!data || data.id !== reqIdRef.current) return;
                    if (watchdog !== undefined) window.clearTimeout(watchdog);
                    if (data.particleCount === lastBuiltCountRef.current) return;
                    lastBuiltCountRef.current = data.particleCount;

                    const t0 = performance.now();
                    const entityGeo = buildTreeGeometryFromArrays(data.entity, 'entity');
                    const baseGeo = buildTreeGeometryFromArrays(data.base, 'base');
                    applyCurrentPalette(entityGeo, baseGeo);
                    const buildMs = performance.now() - t0;
                    const positionHash = hashPositions(data.entity.positions as Float32Array);

                    (window as any).__treeGeoStats = {
                        mode: 'worker',
                        particleCount: data.particleCount,
                        workerComputeMs: Number(data.workerComputeMs.toFixed(2)),
                        mainThreadBuildApplyMs: Number(buildMs.toFixed(2)),
                        positionHash,
                        updatedAt: Date.now(),
                    };

                    setGeos({ entityGeo, baseGeo });
                };
                w.onerror = (err) => {
                    err.preventDefault?.();
                    if (watchdog !== undefined) window.clearTimeout(watchdog);
                    runFallback();
                };
                watchdog = window.setTimeout(runFallback, 3000);
                w.postMessage({ id: reqId, particleCount });
            } else {
                runFallback();
            }
        }, 140);

        return () => window.clearTimeout(timer);
    }, [particleCount]);

    // React 提交新几何挂载完成后，再释放上一套已提交几何（杜绝 commit 前释放导致 1 帧空窗）
    useEffect(() => {
        const prev = committedRef.current;
        if (prev !== geos) {
            committedRef.current = geos;
            prev.entityGeo.dispose();
            prev.baseGeo.dispose();
        }
    }, [geos]);

    // 卸载兜底释放当前已提交几何
    useEffect(() => {
        return () => {
            reqIdRef.current++;
            committedRef.current.entityGeo.dispose();
            committedRef.current.baseGeo.dispose();
        };
    }, []);

    return geos;
}
