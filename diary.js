// 부부 다이어리: 내 다이어리(나만 봄)와 공용 다이어리(두 사람). 로그인은 가계부와 함께 쓴다
import { onAuthStateChanged } from './lib/firebase-auth.js';
import { collection, doc, query, where, getDoc, getDocs, setDoc, deleteDoc, runTransaction } from './lib/firebase-firestore-lite.js';
import { auth, db, NAMES, NICK, BOT, limit, why, signal, photo, isPhoto, face, readFace, saveFace, changePw, logOut } from './base.js?v=4';
import { holidays, nextDay, only, setCats, feastColor } from './calc.js?v=62';
import makeIsle from './isle.js?v=1';
import wedArt from './wed.js?v=1';

const $ = id => document.getElementById(id), LEDGER = './';
// 로그인하지 않았으면 가계부의 로그인 화면으로 보내고, 로그인하면 다시 온다
let ME;
await new Promise(ok => onAuthStateChanged(auth, user => {
  if (!user || !NAMES[user.uid]) return location.replace(LEDGER + '#diary');
  if (ME && ME !== user.uid) return location.reload();   // 앞 사람의 자료가 남지 않게 새로 연다
  ME = user.uid; ok();
}));
const MYNAME = NICK[NAMES[ME]];
// 내 것과 공용은 저장 위치가 다르다. 바꿀 때는 새로 열어 두 자료가 섞이지 않게 한다
const US = localStorage.diaryBook === 'us';
const COLORS = ['#96dccf', '#f6b48f', '#aecff0', '#f2dc7e', '#cdb8ec', '#f4aec4', '#d2d2d4'], REST = 6, MEAL = 'm';
const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], dayColor = d => dow(d) === 0 || holiday(d) ? '#cc3f4b' : dow(d) === 6 ? '#2f74bf' : '#21806c';
const PLACES = { 서울: [37.57, 126.98], 인천: [37.46, 126.71], 수원: [37.26, 127.03], 춘천: [37.88, 127.73], 강릉: [37.75, 128.88], 청주: [36.64, 127.49], 대전: [36.35, 127.38], 전주: [35.82, 127.15], 광주: [35.16, 126.85], 대구: [35.87, 128.6], 울산: [35.54, 129.31], 부산: [35.18, 129.08], 제주: [33.5, 126.53] };
const ROWS = 14;

/* 날짜: 'YYYY-MM-DD' 글자로 다룬다 */
const pad = n => String(n).padStart(2, '0'), num = d => Date.UTC(+d.slice(0, 4), d.slice(5, 7) - 1, +d.slice(8)) / 864e5;
const day = n => new Date(n * 864e5).toISOString().slice(0, 10), move = (d, n) => day(num(d) + n), dow = d => (num(d) + 4) % 7;
const local = t => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`, today = () => local(new Date());

/* 저장: 한 달이 문서 하나(diary/<YYYY-MM>), 나머지 설정이 문서 하나(diary/set), 사진은 한 장씩(diaryPhotos). 공용은 맨 위, 내 것은 personal/<uid> 아래라 firestore.rules가 본인만 허용한다 */
const fresh = () => ({ days: {}, pics: {}, weather: {}, hours: [], pens: ['집중 업무', '미팅', '소통·메일', '기획', '학습', '개인', '휴식'], habits: US ? [] : ['물 2L', '러닝', '책 읽기'], ddays: [], place: '서울' });
const blank = () => ({ off: false, comment: '', tasks: [], time: {}, notes: {}, memo: ['', '', ''], habit: [] });
const SET = ['pens', 'habits', 'ddays', 'place', 'isle', 'skip', 'wed', 'met'];
const root = US ? [] : ['personal', ME], ref = (...p) => doc(db, ...root, ...p);
let S = fresh(), last;
const past = [], future = [];
// 문서 이름 → 서버에 있던 내용. 여기서 달라진 것만 저장한다
let base = {};
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
// 칸의 순서와 상관없이 같은 내용이면 같은 글자
const canon = o => JSON.stringify(o, (k, v) => isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
const same = (a, b) => canon(a) === canon(b), copy = o => JSON.parse(JSON.stringify(o));
function split(o = S) {
  const out = { set: Object.fromEntries(SET.filter(k => o[k] != null).map(k => [k, o[k]])) };
  const put = (part, all, ok = () => true) => { for (const d in all) if (ok(d)) ((out[d.slice(0, 7)] ??= {})[part] ??= {})[d] = all[d]; };
  put('days', o.days); put('pics', o.pics); put('weather', o.weather, d => d < today());   // 날씨는 지난 날 것만 남긴다. 예보는 열 때마다 새로 받는다
  return copy(out);
}
function join(docs) {
  const o = { ...fresh(), ...docs.set };
  for (const [id, x] of Object.entries(docs)) if (id !== 'set') for (const part of ['days', 'pics', 'weather']) Object.assign(o[part], x[part]);
  return o;
}
// 두 기기가 함께 고친 것을 합친다. was: 마지막으로 본 서버 내용. 한쪽만 고친 칸은 고친 쪽, 둘 다 고친 칸은 나중에 저장하는 쪽을 남긴다
const empty = v => !v || typeof v === 'object' && !Object.keys(v).length;
function merge(was, mine, theirs) {
  if (same(mine, was)) return theirs;
  if (was === undefined && theirs !== undefined && empty(mine)) return theirs;   // 둘 다 처음 적은 날의 빈칸이 상대의 글을 지우지 않게
  if (same(theirs, was) || same(mine, theirs)) return mine;
  if (isObj(mine) && isObj(theirs)) return Object.fromEntries([...new Set([...Object.keys(mine), ...Object.keys(theirs)])].map(k => [k, merge(was?.[k], mine[k], theirs[k])]).filter(([, v]) => v !== undefined));
  if (Array.isArray(mine) && Array.isArray(theirs)) return [...mine, ...theirs].some(isObj) ? mergeList(was || [], mine, theirs) : Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) => merge(was?.[i], mine[i], theirs[i]) ?? null);
  return mine;
}
// 할 일·D-day처럼 줄로 된 것은 이름으로 짝을 짓는다
function mergeList(was, mine, theirs) {
  const name = x => x?.t || x?.name || '', find = (l, x) => l.findIndex(y => name(y) === name(x)), out = [...mine];
  for (const x of theirs) {
    if (!name(x)) continue;
    const old = was[find(was, x)], i = find(out, x);
    if (i >= 0) { if (same(out[i], old)) out[i] = x; } else if (!old) out.push(x);   // 상대가 고쳤거나 더한 것. 내가 지운 것은 다시 넣지 않는다
  }
  return out.filter(x => !name(x) || find(theirs, x) >= 0 || !same(was[find(was, x)], x));   // 상대가 지운 것은 뺀다. 내가 그사이 고쳤으면 남긴다
}
const LEFT = `diaryLeft:${ME}:${US ? 'us' : 'me'}`;
// 다 읽기 전에는 저장할 것이 없다. 빈 기본값이 서버의 내용을 덮지 않게 한다
const unsaved = () => { if (first) return []; const now = split(); return Object.entries(now).filter(([id, x]) => !same(x, base[id])); };
let first = true, news = false, timer = 0, chain = Promise.resolve(), failed = false;
// 저장과 다시 읽기는 한 줄로 세운다. 겹치면 읽는 사이에 저장된 것이 옛 내용으로 되돌아간다
const inTurn = job => { const p = chain.then(job); chain = p.catch(() => {}); return p; };
const flush = () => { clearTimeout(timer); return inTurn(send); };
const save = () => { clearTimeout(timer); timer = setTimeout(flush, 700); };
// 다른 화면으로 가기 전에 저장을 마친다(2초까지만 기다리고, 못 한 것은 다음에 열 때 이어서 한다)
const leave = go => Promise.race([flush(), new Promise(r => setTimeout(r, 2000))]).then(go);
async function send() {
  const list = unsaved(); if (!list.length) return;
  try {
    for (const [id, mine] of list) {
      const was = base[id]; let now;
      await limit(() => runTransaction(db, async t => { const d = await t.get(ref('diary', id)); now = d.exists() ? merge(was, mine, d.data()) : mine; t.set(ref('diary', id), now); }), 15000);
      // 합쳐진 상대의 글은 적는 중일 수 있어 바로 넣지 않고, 손이 빈 때 다시 읽어 넣는다
      base[id] = mine; if (!same(now, mine)) news = true;
    }
    localStorage.removeItem(LEFT); if (failed) tellAll('다시 저장했어요', 2500); failed = false; live.ping();
  } catch (err) { failed = true; keepLeft(); tellAll(`저장하지 못했어요. 적은 내용은 이 기기에 있고, 곧 다시 저장할게요. (${why(err)})`); clearTimeout(timer); timer = setTimeout(flush, 10000); }
}
// 저장이 끝나기 전에 앱이 닫혀도 다음에 열 때 이어서 저장한다
function keepLeft() { if (first) return; const l = unsaved(); try { if (l.length) localStorage[LEFT] = JSON.stringify(l.map(([id, x]) => [id, base[id], x])); else localStorage.removeItem(LEFT); } catch { /* 자리가 없으면 저장만 기다린다 */ } }
addEventListener('pagehide', () => { keepLeft(); flush(); });
// 잠깐 다른 앱을 보고 온 것이면 가계부 지출까지 다시 읽지는 않는다(하루 읽기 한도)
let away = 0;
document.addEventListener('visibilitychange', () => { if (document.hidden) { away = Date.now(); keepLeft(); flush(); } else { if (Date.now() - away > 6e4) got = {}; news = stale = true; if (failed) flush(); } });
// 서버의 지금 내용을 읽어, 아직 저장하지 않은 것과 합친다. left: 지난번에 저장하지 못하고 닫힌 것
async function pull(left = []) {
  const now = Object.fromEntries((await limit(() => getDocs(collection(db, ...root, 'diary')))).docs.map(d => [d.id, d.data()]));
  if (!first && busy()) { news = true; return; }
  if (US) takeShift(now.shift);
  delete now.shift;
  const docs = { ...now }, put = (id, was, x) => { docs[id] = docs[id] ? merge(was, x, docs[id]) : x; };
  for (const [id, x] of unsaved()) put(id, base[id], x);
  for (const [id, was, x] of left) put(id, was, x);
  const { weather, hours, islePic } = S;
  base = split(join(now)); S = { ...join(docs), hours, islePic }; for (const d in weather) if (d >= today()) S.weather[d] = weather[d];
  last = shot();
}
// 적는 중·창이 열림·누르는 중에는 화면을 건드리지 않고, 끝난 뒤에 따라잡는다
let stale = false;
// 커서만 두고 20초 넘게 쓰지 않으면 적는 중이 아니다(적는 대로 저장되는 칸만)
let typed = 0; for (const e of ['focusin', 'input']) addEventListener(e, () => { typed = Date.now(); }, true);
const typing = () => { const e = document.activeElement; return e?.matches('input, textarea, select') && (Date.now() - typed < 2e4 || !e.matches('.line input, .comment input, .notes textarea, .task input')); };
const busy = () => held || document.hidden || typing() || document.querySelector('dialog[open], [popover]:popover-open, .turn');
let pulling = false;
async function catchUp() {
  if (first || pulling || busy()) return;
  if (news) {
    pulling = true; news = false;
    const now = () => canon([S.days, S.pics, split().set]), was = now();
    try { await inTurn(() => pull()); if (now() !== was) { past.length = future.length = 0; stale = true; } if (unsaved().length) save(); } catch { news = true; }
    pulling = false; if (busy()) return;
  }
  if (daysNew) { daysNew = false; try { await loadDays(); if (US) { older = got; got = {}; stale = true; } } catch { daysNew = true; } if (busy()) return; }
  if (stale) { stale = false; if (view !== 'mem') draw(); }   // 추억은 여기서 바뀌지 않는다. 다시 그리면 찾던 글자가 사라진다
}
setInterval(catchUp, 1000);
const live = signal(() => (US ? 'diary' : `me/${ME}`), fresh => { if (fresh) news = true; }, false);
// 공용은 캐시북의 신호도 듣는다. 거기서 기념일·지출을 고치면 바로 따라간다. 내 다이어리는 공용의 신호로 유리 휴무를 따라간다
const ledger = signal(() => (US ? 'us' : 'diary'), fresh => { if (fresh) daysNew = true; }, false);

const tellAll = (msg, ms) => { const e = $('note'); e.textContent = msg; e.hidden = !msg; clearTimeout(tellAll.t); if (ms) tellAll.t = setTimeout(() => { e.hidden = true; }, ms); };
// 되돌리기는 적은 내용만. 사진과 날씨는 뺀다
const shot = () => JSON.stringify(S.days);
function commit() { const now = shot(); if (now !== last) { past.push(last); if (past.length > 60) past.shift(); future.length = 0; last = now; } save(); drawPens(); settle(); moodNow(); }
function step(from, to) { if (!from.length) return; to.push(shot()); last = from.pop(); S.days = JSON.parse(last); save(); draw(); }
const get = d => ({ ...blank(), ...S.days[d] }), edit = d => S.days[d] = get(d);

/* 화면 조각. 적은 글은 textContent·value로만 넣는다 */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === 'style' ? e.style.cssText = v : k.startsWith('on') || k in e && !k.startsWith('aria') ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.flat().filter(k => k != null)); return e;
}
const svg = (inner, box = 24) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${inner}</svg>`; return t.content.firstChild; };
const I = { left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', set: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/>', erase: '<path d="M8 20h12M4 14L13 5l7 7-8 8H8z"/><path d="M9 9l7 7"/>', text: '<path d="M4 20h5L20 9l-4-4L5 16z"/>', meal: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-3 1-4 5-4 9h4"/>', ok: '<path d="M5 12l5 5 9-10"/>', dish: '<circle cx="12" cy="12" r="10.5"/><path d="M9 6v12M7 6v3a2 2 0 0 0 4 0V6M15.500 18V6c-1.500 1-2 3-2 6h2"/>' };
const MARK = ['', '<circle cx="12" cy="12" r="8"/>', '<path d="M12 4l9 16H3z"/>', '<path d="M3 12h17M14 6l6 6-6 6"/>'], SAID = ['아직', '했음', '하다 맘', '내일로'];
const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', CLOUD = '<path d="M7 17a4 4 0 0 1 0-8 5.500 5.500 0 0 1 10.500 1.500A3.300 3.300 0 0 1 17 17z"/>', LOW = '<path d="M7 14a4 4 0 0 1 0-8 5.500 5.500 0 0 1 10.500 1.500A3.300 3.300 0 0 1 17 14z"/>';
/* 세계기상기구 날씨 번호 → 이름·그림 */
function sky(c) {
  if (c === 0) return ['맑음', SUN];
  if (c <= 2) return ['구름 조금', '<path d="M8 6.500A4 4 0 0 1 15 8M10 1.500v1.500M4.500 4l1 1M3 9.500h1.500"/><path d="M9 19a3.500 3.500 0 0 1 0-7 5 5 0 0 1 9.500 1.200A3 3 0 0 1 18 19z"/>'];
  if (c === 3) return ['흐림', CLOUD];
  if (c <= 48) return ['안개', '<path d="M4 8h16M6 12h12M4 16h16"/>'];
  if (c <= 57) return ['이슬비', LOW + '<path d="M9 18v1M13 18v1M17 18v1"/>'];
  if (c >= 71 && c <= 77 || c === 85 || c === 86) return ['눈', LOW + '<path d="M8 18.500h.01M12 18.500h.01M16 18.500h.01M10 21.500h.01M14 21.500h.01" stroke-width="2.600"/>'];
  if (c >= 95) return ['천둥번개', LOW + '<path d="M13 15l-3 4h4l-3 4"/>'];
  return [c >= 80 ? '소나기' : '비', LOW + '<path d="M8 17l-1 4M12.500 17l-1 4M17 17l-1 4"/>'];
}

let view = 'home', at = today(), pen = 0, tool = 'pen', weatherNote = '날씨를 불러오는 중';
const wide = () => innerWidth >= 1000;

function weatherRow(d) {
  if (US) return '';
  const w = S.weather[d], c = `--c: ${dayColor(d)}`;
  if (!w) return h('div', { className: 'weather', style: c }, h('span', { className: 'tag' }, 'WEATHER'), h('span', { className: 'empty' }, d < today() ? '날씨 기록이 없는 날이에요' : num(d) - num(today()) > 15 ? '아직 예보가 없어요' : weatherNote));
  const [name, pic] = sky(w.code);
  return h('div', { className: 'weather', style: c }, h('span', { className: 'tag' }, 'WEATHER'), svg(pic), h('span', {}, name + (d === today() && w.now != null ? `, 지금 ${w.now}°` : '')),
    h('span', { className: 'deg' }, h('span', { className: 'lo' }, w.min + '°'), ' / ', h('span', { className: 'hi' }, w.max + '°')), w.pop == null ? null : h('span', {}, `비·눈 ${w.pop}%`));
}
const minutes = p => p.off ? 0 : Object.values(p.time).filter(v => v !== REST && v !== MEAL).length * 10;

const ruler = document.createElement('canvas').getContext('2d');
function paintTask(input, t) {
  const on = t && t.m === 1 && t.t && t.c != null;
  ruler.font = getComputedStyle(input).font;
  input.style.backgroundImage = on ? `linear-gradient(${COLORS[US ? PINK : t.c]}, ${COLORS[US ? PINK : t.c]})` : '';
  input.style.backgroundSize = on ? `${ruler.measureText(t.t).width + 6}px 56%` : '';
}
function paintCats(box, d) {
  const p = get(d);
  box.querySelectorAll('.cat').forEach((c, i) => { const t = p.tasks[i], prev = p.tasks[i - 1], n = t && t.t && t.c != null ? S.pens[t.c] : ''; c.textContent = prev && prev.t && prev.c === t?.c ? '' : n; c.ariaLabel = `${i + 1}번째 줄 분류${n ? ': ' + n : ''}`; });
}
// '내일로'를 고르면 다음 날에 적고, 풀면 아직 손대지 않은 것만 뺀다
function carry(d, t, on) {
  const next = move(d, 1), p = edit(next), same = p.tasks.findIndex(x => x && x.t === t.t && !x.m);
  if (on) { if (same < 0) { let i = 0; while (p.tasks[i]?.t) i++; if (i < ROWS) p.tasks[i] = { t: t.t, c: t.c, m: 0 }; } }
  else if (same >= 0) p.tasks[same] = { t: '', c: null, m: 0 };
}

// 할 일 지우기: 줄째 빼고, 적은 것이면 잠시 되돌릴 수 있게 한다
function drop(d, i) {
  const t = get(d).tasks[i]; edit(d).tasks.splice(i, 1); commit(); draw(); if (!t?.t) return;
  tellAll(`'${t.t}' 지웠어요`, 6000);
  $('note').append(h('button', { onclick: () => { tellAll(''); const l = edit(d).tasks; if (l.some(x => x?.t === t.t)) return; if (l.filter(x => x?.t).length >= ROWS) return tellAll(`하루에 ${ROWS}개까지 적을 수 있어요`, 2500); l.splice(i, 0, t); commit(); draw(); } }, '되돌리기'));
}
const dropKey = (d, i, name) => h('button', { className: 'drop', title: '지우기', 'aria-label': name + ' 지우기', onclick: () => drop(d, i) }, svg('<path d="M6 6l12 12M18 6L6 18"/>'));
// 공용의 할 일은 분류 없이 했는지 표시를 앞에 두고, 형광펜은 한 색으로 칠한다
const PINK = 5;
function setMark(d, i, m) { const y = edit(d).tasks[i], was = y.m; if (was === 3) carry(d, y, false); y.m = m; if (m === 3) carry(d, y, true); commit(); return was; }
function taskRow(page, d, i, grow) {
    const t = get(d).tasks[i], mark = h('button', { className: 'mark' }), input = h('input', { value: t?.t || '', 'aria-label': `할 일 ${i + 1}`, maxLength: 60 });
    const cur = () => get(d).tasks[i]; let want = null;   // 글을 적기 전에 고른 분류
    const paint = () => { const x = cur(); mark.replaceChildren(h('i', {}, x?.m ? svg(MARK[x.m]) : null)); mark.ariaLabel = `할 일 ${i + 1}: ${SAID[x?.m || 0]}`; if (input.isConnected) paintTask(input, x); };
    input.oninput = () => { const q = edit(d); q.tasks[i] = { c: US ? PINK : want ?? pen, m: 0, ...(q.tasks[i]?.t ? q.tasks[i] : {}), t: input.value }; if (!input.value) q.tasks[i] = { t: '', c: null, m: 0 }; save(); paint(); paintCats(page, d); };
    input.onchange = commit;
    input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { grow(i); page.querySelectorAll('.task input')[i + 1]?.focus(); } };
    mark.onclick = () => { const q = edit(d), x = q.tasks[i]; if (!x?.t) { input.focus(); return tellAll('할 일을 먼저 적어 주세요', 2500); } pickMark(mark, x.m || 0, m => { const was = setMark(d, i, m); paint(); const next = book.querySelector(`[data-d="${move(d, 1)}"]`); if (next && (m === 3 || was === 3)) { next.replaceWith(planPage(move(d, 1))); paintAll(); } }); };
    const line = h('div', { className: 'task' }, US ? mark : h('button', { className: 'cat', title: '분류 고르기', 'aria-haspopup': 'dialog', onclick: e => { const q = edit(d), b = e.currentTarget; if (!q.tasks[i]?.t) return pickCat(b, want ?? -1, c => { want = c; b.textContent = S.pens[c]; input.focus(); }); pickCat(b, q.tasks[i].c, c => { edit(d).tasks[i].c = c; commit(); paint(); paintCats(page, d); }); } }), input, US ? null : mark, dropKey(d, i, `할 일 ${i + 1}`));
    paint();
    return line;
}

/* 시간표: 하루 = 6시부터 10분 칸 144개. 같은 색이 이어진 칸을 한 덩어리로 그린다 */
function timetable(d) {
  const p = get(d), box = h('div', { className: 'time' }), now = new Date(), early = new Date(now - 6 * 36e5), isNow = local(early) === d;
  for (let r = 0; r < 24; r++) {
    const cells = h('div', { className: 'cells' }), row = h('div', { className: 'hour' }, h('b', {}, String((r + 5) % 12 + 1)), cells);
    if (isNow && early.getHours() === r) { row.classList.add('now'); row.style.setProperty('--at', now.getMinutes() / 60 * 100 + '%'); }
    for (let i = 0; i < 6;) {
      const v = p.time[r * 6 + i]; let j = i + 1;
      if (v == null) { i++; continue; }
      while (j < 6 && p.time[r * 6 + j] === v && !p.notes[r * 6 + j]) j++;
      const k = r * 6 + i, spot = `left: calc(${i / 6 * 100}% + 1px); width: calc(${(j - i) / 6 * 100}% - 2px);`;
      cells.append(v === MEAL ? h('div', { className: 'meal', style: spot }, p.time[k - 1] === MEAL ? null : svg(I.dish), h('span', {}), p.time[r * 6 + j] === MEAL ? null : h('i', { className: 'tip' })) : h('div', { className: 'block' + (p.notes[k] ? '' : ' auto'), style: spot + `background: ${COLORS[v]}` }, p.notes[k] || (j - i > 2 && p.time[k - 1] !== v ? S.pens[v] : '')));
      i = j;
    }
    box.append(row);
  }
  const hit = e => { const rows = [...box.children], y = e.clientY; let r = rows.findIndex(x => y < x.getBoundingClientRect().bottom); if (r < 0) r = rows.findLastIndex(x => !x.hidden); const b = rows[r].lastChild.getBoundingClientRect(); return r * 6 + Math.max(0, Math.min(5, Math.floor((e.clientX - b.left) / b.width * 6))); };
  box.onpointerdown = e => {
    if (e.button || !e.target.closest('.cells')) return;
    const k = hit(e);
    if (tool === 'text') { e.preventDefault(); return writeOn(d, k, box); }
    const before = shot(), base = { ...get(d).time }, v = tool === 'meal' ? MEAL : pen, wipe = tool === 'erase' || base[k] === v;
    // 표 밖으로 나가도 이어지게 문서에서 받는다. 세로로 넘기면 pointercancel이 와서 되돌린다
    const go = x => {
      const n = hit(x), [a, z] = k < n ? [k, n] : [n, k], q = edit(d); q.time = { ...base }; q.notes = { ...q.notes };
      for (let i = a; i <= z; i++) { if (wipe) { delete q.time[i]; delete q.notes[i]; } else q.time[i] = v; }
      refresh(d);
    };
    const id = e.pointerId, mv = x => { if (x.pointerId === id) go(x); };
    const end = x => { if (x.pointerId !== id) return; removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); if (x.type === 'pointercancel') { S.days = JSON.parse(before); refresh(d); } else { go(x); commit(); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    if (e.pointerType === 'mouse') go(e);
  };
  return box;
}
function refresh(d) {
  const page = book.querySelector(`[data-d="${d}"]`); if (!page) return;
  const old = page.querySelector('.time'), fresh = timetable(d);
  // 누르고 있는 요소를 없애면 터치가 끊기므로 줄 안의 내용만 바꾼다
  [...old.children].forEach((r, i) => r.lastChild.replaceChildren(...fresh.children[i].lastChild.childNodes));
  const m = minutes(get(d)), t = page.querySelector('.total'); t.classList.toggle('zero', !m);
  if (page.matches('.plan')) return t.replaceChildren(span(m));
  t.replaceChildren(String(Math.floor(m / 60)), h('small', {}, 'H'), pad(m % 60), h('small', {}, 'M'));
}
function writeOn(d, k, box) {
  const p = get(d); if (p.time[k] == null || p.time[k] === MEAL) return;
  while (k % 6 && p.time[k - 1] === p.time[k] && !p.notes[k]) k--;
  const input = h('input', { className: 'write', value: p.notes[k] || '', maxLength: 20, 'aria-label': '시간표 글씨' });
  let done = false;
  const end = keep => { if (done) return; done = true; if (keep) { const q = edit(d), v = input.value.trim(); q.notes = { ...q.notes }; if (v) q.notes[k] = v; else delete q.notes[k]; commit(); } refresh(d); };
  input.onblur = () => end(true); input.onkeydown = e => { if (e.isComposing) return; if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); };
  box.children[Math.floor(k / 6)].lastChild.append(input); input.focus();
}

function weekSheet() {
  const first = move(at, -dow(at));
  return h('section', { className: 'sheet' }, h('h1', {}, `${title(first)} – ${title(move(first, 6))}`), review(first), Array.from({ length: 7 }, (_, i) => {
    const d = move(first, i), p = get(d), w = !US && S.weather[d], m = minutes(p), list = p.tasks.filter(t => t?.t);
    return h('button', { className: 'wday' + (d === today() ? ' today' : ''), style: `--c: ${dayColor(d)}`, onclick: () => open(d) }, h('span', { className: 'd' }, String(+d.slice(8)), h('small', {}, KDOW[i])),
      h('span', { className: 'mini' }, w ? [svg(sky(w.code)[1]), h('span', {}, `${w.min}° / ${w.max}°`)] : null),
      h('span', { className: 'lines' }, marksOf(d.slice(0, 7))[d] ? h('div', {}, marksOf(d.slice(0, 7))[d].map(markTag)) : null, holiday(d) || OFF(d) ? h('div', {}, holiday(d) ? h('span', { className: 'mark1' }, holiday(d) + ' ') : null, OFF(d) ? h('span', { className: 'offTag' }, OFF(d)) : null) : null, h('div', {}, p.off ? 'DAY OFF' : p.comment), h('div', { className: 'note', style: 'margin: 0; font-size: 16px' }, list.map(t => h('span', { className: 'did' }, h('i', { role: 'img', 'aria-label': SAID[t.m || 0] }, t.m ? svg(MARK[t.m]) : null), t.t)))),
      h('span', { className: 'sum' }, m ? (span(m)) : ''));
  }));
}
function monthSheet() {
  const first = at.slice(0, 8) + '01', many = new Date(Date.UTC(+at.slice(0, 4), +at.slice(5, 7), 0)).getUTCDate(), marks = marksOf(at.slice(0, 7));
  return h('section', { className: 'sheet' }, h('div', { className: 'monthHead' }, h('h1', {}, `${at.slice(0, 4)}년 ${+at.slice(5, 7)}월`), offKey(at.slice(0, 7))), h('div', { className: 'month' }, ([...KDOW]).map(x => h('span', {}, x)), Array.from({ length: dow(first) }, () => h('i', {})), Array.from({ length: many }, (_, i) => {
    const d = move(first, i), p = get(d), w = !US && S.weather[d], m = minutes(p), list = p.tasks.filter(t => t?.t && t.m !== 3);
    return h('button', { className: (d === today() ? 'today ' : '') + offCls(d), style: `--c: ${dow(d) % 6 && !holiday(d) ? 'var(--ink)' : dayColor(d)}`, 'aria-label': d, onclick: () => open(d) }, h('span', { className: 'n' }, h('b', {}, String(i + 1)), !US && p.mood ? (x => (x.classList.add('face'), x))(moodPic(p.mood)) : w ? svg(sky(w.code)[1]) : null), OFF(d) ? h('span', { className: 'offTag' }, OFF(d)) : null, (marks[d] || []).map(markTag), holiday(d) ? h('span', { className: 't mark1' }, holiday(d)) : null, h('span', { className: 't' }, p.off ? 'DAY OFF' : p.comment), list.length ? h('span', {}, `할 일 ${list.filter(t => t.m === 1).length}/${list.length}`) : null, m ? h('span', {}, (span(m))) : null);
  })));
}

/* 메인: 왼쪽은 오늘 날씨와 앞으로 7일, 오른쪽은 오늘 할 일·한 줄·습관 */
// 공용의 D-DAY와 달력에는 캐시북의 기념일이, 내 다이어리에는 내가 적은 디데이만 나온다
let days = [], daysNew = false;
const CROSS = '<path d="M6 6l12 12M18 6L6 18"/>';
// 매달 되풀이하는 날은 사흘 안으로 다가왔을 때만(캐시북 홈과 같다)
const ddays = d => (US ? days.map(a => { const n = nextDay(a, d); return n && (a.repeat !== 'month' || n.left <= 3) && { name: a.name, date: n.date }; }).filter(Boolean) : S.ddays.filter(x => x.name && x.date >= d)).sort((a, b) => a.date < b.date ? -1 : 1);
// 그 달의 날짜 → 기념일 이름과 색
function marksOf(M) {
  const out = {}; for (const x of US ? days.map(a => ({ ...a, date: nextDay(a, M + '-01')?.date })) : S.ddays.map(x => ({ ...x, repeat: 'once' }))) if (x.name && x.date?.startsWith(M)) (out[x.date] ||= []).push({ name: x.name, color: feastColor(x) });
  return out;
}
const markTag = x => h('span', { className: 'markTag', style: `--c: ${x.color}` }, x.name);
const holiday = d => (holidays(+d.slice(0, 4))[d] || []).find(x => x.off)?.name || '';
const won = n => n.toLocaleString() + '원';

/* 프로필: 누르면 이동·새로고침·설정이 펼쳐진다 */
const DOODLE = '<path d="M13.800 3.300C10.600 2.500 7.700 4.800 7.900 8c.200 2.900 2.700 4.700 5.100 4.100 2.700-.600 3.900-3.300 3.100-5.700-.700-2.100-2.700-3.300-5-2.700"/><path d="M3.600 21c.900-4.300 3.700-6.700 8-6.500 4.900.200 7.900 2.300 8.900 5.700"/>';
const faceImg = () => face() ? h('img', { src: face(), alt: '' }) : svg(DOODLE);
function profile() {
  const pic = h('span', { className: 'myface' }, faceImg()), say = h('small', { role: 'status' });
  const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    try { await saveFace(pick.files[0]); pic.replaceChildren(faceImg()); drawNav(); say.textContent = ''; } catch (err) { say.textContent = err.say || `저장하지 못했어요. (${why(err)})`; } pick.value = ''; } });
  return h('div', { className: 'profile' }, pic, h('div', {}, h('strong', {}, MYNAME), say), h('div', { className: 'acts' }, [['M4 8h4l2-3h4l2 3h4v11H4zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6', '사진 변경', () => pick.click()], ['M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', '비밀번호', () => askPw(() => { say.textContent = '비밀번호를 바꿨어요'; })], ['M14 4H5v16h9M10 12h10M16 8l4 4-4 4', '로그아웃', askOut]].map(([p, n, f]) => h('button', { onclick: f }, svg(`<path d="${p}"/>`), n))), pick);
}
// 설정 위에 뜨는 작은 창. job이 실패하면 창 안에 이유를 보여 준다
function ask(name, kids, label, job) {
  const say = h('p', { className: 'note', role: 'alert' }), ok = h('button', { className: 'ok' }, label);
  const box = h('dialog', { 'aria-label': name, onclose: () => box.remove() }, h('form', { onsubmit: async e => { e.preventDefault(); say.textContent = ''; ok.disabled = true; try { await job(); box.close(); } catch (err) { say.textContent = err.say || why(err); } ok.disabled = false; } }, h('h2', {}, name), ...kids, say, foot(() => box.close(), ok)));
  document.body.append(box); box.showModal();
}
function askPw(done) {
  const field = (name, auto) => h('input', { type: 'password', placeholder: name, 'aria-label': name, autocomplete: auto, required: true }), old = field('지금 비밀번호', 'current-password'), next = field('새 비밀번호', 'new-password'); next.minLength = 6;
  ask('비밀번호 변경', [h('input', { value: NAMES[ME], autocomplete: 'username', hidden: true }), old, next, h('p', { className: 'note' }, '6자리 이상, 다른 곳에서 쓰지 않는 비밀번호로 정해 주세요.')], '저장', async () => { await changePw(old.value, next.value); done(); });
}
// 로그아웃하면 이 기기에 남은 글을 지우므로, 저장하지 못한 것이 있으면 하지 않는다. first를 켜 두면 그 뒤로는 저장도 남기기도 하지 않는다
const askOut = () => ask('로그아웃할까요?', [h('p', {}, '이 휴대폰의 캐시북 알림도 꺼집니다. 다시 쓰려면 비밀번호가 필요합니다.')], '로그아웃', async () => {
  await flush(); if (unsaved().length) throw { say: '아직 저장하지 못한 글이 있어 로그아웃하지 않았어요. 인터넷 연결을 확인하고 다시 눌러 주세요.' };
  first = true; try { await logOut(); } catch { location.reload(); }
});
function openMe() {
  const box = $('me'), b = $('face').getBoundingClientRect();
  const row = (icon, name, onclick) => h('button', { onclick }, svg(icon), name);
  const again = h('button', { className: 'again', 'aria-label': '새로고침', onclick: async () => { if (again.classList.contains('spin')) return; again.classList.add('spin'); news = true; got = {}; await Promise.all([loadWeather(), loadMems(true), loadDays().catch(() => {}), new Promise(r => setTimeout(r, 800))]); $('me').hidePopover(); draw(); again.classList.remove('spin'); } }, svg('<path d="M20 11a8 8 0 1 0-2.300 5.700M20 4v7h-7"/>'));
  box.replaceChildren(h('div', { className: 'who' }, h('span', {}, h('strong', {}, MYNAME), h('small', {}, US ? '공용 다이어리' : '내 다이어리')), again), ...(US ? [row('<path d="M6 3h13v18H6zM6 3v18M10 8h5M3 7h3M3 12h3M3 17h3"/>', '내 다이어리', () => toBook(''))] : []), row('<path d="M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4"/><circle cx="15.500" cy="9" r="1.500"/>', '추억', goMems), row('<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6"/>', '캐시북', () => leave(() => { location.href = LEDGER; })), 
    US ? '' : row(I.set, '설정', () => { box.hidePopover(); openSet(); }));
  box.style.cssText = wide() ? `top: ${b.top}px; right: ${innerWidth - b.left + 12}px` : `top: ${b.bottom + 10}px; right: 8px`;
  box.togglePopover();
}

const KDOW = '일월화수목금토', title = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`;
const span = m => (m >= 60 ? `${Math.floor(m / 60)}시간` : '') + (m % 60 ? `${m >= 60 ? ' ' : ''}${m % 60}분` : m ? '' : '0분');
const MOODS = ['최고', '좋음', '보통', '지침', '힘듦'], MOUTH = ['M7.500 13.500c1 4 8 4 9 0z', 'M8 14c1.500 2.500 6.500 2.500 8 0', 'M8 15h8', 'M8 16c1.500-2 6.500-2 8 0', 'M8 17c1-3 7-3 8 0'];
const moodPic = n => svg(`<circle cx="12" cy="12" r="9.500"/><path d="M9 9.500v.500M15 9.500v.500"/><path d="${MOUTH[n - 1]}"/>`);
function moodRow(d) {
  if (US) return '';
  const box = h('div', { className: 'moods', role: 'group', 'aria-label': '기분' });
  const paint = () => box.replaceChildren(...MOODS.map((name, i) => h('button', { 'aria-pressed': get(d).mood === i + 1, 'aria-label': name, title: name, onclick: () => { const q = edit(d); q.mood = q.mood === i + 1 ? 0 : i + 1; commit(); paint(); } }, moodPic(i + 1))));
  paint(); return box;
}
function push(q, t, c) { let i = 0; while (q.tasks[i]?.t) i++; if (i >= ROWS) return false; q.tasks[i] = { t, c, m: 0 }; return true; }
// 지난 7일에 못 끝낸 일
function leftover() {
  const now = new Set(get(today()).tasks.map(t => t?.t)), out = [];
  for (let n = 7; n; n--) { const d = move(today(), -n); (S.days[d]?.tasks || []).forEach((t, i) => { if (t?.t && (!t.m || t.m === 2) && !now.has(t.t) && !out.some(x => x.t.t === t.t)) out.push({ d, i, t }); }); }
  return out;
}
function carryBox(d) {
  const list = d === today() && S.skip !== d ? leftover() : []; if (!list.length) return null;
  return h('div', { className: 'carry' }, h('span', {}, h('b', {}, `지난 일 ${list.length}개`), ' ' + list.map(x => x.t.t).join(', ')),
    h('button', { onclick: () => { const q = edit(d); for (const x of list) if (push(q, x.t.t, x.t.c)) edit(x.d).tasks[x.i].m = 3; commit(); draw(); } }, '오늘로 가져오기'), h('button', { className: 'no', 'aria-label': '오늘은 그만 보기', onclick: () => { S.skip = d; save(); draw(); } }, svg('<path d="M6 6l12 12M18 6L6 18"/>')));
}
const PICS = new Map();   // 날짜 → [저장한 때, 사진]
function photoBox(d) {
  const v = S.pics[d], mine = PICS.get(d), src = v && mine?.[0] === v ? mine[1] : '', ok = isPhoto(src), wait = !!v && !ok;
  const again = () => box.replaceWith(photoBox(d)), say = t => { box.querySelector('.say').textContent = t; };
  const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    const f = pick.files[0]; pick.value = ''; if (!f) return; say('저장하는 중');
    try { const src = await photo(f, 960), v = Date.now(); await limit(() => setDoc(ref('diaryPhotos', d), { src }), 30000); PICS.set(d, [v, src]); S.pics[d] = v; save(); again(); } catch (err) { say(err.say || `저장하지 못했어요. (${why(err)})`); } } });
  const box = h('div', { className: 'photo' }, h('button', { 'aria-label': v ? '사진 바꾸기' : '사진 넣기', onclick: () => pick.click() }, ok ? h('img', { src, alt: '그날의 사진' }) : [svg('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3"/>'), h('small', {}, wait ? '불러오는 중' : '오늘의 사진'), wait ? null : h('small', {}, 'GIF도 돼요')]), pick, h('p', { className: 'say', role: 'status' }),
    v ? h('button', { className: 'no', 'aria-label': '사진 빼기', onclick: async () => { try { await limit(() => deleteDoc(ref('diaryPhotos', d))); S.pics[d] = 0; save(); again(); } catch (err) { say(`빼지 못했어요. (${why(err)})`); } } }, svg('<path d="M6 6l12 12M18 6L6 18"/>')) : null);
  if (wait) limit(() => getDoc(ref('diaryPhotos', d))).then(x => { PICS.set(d, [v, x.data()?.src || '']); if (box.isConnected && isPhoto(x.data()?.src)) again(); else say('사진을 찾지 못했어요'); }).catch(err => say(`불러오지 못했어요. (${why(err)})`));
  return box;
}
const streak = (d, i) => { let n = get(d).habit[i] ? 1 : 0, x = move(d, -1); while (get(x).habit[i]) { n++; x = move(x, -1); } return n; };
function planHabits(d) {
  if (US) return '';
  const box = h('div', { className: 'habits' });
  const paint = () => box.replaceChildren(...S.habits.flatMap((n, i) => { if (!n) return []; const on = !!get(d).habit[i], run = streak(d, i); return [h('button', { 'aria-pressed': on, style: `--p: ${COLORS[[2, 0, 4, 3, 1, 5, 6][i % 7]]}`, onclick: () => { const q = edit(d); q.habit = [...q.habit]; q.habit[i] = !on; commit(); paint(); } }, h('i', {}, on ? svg(I.ok) : null), n, run > 1 && (on || d === today()) ? h('small', {}, `${run}일째`) : null)]; }));
  paint(); return box;
}
let night = false;
const watchTime = new IntersectionObserver(l => { document.body.classList.toggle('timeSeen', l.at(-1).isIntersecting); }, { rootMargin: '-120px 0px -160px' });
function planTime(d) {
  const wrap = h('div', { className: 'timewrap' }), t = timetable(d), p = get(d), rows = [...t.children];
  rows.forEach((r, i) => { r.firstChild.textContent = (i + 6) % 24; if (i >= 19 && !night && !r.matches('.now') && ![0, 1, 2, 3, 4, 5].some(k => p.time[i * 6 + k] != null)) r.hidden = true; });
  wrap.append(t); if (rows.some(r => r.hidden) || night) wrap.append(h('button', { className: 'more', onclick: () => { night = !night; draw(); } }, night ? '새벽 접기' : '새벽 1–5시 펼치기'));
  return wrap;
}
function planPage(d) {
  const p = get(d), page = h('article', { className: 'page plan', style: `--c: ${dayColor(d)}`, 'aria-label': `${d} 일간` }), m = minutes(p), near = ddays(d).slice(0, 3); page.dataset.d = d;
  const tasks = h('div', { className: 'tasks' }), more = plusKey(() => { const l = tasks.lastElementChild?.querySelector('input'); if (!l || l.value) line(); tasks.lastElementChild.querySelector('input').focus(); }), line = () => { const i = tasks.childElementCount; if (i < ROWS) tasks.append(taskRow(page, d, i, grow)); more.hidden = i >= ROWS - 1; fit(); }, grow = i => { if (i === tasks.childElementCount - 1 && get(d).tasks[i]?.t) line(); };
  const n = Math.min(ROWS, p.tasks.findLastIndex(t => t?.t) + 1); more.hidden = n >= ROWS; for (let i = 0; i < n; i++) tasks.append(taskRow(page, d, i, grow));
  const memoAt = [0, 1, 2].filter((i, k) => !k || p.memo[i]);
  page.append(
    h('header', { className: 'top' }, h('h2', {}, WHEN(title(d) + ' ', h('b', {}, KDOW[dow(d)] + '요일')), holiday(d) ? h('small', {}, holiday(d)) : null, OFF(d) ? h('small', { className: 'offTag' }, (p => isYuri(p) ? '유리 ' : '')(seen(d.slice(0, 7))) + OFF(d)) : null), moodRow(d)),
    weatherRow(d),
    near.length ? h('div', { className: 'chips' }, near.map(x => h('button', { onclick: e => openDays(e.currentTarget, d) }, h('b', {}, x.date === d ? '오늘' : 'D-' + (num(x.date) - num(d))), ' ' + x.name))) : '',
    h('div', { className: 'line' }, commentBox(d), h('button', { className: 'dayoff', 'aria-pressed': p.off, onclick: () => flipOff(d) }, '쉬는 날')),
    carryBox(d) || '',
    h('section', { className: 'colL' }, h('h3', {}, '할 일'), tasks, more, habitHead(), planHabits(d), h('h3', {}, '기록'), h('div', { className: 'keep' }, photoBox(d), h('div', { className: 'notes' }, memoAt.map(i => h('textarea', { value: p.memo[i] || '', placeholder: '자유롭게 적어 보세요', 'aria-label': `메모 ${i + 1}`, maxLength: 400, oninput: e => { const q = edit(d); q.memo = [...q.memo]; q.memo[i] = e.target.value; save(); }, onchange: commit })))),
      d > today() ? null : purse(d, d === today() ? '오늘 쓴 돈' : '이날 쓴 돈')),
    h('section', { className: 'colR' }, h('h3', {}, '시간표', h('span', { className: 'total' + (m ? '' : ' zero') }, span(m))), planTime(d)));
  paintCats(page, d);
  return page;
}
/* 한 주 돌아보기 */
function review(first) {
  const ds = Array.from({ length: 7 }, (_, i) => move(first, i)), by = COLORS.map(() => 0); let all = 0, done = 0;
  for (const d of ds) { const p = get(d); if (!p.off) for (const v of Object.values(p.time)) if (v !== MEAL) by[v] += 10; for (const t of p.tasks) if (t?.t && t.m !== 3) { all++; if (t.m === 1) done++; } }
  const sum = by.reduce((a, b) => a + b, 0), spent = ds.reduce((a, d) => a + spentOn(d), 0), paidAll = [ds[0], ds[6]].map(d => paid(d, spent)).find(x => x !== won(spent)) || won(spent);   // 두 달에 걸친 주는 한쪽이라도 못 읽었으면 그렇게 알린다
  return h('div', { className: 'review' },
    h('div', { className: 'nums' }, [['할 일', all ? `${done} / ${all}` : '없음'], ...(US ? [] : S.habits).map((n, i) => [n, `${ds.filter(d => get(d).habit[i]).length}일`]).filter(([n]) => n), ['쓴 돈', paidAll]].map(([a, b]) => h('div', {}, h('small', {}, a), h('b', {}, b)))),
    sum ? h('div', { className: 'mixbar' }, by.map((v, i) => v ? h('i', { style: `flex-grow: ${v}; background: ${COLORS[i]}` }) : null)) : null, sum ? h('div', { className: 'mixkey' }, by.map((v, i) => v ? h('span', { style: `--p: ${COLORS[i]}` }, `${S.pens[i]} ${span(v)}`) : null)) : null,
    US ? null : h('div', { className: 'moodline', 'aria-label': '이 주의 기분' }, ds.map((d, i) => h('span', {}, get(d).mood ? moodPic(get(d).mood) : h('i', {}), KDOW[i]))));
}
function wedding() {
  const day = d => (num(today()) - num(d) + 1).toLocaleString() + '일째';
  return h('div', { className: 'wed' }, wedArt(h), h('h1', {}, '유리', h('i', {}, '♥'), '구슬'), h('p', {}, ...[['결혼 ', S.wed], ['만난 지 ', S.met]].filter(([, d]) => d).map(([n, d]) => h('span', {}, n, h('b', {}, day(d))))));
}
/* 휴무: 근무 일정표 사진을 이 기기 안에서만 읽는다. 동료 이름이 있는 사진이라 밖으로 보내지 않는다. 유리의 휴무일만 저장소(diary/shift)에 두어 두 사람이 어느 기기에서나 보고, 동료의 휴무는 올린 기기에만 남는다 */
let SH; try { SH = JSON.parse(localStorage.shift); } catch { /* 처음 */ } if (!SH?.months) SH = { months: {}, yuri: null, see: null };
const keepShift = () => { try { localStorage.shift = JSON.stringify(SH); } catch { /* 저장소에는 따로 저장한다 */ } };
const shiftRef = doc(db, 'diary', 'shift');
function takeShift(d) { for (const [M, cells] of Object.entries(d?.months || {})) { const p = SH.months[M]?.find(isYuri); if (!p || !same(p.cells, cells)) stale = true; if (p) p.cells = cells; else SH.months[M] = [{ img: null, look: null, cells }]; } }
// 이름은 글자로 읽지 않고 이름 칸의 모양으로 같은 사람을 찾는다(달마다 줄 순서가 바뀌어도 이어진다)
const samePerson = (people, look) => { if (!look) return -1; const far = people.map(p => p.look ? apart(look, p.look) : 99), best = Math.min(...far); return best < 18 && far.filter(x => x < best * 1.25 + 1).length === 1 ? far.indexOf(best) : -1; };
function seen(M) { const P = SH.months[M]; if (!P || SH.see === 'none') return null; return P[SH.see ? samePerson(P, SH.see) : P.length === 1 ? 0 : samePerson(P, SH.yuri)] || null; }
const offAt = d => seen(d.slice(0, 7))?.cells[+d.slice(8) - 1] || 0, OFF = d => ({ 1: '휴무', .5: '반차' })[offAt(d)] || '', offCls = d => ({ 1: ' offday', .5: ' offday halfday' })[offAt(d)] || '';
const isYuri = p => !p.look || !!SH.yuri && samePerson([p], SH.yuri) === 0;
const nameTag = p => h('span', { className: 'nameTag' }, p.img ? h('img', { src: p.img, alt: '' }) : null, isYuri(p) ? '유리' : null);
// 지금 누구의 휴무를 보는지(누르면 다른 사람을 고른다)와 일정표 올리기. 메인 캘린더는 머리가 좁아 'see'만 머리에, 'up'은 아래에 둔다
function offKey(M, part) {
  const P = SH.months[M], p = seen(M), mine = MYNAME === NICK.yuri; if (!P && !mine) return '';   // 일정표는 유리만 올린다
  return h('div', { className: 'offKey' }, P && part !== 'up' ? h('button', { 'aria-haspopup': 'dialog', 'aria-label': '휴무 볼 사람 고르기', onclick: e => openSee(e.currentTarget, M) }, p ? [nameTag(p), h('span', { className: 'offTag' }, `휴무 ${p.cells.filter(x => x === 1).length}일`)] : '휴무 볼 사람 고르기', svg('<path d="M6 9.500l6 6 6-6"/>')) : null,
    mine && part !== 'see' ? h('button', { className: 'up', onclick: openOff }, P ? '일정표 다시 올리기' : `${+M.slice(5)}월 일정표 올리기`) : null);
}
function openSee(b, M) {
  const P = SH.months[M], now = seen(M), set = v => () => { SH.see = v; keepShift(); $('when').hidePopover(); draw(); };
  slip(b, '휴무 볼 사람', h('h3', {}, '누구 휴무를 볼까요?'), h('div', { className: 'people' }, P.map((p, i) => h('button', { 'aria-pressed': p === now, 'aria-label': isYuri(p) ? '유리' : `${i + 1}번째 사람`, onclick: set(isYuri(p) ? null : p.look) }, nameTag(p)))), h('button', { className: 'toNow', onclick: set('none') }, '휴무 표시 끄기'));
}
// 칸 색으로 구분한다: 하늘색은 근무, 흰색·주황은 휴무, 대각선으로 반씩이면 반차
function readShift(im) {
  const k = Math.min(1, 2400 / im.width), W = Math.round(im.width * k), H = Math.round(im.height * k), cv = h('canvas', { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H);
  const D = g.getImageData(0, 0, W, H).data, at = (x, y) => (y * W + x) * 4, sum = i => D[i] + D[i + 1] + D[i + 2], mid = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  // 작게 줄인 사진은 선이 흐리다 → 검거나, 양옆보다 뚜렷이 어두우면 선으로 본다
  const dark = (i, step) => sum(i) < 270 || sum(i) < Math.min(sum(i - step), sum(i + step)) - 75;
  const lines = (n, hit) => { const out = []; for (let i = 0; i < n; i++) if (hit(i)) out.length && i - out.at(-1)[1] < 3 ? out.at(-1)[1] = i : out.push([i, i]); return out; };
  const count = (n, f) => { let c = 0; for (let i = 0; i < n; i++) if (f(i)) c++; return c; };
  const ys = lines(H, y => count(W, x => dark(at(x, y), W * 12)) > W * .6); if (ys.length < 4) return null;
  const top = ys[0][0], tall = ys.at(-1)[1] - top, xs = lines(W, x => count(tall, y => dark(at(x, top + y), 12)) > tall * .5); if (xs.length < 29) return null;
  // 오른쪽 끝부터 폭이 같은 칸이 날짜 칸
  const gap = xs.slice(1).map((x, i) => x[0] - xs[i][1]), wide1 = mid(gap); let from = gap.length; while (from && Math.abs(gap[from - 1] - wide1) <= Math.max(2, wide1 * .15)) from--;
  const n = gap.length - from; if (n < 28 || n > 31) return null;
  const share = (x0, x1, y0, y1, f) => { let c = 0, all = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = at(x, y); if (D[i] + D[i + 1] + D[i + 2] < 480) continue; all++; if (f(i)) c++; } return all ? c / all : 0; };
  const work = i => D[i] < 232 && D[i + 2] - D[i] > 6, rows = []; let first = 0;
  ys.slice(1).forEach((y, r) => {
    const y0 = ys[r][1] + 3, y1 = y[0] - 2; if (y1 - y0 < 8) return;
    const cells = Array.from({ length: n }, (_, i) => { const s = share(xs[from + i][1] + 3, xs[from + i + 1][0] - 2, y0, y1, work); return s > .8 ? 0 : s < .2 ? 1 : .5; });
    if (cells.filter(c => !c).length < 5 || cells.filter(Boolean).length < 2) return;
    first ||= y0; const x0 = xs[from - 1]?.[1] + 2 || 0, name = h('canvas', { width: xs[from][0] - x0 - 1, height: y1 - y0 + 2 }); name.getContext('2d').drawImage(cv, x0, y0 - 1, name.width, name.height, 0, 0, name.width, name.height); rows.push({ cells, name });
  });
  if (!rows.length) return null;
  // 날짜 줄의 파란 글자 = 토요일
  const sat = Array.from({ length: n }, (_, i) => count((xs[from + i + 1][0] - xs[from + i][1] - 4) * (first - top), k => { const w = xs[from + i + 1][0] - xs[from + i][1] - 4, j = at(xs[from + i][1] + 2 + k % w, top + (k / w | 0)); return D[j + 2] - D[j] > 55; }) > 4);
  const now = today(), month = [0, 1, -1, 2, -2, 3].map(x => local(new Date(+now.slice(0, 4), now.slice(5, 7) - 1 + x, 1))).find(f => lastDay(f) === n && sat.every((v, i) => v === (dow(move(f, i)) === 6)));
  return { rows, month: month?.slice(0, 7) };
}
const lastDay = f => new Date(Date.UTC(+f.slice(0, 4), +f.slice(5, 7), 0)).getUTCDate();
// 이름 칸의 모양. 다음 달 일정표에서 같은 이름을 찾는 데만 쓴다
function looks(name) { const c = h('canvas', { width: 32, height: 12 }), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(name, 0, 0, 32, 12); const D = g.getImageData(0, 0, 32, 12).data; return Array.from({ length: 384 }, (_, i) => D[i * 4]); }
const apart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
function openOff() {
  const dlg = $('set'); let M = (view === 'home' ? mon || today() : at).slice(0, 7), shot1 = null, P, who, me;
  const stored = () => structuredClone(SH.months[M] || [{ img: null, look: null, cells: [] }]), find = () => { me = P.length === 1 && !P[0].look ? 0 : samePerson(P, SH.yuri); who = me; };
  const say = h('p', { className: 'note', role: 'status' }), names = h('div', { className: 'pickName' }), box = h('div'), ok = h('button', { className: 'ok', onclick: async () => {
    const cells = Array.from({ length: lastDay(M + '-01') }, (_, i) => P[me].cells[i] || 0); ok.disabled = true;
    try { await limit(() => setDoc(shiftRef, { months: { [M]: cells } }, { merge: true })); } catch (err) { ok.disabled = false; say.textContent = `저장하지 못했어요. (${why(err)})`; return; }
    (US ? live : ledger).ping(); SH.months[M] = P.map(p => ({ ...p, cells: Array.from({ length: lastDay(M + '-01') }, (_, i) => p.cells[i] || 0) })); if (P[me].look) SH.yuri = P[me].look; SH.see = null; keepShift();
    if (view === 'home') mon = M; else at = M + '-01'; dlg.close(); draw(); } }, '저장');
  const shift = n => () => { M = local(new Date(+M.slice(0, 4), M.slice(5) - 1 + n, 1)).slice(0, 7); if (!shot1) { P = stored(); find(); } paint(); };
  const paint = () => {
    const f = M + '-01', n = lastDay(f), p = P[who], v = p ? p.cells.slice(0, n).filter(Boolean) : [], full = v.filter(x => x === 1).length; ok.disabled = me < 0;
    names.replaceChildren(...(P.length > 1 ? [h('p', {}, me < 0 ? '유리 이름을 골라 주세요' : '이름을 누르면 그 사람 휴무가 보여요. 동료 휴무는 이 기기에서만 보여요.'), h('div', { className: 'people' }, P.map((x, i) => h('button', { 'aria-pressed': i === who, 'aria-label': `${i + 1}번째 이름`, onclick: () => { who = i; if (me < 0) me = i; paint(); } }, h('span', { className: 'nameTag' }, h('img', { src: x.img, alt: '' }), i === me ? '유리' : null)))), who !== me ? h('button', { className: 'isMe', onclick: () => { me = who; paint(); } }, '이 사람이 유리예요') : ''] : []));
    box.replaceChildren(h('div', { className: 'calTop' }, h('h3', {}, `${M.slice(0, 4)}년 ${+M.slice(5)}월`), h('button', { 'aria-label': '앞 달', onclick: shift(-1) }, svg(I.left)), h('button', { 'aria-label': '뒷 달', onclick: shift(1) }, svg(I.right))),
      h('div', { className: 'offGrid' }, [...KDOW].map(k => h('span', {}, k)), Array.from({ length: dow(f) }, () => h('i')), Array.from({ length: n }, (_, i) => { const x = p?.cells[i]; return h('button', { disabled: !p, className: x ? x === 1 ? 'on' : 'half' : '', 'aria-label': `${i + 1}일 ${x ? x === 1 ? '휴무' : '반차' : '근무'}`, onclick: () => { p.cells[i] = !x ? 1 : x === 1 ? .5 : 0; paint(); box.querySelectorAll('.offGrid button')[i].focus(); } }, String(i + 1)); })),
      h('p', { className: 'note' }, p ? `휴무 ${full}일${v.length > full ? `, 반차 ${v.length - full}일` : ''}. 날짜를 누르면 휴무, 반차, 근무 순서로 바뀌어요.` : ''));
  };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    const f = file.files[0]; file.value = ''; if (!f) return; say.textContent = '일정표 읽는 중...'; shot1 = null;
    try { const im = await createImageBitmap(f); shot1 = readShift(im); im.close(); } catch { /* 아래에서 안내 */ }
    if (!shot1) { say.textContent = '표를 읽지 못했어요. 표 전체가 반듯하게 나온 원본 사진을 고르거나, 아래에서 날짜를 직접 눌러 주세요.'; P = stored(); }
    else { if (shot1.month) M = shot1.month; say.textContent = shot1.month ? '' : '몇 월인지 읽지 못했어요. 아래에서 달을 맞춰 주세요.'; P = shot1.rows.map(r => ({ img: r.name.toDataURL(), look: looks(r.name), cells: r.cells })); }
    find(); paint(); } });
  P = stored(); find(); paint(); dlg.replaceChildren(h('h2', {}, '휴무 일정표'), h('label', { className: 'file' }, '일정표 사진 고르기', file), say, names, box, foot(() => dlg.close(), ok)); if (!dlg.open) dlg.showModal();
}
/* 쓴 돈: 내 다이어리는 여기에만 적고, 공용은 공동 가계부의 지출을 날짜별로 읽어 온다(적는 칸 없음) */
let older = {}, got = {};   // 다시 읽는 동안에는 앞서 읽은 값(older)을 보인다. 달 → { ok, bad, days: 날짜 → 그날의 지출 }
function spent(M) {
  if (got[M]) return got[M].days;
  const g = got[M] = { days: {}, ...older[M] }, done = k => { if (g[k]) return; g[k] = true; stale = true; catchUp(); };
  limit(() => getDocs(query(collection(db, 'expenses'), where('date', '>=', M + '-01'), where('date', '<=', M + '-31')))).then(s => { const old = g.days; g.days = {}; for (const e of only(s.docs.map(d => d.data()).filter(e => !e.was), 'out')) (g.days[e.date] ??= []).push({ t: e.store, n: e.total }); if (!same(old, g.days)) g.ok = false; done('ok'); }).catch(() => done('bad'));
  return g.days;
}
const spendOf = d => (US ? spent(d.slice(0, 7))[d] : get(d).spend) || [];
const spentOn = d => spendOf(d).reduce((s, x) => s + x.n, 0), spentMonth = m => Object.keys(US ? spent(m) : S.days).reduce((s, d) => s + (d.startsWith(m) ? spentOn(d) : 0), 0);
// 가계부를 아직 못 읽었으면 0원 대신 말줄임표
const paid = (d, n) => { const g = US && (spent(d.slice(0, 7)), got[d.slice(0, 7)]); return g && !g.ok ? (g.bad ? '못 읽음' : '…') : won(n); };
// 그날과 그달 쓴 돈을 나란히. 내 다이어리에서는 여기를 눌러 적는다
const purse = (d, name) => h('button', { className: 'purse', 'aria-haspopup': 'dialog', onclick: e => openSpend(e.currentTarget, d) }, [[name, spentOn(d)], [d.slice(0, 7) === today().slice(0, 7) ? '이번 달 쓴 돈' : `${+d.slice(5, 7)}월 쓴 돈`, spentMonth(d.slice(0, 7))]].map(([n, v]) => h('span', {}, h('small', {}, n), h('b', {}, paid(d, v)))), US ? null : svg('<path d="M12 5v14M5 12h14"/>'));
function openSpend(b, d) {
  if (US) return slip(b, '쓴 돈', h('h3', {}, `${title(d)} 쓴 돈`), ...(spendOf(d).length ? spendOf(d).map(x => h('div', { className: 'habitRow' }, h('span', {}, x.t || '쓴 돈'), h('b', {}, won(x.n)))) : [h('p', {}, '캐시북에 적은 지출이 없어요')]));
  const list = h('div'), what = h('input', { placeholder: '어디에', maxLength: 20, 'aria-label': '쓴 곳' }), much = h('input', { placeholder: '금액', inputMode: 'numeric', maxLength: 11, 'aria-label': '금액' });
  const set = f => { const q = edit(d); q.spend = f([...(q.spend || [])]); commit(); draw(); paint(); };
  const paint = () => list.replaceChildren(...(get(d).spend || []).map((x, i) => h('div', { className: 'habitRow' }, h('span', {}, x.t || '쓴 돈'), h('b', {}, won(x.n)), h('button', { 'aria-label': `${x.t || '쓴 돈'} 지우기`, onclick: () => set(l => l.filter((_, k) => k !== i)) }, svg('<path d="M6 6l12 12M18 6L6 18"/>')))));
  much.oninput = () => { const n = much.value.replace(/\D/g, '').slice(0, 9); much.value = n ? (+n).toLocaleString() : ''; };
  const form = h('form', { className: 'spendForm', onsubmit: e => { e.preventDefault(); const n = +much.value.replace(/\D/g, ''); if (!n) return much.focus(); set(l => [...l, { t: what.value.trim(), n }]); what.value = much.value = ''; what.focus(); } }, what, much, h('button', {}, '적기'));
  paint(); slip(b, '쓴 돈 적기', h('h3', {}, `${title(d)} 쓴 돈`), list, form, foot(hide, () => { const n = +much.value.replace(/\D/g, ''); if (n) set(l => [...l, { t: what.value.trim(), n }]); else if (what.value.trim()) return much.focus(); hide(); }));
}
/* 날씨: 종이 위에 펜으로 그린 하늘. 해 뜨고 지는 시각은 날짜와 지역으로 계산한다 */
function sunOf(d) {
  const [lat, lon] = PLACES[S.place] || PLACES.서울, n = num(d) - num(d.slice(0, 4) + '-01-01') + 1, R = Math.PI / 180, B = 2 * Math.PI * (n - 81) / 364, dec = 23.45 * Math.sin(B) * R, eq = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const half = Math.acos((Math.sin(-.833 * R) - Math.sin(lat * R) * Math.sin(dec)) / (Math.cos(lat * R) * Math.cos(dec))) / R * 4, noon = 720 + (135 - lon) * 4 - eq; return [Math.round(noon - half), Math.round(noon + half)];
}
function forecast(d) {
  const w = S.weather[d], now = d === today(), [rise, set] = sunOf(d), m = now ? mins() : 750, sunny = m >= rise && m <= set;
  // 예보: 지금부터 세 시간 간격의 기온과 비 올 확률
  const t0 = local(new Date()) + 'T' + pad(new Date().getHours()), list = now ? (S.hours || []).filter(x => x.t >= t0).filter((x, i) => i % 3 === 0).slice(0, 5) : [], lo = Math.min(...list.map(x => x.c)), hi = Math.max(...list.map(x => x.c)), Y = x => 28 + 26 * (hi - x.c) / Math.max(4, hi - lo);
  const line = svg(`<path d="${list.map((x, i) => i ? `C${i * 40} ${Y(list[i - 1])} ${i * 40} ${Y(x)} ${i * 40 + 20} ${Y(x)}` : `M20 ${Y(x)}`).join('')}"/>`); line.setAttribute('viewBox', '0 0 200 64'); line.setAttribute('preserveAspectRatio', 'none');
  const hours = list.length === 5 ? h('div', { className: 'hours' }, line, list.map((x, i) => { const at = i ? +x.t.slice(11, 13) + '시' : '지금', wetAt = x.code >= 51; return h('div', { role: 'img', 'aria-label': `${at} ${x.c}°, ${sky(x.code)[0]}, 비·눈 ${x.pop}%` }, h('b', { style: `top: ${Y(x) - 25}px` }, x.c + '°'), h('i', { className: wetAt ? 'wet' : '', style: `top: ${Y(x)}px` }), h('span', {}, at), h('small', { className: x.pop >= 30 ? 'lo' : '' }, x.pop + '%')); })) : null;
  const said = w ? [svg(w.code === 0 && !sunny ? '<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z"/>' : sky(w.code)[1]), h('b', {}, `${now && w.now != null ? w.now : w.max}°`), h('strong', {}, sky(w.code)[0]), h('p', {}, `${S.place}, `, h('span', { className: 'lo' }, w.min + '°'), ' / ', h('span', { className: 'hi' }, w.max + '°')), w.pop == null ? null : h('p', {}, `비·눈 ${w.pop}%`)] : h('p', { className: 'nosky' }, d < today() ? '날씨 기록이 없는 날이에요' : num(d) - num(today()) > 15 ? '아직 예보가 없어요' : weatherNote);
  const next = d < today() ? [] : [1, 2, 3, 4, 5].map(n => move(d, n)).filter(x => S.weather[x]);
  const more = next.length || hours, info = [h('span', { className: 'said' }, said), more ? svg('<path d="M6 9.500l6 6 6-6"/>') : null];
  const week = () => h('div', { className: 'ahead' }, next.map(x => { const v = S.weather[x]; return h('button', { 'aria-label': `${title(x)} ${sky(v.code)[0]}, ${v.min}°에서 ${v.max}°`, onclick: () => { $('when').hidePopover(); open(x); } }, h('span', {}, move(d, 1) === x && now ? '내일' : KDOW[dow(x)]), svg(sky(v.code)[1]), h('span', {}, h('span', { className: 'lo' }, v.min + '°'), ' / ', h('span', { className: 'hi' }, v.max + '°'))); }));
  return more ? h('button', { className: 'saidBtn', 'aria-haspopup': 'dialog', title: '예보 보기', onclick: e => slip(e.currentTarget, '예보', h('h3', {}, `${S.place} 날씨`), hours || '', next.length ? week() : '') }, info) : h('div', { className: 'saidBtn' }, info);
}
// 날씨나 섬 설정이 바뀌면 메인에서 그 부분만 다시 그린다
const homeNow = () => { const old = book.querySelector('.mine .saidBtn'); old?.replaceWith(forecast(today())); const stage = book.querySelector('.stage'); if (stage) { stage.querySelector('.isle, .islePic')?.remove(); stage.append(isleNow() || ''); } fit(); };
// 섬에 오늘의 습관·할 일·날씨를 넘긴다
const ISLE = US ? null : makeIsle(h);
function isleNow() {
  if (S.isle?.scene === 'photo' && S.islePic) return h('img', { className: 'islePic', src: S.islePic, alt: '메인 그림' });
  if (!ISLE) return null;
  const d = today();
  return ISLE.set({ mood: get(d).mood || 0, season: S.isle?.season ?? Math.floor((+d.slice(5, 7) + 9) % 12 / 3), scene: ['camp', 'beach'].includes(S.isle?.scene) ? S.isle.scene : 'home' });
}
const moodNow = () => { if (book.querySelector('.stage')) isleNow(); };
// 설정: 섬의 장소와 계절. 고르면 바로 저장한다. 미리보기는 멈춘 그림이다(아이폰에서는 캔버스를 창 안으로 옮기면 비어 보인다)
function isleSet() {
  const box = h('div', { className: 'isleView' }), say = h('p', { className: 'note', role: 'status' }), pick = h('div', { className: 'pickRow', role: 'group', 'aria-label': '섬 장소' });
  const set = o => { S.isle = { ...S.isle, ...o }; save(); paint(); };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => { const f = file.files[0]; file.value = ''; if (!f) return; try { const src = await photo(f, 1100); await limit(() => setDoc(ref('diaryPhotos', 'isle'), { src }), 30000); S.islePic = src; say.textContent = ''; set({ scene: 'photo', pic: Date.now() }); } catch (err) { say.textContent = err.say || `저장하지 못했어요. (${why(err)})`; } } });
  const season = h('select', { 'aria-label': '섬 계절', onchange: () => set({ season: season.value === '' ? null : +season.value }) }, [['', '계절은 달에 맞춰 자동'], ['0', '봄'], ['1', '여름'], ['2', '가을'], ['3', '겨울']].map(([v, n]) => h('option', { value: v }, n))); season.value = S.isle?.season == null ? '' : String(S.isle.season);
  const paint = () => { const now = S.isle?.scene || 'home'; const pic = isleNow(); box.replaceChildren(pic === ISLE?.cv && pic ? h('img', { src: ISLE.shot(352, 210), alt: '메인 그림' }) : pic || ''); season.hidden = now === 'photo';
    pick.replaceChildren(...[['home', '우리 집'], ['camp', '캠핑장'], ['beach', '바닷가'], ['photo', S.islePic ? '내 사진' : '사진 넣기']].map(([v, n]) => h('button', { 'aria-pressed': v === now, onclick: () => v === 'photo' && (!S.islePic || now === 'photo') ? file.click() : set({ scene: v }) }, n))); };
  paint(); return [h('h2', {}, '메인 그림'), box, pick, season, say, file];
}
$('set').addEventListener('close', () => { if (view === 'home') homeNow(); });
/* 캘린더 */
let mon = '';
const mins = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
function calendar(pick = open, sel = '') {
  mon ||= today().slice(0, 7); const first = mon + '-01', n = new Date(Date.UTC(+mon.slice(0, 4), +mon.slice(5), 0)).getUTCDate(), shift = k => () => { mon = local(new Date(+mon.slice(0, 4), mon.slice(5) - 1 + k, 1)).slice(0, 7); box.replaceWith(calendar(pick, sel)); };
  const marks = marksOf(mon);
  const box = h('section', { className: 'cal' }, h('div', { className: 'calTop' }, h('h3', {}, `${mon.slice(0, 4)}년 ${+mon.slice(5)}월`), offKey(mon, 'see'), h('button', { 'aria-label': '이전 달', onclick: shift(-1) }, svg(I.left)), h('button', { 'aria-label': '다음 달', onclick: shift(1) }, svg(I.right))),
    h('div', { className: 'grid' }, [...KDOW].map(k => h('span', {}, k)), Array.from({ length: dow(first) }, () => h('i')), Array.from({ length: n }, (_, i) => {
      const d = move(first, i), p = get(d), red = holiday(d), mark = [...(marks[d] || []).map(x => x.name), red].filter(Boolean).join(', '), left = p.tasks.filter(t => t?.t && (!t.m || t.m === 2)).length, some = left && d >= today();
      return h('button', { className: (d === today() ? 'today ' : '') + (red || !dow(d) ? 'red ' : dow(d) === 6 ? 'sat ' : '') + offCls(d), 'aria-label': [title(d), mark, OFF(d), !US && p.mood && `기분 ${MOODS[p.mood - 1]}`, some && `할 일 ${left}개`].filter(Boolean).join(', '), 'aria-current': d === sel ? 'date' : 'false', onclick: () => pick(d) }, h('b', {}, String(i + 1)), !US && p.mood ? moodPic(p.mood) : null, some ? h('em', {}) : null, mark ? h('small', { className: 'marks' }, (marks[d] || []).map(markTag), red ? h('span', { className: 'mark1' }, red) : null) : h('small', {}, p.off ? 'DAY OFF' : p.comment));
    })), offKey(mon, 'up'));
  return box;
}
// 날짜를 누르면 열리는 작은 달력
const WHEN = (text, kids = []) => h('button', { className: 'whenBtn', 'aria-haspopup': 'dialog', title: '날짜 고르기', onclick: e => openWhen(e.currentTarget) }, text, kids, svg('<path d="M6 9.500l6 6 6-6"/>'));
function jump(d) {
  $('when').hidePopover(); if (view === 'home') return open(d);
  const side = x => wide() ? num(x) - num(x) % 2 : num(x), turn = view === 'day' ? Math.sign(side(d) - side(at)) : 0; at = d; scrollTo(0, 0); draw(turn);
}
function openWhen(b) {
  const cur = view === 'home' ? today() : b.closest('[data-d]')?.dataset.d || at, now = h('button', { className: 'toNow', onclick: () => jump(today()) }, '오늘로 가기'); mon = cur.slice(0, 7);
  slip(b, '날짜 고르기', calendar(jump, cur), now);
}
// 창 맨 아래의 닫기/저장. 고칠 것이 없는 창은 닫기만
const hide = () => $('when').hidePopover();
const foot = (close, save) => h('div', { className: 'foot' }, h('button', { type: 'button', onclick: close }, '닫기'), typeof save === 'function' ? h('button', { type: 'button', className: 'ok', onclick: save }, '저장') : save);
// 창이 떠 있는 동안 뒤 화면이 손가락을 따라 움직이지 않게 한다(아이폰은 CSS만으로는 끝에서 튕긴다)
document.addEventListener('touchmove', e => { const p = [...document.querySelectorAll('[popover]:popover-open, dialog[open]:not(.bigPics)')].at(-1); if (p && !(p.contains(e.target) && p.scrollHeight > p.clientHeight)) e.preventDefault(); }, { passive: false });
// 누른 버튼 바로 아래에 뜨는 작은 종이
function slip(b, label, ...kids) {
  const box = $('when'), spot = b.getBoundingClientRect(); box.setAttribute('aria-label', label); box.replaceChildren(...kids, kids.at(-1)?.className === 'foot' ? '' : foot(hide)); // 내용이 늘어나도 화면 밖으로 나가지 않게 자리를 다시 잡는다
  const seat = new ResizeObserver(() => { box.style.left = Math.max(12, Math.min(spot.left, document.documentElement.clientWidth - box.offsetWidth - 12)) + 'px'; box.style.top = Math.max(8, Math.min(spot.bottom + 8, innerHeight - box.offsetHeight - 8)) + 'px'; });
  box.ontoggle = e => { if (e.newState === 'closed') { mon = ''; seat.disconnect(); } };
  box.showPopover(); seat.observe(box, { box: 'border-box' });
}
// 습관 고치기. 기록은 순서로 저장되므로 지운 자리는 비워 두고 새 습관은 맨 뒤에 붙인다
// 다가오는 기념일을 크게 보여 준다. 공용은 캐시북의 기념일(days)을 읽기만 하고, 고치는 것은 캐시북 설정에서 한다. 내 다이어리의 디데이는 여기 설정에서 고친다
const REPEAT = { year: '매년', month: '매달', 100: '100일마다', once: '' };
// now: 보고 있는 날. 거기에 적힌 D-며칠과 같은 숫자가 나와야 한다
function openDays(b, now = today()) {
  const list = (US ? days.map(a => ({ name: a.name, date: nextDay(a, now)?.date, how: REPEAT[a.repeat] })) : S.ddays).filter(x => x.name && x.date >= now).sort((x, y) => (x.date < y.date ? -1 : 1));
  slip(b, '다가오는 기념일', h('h3', {}, '다가오는 기념일', now === today() ? null : h('small', {}, ` ${title(now)} 기준`)), h('div', {}, list.length ? list.map(x => h('div', { className: 'dayRow' }, h('span', {}, x.name, h('small', {}, [`${x.date.slice(0, 4)}년 ${title(x.date)} ${KDOW[dow(x.date)]}요일`, x.how].filter(Boolean).join(' · '))), h('b', {}, x.date === now ? '오늘' : 'D-' + (num(x.date) - num(now))))) : h('p', {}, '다가오는 기념일이 없어요')),
    US ? '' : h('button', { className: 'toNow', onclick: () => { hide(); openSet(); } }, '고치기'));
}
// 할 일 앞의 분류와 뒤의 했음 표시는 누르면 목록에서 바로 고른다
const pickOne = (b, label, list, now, set) => slip(b, label, h('div', { className: 'catList' }, list.map(([pic, n], i) => h('button', { 'aria-pressed': i === now, onclick: () => { $('when').hidePopover(); if (i !== now) set(i); } }, pic, n))));
const pickCat = (b, now, set) => pickOne(b, '분류 고르기', S.pens.map((n, i) => [h('i', { style: `background: ${COLORS[i]}` }), n]), now, set);
const pickMark = (b, now, set) => pickOne(b, '했는지 고르기', SAID.map((n, i) => [h('i', { className: 'markBox' }, i ? svg(MARK[i]) : null), n]), now, set);
// 프로필 메뉴의 추억: 공용 다이어리의 추억 탭으로 간다. 내 다이어리에서는 공용으로 바꿔 새로 연다
const goMems = () => { if (US) { $('me').hidePopover(); view = 'mem'; memOn = null; draw(); scrollTo(0, 0); } else { sessionStorage.goMems = '1'; toBook('us'); } };
const openPens = b => { const list = S.pens.map((n, i) => h('input', { value: n, maxLength: 12, 'aria-label': `펜 ${i + 1}` }));
  slip(b, '펜 이름', h('h3', {}, '펜 이름'), ...list.map((x, i) => h('label', { className: 'habitRow penRow' }, penPic(COLORS[i]), x)), foot(hide, () => { S.pens = list.map((x, i) => x.value.trim() || S.pens[i]); hide(); save(); draw(); })); };
const habitHead = () => US ? '' : h('h3', { className: 'habitHead' }, '습관', h('button', { 'aria-haspopup': 'dialog', onclick: e => openHabits(e.currentTarget) }, S.habits.some(Boolean) ? '고치기' : '+ 더하기'));
function openHabits(b) {
  const first = [...S.habits];
  const keep = () => { save(); book.querySelectorAll('.page:not(.leafpage) .habits').forEach(x => x.replaceWith(planHabits(x.closest('[data-d]')?.dataset.d || today()))); moodNow(); fit(); };
  const row = i => { const name = S.habits[i], line = h('div', { className: 'habitRow' }), input = h('input', { value: name, maxLength: 12, 'aria-label': '습관 이름', onchange: () => { S.habits[i] = input.value = input.value.trim() || S.habits[i]; keep(); }, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) input.blur(); } });
    line.append(input, h('button', { 'aria-label': `${name} 지우기`, onclick: () => { const was = S.habits[i]; S.habits[i] = ''; keep(); full(); line.replaceChildren(h('button', { className: 'undoRow', onclick: () => { S.habits[i] = was; keep(); full(); line.replaceWith(row(i)); } }, `'${was}' 되돌리기`)); } }, svg('<path d="M6 6l12 12M18 6L6 18"/>'))); return line; };
  const list = h('div', {}, S.habits.map((n, i) => n ? row(i) : null)), full = () => { more.hidden = S.habits.filter(Boolean).length >= 8; };
  const put = () => { const v = more.value.trim(); more.value = ''; if (!v) return; S.habits.push(v); keep(); list.append(row(S.habits.length - 1)); full(); };
  const more = h('input', { className: 'more', placeholder: '+ 새 습관', maxLength: 12, 'aria-label': '새 습관', onchange: put, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) put(); } });
  slip(b, '습관 고치기', h('h3', {}, '습관'), list, more, foot(() => { S.habits = first; keep(); hide(); }, () => { put(); hide(); })); full();
}
const drawCal = () => book.querySelectorAll('.page:not(.leafpage) .cal').forEach(c => c.replaceWith(calendar()));
// 글을 적다가 다른 곳을 누르면 저장이 클릭보다 먼저 일어난다. 그 사이 화면을 다시 그리면 클릭이 사라지므로 손을 뗀 뒤에 그린다
let held = false, due = false;
const settle = () => { if (held) { due = true; return; } setTimeout(() => { if (held) { due = true; return; } drawCal(); fit(); }, 30); };
addEventListener('pointerdown', () => { held = true; }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { held = false; if (due) { due = false; settle(); } }, true);
/* 메인: 오늘 한 장. PC는 펼친 두 쪽 */
const toBook = v => { localStorage.diaryBook = v; leave(() => location.reload()); };
const bookPick = () => h('div', { className: 'books', role: 'group', 'aria-label': '다이어리 고르기' }, [['', '내 다이어리'], ['us', '공용 다이어리']].map(([v, n]) => h('button', { 'aria-pressed': US === !!v, onclick: () => { if (US !== !!v) toBook(v); } }, n)));
// 노션 "우리, 함께한 시간들". 공용 다이어리에만 나온다. 노션 키는 봇에만 있고, 봇이 로그인한 두 사람에게만 읽어 준다
let memOn = null, memTop = 0, memPick = ['', '', ''], mems = null, memWait = false;
const askMems = async (id, small) => { const r = await fetch(`${BOT}/memories`, { method: 'POST', body: await auth.currentUser.getIdToken() + (id ? '\n' + id + (small ? '\n1' : '') : ''), signal: AbortSignal.timeout(40000) }); if (!r.ok) throw Error(r.status); return r.json(); };
// 목록은 제목·날짜만 받고, 글과 사진은 화면에 보이는 것부터 하나씩 받는다. 한꺼번에 세 개까지(노션이 1초에 3번쯤만 받아 준다)
const line = []; let going = 0;
const nextMem = () => { while (going < 3 && line.length) { const [m, ok, no] = line.shift(); going++; askMems(m.id, !m.s).then(x => { Object.assign(m, x, { full: Date.now() }); ok(m); }, no).finally(() => { going--; nextMem(); }); } };
// 노션 사진 주소는 1시간만 유효하다 → 50분이 지난 것은 다시 받는다
const fillMem = m => (Date.now() - (m.full || 0) < 3e6 ? Promise.resolve(m) : m.ask ??= new Promise((ok, no) => { line.push([m, ok, no]); nextMem(); }).finally(() => { m.ask = null; }));
// 목록·글·작은 사진은 이 기기에 남겨 다음에 바로 보여 준다. 노션에서 고친 시각(e)이 그대로면 다시 받지 않는다. 큰 사진은 주소가 1시간짜리라 남기지 않고 장수(n)만 둔다
const shelf = async f => { try { return await f(await caches.open('mems')); } catch { return null; } };   // 못 쓰면 늘 노션에서 받는다
const taken = key => shelf(async c => (await c.match('/mems/' + key))?.json());
const keep = (key, x) => { const s = JSON.stringify(x); return first ? null : shelf(c => c.put('/mems/' + key, new Response(s))); };   // first: 로그아웃하는 중에는 남기지 않는다
async function cardMem(m) {
  const old = await taken(m.id);
  if (old && old.e === m.e) return Object.assign(m, old, { done: true });
  await fillMem(m);
  // 고친 시각은 분 단위라, 방금 고친 글은 더 고쳐도 시각이 같을 수 있다 → 10분이 지난 것만 남긴다. 작은 사진을 못 만든 글도 다음에 다시 받는다
  if (m.e && Date.now() - Date.parse(m.e) > 6e5 && (m.s || !m.v && !m.g.length)) { m.done = true; keep(m.id, { e: m.e, x: m.x, s: m.s, n: m.g.length }); }
  return m;
}
// 못 받은 카드는 8초 뒤에도 화면에 있으면 다시 받는다
const seeMem = new IntersectionObserver(l => { for (const x of l) if (x.isIntersecting) { seeMem.unobserve(x.target); cardMem(x.target.mem).then(m => { if (x.target.isConnected) x.target.replaceWith(snapCard(m)); }).catch(() => setTimeout(() => { if (x.target.isConnected) seeMem.observe(x.target); }, 8000)); } }, { rootMargin: '200px' });
async function loadMems(again) {
  if (!US || memWait || mems && !again) return;
  memWait = true;
  if (!mems && (mems = await taken('list'))) showMems();
  const sum = l => JSON.stringify(l?.map(m => [m.id, m.e, m.d, m.t, m.c, m.p, m.r])), was = sum(mems);
  try {
    const had = new Map(mems?.map(m => [m.id, m])), { list } = await askMems();
    keep('list', list);
    mems = list.map(m => had.get(m.id)?.e === m.e ? Object.assign(had.get(m.id), m) : m);   // 안 바뀐 글은 받아 둔 것을 이어 쓴다
    shelf(async c => { const ids = new Set(['list', ...list.map(m => m.id)]); for (const k of await c.keys()) if (!ids.has(k.url.split('/').pop())) c.delete(k); });   // 노션에서 지운 글
  } catch { mems ??= []; mems.bad = !mems.length; }
  memWait = false;
  if (again || sum(mems) !== was || !mems.length) showMems();
}
function showMems() {
  if (view === 'mem' && !memOn && !document.activeElement?.matches('input, select')) draw(); else if (view === 'home') { const old = book.querySelector('.snaps'); old?.replaceWith(snaps()); fit(); }
}
// 노션 사진 주소는 1시간만 유효하다. 못 불러오면 사진 자리 그림을 둔다
const shotPic = (u, alt = '') => { const none = () => h('span', { className: 'noPic', title: '사진' }, svg('<path d="M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4"/><circle cx="15.500" cy="9" r="1.500"/>')); return /^https:\/\//.test(u || '') || isPhoto(u) ? h('img', { src: u, alt, loading: 'lazy', referrerPolicy: 'no-referrer', onerror: e => e.currentTarget.replaceWith(none()) }) : none(); };
// 사진 크게 보기: 옆으로 넘긴다
function showPics(m, at) {
  const row = h('div', { className: 'bigRow' }, m.g.map((u, i) => h('figure', {}, shotPic(u, `${m.t} 사진 ${i + 1}`)))), num1 = h('span', {}), side = n => () => row.scrollBy({ left: n * row.clientWidth, behavior: 'smooth' });
  const box = h('dialog', { className: 'bigPics', 'aria-label': m.t, onclose: () => box.remove(), onclick: e => { if (e.target === box) box.close(); }, onkeydown: e => { if (e.key === 'ArrowLeft') side(-1)(); if (e.key === 'ArrowRight') side(1)(); } }, h('header', {}, h('strong', {}, m.t), num1, h('button', { 'aria-label': '닫기', onclick: () => box.close() }, svg('<path d="M6 6l12 12M18 6L6 18"/>'))), row, h('button', { className: 'prev', 'aria-label': '앞 사진', onclick: side(-1) }, svg(I.left)), h('button', { className: 'next', 'aria-label': '다음 사진', onclick: side(1) }, svg(I.right)));
  const count = () => { num1.textContent = `${Math.round(row.scrollLeft / row.clientWidth) + 1} / ${m.g.length}`; }; row.onscroll = count;
  document.body.append(box); box.showModal(); row.scrollLeft = at * row.clientWidth; count();
}
// 작은 사진이 오기 전에는 빈 자리만 둔다(큰 커버를 먼저 받으면 느리다)
const snapCard = m => {
  const e = h('button', { className: 'snap', onclick: () => { memTop = view === 'mem' ? scrollY : 0; view = 'mem'; memOn = m; draw(); scrollTo(0, 0); } }, shotPic(m.s || m.full && (m.v || m.g?.[0])), h('b', {}, m.t), h('small', {}, `${+m.d.slice(5, 7)}월 ${+m.d.slice(8)}일`, m.g?.length || m.n ? h('span', {}, `사진 ${m.g?.length || m.n}장`) : null));
  if (!m.done && Date.now() - (m.full || 0) > 3e6) { e.mem = m; seeMem.observe(e); } return e;
};
// 공용 메인: 최근 추억을 골라 바로 연다. PC는 넷, 휴대폰은 여덟을 옆으로 넘긴다
const snaps = () => { loadMems(); return h('section', { className: 'snaps', 'aria-label': '우리, 함께한 시간들' }, h('div', { className: 'snapHead' }, h('h3', {}, '우리, 함께한 시간들'), h('button', { onclick: () => { view = 'mem'; memOn = null; draw(); scrollTo(0, 0); } }, '모두 보기')), mems?.length ? h('div', { className: 'snapRow' }, mems.slice(0, 8).map(snapCard)) : h('p', { className: 'note' }, memNote())); };
const memNote = () => (!mems ? '노션에서 불러오는 중...' : mems.bad ? '노션 기록을 불러오지 못했어요. 메뉴의 새로고침을 눌러 주세요.' : '아직 기록이 없어요. 노션에 올리면 여기에 나와요');
// 글 속 주소는 아이콘 버튼으로 보인다(지도는 핀, 나머지는 사슬)
const linkKey = u => { const map = /map|place/.test(u), name = map ? '지도에서 보기' : '링크 열기'; return h('a', { className: 'linkKey', href: u, target: '_blank', rel: 'noopener noreferrer', title: name, 'aria-label': name }, svg(map ? '<path d="M12 21.500c4.500-4.800 7-8.300 7-11.700a7 7 0 0 0-14 0c0 3.400 2.500 6.900 7 11.700z"/><circle cx="12" cy="9.800" r="2.500"/>' : '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.300 1.300M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.300-1.300"/>')); };
// 할 일 더하기: 누르면 빈 줄이 생기고 바로 적는다. 엔터를 치면 다음 줄이 이어진다
const plusKey = onclick => h('button', { className: 'plusKey', onclick }, svg('<path d="M12 5v14M5 12h14"/>'), '할 일 추가');
// 메인에서 적힌 할 일의 글 고치기. 비우면 그대로 둔다(지우기는 X)
function reword(b, d, i, paint) {
  let over = false; const was = get(d).tasks[i].t, input = h('input', { value: was, 'aria-label': '할 일 고치기', maxLength: 60, enterKeyHint: 'done', onblur: () => done(), onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) done(); if (e.key === 'Escape') { input.value = was; done(); } } });
  const done = () => { if (over) return; over = true; const t = input.value.trim(); if (t && t !== was) { edit(d).tasks[i].t = t; commit(); } if (held) addEventListener('pointerup', () => setTimeout(paint), { once: true }); else paint(); };
  b.replaceWith(input); input.focus();
}
function draftRow(list, d, paint) {
  const old = list.querySelector('.draft input'); if (old) return old.focus();
  let over = false; const input = h('input', { 'aria-label': '새 할 일', maxLength: 60, enterKeyHint: 'next', onblur: () => done(false), onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) done(true); if (e.key === 'Escape') { input.value = ''; done(false); } } });
  const row = h('div', { className: 'draft' }, h('i'), input, h('button', { className: 'drop', title: '지우기', 'aria-label': '적던 줄 지우기', onpointerdown: e => e.preventDefault(), onclick: () => { input.value = ''; done(false); } }, svg('<path d="M6 6l12 12M18 6L6 18"/>')));
  // 적은 것은 바로 저장하고, 줄 정리는 손을 뗀 뒤에 한다(먼저 치우면 화면이 밀려 누른 것이 빗나간다)
  const done = more => { if (over) return; over = true; const t = input.value.trim(), ok = !t || push(edit(d), t, 5); if (t && ok) commit(); const tidy = () => { row.remove(); if (!ok) return tell(list); if (!t) return; paint(); if (more) draftRow(list, d, paint); }; if (held) addEventListener('pointerup', () => setTimeout(tidy), { once: true }); else tidy(); };
  if (get(d).tasks.filter(t => t?.t).length >= ROWS) return tell(list);
  list.append(row); input.focus();
}
const tell = list => { list.querySelector('.note') || list.append(h('p', { className: 'note', role: 'status' }, `하루에 ${ROWS}개까지 적을 수 있어요`)); };
// 추억 탭: 즉석 사진을 붙인 앨범. 누르면 그 기록 하나를 펼친다
function memSheet() {
  loadMems(); const all = mems || [];
  if (memOn) {
    const m = memOn; if (Date.now() - (m.full || 0) > 3e6 && !m.bad) fillMem(m).then(() => { if (memOn === m) draw(); }).catch(() => { m.bad = true; if (memOn === m) draw(); });
    const back = () => { memOn = null; draw(); scrollTo(0, memTop); };
    return h('section', { className: 'sheet mems' }, h('button', { className: 'memBack', onclick: back }, svg(I.left), '목록'), h('div', { className: 'memTitle' }, h('h1', {}, m.t), /^https:\/\//.test(m.u) ? h('a', { className: 'toNotion', href: m.u, target: '_blank', rel: 'noopener noreferrer', title: '노션에서 열기', 'aria-label': '노션에서 열기' }, svg('<path d="M3.500 5.200 15.800 4l4.700 3.200v12.300L8 20.500l-4.500-4z"/><path d="M3.500 5.200 8 8.200l12.500-1M8 8.200v12.300"/><path d="M11 17.200v-6l5.600 5.600v-6" stroke-width="2"/>')) : null), h('p', { className: 'memInfo' }, [title(m.d) + ' ' + KDOW[dow(m.d)] + '요일', m.d.slice(0, 4) + '년', m.c, m.p].filter(Boolean).map(t => h('span', {}, t))),
      m.g?.length ? h('div', { className: 'pics' }, m.g.map((u, i) => h('button', { 'aria-label': `사진 ${i + 1} 크게 보기`, onclick: () => showPics(m, i) }, shotPic(u)))) : null,
      m.full ? null : h('p', { className: 'note', role: 'status' }, m.bad ? '글과 사진을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.' : '불러오는 중...'),
      [m.r, m.x].filter(Boolean).map(x => h('p', { className: 'memText' }, x.split(/(https?:\/\/\S+)/).map((t, i) => i % 2 ? linkKey(t) : t))),   // 글은 노션의 '기록' 칸이나 페이지 본문에 있다
      m.full && !m.r && !m.x && !m.g?.length ? h('p', { className: 'note' }, '노션에 적은 글이 없어요') : null);
  }
  const q = h('input', { type: 'search', placeholder: '제목, 가게 찾기', 'aria-label': '기록 찾기', oninput: () => paint() }), kind = h('select', { 'aria-label': '종류', onchange: () => paint() }, h('option', { value: '' }, '전체'), [...new Set(all.map(m => m.c).filter(Boolean))].map(c => h('option', {}, c))), year = h('select', { 'aria-label': '연도', onchange: () => paint() }, h('option', { value: '' }, '모든 해'), [...new Set(all.map(m => m.d.slice(0, 4)))].map(y => h('option', { value: y }, y + '년'))), list = h('div', { className: 'album' });
  [year.value, q.value, kind.value] = memPick;   // 글을 보고 돌아와도 고른 것이 남아 있게
  const paint = () => { memPick = [year.value, q.value, kind.value]; const w = q.value.trim().toLowerCase(), hit = all.filter(m => m.d.startsWith(year.value) && (!kind.value || m.c === kind.value) && (!w || [m.t, m.p, m.r, m.x].join(' ').toLowerCase().includes(w))); let y = '';
    list.replaceChildren(...hit.flatMap(m => y === (y = m.d.slice(0, 4)) ? [snapCard(m)] : [h('h2', {}, y + '년'), snapCard(m)]), ...(hit.length ? [] : [h('p', {}, all.length ? '찾는 기록이 없어요' : memNote())])); };
  paint(); return h('section', { className: 'sheet mems' }, h('div', { className: 'memHead' }, h('h1', {}, '우리, 함께한 시간들'), h('div', { className: 'memFind' }, year, q, kind)), list);
}
// DATE, D-DAY, COMMENT: 두 다이어리의 메인이 같이 쓴다
const flipOff = d => { const q = edit(d); q.off = !q.off; commit(); draw(); };
const commentBox = d => { const p = get(d); return p.off ? h('div', { className: 'off' }, 'DAY OFF') : h('input', { value: p.comment, placeholder: '오늘 한 줄', 'aria-label': '오늘 한 줄', maxLength: 60, oninput: e => { edit(d).comment = e.target.value; save(); }, onchange: commit }); };
function heads(d) {
  const p = get(d), near = ddays(d).slice(0, 2);
  return [h('div', { className: 'heads' }, h('section', {}, h('div', { className: 'head' }, 'DATE'), h('div', { className: 'date', style: `--c: ${dayColor(d)}` }, WHEN(h('span', {}, d.replaceAll('-', '') + ' ', h('b', {}, DOW[dow(d)]))))),
      h('section', {}, h('div', { className: 'head' }, 'D-DAY'), h('button', { className: 'dday', onclick: e => US || near.length ? openDays(e.currentTarget) : openSet(), 'aria-label': '다가오는 기념일 보기' }, near.length ? near.map(x => h('span', {}, h('span', {}, x.name), ' ', h('b', {}, x.date === d ? 'D-DAY' : 'D-' + (num(x.date) - num(d))))) : h('span', { className: 'empty' }, US ? '기념일 없음' : '+ D-day')))),
    h('div', { className: 'head' }, h('button', { 'aria-pressed': p.off, title: '쉬는 날로 바꾸기', onclick: () => flipOff(d) }, 'COMMENT ▾')), h('div', { className: 'comment' }, commentBox(d))];
}
// 내 다이어리 메인: 인사, 섬, 오늘 한 줄과 기분. 자세한 것은 일간에서 본다
function minePage() {
  const d = today();
  const hour = Math.floor(mins() / 60), hello = hour < 5 || hour >= 21 ? '잘 자요' : hour < 12 ? '좋은 아침이에요' : hour < 17 ? '좋은 오후예요' : '좋은 저녁이에요';
  const puff = c => { const s = svg('<path d="M8 27h44a8 8 0 0 0 1-16 13 13 0 0 0-24-4 9 9 0 0 0-14 6 7 7 0 0 0-7 14z"/>'); s.setAttribute('viewBox', '0 0 64 32'); s.setAttribute('class', 'puff ' + c); return s; };
  return h('article', { className: 'sheet home mine', 'aria-label': '내 메인' }, bookPick(),
    h('header', {}, h('div', {}, h('h1', {}, hello + ', ', h('span', {}, MYNAME + '님'))), forecast(d)),
    h('div', { className: 'stage' }, 'abcd'.split('').map(puff), isleNow()),
    h('div', { className: 'under' }, h('section', { className: 'moodTop' }, h('div', { className: 'head' }, 'MOOD'), moodRow(d)), heads(d)));
}
function homePages() {
  if (!US) return [minePage()];
  const d = today(), p = get(d), c = `--c: ${dayColor(d)}`;
  const list = h('div', { className: 'todo' });
  const paint = () => list.replaceChildren(...get(d).tasks.flatMap((t, i) => !t?.t ? [] : [h('div', { className: 'todoRow' }, h('button', { 'aria-label': `${t.t}: ${SAID[t.m || 0]}`, 'aria-haspopup': 'dialog', onclick: e => pickMark(e.currentTarget, t.m || 0, m => { setMark(d, i, m); paint(); }) }, h('i', {}, t.m ? svg(MARK[t.m]) : null)), h('button', { className: 'say', title: '고치기', onclick: e => reword(e.currentTarget, d, i, paint) }, h('span', { style: t.m === 1 ? `background: ${COLORS[PINK]}` : '' }, t.t)), dropKey(d, i, t.t))]));
  paint();
  const add = plusKey(() => draftRow(list, d, paint));
  const sheet = (name, ...k) => h('article', { className: 'page home', style: c, 'aria-label': name }, ...k);
  return [sheet('오늘', bookPick(),
    ...heads(d), wedding(), snaps(), purse(d, '오늘 쓴 돈')), spine(),
  sheet('할 일과 캘린더',
    h('h3', {}, '할 일'), carryBox(d) || '', list, add,
    calendar())];
}
const book = $('book');
const paintAll = () => book.querySelectorAll('.page:not(.leafpage)').forEach(pg => pg.querySelectorAll('.task input').forEach((x, i) => paintTask(x, get(pg.dataset.d).tasks[i])));
const spine = () => h('div', { className: 'spine', 'aria-hidden': 'true' }, Array.from({ length: 19 }, () => h('i')));
/* 종이 넘기기: 한 장을 세로 띠로 나눠 조금씩 더 꺾어 휘게 한다. 앞면은 오른쪽 면, 뒷면은 왼쪽 면. 바깥쪽이 먼저 들리고 스프링 쪽이 따라간다 */
const BANDS = 9, FLIP = 950;
function copyPage(pg) {
  const c = pg.cloneNode(true), a = pg.querySelectorAll('input, textarea'); c.querySelectorAll('input, textarea').forEach((x, i) => { if (x.type !== 'file') x.value = a[i].value; });
  delete c.dataset.d; c.classList.add('leafpage'); return c;
}
function flip(fwd, was) {
  const now = [...book.querySelectorAll('.page')], two = now.length > 1, right = now.at(-1), W = right.offsetWidth, H = right.offsetHeight, gap = two ? (right.offsetLeft - now[0].offsetLeft - W) / 2 : 0, x0 = right.offsetLeft - gap, w = W / BANDS;
  const front = fwd ? was.at(-1) : copyPage(right), back = two ? (fwd ? copyPage(now[0]) : was[0]) : null;
  // 넘긴 종이가 내려앉을 때까지 그 자리에는 앞서 보던 면을 둔다
  const stay = two ? (fwd ? was[0] : was.at(-1)) : fwd ? null : was[0], stage = h('div', { className: 'turn', inert: true, 'aria-hidden': 'true' });
  const put = (pg, x) => { pg.classList.add('leafpage'); pg.style.cssText += `position: absolute; top: 0; left: ${x}px; width: ${W}px; height: ${H}px;`; return pg; };
  if (stay) stage.append(put(stay, two && fwd ? now[0].offsetLeft : right.offsetLeft));
  const cast = [two ? now[0].offsetLeft : -W, right.offsetLeft].map((x, i) => h('div', { className: 'cast', style: `left: ${x}px; width: ${W}px; height: ${H}px; --to: ${i ? 'right' : 'left'}` }));
  // 보는 눈높이를 화면 위쪽에 두어야 들린 종이의 윗모서리가 화면 밖으로 나가지 않는다
  const eye = Math.max(0, -book.getBoundingClientRect().top) + 60; stage.classList.toggle('over', scrollY < 8);
  const leaf = h('div', { className: 'leaf', style: `left: ${x0}px; height: ${H}px; perspective-origin: 0 ${eye}px` }), bands = [];
  let into = leaf;
  for (let i = 0; i < BANDS; i++) {
    const side = (pg, x, cls) => h('div', { className: 'side ' + cls }, pg ? put(pg.cloneNode(false), x) : null, h('i'));
    const f = side(front, -i * w, 'front'), b = side(back, -(W - (i + 1) * w), 'back'), band = h('div', { className: 'band', style: `left: ${i ? w : 0}px; width: ${w + .6}px; padding: 0` }, f, b);
    for (const [s, pg] of [[f, front], [b, back]]) if (pg) s.firstChild.append(...copyPage(pg).childNodes);
    if (!i) { f.style.left = b.style.left = gap + 'px'; b.style.transformOrigin = '50% 50%'; }
    into.append(band); into = band; bands.push([band, f.lastChild, b.lastChild]);
  }
  // 첫 띠는 스프링 가운데를 축으로 돌고, 다음 띠부터는 앞 띠의 끝에 붙는다
  if (gap) bands[1][0].style.left = w + gap + 'px';
  stage.append(...cast, leaf); book.append(stage);
  const ease = t => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, t)))) / 2;
  const pose = t => {
    let prev = 0;
    bands.forEach(([band, f, b], i) => { const q = i / (BANDS - 1), a = 180 * ease((t - .22 * (1 - q)) / .78), g = fwd ? a : 180 - a, s = Math.sin(g * Math.PI / 180); band.style.transform = `rotateY(${prev - g}deg)`; prev = g; f.style.opacity = s * .2; b.style.opacity = s * .26; });
    const mid = fwd ? 180 * ease(t) : 180 - 180 * ease(t), c = Math.cos(mid * Math.PI / 180), up = Math.sin(mid * Math.PI / 180); cast[0].style.opacity = c < 0 ? up * .8 : 0; cast[1].style.opacity = c > 0 ? up * .8 : 0;
  };
  let t0;
  const a0 = !two && !fwd ? .4 : 0, a1 = !two && fwd ? .62 : 1;
  const run = n => { if (!stage.isConnected) return; t0 ??= n; const t = a0 + (n - t0) / FLIP; if (t >= a1) return stage.remove(); pose(t); requestAnimationFrame(run); };
  pose(a0); requestAnimationFrame(run);
}

function draw(turn = 0) {
  const was = turn && view === 'day' ? [...book.querySelectorAll('.page:not(.leafpage)')] : [];
  if (view === 'day') {
    // 펼친 면은 날짜마다 자리가 정해져 있다(짝수 번째 날이 왼쪽)
    const left = wide() ? day(num(at) - num(at) % 2) : at;
    book.replaceChildren(...(wide() ? [planPage(left), spine(), planPage(move(left, 1))] : [spine(), planPage(at)]));
  } else if (view === 'home') book.replaceChildren(...homePages());
  else book.replaceChildren(view === 'mem' ? memSheet() : view === 'week' ? weekSheet() : monthSheet());
  document.body.classList.toggle('isday', view === 'day'); watchTime.disconnect(); const table = view === 'day' && book.querySelector('.page:not(.leafpage) .time'); if (table) watchTime.observe(table); fit(); paintAll(); if (was.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) flip(turn > 0, was); drawNav(); drawPens();
}
function fit() {
  const pg = book.querySelector('.page:not(.leafpage)');
  // 일간에서는 넘겨 본 장 중 가장 긴 높이를 유지한다. 장마다 공책 크기가 달라지면 넘기는 중에 앞뒤 종이가 어긋난다
  book.style.setProperty('--tall', wide() && view === 'day' && pg ? pg.offsetHeight + 'px' : '0px');
  // 배율은 창 크기로만 정한다. 내용 길이에 맞추면 탭마다 공책 크기가 달라진다(930은 diary.css의 종이 높이와 같은 값)
  document.documentElement.style.setProperty('--k', wide() ? Math.max(.62, Math.min((innerHeight - 28) / 930, (document.documentElement.clientWidth - 112) / 1262)) : 1);
  // PC의 견출지는 공책 오른쪽 모서리에 붙는다
  const edge = [...book.querySelectorAll('.page:not(.leafpage), .sheet')].at(-1), tools = $('tools');
  document.documentElement.style.setProperty('--pull', wide() && edge ? Math.max(0, tools.offsetLeft - edge.getBoundingClientRect().right) + 'px' : '0px');
}
const open = d => { at = d; view = 'day'; draw(); scrollTo(0, 0); };
function go(n) {
  if (view === 'day') { at = move(at, n * (wide() ? 2 : 1)); return draw(n); }
  if (view === 'week') at = move(at, n * 7); else at = local(new Date(+at.slice(0, 4), at.slice(5, 7) - 1 + n, 1));
  draw();
}
function drawNav() {
  $('nav').replaceChildren(h('div', { className: 'views' }, [['home', '메인'], ['day', '일간'], ['week', '주간'], ['month', '월간'], ...(US ? [['mem', '추억']] : [])].map(([v, n]) => h('button', { 'aria-pressed': view === v, onclick: () => { view = v; mon = ''; memOn = null; draw(); scrollTo(0, 0); } }, n))),
    ...(view === 'home' || view === 'mem' ? [] : [h('button', { 'aria-label': '이전', onclick: () => go(-1) }, svg(I.left)), h('button', { onclick: () => { at = today(); draw(); } }, '오늘'), h('button', { 'aria-label': '다음', onclick: () => go(1) }, svg(I.right))]));
  $('nav')[wide() ? 'prepend' : 'append'](h('button', { id: 'face', 'aria-label': '내 메뉴', onclick: openMe }, h('span', {}, faceImg())));
}
const penPic = c => { const s = svg(`<path fill="${c}" d="M0 10L9 4h12v12H9z"/><path fill="#fff" stroke="#d9d7d2" stroke-width=".6" d="M21 4h3v12h-3zM25.500 4H40a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H25.500z"/>`); s.setAttribute('viewBox', '0 0 42 20'); return s; };
function drawPens() {
  const box = $('pens'); box.hidden = $('penName').hidden = view !== 'day';
  const pick = (t, i) => () => { tool = t; if (i != null) pen = i; drawPens(); };
  const btn = (t, name, icon) => h('button', { className: 'tool', 'aria-pressed': tool === t, 'aria-label': name, title: name, onclick: pick(t) }, svg(icon));
  box.replaceChildren(...COLORS.map((c, i) => { const s = penPic(c); return h('button', { className: 'pen', 'aria-pressed': tool === 'pen' && pen === i, 'aria-label': S.pens[i] + ' 펜', title: S.pens[i], onclick: pick('pen', i) }, s); }),
    btn('erase', '지우개', I.erase), btn('text', '글씨', I.text), btn('meal', '밥', I.meal),
    h('button', { 'aria-label': '되돌리기', disabled: !past.length, onclick: () => step(past, future) }, svg(I.undo)), h('button', { 'aria-label': '다시 하기', disabled: !future.length, onclick: () => step(future, past) }, svg(I.redo)));
  const n = $('penName'); n.classList.toggle('mayEdit', US && tool === 'pen'); n.onclick = US && tool === 'pen' ? () => openPens(n) : null; n.textContent = { pen: S.pens[pen], erase: '지우개', text: '글씨: 색칠한 칸을 누르세요', meal: '밥 먹은 시간' }[tool]; n.style.background = tool === 'pen' ? COLORS[pen] : '#fff';
  const on = box.querySelector('[aria-pressed=true]'); n.style.top = wide() && on ? on.getBoundingClientRect().top + 6 + 'px' : '';
}

function openSet() {
  const isle = S.isle, dlg = $('set'), dd = [...S.ddays, {}, {}].slice(0, Math.max(3, S.ddays.length + 1));
  const names = (list, label) => list.map((v, i) => h('input', { value: v, maxLength: 12, 'aria-label': `${label} ${i + 1}` }));
  const D = dd.map(x => [h('input', { value: x.name || '', placeholder: '이름', maxLength: 14, 'aria-label': '디데이 이름' }), h('input', { type: 'date', value: x.date || '', 'aria-label': '디데이 날짜' })]);
  const place = h('select', { 'aria-label': '날씨 지역' }, Object.keys(PLACES).map(n => h('option', {}, n))); place.value = S.place;
  const pn = names(S.pens, '펜');
  dlg.replaceChildren(profile(), ...isleSet(), h('h2', {}, '날씨 지역'), place, h('h2', {}, 'D-day'), ...D.map(r => h('div', { className: 'row' }, r)), h('h2', {}, '펜 이름'), h('div', { className: 'row' }, pn.map((x, i) => h('label', { className: 'penRow' }, penPic(COLORS[i]), x))),
    foot(() => { if (S.isle !== isle) { S.isle = isle; save(); } dlg.close(); }, () => {
      S.ddays = D.map(([a, b]) => ({ name: a.value.trim(), date: b.value })).filter(x => x.name && x.date); S.pens = pn.map((x, i) => x.value.trim() || S.pens[i]);
      if (S.place !== place.value) { S.place = place.value; S.hours = []; for (const d in S.weather) if (d >= today()) delete S.weather[d]; loadWeather(); }
      save(); dlg.close(); draw(); }));
  dlg.showModal();
}
$('set').onclick = e => { if (e.target === $('set')) $('set').close(); };

/* 날씨: 고른 도시의 좌표만 보낸다. 받은 값을 남겨 두어 지난 날의 날씨도 다이어리에 남는다 */
async function loadWeather() {
  if (US) return;
  const place = S.place, [lat, lon] = PLACES[place] || PLACES.서울;
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&hourly=temperature_2m,precipitation_probability,weather_code&timezone=Asia%2FSeoul&past_days=7&forecast_days=16`, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw Error(r.status);
    const { daily: w, hourly: H, current } = await r.json(); if (place !== S.place) return;
    w.time.forEach((d, i) => { if (w.weather_code[i] == null || d < today() && S.weather[d]) return; S.weather[d] = { code: w.weather_code[i], max: Math.round(w.temperature_2m_max[i]), min: Math.round(w.temperature_2m_min[i]), pop: w.precipitation_probability_max[i], ...(d === today() ? { now: Math.round(current.temperature_2m) } : {}) }; });
    S.hours = H.time.map((t, i) => ({ t, c: Math.round(H.temperature_2m[i]), pop: H.precipitation_probability[i] ?? 0, code: H.weather_code[i] })).filter(x => x.t >= today() && x.t < move(today(), 3)); if (S.hours.length) { const x = S.hours.find(x => x.t >= today() + 'T' + pad(new Date().getHours())); if (x) x.c = Math.round(current.temperature_2m); }
    save();
  } catch { weatherNote = '날씨를 불러오지 못했어요'; }
  // 글을 적는 중일 수 있어 날씨 줄만 바꾼다
  if (view === 'day') book.querySelectorAll('.page:not(.leafpage)').forEach(pg => pg.querySelector('.weather').replaceWith(weatherRow(pg.dataset.d))); else if (view === 'home') book.querySelector('.mine') && homeNow(); else draw();
  fit();
}

document.body.classList.toggle('us', US);
let was = wide(); addEventListener('resize', () => { if (was !== wide()) { was = wide(); draw(); } else { fit(); drawPens(); } });
if (/^#20\d\d-\d\d-\d\d$/.test(location.hash) && day(num(location.hash.slice(1))) === location.hash.slice(1)) { at = location.hash.slice(1); view = 'day'; history.replaceState(null, '', location.pathname); }
let swipe = null;
book.addEventListener('touchstart', e => { const t = e.touches[0]; swipe = e.touches.length === 1 && view !== 'home' && !e.target.closest('.cells') ? [t.clientX, t.clientY] : null; }, { passive: true });
book.addEventListener('touchend', e => { if (!swipe) return; const t = e.changedTouches[0], x = t.clientX - swipe[0], y = t.clientY - swipe[1]; swipe = null; if (Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(y)) { document.activeElement?.blur(); go(x < 0 ? 1 : -1); } });
addEventListener('keydown', e => { if (view === 'home' || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, textarea, select, dialog, [popover]')) return; if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); });
addEventListener('pageshow', e => { if (e.persisted) { news = true; got = {}; draw(); } });
if (US && sessionStorage.goMems) view = 'mem';
sessionStorage.removeItem('goMems');
async function loadDays() {
  if (!US) return takeShift((await limit(() => getDoc(shiftRef))).data());
  const [a, c] = await limit(() => Promise.all([getDocs(collection(db, 'days')), getDoc(doc(db, 'shared', 'cats'))]));
  days = a.docs.map(d => ({ id: d.id, ...d.data() })); setCats(c.data());
}
const boot = $('boot');   // 로딩 화면(diary-boot.js). 책을 그리면 빠진다
async function start() {
  if (!boot.isConnected) { book.replaceChildren(boot); drawBoot(); }   // 다시 시도
  try {
    let left = []; try { left = JSON.parse(localStorage[LEFT] || '[]'); } catch { /* 망가진 것은 버린다 */ }
    await Promise.all([inTurn(() => pull(left)), loadDays()]); first = stale = false;
  } catch (err) { return book.replaceChildren(h('div', { className: 'opening' }, h('p', { role: 'alert' }, `다이어리를 불러오지 못했어요. (${why(err)})`), h('button', { onclick: start }, '다시 시도'), h('a', { href: LEDGER }, '캐시북으로 가기'))); }
  keepLeft(); if (unsaved().length) save();
  draw(); loadWeather(); live.listen(); ledger.listen(); document.fonts.ready.then(() => { paintAll(); fit(); });
  readFace().then(x => x && drawNav()).catch(() => {});
  if (S.isle?.pic) limit(() => getDoc(ref('diaryPhotos', 'isle'))).then(x => { S.islePic = isPhoto(x.data()?.src) ? x.data().src : ''; if (view === 'home') homeNow(); }).catch(() => {});
}
start();
