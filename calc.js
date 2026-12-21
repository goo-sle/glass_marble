// 화면과 무관한 계산. 확인: node test_calc.mjs
const z = n => String(n).padStart(2, '0');
// 수입(in)·저축(save) 분류. 나머지는 모두 지출(out). 저축에서 꺼낸 돈은 금액이 음수다
export const CATS_IN = ['고정수입', '부수입'], CATS_SAVE = ['예적금', '연금저축', '주식코인', '청약', '현금이체'];
// 앱에서 추가한 분류(out·in·save)와 뺀 분류(hide). 뺀 것도 이미 적은 기록의 구분을 알아야 하므로 앞의 목록에는 남아 있다
export const added = {};
export const setCats = c => Object.assign(added, { out: [], in: [], save: [], hide: [], names: {} }, c);
setCats();
// 이름을 고친 분류는 names에 { 저장된 이름: 화면 이름 }으로만 둔다 → 이미 적은 기록과 기본값(통계·계좌 연결)을 고치지 않아도 모두 새 이름으로 보인다
export const labelOf = cat => added.names[cat] || cat;
export const kindOf = cat => (CATS_IN.includes(cat) || added.in.includes(cat) ? 'in' : CATS_SAVE.includes(cat) || added.save.includes(cat) ? 'save' : 'out');
export const only = (list, kind) => list.filter(e => kindOf(e.items[0].cat) === kind);
export const sum = list => list.reduce((s, e) => s + e.total, 0);

export function addMonth(m, n) {
  const [y, k] = m.split('-').map(Number), d = new Date(y, k - 1 + n, 1);
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}`;
}
export const daysIn = m => { const [y, k] = m.split('-').map(Number); return new Date(y, k, 0).getDate(); };
// 31일 고정지출은 짧은 달에는 말일로
export const dueDate = (m, day) => `${m}-${z(Math.min(day, daysIn(m)))}`;

const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10), plus = (d, n) => iso(Date.parse(d) + n * DAY);
// 브라우저에 들어 있는 한국 음력(단기력). 윤달은 month가 '6bis'처럼 나온다
const DANGI = new Intl.DateTimeFormat('en-u-ca-dangi', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
function lunarParts(date) {
  const p = Object.fromEntries(DANGI.formatToParts(Date.parse(date)).map(x => [x.type, x.value]));
  return { y: +p.relatedYear, m: parseInt(p.month), d: +p.day, leap: /\D/.test(p.month) };
}
// 양력 → 음력 'YYYY-MM-DD'. ponytail: 윤달 생일은 평달로 지낸다고 본다
export const toLunar = date => { const { y, m, d } = lunarParts(date); return `${y}-${z(m)}-${z(d)}`; };
const lunarYears = {};
// 음력 → 양력. 그 달에 30일이 없으면 29일
export function toSolar(lunar) {
  const y = +lunar.slice(0, 4);
  let map = lunarYears[y];
  if (!map) {
    map = lunarYears[y] = {};
    for (let i = 0, d = `${y}-01-20`; i < 400; i++, d = plus(d, 1)) { const p = lunarParts(d); if (p.y === y && !p.leap) map[`${z(p.m)}-${z(p.d)}`] = d; }
  }
  const key = lunar.slice(5);
  return map[key] || map[key.slice(0, 3) + '29'];
}

// 기념일 a = { date, repeat: 'year' | 'month' | '100' | 'once', lunar }. lunar면 date는 음력 날짜
// from 이후 처음 오는 날, 남은 날 수, 몇 년째·며칠째(n). 지나간 한 번짜리는 null
export function nextDay(a, from) {
  const start = a.lunar ? toSolar(a.date) : a.date, y0 = +a.date.slice(0, 4), at = from > start ? from : start, y = +at.slice(0, 4);
  let found;
  if (a.repeat === 'once') found = [[start, 0]];
  else if (a.repeat === 'month') found = [0, 1].map(i => [dueDate(addMonth(at.slice(0, 7), i), +a.date.slice(8)), 0]);
  // 첫날이 1일이라 100일째는 99일 뒤
  else if (a.repeat === '100') { const n = Math.max(1, Math.ceil(((Date.parse(at) - Date.parse(start)) / DAY + 1) / 100)) * 100; found = [[plus(start, n - 1), n]]; }
  else found = [y - 1, y, y + 1].map(v => [a.lunar ? toSolar(v + a.date.slice(4)) : dueDate(v + a.date.slice(4, 7), +a.date.slice(8)), v - y0]);
  const hit = found.find(([d]) => d >= at);
  return hit ? { date: hit[0], left: Math.round((Date.parse(hit[0]) - Date.parse(from)) / DAY), n: hit[1] } : null;
}

// 자산의 지금 금액. 부동산·주식·코인은 적어 둔 가치, 나머지(계좌)는 value + 연결된 저축 기록 합계
export const VALUED = ['부동산', '주식', '코인'];
export const worth = (a, linked = 0) => (VALUED.includes(a.type) ? a.value || a.buy + linked : a.value + linked);

// 적금의 만기 예상 수령액. 매달 넣는 돈(monthly)을 단리로 계산해 이자에서 세금 15.4%를 뺀다. 계산할 값이 모자라면 0
// shortcut: 비과세·우대금리·정부 지원금·복리는 반영하지 않음, 그런 상품의 금액이 필요해지면 칸을 추가
export function payout(a) {
  if (!a.rate || !a.date || !a.end || a.end <= a.date) return 0;
  const [y, m, d] = a.date.split('-').map(Number), [y2, m2, d2] = a.end.split('-').map(Number);
  const n = Math.round((y2 - y) * 12 + m2 - m + (d2 - d) / 30), monthly = a.monthly || 0;
  return Math.round(monthly * n + monthly * n * (n + 1) / 2 * a.rate / 1200 * .846);
}

// 분류별 합계, 큰 순서
export function byCat(list) {
  const map = {};
  for (const e of list) for (const i of e.items) map[i.cat] = (map[i.cat] || 0) + i.amount;
  return Object.entries(map).sort((a, b) => b[1] - a[1]);
}

// 엑셀에서 열 파일. 품목 한 줄씩. 수식으로 실행될 수 있는 글자는 앞에 '를 붙인다
export function csv(list) {
  const cell = v => (typeof v === 'number' ? v : `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`);
  const out = [['날짜', '구분', '상호', '품목', '분류', '수량', '금액', '메모']];
  for (const e of [...list].sort((a, b) => a.date.localeCompare(b.date)))
    for (const i of e.items) out.push([e.date, { in: '수입', save: '저축', out: '지출' }[kindOf(i.cat)], e.store, i.name, labelOf(i.cat), i.qty || 1, i.amount, e.memo]);
  return '\ufeff' + out.map(r => r.map(cell).join(',')).join('\r\n');
}

// 상품명 끝의 용량(500ml, 1.5L, 800g)은 화면에서 수량 칸에 보여 준다. 저장은 이름에 붙인 그대로라 검색·기억한 이름이 안 바뀐다.
// 세 자리 이상 'm'은 마트 영수증에서 잘린 ml
export function splitVol(name, qty) {
  const m = name.match(/^(.*[^\d.\s_])[\s_]*(\d+(?:\.\d+)?\s?(?:ml|l|kg|g)|\d{3,4}m)$/i);
  return m ? { name: m[1], qty: m[2].replace(/m$/i, 'ml') + (qty > 1 ? `×${qty}` : '') } : { name, qty: `${qty}` };
}
export function joinVol(name, text) {
  const m = text.match(/\d+(?:\.\d+)?\s?(?:ml|l|kg|g)/i), n = parseInt((m ? text.replace(m[0], '') : text).replace(/\D/g, ''), 10);
  return { name: m && name ? `${name} ${m[0]}` : name, qty: n || 1 };
}
