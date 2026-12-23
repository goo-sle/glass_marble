// 로딩 화면. 앱(app.js)은 라이브러리를 다 받은 뒤에 켜지므로 그 전에 돌아야 하는 것만 여기 둔다.
// 어둡게를 고른 휴대폰에서 밝은 화면이 번쩍이지 않게 색부터 정한다
document.documentElement.dataset.theme = localStorage.theme === 'dark' || localStorage.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

// 걷는 계산기. 자세는 모두 시각 t(초) 하나로 정한다.
// 뻣뻣해 보이지 않게 지킬 것: 디딘 발은 길과 같은 속도로 밀린다, 무릎·팔꿈치는 굽는다, 얼굴·손·영수증은 몸보다 늦게 따라온다, 아무것도 멈춰 있지 않는다
(() => {
  const { sin, cos, PI, min, max } = Math, TAU = 2 * PI;
  const STEP = .92, DUTY = .6, STRIDE = 30, LOOP = 4.8;   // 두 걸음에 걸리는 초, 발이 땅에 있는 비율, 디딘 발이 밀리는 거리(길 속도 = STRIDE / (DUTY * STEP), style.css .stones·.weeds), 동전 던지기 간격
  const smooth = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const mod = (x, n) => (x % n + n) % n;

  // 걸음 계산은 JDhruv14/line-art-animation(MIT)의 gait.ts를 줄여 옮긴 것
  function foot(u) {   // 발목 자리와 발끝 각도(+는 발끝이 아래)
    u = mod(u, 1);
    if (u < DUTY) return [STRIDE / 2 - STRIDE * u / DUTY, -5 * smooth(DUTY - .16, DUTY, u), 26 * smooth(DUTY - .16, DUTY, u) - 16 * (1 - smooth(0, .1, u))];
    const s = (u - DUTY) / (1 - DUTY), far = s * s * s * (10 - 15 * s + 6 * s * s);
    return [-STRIDE / 2 + STRIDE * far, -5 * (1 - smooth(0, .5, s)) - 9 * sin(PI * s) ** 1.2, 26 * (1 - smooth(0, .55, s)) - 16 * smooth(.5, 1, s)];
  }
  const bob = t => .9 + 2.3 * cos(2 * TAU * (t / STEP - .3));              // 두 발이 스칠 때 가장 높다
  const roll = t => 2.5 - 3.8 * cos(TAU * (t / STEP - .3)) + 1.1 * sin(TAU * t / 4.5);   // 디딘 발 쪽으로 기운다
  const swing = t => sin(TAU * (t / STEP - .42));
  function toss(t) {   // 동전 던지기: [손이 내려간 만큼, 동전 높이, 공중에 있는 정도 0~1, 신난 정도 0~1]
    const p = mod(t - .9, LOOP), k = (p - .3) / .8, fly = k > 0 && k < 1;
    const dip = 7 * smooth(0, .22, p) * (1 - smooth(.22, .34, p)) - 6 * smooth(.24, .34, p) * (1 - smooth(.34, .8, p)) + 6 * smooth(1.04, 1.13, p) * (1 - smooth(1.13, 1.45, p));
    return [dip, fly ? 4 * 50 * k * (1 - k) : 0, fly ? k : 0, smooth(.15, .4, p) * (1 - smooth(1.7, 2.1, p)), smooth(.2, .45, p) * (1 - smooth(1, 1.2, p))];
  }
  const shut = t => max(...[.35, 2.35, 3.7, 3.98].map(at => { const p = mod(t, LOOP) - at; return smooth(0, .09, p) * (1 - smooth(.13, .32, p)); }));

  let svg, part;
  const set = (name, value, attr = 'transform') => part[name].setAttribute(attr, value);
  const n = x => x.toFixed(2);
  function leg(name, hx, u) {   // 다리와 발은 이어진 장화 한 짝. 발끝 각도대로 기울면 다리도 몸 쪽으로 기운다
    const [dx, dy, pitch] = foot(u), lift = min(1, -dy / 12);
    set(name, `translate(${n(hx + dx)} ${n(208.5 + dy)}) rotate(${n(pitch)} 4 8)`);
    set(name + 'Step', `translate(${n(hx + dx + 3)} 218.8) scale(${n(1 - .35 * lift)})`); set(name + 'Step', n(1 - .8 * lift), 'opacity');
  }
  function arm(name, sx, sy, hx, hy) { for (const [c, y] of [['', 0], ['2', 0], ['3', -2.4]]) set(name + c, `M${sx} ${n(sy + y)}Q${n((sx + hx) / 2)} ${n(max(sy, hy) + 3 + y)} ${n(hx)} ${n(hy + y)}`, 'd'); }

  function draw(t) {
    const up = bob(t), late = bob(t - .09), u = t / STEP, sy = 1 + .02 * cos(2 * TAU * (u - .3) - 1), [dip, high, k, joy, look] = toss(t);
    leg('near', 135, u); leg('far', 162, u + .5);
    set('body', `translate(0 ${n(-up)}) rotate(${n(roll(t))} 150 200) translate(150 200) scale(${n(1 / sy ** .6 * 1000) / 1000} ${n(sy * 1000) / 1000}) translate(-150 -200)`);
    // 얼굴은 한 박자 늦게, 던진 동전 쪽으로 살짝 돌아본다
    const turn = 1.3 * sin(TAU * t / 3.6) - 3.5 * look, nod = (up - late) * .7 + sin(TAU * t / 2.4) * .5 - 2.5 * look;
    set('face', `translate(${n(turn)} ${n(nod)})`);
    const open = 1 - .92 * shut(t);
    set('eyes', `translate(${n(-2.5 * look)} ${n(-2.5 * look)}) translate(0 129) scale(1 ${n(open)}) translate(0 -129)`);
    set('mouth', `M${n(139.3 - joy)} ${n(136.6 - joy * .6)}C${n(141 - joy)} ${n(145 + joy * 3)} ${n(152 + joy)} ${n(145 + joy * 3)} ${n(153.8 + joy)} ${n(136.3 - joy * .6)}`, 'd');
    // 손은 다리와 반대로 흔들리고, 든 것은 손보다 더 늦게 따라온다
    const lag = roll(t - .12) - roll(t), lx = 79 + 3.2 * swing(t) - 2 * look, ly = 160 + 2.5 * sin(2 * TAU * u - .8) + dip - 2 * look;
    const rx = 232 + 3.5 * swing(t - .06), ry = 147.5 + 3 * sin(2 * TAU * (u - .1) - .8) - 5 * joy;
    arm('left', 106, 165.5, lx + 4, ly + 3.5); arm('right', 196, 154.5, rx - 4, ry + 3.5);
    set('leftHand', `translate(${n(lx)} ${n(ly)})`);
    set('coin', `translate(${n(lx + 1.7)} ${n(ly - 23.8 - high - (k ? dip * .5 : 0))}) rotate(${n(lag * 1.5 + 5 * swing(t - .1))}) scale(${n(k ? max(.14, Math.abs(cos(PI * 3 * k))) : 1)} 1)`);
    set('rightHand', `translate(${n(rx)} ${n(ry)}) rotate(${n(lag * .8 + 4 * joy)})`);
    set('bill', `rotate(${n(lag * 1.4 + 2.5 * sin(TAU * (u - .62)))}) skewX(${n(1.8 * sin(TAU * (u - .75)))})`);
    set('shade', `translate(151 214.5) scale(${n(1 - up * .018)} 1)`);
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let start;
  requestAnimationFrame(function frame(now) {
    if (!svg && (svg = document.querySelector('#boot svg'))) part = Object.fromEntries([...svg.querySelectorAll('[data-p]')].map(e => [e.dataset.p, e]));
    if (svg) { start ??= now; draw((now - start) / 1000); if (still || document.getElementById('boot').hidden) return; }
    requestAnimationFrame(frame);
  });
})();
