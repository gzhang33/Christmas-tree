import { FancyThemeId } from './themes';

/** London Noel 专属运行时状态（仅保留英伦雪夜） */
export const fancyRuntime = {
  theme: 'london' as FancyThemeId,
  weights: { london: 1 } as Record<FancyThemeId, number>,
  bloomIntensity: 0.46,
  openMemoir: null as null | ((open: boolean) => void),
  openDrawer: null as null | ((open: boolean) => void),
  memoirOpen: false,
  muted: false,
};
