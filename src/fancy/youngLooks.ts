/**
 * 20–30 岁年轻用户偏好三方向实时风格层（基于公开大数据趋势报告映射）
 * 通过 URL 参数 ?look=cool | deco | poet 激活；不传参时完全保持原英伦雪夜 V4.7 不变。
 */
import { FANCY_THEMES, FancyMood, FancyTheme } from './themes';

export type YoungLookId = 'cool' | 'deco' | 'poet';

export interface YoungLook {
  id: YoungLookId;
  label: string;
  skyWeights: [number, number, number];
  moonGlowCol: [number, number, number];
  moonDiscCol: [number, number, number];
  horizonGlowCol: [number, number, number];
  beadCore: string;
  beadTail: string;
  bokehTint: string;
  backdropTint: string;
  eyeRingColor: string;
  eyeRing2Color: string;
  themePatch: {
    scene: Partial<FancyTheme['scene']>;
    ui: Partial<FancyTheme['ui']>;
    copy: Partial<FancyTheme['copy']>;
    fonts?: Partial<FancyTheme['fonts']>;
    moods: FancyMood[];
  };
}

const bodySans = "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, sans-serif";

export const YOUNG_LOOKS: Record<YoungLookId, YoungLook> = {
  cool: {
    id: 'cool',
    label: '冰川极光 Cool Blue',
    skyWeights: [1.0, 0, 1],
    moonGlowCol: [0.35, 0.88, 0.95],
    moonDiscCol: [0.88, 0.99, 1.0],
    horizonGlowCol: [0.25, 0.85, 0.92],
    beadCore: '#EEFFFF',
    beadTail: '#5AD8FF',
    bokehTint: '0.72, 0.95, 1.0',
    backdropTint: '#BCEBFF',
    eyeRingColor: '#7CF2FF',
    eyeRing2Color: '#9B8CFF',
    themePatch: {
      scene: {
        bg: '#0B1833',
        fog: '#142B4D',
        skyTop: '#091236',
        skyHorizon: '#1B4168',
        bloom: 0.58,
        treeColor: '#1B8E8A',
        dustColor: '#BEF4FF',
      },
      ui: {
        accent: '#7CE8FF',
        accent2: '#8F7BFF',
        gold: '#7CE8FF',
        text: '#ECFBFF',
        muted: 'rgba(206, 240, 255, 0.76)',
        btnBg: 'linear-gradient(135deg, #2ED3E6 0%, #6D6FF7 100%)',
        btnText: '#071A2E',
        sliderAccent: '#7CE8FF',
        panelBg: 'rgba(14, 34, 66, 0.86)',
      },
      fonts: { body: bodySans, heading: "'PingFang SC', 'Hiragino Sans GB', system-ui, sans-serif" },
      copy: {
        cardKicker: 'COOL BLUE · AURORA',
        badge: '冰川极光',
        dockExplode: '解锁极光照片海',
        drawerTitle: '极光氛围工坊',
      },
      moods: [
        { id: 'c1', name: '冰川青蓝', note: 'Cool Blue 冰蓝配极光青', treeColor: '#1B8E8A', dustColor: '#BEF4FF', swatch: ['#1B8E8A', '#7CE8FF', '#6D6FF7'] },
        { id: 'c2', name: '极光幻紫', note: '薰衣草紫配薄荷青星点', treeColor: '#5E54B8', dustColor: '#B9FFF0', swatch: ['#5E54B8', '#7CE8FF', '#C9B8FF'] },
        { id: 'c3', name: '落日珊瑚', note: '柔和霓虹珊瑚配冰青', treeColor: '#2B6F86', dustColor: '#FF9E8E', swatch: ['#FF8B7B', '#7CE8FF', '#2B6F86'] },
      ],
    },
  },
  deco: {
    id: 'deco',
    label: '暗夜黑金 Deco Noir',
    skyWeights: [0, 0, 1],
    moonGlowCol: [0.95, 0.62, 0.28],
    moonDiscCol: [1.0, 0.88, 0.62],
    horizonGlowCol: [0.92, 0.32, 0.22],
    beadCore: '#FFF4D6',
    beadTail: '#F0AE4B',
    bokehTint: '1.0, 0.86, 0.58',
    backdropTint: '#E8B39E',
    eyeRingColor: '#F2C76E',
    eyeRing2Color: '#C94658',
    themePatch: {
      scene: {
        bg: '#11080E',
        fog: '#2B1020',
        skyTop: '#0A060C',
        skyHorizon: '#3A1124',
        bloom: 0.50,
        treeColor: '#155643',
        dustColor: '#FFD36B',
      },
      ui: {
        accent: '#F0C977',
        accent2: '#B31D3C',
        gold: '#F0C977',
        text: '#FAF0DC',
        muted: 'rgba(232, 210, 172, 0.72)',
        btnBg: 'linear-gradient(135deg, #F3D28B 0%, #D6A44E 100%)',
        btnText: '#1E0B10',
        sliderAccent: '#F0C977',
        panelBg: 'rgba(20, 11, 17, 0.94)',
      },
      fonts: { heading: "Didot, 'Bodoni MT', Georgia, 'Songti SC', serif" },
      copy: {
        ownerName: 'Gianni',
        cardKicker: 'NEO DECO · 1926 REVIVAL',
        badge: '黑金剧场',
        dockExplode: '开启黑金盛宴',
        drawerTitle: '装饰主义金工坊',
      },
      moods: [
        { id: 'd1', name: '翡翠黄铜', note: '墨翡翠松配高亮黄铜', treeColor: '#155643', dustColor: '#FFD36B', swatch: ['#155643', '#F0C977', '#8E1730'] },
        { id: 'd2', name: '勃艮第红', note: '丝绒酒红配香槟金', treeColor: '#8E1730', dustColor: '#FFE09E', swatch: ['#8E1730', '#F3D28B', '#2A0B16'] },
        { id: 'd3', name: '曜石白银', note: '深松墨绿配铂金银光', treeColor: '#1D3B34', dustColor: '#FFF6E0', swatch: ['#1D3B34', '#FFF3D6', '#E8C87A'] },
      ],
    },
  },
  poet: {
    id: 'poet',
    label: '暖冬诗人 Poetcore',
    skyWeights: [0, 0.32, 1],
    moonGlowCol: [1.0, 0.66, 0.30],
    moonDiscCol: [1.0, 0.92, 0.74],
    horizonGlowCol: [1.0, 0.62, 0.26],
    beadCore: '#FFF8E8',
    beadTail: '#F2A03D',
    bokehTint: '1.0, 0.86, 0.64',
    backdropTint: '#FFD1A6',
    eyeRingColor: '#FFC978',
    eyeRing2Color: '#F4A261',
    themePatch: {
      scene: {
        bg: '#2A1E22',
        fog: '#4C332C',
        skyTop: '#261C26',
        skyHorizon: '#7C4E2E',
        bloom: 0.46,
        treeColor: '#2E6E47',
        dustColor: '#FFBA5C',
      },
      ui: {
        accent: '#9E2B25',
        accent2: '#C86B3C',
        gold: '#B98044',
        text: '#3B2820',
        muted: 'rgba(86, 58, 40, 0.75)',
        btnBg: 'linear-gradient(135deg, #A8322D 0%, #8B201E 100%)',
        btnText: '#FFF6E8',
        sliderAccent: '#9E2B25',
        panelBg: 'rgba(247, 238, 221, 0.96)',
      },
      fonts: { heading: "'Songti SC', 'STSong', Georgia, serif" },
      copy: {
        cardKicker: 'POETCORE · LETTER TO LONDON',
        badge: '暖冬来信',
        dockExplode: '拆开圣诞来信',
        drawerTitle: '手账与来信工坊',
      },
      moods: [
        { id: 'p1', name: '暖松琥珀', note: '壁炉暖绿配蜜糖琥珀灯', treeColor: '#2E6E47', dustColor: '#FFBA5C', swatch: ['#2E6E47', '#FFBA5C', '#A8322D'] },
        { id: 'p2', name: '肉桂可可', note: '焦糖棕配奶油灯光', treeColor: '#8C5232', dustColor: '#FFE2AE', swatch: ['#8C5232', '#FFE2AE', '#5C3A28'] },
        { id: 'p3', name: '火漆冬青', note: '深冬青绿配火漆红金', treeColor: '#1E4D3B', dustColor: '#FFD98E', swatch: ['#1E4D3B', '#D6453B', '#FFD98E'] },
      ],
    },
  },
};

const getLookId = (): YoungLookId | 'london' | null => {
  if (typeof window === 'undefined') return 'deco';
  const raw = new URLSearchParams(window.location.search).get('look');
  if (raw === 'cool' || raw === 'deco' || raw === 'poet' || raw === 'london') return raw;
  return 'deco'; // 用户拍板：默认正式启用「Gianni · 黑金圣诞剧场」
};

let activeLook: YoungLook | null = null;

export const getYoungLook = (): YoungLook | null => activeLook;

const SKIN_CSS: Record<YoungLookId, string> = {
  cool: `
    [data-look="cool"] [data-ui-part="badge"],
    [data-look="cool"] [data-ui-part="dock"],
    [data-look="cool"] [data-ui-part="icon-btn"] {
      background: linear-gradient(145deg, rgba(20, 48, 88, 0.62), rgba(12, 26, 56, 0.72)) !important;
      border: 1px solid rgba(124, 232, 255, 0.48) !important;
      box-shadow: 0 10px 34px rgba(16, 120, 180, 0.24), inset 0 1px 0 rgba(210, 248, 255, 0.22) !important;
      border-radius: 20px !important;
      backdrop-filter: blur(20px) saturate(1.3) !important;
    }
    [data-look="cool"] [data-ui-part="primary-btn"] {
      box-shadow: 0 6px 24px rgba(70, 210, 235, 0.38) !important;
      border: 1px solid rgba(220, 252, 255, 0.65) !important;
      border-radius: 14px !important;
      color: #071A2E !important;
    }
    [data-look="cool"] [data-ui-part="secondary-btn"] {
      background: rgba(28, 66, 110, 0.52) !important;
      border: 1px solid rgba(124, 232, 255, 0.35) !important;
      color: #D8F8FF !important;
      border-radius: 14px !important;
    }
    [data-look="cool"] [data-ui-part="drawer"] {
      background: linear-gradient(180deg, rgba(16, 40, 76, 0.96), rgba(10, 22, 50, 0.98)) !important;
      border: 1.5px solid rgba(124, 232, 255, 0.55) !important;
      box-shadow: 0 28px 80px rgba(0, 10, 30, 0.6), inset 0 1px 0 rgba(200, 245, 255, 0.2) !important;
      border-radius: 24px !important;
    }
    [data-look="cool"] [data-ui-part="hint"] {
      background: rgba(18, 50, 88, 0.62) !important;
      border: 1px solid rgba(124, 232, 255, 0.38) !important;
      color: #E4FBFF !important;
    }
  `,
  deco: `
    [data-look="deco"] [data-ui-part="hint"] { background: rgba(20, 10, 16, 0.86) !important; border: 1px solid rgba(240, 201, 119, 0.5) !important; color: #F2CE82 !important; }

    [data-look="deco"] [data-ui-part="badge"],
    [data-look="deco"] [data-ui-part="dock"],
    [data-look="deco"] [data-ui-part="icon-btn"] {
      background: linear-gradient(180deg, rgba(28, 14, 20, 0.94), rgba(14, 8, 12, 0.96)) !important;
      border: 1px solid rgba(240, 201, 119, 0.85) !important;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55), inset 0 0 0 3px rgba(14, 8, 12, 1), inset 0 0 0 4px rgba(240, 201, 119, 0.24) !important;
      border-radius: 3px !important;
    }
    [data-look="deco"] [data-ui-part="badge"] { letter-spacing: 0.12em; }
    [data-look="deco"] [data-ui-part="primary-btn"] {
      box-shadow: 0 6px 22px rgba(240, 201, 119, 0.24) !important;
      border: 1px solid #FFF0C4 !important;
      border-radius: 2px !important;
      color: #1E0B10 !important;
      letter-spacing: 0.18em !important;
    }
    [data-look="deco"] [data-ui-part="secondary-btn"] {
      background: rgba(122, 20, 45, 0.55) !important;
      border: 1px solid rgba(240, 201, 119, 0.65) !important;
      color: #F5D58E !important;
      border-radius: 2px !important;
    }
    [data-look="deco"] [data-ui-part="drawer"] {
      background: linear-gradient(180deg, rgba(28, 13, 20, 0.98), rgba(13, 7, 11, 0.99)) !important;
      border: 1px solid rgba(240, 201, 119, 0.85) !important;
      border-radius: 4px !important;
    }
  `,
  poet: `
    [data-look="poet"] [data-ui-part="hint"] { background: rgba(248, 239, 224, 0.94) !important; border: 1px solid rgba(164, 118, 68, 0.55) !important; color: #4A2F1F !important; }

    [data-look="poet"] [data-ui-part="badge"],
    [data-look="poet"] [data-ui-part="dock"],
    [data-look="poet"] [data-ui-part="icon-btn"] {
      background: linear-gradient(175deg, rgba(250, 243, 230, 0.96), rgba(241, 227, 203, 0.96)) !important;
      border: 1.5px solid rgba(164, 118, 68, 0.72) !important;
      box-shadow: 0 10px 28px rgba(34, 18, 8, 0.32), inset 0 0 0 3px rgba(250, 243, 230, 0.9), inset 0 0 0 4px rgba(164, 118, 68, 0.22) !important;
      border-radius: 8px !important;
      color: #5A3A24 !important;
      backdrop-filter: blur(12px) !important;
    }
    [data-look="poet"] [data-ui-part="badge"] div:first-child { color: #9E2B25 !important; }
    [data-look="poet"] [data-ui-part="badge"] span.bg-\\[\\#E9C46A\\] { background: #9E2B25 !important; }
    [data-look="poet"] [data-ui-part="primary-btn"] {
      box-shadow: 0 4px 14px rgba(158, 43, 37, 0.35) !important;
      border: 1px solid rgba(255, 220, 180, 0.55) !important;
      border-radius: 6px !important;
      color: #FFF6E8 !important;
    }
    [data-look="poet"] [data-ui-part="secondary-btn"],
    [data-look="poet"] [data-ui-part="dock"] button.border {
      background: rgba(232, 212, 182, 0.65) !important;
      border: 1px solid rgba(164, 118, 68, 0.5) !important;
      color: #6B3F27 !important;
      border-radius: 6px !important;
    }
    [data-look="poet"] [data-ui-part="drawer"] {
      background: linear-gradient(180deg, rgba(250, 243, 230, 0.98), rgba(240, 226, 202, 0.99)) !important;
      border: 1.5px solid rgba(164, 118, 68, 0.78) !important;
      color: #3B2820 !important;
      box-shadow: 0 24px 70px rgba(25, 12, 4, 0.45) !important;
      border-radius: 10px !important;
    }
  `,
};

export const applyYoungLookFromUrl = (): void => {
  const id = getLookId();
  if (!id || id === 'london') return;
  const look = YOUNG_LOOKS[id];
  activeLook = look;
  const base = FANCY_THEMES.london;
  base.scene = { ...base.scene, ...look.themePatch.scene };
  base.ui = { ...base.ui, ...look.themePatch.ui };
  base.copy = { ...base.copy, ...look.themePatch.copy };
  base.fonts = { ...base.fonts, ...look.themePatch.fonts };
  base.moods = look.themePatch.moods;
  base.name = look.id === 'cool' ? '冰川极光' : look.id === 'deco' ? '黑金圣诞剧场' : '暖冬圣诞来信';

  document.documentElement.dataset.look = id;
  document.documentElement.style.setProperty('--fancy-accent', base.ui.accent);
  document.documentElement.style.setProperty('--fancy-bg', base.scene.bg);
  document.documentElement.style.setProperty('--fancy-text', base.ui.text);

  const style = document.createElement('style');
  style.dataset.youngLook = id;
  style.textContent = SKIN_CSS[id];
  document.head.appendChild(style);
};
