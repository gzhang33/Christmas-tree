export type FancyThemeId = 'london';

export interface FancyMood {
  id: string;
  name: string;
  note: string;
  treeColor: string;
  dustColor: string;
  swatch: [string, string, string];
}

export interface FancyTheme {
  id: FancyThemeId;
  shortName: string;
  name: string;
  enName: string;
  directionLabel: string;
  story: string;
  bestFor: string;
  fancyPoints: string[];
  scene: {
    bg: string;
    fog: string;
    skyTop: string;
    skyHorizon: string;
    bloom: number;
    treeColor: string;
    dustColor: string;
  };
  ui: {
    accent: string;
    accent2: string;
    gold: string;
    surface: string;
    panelBg: string;
    text: string;
    muted: string;
    border: string;
    inputBg: string;
    inputText: string;
    btnBg: string;
    btnText: string;
    btnShadow: string;
    sliderAccent: string;
  };
  fonts: {
    display: string;
    heading: string;
    body: string;
  };
  copy: {
    ownerName?: string;
    cardKicker: string;
    heading: string;
    sub?: string;
    placeholder: string;
    cta: string;
    dockExplode: string;
    dockRestore: string;
    hintTree: string;
    hintExploded: string;
    drawerTitle: string;
    badge: string;
  };
  moods: FancyMood[];
}

const bodySans = "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, sans-serif";

export const FANCY_THEMES: Record<FancyThemeId, FancyTheme> = {
  london: {
    id: 'london',
    shortName: '伦敦',
    name: '英伦雪夜',
    enName: 'London Noel',
    directionLabel: '方向 C · 华丽叙事',
    story: '海德公园 Winter Wonderland：金色摩天轮灯环在树后转动，大本钟与塔桥剪影点亮河岸边。米字旗、巴士和柯基挂件终于回到了主场。',
    bestFor: '伦敦留学/旅行纪念、英伦情结或城市主题定制，故事感与资产契合度最高。',
    fancyPoints: ['3D 金色摩天轮光环 + 英伦吊舱', '大本钟/圣保罗/塔桥程序化天际线', 'Winter Wonderland 入场券票根弹窗', '黄铜剧场控制台 + 城市探照光束'],
    scene: {
      bg: '#081226',
      fog: '#122347',
      skyTop: '#060D22',
      skyHorizon: '#142544',
      bloom: 0.46,
      treeColor: '#1F8A5B',
      dustColor: '#F5C451',
    },
    ui: {
      accent: '#E9C46A',
      accent2: '#D8233A',
      gold: '#E9C46A',
      surface: 'rgba(10, 24, 54, 0.88)',
      panelBg: 'rgba(8, 20, 46, 0.97)',
      text: '#FFF8EA',
      muted: 'rgba(226, 215, 192, 0.68)',
      border: 'rgba(233, 196, 106, 0.38)',
      inputBg: 'rgba(6, 16, 38, 0.9)',
      inputText: '#FFF8EA',
      btnBg: 'linear-gradient(135deg, #E22D44 0%, #C41930 100%)',
      btnText: '#FFF8EA',
      btnShadow: '0 8px 0 #7A0F1D, 0 14px 28px rgba(200, 25, 48, 0.35)',
      sliderAccent: '#E9C46A',
    },
    fonts: {
      display: "Georgia, 'Times New Roman', serif",
      heading: "'Songti SC', 'STSong', 'SimSun', serif",
      body: bodySans,
    },
    copy: {
      cardKicker: 'WINTER WONDERLAND · LONDON',
      heading: '写下名字，领取圣诞夜入场券',
      placeholder: '持票人姓名',
      cta: '检票入场',
      dockExplode: '点亮照片海',
      dockRestore: '返回圣诞树',
      hintTree: '轻点圣诞树或下方按钮，让星光落成照片海',
      hintExploded: '点击照片定格或播放 · 双击空白返回',
      drawerTitle: '市集黄铜控制台',
      badge: '英伦雪夜',
    },
    moods: [
      { id: 'l1', name: '皇家松绿', note: '经典松绿配黄铜金环', treeColor: '#1F8A5B', dustColor: '#F5C451', swatch: ['#1F8A5B', '#F5C451', '#C8253D'] },
      { id: 'l2', name: '英伦浆果', note: '邮政红配暖金灯海', treeColor: '#C8253D', dustColor: '#FFD166', swatch: ['#8E1830', '#C8253D', '#FFD166'] },
      { id: 'l3', name: '薄荷冬青', note: '冬青绿松配冰蓝星光', treeColor: '#2A9D8F', dustColor: '#D4F5FF', swatch: ['#1D6E6E', '#2A9D8F', '#D4F5FF'] },
    ],
  },
};

export const THEME_ORDER: FancyThemeId[] = ['london'];

export const isFancyThemeId = (v: unknown): v is FancyThemeId => v === 'london';
