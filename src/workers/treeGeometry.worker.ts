import { computeEntityArrays, computeBaseArrays } from '../components/canvas/treeGeometryData';

self.onmessage = (e: MessageEvent) => {
    const { id, particleCount } = e.data as { id: number; particleCount: number };
    const t0 = performance.now();
    const entity = computeEntityArrays(particleCount);
    const base = computeBaseArrays(particleCount);
    const workerComputeMs = performance.now() - t0;
    const transfers: Transferable[] = [];
    for (const part of [entity, base]) {
        for (const arr of [part.positions, part.sizes, part.randoms, part.branchAngles, part.photoFlags, part.erosion, part.slots]) {
            transfers.push(arr.buffer as ArrayBuffer);
        }
    }
    (self as unknown as Worker).postMessage({ id, particleCount, entity, base, workerComputeMs }, transfers);
};
