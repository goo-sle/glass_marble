// 영수증 촬영과 글자 인식. 사진은 이 기기 안에서만 쓰고 저장·전송하지 않는다.
// app.js가 채우는 것: show(화면), say(칸, 글), onScan(결과, 설명)
const $ = id => document.getElementById(id);
const LIB = new URL('lib/tess', location.href).href;
// 한 번 읽으면 매번 다른 줄이 빠진다 → 장면·크기·줄 찾는 방식(psm)을 바꿔 가며 읽고, 합계가 맞으면 멈춘다(순서는 효과가 큰 것부터).
// 마지막 whole은 글자 영역을 잘못 잡은 사진용: 자르지도 펴지도 않고 읽는다.
const READS = [{ width: 1000, psm: '6' }, { width: 1300, psm: '4' }, { width: 1300, psm: '6' }, { width: 1000, psm: '4' }, { width: 1000, psm: '4', whole: true }];
const FRAMES = 3, FRAME_GAP_MS = 120;
// 자동 촬영 기준. 휴대폰마다 다를 수 있어 촬영 화면 오른쪽 아래에 실제 값(글자/흔들림)을 보여 준다.
const AUTO = { text: 0.45, motion: 5, holdMs: 800, everyMs: 150 };

let stream, timer, session = 0, workerReady, shot = {};
let reads = [];        // 지금 영수증을 읽은 결과들(나눠 찍으면 계속 쌓임)

// 이어 찍는 중이면 이미 읽은 결과로 돌아간다
function back() { stopCamera(); show(reads.length ? 'form' : 'home'); }
function fail(msg) { back(); say(reads.length ? 'formError' : 'homeError', msg); }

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

async function startCamera() {
  say('homeError', ''); say('formError', '');
  const mine = ++session;
  if (!navigator.mediaDevices?.getUserMedia) return fail('이 브라우저에서는 카메라를 바로 열 수 없어요. "사진에서 고르기"를 눌러 촬영해 주세요.');
  show('camera');
  $('hint').textContent = '카메라 여는 중';
  const wait = reads.length ? '앞에서 찍은 상품 2~3개가 겹치게 맞춰 주세요' : '영수증을 틀에 맞춰 주세요';
  getWorker().catch(() => {});
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
    if (mine !== session) return s.getTracks().forEach(t => t.stop());
    stream = s;
    $('video').srcObject = s;
    await $('video').play();
    if (mine === session) watch(wait);
  } catch (e) {
    if (mine !== session) return;
    fail(e.name === 'NotAllowedError' ? '카메라 권한이 꺼져 있어요. 권한을 허용하거나 "사진에서 고르기"를 눌러 주세요.' : `카메라를 열지 못했어요(${e.name}). "사진에서 고르기"를 눌러 주세요.`);
  }
}

function stopCamera() {
  session++;
  clearTimeout(timer);
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  $('video').srcObject = null;
}

// 화면의 안내 틀이 영상의 어느 부분인지 계산(object-fit: cover 기준)
function guideRect() {
  const v = $('video'), b = v.getBoundingClientRect(), g = $('guide').getBoundingClientRect();
  const k = Math.max(b.width / v.videoWidth, b.height / v.videoHeight);
  const ox = (v.videoWidth - b.width / k) / 2, oy = (v.videoHeight - b.height / k) / 2;
  return [ox + (g.left - b.left) / k, oy + (g.top - b.top) / k, g.width / k, g.height / k];
}

function toCanvas(src, [x, y, w, h], width) {
  const c = document.createElement('canvas');
  c.width = width; c.height = Math.round(h * width / w);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

// 글자: 틀을 가로 띠로 나눠 선명한 획이 있는 띠의 비율. 흔들림: 직전 화면과의 평균 밝기 차이.
function measure(c, before) {
  const { width: w, height: h } = c, p = c.getContext('2d').getImageData(0, 0, w, h).data;
  const bands = 40, hits = new Array(bands).fill(0), small = new Float32Array(24 * 48), count = new Float32Array(24 * 48);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4 + 1;   // 초록 채널만으로 충분
    if (x > 1 && Math.abs(p[i] - p[i - 8]) > 45) hits[y * bands / h | 0]++;
    const s = (y * 48 / h | 0) * 24 + (x * 24 / w | 0);
    small[s] += p[i]; count[s]++;
  }
  let motion = 0;
  for (let i = 0; i < small.length; i++) { small[i] /= count[i]; motion += before ? Math.abs(small[i] - before[i]) : 255; }
  return { text: hits.filter(n => n > w * h / bands * 0.03).length / bands, motion: motion / small.length, small };
}

function watch(wait) {
  let before, since = 0;
  const tick = () => {
    const v = $('video');
    if (!stream) return;
    if (v.videoWidth && !document.hidden) {
      const m = measure(toCanvas(v, guideRect(), 360), before), now = performance.now();
      before = m.small;
      $('meter').textContent = `${Math.round(m.text * 100)} / ${m.motion.toFixed(1)}`;
      const text = m.text >= AUTO.text, still = m.motion < AUTO.motion;
      $('guide').classList.toggle('ready', text && still);
      $('hint').textContent = !text ? wait : !still ? '잠시 멈춰 주세요' : '그대로 계세요';
      if (!(text && still)) since = 0; else if (!since) since = now; else if (now - since >= AUTO.holdMs) return capture('자동');
    }
    timer = setTimeout(tick, AUTO.everyMs);
  };
  tick();
}

async function capture(how) {
  const v = $('video');
  if (!stream || !v.videoWidth || $('shoot').disabled) return;
  clearTimeout(timer);
  const mine = session, frames = [];
  shot = { how, size: `${v.videoWidth}×${v.videoHeight}` };
  $('shoot').disabled = true;
  for (let i = 0; i < FRAMES && mine === session; i++) {
    if (i) await new Promise(r => setTimeout(r, FRAME_GAP_MS));
    if (mine === session) { const g = guideRect(); frames.push(toCanvas(v, g, Math.round(Math.min(1800, g[2])))); }
  }
  $('shoot').disabled = false;
  if (mine !== session) return frames.forEach(free);   // 찍는 사이 닫음
  stopCamera();
  read(frames);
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
  reads = [];
  say('homeError', ''); say('formError', '');
  const url = URL.createObjectURL(f), img = new Image();
  try {
    img.src = url;
    await img.decode();
    shot = { how: '사진 선택', size: `${img.naturalWidth}×${img.naturalHeight}` };
    read([toCanvas(img, [0, 0, img.naturalWidth, img.naturalHeight], Math.min(3000, img.naturalWidth))]);
  } catch { fail('사진을 열지 못했어요. 다른 사진으로 해 주세요.'); } finally { URL.revokeObjectURL(url); }
}

async function read(frames) {
  show('busy');
  $('status').textContent = '인식 파일 준비 중'; $('progress').value = 0;
  const before = reads.length;
  let r, count = -1;
  try {
    const w = await getWorker(), t = performance.now();
    for (const [i, how] of READS.entries()) {
      $('status').textContent = i ? `빠진 줄이 없는지 다시 읽는 중 (${i + 1}번째 · 상품 ${r.items.length}개)` : '글자 읽는 중';
      const f = frames[i % frames.length], c = toCanvas(f, how.whole ? [0, 0, f.width, f.height] : textBox(f), how.width);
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
    shot.sec = ((performance.now() - t) / 1000).toFixed(1); shot.times = reads.length - before;
    await onScan(r, `${shot.how} · 화면 ${shot.size} · ${shot.times}번 읽음 ${shot.sec}초 · 품목 ${r.items.length}개`);
  } catch (e) {
    reads.length = before;
    fail(`글자를 읽지 못했어요. 다시 해 주세요. (${e?.message || e})`);
  } finally { frames.forEach(free); }
}


const Scan = {
  start() { reads = []; startCamera(); },
  more: startCamera,
  reset() { reads = []; },
  get active() { return reads.length > 0; },
};
$('close').onclick = back;
$('shoot').onclick = () => capture('수동');
$('file').onchange = pickFile;
document.addEventListener('visibilitychange', () => { if (document.hidden && !$('camera').hidden) back(); });
