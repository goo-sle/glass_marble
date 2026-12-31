/* 공용 메인의 신랑 신부. 받은 그림(img/wed-*)을 다시 그리지 않고 부위마다 조금씩 밀어 움직인다: 숨쉬기, 머리 기울이기, 면사포, 치맛단, 부케, 꽃과 잎, 전구.
   하트와 꽃잎만 따로 떼어 둔 조각이다. 좌표는 모두 받은 그림의 픽셀(가로 60~1732, 세로 0~846) */
const WEDART = { pic: 'img/wed-pic.webp', map: 'img/wed-map.png', bits: [{ u: 'img/wed-bit0.webp', x: 868, y: 144, w: 90 }, { u: 'img/wed-bit1.webp', x: 520, y: 142, w: 41 }, { u: 'img/wed-bit2.webp', x: 330, y: 418, w: 59 }, { u: 'img/wed-bit3.webp', x: 574, y: 468, w: 49 }, { u: 'img/wed-bit4.webp', x: 1420, y: 325, w: 56 }, { u: 'img/wed-bit5.webp', x: 317, y: 650, w: 57 }, { u: 'img/wed-bit6.webp', x: 1458, y: 644, w: 51 }] };
const WEDGL = `precision highp float; varying vec2 v; uniform sampler2D pic, map; uniform float t, lean;
float bell(vec2 p, vec2 c, float r) { vec2 d = (p - c) / r; return exp(-dot(d, d)); }
float S(float a, float b, float x) { return smoothstep(a, b, x); }
vec2 turn(vec2 p, vec2 c, float a) { vec2 d = p - c; return vec2(-d.y, d.x) * a; }
vec2 pair(vec2 p) {
  float up = clamp((800. - p.y) / 600., 0., 1.1), side = S(862., 958., p.x), hem = S(600., 780., p.y) * S(885., 960., p.x), veil = S(1160., 1262., p.x) * S(270., 560., p.y) * (1. - S(665., 720., p.y));
  vec2 m = vec2(4.5 * up * sin(t * .9), -3. * up * (.5 + .5 * sin(t * 1.8)));                                         // 숨쉬며 함께 흔들리기
  m += turn(p, vec2(797., 470.), .017 * sin(t * 1.1 + .6) + .022 * lean) * S(505., 430., p.y) * (1. - side);           // 신랑 머리
  m += turn(p, vec2(1025., 490.), .016 * sin(t * 1.1 - .5) - .022 * lean) * S(575., 450., p.y) * side;                 // 신부 머리와 머리카락
  m += veil * vec2(8. * sin(t * 1.7 - p.y * .011) + 3. * sin(t * 2.9 - p.y * .02), 4. * sin(t * 1.7 - p.x * .02));
  m += hem * vec2(4.5 * sin(t * 1.35 - 1. + p.x * .006), 1.5 * sin(t * 1.9 + p.x * .03));
  m += bell(p, vec2(1015., 545.), 62.) * vec2(3. * sin(t * 1.35 - .7), 3. * sin(t * 1.8 - .8)) + bell(p, vec2(1028., 635.), 34.) * vec2(6. * sin(t * 2.1 - 1.2), 0.);
  m += bell(p, vec2(905., 605.), 60.) * vec2(0., 4. * sin(t * 1.35 + .4));                                             // 잡은 손
  return m;
}
// 꽃과 전구는 한 송이씩 통째로 움직인다. 한 송이 안에서 이동량이 달라지면 찌부러져 보인다
vec2 bulb(vec2 p, vec2 c, float k) { return turn(p, c - vec2(0., 22.), .17 * sin(t * 1.9 + k * 1.7)) * (1. - S(18., 22., distance(p, c))); }
vec2 garden(vec2 p, float leaf) {
  float up = clamp((785. - p.y) / 785., 0., 1.), x = p.x < 906. ? p.x : 1815. - p.x, q = clamp((x - 238.) / 285., 0., 1.), string = S(225., 262., x) * (1. - S(480., 520., x)) * (1. - S(280., 310., p.y));
  vec2 m = vec2(4. * up * sin(t * .8), 0.);                                                                            // 문은 모양 그대로 살짝 기울기만 한다
  m += leaf * vec2(3. * sin(t * 2.1 + p.x * .02 + p.y * .022) + S(690., 750., p.y) * 2. * sin(t * 1.9 + p.x * .04), 2.4 * sin(t * 1.7 + p.x * .022 - p.y * .016)) * S(792., 760., p.y);
  m.y += string * 5. * sin(3.1416 * q) * sin(t * 1.2 + step(906., p.x) * 1.3);
  return m + bulb(p, vec2(258., 163.), 0.) + bulb(p, vec2(308., 206.), 1.) + bulb(p, vec2(373., 241.), 2.) + bulb(p, vec2(438., 259.), 3.) + bulb(p, vec2(500., 263.), 4.)
    + bulb(p, vec2(1553., 162.), 5.) + bulb(p, vec2(1506., 201.), 6.) + bulb(p, vec2(1450., 231.), 7.) + bulb(p, vec2(1391., 249.), 8.) + bulb(p, vec2(1329., 258.), 9.);
}
float lamp(vec2 p, vec2 c, float k) { vec2 a = p - c; return exp(-dot(a, a) / 620.) * (.5 + .5 * sin(t * 1.6 + k * 2.4)); }
void main() {
  vec2 p = vec2(60. + v.x * 1672., v.y * 846.), s = p; float w = 0.;
  for (int i = 0; i < 3; i++) { vec2 k = texture2D(map, (s - vec2(60., 0.)) / vec2(1672., 846.)).rg; w = k.r; s = p - mix(garden(s, k.g), pair(s), w); }
  vec3 c = texture2D(pic, (s - vec2(60., 0.)) / vec2(1672., 846.)).rgb;
  float g = lamp(s, vec2(258., 163.), 0.) + lamp(s, vec2(308., 206.), 1.) + lamp(s, vec2(373., 241.), 2.) + lamp(s, vec2(438., 259.), 3.) + lamp(s, vec2(500., 263.), 4.) + lamp(s, vec2(1553., 162.), 5.) + lamp(s, vec2(1506., 201.), 6.) + lamp(s, vec2(1450., 231.), 7.) + lamp(s, vec2(1391., 249.), 8.) + lamp(s, vec2(1329., 258.), 9.);
  gl_FragColor = vec4(mix(c, vec3(1., .9, .5), min(.55, g * .55) * (1. - w)), 1.);
}`;
let wedOne;
export default function wedArt(h) {
  if (wedOne) return wedOne;                                                                                           // 화면을 다시 그려도 그림은 하나만 만들어 이어 쓴다
  const base = h('img', { src: WEDART.pic, alt: '' }), cv = h('canvas', { hidden: true }), bits = WEDART.bits.map(b => { const e = h('img', { className: 'bit', src: b.u, alt: '' }); Object.assign(e.style, { left: (b.x - 60) / 16.72 + '%', top: b.y / 8.46 + '%', width: b.w / 16.72 + '%' }); return e; });
  const box = wedOne = h('div', { className: 'wedPic', role: 'img', 'aria-label': '꽃 아치 아래 손을 잡은 유리와 구슬' }, base, cv, bits), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let paint = null;
  // 7초마다 머리를 맞대고 하트가 커진다
  const pose = box.pose = t => {
    const c = t % 7, lean = c > 3.4 && c < 6 ? Math.sin((c - 3.4) / 2.6 * Math.PI) ** 2 : 0, u = box.clientWidth / 1672;
    paint?.(t, lean);
    bits.forEach((e, i) => {
      if (!i) { const beat = Math.max(0, Math.sin(t * 3.6)) ** 6; e.style.transform = `translateY(${(4 * Math.sin(t * 1.4) - 12 * lean) * u}px) scale(${1 + .05 * beat + .22 * lean})`; return; }
      // 꽃잎: 제자리에서 시작해 흔들리며 떨어지고, 바닥에서 사라진 뒤 위에서 다시 나온다
      const b = WEDART.bits[i], y = (b.y + t * (26 + i * 3.5)) % 800, d = y - b.y;
      e.style.opacity = Math.min(1, y / 70, (800 - y) / 90); e.style.transform = `translate(${(26 * Math.sin(t * .9 + i * 2) - 26 * Math.sin(i * 2)) * u}px, ${d * u}px) rotate(${38 * Math.sin(t * 1.1 + i) - 38 * Math.sin(i)}deg) scaleX(${.72 + .28 * Math.cos(t * 1.5)})`;
    });
  };
  if (still) return box;
  const start = async () => {
    const map = new Image(); map.src = WEDART.map; await Promise.all([base.decode(), map.decode()]);
    const g = cv.getContext('webgl', { alpha: false, antialias: false }); if (!g) return;                              // 못 쓰는 기기에서는 멈춘 그림과 꽃잎만 보인다
    const prog = g.createProgram(); for (const [k, src] of [[g.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main() { v = vec2(a.x, 1. - a.y); gl_Position = vec4(a * 2. - 1., 0., 1.); }'], [g.FRAGMENT_SHADER, WEDGL]]) { const o = g.createShader(k); g.shaderSource(o, src); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(o)); g.attachShader(prog, o); }
    g.linkProgram(prog); g.useProgram(prog); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW); const a = g.getAttribLocation(prog, 'a'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    [base, map].forEach((im, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, im); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE); for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.LINEAR); });
    const at = n => g.getUniformLocation(prog, n), ut = at('t'), ul = at('lean'); g.uniform1i(at('pic'), 0); g.uniform1i(at('map'), 1);
    paint = (t, lean) => { const w = Math.min(1672, Math.round(box.clientWidth * Math.min(3, devicePixelRatio))), k = Math.round(w * 846 / 1672); if (!w) return; if (cv.width !== w || cv.height !== k) { cv.width = w; cv.height = k; g.viewport(0, 0, w, k); } g.uniform1f(ut, t); g.uniform1f(ul, lean); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); cv.hidden = false; };
    cv.addEventListener('webglcontextlost', () => { paint = null; cv.hidden = true; });
  };
  start().catch(e => console.warn('그림 움직임', e)).then(() => { let t = 0, was = 0; const run = n => { requestAnimationFrame(run); if (n - was < 30) return; const dt = Math.min(.1, (n - was) / 1000); was = n; if (!box.isConnected || box.still) return; const r = box.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return; pose(t += dt); }; requestAnimationFrame(run); });
  return box;
}
