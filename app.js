const $ = id => document.getElementById(id);
const CDN = 'https://cdn.jsdelivr.net/npm/';
// 한 번 읽으면 매번 다른 줄이 빠진다 → 장면·크기·밝기 보정을 바꿔 가며 읽고, 합계가 맞으면 멈춘다(순서는 효과가 큰 것부터).
const READS = [{ width: 1000 }, { width: 1000, flat: true }, { width: 1300 }, { width: 1300, flat: true }, { width: 1000, whole: true }];
const FRAMES = 3, FRAME_GAP_MS = 120;
// 자동 촬영 기준. 휴대폰마다 다를 수 있어 촬영 화면 오른쪽 아래에 실제 값(글자/흔들림)을 보여 준다.
const AUTO = { text: 0.45, motion: 5, holdMs: 800, everyMs: 150 };

let stream, timer, session = 0, workerReady, shot = {};
let reads = [];        // 지금 영수증을 읽은 결과들(나눠 찍으면 계속 쌓임)
let dateGuessed = false;

if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.update().catch(() => {}))).catch(() => {});

function show(id) { for (const s of ['home', 'camera', 'busy', 'result']) $(s).hidden = s !== id; scrollTo(0, 0); }
// 이어 찍는 중이면 이미 읽은 결과로 돌아간다
function back() { stopCamera(); show(reads.length ? 'result' : 'home'); }
function fail(msg) { back(); if (reads.length) { $('check').className = 'bad'; $('check').textContent = msg; } else $('error').textContent = msg; }

function getWorker() {
  return workerReady ||= Tesseract.createWorker('kor+eng', 1, {
    workerPath: CDN + 'tesseract.js@7.0.0/dist/worker.min.js',
    corePath: CDN + 'tesseract.js-core@7.0.0',
    logger: m => { if (m.status !== 'recognizing text') $('status').textContent = '인식 파일 준비 중'; $('progress').value = m.progress; },
    errorHandler: () => {},
  }).then(async w => {
    await w.setParameters({ tessedit_pageseg_mode: '4', preserve_interword_spaces: '1' });
    return w;
  }).catch(e => { workerReady = null; throw e; });
}

async function startCamera() {
  $('error').textContent = '';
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

// 영수증 글자가 있는 세로 구간만 남긴다. 멀리서 찍어도 글자가 충분히 커지도록.
function textColumns(c) {
  const s = toCanvas(c, [0, 0, c.width, c.height], 400), { width: w, height: h } = s, p = s.getContext('2d').getImageData(0, 0, w, h).data;
  const hit = new Float32Array(w), sm = new Float32Array(w);
  for (let y = 0; y < h; y++) for (let x = 2; x < w; x++) if (Math.abs(p[(y * w + x) * 4 + 1] - p[(y * w + x - 2) * 4 + 1]) > 35) hit[x]++;
  for (let x = 0; x < w; x++) for (let k = -7; k <= 7; k++) sm[x] += (hit[x + k] || 0) / 15 / h;
  const min = Math.max(0.02, Math.max(...sm) * 0.25), xs = [...sm.keys()].filter(x => sm[x] > min);
  free(s);
  if (!xs.length || xs.at(-1) - xs[0] < 60) return [0, 0, c.width, c.height];
  const a = Math.max(0, xs[0] / w - 0.04), b = Math.min(1, xs.at(-1) / w + 0.04);
  return [a * c.width, 0, (b - a) * c.width, c.height];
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
  $('error').textContent = '';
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
      const f = frames[i % frames.length], c = toCanvas(f, how.whole ? [0, 0, f.width, f.height] : textColumns(f), how.width);
      if (how.flat) flatten(c);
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
    render(r);
  } catch (e) {
    reads.length = before;
    fail(`글자를 읽지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요. (${e?.message || e})`);
  } finally { frames.forEach(free); }
}

const won = s => Number(String(s).replace(/[^\d-]/g, '')) || 0;

function addItem(x) {
  const li = document.createElement('li'), name = document.createElement('input'), price = document.createElement('input'), del = document.createElement('button');
  name.value = x.name; name.placeholder = '상품명'; name.setAttribute('aria-label', '상품명');
  price.value = (x.amount - x.discount).toLocaleString(); price.className = 'won'; price.inputMode = 'numeric'; price.setAttribute('aria-label', '금액');
  price.oninput = check;
  del.textContent = '✕'; del.setAttribute('aria-label', '품목 삭제'); del.onclick = () => { li.remove(); check(); };
  li.classList.toggle('look', x.check || !/[가-힣]/.test(x.name));
  li.append(name, price, del);
  if (x.qty > 1 || x.discount) {
    const s = document.createElement('small');
    s.textContent = [x.qty > 1 && `${x.qty}개`, x.discount && `할인 ${x.discount.toLocaleString()}원 뺀 금액`].filter(Boolean).join(' · ');
    li.append(s);
  }
  $('items').append(li);
}

function check() {
  const sum = [...document.querySelectorAll('#items .won')].reduce((s, i) => s + won(i.value), 0), total = won($('total').value);
  const ok = total > 0 && sum === total;
  $('check').className = ok ? '' : 'bad';
  $('more').className = ok ? '' : 'primary';
  $('check').textContent = ok ? `품목 합계와 결제금액이 ${total.toLocaleString()}원으로 일치합니다`
    : !total ? '결제금액을 못 읽었어요. 영수증이 길면 아래쪽을 이어서 찍어 주세요.'
    : `품목 합계 ${sum.toLocaleString()}원 · 결제금액과 ${Math.abs(total - sum).toLocaleString()}원 차이`;
}

function render(r) {
  $('store').value = r.store; $('date').value = r.date || new Date().toLocaleDateString('sv'); dateGuessed = !r.date; $('total').value = r.total ? r.total.toLocaleString() : '';
  $('items').replaceChildren(); r.items.forEach(addItem);
  $('raw').textContent = r.text;
  $('info').textContent = `${shot.how} · 화면 ${shot.size} · ${shot.times}번 읽음 ${shot.sec}초 · 품목 ${r.items.length}개${dateGuessed ? ' · 날짜를 못 읽어 오늘로 넣었어요' : ''}`;
  check(); show('result');
}

$('start').onclick = $('again').onclick = () => { reads = []; startCamera(); };
$('more').onclick = startCamera;
$('close').onclick = back;
$('shoot').onclick = () => capture('수동');
$('file').onchange = pickFile;
$('total').oninput = check;
$('add').onclick = () => addItem({ name: '', amount: 0, discount: 0, qty: 1 });
$('copy').onclick = async () => {
  const text = [$('info').textContent, $('check').textContent, $('raw').textContent].join('\n');
  try { await navigator.clipboard.writeText(text); $('copy').textContent = '복사했어요'; } catch { $('copy').textContent = '복사 실패 · 글자를 직접 선택해 주세요'; }
  setTimeout(() => { $('copy').textContent = '시험 결과 복사'; }, 2000);
};
document.addEventListener('visibilitychange', () => { if (document.hidden && !$('camera').hidden) back(); });
