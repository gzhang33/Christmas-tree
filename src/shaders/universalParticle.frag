uniform sampler2D uMap;

varying vec3 vColor;
varying float vAlpha;

void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv) * 2.0;
    if (r > 1.0) discard;
    float soft = 1.0 - smoothstep(0.1, 1.0, r);
    float a = soft * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * 1.45, a);
}
