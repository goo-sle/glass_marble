// 화면과 무관한 계산. 확인: node test_calc.mjs
const z = n => String(n).padStart(2, '0');
// 수입(in)·저축(save) 분류. 나머지는 모두 지출(out). 저축에서 꺼낸 돈은 금액이 음수다
export const CATS_IN = ['고정수입', '부수입', '받은 경조사'], CATS_SAVE = ['예적금', '연금저축', '주식코인', '청약', '현금이체'];
// 앱에서 추가한 분류(out·in·save)와 뺀 분류(hide). 뺀 것도 이미 적은 기록의 구분을 알아야 하므로 앞의 목록에는 남아 있다
export const added = {};
export const setCats = c => Object.assign(added, { out: [], in: [], save: [], hide: [], names: {}, look: {} }, c);
setCats();
// 이름을 고친 분류는 names에 { 저장된 이름: 화면 이름 }으로만 둔다 → 이미 적은 기록과 기본값(통계·계좌 연결)을 고치지 않아도 모두 새 이름으로 보인다
export const labelOf = cat => added.names[cat] || cat;
export const kindOf = cat => (CATS_IN.includes(cat) || added.in.includes(cat) ? 'in' : CATS_SAVE.includes(cat) || added.save.includes(cat) ? 'save' : 'out');
export const only = (list, kind) => list.filter(e => kindOf(e.items[0].cat) === kind);
export const sum = list => list.reduce((s, e) => s + e.total, 0);

// 계좌가 연결된 지출은 저축에서 꺼내 쓴 돈이다 → 그 계좌의 잔액에서 뺀다
export const isTaken = e => !!e.asset && kindOf(e.items[0].cat) === 'out';
export const moved = list => list.reduce((s, e) => s + (isTaken(e) ? -e.total : e.total), 0);

// 화면의 연도는 두 자리(25년). 1900년대는 헷갈리지 않게 네 자리 그대로
export const yy = s => `${s}`.replace(/^20(?=\d\d)/, '');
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
    // 한 달은 29일이나 30일 → 매달 1일만 찾아 채운다(날마다 계산하면 휴대폰에서 첫 화면이 늦어진다)
    for (let d = plus(`${y}-01-20`, 1 - lunarParts(`${y}-01-20`).d), p; (p = lunarParts(d)).y <= y;) {
      const n = lunarParts(plus(d, 29)).d === 1 ? 29 : 30;
      if (p.y === y && !p.leap) for (let i = 0; i < n; i++) map[`${z(p.m)}-${z(i + 1)}`] = plus(d, i);
      d = plus(d, n);
    }
  }
  const key = lunar.slice(5);
  return map[key] || map[key.slice(0, 3) + '29'];
}

// ---------- 공휴일·절기 ----------
const TERMS = ['춘분', '청명', '곡우', '입하', '소만', '망종', '하지', '소서', '대서', '입추', '처서', '백로', '추분', '한로', '상강', '입동', '소설', '대설', '동지', '소한', '대한', '입춘', '우수', '경칩'];
// 한국 시각으로 그 날 0시의 태양 황경(도). 오차 0.01도(약 15분)라 절기가 자정 바로 옆이면 하루 틀릴 수 있다
function sunLongitude(date) {
  const T = (Date.parse(date) / DAY - 9 / 24 + 70 / 86400 + 2440587.5 - 2451545) / 36525, sin = d => Math.sin(d * Math.PI / 180);
  const M = 357.52911 + 35999.05029 * T, node = 125.04 - 1934.136 * T;
  const L = 280.46646 + 36000.76983 * T + (1.914602 - .004817 * T) * sin(M) + .019993 * sin(2 * M) + .000289 * sin(3 * M) - .00569 - .00478 * sin(node);
  return ((L % 360) + 360) % 360;
}
// 그 해의 절기 → 날짜
function solarTerms(y) {
  const out = {};
  for (let d = `${y}-01-01`, now = Math.floor(sunLongitude(d) / 15); d.startsWith(y); ) {
    const next = plus(d, 1), then = Math.floor(sunLongitude(next) / 15);
    if (then !== now) out[TERMS[then]] = d;
    d = next; now = then;
  }
  return out;
}
// 규칙으로 정해지지 않는 쉬는 날(선거일·임시공휴일). 새로 정해지면 여기에 추가
const EXTRA = { '2024-04-10': '국회의원 선거', '2024-10-01': '임시 공휴일', '2025-01-27': '임시 공휴일', '2025-06-03': '대통령 선거', '2026-06-03': '지방 선거', '2028-04-12': '국회의원 선거' };
const years = {};
// 그 해의 공휴일·절기·기념일 { 날짜: [{ name, off }] }. off면 쉬는 날
// shortcut: 대체공휴일은 2023년부터의 규칙이라 그 전 해는 실제와 다를 수 있음, 옛 달력이 필요해지면 해마다 규칙을 나눌 것
export function holidays(y) {
  if (years[y]) return years[y];
  const out = years[y] = {}, add = (d, name, off = false) => (out[d] ||= []).push({ name, off }), isOff = d => out[d]?.some(x => x.off), week = d => new Date(d).getUTCDay();
  const lunar = md => toSolar(`${y}-${md}`), late = [];   // late: 대체공휴일이 생기는 날
  add(`${y}-01-01`, '새해 첫날', true); add(`${y}-06-06`, '현충일', true);   // 이 둘은 주말과 겹쳐도 대체공휴일이 없다
  for (const [name, day] of [['설날', lunar('01-01')], ['추석', lunar('08-15')]]) {
    const three = [plus(day, -1), day, plus(day, 1)];
    for (const d of three) add(d, d === day ? name : `${name} 연휴`, true);
    if (three.some(d => week(d) === 0)) late.push(three[2]);   // 명절은 일요일과 겹칠 때만
  }
  for (const [d, name] of Object.entries(EXTRA)) if (d.startsWith(y)) add(d, name, true);
  for (const [d, name, off = true] of [[`${y}-03-01`, '삼일절'], [`${y}-05-01`, '노동절', y >= 2026], [`${y}-05-05`, '어린이날'], [lunar('04-08'), '부처님 오신 날'], [`${y}-07-17`, '제헌절', y >= 2026], [`${y}-08-15`, '광복절'], [`${y}-10-03`, '개천절'], [`${y}-10-09`, '한글날'], [`${y}-12-25`, '크리스마스']]) {
    if (off && (week(d) % 6 === 0 || isOff(d))) late.push(d);
    add(d, name, off);
  }
  for (let d of late.sort()) {
    do d = plus(d, 1); while (week(d) % 6 === 0 || isOff(d));
    add(d, '대체 공휴일', true);
  }
  const term = solarTerms(y);
  for (const [name, d] of Object.entries(term)) add(d, name);
  // 삼복: 하지부터 세 번째·네 번째 경일, 입추부터 첫 번째 경일. 경일은 열흘마다 온다
  const geng = d => plus(d, (((6 - Date.parse(d) / DAY - 7) % 10) + 10) % 10), first = geng(term.하지);
  for (const [d, name] of [[plus(first, 20), '초복'], [plus(first, 30), '중복'], [geng(term.입추), '말복'], [plus(solarTerms(y - 1).동지, 105), '한식'],
    [lunar('01-15'), '정월대보름'], [lunar('05-05'), '단오'], [lunar('07-07'), '칠석'],
    [`${y}-04-05`, '식목일'], [`${y}-05-08`, '어버이날'], [`${y}-05-15`, '스승의 날'], [`${y}-10-01`, '국군의 날'], [`${y}-12-24`, '크리스마스 이브']]) add(d, name);
  return out;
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

// 자산의 value는 고칠 때마다 그달 값을 hist { 'YYYY-MM': value }에 남긴다. old는 고치기 전 자산(새로 만들면 없음)
// hist가 없던 자산은 고치기 전 값을 지난달 값으로 남겨 이번 달부터 바뀐 것으로 보이게 한다
export function keepValue(old, type, value, now) {
  // 가치와 잔액 보정값은 뜻이 다르므로 종류가 그 사이로 바뀌면 새로 시작한다
  if (!old || VALUED.includes(old.type) !== VALUED.includes(type)) return { [now]: value };
  const hist = { ...old.hist };
  if (old.value === value) return hist;
  if (!Object.keys(hist).length) hist[addMonth(now, -1)] = old.value;
  return { ...hist, [now]: value };
}
// 달마다 말일의 자산 합계 [{ m, n }]. list는 계좌에 연결된 저축 기록, size는 달 수(0이면 처음부터). 마지막 달은 지금 금액과 같다
// 남긴 값이 없는 옛 달은 가장 이른 값으로 본다. 시작일이 있으면 시작일이나 첫 기록 가운데 이른 달부터 센다
export function assetLine(assets, list, now, size) {
  const rows = assets.map(a => {
    const flow = list.filter(e => e.asset === a.id), hist = Object.entries(a.hist || {}).sort(), first = flow.map(e => e.date.slice(0, 7)).sort()[0], begin = a.date.slice(0, 7);
    return { a, flow, hist, start: begin && first && first < begin ? first : begin, first };
  });
  const starts = rows.map(r => r.start || r.first).filter(Boolean).sort(), least = addMonth(now, -5), out = [];
  const from = size ? addMonth(now, 1 - size) : starts[0] < least ? starts[0] : least;
  for (let m = from; m <= now; m = addMonth(m, 1)) out.push({ m, n: rows.reduce((s, { a, flow, hist, start }) => {
    if (m === now) return s + worth(a, moved(flow));
    if (start > m) return s;
    const value = (hist.findLast(([k]) => k <= m) || hist[0] || [0, a.value])[1];
    return s + worth({ ...a, value }, moved(flow.filter(e => e.date.slice(0, 7) <= m)));
  }, 0) });
  return out;
}

// 적금의 만기 예상 수령액. 매달 넣는 돈(monthly)을 단리로 계산해 이자에서 세금 15.4%를 뺀다. 계산할 값이 모자라면 0
// shortcut: 비과세·우대금리·정부 지원금·복리는 반영하지 않음, 그런 상품의 금액이 필요해지면 칸을 추가
export function payout(a) {
  if (!a.rate || !a.date || !a.end || a.end <= a.date) return 0;
  const [y, m, d] = a.date.split('-').map(Number), [y2, m2, d2] = a.end.split('-').map(Number);
  const n = Math.round((y2 - y) * 12 + m2 - m + (d2 - d) / 30), monthly = a.monthly || 0;
  return Math.round(monthly * n + monthly * n * (n + 1) / 2 * a.rate / 1200 * .846);
}

// 한 구분의 합계에서 skip 분류와 공동이 아닌 경조사를 뺀 금액. 영수증 하나에 분류가 섞일 수 있어 품목마다 센다
const shared = (list, kind, skip) => only(list, kind).reduce((s, e) => {
  const gift = giftCats(e);
  return s + e.items.reduce((n, i) => n + (skip.includes(i.cat) || (gift.includes(i.cat) && (e.side || sideOf(i.cat)) !== '공동') ? 0 : i.amount), 0);
}, 0);
// 예산에서 쓴 돈(봇 main.py budget_spent와 같다). skip은 예산에 안 넣는 분류
export const budgetSpent = (list, skip) => shared(list.filter(e => !isTaken(e)), 'out', skip);
// 수입 합계. 공동이 아닌 경조사로 받은 돈은 기록용이라 뺀다(경조사 화면의 받은 돈에는 나온다)
export const earned = list => shared(list, 'in', []);
// 저축한 금액. 저축에서 꺼내도 줄지 않는다
export const saved = list => sum(only(list, 'save').filter(e => e.total > 0));
// 저축에서 꺼내 쓴 지출의 합계. 쓴 돈에는 들어가지만 예산과 남은 돈에서는 빼지 않는다
export const taken = list => sum(list.filter(isTaken));

// 분류별 합계, 큰 순서
export function byCat(list) {
  const map = {};
  for (const e of list) for (const i of e.items) map[i.cat] = (map[i.cat] || 0) + i.amount;
  return Object.entries(map).sort((a, b) => b[1] - a[1]);
}

// 엑셀에서 열 파일. 품목 한 줄씩. 수식으로 실행될 수 있는 글자는 앞에 '를 붙인다
export function csv(list) {
  const cell = v => (typeof v === 'number' ? v : `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`);
  const out = [['날짜', '구분', '제목', '품목', '분류', '수량', '금액', '메모']];
  for (const e of [...list].sort((a, b) => a.date.localeCompare(b.date)))
    for (const i of e.items) out.push([e.date, { in: '수입', save: '저축', out: '지출' }[kindOf(i.cat)], e.store, i.name, labelOf(i.cat), i.qty || 1, i.amount, e.memo]);
  return '\ufeff' + out.map(r => r.map(cell).join(',')).join('\r\n');
}

// 상품명 끝의 용량(500ml, 1.5L, 800g)은 화면에서 수량 칸에 보여 준다. 저장은 이름에 붙인 그대로라 검색·기억한 이름이 안 바뀐다.
// 세 자리 이상 'm'은 마트 영수증에서 잘린 ml
export function splitVol(name, qty) {
  const m = name.match(/^(.*[^\d.,\s_])[\s_,]*(\d+(?:\.\d+)?\s?(?:ml|l|kg|g)|\d{3,4}m)$/i);
  return m ? { name: m[1], qty: m[2].replace(/m$/i, 'ml') + (qty > 1 ? `×${qty}` : '') } : { name, qty: `${qty}` };
}
export function joinVol(name, text) {
  const m = text.match(/\d+(?:\.\d+)?\s?(?:ml|l|kg|g)/i), n = parseInt((m ? text.replace(m[0], '') : text).replace(/\D/g, ''), 10);
  return { name: m && name ? `${name} ${m[0]}` : name, qty: n || 1 };
}

// 봇이 분류를 모를 때 저장하는 분류(봇 main.py UNSORTED와 같다). 지출로 세고, 고르는 목록에는 없다
export const UNSORTED = '미분류';

// ---------- 지난달과 견주기 · 가게 ----------
// m달 1일부터 upto일까지 날마다 그날까지 쓴 돈
export function pace(list, m, upto = 31) {
  const day = Array(Math.min(upto, daysIn(m))).fill(0);
  for (const e of only(list, 'out')) if (e.date.startsWith(m) && +e.date.slice(8) <= day.length) day[+e.date.slice(8) - 1] += e.total;
  let n = 0;
  return day.map(x => (n += x));
}
// 같은 가게로 묶는 이름: 띄어쓰기·(주)·지점 이름을 뺀다. '사거리점(메가MGC커피)'처럼 지점만 앞에 있으면 괄호 안이 가게다
const PLACE = /^(편의|음식|전문|백화|할인|면세|문구|제과|정육|안경|양복|화장품|대리|직판)점$/;
export function shopKey(store) {
  const s = store.replace(/\(\s*주\s*\)|㈜/g, ' ').trim(), inside = s.match(/\(([^)]+)\)/)?.[1], words = s.replace(/\([^)]*\)?/g, ' ').trim().split(/\s+/);
  const branch = w => /^(본|.{2,})점$/.test(w) && !PLACE.test(w);
  if (words.length === 1 && inside && branch(words[0])) return inside.replace(/\s/g, '').toLowerCase();
  if (words.length > 1 && branch(words.at(-1))) words.pop();
  return words.join('').toLowerCase();
}
// m달까지 6개월 동안 그 가게에서 쓴 것
export function shopStats(list, store, m) {
  const key = shopKey(store), mine = key ? only(list, 'out').filter(e => e.total > 0 && shopKey(e.store) === key) : [], of = k => mine.filter(e => e.date.startsWith(k));
  const mean = l => (l.length ? Math.round(sum(l) / l.length) : 0), months = Array.from({ length: 6 }, (_, i) => addMonth(m, i - 5)), now = of(m), before = of(addMonth(m, -1));
  return { now, mean: mean(now), before: before.length, beforeMean: mean(before), months: months.map(k => [k, sum(of(k))]), count: months.reduce((s, k) => s + of(k).length, 0) };
}

// ---------- 경조사 ----------
export const GIFT_OUT = '경조사비', GIFT_IN = '받은 경조사';
// 이름에 '경조사'가 든 분류. 이 밖의 분류로 적어도 경조사 화면에서 적은 내역(side가 있음)은 경조사다
export const isGift = cat => /경조사/.test(cat + ' ' + labelOf(cat)) && kindOf(cat) !== 'save';
export const SIDES = ['유리', '구슬', '공동', '없음'];
// 내역에 누구 쪽인지(side)가 없으면 분류 이름으로 짐작한다
export const sideOf = cat => (/유리|신부/.test(cat) ? '유리' : /구슬|신랑/.test(cat) ? '구슬' : /공동/.test(cat) ? '공동' : '없음');
// 내역의 분류 중 경조사인 것
const giftCats = e => { const cats = [...new Set(e.items.map(i => i.cat))], marked = cats.filter(isGift); return marked.length || !e.side ? marked : cats; };
const EVENT = /^(결혼|축의|조의|부의|장례|부고|돌|백일|생일|환갑|칠순|개업|집들이|화환|선물)(식|잔치|금|비|선물|축하)*$/;
// 제목 '김철수 결혼 축의금' → { name: '김철수', event: '결혼 축의금' }. 행사를 따로 적은 내역은 제목 끝의 그 글자가 행사다
export function person(store, event) {
  if (event !== undefined) return { name: (event && store.endsWith(event) ? store.slice(0, -event.length) : store).trim(), event };
  const words = store.trim().split(/\s+/).filter(Boolean), isEvent = w => EVENT.test(w);
  return { name: words.filter(w => !isEvent(w)).join(' '), event: words.filter(isEvent).join(' ') };
}
// 사람마다 보낸 돈(given)·받은 돈(got). 이름이 없는 기록은 name이 ''인 한 묶음. side를 주면 그쪽만
export function gifts(list, side = '') {
  const map = {};
  for (const e of [...list].sort((a, b) => b.date.localeCompare(a.date))) {
    for (const cat of giftCats(e)) {
      const whose = e.side || sideOf(cat), key = kindOf(cat) === 'in' ? 'got' : 'given', part = e.items.filter(i => i.cat === cat);
      if (side && whose !== side) continue;
      const { name, event } = person(e.store, e.event), amount = part.reduce((s, i) => s + i.amount, 0), p = map[name] ||= { name, given: 0, got: 0, list: [] };
      p[key] += amount; p.list.push({ e, key, amount, event, cat, side: whose });
    }
  }
  return Object.values(map);
}

// 기념일 색: 직접 고른 색, 없으면 이름·반복에 따라. 캐시북과 다이어리가 같이 쓴다
export const isBirth = a => /생일|생신/.test(a.name);
export const feastColor = a => a.color || (/생신/.test(a.name) ? '#6a4be0' : isBirth(a) ? '#c2307a' : { month: '#0b78a0', once: '#0b7d52', 100: '#a86000' }[a.repeat] || '#d03f1b');

// ---------- 리포트 ----------
// size달(1·3·6·12)짜리 기간. 진행 중이면 직전 기간은 같은 날수까지만 비교한다
export function span(size, month, today) {
  const [y, k] = month.split('-').map(Number), at = Math.floor((k - 1) / size), start = `${y}-${z(at * size + 1)}`, last = addMonth(start, size - 1), before = addMonth(start, -size);
  const from = start + '-01', end = dueDate(last, 31), now = from <= today && today < end, to = now ? today : end, prevEnd = dueDate(addMonth(start, -1), 31), same = plus(before + '-01', (Date.parse(to) - Date.parse(from)) / DAY);
  return { name: `${yy(y)}년${{ 1: ` ${k}월`, 3: ` ${at + 1}분기`, 6: at ? ' 하반기' : ' 상반기', 12: '' }[size]}`, start, last, before, from, to, now, prevTo: now && same < prevEnd ? same : prevEnd };
}
// list는 직전 기간의 첫 달(before)부터 이번 기간 끝까지의 내역, fixed는 매달 나가는 돈의 분류
export function report(list, s, fixed) {
  const now = list.filter(e => e.date >= s.from), prev = only(list.filter(e => e.date < s.from && e.date <= s.prevTo), 'out'), out = only(now, 'out'), total = sum(out), add = (map, key, n) => { map[key] = (map[key] || 0) + n; };
  const old = Object.fromEntries(byCat(prev)), day = {}, week = Array(7).fill(0), count = Array(7).fill(0), months = {};
  let steady = 0;
  for (const e of out) {
    add(day, e.date, e.total); add(months, e.date.slice(0, 7), e.total);
    for (const i of e.items) if (fixed.includes(i.cat)) steady += i.amount; else if (e.date <= s.to) week[new Date(e.date).getUTCDay()] += i.amount;
  }
  for (let d = s.from; d <= s.to; d = plus(d, 1)) count[new Date(d).getUTCDay()]++;
  // 같은 곳에서 쓴 1회 평균: 두 기간 모두 두 번 이상 간 곳 중 가장 많이 달라진 곳
  const shops = l => { const m = {}; for (const e of l) if (e.store && e.total > 0) (m[e.store] ||= []).push(e.total); return m; }, mean = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length), was = shops(prev);
  const shop = Object.entries(shops(out)).filter(([k, a]) => a.length > 1 && was[k]?.length > 1).map(([name, a]) => ({ name, now: mean(a), before: mean(was[name]) })).sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before))[0];
  const few = out.filter(e => e.total > 0 && e.total < 10000);
  return { total, before: sum(prev), hasPrev: prev.length > 0, income: earned(now), saved: saved(now), taken: taken(now), steady, cats: byCat(out).map(([cat, n]) => ({ cat, n, diff: n - (old[cat] || 0) })),
    top: Object.entries(day).sort((a, b) => b[1] - a[1])[0], week: week.map((n, i) => (count[i] ? Math.round(n / count[i]) : 0)), few: { n: few.length, sum: sum(few) }, months: Object.entries(months).sort(), shop: shop && shop.now !== shop.before ? shop : null };
}
