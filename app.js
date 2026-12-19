import { initializeApp } from './lib/firebase-app.js';
import { initializeAuth, indexedDBLocalPersistence, browserSessionPersistence, setPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from './lib/firebase-auth.js';
import { getFirestore, collection, doc, query, where, getDoc, getDocs, writeBatch, serverTimestamp } from './lib/firebase-firestore-lite.js';   // 실시간 연결 없이 일반 요청만 쓰는 판: 휴대폰에서 연결이 멈춰 저장이 안 되는 일을 막는다
import { sum, addMonth, daysIn, dueDate, byCat, settle, csv } from './calc.js?v=6';

if (top !== self) { document.body.replaceChildren(); throw new Error('다른 사이트 안에서는 열 수 없음'); }

// 웹용 공개 설정값(비밀이 아님). 데이터 보호는 firestore.rules가 한다.
const fb = initializeApp({ projectId: 'uri-ledger-1f13d9', apiKey: 'AIzaSyB_ZHbL6JnS1YKexSnenOyPYbdfGqT1n-4', appId: '1:672181877975:web:a8befb53aad422d2b7c492' });
const auth = initializeAuth(fb, { persistence: [indexedDBLocalPersistence, browserSessionPersistence] });
const db = getFirestore(fb);
const NAMES = { icKXttirHJdlrKB44vOIH0m5VqB2: 'goosle', QvGB3fBVSmgsE7t0fRaO0LSnC1J2: 'yuri' };   // firestore.rules의 두 계정과 같아야 함
const IDS = Object.keys(NAMES);
const ICON = { 식료품: '🛒', 배달외식: '🍽️', 생활비: '🧺', 꾸밈비: '💄', 의료비: '💊', 교통비: '🚌', '여행/자기계발': '✈️', 경조사비: '💌', 공과금: '💡', '통신/구독': '📱', 월세: '🏠', 보험비: '☂️', 계모임: '👥', 집대출: '🏦' };
const CATS = Object.keys(ICON);
const BILLS = ['공과금', '집대출'];

let ME, YOU, month = today().slice(0, 7);
let expenses = null, fixed = [], budget = 0;  // 홈에서 보고 있는 달의 자료. expenses가 null이면 아직 못 불러옴
let half = null, bills = false;               // 통계: 최근 6개월 지출, 공과금·집대출만 정산할지
let all = null;                               // 검색·내보내기용 전체 지출
let calendar = false, picked = '';            // 달력 보기, 달력에서 고른 날짜
let editing = null, clean = '';               // 적고 있는 지출(새 지출이면 isNew), 열었을 때의 내용
let cur = 'boot', from = 'home';              // 지금 화면, 입력 화면을 닫으면 돌아갈 화면
let known = {};                               // 바코드 → { name, cat }

function today() { return new Date().toLocaleDateString('sv'); }
const won = s => Math.trunc(Number(String(s).replace(/[^\d-]/g, ''))) || 0;
const fmt = n => n.toLocaleString() + '원';
const short = n => (Math.abs(n) < 10000 ? n.toLocaleString() : `${+(n / 10000).toFixed(Math.abs(n) < 100000 ? 1 : 0)}만`);
const label = uid => (uid === ME ? '나' : '배우자');
const dayName = (d, year) => new Date(d + 'T00:00').toLocaleDateString('ko', { year: year ? 'numeric' : undefined, month: 'long', day: 'numeric', weekday: 'short' });
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const options = (sel, list) => sel.replaceChildren(...list.map(([value, text]) => el('option', { value, textContent: text })));
const icon = cat => el('span', { className: 'cico', textContent: ICON[cat] || '🧾', ariaHidden: 'true' });
const skeleton = n => Array.from({ length: n }, () => el('div', { className: 'card skeleton', ariaHidden: 'true' }));
const read = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
const why = err => (err.message === 'slow' ? '서버가 답하지 않아요' : err.code || err.message);
// 응답이 없으면 끊고 한 번 더 시도한다. job은 두 번 실행돼도 결과가 같아야 한다.
async function limit(job, ms = 10000, tries = 2) {
  for (;;) {
    let timer;
    try { return await Promise.race([job(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), ms); })]); }
    catch (err) { if (--tries < 1 || err.message !== 'slow') throw err; }
    finally { clearTimeout(timer); }
  }
}

// ---------- 화면 틀 ----------
const TITLE = { home: '우리집 가계부', stats: '통계', search: '검색', settings: '설정', busy: '영수증 읽는 중' };
const TAB = { home: 'goHome', stats: 'goStats', search: 'goSearch', settings: 'openSettings' };
const LOAD = { home: loadMonth, stats: loadStats, search: loadSearch, settings: loadSettings };
let homeScroll = 0, toastTimer;

window.say = (id, msg) => { $(id).textContent = msg; };
window.show = id => {
  if (cur === 'home') homeScroll = scrollY;
  const back = id === 'home' && cur !== 'home', out = ['boot', 'login', 'camera'].includes(id);
  cur = id;
  for (const s of ['boot', 'login', 'home', 'stats', 'search', 'camera', 'busy', 'form', 'settings']) $(s).hidden = s !== id;
  $('appbar').hidden = $('nav').hidden = out;
  $('nav').inert = id === 'busy';
  $('cancel').hidden = id !== 'form'; $('logo').hidden = id !== 'home'; $('reload').hidden = !['home', 'stats'].includes(id);
  if (TITLE[id]) say('title', TITLE[id]);
  for (const [page, tab] of Object.entries(TAB)) $(tab).ariaCurrent = page === (TAB[id] ? id : from) ? 'page' : null;
  // 휴대폰의 뒤로 가기가 앱을 닫지 않고 앞 화면으로 가도록 기록을 하나 둔다
  if (id !== 'home' && !['boot', 'login'].includes(id) && !history.state?.inside) history.pushState({ inside: true }, '');
  scrollTo(0, back ? homeScroll : 0);
};
async function go(id) {
  if (!await leave()) return false;
  if (cur === id) scrollTo({ top: 0, behavior: 'smooth' }); else show(id);
  LOAD[id]();
  return true;
}
for (const [page, tab] of Object.entries(TAB)) $(tab).onclick = () => go(page);
addEventListener('popstate', async () => {
  const sheet = document.querySelector('dialog[open]');
  if (sheet) sheet.close();
  else if (cur === 'camera') return $('close').click();
  else if (cur === 'form') { if (await go(from)) return; }
  else if (TAB[cur] && cur !== 'home') return go('home');
  if (cur !== 'home' && cur !== 'login') history.pushState({ inside: true }, '');
});

// 아래에서 올라오는 확인 창
const ask = (title, body, ok, danger) => new Promise(done => {
  const d = $('ask');
  say('askTitle', title); say('askBody', body); say('askOk', ok); $('askOk').className = danger ? 'danger' : 'primary';
  d.returnValue = ''; d.onclose = () => done(d.returnValue === 'ok'); d.showModal();
});
$('askOk').onclick = () => $('ask').close('ok');
$('askNo').onclick = () => $('ask').close();
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });
for (const b of document.querySelectorAll('.closeSheet')) b.onclick = () => b.closest('dialog').close();
function sheet(id) { for (const p of document.querySelectorAll('.sheetError')) p.textContent = ''; $(id).showModal(); }

function toast(msg) { say('saved', msg); clearTimeout(toastTimer); toastTimer = setTimeout(() => say('saved', ''), 2500); }

// 적던 내용이 있으면 물어보고 입력 화면을 닫는다
const snap = () => JSON.stringify([$('date').value, $('store').value, $('memo').value, won($('total').value), payer(), catNow(), formItems()]);
async function leave() {
  if (cur !== 'form') return true;
  if ($('save').disabled) return false;
  if (snap() !== clean && !await ask('저장하지 않고 나갈까요?', '적은 내용이 사라집니다.', '나가기', true)) return false;
  Scan.reset(); editing = null;
  return true;
}

// 금액 칸은 적는 동안 쉼표를 넣는다(중간을 고칠 때는 커서가 튀지 않게 그대로 둔다)
document.addEventListener('input', ({ target: t }) => {
  if (t.classList?.contains('money') && /\d/.test(t.value) && t.selectionStart === t.value.length) t.value = won(t.value) ? won(t.value).toLocaleString() : t.value;
});
function segment(buttons, value, pick) {
  const paint = v => buttons.forEach(([id, x]) => { $(id).ariaPressed = String(x === v); });
  buttons.forEach(([id, x]) => { $(id).onclick = () => { paint(x); pick(x); }; });
  paint(value);
}

// ---------- 로그인 ----------
onAuthStateChanged(auth, user => {
  expenses = half = all = null; fixed = []; budget = 0; known = {}; editing = null; calendar = false; picked = ''; from = 'home'; homeScroll = 0;
  for (const id of ['list', 'cal', 'due', 'items', 'cats', 'trend', 'results', 'fixedList']) $(id).replaceChildren();
  for (const id of ['raw', 'statSum', 'statDiff', 'paidMe', 'paidYou', 'settleText', 'found']) say(id, '');
  $('q').value = ''; document.querySelectorAll('dialog[open]').forEach(d => d.close()); Scan.reset();
  if (!user || !IDS.includes(user.uid)) { if (user) signOut(auth); return show('login'); }
  ME = user.uid; YOU = IDS.find(x => x !== ME);
  const who = [[ME, '나'], [YOU, '배우자']];
  options($('fixPaid'), who);
  $('payer').replaceChildren(...who.map(([value, text]) => radio('payer', value, text)));
  segment([['asList', false], ['asCal', true]], false, v => { calendar = v; picked = ''; draw(); });
  segment([['settleAll', false], ['settleBills', true]], bills = false, v => { bills = v; drawStats(); });
  month = today().slice(0, 7);
  show('home'); loadMonth();
});

// 아이디만 기억한다. 비밀번호는 앱이 저장하지 않고 휴대폰의 암호 저장 기능에 맡긴다
$('userId').value = localStorage.savedId || '';
$('keepId').checked = localStorage.savedId !== '';
$('loginForm').onsubmit = async e => {
  e.preventDefault();
  const b = e.target.querySelector('button');
  say('loginError', ''); b.disabled = true;
  try {
    const id = $('userId').value.trim().toLowerCase();
    await setPersistence(auth, $('keepLogin').checked ? indexedDBLocalPersistence : browserSessionPersistence);
    await signInWithEmailAndPassword(auth, id + '@ledger.invalid', $('password').value);
    localStorage.savedId = $('keepId').checked ? id : '';
  } catch (err) {
    say('loginError', /network/.test(err.code) ? '인터넷 연결을 확인해 주세요.' : /too-many/.test(err.code) ? '여러 번 틀려서 잠시 막혔어요. 조금 뒤에 다시 해 주세요.' : '아이디나 비밀번호가 맞지 않아요.');
  }
  b.disabled = false; $('password').value = '';
};

// ---------- 불러오기 ----------
const between = (a, b) => getDocs(query(collection(db, 'expenses'), where('date', '>=', a + '-01'), where('date', '<=', b + '-31'))).then(read);
async function loadShared() {
  const [f, b] = await Promise.all([getDocs(collection(db, 'fixed')), getDoc(doc(db, 'shared', 'budget'))]);
  fixed = read(f).sort((x, y) => x.day - y.day); budget = b.data()?.total || 0;
}

async function loadMonth() {
  const m = month, stale = () => m !== month || !auth.currentUser;
  draw();
  try {
    const [list] = await limit(() => Promise.all([between(m, m), loadShared()]));
    if (stale()) return;
    expenses = list; say('homeError', ''); draw();
  } catch (err) {
    if (!stale()) say('homeError', `자료를 불러오지 못했어요. 오른쪽 위 새로고침을 눌러 주세요. (${why(err)})`);
  }
}
async function loadStats() {
  const m = month, stale = () => m !== month || !auth.currentUser;
  drawStats();
  try {
    const list = await limit(() => between(addMonth(m, -5), m));
    if (stale()) return;
    half = { m, list }; say('statsError', ''); drawStats();
  } catch (err) {
    if (!stale()) say('statsError', `자료를 불러오지 못했어요. 오른쪽 위 새로고침을 눌러 주세요. (${why(err)})`);
  }
}
// ponytail: 전체를 받아 휴대폰에서 찾는다. 몇 년치(수천 건)까지 충분하고, 느려지면 기간을 나눠 받을 것
const loadAll = async () => (all = await limit(() => getDocs(collection(db, 'expenses')).then(read), 20000));
async function loadSearch() {
  drawSearch();
  try { await loadAll(); if (auth.currentUser) drawSearch(); } catch (err) { if (!all) say('found', `자료를 불러오지 못했어요. 검색 탭을 다시 눌러 주세요. (${why(err)})`); }
}
async function loadSettings() {
  say('whoami', NAMES[ME]); drawSettings();
  try { await limit(loadShared); say('settingsError', ''); drawSettings(); } catch (err) { say('settingsError', `설정을 불러오지 못했어요. (${why(err)})`); }
}

function move(m) {
  if (m > '2099-12' || m < '2000-01') return;
  month = m; expenses = null; picked = ''; homeScroll = 0;
  LOAD[cur]();
}
for (const b of document.querySelectorAll('[data-move]')) b.onclick = () => move(addMonth(month, +b.dataset.move));
$('reload').onclick = () => LOAD[cur]();
// 배우자가 적은 것은 앱으로 돌아올 때 새로 불러온다
document.addEventListener('visibilitychange', () => { if (!document.hidden && ['home', 'stats'].includes(cur)) LOAD[cur](); });

// ---------- 홈 ----------
const time = e => e.at?.seconds ?? 0;
const recent = list => [...list].sort((a, b) => b.date.localeCompare(a.date) || time(b) - time(a));
const nameOf = e => e.store || e.memo || (e.items[0].name && e.items[0].name + (e.items.length > 1 ? ` 외 ${e.items.length - 1}개` : '')) || [...new Set(e.items.map(i => i.cat))].join('·');

function entry(e) {
  const cats = byCat([e]), more = cats.length - 1;
  return el('button', { className: 'entry', onclick: () => openEntry(e) }, icon(cats[0][0]),
    el('span', { className: 'what' }, el('strong', { textContent: nameOf(e) }), el('small', { textContent: `${cats[0][0]}${more ? ` 외 ${more}` : ''} · ${label(e.paidBy)} 결제` })),
    el('span', { className: 'won', textContent: fmt(e.total) }));
}
function groups(list, year, rowsOf = e => [entry(e)], total = e => e.total) {
  const out = [];
  let day = '';
  for (const e of recent(list)) {
    if (e.date !== day) {
      day = e.date;
      out.push(el('section', { className: 'card days' }, el('h3', {}, el('span', { textContent: dayName(day, year) }), el('span', { className: 'won', textContent: fmt(list.reduce((s, x) => s + (x.date === day ? total(x) : 0), 0)) }))));
    }
    out.at(-1).append(...rowsOf(e));
  }
  return out;
}
const empty = (text, note) => el('div', { className: 'card empty' }, el('span', { textContent: '🧾', ariaHidden: 'true' }), el('p', { textContent: text }), el('p', { className: 'note', textContent: note }));

function draw() {
  const [y, m] = month.split('-'), now = month === today().slice(0, 7);
  for (const h of document.querySelectorAll('.monthName')) h.textContent = `${y}년 ${+m}월`;
  $('cal').hidden = !calendar || !expenses; $('budgetBox').hidden = !expenses || !budget; $('setBudget').hidden = !expenses || !!budget;
  if (!expenses) { say('sumAll', '…'); $('dueBox').hidden = true; return $('list').replaceChildren(...skeleton(3)); }
  const total = sum(expenses), left = budget - total;
  say('sumAll', fmt(total));
  if (budget) {
    const days = daysIn(month) - +today().slice(8) + 1;
    $('budgetBar').value = Math.min(1, Math.max(0, total / budget)); $('budgetBar').className = left < 0 ? 'over' : '';
    say('budgetText', `예산 ${fmt(budget)} 중 ${Math.round(total / budget * 100)}% 사용\n` + (left < 0 ? `${fmt(-left)} 넘음` : `${fmt(left)} 남음${now ? ` · 하루 ${short(Math.floor(left / days))}${left / days < 10000 ? '원' : ' 원'}` : ''}`));
  }
  const due = now ? fixed.filter(f => !expenses.some(e => e.id === fixedId(f))) : [];
  $('dueBox').hidden = !due.length;
  $('due').replaceChildren(...due.map(f => el('button', { className: 'entry', onclick: () => payFixed(f) }, icon(f.cat),
    el('span', { className: 'what' }, el('strong', { textContent: f.name }), el('small', { textContent: `${f.day}일 · ${f.amount ? fmt(f.amount) : '금액 입력'}` })), el('span', { className: 'pill', textContent: '적기' }))));
  if (calendar) drawCalendar();
  const list = picked ? expenses.filter(e => e.date === picked) : expenses;
  $('list').replaceChildren(...(list.length ? groups(list) : [picked ? empty('이 날은 지출이 없습니다', dayName(picked)) : empty('아직 적은 지출이 없습니다', '아래 가운데 버튼으로 영수증을 찍어 보세요.')]));
}

function drawCalendar() {
  const first = new Date(month + '-01T00:00').getDay(), days = {};
  for (const e of expenses) days[e.date] = (days[e.date] || 0) + e.total;
  $('cal').replaceChildren(...'일월화수목금토'.split('').map(d => el('span', { className: 'dow', textContent: d })), ...Array.from({ length: first }, () => el('span')),
    ...Array.from({ length: daysIn(month) }, (_, i) => {
      const d = dueDate(month, i + 1);
      const b = el('button', { className: d === today() ? 'today' : '', ariaPressed: String(d === picked), ariaLabel: `${i + 1}일 ${days[d] ? fmt(days[d]) : '지출 없음'}`, onclick: () => { picked = picked === d ? '' : d; draw(); } },
        el('b', { textContent: i + 1 }), el('small', { textContent: days[d] ? short(days[d]) : '' }));
      return b;
    }));
}

// ---------- 통계 ----------
function drawStats() {
  const [y, m] = month.split('-');
  for (const h of document.querySelectorAll('.monthName')) h.textContent = `${y}년 ${+m}월`;
  if (half?.m !== month) { say('statSum', '…'); say('statDiff', ''); return; }
  const of = k => half.list.filter(e => e.date.startsWith(k)), list = of(month), total = sum(list), prev = addMonth(month, -1);
  // 이번 달은 아직 안 끝났으므로 지난달 같은 날까지와 비교한다
  const now = month === today().slice(0, 7), before = sum(of(prev).filter(e => !now || e.date <= dueDate(prev, +today().slice(8)))), diff = total - before;
  say('statSum', fmt(total));
  say('statDiff', !before ? '지난달 기록이 없어 비교할 수 없습니다.' : `지난달${now ? ' 같은 날까지' : ''}보다 ${diff ? `${fmt(Math.abs(diff))} ${diff > 0 ? '더' : '덜'} 썼습니다.` : '같습니다.'}`);

  const months = Array.from({ length: 6 }, (_, i) => addMonth(month, i - 5)), sums = months.map(k => sum(of(k))), max = Math.max(1, ...sums);
  $('trend').replaceChildren(...months.map((k, i) => {
    const bar = el('i');
    bar.style.height = `${Math.max(0, sums[i]) / max * 100}%`;
    const b = el('button', { title: fmt(sums[i]), ariaLabel: `${+k.slice(5)}월 ${fmt(sums[i])}`, onclick: () => k !== month && move(k) }, el('span', { className: 'val', textContent: sums[i] ? short(sums[i]) : '' }), el('span', { className: 'col' }, bar), `${+k.slice(5)}월`);
    if (k === month) b.ariaCurrent = 'true';
    return b;
  }));

  const cats = byCat(list), top = Math.max(1, cats[0]?.[1]);
  const open = new Set([...$('cats').querySelectorAll('details[open]')].map(d => d.dataset.cat));
  $('cats').replaceChildren(...(cats.length ? cats.map(([cat, n]) => {
    const d = el('details', { open: open.has(cat) }, el('summary', {}, icon(cat), el('span', { className: 'what' }, el('span', { className: 'line' }, el('strong', { textContent: cat }), el('span', { className: 'won', textContent: fmt(n) })),
      el('span', { className: 'line' }, el('progress', { max: top, value: Math.max(0, n), ariaHidden: 'true' }), el('small', { textContent: `${total > 0 ? Math.round(n / total * 100) : 0}%` })))));
    d.dataset.cat = cat;
    for (const e of recent(list)) {
      const part = e.items.filter(i => i.cat === cat);
      if (part.length) d.append(el('button', { className: 'sub', onclick: () => openEntry(e) }, el('small', { textContent: `${+e.date.slice(8)}일` }), el('span', { textContent: nameOf(e) }), el('span', { className: 'won', textContent: fmt(part.reduce((s, i) => s + i.amount, 0)) })));
    }
    return d;
  }) : [el('p', { className: 'note', textContent: '이 달에 적은 지출이 없습니다.' })]));

  const s = settle(list, ME, bills ? BILLS : null);
  say('paidMe', fmt(s.mine)); say('paidYou', fmt(s.yours));
  say('settleText', !s.total ? '정산할 지출이 없습니다.' : !s.owed ? '이미 반반입니다.' : s.owed > 0 ? `배우자가 나에게 ${fmt(s.owed)}을 보내면 반반입니다.` : `내가 배우자에게 ${fmt(-s.owed)}을 보내면 반반입니다.`);
}

// ---------- 검색 ----------
function drawSearch() {
  const q = $('q').value.trim().toLowerCase(), has = s => s.toLowerCase().includes(q);
  if (!q) { say('found', '지금까지 적은 모든 달에서 찾습니다.'); return $('results').replaceChildren(); }
  if (!all) { say('found', '불러오는 중'); return $('results').replaceChildren(...skeleton(2)); }
  const items = e => e.items.filter(i => has(i.name) || has(i.cat)), whole = e => has(e.store) || has(e.memo);
  const list = recent(all.filter(e => whole(e) || items(e).length));
  // 상품으로 찾으면 그 상품만 한 줄씩, 상호·메모로 찾으면 지출 전체를 보여 주고 더한다
  const part = e => (whole(e) ? e.total : items(e).reduce((t, i) => t + i.amount, 0)), total = list.reduce((s, e) => s + part(e), 0);
  const line = e => i => el('button', { className: 'entry', onclick: () => openEntry(e) }, icon(i.cat),
    el('span', { className: 'what' }, el('strong', { textContent: i.name || nameOf(e) }), el('small', { textContent: [e.store, i.qty > 1 && `${i.qty}개`, i.cat].filter(Boolean).join(' · ') })), el('span', { className: 'won', textContent: fmt(i.amount) }));
  say('found', list.length ? `${list.length}건 · 합계 ${fmt(total)}${list.length > 100 ? ' · 최근 100건만 표시' : ''}` : '찾은 내역이 없습니다.');
  $('results').replaceChildren(...groups(list.slice(0, 100), true, e => (whole(e) ? [entry(e)] : items(e).map(line(e))), part));
}
$('q').oninput = drawSearch;

// ---------- 지출 적기 ----------
const radio = (name, value, text) => el('label', {}, el('input', { type: 'radio', name, value }), el('span', { textContent: text }));
const payer = () => document.querySelector('[name=payer]:checked')?.value;
const catNow = () => document.querySelector('[name=cat]:checked')?.value || '';
const setRadio = (name, value) => { for (const r of document.querySelectorAll(`[name=${name}]`)) r.checked = r.value === value; };
const rows = () => [...$('items').children];
const common = list => (new Set(list.map(i => i.cat)).size === 1 ? list[0].cat : '');
$('cat').replaceChildren(...CATS.map(c => radio('cat', c, `${ICON[c]} ${c}`)));
options($('fixCat'), CATS.map(c => [c, c]));
options($('fixDay'), Array.from({ length: 31 }, (_, i) => [i + 1, `${i + 1}일`]));

function addRow(x) {
  const name = el('input', { value: x.name, placeholder: '상품명', maxLength: 100, ariaLabel: '상품명' });
  const price = el('input', { value: x.amount ? x.amount.toLocaleString() : '', placeholder: '0', className: 'won money', inputMode: 'numeric', ariaLabel: '금액', oninput: check });
  const cat = el('select', { className: 'rowCat', ariaLabel: '분류', onchange: refreshCommon });
  options(cat, CATS.map(c => [c, `${ICON[c]} ${c}`])); cat.value = x.cat;
  const li = el('li', { className: x.look ? 'look' : '' }, name, price, el('button', { textContent: '✕', ariaLabel: '품목 삭제', onclick: () => { li.remove(); refreshCommon(); check(); } }), cat);
  if (x.qty > 1) li.append(el('small', { textContent: `${x.qty}개` }));
  li.dataset.code = x.code || ''; li.dataset.qty = x.qty || 1;
  $('items').append(li);
  return name;
}

// who는 지금 모두 공동. 개인 지출을 붙일 때 기존 기록을 고치지 않아도 되도록 함께 저장한다
const formItems = () => rows().map(li => ({
  name: li.children[0].value.trim(), amount: won(li.children[1].value), cat: li.querySelector('.rowCat').value,
  who: 'both', qty: +li.dataset.qty, code: li.dataset.code,
}));

function refreshCommon() {
  const list = formItems();
  if (list.length) setRadio('cat', common(list));
  say('catNote', list.length && !common(list) ? '상품마다 분류가 다릅니다. 여기서 고르면 모두 바뀝니다.' : '');
}
$('cat').onchange = () => { rows().forEach(li => { li.querySelector('.rowCat').value = catNow(); }); refreshCommon(); };

function check() {
  const n = rows().length, parts = formItems().reduce((s, i) => s + i.amount, 0), total = won($('total').value), diff = total - parts, box = $('check');
  say('count', n ? `${n}개` : '금액만 적어도 됩니다');
  box.hidden = !n && !Scan.active;
  box.className = total && !diff ? '' : 'bad';
  box.textContent = !total ? (Scan.active ? '결제금액을 못 읽었어요. 영수증이 길면 아래쪽을 이어서 찍어 주세요.' : '금액을 비워 두면 품목 합계로 저장합니다.')
    : !diff ? `품목 합계와 결제금액이 ${fmt(total)}으로 일치합니다`
    : `품목 합계 ${fmt(parts)} · 결제금액과 ${fmt(Math.abs(diff))} 차이. 그대로 저장하면 차이는 "${diff > 0 ? '기타' : '할인'}" 품목으로 들어갑니다.`;
  $('more').hidden = !Scan.active;
  $('more').className = total && !diff ? '' : 'primary';
}
$('total').oninput = check;

function openForm(e, title) {
  for (const id of ['formError', 'homeError']) say(id, '');
  $('date').value = e.date; $('store').value = e.store; $('memo').value = e.memo; $('total').value = e.total ? e.total.toLocaleString() : '';
  setRadio('payer', e.paidBy);
  // 품목 없이 금액만 적은 지출은 이름 없는 품목 하나로 저장돼 있다 → 다시 열 때도 금액 칸만 보여 준다
  const plain = e.items.length === 1 && !e.items[0].name && !e.items[0].code;
  $('items').replaceChildren(); if (!plain) e.items.forEach(addRow);
  setRadio('cat', e.items.length ? common(e.items) : e.cat || '식료품');
  $('remove').hidden = !!editing.isNew; $('rawBox').hidden = !Scan.active; saving(false);
  refreshCommon(); check(); say('title', title); show('form');
  clean = Scan.active ? '' : snap();   // 방금 읽은 영수증은 손대지 않았어도 나갈 때 물어본다
}
const newEntry = id => { from = 'home'; return { id: id || doc(collection(db, 'expenses')).id, isNew: true }; };

$('start').onclick = async () => { if (await leave()) Scan.start(); };
$('more').onclick = () => Scan.more();
$('manual').onclick = () => {
  Scan.reset(); editing = newEntry();
  openForm({ date: picked || (month === today().slice(0, 7) ? today() : month + '-01'), store: '', memo: '', total: 0, paidBy: ME, items: [] }, '지출 적기');
};
function openEntry(e) {
  from = cur; Scan.reset(); editing = e;
  openForm(e, '지출 고치기');
}

// 고정지출은 달마다 정해진 id로 저장해 두 사람이 각자 눌러도 한 건만 남는다
const fixedId = f => `fixed-${f.id}-${month}`;
async function payFixed(f) {
  const id = fixedId(f);
  try {
    const old = await limit(() => getDoc(doc(db, 'expenses', id)));
    if (old.exists()) { toast('이미 적은 고정지출이에요.'); return openEntry({ id, ...old.data() }); }
  } catch (err) { return say('homeError', `확인하지 못했어요. 다시 눌러 주세요. (${why(err)})`); }
  if (cur !== 'home') return;
  Scan.reset(); editing = newEntry(id);
  openForm({ date: dueDate(month, f.day), store: f.name, memo: '', total: f.amount, paidBy: f.paidBy, cat: f.cat, items: [] }, '고정지출 적기');
}

window.onScan = async (r, info) => {
  const keep = editing?.isNew && rows().length;   // 이어 찍은 경우 이미 고른 값을 유지
  const codes = [...new Set(r.items.map(i => i.code).filter(c => /^\d{12,14}$/.test(c) && !known[c]))];
  // 전에 고친 이름을 불러온다. 늦으면 읽은 이름 그대로 보여 준다
  await limit(() => Promise.all(codes.map(async c => { const d = await getDoc(doc(db, 'products', c)); if (d.exists()) known[c] = d.data(); })), 4000, 1).catch(() => {});
  const cat = (keep && catNow()) || '식료품';
  editing ||= newEntry();
  say('raw', r.text); say('info', info);
  openForm({
    date: r.date || (keep && $('date').value) || today(), store: r.store || (keep ? $('store').value : ''), memo: keep ? $('memo').value : '', total: r.total,
    paidBy: keep ? payer() : ME,
    items: r.items.map(i => ({ code: i.code, qty: i.qty, amount: i.amount - i.discount, name: known[i.code]?.name || i.name, cat: known[i.code]?.cat || cat, look: !known[i.code] && (i.check || !/[가-힣]/.test(i.name)) })),
  }, '영수증 확인');
  if (!r.date) say('formError', '날짜를 못 읽었어요. 맞는지 확인해 주세요.');
};

const sameDay = async (id, date, total) => read(await getDocs(query(collection(db, 'expenses'), where('date', '==', date)))).find(e => e.id !== id && e.total === total);
// 바코드가 있고 이름이나 분류가 기억과 다르면 새로 기억한다
const learn = i => /^\d{12,14}$/.test(i.code) && i.name && (known[i.code]?.name !== i.name || known[i.code]?.cat !== i.cat);
const saving = on => { $('save').disabled = $('remove').disabled = on; say('save', on ? '저장하는 중' : '저장'); };

$('save').onclick = async () => {
  const date = $('date').value, store = $('store').value.trim(), memo = $('memo').value.trim(), paidBy = payer(), e = editing;
  const items = formItems().filter(i => i.name || i.amount), parts = items.reduce((s, i) => s + i.amount, 0), total = won($('total').value) || parts;
  if (!/^20\d\d-\d\d-\d\d$/.test(date)) return say('formError', '날짜를 정해 주세요.');
  if (!total) return say('formError', '금액을 적어 주세요.');
  // 품목 합계와 결제금액이 늘 같아야 분류별·사람별 합계가 맞는다
  if (total !== parts) items.push({ name: items.length ? (total > parts ? '기타' : '할인') : '', amount: total - parts, cat: catNow() || items[0].cat, who: 'both', qty: 1, code: '' });
  if (items.length > 200) return say('formError', '품목이 너무 많아요.');
  saving(true); say('formError', '');
  try {
    if (e.isNew && !e.sent) {
      const same = await limit(() => sameDay(e.id, date, total));
      if (same && !await ask('같은 지출이 이미 있어요', `${dayName(date)} ${same.store} ${fmt(total)}. 그래도 저장할까요?`, '저장')) return saving(false);
    }
    e.sent = true;
    await limit(() => {
      const batch = writeBatch(db);
      batch.set(doc(db, 'expenses', e.id), { date, store, memo, paidBy, by: ME, total, items, at: serverTimestamp() });
      for (const i of items) if (learn(i)) batch.set(doc(db, 'products', i.code), { name: i.name, cat: i.cat });
      return batch.commit();
    });
    for (const i of items) if (learn(i)) known[i.code] = { name: i.name, cat: i.cat };
    done(date, '저장했습니다.');
  } catch (err) { trouble(err, '저장'); }
};

$('remove').onclick = async () => {
  const e = editing;
  if (!await ask('이 지출을 삭제할까요?', `${nameOf(e)} ${fmt(e.total)}. 되돌릴 수 없습니다.`, '삭제', true)) return;
  saving(true); say('save', '삭제하는 중');
  try {
    await limit(() => writeBatch(db).delete(doc(db, 'expenses', e.id)).commit());
    done(e.date, '삭제했습니다.');
  } catch (err) { trouble(err, '삭제'); }
};

function done(date, msg) {
  Scan.reset(); editing = null; saving(false); half = null;
  if (from === 'home' && month !== date.slice(0, 7)) { month = date.slice(0, 7); expenses = null; picked = ''; homeScroll = 0; }
  if (picked && picked !== date) picked = '';
  toast(msg); show(from); LOAD[from]();
}
function trouble(err, what) {
  saving(false);
  say('formError', err.message === 'slow' ? `서버가 답하지 않아 ${what}됐는지 확인하지 못했어요. 다시 눌러도 두 번 들어가지 않습니다.` : `${what}하지 못했어요. (${err.code || err.message})`);
}

$('add').onclick = () => { addRow({ name: '', amount: 0, cat: catNow() || '식료품' }).focus(); refreshCommon(); check(); };
$('cancel').onclick = () => go(from);
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText([$('info').textContent, $('check').textContent, $('raw').textContent].join('\n')); toast('복사했습니다.'); } catch { toast('복사하지 못했어요. 글자를 직접 선택해 주세요.'); }
};

// ---------- 설정 ----------
function drawSettings() {
  say('budgetNow', budget ? fmt(budget) : '안 정함');
  $('fixedList').replaceChildren(...fixed.map(f => el('button', { className: 'entry', onclick: () => openFixed(f) }, icon(f.cat),
    el('span', { className: 'what' }, el('strong', { textContent: f.name }), el('small', { textContent: `매달 ${f.day}일 · ${label(f.paidBy)} 결제` })), el('span', { className: 'won', textContent: f.amount ? fmt(f.amount) : '매달 다름' }))));
}
// 창의 저장 버튼: 보내는 동안 막고, 실패하면 창 안에 이유를 보여 준다
async function submit(e, job, msg) {
  e.preventDefault();
  const form = e.target.closest('form'), b = form.querySelector('.primary'), error = form.querySelector('.sheetError');
  error.textContent = ''; b.disabled = true;
  try { await job(); form.closest('dialog').close(); toast(msg); LOAD[cur]?.(); } catch (err) { error.textContent = err.say || `저장하지 못했어요. 다시 해 주세요. (${why(err)})`; }
  b.disabled = false;
}
const put = (path, data) => limit(() => writeBatch(db).set(doc(db, ...path), data).commit());

const openBudget = () => { $('budget').value = budget ? budget.toLocaleString() : ''; sheet('budgetSheet'); };
$('budgetRow').onclick = $('setBudget').onclick = openBudget;
$('budgetForm').onsubmit = e => submit(e, () => put(['shared', 'budget'], { total: Math.max(0, won($('budget').value)) }), '예산을 저장했습니다.');

let fixing;   // 고치고 있는 고정지출의 id
function openFixed(f) {
  fixing = f?.id || doc(collection(db, 'fixed')).id;
  say('fixedTitle', f ? '고정지출 고치기' : '고정지출 추가'); $('fixRemove').hidden = !f;
  $('fixName').value = f?.name || ''; $('fixAmount').value = f?.amount ? f.amount.toLocaleString() : ''; $('fixDay').value = f?.day || 1; $('fixCat').value = f?.cat || '월세'; $('fixPaid').value = f?.paidBy || ME;
  sheet('fixedSheet');
}
$('addFixed').onclick = () => openFixed();
$('fixedForm').onsubmit = e => submit(e, () => put(['fixed', fixing], { name: $('fixName').value.trim() || $('fixCat').value, amount: Math.max(0, won($('fixAmount').value)), day: +$('fixDay').value, cat: $('fixCat').value, paidBy: $('fixPaid').value }), '고정지출을 저장했습니다.');
$('fixRemove').onclick = async () => {
  $('fixedSheet').close();
  if (!await ask('고정지출을 삭제할까요?', '이미 적은 지출은 그대로 남습니다.', '삭제', true)) return;
  try { await limit(() => writeBatch(db).delete(doc(db, 'fixed', fixing)).commit()); toast('삭제했습니다.'); } catch (err) { say('settingsError', `삭제하지 못했어요. (${why(err)})`); return; }
  loadSettings();
};

$('export').onclick = async () => {
  const b = $('export');
  b.disabled = true; say('settingsError', '');
  try {
    const file = new File([csv(await loadAll(), NAMES)], `가계부_${today()}.csv`, { type: 'text/csv' });
    let shared = false;
    // 휴대폰은 공유 창(파일에 저장·메일 등), PC는 바로 내려받기
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); shared = true; } catch (err) { shared = err.name === 'AbortError'; }
    }
    if (!shared) {
      const url = URL.createObjectURL(file);
      el('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  } catch (err) { say('settingsError', `파일을 만들지 못했어요. (${why(err)})`); }
  b.disabled = false;
};

$('openPw').onclick = () => { $('pwUser').value = NAMES[ME]; $('pwOld').value = $('pwNew').value = ''; sheet('pwSheet'); };
$('pwForm').onsubmit = e => submit(e, async () => {
  const user = auth.currentUser;
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, $('pwOld').value));
    await updatePassword(user, $('pwNew').value);
  } catch (err) { throw Object.assign(err, { say: /credential|wrong-password/.test(err.code) ? '지금 비밀번호가 맞지 않아요.' : `바꾸지 못했어요. (${err.code})` }); }
}, '비밀번호를 바꿨습니다.');
$('logout').onclick = async () => { if (await ask('로그아웃할까요?', '다시 쓰려면 비밀번호가 필요합니다.', '로그아웃')) signOut(auth); };
