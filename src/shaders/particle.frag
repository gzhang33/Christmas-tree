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

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float r = length(uv) * 2.0;
  if (r > 1.0) discard;

  float core = smoothstep(1.0, 0.52, r);
  float alpha = core * vAlpha * uGlobalAlpha;
  if (alpha < 0.18) discard;

  vec3 color = vColor * uBrightness * (0.88 + (1.0 - r) * 0.24);
  color += vec3(1.0, 0.88, 0.55) * vFlash * 0.6;

  if (vIsPhotoParticle < 0.5 && vProgress > 0.05) {
    float dispersePhase = smoothstep(0.05, 0.75, vProgress);
    vec3 emberGold = vec3(1.0, 0.76, 0.34) * 1.4;
    color = mix(color, emberGold, dispersePhase * 0.75);
  }

  float fogFactor = clamp((vDepth - 8.0) / 70.0, 0.0, 0.3);
  color *= (1.0 - fogFactor * 0.35);

  gl_FragColor = vec4(color, alpha);
}
