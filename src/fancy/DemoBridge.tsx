import { useEffect } from 'react';
import { useStore } from '../store/useStore';
import { fancyRuntime } from './runtime';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const waitUntil = async (fn: () => boolean, timeoutMs = 10000) => {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    if (fn()) return true;
    await sleep(80);
  }
  return fn();
};

export type DemoScene = 'modal' | 'text' | 'tree' | 'exploded' | 'controls' | 'memoir';

export const jumpDemoScene = async (scene: DemoScene): Promise<void> => {
  const st = useStore.getState;

  if (scene === 'modal') {
    fancyRuntime.openMemoir?.(false);
    fancyRuntime.openDrawer?.(false);
    useStore.setState({
      isExploded: false,
      activePhoto: null,
      playingVideoInHover: null,
      hoveredPhotoInstanceId: null,
      isResetLocked: false,
      userName: null,
      landingPhase: 'input',
      usernameTransitionComplete: false,
      treeMorphState: 'idle',
      treeProgress: 0,
      textParticlePhase: 'hidden',
    });
    await sleep(650);
    return;
  }

  if (scene === 'text') {
    fancyRuntime.openMemoir?.(false);
    fancyRuntime.openDrawer?.(false);
    useStore.setState({
      isExploded: false,
      activePhoto: null,
      playingVideoInHover: null,
      isResetLocked: false,
      userName: st().userName || '小志',
      landingPhase: 'entrance',
      usernameTransitionComplete: false,
      textParticlePhase: 'forming',
    });
    await waitUntil(() => {
      const s = st();
      return s.landingPhase === 'text' && (s.textParticlePhase === 'visible' || s.textParticlePhase === 'forming');
    }, 9000);
    await sleep(1700);
    return;
  }

  const ensureTree = async () => {
    fancyRuntime.openMemoir?.(false);
    fancyRuntime.openDrawer?.(false);
    useStore.setState({
      isExploded: false,
      activePhoto: null,
      playingVideoInHover: null,
      hoveredPhotoInstanceId: null,
      isResetLocked: false,
      userName: st().userName || '小志',
      landingPhase: 'tree',
      usernameTransitionComplete: true,
      textParticlePhase: 'dust',
      treeMorphState: 'morphing-in',
    });
    await waitUntil(() => {
      const s = st();
      return s.landingPhase === 'tree' && s.treeMorphState === 'idle' && Math.abs(s.treeProgress) < 0.02;
    }, 9000);
    await sleep(900);
  };

  if (scene === 'tree') {
    await ensureTree();
    return;
  }

  if (scene === 'exploded') {
    if (st().landingPhase !== 'tree' || (!st().isExploded && st().treeMorphState !== 'idle')) {
      await ensureTree();
    } else if (st().isExploded) {
      await waitUntil(() => st().treeMorphState === 'idle', 6000);
      return;
    }
    if (st().isExploded) return;
    st().triggerExplosion();
    await waitUntil(() => {
      const s = st();
      return s.isExploded && s.treeMorphState === 'idle' && s.treeProgress > 0.97;
    }, 10000);
    await sleep(900);
    return;
  }

  if (scene === 'memoir') {
    await ensureTree();
    fancyRuntime.openMemoir?.(true);
    await sleep(650);
    return;
  }

  if (scene === 'controls') {
    await ensureTree();
    fancyRuntime.openDrawer?.(true);
    await sleep(550);
  }
};

export const DemoBridge: React.FC = () => {
  useEffect(() => {
    const api = {
      jump: jumpDemoScene,
      setTheme: (id: string) => {
        if (id !== 'london') return;
        fancyRuntime.theme = 'london';
      },
      setPhotoCount: (n: number) => useStore.getState().setPhotoCount(Math.max(1, Math.min(300, Math.round(n)))),
      setParticleCount: (n: number) => useStore.getState().setParticleCount(Math.max(1000, Math.round(n))),
      getState: () => ({
        theme: fancyRuntime.theme,
        landingPhase: useStore.getState().landingPhase,
        isExploded: useStore.getState().isExploded,
        treeMorphState: useStore.getState().treeMorphState,
        userName: useStore.getState().userName,
      }),
    };
    (window as unknown as { __demo: typeof api; __demoReady: boolean }).__demo = api;
    (window as unknown as { __demoReady: boolean }).__demoReady = true;

    const onMsg = async (e: MessageEvent) => {
      const d = e.data;
      if (!d || d.type !== 'xmas-demo') return;
      if (d.action === 'setTheme' && d.theme === 'london') {
        api.setTheme(d.theme);
        await sleep(450);
      } else if (d.action === 'jump') {
        await jumpDemoScene(d.scene as DemoScene);
      } else if (d.action === 'getState') {
        // 仅读取状态，无需额外等待
      } else {
        return;
      }
      try {
        const target = e.origin && e.origin !== 'null' ? e.origin : '*';
        window.parent.postMessage({ type: 'xmas-demo-done', id: d.id, scene: d.scene, theme: fancyRuntime.theme, state: api.getState() }, target);
      } catch {}
    };
    window.addEventListener('message', onMsg);

    const params = new URLSearchParams(window.location.search);
    const sceneParam = params.get('scene') as DemoScene | null;
    if (sceneParam && ['modal', 'text', 'tree', 'exploded', 'controls', 'memoir'].includes(sceneParam)) {
      const t = window.setTimeout(() => {
        void jumpDemoScene(sceneParam);
      }, 700);
      return () => {
        window.clearTimeout(t);
        window.removeEventListener('message', onMsg);
      };
    }

    return () => window.removeEventListener('message', onMsg);
  }, []);

  return null;
};

export default DemoBridge;
