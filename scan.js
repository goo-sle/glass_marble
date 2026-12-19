// 영수증 글자 인식. 사진은 이 기기 안에서만 쓰고 저장·전송하지 않는다.
// 촬영은 휴대폰 기본 카메라로 한다(index.html #shot). 웹페이지 안 카메라는 영상 화면이라 초점·노이즈가 나빠 같은 영수증도 못 읽는다.
// app.js가 채우는 것: show(화면), say(칸, 글), onScan(결과, 설명)
const $ = id => document.getElementById(id);
const LIB = new URL('lib/tess', location.href).href;
// 한 번 읽으면 매번 다른 줄이 빠진다 → 크기·줄 찾는 방식(psm)을 바꿔 가며 읽고, 합계가 맞으면 멈춘다(순서는 효과가 큰 것부터).
// 마지막 whole은 글자 영역을 잘못 잡은 사진용: 자르지도 펴지도 않고 읽는다.
const READS = [{ width: 1000, psm: '6' }, { width: 1300, psm: '4' }, { width: 1300, psm: '6' }, { width: 1000, psm: '4' }, { width: 1000, psm: '4', whole: true }];
let workerReady;
let reads = [];        // 지금 영수증을 읽은 결과들(나눠 찍으면 계속 쌓임)

// 이어 찍는 중이면 이미 읽은 결과로 돌아간다
function fail(msg) { show(reads.length ? 'form' : 'home'); say(reads.length ? 'formError' : 'homeError', msg); }

function getWorker() {
  return workerReady ||= Tesseract.createWorker('kor+eng', 1, {
    workerPath: LIB + '/worker.min.js',
    corePath: LIB,
    langPath: LIB,
    logger: m => { if (m.status !== 'recognizing text') $('status').textContent = '인식 파일 준비 중'; $('progress').value = m.progress; },
    errorHandler: () => {},
  }).then(async w => {
    await w.setParameters({ preserve_interword_spaces: '1' });
    return w;
  }).catch(e => { workerReady = null; throw e; });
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

async function pickFile(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (!more) reads = [];
  say('homeError', ''); say('formError', '');
  const url = URL.createObjectURL(f), img = new Image();
  try {
    img.src = url;
    await img.decode();
    read(toCanvas(img, [0, 0, img.naturalWidth, img.naturalHeight], Math.min(3000, img.naturalWidth)), `${img.naturalWidth}×${img.naturalHeight}`);
  } catch { fail('사진을 열지 못했어요. 다른 사진으로 해 주세요.'); } finally { URL.revokeObjectURL(url); }
}

async function read(f, size) {
  show('busy');
  $('status').textContent = '인식 파일 준비 중'; $('progress').value = 0;
  const before = reads.length;
  let r, count = -1;
  try {
    const w = await getWorker(), t = performance.now();
    for (const [i, how] of READS.entries()) {
      $('status').textContent = i ? `빠진 줄이 없는지 다시 읽는 중 (${i + 1}번째 · 상품 ${r.items.length}개)` : '글자 읽는 중';
      const c = toCanvas(f, how.whole ? [0, 0, f.width, f.height] : textBox(f), how.width);
      if (!how.whole) { flatten(c); straighten(c); }
      await w.setParameters({ tessedit_pageseg_mode: how.psm });
      const { data } = await w.recognize(c, {}, { text: false, blocks: true });
      free(c);
      // 엔진이 단락 순서를 뒤섞는 경우가 있어 세로 위치로 다시 정렬
      const lines = (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).sort((a, b) => (a.bbox.y0 + a.bbox.y1) - (b.bbox.y0 + b.bbox.y1));
      reads.push(lines.map(l => ({ t: l.text, c: l.confidence })));
      const next = parseReceipt(reads);
      if (r?.matched && !next.matched) { reads.pop(); break; }   // 이름을 채우려다 맞던 결과를 잃지 않게
      const extra = r?.matched;
      r = next;
      // 세 번 읽어도 합계가 없고 상품도 더 안 나오면 아래쪽이 안 찍힌 것
      if (r.matched && (extra || r.items.every(x => /[가-힣]/.test(x.name)))) break;   // 이름이 빈 상품이 있으면 한 번만 더
      if (!r.matched && (i >= 2 && !r.total && r.items.length === count)) break;
      count = r.items.length;
    }
    await onScan(r, `사진 ${size} · ${reads.length - before}번 읽음 ${((performance.now() - t) / 1000).toFixed(1)}초 · 품목 ${r.items.length}개`);
  } catch (e) {
    reads.length = before;
    fail(`글자를 읽지 못했어요. 다시 해 주세요. (${e?.message || e})`);
  } finally { free(f); }
}

let more = false;      // 이어 찍는 중: 앞에서 읽은 결과에 더한다
const Scan = {
  start() { more = false; $('shot').click(); },
  more() { more = true; $('shot').click(); },
  reset() { reads = []; },
  get active() { return reads.length > 0; },
};
$('shot').onchange = pickFile;
$('file').onchange = e => { more = false; pickFile(e); };
