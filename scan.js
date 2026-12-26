// 영수증 읽기. 사진을 봇(bot/main.py /scan)을 거쳐 Gemini로 읽고, 안 되면(한도·과부하·연결) 휴대폰 안의 글자 인식(ocr-worker.js)으로 읽는다. 사진은 저장하지 않는다.
// 새 양식은 Gemini가 맡는다 → parse.js에 가게별 규칙을 늘리지 않는다.
// 촬영은 휴대폰 기본 카메라로 한다(index.html #shot). 웹페이지 안 카메라는 영상 화면이라 초점·노이즈가 나빠 같은 영수증도 못 읽는다.
// app.js가 채우는 것: show(화면), say(칸, 글), onScan(결과), onAdd(적던 내역에 더할 결과), askAI(JPEG base64 목록) → 봇의 답
const $ = id => document.getElementById(id);
// 줄이 빠지거나 금액이 틀리게 읽히면 합계가 안 맞는다 → 크기와 자르는 방식을 바꿔 한 번 더 읽는다(whole: 글자 영역을 잘못 잡은 사진용으로 자르지 않음)
const READS = [{ width: 1200 }, { width: 1500, whole: true }];
let reads = [];        // 휴대폰 인식으로 지금 영수증을 읽은 결과들(나눠 찍으면 계속 쌓임)
let photos = [];       // 지금 영수증의 사진들(JPEG base64). 이어 찍으면 앞 사진까지 함께 보내 한 번에 읽는다

let title = '';        // 사진을 고를 때의 화면 제목. 읽는 화면이 제목을 바꾸므로 적던 화면으로 돌아갈 때 되돌린다
let kept = null;       // 적던 내역에 품목만 더하는 중이면 그 내역의 [reads, photos]. 더할 사진은 따로 읽어야 이어 찍기와 섞이지 않는다

// 품목만 더하는 중이었으면 원래 영수증의 사진들을 되돌려 놓고 참
function restore() {
  if (!kept) return false;
  [reads, photos] = kept; kept = null;
  return true;
}
const finish = r => { if (!restore()) return onScan(r); say('title', title); return onAdd(r); };
// 이어 찍거나 품목을 더하는 중이면 적던 화면으로 돌아간다
function fail(msg) { const form = restore() || photos.length; show(form ? 'form' : 'home'); if (form) say('title', title); say(form ? 'formError' : 'homeError', msg); }

const int = v => Math.trunc(Number(v)) || 0;
// 봇의 답 → parseReceipt와 같은 모양. 읽은 것이 없으면 null
function fromAI(a) {
  const items = [
    ...(a.items || []).map(i => ({ code: /^\d{12,14}$/.test(i.code) ? i.code : '', name: String(i.name || ''), qty: int(i.qty) || 1, amount: int(i.amount), discount: Math.abs(int(i.discount)), check: false })),
    ...(a.extras || []).filter(x => int(x.amount)).map(x => ({ code: '', name: String(x.name || ''), qty: 1, amount: int(x.amount), discount: 0, check: false })),
  ];
  const total = int(a.total), sum = items.reduce((s, i) => s + i.amount - i.discount, 0);
  if (!total && !items.length) return null;
  return {
    store: String(a.store || ''), date: /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(a.date) ? a.date : '', total, matched: items.length > 0 && sum === total, items,
  };
}

// 그림 한 장 → 줄 목록 [{ t: 글, c: 확신(0~100) }]. 글자 상자를 찾은 뒤 작업자 여럿이 나눠 읽는다(한 줄씩 읽는 데 가장 오래 걸림)
async function recognize(c, step) {
  const { width: w, height: h } = c, p = c.getContext('2d').getImageData(0, 0, w, h).data, g = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = p[i * 4 + 1];
  const team = Array.from({ length: Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)) }, () => new Worker('ocr-worker.js?v=69'));
  const call = (k, m) => new Promise((ok, no) => {
    k.onmessage = e => (e.data.error ? no(new Error(e.data.error)) : ok(e.data));
    k.onerror = e => { e.preventDefault(); no(new Error(e.message || '인식 파일을 받지 못했어요')); };
    k.postMessage(m);
  });
  try {
    for (const k of team) k.postMessage({ g, w, h });
    const { boxes } = await call(team[0], { find: true }), done = [];
    let next = 0;
    // 긴 것부터 나눠야 마지막에 하나를 기다리는 시간이 짧다
    boxes.sort((a, b) => b.w / b.h - a.w / a.h);
    await Promise.all(team.map(async k => { while (next < boxes.length) { done.push((await call(k, { box: boxes[next++] })).box); step(done.length / boxes.length); } }));
    return toLines(done.filter(b => b.text && b.conf > 0.5));
  } finally { for (const k of team) k.terminate(); }   // 모델이 차지하는 메모리를 바로 돌려준다
}

// 상자 → 줄. 종이가 휘면 곳곳의 기울기가 달라, 가까운 긴 상자들의 기울기로 같은 줄인지 본다(안 그러면 오른쪽 금액이 옆줄에 붙는다)
function toLines(boxes) {
  const mid = l => l.sort((a, b) => a - b)[l.length >> 1], long = boxes.filter(b => b.w > 4 * b.h);
  const rows = [];
  for (const b of boxes.sort((p, q) => p.x - p.w / 2 - (q.x - q.w / 2))) {
    let best, gap = 0.55;
    for (const r of rows) {
      const a = r.at(-1), near = long.filter(o => Math.abs(o.y - (a.y + b.y) / 2) < 5 * b.h), t = near.length ? mid(near.map(o => o.t)) : 0;
      const d = Math.abs(a.y + (b.x - a.x) * t - b.y) / Math.min(a.h, b.h);
      if (d < gap && b.x - b.w / 2 > a.x + a.w / 2 - b.h) { gap = d; best = r; }
    }
    if (best) best.push(b); else rows.push([b]);
  }
  return rows.sort((p, q) => p[0].y - q[0].y).map(r => ({ t: r.map(b => b.text).join(' '), c: Math.min(...r.map(b => b.conf)) * 100 }));
}

function toCanvas(src, [x, y, w, h], width) {
  const c = document.createElement('canvas');
  c.width = width; c.height = Math.round(h * width / w);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

function free(c) { c.width = c.height = 0; }

// 글자가 있는 부분만 남긴다. 멀리서 찍어도 글자가 충분히 커지고, 주변 물건을 글자로 읽지 않도록.
function textBox(c) {
  const s = toCanvas(c, [0, 0, c.width, c.height], 400), { width: w, height: h } = s, p = s.getContext('2d').getImageData(0, 0, w, h).data;
  const edge = (x, y) => x > 1 && Math.abs(p[(y * w + x) * 4 + 1] - p[(y * w + x - 2) * 4 + 1]) > 35;
  // 한 방향으로 획이 많은 구간의 [시작, 끝]
  const range = (n, m0, m1, at, least) => {
    const hit = new Float32Array(n), sm = new Float32Array(n);
    for (let i = 0; i < n; i++) for (let j = m0; j < m1; j++) if (at(i, j)) hit[i]++;
    for (let i = 0; i < n; i++) for (let k = -7; k <= 7; k++) sm[i] += (hit[i + k] || 0) / 15 / (m1 - m0);
    const min = Math.max(0.02, Math.max(...sm) * least), on = [...sm.keys()].filter(i => sm[i] > min);
    return !on.length || on.at(-1) - on[0] < 60 ? [0, n] : [Math.max(0, Math.floor(on[0] - n * 0.03)), Math.min(n, Math.ceil(on.at(-1) + n * 0.03))];
  };
  let [x0, x1] = range(w, 0, h, edge, 0.25);
  const [y0, y1] = range(h, x0, x1, (y, x) => edge(x, y), 0.1);
  [x0, x1] = range(w, y0, y1, (x, y) => x >= x0 && x < x1 && edge(x, y), 0.25);
  free(s);
  const k = c.width / w;
  return [x0 * k, y0 * k, (x1 - x0) * k, Math.min(c.height - y0 * k, (y1 - y0) * k)];
}

// 비스듬히 찍히거나 종이가 휘면 줄 기울기가 위아래로 달라진다. 줄 간격이 좁은 영수증은 조금만 기울어도 옆줄과 섞여 읽히므로
// 가로 띠마다 줄이 가장 또렷해지는 기울기를 찾아(이웃 띠와 이어지게) 수평으로 편다. flatten한 그림에만 쓴다.
function straighten(c) {
  const s = toCanvas(c, [0, 0, c.width, c.height], 500), { width: w, height: h } = s, p = s.getContext('2d').getImageData(0, 0, w, h).data;
  const K = Math.max(1, Math.round(h / 90)), slopes = Array.from({ length: 37 }, (_, i) => (i - 18) * 0.005), score = [];
  for (let k = 0; k <= K; k++) {
    const y0 = Math.max(0, Math.floor((k - 0.9) * h / K)), y1 = Math.min(h, Math.floor((k + 0.9) * h / K));
    const row = slopes.map(t => {
      const sum = new Float32Array(y1 - y0 + 100);
      for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) { const v = (200 - p[(y * w + x) * 4 + 1]) / 200; if (v > 0.2) sum[Math.round(y - y0 - (x - w / 2) * t) + 50] += v; }
      return sum.reduce((a, v, i) => a + (i ? (v - sum[i - 1]) ** 2 : 0), 0);
    }), max = Math.max(...row, 1e-6);
    score.push(row.map(v => v / max * Math.min(1, max / 2000)));   // 글자가 거의 없는 띠는 이웃을 따라가게
  }
  free(s);
  let cost = score[0].map(v => -v);
  const from = [];
  for (let k = 1; k <= K; k++) {
    const f = slopes.map((_, j) => cost.reduce((b, v, i) => (v + 0.03 * (i - j) ** 2 < cost[b] + 0.03 * (b - j) ** 2 ? i : b), 0));
    cost = f.map((i, j) => cost[i] + 0.03 * (i - j) ** 2 - score[k][j]);
    from.push(f);
  }
  const path = [cost.indexOf(Math.min(...cost))];
  for (const f of from.reverse()) path.unshift(f[path[0]]);
  const W = c.width, H = c.height, ctx = c.getContext('2d'), src = ctx.getImageData(0, 0, W, H).data, img = ctx.createImageData(W, H), o = img.data;
  for (let y = 0; y < H; y++) {
    const u = y / H * K, a = Math.floor(u), t = slopes[path[a]] * (1 - u + a) + slopes[path[a + 1]] * (u - a);
    for (let x = 0; x < W; x++) {
      const v = Math.max(0, Math.min(H - 1.001, y + (x - W / 2) * t)), r = Math.floor(v), i = (r * W + x) * 4 + 1, d = (y * W + x) * 4;
      o[d] = o[d + 1] = o[d + 2] = src[i] * (1 - v + r) + src[i + W * 4] * (v - r); o[d + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

// 그림자·구김 때문에 어두운 곳을 주변 종이 밝기로 나눠 고르게 만든다.
function flatten(c) {
  const ctx = c.getContext('2d'), { width: w, height: h } = c, img = ctx.getImageData(0, 0, w, h), p = img.data, B = 20;
  const small = document.createElement('canvas'); small.width = Math.ceil(w / B); small.height = Math.ceil(h / B);
  const sc = small.getContext('2d'), si = sc.createImageData(small.width, small.height);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = ((y / B | 0) * small.width + (x / B | 0)) * 4, g = p[(y * w + x) * 4 + 1];
    if (g > si.data[k]) si.data[k] = si.data[k + 1] = si.data[k + 2] = g;
    si.data[k + 3] = 255;
  }
  sc.putImageData(si, 0, 0);
  ctx.drawImage(small, 0, 0, w, h);
  const bg = ctx.getImageData(0, 0, w, h).data;
  for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = Math.min(255, p[i + 1] / Math.max(1, bg[i]) * 255);
  ctx.putImageData(img, 0, 0);
  free(small);
}

async function pickFile(e, add) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  title = $('title').textContent;
  if (add) kept = [reads, photos];
  if (add || !more) { reads = []; photos = []; }
  say('homeError', ''); say('formError', '');
  const url = URL.createObjectURL(f), img = new Image();
  try {
    img.src = url;
    await img.decode();
    read(toCanvas(img, [0, 0, img.naturalWidth, img.naturalHeight], Math.min(3000, img.naturalWidth)));
  } catch { fail('사진을 열지 못했어요. 다른 사진으로 해 주세요.'); } finally { URL.revokeObjectURL(url); }
}

async function read(f) {
  show('busy');
  const k = Math.min(1, 2400 / Math.max(f.width, f.height)), small = toCanvas(f, [0, 0, f.width, f.height], Math.round(f.width * k));
  photos.push(small.toDataURL('image/jpeg', 0.85).split(',')[1]);
  free(small);
  $('status').textContent = '영수증 읽는 중...'; $('progress').removeAttribute('value');
  const ai = await askAI(photos).then(fromAI).catch(() => null);
  if (ai) {
    free(f); reads = [];
    return finish(ai);
  }
  // 앞 사진을 AI가 읽었으면 휴대폰 인식에는 그 내용이 없어, 이어 읽으면 앞의 상품이 사라진다
  if (photos.length > 1 && !reads.length) { free(f); photos.pop(); return fail('이어 찍은 사진을 읽지 못했어요. 잠시 뒤 다시 해 주세요.'); }
  $('progress').value = 0;
  const before = reads.length;
  let r;
  try {
    for (const [i, how] of READS.entries()) {
      $('status').textContent = i ? '한 번 더 확인하는 중...' : '영수증 읽는 중...';
      const c = toCanvas(f, how.whole ? [0, 0, f.width, f.height] : textBox(f), how.width);
      flatten(c); straighten(c);
      reads.push(await recognize(c, v => { $('progress').value = v; }));
      free(c);
      const next = parseReceipt(reads);
      r = next;
      if (r.matched) break;
    }
    await finish(r);
  } catch (e) {
    reads.length = before; photos.pop();
    fail(`글자를 읽지 못했어요. 다시 해 주세요. (${e?.message || e})`);
  } finally { free(f); }
}

let more = false;      // 이어 찍는 중: 앞에서 읽은 결과에 더한다
const Scan = {
  start() { more = false; $('shot').click(); },
  more() { more = true; $('shot').click(); },
  reset() { reads = []; photos = []; },
  get active() { return photos.length > 0; },
};
$('shot').onchange = e => pickFile(e);
$('itemFile').onchange = e => pickFile(e, true);
$('file').onchange = e => { more = false; pickFile(e); };
