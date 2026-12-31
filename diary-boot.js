// 다이어리 로딩 화면: 연필이 한 줄로 그림을 그려 나가는 그림일기 한 장. diary.js는 라이브러리를 다 받은 뒤에 켜지므로 그 전에 도는 것만 여기 둔다.
// 자세는 모두 시각 t(초) 하나로 정한다. 종이가 왼쪽으로 흐르고 연필 끝은 늘 그리는 선 위에 있다
(() => {
const boot = document.getElementById('boot'), part = Object.fromEntries([...boot.querySelectorAll('[data-p]')].map(e => [e.dataset.p, e])), $ = k => part[k], US = localStorage.diaryBook === 'us', NS = 'http://www.w3.org/2000/svg';
const make = (tag, at, up) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); up?.append(e); return e; };
const { sin, cos, PI, min, max, atan2 } = Math, TAU = 2 * PI, mod = (x, n) => (x % n + n) % n, n = x => x.toFixed(2);
const smooth = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

// 색연필로 칠한 느낌: 비스듬한 줄무늬
const COLOR = { sun: '#ffc94d', pink: '#f48fa8', red: '#ef7466', blue: '#8cc4e6', green: '#8cc474', yellow: '#ffd25e', brown: '#d3a077', cat: '#f6b26b', white: '#d5e6ee' };
for (const [k, c] of Object.entries(COLOR)) { const p = make('pattern', { id: 'boot-' + k, width: 5, height: 5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(38)' }, boot.querySelector('defs')); make('rect', { width: 5, height: 5, fill: c, opacity: .38 }, p); make('rect', { width: 3.3, height: 5, fill: c, opacity: .85 }, p); }

// 한 줄 그림. 저마다 땅(y=0)에서 시작해 땅에서 끝난다: [시작 x, 끝 x, 선, [색칠]..., 덧그림]
const petal = (x, y) => [...Array(5)].map((_, i) => { const a = (90 + 72 * i) * PI / 180, p = d => `${n(x + 19 * cos(a + d))} ${n(y + 19 * sin(a + d))}`; return `C${p(-.62)} ${p(.62)} ${x} ${y}`; }).join('');
const DRAW = [
  [20, 84, 'M20 0Q44 2 52 -10C20 -32 26 -58 42 -56Q50 -55 52 -45Q54 -55 62 -56C78 -58 84 -32 52 -10Q60 2 84 0', [['pink', 'M52 -11C22 -32 28 -56 42 -55Q50 -54 52 -44Q54 -54 62 -55C76 -57 82 -32 52 -11z']], ''],
  [112, 180, 'M112 0H118V-36L146 -62L174 -36H118H174V0H180', [['red', 'M116 -37L146 -63L176 -37z'], ['yellow', 'M119 -35H173V-1H119z']], 'M139 0V-19Q146 -26 153 -19V0M126 -27h7v7h-7zM160 -27h7v7h-7z'],
  [206, 252, `M206 0Q226 1 229 -14Q230 -24 229 -40${petal(229, -40)}Q231 -16 230 -10Q236 1 252 0`, [['pink', `M229 -40${petal(229, -40)}z`], ['yellow', 'M223 -40a6 6 0 1 0 12 0a6 6 0 1 0-12 0z'], ['green', 'M230 -10Q242 -26 247 -18Q246 -8 230 -8z']], 'M230 -10Q242 -26 247 -18Q246 -8 230 -8'],
  [278, 346, 'M278 0H292Q286 -6 286 -38H324Q324 -34 324 -30Q340 -34 339 -20Q337 -9 322 -12Q321 -4 318 0H346', [['blue', 'M286 -38H324V-30L322 -12Q321 -4 318 0H292Q286 -6 286 -38z']], 'M298 -47q-5 -5 0 -10t0 -10M311 -47q-5 -5 0 -10t0 -10'],
  [372, 442, 'M372 0H401Q404 -12 401 -24C384 -20 376 -34 386 -42C380 -56 394 -66 404 -60C414 -70 430 -60 426 -48C440 -42 432 -22 412 -25Q409 -12 412 0H442', [['green', 'M401 -25C384 -21 377 -34 387 -42C381 -56 394 -65 404 -59C414 -69 429 -60 425 -48C438 -42 431 -23 412 -26z'], ['brown', 'M401 -27H412Q409 -12 412 0H401Q404 -12 401 -27z']], 'M396 -44h.1M414 -50h.1M410 -36h.1'],
  [468, 542, 'M468 0H484C478 -14 480 -34 486 -40L485 -58L498 -48H510L523 -58L522 -40C529 -32 530 -14 524 0H542', [['cat', 'M485 -1C479 -14 481 -34 487 -40L486 -56L498 -47H510L522 -56L521 -40C528 -32 529 -14 523 -1z']], 'M497 -35v3M511 -35v3M501 -27q3 4 3 -1q0 5 3 1M481 -29h-8M482 -24l-7 3M527 -29h8M526 -24l7 3M525 -6Q540 -6 537 -18'],
  [566, 640, 'M566 0Q584 1 589 -8L602 -58L615 -10L582 -40H624L589 -8Q600 1 640 0', [['yellow', 'M589 -8L602 -58L615 -10L582 -40H624z']], 'M572 -44l-5 -3M632 -56l4 -4M574 -22h-5'],
];
const L = 664, V = 54, X0 = 236, GROUND = 262;   // 한 바퀴 길이, 종이가 흐르는 속도(칸/초), 연필 끝의 가운데 자리, 땅
const seg = []; { let x = 0; const line = to => { seg.push({ a: x, b: to, d: `M${x} 0Q${(x + to) / 2} ${to % 4 ? 2 : -2} ${to} 0`, fill: [], extra: '' }); x = to; }; for (const [a, b, d, fill, extra] of DRAW) { line(a); seg.push({ a, b, d, fill, extra }); x = b; } line(L); }
const copies = [0, 1].map(() => { const g = make('g', {}, $('trail')); return { g, parts: seg.map(s => { const c = make('g', {}, g), fills = s.fill.map(([k, d]) => make('path', { d, fill: `url(#boot-${k})` }, c)), line = make('path', { d: s.d, class: 'lead' }, g), extra = make('path', { d: s.extra, class: 'lead', 'stroke-width': 2.7 }, g); return { ...s, c, fills, line, extra, len: line.getTotalLength(), mid: (s.a + s.b) / 2, now: '' }; }) }; });

{ let d = 'M-20 8'; for (let x = -20; x < 420; x += 20) d += `L${x + 13} ${x % 40 ? 34 : 30}L${x + 20} ${x % 60 ? 9 : 6}`; $('grass').setAttribute('d', d); }
const clouds = [[150, 84, 1], [330, 112, .8]].map(([x, y, k]) => { const g = make('g', {}, $('clouds')), d = 'M-28 10C-42 8 -38 -10 -24 -8C-22 -24 2 -26 6 -12C18 -20 32 -8 26 2C34 6 28 12 22 11Q-4 13 -28 10z'; make('path', { d, fill: '#fbfbf5' }, g); make('path', { d, fill: 'url(#boot-white)' }, g); make('path', { d, stroke: '#7fa9bd', 'stroke-width': 2.6 }, g); return { g, x, y, k }; });

const pop = s => s <= 0 ? 0 : s >= .5 ? 1 : 1 + 2.7 * (s / .5 - 1) ** 3 + 1.7 * (s / .5 - 1) ** 2;   // 살짝 커졌다 제자리

function pen(W) {   // 종이가 W만큼 흘렀을 때 연필 끝 [가운데 자리에서 벗어난 가로, 높이]
  const w = mod(W, L), s = copies[0].parts.find(p => w <= p.b), p = s.line.getPointAtLength(s.len * (w - s.a) / (s.b - s.a)); return [p.x - w, p.y];
}
function draw(t) {
  const W = 12 + V * t, w = mod(W, L);
  copies.forEach(({ g, parts }, i) => {   // 0: 지금 그리는 바퀴, 1: 앞 바퀴
    const at = w + i * L; g.setAttribute('transform', `translate(${n(X0 - at)} ${GROUND})`);
    for (const p of parts) {
      const f = min(1, max(0, (at - p.a) / (p.b - p.a))), k = p.fills.length ? pop((at - p.b) / V) : 0, key = n(f) + n(k) + (f > 0 && f < 1 ? W : ''); if (key === p.now) continue; p.now = key;
      p.line.setAttribute('visibility', f ? 'visible' : 'hidden'); p.line.setAttribute('stroke-dasharray', f < 1 ? `${n(p.len * f)} 999` : 'none');
      p.c.setAttribute('transform', `translate(${p.mid} -20) scale(${n(max(.001, k))}) translate(${-p.mid} 20)`); p.c.setAttribute('visibility', k > 0 ? 'visible' : 'hidden'); p.extra.setAttribute('visibility', k > .6 ? 'visible' : 'hidden');
    }
  });
  $('grass').setAttribute('transform', `translate(${n(-mod(W, 120))} ${GROUND})`);
  for (const c of clouds) c.g.setAttribute('transform', `translate(${n(mod(c.x - t * 5 * c.k + 50, 460) - 50)} ${n(c.y + 1.5 * sin(t + c.x))}) scale(${c.k})`);

  // 연필: 끝은 선 위에 있고, 뒤쪽은 조금 늦고 작게 따라와 기울기가 바뀐다
  const [ox, oy] = pen(W), [lx, ly] = pen(W - 3), tx = X0 + ox, ty = GROUND + oy, hx = X0 + 24 + .45 * lx + 1.5 * sin(t * 2.6), hy = GROUND - 62 + .72 * ly;
  $('pencil').setAttribute('transform', `translate(${n(tx)} ${n(ty)}) rotate(${n(atan2(hy - ty, hx - tx) * 180 / PI)})`);
}

// 원고지 글씨
const day = new Date(); $('date').firstChild.textContent = `${day.getMonth() + 1}월 ${day.getDate()}일 ${'일월화수목금토'[day.getDay()]}요일`;
const text = US ? '우리 하루를 그리는 중..' : '오늘 하루를 그리는 중..', cells = [...text].map(c => { const i = document.createElement('i'), b = document.createElement('b'); b.textContent = c; i.append(b); return i; });
$('words').ariaLabel = text.replace('..', ''); $('words').replaceChildren(...cells); document.body.classList.toggle('us', US);
function ink(t) { cells.forEach((c, i) => { const at = .15 + i * .11, dot = i > 11, on = dot ? t > at && mod(t - at, 1.5) < 1.5 - (i - 11) * .3 : t > at; c.firstChild.style.cssText = `opacity:${on ? 1 : 0};clip-path:inset(-20% ${n(100 - 100 * smooth(at, at + .16, t))}% -20% 0)`; }); }

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
// 책이 펼쳐져 화면에서 빠지면 멈춘다. '다시 시도'로 다시 띄울 때 diary.js가 부른다
window.drawBoot = () => { let start; requestAnimationFrame(function frame(now) { if (!boot.isConnected) return; start ??= now; const t = still ? 6.6 : (now - start) / 1000; draw(t); ink(t); if (!still) requestAnimationFrame(frame); }); };
drawBoot();
})();
