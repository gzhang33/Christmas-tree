import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { FANCY_THEMES, FancyMood, FancyTheme, FancyThemeId } from './themes';
import { useStore } from '../store/useStore';
import { fancyRuntime } from './runtime';

type FancyContextValue = {
  themeId: FancyThemeId;
  theme: FancyTheme;
  activeMoodId: string;
  applyMood: (mood: FancyMood) => void;
};

const FancyContext = createContext<FancyContextValue | null>(null);

const LONDON = FANCY_THEMES.london;

export const FancyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeMoodId, setActiveMoodId] = useState<string>(LONDON.moods[0].id);
  const theme = LONDON;
  const themeId: FancyThemeId = 'london';

  const applyMood = useCallback((mood: FancyMood) => {
    setActiveMoodId(mood.id);
    const st = useStore.getState();
    st.setTreeColor(mood.treeColor);
    st.setMagicDustColor(mood.dustColor);
  }, []);

  useEffect(() => {
    fancyRuntime.theme = 'london';
    fancyRuntime.weights.london = 1;
    fancyRuntime.bloomIntensity = theme.scene.bloom;
    document.documentElement.style.setProperty('--fancy-accent', theme.ui.accent);
    document.documentElement.style.setProperty('--fancy-bg', theme.scene.bg);
    document.documentElement.style.setProperty('--fancy-panel', theme.ui.panelBg);
    document.documentElement.style.setProperty('--fancy-text', theme.ui.text);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', theme.scene.bg);

    // 每次加载强制应用伦敦主题配色，覆盖旧版本 localStorage 里残留的极光/壁炉颜色
    const st = useStore.getState();
    st.setTreeColor(theme.scene.treeColor);
    st.setMagicDustColor(theme.scene.dustColor);
    setActiveMoodId(theme.moods[0].id);
  }, [theme]);

  const value = useMemo(
    () => ({ themeId, theme, activeMoodId, applyMood }),
    [activeMoodId, applyMood]
  );

  return <FancyContext.Provider value={value}>{children}</FancyContext.Provider>;
};

export const useFancy = (): FancyContextValue => {
  const ctx = useContext(FancyContext);
  if (!ctx) throw new Error('useFancy must be used within FancyProvider');
  return ctx;
};
