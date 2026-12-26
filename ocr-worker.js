// 휴대폰 안에서 글자를 읽는 작업자(PaddleOCR PP-OCRv5 한국어 모델, lib/ocr). scan.js가 여럿 띄워 상자를 나눠 읽힌다.
// 받는 것: { g: 밝기, w, h } 그림(처음 한 번), { find } → { boxes }, { box } → { box: text·conf를 채운 것 }. 실패하면 { error }
importScripts('lib/ocr/ort.wasm.min.js');
const LIB = new URL('lib/ocr/', location.href).href;
ort.env.wasm.wasmPaths = LIB;
ort.env.wasm.numThreads = 1;   // 여러 개로 나누려면 GitHub Pages에서 줄 수 없는 보안 헤더가 필요하다
const open = f => ort.InferenceSession.create(LIB + f, { executionProviders: ['wasm'] });
let img, rec, chars;
const loadRec = () => rec ||= Promise.all([open('rec.onnx'), fetch(LIB + 'dict.txt').then(r => { if (!r.ok) throw new Error('dict'); return r.text(); })])
  .then(([s, dict]) => { chars = [...dict.replace(/\r/g, '').replace(/\n$/, '').split('\n'), ' ']; return s; });   // 첫 줄은 "글자 없음"

// (x, y)의 밝기를 주변 네 점으로 이어 구한다
function at(g, w, h, x, y) {
  x = Math.max(0, Math.min(w - 1.001, x)); y = Math.max(0, Math.min(h - 1.001, y));
  const a = x | 0, b = y | 0, u = x - a, v = y - b, i = b * w + a;
  return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + w] * (1 - u) + g[i + w + 1] * u) * v;
}
const run = async (s, data, dims) => (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', data, dims) }))[s.outputNames[0]];

// 글자 덩어리마다 { x, y: 가운데, w, h, t: 기울기 }
async function find({ g, w, h }) {
  const det = await open('det.onnx');
  const k = Math.min(1, 960 / w, 2400 / h), W = Math.max(32, Math.round(w * k / 32) * 32), H = Math.max(32, Math.round(h * k / 32) * 32), kx = w / W, ky = h / H, n = W * H, input = new Float32Array(n * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = at(g, w, h, (x + 0.5) * kx - 0.5, (y + 0.5) * ky - 0.5) / 255, i = y * W + x;
    input[i] = (v - 0.485) / 0.229; input[i + n] = (v - 0.456) / 0.224; input[i + 2 * n] = (v - 0.406) / 0.225;
  }
  const p = (await run(det, input, [1, 3, H, W])).data; det.release();
  const seen = new Uint8Array(n), boxes = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || p[s] < 0.3) continue;
    const at = [s]; seen[s] = 1;
    let sum = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, x0 = W, x1 = 0;
    for (let q = 0; q < at.length; q++) {
      const i = at[q], x = i % W, y = i / W | 0;
      sum += p[i]; sx += x; sy += y; sxx += x * x; sxy += x * y; if (x < x0) x0 = x; if (x > x1) x1 = x;
      for (const j of [x && i - 1, x < W - 1 && i + 1, i - W, i + W]) if (j > 0 && j < n && !seen[j] && p[j] >= 0.3) { seen[j] = 1; at.push(j); }
    }
    const m = at.length;
    if (m < 20 || sum / m < 0.5) continue;
    const cx = sx / m, cy = sy / m, bw = x1 - x0 + 1, t = bw > 40 ? Math.max(-0.2, Math.min(0.2, (sxy / m - cx * cy) / (sxx / m - cx * cx))) : 0;
    const mid = (x0 + x1) / 2, bh = m / bw, grow = 0.75 * bw * bh / (bw + bh);   // 모델은 글자 안쪽만 칠한다 → 원래 크기로 넓힌다
    boxes.push({ x: (mid + 0.5) * kx, y: (cy + (mid - cx) * t + 0.5) * ky, w: (bw + 2 * grow) * kx, h: (bh + 2 * grow) * ky, t: t * ky / kx });
  }
  return boxes;
}

async function readBox({ g, w, h }, b) {
  const model = await loadRec();
  const H = 48, k = H / b.h, W = Math.max(48, Math.min(1600, Math.ceil(b.w * k / 8) * 8)), n = W * H, input = new Float32Array(n * 3), s = b.w / Math.max(b.w * k, 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x + 0.5) * s - b.w / 2, i = y * W + x;
    input[i] = input[i + n] = input[i + 2 * n] = dx > b.w / 2 ? 0 : at(g, w, h, b.x + dx, b.y + dx * b.t + (y + 0.5) / k - b.h / 2) / 127.5 - 1;
  }
  const o = await run(model, input, [1, 3, H, W]), [, T, C] = o.dims, d = o.data;
  let text = '', conf = 0, count = 0, last = 0;
  for (let t = 0; t < T; t++) {
    let best = 0;
    for (let c = 1; c < C; c++) if (d[t * C + c] > d[t * C + best]) best = c;
    if (best && best !== last) { text += chars[best] ?? ''; conf += d[t * C + best]; count++; }
    last = best;
  }
  return { ...b, text: text.trim(), conf: count ? conf / count : 0 };
}

onmessage = async ({ data: m }) => {
  try {
    if (m.g) img = m;
    if (m.find) postMessage({ boxes: await find(img) });
    if (m.box) postMessage({ box: await readBox(img, m.box) });
  } catch (err) { postMessage({ error: String(err?.message || err) }); }
};
