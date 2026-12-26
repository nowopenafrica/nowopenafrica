/**
 * Pixel effects for Video Studio in one WebGL2 fragment shader: temperature,
 * tint, highlights, shadows, sharpen, glow, colour fringes, glitch, pixelate,
 * lens, light leak and green screen.
 *
 * The preview and every export call the same function, so the file matches the
 * screen. One hidden canvas and one context serve the whole editor: a browser
 * allows only a handful of contexts, and the caller copies the result out at
 * once, before the next call reuses it.
 *
 * `applyGpu` returns null when there is no WebGL2 (or the picture may not be
 * read, e.g. a link without CORS). The caller then draws the plain picture,
 * and the editor says so through `gpuAvailable()`.
 */

import type { GpuFx } from './videoEffects';

const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D tex; uniform vec2 px; uniform float seed;
uniform float temperature, tint, highlights, shadows, sharpen, glow, rgbSplit, glitch, pixelate, lens, leak;
uniform vec4 key; uniform vec2 keyRange;
float rnd(float n){ return fract(sin(n * 91.3458 + seed * 7.13) * 47453.5453); }
float luma(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
vec4 at(vec2 q){ if(q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return vec4(0.); return texture(tex, q); }
vec2 chromaOf(vec3 c){ return vec2(-.1687*c.r - .3313*c.g + .5*c.b, .5*c.r - .4187*c.g - .0813*c.b); }
void main(){
  vec2 q = uv;
  if(abs(lens) > .001){ vec2 d = q - .5; float r2 = dot(d, d); q = .5 + d * (1. - lens * (.5 - r2) * .9) ; }
  if(glitch > .001){
    float band = floor(q.y * 26.);
    float on = step(1. - glitch * .55, rnd(band));
    q.x += on * (rnd(band + 40.) - .5) * .22 * glitch;
  }
  if(pixelate > .001){
    float n = mix(220., 12., clamp(pixelate, 0., 1.));
    vec2 cells = vec2(n, max(1., floor(n * px.x / px.y)));
    q = (floor(q * cells) + .5) / cells;
  }
  vec4 c = at(q);
  if(rgbSplit > .001){
    float s = rgbSplit * .014;
    vec4 a = at(q + vec2(s, 0.)), b = at(q - vec2(s, 0.));
    c = vec4(a.r, c.g, b.b, max(c.a, max(a.a, b.a)));
  }
  if(sharpen > .001){
    vec3 n = at(q + vec2(px.x, 0.)).rgb + at(q - vec2(px.x, 0.)).rgb + at(q + vec2(0., px.y)).rgb + at(q - vec2(0., px.y)).rgb;
    c.rgb += (c.rgb * 4. - n) * sharpen * .6;
  }
  if(key.a > .5){
    float d = distance(chromaOf(c.rgb), chromaOf(key.rgb));
    float a = smoothstep(keyRange.x, keyRange.x + max(.001, keyRange.y), d);
    float spill = 1. - smoothstep(keyRange.x, keyRange.x + keyRange.y + .18, d);
    c.rgb = mix(c.rgb, vec3(luma(c.rgb)), spill * .8);
    c.a *= a;
  }
  c.rgb += vec3(temperature * .0022, 0., -temperature * .0022);
  c.rgb += vec3(tint * .0011, -tint * .0016, tint * .0011);
  float l = clamp(luma(c.rgb), 0., 1.);
  c.rgb += shadows * .0035 * (1. - l) * (1. - l) * smoothstep(-.02, .25, l + .1);
  c.rgb += highlights * .0035 * l * l;
  if(glow > .001){
    vec3 g = vec3(0.); float w = 0.;
    for(int i = 0; i < 24; i++){
      float f = float(i); float a = f * 2.39996; float r = sqrt((f + .5) / 24.);
      vec3 s = at(q + vec2(cos(a) * px.x / px.y, sin(a)) * r * .055 * vec2(1., 1.)).rgb;
      float b = smoothstep(.45, 1., luma(s)); float k = 1. - r * .6;
      g += s * b * k; w += k;
    }
    c.rgb = 1. - (1. - clamp(c.rgb, 0., 1.)) * (1. - clamp(g / w * glow * 1.7, 0., 1.));
  }
  if(leak > .001){
    float x = q.x + .25 * sin(q.y * 2.4 + seed * .05);
    float band = exp(-pow((x - (.15 + .7 * fract(seed * .008))) * 2.6, 2.));
    vec3 warm = mix(vec3(1., .32, .08), vec3(1., .75, .35), band);
    c.rgb = 1. - (1. - clamp(c.rgb, 0., 1.)) * (1. - warm * band * clamp(leak, 0., 1.) * .95);
  }
  c.rgb = clamp(c.rgb, 0., 1.);
  o = vec4(c.rgb * c.a, c.a);
}`;

const FLOATS = ['temperature', 'tint', 'highlights', 'shadows', 'sharpen', 'glow', 'rgbSplit', 'glitch', 'pixelate', 'lens', 'leak'] as const;

interface Gpu {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  loc: Record<string, WebGLUniformLocation | null>;
}

let gpu: Gpu | null | undefined;

function build(): Gpu | null {
  if (typeof document === 'undefined' || typeof WebGL2RenderingContext === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]] as const) {
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.disable(gl.BLEND);
  const loc: Gpu['loc'] = {};
  for (const n of [...FLOATS, 'px', 'seed', 'key', 'keyRange']) loc[n] = gl.getUniformLocation(prog, n);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gpu = undefined; });
  return { canvas, gl, loc };
}

const engine = (): Gpu | null => {
  if (gpu === undefined) { try { gpu = build(); } catch { gpu = null; } }
  return gpu;
};

export const gpuAvailable = (): boolean => engine() !== null;

export function hexRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 1, 0];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** The picture with `fx` applied, on a shared canvas `width` x `height`: draw it before calling again. */
export function applyGpu(source: TexImageSource, width: number, height: number, fx: GpuFx, seed: number): HTMLCanvasElement | null {
  const g = engine();
  if (!g) return null;
  const { gl, canvas, loc } = g;
  const w = Math.max(2, Math.min(4096, Math.round(width)));
  const h = Math.max(2, Math.min(4096, Math.round(height)));
  try {
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  } catch {
    return null;
  }
  for (const k of FLOATS) gl.uniform1f(loc[k], fx[k]);
  gl.uniform2f(loc.px, 1 / w, 1 / h);
  gl.uniform1f(loc.seed, seed % 997);
  const c = fx.chroma;
  const [r, gr, b] = c ? hexRgb(c.color) : [0, 0, 0];
  gl.uniform4f(loc.key, r, gr, b, c ? 1 : 0);
  gl.uniform2f(loc.keyRange, c ? c.tolerance * 0.5 : 0, c ? c.softness * 0.4 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return canvas;
}
