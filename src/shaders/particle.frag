/**
 * Particle Fragment Shader - 高饱和松绿暖金圆针点精灵
 * 用 gl_PointCoord 计算干净圆润的光点，避免柔光贴图灰色 RGB 把松绿拉灰
 */
uniform float uProgress;
uniform vec3 uTreeColor;
uniform sampler2D uMap;
uniform float uGlobalAlpha;
uniform float uBrightness;

varying float vProgress;
varying float vAlpha;
varying vec3 vColor;
varying float vDepth;
varying float vIsPhotoParticle;
varying float vFlash;
varying float vRandom;
uniform float uTime;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float r = length(uv) * 2.0;
  if (r > 1.0) discard;

  float core = smoothstep(1.0, 0.18, r);
  float alpha = core * vAlpha * uGlobalAlpha;
  if (alpha < 0.004) discard;

  vec3 color = vColor * uBrightness * (0.88 + (1.0 - r) * 0.24);
  color += vec3(1.0, 0.88, 0.55) * vFlash * 0.6;

  // 暖金灯点呼吸闪烁
  float isGold = step(vColor.g, vColor.r * 0.90);
  float tw = 0.88 + 0.16 * sin(uTime * 2.6 + vRandom * 95.0);
  color *= mix(1.0, tw * 1.14, isGold);
  // 枝头霜雪晶点月光微闪（柔化峰值，避免亮斑跳变）
  float isFrost = step(0.80, vColor.b) * step(0.85, vColor.g) * (1.0 - isGold);
  float glint = pow(max(0.0, sin(uTime * 1.9 + vRandom * 140.0)), 10.0);
  color += vec3(0.75, 0.92, 1.0) * glint * isFrost * 0.28;

  if (vIsPhotoParticle < 0.5 && vProgress > 0.05) {
    float dispersePhase = smoothstep(0.05, 0.75, vProgress);
    vec3 emberGold = vec3(1.0, 0.76, 0.34) * 1.4;
    color = mix(color, emberGold, dispersePhase * 0.75);
  }

  float fogFactor = clamp((vDepth - 8.0) / 70.0, 0.0, 0.3);
  color *= (1.0 - fogFactor * 0.35);

  gl_FragColor = vec4(color, alpha);
}
