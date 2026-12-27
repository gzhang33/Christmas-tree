/**
 * London Noel · 深度伦敦夜景背景（V2 全量重制）
 * 1. 4096×640 超高清双层天际线：建筑剪影层 + 独立灯火层
 *    - 左缘：塔桥（蓝色钢索、哥特双塔、悬索灯链、金色桥面路灯）
 *    - 左岸：伦敦眼 3D 摩天轮（A 字钢支架、双圆环、吊舱内暖灯、跑马追光灯泡）
 *    - 中景：圣保罗大教堂（鼓座柱廊、穹顶肋线、采光亭与金十字）、西敏寺哥特尖顶群、大本钟（精细钟面指针镂空发光）
 *    - 右侧：市政厅、小黄瓜（菱形玻璃网架）、对讲机大厦（空中花园亮灯顶）、碎片大厦（三面玻璃棱面与尖顶）、奶酪刨大厦
 * 2. 城市灯火随圣诞树成形从左向右“波浪式点亮”（uSweep 驱动），爆炸时柔和退居背景
 * 3. 泰晤士河水平面：解析镜像相机光线追踪反射（精确投射到天际线/摩天轮平面）+ 多 tap 纵向波纹模糊 + 金波闪烁
 * 所有平面 raycast 置空，不干扰双击空白收拢；各层 renderOrder 分层明确。
 */
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useStore } from '../store/useStore';
import { treeMotion } from '../utils/treeMotion';
import { fancyRuntime } from './runtime';
import { getYoungLook } from './youngLooks';

/* -------------------------------------------------------------------------- */
/* 超高清双层天际线绘制（逻辑坐标 2048×320，物理像素 4096×640）                   */
/* -------------------------------------------------------------------------- */

const drawLondonPanorama = () => {
  const W = 2048;
  const H = 320;
  const base = 292;
  const scale2x = 2;

  const cBase = document.createElement('canvas');
  cBase.width = W * scale2x;
  cBase.height = H * scale2x;
  const b = cBase.getContext('2d')!;
  b.scale(scale2x, scale2x);

  const cLight = document.createElement('canvas');
  cLight.width = W * scale2x;
  cLight.height = H * scale2x;
  const l = cLight.getContext('2d')!;
  l.scale(scale2x, scale2x);

  let seed = 20261225;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 在灯光画布上开柔和光晕（中心亮、向外快速衰减）
  const halo = (x: number, y: number, r: number, rgb: string, a: number) => {
    const g = l.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.35, `rgba(${rgb},${a * 0.38})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    l.fillStyle = g;
    l.beginPath();
    l.arc(x, y, r, 0, Math.PI * 2);
    l.fill();
  };

  // 精细窗户阵列：尺寸小、色温有层次
  const windows = (
    ctx: CanvasRenderingContext2D,
    x: number, y: number, w: number, h: number,
    cols: number, rows: number,
    litProb = 0.42,
    palette: string[] = [
      'rgba(255, 202, 108, 0.92)',
      'rgba(255, 224, 158, 0.88)',
      'rgba(255, 182, 78, 0.85)',
      'rgba(218, 232, 255, 0.72)',
    ]
  ) => {
    const dx = w / (cols + 0.6);
    const dy = h / (rows + 0.8);
    const ww = Math.max(1.2, dx * 0.40);
    const wh = Math.max(1.6, dy * 0.46);
    for (let r = 1; r <= rows; r++) {
      for (let c = 1; c <= cols; c++) {
        if (rand() < litProb) {
          ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
          ctx.fillRect(x + c * dx - ww / 2, y + r * dy - wh / 2, ww, wh);
        }
      }
    }
  };

  // 屋顶冷月光轮廓线（让深蓝剪影边缘有细腻的冷蓝立体感）
  const rimTop = (x: number, y: number, w: number, alpha = 0.28) => {
    b.strokeStyle = `rgba(116, 164, 232, ${alpha})`;
    b.lineWidth = 0.9;
    b.beginPath();
    b.moveTo(x, y + 0.5);
    b.lineTo(x + w, y + 0.5);
    b.stroke();
  };

  // ---- A. 远景薄雾城市层（带空气透视的蓝灰楼群与小尖塔） ----
  b.fillStyle = 'rgba(24, 45, 84, 0.78)';
  for (let x = 0; x < W; x += 24 + rand() * 16) {
    const w = 18 + rand() * 24;
    const h = 18 + rand() * 38;
    b.fillRect(x, base - h, w, h);
    if (rand() < 0.22) {
      b.beginPath();
      b.moveTo(x + w * 0.3, base - h);
      b.lineTo(x + w * 0.5, base - h - 12 - rand() * 10);
      b.lineTo(x + w * 0.7, base - h);
      b.fill();
    }
    // 远景极微弱窗光（画在灯光层，亮度低）
    windows(l, x + 2, base - h + 4, w - 4, h - 8, Math.max(2, Math.floor(w / 6)), Math.max(2, Math.floor(h / 8)), 0.14, [
      'rgba(255, 198, 120, 0.38)',
    ]);
  }

  // 地平线城市暖雾底光（画在灯光层）
  const skyGlow = l.createLinearGradient(0, base - 44, 0, base + 4);
  skyGlow.addColorStop(0, 'rgba(255, 176, 80, 0)');
  skyGlow.addColorStop(1, 'rgba(255, 182, 92, 0.20)');
  l.fillStyle = skyGlow;
  l.fillRect(0, base - 44, W, 48);

  // 建筑主色
  const body = '#0A1832';
  const bodyDeep = '#071226';
  const stoneRim = '#18305A';

  // ---- B. 左缘塔桥 Tower Bridge（x ≈ 396..492） ----
  const drawTBBridge = () => {
    const t1 = 392, t2 = 468, tw = 36, topY = 158;
    // 两侧悬索引桥桥面与桥墩
    b.fillStyle = bodyDeep;
    b.fillRect(0, 246, 560, 8);
    for (const px of [352, 560]) {
      b.fillRect(px, 244, 14, base - 244);
    }
    // 蓝色钢索悬链（剪影上画蓝钢色，灯光上画细灯珠链）
    const chain = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) => {
      b.strokeStyle = 'rgba(64, 128, 214, 0.82)';
      b.lineWidth = 2.4;
      b.beginPath();
      b.moveTo(x0, y0);
      b.quadraticCurveTo(cx, cy, x1, y1);
      b.stroke();
      // 吊索竖线
      b.lineWidth = 0.8;
      b.strokeStyle = 'rgba(70, 135, 220, 0.55)';
      for (let s = 0.08; s < 0.96; s += 0.09) {
        const px = (1 - s) * (1 - s) * x0 + 2 * (1 - s) * s * cx + s * s * x1;
        const py = (1 - s) * (1 - s) * y0 + 2 * (1 - s) * s * cy + s * s * y1;
        b.beginPath();
        b.moveTo(px, py);
        b.lineTo(px, 246);
        b.stroke();
      }
      // 灯链珠点
      for (let s = 0.04; s <= 0.98; s += 0.06) {
        const px = (1 - s) * (1 - s) * x0 + 2 * (1 - s) * s * cx + s * s * x1;
        const py = (1 - s) * (1 - s) * y0 + 2 * (1 - s) * s * cy + s * s * x1;
        l.fillStyle = 'rgba(255, 214, 122, 0.95)';
        l.beginPath();
        l.arc(px, py, 1.05, 0, Math.PI * 2);
        l.fill();
      }
    };
    chain(330, 246, 364, 214, t1, 170);
    chain(t1 + tw, 170, (t1 + tw + t2) / 2, 214, t2, 170);
    chain(t2 + tw, 170, t2 + tw + 34, 214, t2 + tw + 74, 246);

    // 双塔
    for (const tx of [t1, t2]) {
      // 塔座石墩
      b.fillStyle = bodyDeep;
      b.fillRect(tx - 4, 250, tw + 8, base - 250);
      // 哥特主体
      b.fillStyle = body;
      b.fillRect(tx, topY, tw, 250 - topY);
      // 石砌竖向壁柱
      b.fillStyle = stoneRim;
      for (let px = tx + 4; px < tx + tw; px += 8) b.fillRect(px, topY + 6, 1.6, 244 - topY);
      // 中央尖屋顶（蓝灰石板顶）
      const roofG = b.createLinearGradient(tx, topY - 44, tx + tw, topY);
      roofG.addColorStop(0, '#1B3D6E');
      roofG.addColorStop(1, '#0D1E3B');
      b.fillStyle = roofG;
      b.beginPath();
      b.moveTo(tx - 2, topY);
      b.lineTo(tx + tw / 2, topY - 44);
      b.lineTo(tx + tw + 2, topY);
      b.closePath();
      b.fill();
      // 四角尖塔小塔楼
      for (const ux of [tx - 4, tx + tw - 4]) {
        b.fillStyle = body;
        b.fillRect(ux, topY - 18, 8, 24);
        b.beginPath();
        b.moveTo(ux - 1, topY - 18);
        b.lineTo(ux + 4, topY - 34);
        b.lineTo(ux + 9, topY - 18);
        b.fill();
        // 塔尖金灯
        l.fillStyle = 'rgba(255, 214, 120, 0.95)';
        l.beginPath();
        l.arc(ux + 4, topY - 34, 1.2, 0, Math.PI * 2);
        l.fill();
      }
      // 塔身窄窗
      windows(l, tx + 4, topY + 8, tw - 8, 84, 3, 10, 0.58);
    }
    // 双层高空走廊（伦敦塔桥标志蓝色连廊）
    b.fillStyle = '#15366B';
    b.fillRect(t1 + tw, 158, t2 - t1 - tw, 9);
    b.fillRect(t1 + tw, 171, t2 - t1 - tw, 6);
    b.strokeStyle = 'rgba(130, 185, 255, 0.5)';
    b.lineWidth = 0.8;
    b.strokeRect(t1 + tw, 158, t2 - t1 - tw, 9);
    // 连廊暖灯窗
    for (let wx = t1 + tw + 3; wx < t2 - 3; wx += 5.5) {
      l.fillStyle = 'rgba(255, 214, 130, 0.9)';
      l.fillRect(wx, 160.5, 2.8, 3.8);
    }
    // 桥面成排路灯
    for (let lx = 330; lx < 560; lx += 12) {
      l.fillStyle = 'rgba(255, 220, 140, 0.98)';
      l.beginPath();
      l.arc(lx, 242.5, 1.25, 0, Math.PI * 2);
      l.fill();
      halo(lx, 242.5, 4.5, '255,188,86', 0.3);
      // 灯下垂直灯柱倒影细线（建在水线以上一点点，增强河边灯感）
      b.fillStyle = '#14284B';
      b.fillRect(lx - 0.4, 243, 0.8, 3);
    }
  };
  drawTBBridge();

  // ---- C. 南岸郡政厅低层暖窗街区（在摩天轮下方/后方铺底，低平不抢轮环） ----
  b.fillStyle = bodyDeep;
  b.fillRect(505, 236, 250, base - 236);
  rimTop(505, 236, 250, 0.2);
  b.fillStyle = '#0E203F';
  for (let x = 510; x < 750; x += 18) {
    b.fillRect(x, 232, 13, 4); // 屋顶老虎窗
  }
  windows(l, 510, 242, 238, 44, 34, 6, 0.44);

  // ---- D. 圣保罗大教堂（x ≈ 1152，穹顶在圣诞树右侧肩头探出） ----
  const drawStPauls = () => {
    const sx = 1152;
    b.fillStyle = body;
    // 主体中殿
    b.fillRect(sx - 62, 232, 124, base - 232);
    // 西侧双钟楼
    for (const tx of [sx - 54, sx + 54]) {
      b.fillRect(tx - 11, 206, 22, 26);
      b.beginPath();
      b.arc(tx, 206, 11, Math.PI, 0);
      b.fill();
      b.fillRect(tx - 4, 186, 8, 11);
      b.beginPath();
      b.moveTo(tx - 5, 186);
      b.lineTo(tx, 176);
      b.lineTo(tx + 5, 186);
      b.fill();
      l.fillStyle = 'rgba(255, 220, 130, 0.9)';
      l.fillRect(tx - 1, 173.5, 2, 2);
      windows(l, tx - 8, 210, 16, 20, 3, 3, 0.6);
    }
    // 鼓座（Peristyle 柱廊）
    b.fillRect(sx - 38, 194, 76, 38);
    b.fillStyle = stoneRim;
    for (let cx = sx - 34; cx <= sx + 34; cx += 6.2) {
      b.fillRect(cx, 196, 2.1, 34); // 鼓座立柱竖线
    }
    // 柱间暖窗光
    for (let cx = sx - 31; cx <= sx + 31; cx += 6.2) {
      l.fillStyle = 'rgba(255, 204, 118, 0.78)';
      l.fillRect(cx - 1.2, 202, 2.4, 18);
    }
    // 穹顶
    const domeG = b.createLinearGradient(sx - 40, 158, sx + 40, 196);
    domeG.addColorStop(0, '#1A335C');
    domeG.addColorStop(0.45, '#102347');
    domeG.addColorStop(1, '#0A1832');
    b.fillStyle = domeG;
    b.beginPath();
    b.arc(sx, 194, 38, Math.PI, 0);
    b.closePath();
    b.fill();
    // 穹顶肋线
    b.strokeStyle = 'rgba(110, 158, 226, 0.28)';
    b.lineWidth = 0.9;
    for (let k = -4; k <= 4; k++) {
      const a = -Math.PI / 2 + k * 0.31;
      b.beginPath();
      b.moveTo(sx + Math.cos(a) * 8, 194 + Math.sin(a) * 8);
      b.quadraticCurveTo(sx + Math.cos(a) * 34, 194 + Math.sin(a) * 34, sx + Math.cos(a) * 38, 194);
      b.stroke();
    }
    // 采光亭 Lantern 与金十字
    b.fillStyle = body;
    b.fillRect(sx - 8, 146, 16, 12);
    b.beginPath();
    b.arc(sx, 146, 8, Math.PI, 0);
    b.fill();
    b.fillRect(sx - 1.2, 124, 2.4, 15);
    b.fillRect(sx - 4.5, 128, 9, 2.2);
    windows(l, sx - 5, 148, 10, 8, 2, 1, 1);
    halo(sx, 128, 6.5, '255,206,112', 0.45);
    // 中殿窗户
    windows(l, sx - 56, 238, 112, 48, 20, 6, 0.5);
  };
  drawStPauls();

  // ---- E. 西敏寺宫与维多利亚塔（x ≈ 1302..1418，低哥特天际线） ----
  const drawWestminster = () => {
    b.fillStyle = body;
    b.fillRect(1298, 212, 126, base - 212);
    // 哥特尖顶小尖塔群（pinnacles）
    for (let x = 1300; x <= 1420; x += 7.5) {
      b.beginPath();
      b.moveTo(x - 2.8, 212);
      b.lineTo(x, 198 + (Math.floor(x) % 3) * -2);
      b.lineTo(x + 2.8, 212);
      b.closePath();
      b.fill();
      b.fillStyle = stoneRim;
      b.fillRect(x - 0.3, 204, 0.6, 8);
      b.fillStyle = body;
    }
    // 屋顶轮廓冷光
    b.strokeStyle = 'rgba(130, 174, 238, 0.35)';
    b.lineWidth = 0.8;
    b.beginPath();
    b.moveTo(1298, 212);
    for (let x = 1300; x <= 1420; x += 7.5) {
      b.lineTo(x, 199);
      b.lineTo(x + 3.75, 212);
    }
    b.stroke();
    // 哥特尖拱窗（三列排布）
    windows(l, 1302, 218, 116, 68, 26, 7, 0.52, [
      'rgba(255, 206, 122, 0.95)', 'rgba(255, 228, 170, 0.9)',
    ]);
    // 维多利亚塔
    b.fillStyle = body;
    b.fillRect(1402, 176, 32, base - 176);
    for (const ux of [1400, 1430]) {
      b.fillRect(ux, 168, 6, 12);
      b.beginPath();
      b.moveTo(ux - 0.5, 168);
      b.lineTo(ux + 3, 158);
      b.lineTo(ux + 6.5, 168);
      b.fill();
    }
    // 旗帜
    b.strokeStyle = '#6E8EC4';
    b.lineWidth = 0.9;
    b.beginPath(); b.moveTo(1418, 176); b.lineTo(1418, 152); b.stroke();
    b.fillStyle = '#9E2238';
    b.beginPath(); b.moveTo(1418, 152); b.lineTo(1432, 155); b.lineTo(1418, 159); b.fill();
    windows(l, 1405, 182, 26, 102, 5, 14, 0.45);
  };
  drawWestminster();

  // ---- F. 大本钟（伊丽莎白塔）精绘 x = 1256..1294，钟面中心 (1275, 112) ----
  const drawBigBen = () => {
    const bx = 1256, bw = 38, cx = bx + bw / 2;
    b.fillStyle = body;
    b.fillRect(bx, 92, bw, base - 92);
    // 四隅扶壁与竖向线条
    b.fillStyle = stoneRim;
    b.fillRect(bx, 92, 2.4, base - 92);
    b.fillRect(bx + bw - 2.4, 92, 2.4, base - 92);
    b.fillRect(cx - 1.2, 138, 2.4, base - 138);
    // 钟楼层外框加宽
    b.fillRect(bx - 3, 88, bw + 6, 5);
    b.fillRect(bx - 3, 132, bw + 6, 4);
    b.fillStyle = body;
    b.fillRect(bx - 2, 92, bw + 4, 40);
    // 尖顶石板坡屋顶
    const roofG = b.createLinearGradient(bx, 40, bx + bw, 90);
    roofG.addColorStop(0, '#1C3C6C');
    roofG.addColorStop(1, '#0B1934');
    b.fillStyle = roofG;
    b.beginPath();
    b.moveTo(bx - 2, 88);
    b.lineTo(cx, 36);
    b.lineTo(bx + bw + 2, 88);
    b.closePath();
    b.fill();
    // 坡顶肋线与老虎窗
    b.strokeStyle = 'rgba(120, 168, 236, 0.35)';
    b.lineWidth = 0.8;
    for (let k = 1; k < 5; k++) {
      const rx = bx + (bw * k) / 5;
      b.beginPath(); b.moveTo(cx, 36); b.lineTo(rx, 88); b.stroke();
    }
    // 顶部小金尖与十字
    b.fillStyle = '#E9C46A';
    b.fillRect(cx - 1, 22, 2, 15);
    b.fillRect(cx - 3.5, 25, 7, 1.8);
    l.fillStyle = 'rgba(255, 222, 130, 1)';
    l.beginPath(); l.arc(cx, 22, 2.2, 0, Math.PI * 2); l.fill();
    halo(cx, 22, 9, '255,196,90', 0.42);

    // 钟面：外部暖光晕 + 象牙金表盘 + 金圈 + 用 destination-out 镂空时针刻度
    halo(cx, 112, 21, '255,188,86', 0.28);
    l.save();
    l.beginPath();
    l.arc(cx, 112, 12.5, 0, Math.PI * 2);
    l.fillStyle = 'rgba(255, 232, 175, 0.95)';
    l.fill();
    // 金边外圈
    l.lineWidth = 1.6;
    l.strokeStyle = 'rgba(238, 186, 84, 1)';
    l.stroke();
    // 镂空刻度与指针（透出后方深色钟楼剪影）
    l.globalCompositeOperation = 'destination-out';
    for (let h = 0; h < 12; h++) {
      const a = (h / 12) * Math.PI * 2;
      l.beginPath();
      l.arc(cx + Math.sin(a) * 9.8, 112 - Math.cos(a) * 9.8, 0.85, 0, Math.PI * 2);
      l.fill();
    }
    // 分针指 12，时针接近 12（午夜倒数 11:58）
    l.strokeStyle = 'rgba(0,0,0,1)';
    l.lineCap = 'round';
    l.lineWidth = 1.5;
    l.beginPath(); l.moveTo(cx, 112); l.lineTo(cx - 1.4, 104.2); l.stroke();
    l.lineWidth = 1.15;
    l.beginPath(); l.moveTo(cx, 112); l.lineTo(cx + 0.7, 101.6); l.stroke();
    l.restore();

    // 塔身竖长窗
    windows(l, bx + 6, 142, bw - 12, 138, 4, 15, 0.55);
  };
  drawBigBen();

  // ---- G. 金融城现代天际线：对讲机、小黄瓜、碎片大厦、奶酪刨 ----
  const drawCity = () => {
    // 对讲机大厦 20 Fenchurch（顶宽下窄，空中花园亮灯冠层）x=1388..1430
    b.fillStyle = body;
    b.beginPath();
    b.moveTo(1390, base);
    b.lineTo(1384, 130);
    b.quadraticCurveTo(1409, 118, 1434, 130);
    b.lineTo(1428, base);
    b.closePath();
    b.fill();
    windows(l, 1390, 158, 36, 128, 7, 16, 0.38, [
      'rgba(210,230,255,0.75)', 'rgba(255,210,130,0.85)',
    ]);
    // 空中花园高亮玻璃温室顶
    l.fillStyle = 'rgba(255, 226, 160, 0.85)';
    l.fillRect(1388, 133, 42, 4.5);
    l.fillStyle = 'rgba(255, 198, 104, 0.7)';
    l.fillRect(1391, 139.5, 36, 3);

    // 小黄瓜 The Gherkin x=1442..1488（菱形玻璃网架）
    b.save();
    b.beginPath();
    b.moveTo(1452, base);
    b.bezierCurveTo(1434, 206, 1442, 126, 1465, 108);
    b.bezierCurveTo(1488, 126, 1496, 206, 1478, base);
    b.closePath();
    const ghG = b.createLinearGradient(1438, 108, 1492, base);
    ghG.addColorStop(0, '#234675');
    ghG.addColorStop(0.5, '#12284C');
    ghG.addColorStop(1, '#0A1832');
    b.fillStyle = ghG;
    b.fill();
    b.clip();
    b.strokeStyle = 'rgba(112, 168, 236, 0.25)';
    b.lineWidth = 0.8;
    for (let k = -20; k < 24; k++) {
      b.beginPath(); b.moveTo(1440 + k * 5, 100); b.lineTo(1480 + k * 5, base); b.stroke();
      b.beginPath(); b.moveTo(1492 - k * 5, 100); b.lineTo(1452 - k * 5, base); b.stroke();
    }
    b.restore();
    // 沿网架螺旋的窗灯
    for (let yy = 120; yy < base - 6; yy += 6) {
      for (let k = 0; k < 3; k++) {
        const xx = 1450 + ((yy * 0.7 + k * 14) % 28);
        if (rand() < 0.42) {
          l.fillStyle = 'rgba(255, 210, 128, 0.78)';
          l.fillRect(xx, yy, 1.8, 2.2);
        }
      }
    }

    // 碎片大厦 The Shard x=1492..1562（三面玻璃棱面 + 参差玻璃尖顶）
    const drawShardFacet = (pts: number[][], c0: string, c1: string) => {
      const g = b.createLinearGradient(1492, 32, 1562, base);
      g.addColorStop(0, c0);
      g.addColorStop(1, c1);
      b.fillStyle = g;
      b.beginPath();
      pts.forEach(([px, py], idx) => (idx === 0 ? b.moveTo(px, py) : b.lineTo(px, py)));
      b.closePath();
      b.fill();
    };
    drawShardFacet([[1492, base], [1524, 34], [1527, base]], '#3A64A6', '#132A52'); // 左受月面
    drawShardFacet([[1524, 34], [1546, 48], [1552, base], [1527, base]], '#224275', '#0C1D3C');
    drawShardFacet([[1546, 48], [1562, base], [1552, base]], '#152C54', '#09152C');
    // 参差尖顶玻璃碎片棱线
    b.strokeStyle = 'rgba(180, 216, 255, 0.62)';
    b.lineWidth = 0.9;
    b.beginPath();
    b.moveTo(1492, base); b.lineTo(1524, 34); b.lineTo(1527, base);
    b.moveTo(1524, 34); b.lineTo(1546, 48); b.lineTo(1552, base);
    b.stroke();
    // 顶部外露尖塔钢骨
    b.strokeStyle = '#7FA8E0';
    b.beginPath();
    b.moveTo(1524, 34); b.lineTo(1522, 25);
    b.moveTo(1531, 38); b.lineTo(1530, 29);
    b.moveTo(1540, 44); b.lineTo(1541, 36);
    b.stroke();
    // 水平楼层灯线 + 中段暖光天际酒廊灯带
    for (let yy = 78; yy < base - 8; yy += 5.2) {
      const t = (yy - 34) / (base - 34);
      const lx = 1492 + 32 * (1 - t) * 0 + (1524 - 1492) * (1 - t);
      const rx = 1562 - 38 * (1 - t);
      l.fillStyle = yy > 146 && yy < 164 ? 'rgba(255, 212, 132, 0.62)' : 'rgba(190, 220, 255, 0.22)';
      l.fillRect(lx + 3, yy, Math.max(2, rx - lx - 6), 1.2);
    }

    // 奶酪刨大厦 Leadenhall x=1568..1616（斜切玻璃楔形）
    const cgG = b.createLinearGradient(1566, 114, 1616, base);
    cgG.addColorStop(0, '#285186');
    cgG.addColorStop(1, '#0C1E3D');
    b.fillStyle = cgG;
    b.beginPath();
    b.moveTo(1574, base);
    b.lineTo(1570, 114);
    b.lineTo(1616, base);
    b.closePath();
    b.fill();
    b.strokeStyle = 'rgba(140, 190, 250, 0.42)';
    b.beginPath(); b.moveTo(1570, 114); b.lineTo(1616, base); b.stroke();
    for (let yy = 128; yy < base - 4; yy += 6) {
      const span = ((yy - 114) / (base - 114)) * 44;
      l.fillStyle = 'rgba(255, 218, 146, 0.22)';
      l.fillRect(1571, yy, Math.max(1, span - 2), 1.3);
    }
  };
  drawCity();

  // ---- H. 河堤石栏与成排暖黄煤气灯（营造冬日河岸圣诞市集光带） ----
  b.fillStyle = bodyDeep;
  b.fillRect(0, base - 8, W, 14);
  for (let x = 540; x < 1620; x += 28) {
    // 灯柱
    b.fillStyle = '#172B4F';
    b.fillRect(x - 0.5, base - 18, 1, 10);
    // 灯光
    l.fillStyle = 'rgba(255, 226, 154, 1)';
    l.beginPath();
    l.arc(x, base - 19, 1.8, 0, Math.PI * 2);
    l.fill();
    halo(x, base - 19, 6.5, '255,186,84', 0.32);
  }

  // ---- 底部渐隐（河岸线以下完全透明，交给泰晤士河反射层） ----
  const applyBottomFade = (ctx: CanvasRenderingContext2D) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); // 物理像素坐标
    ctx.globalCompositeOperation = 'destination-out';
    const fade = ctx.createLinearGradient(0, 288 * 2, 0, H * 2);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 288 * 2, W * 2, H * 2 - 288 * 2);
    ctx.restore();
  };
  applyBottomFade(b);
  applyBottomFade(l);

  const baseTex = new THREE.CanvasTexture(cBase);
  baseTex.colorSpace = THREE.SRGBColorSpace;
  baseTex.anisotropy = 8;

  const lightsTex = new THREE.CanvasTexture(cLight);
  lightsTex.colorSpace = THREE.SRGBColorSpace;
  lightsTex.anisotropy = 8;

  return { baseTex, lightsTex };
};

/* -------------------------------------------------------------------------- */
/* 天际线 + 城市灯火波浪点亮层                                                  */
/* -------------------------------------------------------------------------- */

const CITY_LIGHT_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CITY_LIGHT_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uTime;
uniform float uSweep;
uniform float uOpacity;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  vec4 tex = texture2D(uMap, vUv);
  // 自左向右波浪点亮（x: 0 左缘塔桥 -> 1 右缘碎片大厦）
  float pos = vUv.x * 1.35 - 0.18;
  float front = uSweep * 1.35;
  float lit = smoothstep(pos - 0.14, pos + 0.06, front);
  float baseDim = 0.13 + 0.87 * lit;

  // 微弱万家灯火呼吸（大面积极轻，细节窗灯稳定）
  float breathe = 0.95 + 0.05 * sin(uTime * 0.85 + vUv.x * 12.0);
  float intensity = baseDim * breathe * uOpacity * 1.18;

  gl_FragColor = vec4(tex.rgb * tex.a * intensity, tex.a);
}
`;

/* -------------------------------------------------------------------------- */
/* 泰晤士河水平面：精确平面镜像反射 + 摩天轮光环倒影 + 多层水波                  */
/* -------------------------------------------------------------------------- */

const WATER_VERT = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = /* glsl */ `
uniform sampler2D uBase;
uniform sampler2D uLights;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uCitySweep;
uniform float uOpacity;
varying vec3 vWorldPos;

const float HW = -8.86; // 河面高度

void main() {
  vec3 P = vec3(vWorldPos.x, HW, vWorldPos.z);
  // 1. 镜像相机位置（关于河面 HW 镜像）
  vec3 Cref = vec3(uCamPos.x, 2.0 * HW - uCamPos.y, uCamPos.z);

  // 水平波纹位移（近大远小），同时扰动射线和贴图 UV，使摩天轮环与灯火一起被水波揉碎
  float distFactor = clamp((P.z + 58.0) / 34.0, 0.05, 1.0);
  float wave1 = sin(P.z * 3.4 + uTime * 1.8 + P.x * 0.22) * (0.0022 + 0.0028 * distFactor);
  float wave2 = sin(P.z * 8.7 - uTime * 2.7 + P.x * 0.55) * (0.0011 + 0.0015 * distFactor);
  float waveX = wave1 + wave2;
  vec3 rayDir = normalize(vec3((P.x - Cref.x) + waveX * 85.0, P.y - Cref.y, P.z - Cref.z));

  // 2. 与城市天际线平面 z = -58 求交
  float tSky = (-58.0 - Cref.z) / rayDir.z;
  vec3 Qsky = Cref + tSky * rayDir;
  vec2 uvSky = vec2(Qsky.x / 178.0 + 0.5, (Qsky.y - 2.6) / 27.8 + 0.5);

  // 城市灯火波浪进度要与天幕一致
  float litMask = 0.14 + 0.86 * smoothstep(uvSky.x * 1.35 - 0.14, uvSky.x * 1.35 + 0.06, uCitySweep * 1.35);

  vec3 accLight = vec3(0.0);
  vec3 accBase = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i) - 2.0;
    float w = 1.0 - abs(fi) * 0.22;
    vec2 suv = vec2(uvSky.x + waveX + fi * 0.0014, uvSky.y + fi * 0.0085);
    vec4 tl = texture2D(uLights, suv);
    vec4 tb = texture2D(uBase, suv);
    accLight += tl.rgb * tl.a * litMask * w;
    accBase += tb.rgb * tb.a * w;
    wsum += w;
  }
  accLight /= wsum;
  accBase /= wsum;

  // 3. 与伦敦眼所在平面 z = -52 求交（摩天轮光环精确倒影）
  float tWheel = (-52.0 - Cref.z) / rayDir.z;
  vec3 Qw = Cref + tWheel * rayDir;
  vec2 wRel = vec2(Qw.x - (-26.0), Qw.y - 2.2);
  float wr = length(wRel);
  float wAng = atan(wRel.y, wRel.x);
  float R_eff = 11.34;
  float ringOuter = exp(-pow((wr - R_eff) / 0.72, 2.0));
  float ringInner = 0.55 * exp(-pow((wr - R_eff * 0.85) / 0.32, 2.0));
  float podBandRefl = 0.48 * exp(-pow((wr - R_eff * 1.079) / 0.58, 2.0)) * (0.75 + 0.25 * cos(wAng * 32.0 - uTime * 1.1));
  float beads = pow(0.5 + 0.5 * cos(wAng * 32.0 - uTime * 1.4), 8.0) * exp(-pow((wr - R_eff * 0.92) / 2.0, 2.0)) * 0.55;
  float wheelRefl = (ringOuter + ringInner + podBandRefl + beads) * (0.8 + 0.2 * sin(P.z * 9.0 - uTime * 3.0));

  // 河水底色与水面横向波光
  vec3 waterBase = vec3(0.006, 0.018, 0.045);
  float glintWave = pow(max(0.0, sin(P.z * 12.0 + waveX * 900.0 - uTime * 2.2)), 24.0) * exp(-distFactor * 1.6);
  float wheelShimmer = 0.55 + 0.45 * sin(P.z * 16.0 + uTime * 3.4 + P.x * 2.0);
  vec3 waterCol = waterBase + accBase * 0.72 + accLight * 0.88 + vec3(1.0, 0.72, 0.26) * wheelRefl * 0.62 * wheelShimmer;
  waterCol += vec3(0.24, 0.38, 0.62) * glintWave * 0.09;

  // 边缘羽化：远端河岸柔接、近端融入霜雾与树下冰原、左右无硬边
  float farFade = smoothstep(-58.0, -56.8, P.z);
  float nearFade = smoothstep(-15.0, -31.0, P.z);
  float sideFade = 1.0 - smoothstep(55.0, 96.0, abs(P.x));
  float alpha = farFade * nearFade * sideFade * uOpacity;
  if (alpha < 0.004) discard;

  gl_FragColor = vec4(waterCol, alpha);
}
`;

const ThamesReflection: React.FC<{ baseTex: THREE.Texture; lightsTex: THREE.Texture; citySweepRef: React.MutableRefObject<number> }> = ({
  baseTex,
  lightsTex,
  citySweepRef,
}) => {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({
    uBase: { value: baseTex },
    uLights: { value: lightsTex },
    uCamPos: { value: new THREE.Vector3(0, 1.4, 31.5) },
    uTime: { value: 0 },
    uCitySweep: { value: 0.15 },
    uOpacity: { value: 1 },
  }), [baseTex, lightsTex]);

  useFrame((state) => {
    if (!matRef.current) return;
    const w = fancyRuntime.weights.london;
    const u = matRef.current.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uCamPos.value.copy(state.camera.position);
    u.uCitySweep.value = citySweepRef.current;
    u.uOpacity.value = w * 0.96;
  });

  return (
    <mesh position={[0, -8.86, -28]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-8} visible raycast={() => null}>
      <planeGeometry args={[210, 60]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={WATER_VERT}
        fragmentShader={WATER_FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
      />
    </mesh>
  );
};

// 包装 Panorama 以共享 sweep ref
const LondonSkylineAndLights: React.FC<{
  baseTex: THREE.Texture;
  lightsTex: THREE.Texture;
  citySweepRef: React.MutableRefObject<number>;
}> = ({ baseTex, lightsTex, citySweepRef }) => {
  const groupRef = useRef<THREE.Group>(null);
  const baseMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const lightMatRef = useRef<THREE.ShaderMaterial>(null);
  const revealRef = useRef(0.15);

  const lightUniforms = useMemo(() => ({
    uMap: { value: lightsTex },
    uTime: { value: 0 },
    uSweep: { value: 0.15 },
    uOpacity: { value: 1 },
  }), [lightsTex]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const st = useStore.getState();
    const w = fancyRuntime.weights.london;
    const isExploded = st.isExploded;

    let targetReveal = 1.0;
    if (st.landingPhase === 'morphing') {
      // 成树过程中灯火自左向右推进
      targetReveal = Math.min(1.0, revealRef.current + dt * 0.42);
      revealRef.current += (targetReveal - revealRef.current) * 0.3;
      citySweepRef.current = revealRef.current;
    } else if (st.landingPhase !== 'tree') {
      targetReveal = 0.45;
    }
    if (st.landingPhase !== 'morphing') {
      revealRef.current += (targetReveal - revealRef.current) * (1 - Math.exp(-1.6 * dt));
    }
    citySweepRef.current = revealRef.current;
    citySweepRef.current = revealRef.current;

    if (groupRef.current) groupRef.current.visible = w > 0.01;
    if (baseMatRef.current) {
      const target = w * (isExploded ? 0.6 : 0.96);
      baseMatRef.current.opacity += (target - baseMatRef.current.opacity) * (1 - Math.exp(-3.5 * dt));
    }
    if (lightMatRef.current) {
      const u = lightMatRef.current.uniforms;
      u.uTime.value = state.clock.elapsedTime;
      u.uSweep.value = revealRef.current;
      const targetOp = w * (isExploded ? 0.45 : 1.0);
      u.uOpacity.value += (targetOp - u.uOpacity.value) * (1 - Math.exp(-3.5 * dt));
    }
  });

  return (
    <group ref={groupRef} visible={false} raycast={() => null}>
      <mesh position={[0, 2.6, -58]} renderOrder={-10} raycast={() => null}>
        <planeGeometry args={[178, 27.8]} />
        <meshBasicMaterial ref={baseMatRef} map={baseTex} color={getYoungLook()?.backdropTint || '#FFFFFF'} transparent opacity={0.95} depthWrite={false} fog={false} />
      </mesh>
      <mesh position={[0, 2.6, -57.95]} renderOrder={-9} raycast={() => null}>
        <planeGeometry args={[178, 27.8]} />
        <shaderMaterial
          ref={lightMatRef}
          vertexShader={CITY_LIGHT_VERT}
          fragmentShader={CITY_LIGHT_FRAG}
          uniforms={lightUniforms}
          transparent
          depthWrite={false}
          blending={THREE.CustomBlending}
          blendSrc={THREE.OneFactor}
          blendDst={THREE.OneFactor}
          blendEquation={THREE.AddEquation}
        />
      </mesh>
    </group>
  );
};

/* -------------------------------------------------------------------------- */
const EYE_BULB_VERT = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uPixelRatio;
attribute vec3 aColor;
attribute float aPhase;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float tw = 0.80 + 0.20 * sin(uTime * 1.8 + aPhase * 6.2831);
  float chase = pow(0.5 + 0.5 * sin(aPhase * 6.2831 * 2.0 - uTime * 1.9), 14.0);
  vColor = aColor * (1.05 + tw * 0.28 + chase * 0.95);
  vAlpha = uOpacity * min(1.0, tw + chase * 0.5);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // 精致小灯珠，不糊成大圆团
  gl_PointSize = clamp((52.0 * uPixelRatio) / max(1.0, -mv.z), 2.0, 8.5);
}
`;

const EYE_BULB_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = exp(-d * d * 7.5);
  float glow = smoothstep(1.0, 0.1, d) * 0.32;
  gl_FragColor = vec4(vColor * (1.0 + core * 0.5), (core + glow) * vAlpha);
}
`;

/** 把一组空间线段（起终点+半径）烘焙成静态 InstancedMesh 矩阵，1 draw call 画所有钢杆 */
const buildRodMatrices = (
  rods: Array<{ a: THREE.Vector3; b: THREE.Vector3; r: number }>
): THREE.Matrix4[] => {
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  return rods.map(({ a, b, r }) => {
    dir.subVectors(b, a);
    const len = dir.length();
    mid.addVectors(a, b).multiplyScalar(0.5);
    quat.setFromUnitVectors(up, dir.normalize());
    scale.set(r, len, r);
    return new THREE.Matrix4().compose(mid, quat, scale);
  });
};

const LondonEyeWheel: React.FC = () => {
  const lk = getYoungLook();
  const groupRef = useRef<THREE.Group>(null);
  const wheelRotRef = useRef<THREE.Group>(null);
  // 吊舱部件实例（水平保持 + 外挂在轮缘外侧）
  const podGlassRef = useRef<THREE.InstancedMesh>(null);
  const podCoreRef = useRef<THREE.InstancedMesh>(null);
  const podBandRef = useRef<THREE.InstancedMesh>(null);
  const podArmRef = useRef<THREE.InstancedMesh>(null);

  // 材质 refs（统一跟随 dim 淡出）
  const steelMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const supportSteelMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const rimOuterMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const rimInnerMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const spokeMatRef = useRef<THREE.LineBasicMaterial>(null);
  const cableMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const podGlassMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const podCoreMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const podBandMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const hubGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const bulbMatRef = useRef<THREE.ShaderMaterial>(null);

  const angleRef = useRef(0.3);
  const explodeDimRef = useRef(1);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const R = 16.2; // 外圈主环半径（保持不变，水面倒影 R_eff=11.34 严格对应）
  const R_IN = R * 0.85; // 内圈加强环半径
  const R_POD = R + 1.28; // 外挂胶囊中心轨道半径（伦敦眼标志性外悬玻璃舱）
  const cabinCount = 32;
  const ringHalfZ = 0.62; // 前后双圈间距半宽

  // 1) 轮体金属细杆（外圈前后双环 V 字空间桁架 + 内外圈径向横撑）——静态矩阵，1 draw call
  const wheelRodMatrices = useMemo(() => {
    const rods: Array<{ a: THREE.Vector3; b: THREE.Vector3; r: number }> = [];
    const n = 64;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      // 外圈前后双管之间的交错斜拉撑（空间圆筒桁架）
      const of = new THREE.Vector3(Math.cos(a0) * R, Math.sin(a0) * R, ringHalfZ);
      const ob = new THREE.Vector3(Math.cos(a1) * R, Math.sin(a1) * R, -ringHalfZ);
      const ofNext = new THREE.Vector3(Math.cos(a1) * R, Math.sin(a1) * R, ringHalfZ);
      rods.push({ a: of, b: ob, r: 0.028 });
      if (i % 2 === 0) {
        const ob0 = new THREE.Vector3(Math.cos(a0) * R, Math.sin(a0) * R, -ringHalfZ);
        rods.push({ a: ob0, b: ofNext, r: 0.026 });
      }
      // 内外圈前后两侧的径向连接杆
      for (const z of [ringHalfZ, -ringHalfZ]) {
        rods.push({
          a: new THREE.Vector3(Math.cos(a0) * R_IN, Math.sin(a0) * R_IN, z),
          b: new THREE.Vector3(Math.cos(a0) * R, Math.sin(a0) * R, z),
          r: 0.036,
        });
      }
    }
    return buildRodMatrices(rods);
  }, [R, R_IN]);

  // 2) 双锥面切向交错编织张力索辐条（自行车轮式张拉结构，伦敦眼灵魂特征）
  const spokesGeo = useMemo(() => {
    const pts: number[] = [];
    const hubR = 1.55;
    const n = 64;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      for (const side of [1, -1]) {
        const zHub = side * 1.38;
        const zRim = side * ringHalfZ;
        // 切向交错 ±0.14 rad，形成对称蕾丝状编织网
        const aShift = a + (i % 2 === 0 ? 0.14 : -0.14);
        pts.push(Math.cos(a) * hubR, Math.sin(a) * hubR, zHub);
        pts.push(Math.cos(aShift) * R, Math.sin(aShift) * R, zRim);
        // 内圈交叉加强索
        pts.push(Math.cos(a) * 2.4, Math.sin(a) * 2.4, zHub * 0.7);
        pts.push(Math.cos(a - (i % 2 === 0 ? 0.12 : -0.12)) * R_IN, Math.sin(a - (i % 2 === 0 ? 0.12 : -0.12)) * R_IN, zRim);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [R, R_IN]);

  // 3) 支撑结构（静态，1 draw call）：单侧悬臂 A 字双腿（全在临河前侧 z>0）+ 基座 + 横撑 + 后侧 5 根锚定钢索
  const { supportMatrices, cableMatrices } = useMemo(() => {
    const yGround = -19.2;
    const hubFront = new THREE.Vector3(0, 0, 2.35);
    const rods: Array<{ a: THREE.Vector3; b: THREE.Vector3; r: number }> = [];
    // 标志性前倾 A 字双支柱
    const baseL = new THREE.Vector3(-8.6, yGround, 6.2);
    const baseR = new THREE.Vector3(8.6, yGround, 6.2);
    rods.push({ a: baseL, b: hubFront, r: 0.46 });
    rods.push({ a: baseR, b: hubFront, r: 0.46 });
    // A 字双腿之间水平与 X 形稳定撑
    const lowL = new THREE.Vector3(-5.6, yGround * 0.52, 4.9);
    const lowR = new THREE.Vector3(5.6, yGround * 0.52, 4.9);
    const midL = new THREE.Vector3(-3.1, yGround * 0.25, 3.85);
    const midR = new THREE.Vector3(3.1, yGround * 0.25, 3.85);
    rods.push({ a: lowL, b: lowR, r: 0.18 });
    rods.push({ a: lowL, b: midR, r: 0.12 });
    rods.push({ a: lowR, b: midL, r: 0.12 });
    // 后轴承稳定斜撑（细，连到后侧地基）
    rods.push({ a: new THREE.Vector3(0, yGround, -5.8), b: new THREE.Vector3(0, 0, -2.1), r: 0.26 });

    // 后侧锚定钢拉索（真实 London Eye 悬臂后部钢索：从轮体上缘向后下方锚固）
    const cableRods: Array<{ a: THREE.Vector3; b: THREE.Vector3; r: number }> = [];
    const anchorAngles = [Math.PI * 0.34, Math.PI * 0.42, Math.PI * 0.50, Math.PI * 0.58, Math.PI * 0.66];
    for (const ang of anchorAngles) {
      // 锚固在河堤岸台（水面以上 y=-11.4），扇形收拢向后岸侧，不穿水、不穿轮心
      const landX = Math.cos(ang) * 12.8;
      const landY = -11.4;
      const landZ = -6.4;
      cableRods.push({
        a: new THREE.Vector3(Math.cos(ang) * (R - 0.15), Math.sin(ang) * (R - 0.15), -ringHalfZ - 0.2),
        b: new THREE.Vector3(landX, landY, landZ),
        r: 0.034,
      });
    }
    return {
      supportMatrices: buildRodMatrices(rods),
      cableMatrices: buildRodMatrices(cableRods),
    };
  }, [R]);

  // 4) 灯珠星点（外圈 192 + 内圈 128，暖金与香槟白流动，不再突兀跳红）
  const bulbsGeo = useMemo(() => {
    const positions: number[] = [];
    const colors: number[] = [];
    const phases: number[] = [];
    const baseCol = new THREE.Color(lk?.eyeRingColor || '#FFD166');
    const warmGold = new THREE.Color('#FFD98E');
    const cream = new THREE.Color('#FFF4D6');
    const goldC = lk ? baseCol : warmGold;
    const addRing = (rr: number, n: number, z: number) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        positions.push(Math.cos(a) * rr, Math.sin(a) * rr, z);
        const c = i % 5 === 0 ? cream : goldC;
        colors.push(c.r, c.g, c.b);
        phases.push(i / n);
      }
    };
    addRing(R, 192, ringHalfZ + 0.1);
    addRing(R, 192, -ringHalfZ - 0.1);
    addRing(R_IN, 128, ringHalfZ + 0.08);
    addRing(R_IN, 128, -ringHalfZ - 0.08);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    return g;
  }, [R, R_IN, lk]);

  // 初始化静态杆件矩阵（只写一次）
  const setStaticRods = (im: THREE.InstancedMesh | null, mats: THREE.Matrix4[]) => {
    if (!im) return;
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
  };

  const rimColor1 = useMemo(() => new THREE.Color(lk?.eyeRingColor || '#FFD166').multiplyScalar(1.22), [lk]);
  const rimColor2Hex = lk?.id === 'cool' ? '#BFEFFF' : lk?.id === 'poet' ? '#FFD49B' : '#F2CE84';
  const rimColor2 = useMemo(() => new THREE.Color(rimColor2Hex).multiplyScalar(1.15), [rimColor2Hex]);
  const podGlowHex = lk?.id === 'cool' ? '#C6F6FF' : lk?.id === 'poet' ? '#FFD492' : '#FFE5B5';
  const podGlowColor = useMemo(() => new THREE.Color(podGlowHex).multiplyScalar(1.28), [podGlowHex]);

  const bulbUniforms = useMemo(() => ({ uTime: { value: 0 }, uOpacity: { value: 0 }, uPixelRatio: { value: 1 } }), []);

  useEffect(() => () => { spokesGeo.dispose(); bulbsGeo.dispose(); }, [spokesGeo, bulbsGeo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const w = fancyRuntime.weights.london;
    const isExploded = useStore.getState().isExploded;
    explodeDimRef.current += ((isExploded ? 0.42 : 1) - explodeDimRef.current) * (1 - Math.exp(-3 * dt));
    angleRef.current += dt * 0.032;

    if (groupRef.current) {
      groupRef.current.visible = w > 0.01;
      groupRef.current.position.y = 2.2 - (1 - Math.min(1, w * 1.4)) * 2.5;
    }
    if (wheelRotRef.current) wheelRotRef.current.rotation.z = angleRef.current;

    const dim = explodeDimRef.current * w;
    if (rimOuterMatRef.current) rimOuterMatRef.current.opacity = 0.95 * dim;
    if (rimInnerMatRef.current) rimInnerMatRef.current.opacity = 0.62 * dim;
    if (spokeMatRef.current) spokeMatRef.current.opacity = 0.30 * dim;
    if (steelMatRef.current) steelMatRef.current.opacity = 0.96 * dim;
    if (supportSteelMatRef.current) supportSteelMatRef.current.opacity = 0.98 * dim;
    if (cableMatRef.current) cableMatRef.current.opacity = 0.42 * dim;
    if (podGlassMatRef.current) podGlassMatRef.current.opacity = 0.30 * dim;
    if (podCoreMatRef.current) podCoreMatRef.current.opacity = 0.96 * dim;
    if (podBandMatRef.current) podBandMatRef.current.opacity = 0.92 * dim;
    if (hubGlowMatRef.current) hubGlowMatRef.current.opacity = 0.9 * dim;
    if (bulbMatRef.current) {
      bulbMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      bulbMatRef.current.uniforms.uPixelRatio.value = state.gl.getPixelRatio();
      bulbMatRef.current.uniforms.uOpacity.value = dim;
    }

    if (podGlassRef.current && podCoreRef.current && podBandRef.current && podArmRef.current && groupRef.current?.visible) {
      const s = Math.min(1, w * 1.5);
      for (let i = 0; i < cabinCount; i++) {
        const a = (i / cabinCount) * Math.PI * 2 + angleRef.current;
        const ca = Math.cos(a);
        const sa = Math.sin(a);

        // 胶囊水平不翻转，中心位于外轮缘外侧 R_POD
        const px = ca * R_POD;
        const py = sa * R_POD;
        const pz = 0.35;

        // 玻璃外舱：宽椭圆胶囊
        dummy.matrix.compose(
          new THREE.Vector3(px, py, pz),
          new THREE.Quaternion(),
          new THREE.Vector3(0.80 * s, 0.62 * s, 0.56 * s)
        );
        podGlassRef.current.setMatrixAt(i, dummy.matrix);

        // 舱内暖灯芯
        dummy.matrix.compose(
          new THREE.Vector3(px, py - 0.02, pz),
          new THREE.Quaternion(),
          new THREE.Vector3(0.63 * s, 0.45 * s, 0.41 * s)
        );
        podCoreRef.current.setMatrixAt(i, dummy.matrix);

        // 上下两道银色金属腰箍（水平椭圆截面环，实例 i*2 与 i*2+1）
        for (let b = 0; b < 2; b++) {
          dummy.matrix.compose(
            new THREE.Vector3(px, py + (b === 0 ? -0.16 : 0.14), pz),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
            new THREE.Vector3(0.80 * s, 0.57 * s, 0.8 * s)
          );
          podBandRef.current.setMatrixAt(i * 2 + b, dummy.matrix);
        }

        // 外挂短钢吊臂（沿径向连接外轮缘 R 与胶囊内端，保持随轮旋转朝向圆心）
        const armLen = R_POD - R + 0.42;
        const armMidR = (R - 0.12) + armLen * 0.5 - 0.2;
        const qArm = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, a - Math.PI / 2));
        dummy.matrix.compose(
          new THREE.Vector3(ca * armMidR, sa * armMidR, pz - 0.1),
          qArm,
          new THREE.Vector3(0.11 * s, armLen * s, 0.11 * s)
        );
        podArmRef.current.setMatrixAt(i, dummy.matrix);
      }
      podGlassRef.current.instanceMatrix.needsUpdate = true;
      podCoreRef.current.instanceMatrix.needsUpdate = true;
      podBandRef.current.instanceMatrix.needsUpdate = true;
      podArmRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef} position={[-26, 2.2, -52]} visible={false} raycast={() => null}>
      <group scale={0.7} raycast={() => null}>
        {/* 静态支撑：A 字悬臂钢柱 + 横撑（金属材质，有体积感） */}
        <instancedMesh
          ref={(el) => setStaticRods(el, supportMatrices)}
          args={[undefined, undefined, supportMatrices.length]}
          frustumCulled={false}
          raycast={() => null}
        >
          <cylinderGeometry args={[1, 1, 1, 10]} />
          <meshStandardMaterial ref={supportSteelMatRef} color="#DDD0B6" metalness={0.76} roughness={0.28} emissive="#3E321D" emissiveIntensity={0.5} transparent opacity={0.98} />
        </instancedMesh>

        {/* 混凝土基座墩 */}
        {[-8.6, 8.6].map((bx) => (
          <mesh key={bx} position={[bx, -18.9, 6.2]} raycast={() => null}>
            <boxGeometry args={[2.2, 1.4, 2.4]} />
            <meshBasicMaterial color="#26334A" transparent opacity={0.95} />
          </mesh>
        ))}

        {/* 后侧悬臂锚定钢索 */}
        <instancedMesh
          ref={(el) => setStaticRods(el, cableMatrices)}
          args={[undefined, undefined, cableMatrices.length]}
          frustumCulled={false}
          raycast={() => null}
        >
          <cylinderGeometry args={[1, 1, 1, 6]} />
          <meshBasicMaterial ref={cableMatRef} color="#E8D3A0" transparent opacity={0.42} />
        </instancedMesh>

        {/* 轴承轮毂（轴承主轴 + 前后法兰盘） */}
        <mesh position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
          <cylinderGeometry args={[1.15, 1.15, 3.4, 24]} />
          <meshStandardMaterial color="#C7D2E3" metalness={0.78} roughness={0.26} emissive="#2B3344" emissiveIntensity={0.45} />
        </mesh>
        {[-1.45, 1.45].map((hz) => (
          <mesh key={hz} position={[0, 0, hz]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <cylinderGeometry args={[2.05, 2.05, 0.32, 32]} />
            <meshStandardMaterial color="#D9C493" metalness={0.82} roughness={0.24} emissive="#4A3B1C" emissiveIntensity={0.4} />
          </mesh>
        ))}
        <mesh position={[0, 0, 1.64]} raycast={() => null}>
          <torusGeometry args={[1.35, 0.09, 8, 40]} />
          <meshBasicMaterial ref={hubGlowMatRef} color={rimColor1} toneMapped={false} transparent opacity={0.9} />
        </mesh>

        {/* 旋转轮体：双圈外缘 + 双圈内环 + 空间桁架 + 编织张力索 */}
        <group ref={wheelRotRef} raycast={() => null}>
          <mesh position={[0, 0, ringHalfZ]} raycast={() => null}>
            <torusGeometry args={[R, 0.075, 10, 192]} />
            <meshBasicMaterial ref={rimOuterMatRef} color={rimColor1} transparent opacity={0.95} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, -ringHalfZ]} raycast={() => null}>
            <torusGeometry args={[R, 0.075, 10, 192]} />
            <meshBasicMaterial color={rimColor1} transparent opacity={0.86} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, ringHalfZ]} raycast={() => null}>
            <torusGeometry args={[R_IN, 0.052, 8, 160]} />
            <meshBasicMaterial ref={rimInnerMatRef} color={rimColor2} transparent opacity={0.62} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0, -ringHalfZ]} raycast={() => null}>
            <torusGeometry args={[R_IN, 0.052, 8, 160]} />
            <meshBasicMaterial color={rimColor2} transparent opacity={0.48} toneMapped={false} />
          </mesh>

          <instancedMesh
            ref={(el) => setStaticRods(el, wheelRodMatrices)}
            args={[undefined, undefined, wheelRodMatrices.length]}
            frustumCulled={false}
            raycast={() => null}
          >
            <cylinderGeometry args={[1, 1, 1, 6]} />
            <meshStandardMaterial ref={steelMatRef} color="#D4CBB8" metalness={0.65} roughness={0.32} emissive="#4A4130" emissiveIntensity={0.45} transparent opacity={0.96} />
          </instancedMesh>

          <lineSegments geometry={spokesGeo} raycast={() => null}>
            <lineBasicMaterial ref={spokeMatRef} color="#F2D79B" transparent opacity={0.30} depthWrite={false} />
          </lineSegments>

          <points geometry={bulbsGeo} frustumCulled={false} raycast={() => null}>
            <shaderMaterial
              ref={bulbMatRef}
              uniforms={bulbUniforms}
              vertexShader={EYE_BULB_VERT}
              fragmentShader={EYE_BULB_FRAG}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </points>
        </group>

        {/* 32 组外挂椭圆玻璃观景胶囊：吊臂 + 舱内暖灯芯 + 半透玻璃外壳 + 上下金属腰箍 */}
        <instancedMesh ref={podArmRef} args={[undefined, undefined, cabinCount]} frustumCulled={false} raycast={() => null}>
          <cylinderGeometry args={[1, 1, 1, 8]} />
          <meshStandardMaterial color="#C8B48A" metalness={0.7} roughness={0.3} transparent opacity={0.95} />
        </instancedMesh>

        <instancedMesh ref={podCoreRef} args={[undefined, undefined, cabinCount]} frustumCulled={false} raycast={() => null} renderOrder={2}>
          <sphereGeometry args={[1, 20, 14]} />
          <meshBasicMaterial ref={podCoreMatRef} color={podGlowColor} toneMapped={false} transparent opacity={0.96} />
        </instancedMesh>

        <instancedMesh ref={podGlassRef} args={[undefined, undefined, cabinCount]} frustumCulled={false} raycast={() => null} renderOrder={3}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial ref={podGlassMatRef} color="#E4F0FF" metalness={0.35} roughness={0.12} emissive="#6B7E96" emissiveIntensity={0.22} transparent opacity={0.30} depthWrite={false} />
        </instancedMesh>

        <instancedMesh ref={podBandRef} args={[undefined, undefined, cabinCount * 2]} frustumCulled={false} raycast={() => null} renderOrder={4}>
          <torusGeometry args={[1, 0.032, 6, 32]} />
          <meshStandardMaterial ref={podBandMatRef} color="#EAD7AC" metalness={0.8} roughness={0.25} emissive="#5E4E2A" emissiveIntensity={0.4} transparent opacity={0.92} />
        </instancedMesh>
      </group>
    </group>
  );
};

/* -------------------------------------------------------------------------- */
/* 汇总导出（供 FancySky.tsx 挂载）                                            */
/* -------------------------------------------------------------------------- */

const LondonBackdropContent: React.FC = () => {
  const { baseTex, lightsTex } = useMemo(drawLondonPanorama, []);
  const citySweepRef = useRef(0.15);
  useEffect(() => () => {
    baseTex.dispose();
    lightsTex.dispose();
  }, [baseTex, lightsTex]);

  return (
    <>
      <LondonSkylineAndLights baseTex={baseTex} lightsTex={lightsTex} citySweepRef={citySweepRef} />
      <ThamesReflection baseTex={baseTex} lightsTex={lightsTex} citySweepRef={citySweepRef} />
      <LondonEyeWheel />
    </>
  );
};

export const LondonBackdropAll: React.FC = () => <LondonBackdropContent />;
export default LondonBackdropAll;
