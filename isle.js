/* 메인의 3D 섬: 계절과 오늘의 기분으로 모습이 정해진다. 블록을 쌓아
   외부 라이브러리 없이 WebGL로 그린다. 화면을 다시 그려도 캔버스 하나를 옮겨 쓴다(새로 만들면 브라우저의 WebGL 개수 제한에 걸린다) */
export default function makeIsle(h) {
  const cv = h('canvas', { className: 'isle', 'aria-hidden': 'true' }), g = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false });
  if (!g) return null;
  const TREES = [[2, 12], [-11, 12], [15, -9], [-19, 2], [19, 1], [2, -16]], sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x; }, pr = g.createProgram();
  g.attachShader(pr, sh(g.VERTEX_SHADER, 'attribute vec3 p,c;attribute vec2 l;uniform mat4 m;uniform vec3 tint;uniform float lift;varying vec3 v;void main(){gl_Position=m*vec4(p.x,p.y+lift,p.z,1.);v=mix(c*l.x*tint,c,l.y);}'));
  g.attachShader(pr, sh(g.FRAGMENT_SHADER, 'precision mediump float;varying vec3 v;void main(){gl_FragColor=vec4(v,1.);}')); ['p', 'c', 'l'].forEach((n, i) => { g.bindAttribLocation(pr, i, n); g.enableVertexAttribArray(i); }); g.linkProgram(pr); g.useProgram(pr); g.enable(g.DEPTH_TEST); g.enable(g.CULL_FACE);
  const U = n => g.getUniformLocation(pr, n), um = U('m'), ut = U('tint'), ul = U('lift'), land = g.createBuffer(), air = g.createBuffer();
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255), rnd = (a, b = 0) => { const x = Math.sin(a * 12.9 + b * 78.2) * 43758.5; return x - Math.floor(x); };
  const FACES = [[0, 1, 0, 1], [0, -1, 0, .5], [1, 0, 0, .74], [-1, 0, 0, .88], [0, 0, 1, .82], [0, 0, -1, .62]];
  // 계절: 풀밭, 성긴 나무, 우거진 나무, 바닥에 떨어진 잎, 꽃
  const SEASON = [
    { grass: ['#8fcb66', '#82c05b', '#9bd473', '#88c661'], bare: ['#7db95f', '#8cc56c', '#72ad55'], full: ['#f7b6cb', '#f39dba', '#fbd0de', '#ee8dae'], fall: '#f7c3d3', bloom: ['#ffd24d', '#ff8b6b', '#c79bf0', '#ffffff', '#ff9fc0'] },
    { grass: ['#74b84c', '#69ac44', '#7fc255', '#6fb249'], bare: ['#5fa04a', '#569443', '#6bad54'], full: ['#3f8f3c', '#4a9a44', '#37843a', '#4a9a44'], fruit: ['#ff8a3c', '#f04e45'], bloom: ['#ffcf33', '#ffcf33', '#ff7a5c', '#5aa7e8', '#ffffff'] },
    { grass: ['#b9b65a', '#adaa50', '#c4bd63', '#b3a94f'], bare: ['#9aa653', '#8b994a', '#a8b05d'], full: ['#e8743b', '#d9542f', '#f2a03d', '#c9402c'], fall: '#e58a3f', bloom: ['#f4a13c', '#fff0c2', '#d86aa0', '#fff0c2', '#f4a13c'] },
    { grass: ['#f7fafc', '#eef3f7', '#ffffff', '#e4ecf2'], bare: null, full: ['#3d7a55', '#356d4b', '#478560', '#3d7a55'], lamps: ['#ff5b52', '#ffd34d', '#5fb7ff', '#ff9fd0'], bloom: ['#e0403f', '#e0403f', '#f6d365', '#e0403f', '#ffffff'] }];
  let count = 0, drops = 0, state = {}, sig = '', turn = -.62, hop = 0, loop = 0, drawn = 0;
  // 블록 { 자리: [색, 빛남] } → 보이는 면만 삼각형으로. 모서리가 막힌 정도로 그늘을 넣는다
  const at = (x, y, z) => x + 64 | y + 64 << 7 | z + 64 << 14, tone = {}, occ = new Uint8Array(1 << 21);
  function mesh(vox) {
    const out = [], has = (x, y, z) => occ[at(x, y, z)];
    occ.fill(0); for (const k of vox.keys()) occ[k] = 1;
    // 해 쪽(왼쪽 앞 위)에 다른 블록이 있으면 그늘. 구름(16칸 위)은 빼고 본다
    const shade = (x, y, z) => { for (let i = 1; i < 18; i++) { const Y = Math.round(y + i * .8); if (Y > 14) break; if (has(Math.round(x - i * .62), Y, Math.round(z + i * .45))) return .7; } return 1; };
    for (const [k, [col, glow]] of vox) {
      const x = (k & 127) - 64, y = (k >> 7 & 127) - 64, z = (k >> 14) - 64, c = tone[col] ||= rgb(col);
      for (const [a, b, d, light] of FACES) {
        if (has(x + a, y + b, z + d)) continue;
        const sun = b < 0 || a > 0 || d < 0 ? 1 : shade(x + a, y + b, z + d), u = a ? [0, 1, 0] : [1, 0, 0], w = d ? [0, 1, 0] : [0, 0, 1], q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
          const s = [x + a, y + b, z + d], e = has(s[0] + u[0] * i, s[1] + u[1] * i, s[2] + u[2] * i), f = has(s[0] + w[0] * j, s[1] + w[1] * j, s[2] + w[2] * j), o = has(s[0] + u[0] * i + w[0] * j, s[1] + u[1] * i + w[1] * j, s[2] + u[2] * i + w[2] * j);
          return [...[x, y, z].map((v, n) => v + ([a, b, d][n] + u[n] * i + w[n] * j) / 2), ...c, light * sun * (1 - .13 * (e && f ? 3 : e + f + o)), glow]; });
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], flip = n[0] * a + n[1] * b + n[2] * d < 0;
        for (const i of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) out.push(...q[i]);
      }
    }
    return new Float32Array(out);
  }
  function build() {
    const vox = new Map(), put = (x, y, z, c, glow = 0) => vox.set(at(x, y, z), [c, glow]), any = (l, a, b) => l[Math.floor(rnd(a, b) * l.length)], { mood, season, scene } = state, T = SEASON[season], snow = season === 3, night = mood >= 4;   // 지친 날과 힘든 날은 창에 불이 켜진다
    const pond = (x, z) => scene === 'beach' ? 9 : ((x - 11) / 6.4) ** 2 + ((z - 8) / 4.4) ** 2;
    for (let x = -24; x <= 24; x++) for (let z = -24; z <= 24; z++) {
      const r = Math.hypot(x, z) + rnd(x, z) * .9; if (r > 24) continue;
      const sea = scene === 'beach' && z > 8 + Math.sin(x / 4) * 1.6 - x * .12, wet = sea || pond(x, z) < 1, path = scene === 'home' && !wet && z > -2 && z < 23 && Math.abs(x + 5 - Math.round(Math.sin(z / 3) * 1.4)) < 1.2;
      if (!wet) put(x, 0, z, snow && scene === 'beach' && rnd(x + 9, z) < .82 ? any(['#ffffff', '#f3f7fb', '#e9f0f7'], x, z) : path ? any(['#e3cda0', '#d9c08e'], x, z) : any(scene === 'beach' ? ['#f3dfae', '#eed69d', '#f7e7bf', '#efdaa6'] : T.grass, x, z));
      put(x, -1, z, wet ? any(season === 3 && !sea ? ['#cfe8f3', '#dff1f8', '#c1e0ee'] : ['#6fc3e6', '#7fcdec', '#62b9df'], x, z) : scene === 'beach' ? '#e2c88c' : season === 3 ? '#cbd8e0' : '#6da64a');
      for (let y = 2; y < 10; y++) if (r < 24.6 - (y - 2) * 1.5 - (y > 4 ? (y - 4) * 1.5 : 0) - rnd(x, z + y) * 1.8) put(x, -y, z, any(y < 4 ? ['#a9764a', '#9c6b42'] : ['#8b6e58', '#7c6350', '#977a62'], x + y, z));
      if (sea && rnd(x, z + 60) < .05) put(x, -1, z, '#e8f8ff');
      if (scene === 'home' && !wet && !path && r > 22.2 && r < 23.3) { put(x, 1, z, '#f4eee2'); if ((x + z) % 2 === 0) put(x, 2, z, '#f4eee2'); }
      if (!wet && pond(x, z) < 1.45 && rnd(x, z + 40) < .5) put(x, 1, z, '#b9b4ab');
    }
    if (scene === 'home') {
    for (let x = -10; x <= -2; x++) for (let z = -10; z <= -4; z++) for (let y = 1; y <= 5; y++) {
      if (x > -10 && x < -2 && z > -10 && z < -4) continue;
      const win = z === -4 && y > 2 && y < 5 && (x === -9 || x === -8 || x === -3 || x === -4) || x === -2 && y > 2 && y < 5 && (z === -8 || z === -7 || z === -6), door = z === -4 && y < 4 && (x === -6 || x === -5);
      put(x, y, z, win ? night ? '#ffd86b' : '#a9d9ec' : door ? '#8a5a3a' : y === 1 ? '#cfc3b0' : '#f6ead0', win && night ? 1 : 0);
    }
    for (let i = 0; i < 5; i++) for (let x = -11; x <= -1; x++) for (const z of [-11 + i, -3 - i]) { put(x, 6 + i, z, snow ? '#fbfdff' : any(['#d9574a', '#cf4d42', '#e0645a'], x, i)); if (x === -10 || x === -2) for (let k = z + 1; z < -7 && k < -3 - i; k++) put(x, 6 + i, k, '#f6ead0'); }
    for (let y = 8; y < 13; y++) for (const x of [-4, -3]) for (const z of [-9, -8]) put(x, y, z, y === 12 ? '#8d4a40' : '#b06456');
    } else if (scene === 'camp') {   // 텐트와 모닥불
      for (let i = 0; i < 7; i++) for (let z = -11; z <= -2; z++) for (const x of [-13 + i, -1 - i]) put(x, 1 + i, z, snow && i > 3 ? '#ffffff' : any(z % 3 ? ['#f08a3c', '#e87f33'] : ['#fff1d6'], x, z));
      for (let i = 0; i < 6; i++) for (let x = -12 + i; x <= -2 - i; x++) { put(x, 1 + i, -11, '#d9742d'); if (Math.abs(x + 7) > 1.6 - i * .3) put(x, 1 + i, -3, '#f7dcb0'); else if (night) put(x, 1 + i, -4, '#ffd86b', 1); }
      for (let a = 0; a < 10; a++) put(Math.round(-6 + Math.cos(a * .63) * 3), 1, Math.round(5 + Math.sin(a * .63) * 3), '#a8a39b');
      for (const [x, y, z, c] of [[-7, 1, 5, '#7a4e32'], [-5, 1, 5, '#7a4e32'], [-6, 1, 4, '#7a4e32'], [-6, 1, 6, '#7a4e32'], [-6, 1, 5, '#ff7a2f'], [-6, 2, 5, '#ff9c3a'], [-7, 2, 5, '#ffb347'], [-6, 2, 4, '#ffb347'], [-6, 3, 5, '#ffd34d']]) put(x, y, z, c, c[1] === 'f' ? 1 : 0);
      for (const [x, z] of [[-12, 4], [-1, 7]]) for (let k = 0; k < 4; k++) { put(x, 1, z + k, '#94694a'); put(x + 1, 1, z + k, '#a3744f'); }
    } else {   // 바닷가 오두막과 배
      for (let x = -12; x <= -3; x++) for (let z = -12; z <= -5; z++) { put(x, 2, z, '#c89b66'); if ((x === -12 || x === -3) && (z === -12 || z === -5)) put(x, 1, z, '#8a5f3f'); if (x > -12 && x < -3 && z > -12 && z < -6) for (let y = 3; y < 7; y++) { if (x > -11 && x < -4 && z > -11 && z < -7) continue; const win = z === -7 && y > 3 && y < 6 && (x < -8 || x > -6) && x > -11 && x < -4; put(x, y, z, win ? night ? '#ffd86b' : '#a9e0ec' : z === -7 && (x === -8 || x === -7) && y < 6 ? '#8a5a3a' : '#f7f2e4', win && night ? 1 : 0); } }
      for (let i = 0; i < 5; i++) for (let x = -13 + i; x <= -2 - i; x++) for (let z = -13 + i; z <= -4 - i; z++) if (x === -13 + i || x === -2 - i || z === -13 + i || z === -4 - i || i === 4) put(x, 7 + i, z, snow ? '#fbfdff' : any(['#d9b163', '#cfa556', '#e2bc70'], x, z));
      for (let a = -4; a <= 4; a++) for (let c = -1; c <= 1; c++) if (Math.abs(a) < 4 || !c) { put(6 + a, 0, 16 + c, '#fff8ec'); if (Math.abs(a) > 2 || c) put(6 + a, 1, 16 + c, '#e0554e'); }
      for (let y = 1; y < 9; y++) put(6, y, 16, '#8a5f3f'); for (let y = 3; y < 9; y++) for (let k = 1; k < 9 - y + 1; k++) put(6 + k, y, 16, '#ffffff');
    }
    // 나무: 계절에 맞는 여섯 그루. 지치거나 힘든 날은 절반만 우거진다
    TREES.forEach(([x, z], i) => { const on = !night || i % 2 === 0; for (let y = 1; y < 5; y++) put(x, y, z, '#8a5f3f');
      const cy = on ? 7 : 6;
      if (scene === 'beach') {
        const top = on ? 9 : 6; for (let y = 5; y < top; y++) put(x, y, z, '#a3744f'); for (let y = 1; y < 5; y++) put(x, y, z, y % 2 ? '#a3744f' : '#946845');
        for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) for (let k = 0, n = on ? 5 : 3; k < n - (a && c ? 1 : 0); k++) { const lamp = on && season === 3 && k === n - 2; put(x + a * k, top + (k < 2 ? 1 : k < 4 ? 0 : -1), z + c * k, lamp ? T.lamps[(k + a + c + 4) % 4] : any(on ? ['#4fae55', '#43a04b', '#5dbb60'] : ['#8bbf6a', '#7db35d'], a + k, c + i), lamp ? night ? 1 : .5 : 0); }
        if (on) for (const [a, c] of [[1, 0], [0, 1], [-1, 0]]) put(x + a, top - 1, z + c, season === 0 ? '#ff9fc0' : '#8a5a3a');
        return;
      }
      if (season === 3 && on) {   // 눈 덮인 전구 트리
        for (let y = 2; y < 12; y++) { const R = (12 - y) * .36 + (y % 3 === 2 ? .9 : y % 3 === 0 ? .3 : 0); for (let a = -4; a <= 4; a++) for (let c = -4; c <= 4; c++) { const r = Math.hypot(a, c); if (r > R) continue; const edge = r > R - 1, lamp = edge && rnd(a * 3 + y, c + i) < .17; put(x + a, y, z + c, lamp ? any(T.lamps, a + y, c) : edge && y % 3 === 2 && rnd(a + y, c) < .65 ? '#ffffff' : any(T.full, a + y, c + i), lamp ? night ? 1 : .5 : 0); } }
        put(x, 12, z, '#ffd34d', 1);
      } else if (!T.bare && !on) {   // 겨울 빈 가지
        for (let y = 5; y < 8; y++) put(x, y, z, '#8a5f3f');
        for (const [a, b, c] of [[1, 5, 0], [2, 6, 0], [3, 7, 0], [-1, 6, 0], [-2, 7, 0], [0, 5, 1], [0, 6, 2], [0, 6, -1], [0, 7, -2], [0, 8, -2]]) put(x + a, b, z + c, '#94694a');
        put(x + 3, 8, z, '#ffffff'); put(x - 2, 8, z, '#ffffff');
      } else {
        const R = on ? 3.1 : 2.3;
        for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -4; c <= 4; c++) { const r = Math.hypot(a, b * 1.1, c) + rnd(a + i * 7, b * 9 + c) * .9; if (r < R) put(x + a, cy + b, z + c, snow && b > 0 ? '#ffffff' : on && T.fruit && r > R - 1 && rnd(a * 5 + b, c + i) < .16 ? any(T.fruit, a, i) : any(on ? T.full : T.bare, a + b, c + i)); }
      }
      if (on && T.fall && scene !== 'beach') for (let k = 0; k < 8; k++) { const px = x + Math.round((rnd(k, i) - .5) * 7), pz = z + Math.round((rnd(i, k + 3) - .5) * 7); if (vox.has(at(px, 0, pz))) put(px, 0, pz, T.fall); }
    });
    if (season === 3) for (const [y, r] of [[1, 1.6], [2, 1.9], [3, 1.6], [4, 1.5], [5, 1.5], [6, 1.5]]) for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) if (Math.hypot(a, c) < r) put(9 + a, y, 1 + c, y === 4 ? '#e0554e' : y === 5 && c === 1 && !a ? '#ff9a3c' : '#ffffff');   // 눈사람
    if (season === 1 || scene === 'beach' && season !== 3) { const px = scene === 'beach' ? 12 : 13, pz = scene === 'beach' ? 3 : 15; for (let y = 1; y < 6; y++) put(px, y, pz, '#f4eee2'); for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) if (Math.hypot(a, c) < 3.4) put(px + a, 6 + (Math.hypot(a, c) < 1.6 ? 1 : 0), pz + c, (a + 9) % 2 ? '#ff7f6e' : '#ffffff'); }   // 파라솔
    // 꽃 여덟 송이
    for (let i = 0, n = 0; n < 8 && i < 200; i++) { const x = Math.round((rnd(i, 5) - .5) * 38), z = Math.round((rnd(5, i) - .5) * 38); if (vox.has(at(x, 1, z)) || !vox.has(at(x, 0, z)) || pond(x, z) < 1.5 || Math.hypot(x, z) > 20 || x > -14 && x < 0 && z < -1) continue; put(x, 1, z, '#4f9440'); put(x, 2, z, T.bloom[n % 5]); n++; }
    for (const [x, z] of scene === 'beach' ? [[-15, 4]] : [[-11, 2], [3, 3]]) { for (let y = 1; y < 6; y++) put(x, y, z, '#4a4a55'); put(x, 6, z, night ? '#ffe28a' : '#f2ecd8', night ? 1 : 0); }
    // 기분: 최고는 무지개와 풍선, 좋음은 해와 하트, 보통은 흰 구름, 지침은 초승달과 zZ, 힘듦은 먹구름
    const ball = (x, y, z, r, c, glow = 0) => { for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) for (let d = -5; d <= 5; d++) if (Math.hypot(a, b, d) < r) put(x + a, y + b, z + d, c, glow); };
    const puff = (list, c) => { for (const [x, y, z, r] of list) for (let a = -5; a <= 5; a++) for (let b = -3; b <= 3; b++) for (let d = -3; d <= 3; d++) if (Math.hypot(a, b * 1.6, d * 1.2) < r) put(x + a, y + b, z + d, c); };
    const dots = (rows, x, y, z, c, glow = 0) => rows.forEach((r, i) => [...r].forEach((v, k) => { if (v === '#') put(x + k, y - i, z, c, glow); }));
    if (mood === 1) {
      ['#f0605f', '#f79a4a', '#f7d04f', '#74c476', '#5a9fe0'].forEach((c, i) => { for (let a = 0; a <= 180; a++) put(Math.round(Math.cos(a * Math.PI / 180) * (19 - i)), Math.max(1, Math.round(Math.sin(a * Math.PI / 180) * (19 - i))), -13, c, .35); });
      for (const [x, z, y, c] of [[8, 6, 13, '#ff6f7d'], [12, 4, 10, '#ffd34d'], [10, 9, 8, '#7cc3f5']]) { ball(x, y, z, 2.6, c); for (let k = 1; k < y - 2; k++) put(x, k, z, '#cfc7b8'); }
    }
    if (mood === 2) { ball(13, 19, -10, 3.4, '#ffcf3f', .8); for (const [a, b] of [[5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [-4, 4], [4, -4], [-4, -4]]) put(13 + a, 19 + b, -10, '#ffb52e', .8); dots(['## ##', '#####', '#####', ' ### ', '  #  '], -10, 21, -7, '#ff7d8f', .4); }
    if (mood === 3) puff([[4, 18, -10, 3], [8, 19, -10, 3.6], [12, 18, -10, 2.8]], '#f1f5f8');
    if (mood === 4) { for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (Math.hypot(a, b) < 4.3 && Math.hypot(a - 2, b - 1) > 3.6) put(13 + a, 19 + b, -10, '#ffe08a', 1); dots(['####', '  # ', ' #  ', '####'], -7, 20, -7, '#fff6df', .7); dots(['###', ' # ', '###'], -1, 23, -7, '#fff6df', .7); }
    if (mood === 5) puff([[-6, 19, -8, 3.6], [-1, 20, -8, 4.4], [5, 20, -8, 4.6], [10, 19, -8, 3.8]], '#8f9bab');
    const a = mesh(vox); count = a.length / 8; g.bindBuffer(g.ARRAY_BUFFER, land); g.bufferData(g.ARRAY_BUFFER, a, g.STATIC_DRAW);
  }
  // 비는 세로 획, 눈은 작은 알갱이
  const falls = () => state.mood === 1 || state.mood === 5;
  function fallen(t) {
    const out = [], party = state.mood === 1, snow = party || state.season === 3, ink = (party ? ['#ff6f7d', '#ffd34d', '#5fb7ff', '#86cf74', '#f6a5d0'] : [snow ? '#a9c8e8' : '#5f8fc9']).map(rgb), n = snow ? 90 : 64, w = snow ? .28 : .1, len = snow ? .28 : 1;
    for (let i = 0; i < n; i++) {
      const c = ink[i % ink.length], a = rnd(i, 1) * 6.28, r = Math.sqrt(rnd(i, 2)) * 22, x = Math.cos(a) * r, z = Math.sin(a) * r, y = 17 - (rnd(i, 3) * 17 + t * (snow ? 3 : 15)) % 17;
      for (const [fx, fy, fz, light] of FACES) { const u = fx ? [0, 1, 0] : [1, 0, 0], v = fz ? [0, 1, 0] : [0, 0, 1], q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, s]) => { const o = [0, 1, 2].map(k => [fx, fy, fz][k] + u[k] * p + v[k] * s); return [x + o[0] * w, y + o[1] * len, z + o[2] * w, ...c, light, .6]; }), k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const e of k[0] * fx + k[1] * fy + k[2] * fz < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) out.push(...q[e]); }
    }
    drops = out.length / 8; g.bindBuffer(g.ARRAY_BUFFER, air); g.bufferData(g.ARRAY_BUFFER, new Float32Array(out), g.DYNAMIC_DRAW);
  }
  function show(now = performance.now(), size) {
    const box = size || cv.getBoundingClientRect(); if (!size && !cv.isConnected || !box.width) return;
    const k = Math.min(devicePixelRatio || 1, 2), W = Math.round(box.width * k), H = Math.round(box.height * k); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    // 세로로 돌린 뒤 위에서 비스듬히 내려다본다
    const C = Math.cos(turn), Z = Math.sin(turn), P = Math.cos(.4), Q = Math.sin(.4), D = 160, high = 25, low = 17, mid = (high - low) / 2, half = Math.max((high + low) / 2 + .5, 26.5 * H / W);
    // 행 우선으로 적은 뒤 WebGL 순서로 뒤집는다
    const X = [C, 0, Z, 0], Y = [Z * Q, P, -C * Q, -mid], F = [-Z * P, Q, C * P, 0], sx = H / W / half * D, sy = D / half, rows = [X.map(v => v * sx), Y.map(v => v * sy), F.map((v, i) => -v * 1.5 + (i === 3 ? D * .5 : 0)), F.map((v, i) => -v + (i === 3 ? D : 0))];
    g.uniformMatrix4fv(um, false, new Float32Array([0, 1, 2, 3].flatMap(c => rows.map(r => r[c])))); g.viewport(0, 0, W, H); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    const age = (now - hop) / 420; g.uniform1f(ul, age < 1 && age > 0 ? Math.sin(age * Math.PI) * 1.4 : 0); g.uniform3fv(ut, [[1.04, 1.02, .97], [1.08, 1.05, .98], [1.08, 1.04, .94], [1.04, 1.02, .97], [.86, .74, .84], [.72, .78, .9]][state.mood]);
    const part = (b, n) => { g.bindBuffer(g.ARRAY_BUFFER, b); [[3, 0], [3, 12], [2, 24]].forEach(([s, o], i) => g.vertexAttribPointer(i, s, g.FLOAT, false, 32, o)); g.drawArrays(g.TRIANGLES, 0, n); };
    part(land, count); if (falls()) { g.uniform1f(ul, 0); fallen(now / 1000); part(air, drops); }
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function tick(now) { loop = 0; const r = cv.getBoundingClientRect(), on = cv.isConnected && r.bottom > 0 && r.top < innerHeight; if (on && now - drawn > 30) { drawn = now; show(now); } if (cv.isConnected && !still.matches && (falls() || now - hop < 450 || now !== drawn)) loop = requestAnimationFrame(tick); }
  const wake = () => { loop ||= requestAnimationFrame(tick); };
  new ResizeObserver(wake).observe(cv);
  // 좌우로 끌면 돈다
  let from = null;
  cv.onpointerdown = e => { from = e.clientX; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = e => { if (from == null) return; const d = e.clientX - from; from = e.clientX; turn += d * .011; wake(); };
  cv.onpointercancel = () => { from = null; };
  cv.onpointerup = cv.onpointercancel;
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); cv.hidden = true; });
  // 멈춘 그림 한 장
  const shot = (width, height) => { show(performance.now() + 1e3, { width, height }); const url = cv.toDataURL(); wake(); return url; };
  return { cv, shot, set(s) { state = s; const next = JSON.stringify(s); if (next !== sig) { if (sig) hop = performance.now(); sig = next; build(); } wake(); return cv; } };
}
