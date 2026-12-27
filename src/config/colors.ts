/**
 * Color Configuration
 * 圣诞树主题色板与静态配色
 */
import * as THREE from 'three';

export interface ColorPreset {
  hex: string;
  name: string;
}

export const COLOR_CONFIG = {
  tree: {
    presets: [
      { hex: '#22A06B', name: '松绿暖金' },
      { hex: '#E5A93B', name: '香槟流金' },
      { hex: '#C92A35', name: '圣诞浆果' },
      { hex: '#3A86C8', name: '冰蓝星夜' },
      { hex: '#8B5CF6', name: '极光暮紫' },
      { hex: '#E8EEF5', name: '初雪银白' },
    ] as readonly ColorPreset[],
    default: '#22A06B',
  },

  magicDust: {
    presets: [
      { hex: '#F2C14E', name: '暖金' },
      { hex: '#FF9F68', name: '蜜橘' },
      { hex: '#7DD3A8', name: '薄荷绿' },
      { hex: '#93C5FD', name: '星光蓝' },
      { hex: '#F472B6', name: '玫瑰粉' },
      { hex: '#FFFAF0', name: '雪白' },
    ] as readonly ColorPreset[],
    default: '#F2C14E',
  },

  static: {
    white: new THREE.Color('#FFFFFF'),
    cream: new THREE.Color('#FFF3D6'),
    gold: new THREE.Color('#F5C451'),
    silver: new THREE.Color('#DCE5F0'),
    pearl: new THREE.Color('#FFF7E8'),
    ukRed: new THREE.Color('#C8102E'),
    ukBlue: new THREE.Color('#012169'),
    londonRed: new THREE.Color('#CC0000'),
    corgiTan: new THREE.Color('#D4A574'),
    warmGold: new THREE.Color('#F6B93B'),
    deepRed: new THREE.Color('#C0392B'),
  },
} as const;

export const TREE_COLORS = COLOR_CONFIG.tree.presets.map(preset => preset.hex);

export const TREE_COLOR_NAMES = COLOR_CONFIG.tree.presets.reduce((acc, preset) => {
  acc[preset.hex] = preset.name;
  return acc;
}, {} as Record<string, string>);
