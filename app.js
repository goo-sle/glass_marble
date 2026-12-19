import { initializeApp } from './lib/firebase-app.js';
import { initializeAuth, indexedDBLocalPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from './lib/firebase-auth.js';
import { getFirestore, collection, doc, query, where, getDoc, getDocs, writeBatch, serverTimestamp } from './lib/firebase-firestore-lite.js';   // 실시간 연결 없이 일반 요청만 쓰는 판: 휴대폰에서 연결이 멈춰 저장이 안 되는 일을 막는다

if (top !== self) { document.body.replaceChildren(); throw new Error('다른 사이트 안에서는 열 수 없음'); }

// 웹용 공개 설정값(비밀이 아님). 데이터 보호는 firestore.rules가 한다.
const fb = initializeApp({ projectId: 'uri-ledger-1f13d9', apiKey: 'AIzaSyB_ZHbL6JnS1YKexSnenOyPYbdfGqT1n-4', appId: '1:672181877975:web:a8befb53aad422d2b7c492' });
const auth = initializeAuth(fb, { persistence: indexedDBLocalPersistence });
const db = getFirestore(fb);
const IDS = ['icKXttirHJdlrKB44vOIH0m5VqB2', 'QvGB3fBVSmgsE7t0fRaO0LSnC1J2'];   // goosle, yuri (firestore.rules와 같아야 함)
const CATS = ['식료품', '배달외식', '생활비', '꾸밈비', '의료비', '교통비', '여행/자기계발', '경조사비', '공과금', '통신/구독', '월세', '보험비', '계모임', '집대출'].map(c => [c, c]);
let ME, YOU, month = today().slice(0, 7);
let expenses = null;                          // 보고 있는 달의 지출. null이면 아직 못 불러옴
let editing = null;                           // 적고 있는 지출. 새 지출이면 isNew
let known = {};                               // 바코드 → { name, cat }

function today() { return new Date().toLocaleDateString('sv'); }
const won = s => Math.trunc(Number(String(s).replace(/[^\d-]/g, ''))) || 0;
const fmt = n => n.toLocaleString() + '원';
const TONE = { 식료품: 'food', 배달외식: 'food', 생활비: 'life', 꾸밈비: 'life', 의료비: 'life', 교통비: 'out', '여행/자기계발': 'out', 경조사비: 'out' };   // 나머지(고정지출)는 회색
const label = uid => (uid === ME ? '나' : '배우자');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const rows = () => [...$('items').children];
const options = (sel, list) => sel.replaceChildren(...list.map(([value, text]) => el('option', { value, textContent: text })));
const read = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
// 응답이 없으면 끊고 한 번 더 시도한다. job은 두 번 실행돼도 결과가 같아야 한다.
async function limit(job, ms = 10000, tries = 2) {
  for (;;) {
    let timer;
    try { return await Promise.race([job(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), ms); })]); }
    catch (err) { if (--tries < 1 || err.message !== 'slow') throw err; }
    finally { clearTimeout(timer); }
  }
}

window.show = id => {
  for (const s of ['boot', 'login', 'home', 'camera', 'busy', 'form', 'settings']) $(s).hidden = s !== id;
  $('appbar').hidden = $('nav').hidden = id !== 'home' && id !== 'settings';
  $('start').hidden = id !== 'home';
  $('goHome').toggleAttribute('aria-current', id === 'home'); $('openSettings').toggleAttribute('aria-current', id === 'settings');
  scrollTo(0, 0);
};
window.say = (id, msg) => { $(id).textContent = msg; };

// ---------- 로그인 ----------
onAuthStateChanged(auth, user => {
  expenses = null; known = {}; editing = null;
  $('list').replaceChildren(); $('items').replaceChildren(); say('raw', ''); Scan.reset();
  if (!user || !IDS.includes(user.uid)) { if (user) signOut(auth); return show('login'); }
  ME = user.uid; YOU = IDS.find(x => x !== ME);
  options($('paidBy'), [[ME, '나'], [YOU, '배우자']]);
  month = today().slice(0, 7);
  show('home'); loadMonth();
});

$('loginForm').onsubmit = async e => {
  e.preventDefault();
  say('loginError', '');
  try {
    await signInWithEmailAndPassword(auth, $('userId').value.trim().toLowerCase() + '@ledger.invalid', $('password').value);
  } catch (err) {
    say('loginError', /network/.test(err.code) ? '인터넷 연결을 확인해 주세요.' : /too-many/.test(err.code) ? '여러 번 틀려서 잠시 막혔어요. 조금 뒤에 다시 해 주세요.' : '아이디나 비밀번호가 맞지 않아요.');
  }
  $('password').value = '';
};

// ---------- 월 화면 ----------
async function loadMonth() {
  const m = month, stale = () => m !== month || !auth.currentUser;
  draw();
  try {
    const list = read(await limit(() => getDocs(query(collection(db, 'expenses'), where('date', '>=', m + '-01'), where('date', '<=', m + '-31')))));
    if (stale()) return;
    expenses = list; say('homeError', ''); draw();
  } catch (err) {
    if (!stale()) say('homeError', `자료를 불러오지 못했어요. 아래 새로고침을 눌러 주세요. (${err.code || err.message})`);
  }
}

function draw() {
  const [y, m] = month.split('-');
  say('month', `${y}년 ${+m}월`);
  if (!expenses) { say('sumAll', '…'); return $('list').replaceChildren(); }
  const all = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.at.seconds - a.at.seconds);
  say('sumAll', fmt(all.reduce((s, e) => s + e.total, 0)));
  const out = [];
  let day = '';
  for (const e of all) {
    if (e.date !== day) {
      day = e.date;
      out.push(el('section', { className: 'card' }, el('h2', { textContent: new Date(day + 'T00:00').toLocaleDateString('ko', { month: 'long', day: 'numeric', weekday: 'short' }) })));
    }
    const cats = [...new Set(e.items.map(i => i.cat))];
    out.at(-1).append(el('button', { className: 'entry', onclick: () => openEntry(e) },
      el('strong', { textContent: e.store || e.memo || e.items[0].name || '이름 없음' }), el('span', { className: 'won', textContent: fmt(e.total) }),
      el('small', {}, el('span', { className: `tag ${TONE[cats[0]] || ''}`, textContent: cats.length > 1 ? `${cats[0]} 외 ${cats.length - 1}` : cats[0] }), `${label(e.paidBy)} 결제`)));
  }
  $('list').replaceChildren(...(out.length ? out : [el('p', { className: 'card note empty', textContent: '이 달에 적은 지출이 없습니다.' })]));
}

function move(n) {
  const [y, m] = month.split('-').map(Number), d = new Date(y, m - 1 + n, 1);
  month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  expenses = null; say('saved', ''); loadMonth();
}
$('prev').onclick = () => move(-1);
$('next').onclick = () => move(1);
$('reload').onclick = () => { say('saved', ''); show('home'); loadMonth(); };
// 배우자가 적은 것은 앱으로 돌아올 때 새로 불러온다
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('home').hidden) loadMonth(); });

// ---------- 지출 적기 ----------
function pick(sel, list, value) {
  options(sel, list);
  if (!value) sel.prepend(el('option', { value: '', textContent: '상품마다 다름' }));
  sel.value = value;
}
const common = (list, key) => (new Set(list.map(i => i[key])).size === 1 ? list[0][key] : '');

function addRow(x) {
  const name = el('input', { value: x.name, placeholder: '상품명', maxLength: 100, ariaLabel: '상품명' });
  const price = el('input', { value: x.amount.toLocaleString(), className: 'won', inputMode: 'numeric', ariaLabel: '금액', oninput: check });
  const cat = el('select', { className: 'rowCat', ariaLabel: '분류', onchange: refreshCommon });
  options(cat, CATS); cat.value = x.cat;
  const li = el('li', { className: x.look ? 'look' : '' }, name, price, el('button', { textContent: '✕', ariaLabel: '품목 삭제', onclick: () => { li.remove(); refreshCommon(); check(); } }), cat);
  if (x.qty > 1) li.append(el('small', { textContent: `${x.qty}개` }));
  li.dataset.code = x.code || ''; li.dataset.qty = x.qty || 1;
  $('items').append(li);
}

// who는 지금 모두 공동. 개인 지출을 붙일 때 기존 기록을 고치지 않아도 되도록 함께 저장한다
const formItems = () => rows().map(li => ({
  name: li.children[0].value.trim(), amount: won(li.children[1].value), cat: li.querySelector('.rowCat').value,
  who: 'both', qty: +li.dataset.qty, code: li.dataset.code,
}));

function refreshCommon() {
  const list = formItems();
  if (list.length) pick($('cat'), CATS, common(list, 'cat'));
}
$('cat').onchange = () => { if ($('cat').value) rows().forEach(li => { li.querySelector('.rowCat').value = $('cat').value; }); refreshCommon(); };

function check() {
  const n = rows().length, sum = formItems().reduce((s, i) => s + i.amount, 0), total = won($('total').value), diff = total - sum, box = $('check');
  box.hidden = !n && !Scan.active;
  box.className = total && !diff ? '' : 'bad';
  box.textContent = !total ? (Scan.active ? '결제금액을 못 읽었어요. 영수증이 길면 아래쪽을 이어서 찍어 주세요.' : '결제금액을 비워 두면 품목 합계로 저장합니다.')
    : !diff ? `품목 합계와 결제금액이 ${fmt(total)}으로 일치합니다`
    : `품목 합계 ${fmt(sum)} · 결제금액과 ${fmt(Math.abs(diff))} 차이. 그대로 저장하면 차이는 "${diff > 0 ? '기타' : '할인'}" 품목으로 들어갑니다.`;
  $('more').hidden = !Scan.active;
  $('more').className = total && !diff ? '' : 'primary';
}
$('total').oninput = check;

function openForm(e, title) {
  for (const id of ['formError', 'homeError', 'saved']) say(id, '');
  say('formTitle', title);
  $('date').value = e.date; $('store').value = e.store; $('memo').value = e.memo; $('total').value = e.total ? e.total.toLocaleString() : '';
  $('paidBy').value = e.paidBy;
  // 품목 없이 금액만 적은 지출은 이름 없는 품목 하나로 저장돼 있다 → 다시 열 때도 금액 칸만 보여 준다
  const plain = e.items.length === 1 && !e.items[0].name && !e.items[0].code;
  $('items').replaceChildren(); if (!plain) e.items.forEach(addRow);
  pick($('cat'), CATS, e.items.length ? common(e.items, 'cat') : '식료품');
  $('remove').hidden = !!editing.isNew; $('rawBox').hidden = !Scan.active; $('save').disabled = false;
  check(); show('form');
}
const newEntry = () => ({ id: doc(collection(db, 'expenses')).id, isNew: true });

$('start').onclick = () => { editing = null; say('saved', ''); Scan.start(); };
$('more').onclick = () => Scan.more();
$('manual').onclick = () => {
  Scan.reset(); editing = newEntry();
  openForm({ date: month === today().slice(0, 7) ? today() : month + '-01', store: '', memo: '', total: 0, paidBy: ME, items: [] }, '지출 적기');
};
function openEntry(e) {
  Scan.reset(); editing = e;
  openForm(e, '지출 고치기');
}

window.onScan = async (r, info) => {
  const keep = editing?.isNew && rows().length;   // 이어 찍은 경우 이미 고른 값을 유지
  const codes = [...new Set(r.items.map(i => i.code).filter(c => /^\d{12,14}$/.test(c) && !known[c]))];
  // 전에 고친 이름을 불러온다. 늦으면 읽은 이름 그대로 보여 준다
  await limit(() => Promise.all(codes.map(async c => { const d = await getDoc(doc(db, 'products', c)); if (d.exists()) known[c] = d.data(); })), 4000, 1).catch(() => {});
  const cat = (keep && $('cat').value) || '식료품';
  editing ||= newEntry();
  say('raw', r.text); say('info', info);
  openForm({
    date: r.date || (keep && $('date').value) || today(), store: r.store || (keep ? $('store').value : ''), memo: keep ? $('memo').value : '', total: r.total,
    paidBy: keep ? $('paidBy').value : ME,
    items: r.items.map(i => ({ code: i.code, qty: i.qty, amount: i.amount - i.discount, name: known[i.code]?.name || i.name, cat: known[i.code]?.cat || cat, look: !known[i.code] && (i.check || !/[가-힣]/.test(i.name)) })),
  }, '영수증 확인');
  if (!r.date) say('formError', '날짜를 못 읽었어요. 맞는지 확인해 주세요.');
};

const sameDay = async (date, total) => read(await getDocs(query(collection(db, 'expenses'), where('date', '==', date)))).find(e => e.id !== editing.id && e.total === total);

// 바코드가 있고 이름이나 분류가 기억과 다르면 새로 기억한다
const learn = i => /^\d{12,14}$/.test(i.code) && i.name && (known[i.code]?.name !== i.name || known[i.code]?.cat !== i.cat);

$('save').onclick = async () => {
  const date = $('date').value, store = $('store').value.trim(), memo = $('memo').value.trim(), paidBy = $('paidBy').value, e = editing;
  const items = formItems().filter(i => i.name || i.amount), sum = items.reduce((s, i) => s + i.amount, 0), total = won($('total').value) || sum;
  if (!/^20\d\d-\d\d-\d\d$/.test(date)) return say('formError', '날짜를 정해 주세요.');
  if (!total) return say('formError', '금액을 적어 주세요.');
  // 품목 합계와 결제금액이 늘 같아야 분류별·사람별 합계가 맞는다
  if (total !== sum) items.push({ name: items.length ? (total > sum ? '기타' : '할인') : '', amount: total - sum, cat: $('cat').value || items[0].cat, who: 'both', qty: 1, code: '' });
  if (items.length > 200) return say('formError', '품목이 너무 많아요.');
  $('save').disabled = true; say('formError', '저장하는 중');
  try {
    if (e.isNew && !e.sent) {
      const same = await limit(() => sameDay(date, total));
      if (same && !confirm(`${date}에 같은 금액(${fmt(total)})이 이미 있어요${same.store ? ` (${same.store})` : ''}. 그래도 저장할까요?`)) { say('formError', ''); $('save').disabled = false; return; }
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
  if (!confirm(`${e.store || '이 지출'} ${fmt(e.total)}을 삭제할까요? 되돌릴 수 없습니다.`)) return;
  try {
    await limit(() => writeBatch(db).delete(doc(db, 'expenses', e.id)).commit());
    done(e.date, '삭제했습니다.');
  } catch (err) { trouble(err, '삭제'); }
};

function done(date, msg) {
  Scan.reset(); editing = null;
  if (month !== date.slice(0, 7)) { month = date.slice(0, 7); expenses = null; }
  say('saved', msg); setTimeout(() => say('saved', ''), 3000);
  show('home'); loadMonth();
}
function trouble(err, what) {
  $('save').disabled = false;
  say('formError', err.message === 'slow' ? `서버가 답하지 않아 ${what}됐는지 확인하지 못했어요. 다시 눌러도 두 번 들어가지 않습니다.` : `${what}하지 못했어요. (${err.code || err.message})`);
}

$('add').onclick = () => { addRow({ name: '', amount: 0, cat: $('cat').value || '식료품' }); refreshCommon(); check(); };
$('cancel').onclick = () => { Scan.reset(); editing = null; show('home'); };
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText([$('info').textContent, $('check').textContent, $('raw').textContent].join('\n')); say('copy', '복사했어요'); } catch { say('copy', '복사 실패 · 글자를 직접 선택해 주세요'); }
  setTimeout(() => say('copy', '인식 결과 복사'), 2000);
};

// ---------- 설정 ----------
$('openSettings').onclick = () => {
  const id = auth.currentUser.email.split('@')[0];
  say('whoami', `로그인한 아이디: ${id}`); say('settingsMsg', ''); $('pwUser').value = id; show('settings');
};
$('goHome').onclick = () => { show('home'); loadMonth(); };
$('pwForm').onsubmit = async e => {
  e.preventDefault();
  const user = auth.currentUser;
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, $('pwOld').value));
    await updatePassword(user, $('pwNew').value);
    say('settingsMsg', '비밀번호를 바꿨습니다.');
  } catch (err) { say('settingsMsg', /credential|wrong-password/.test(err.code) ? '지금 비밀번호가 맞지 않아요.' : `바꾸지 못했어요. (${err.code})`); }
  $('pwOld').value = $('pwNew').value = '';
};
$('logout').onclick = () => signOut(auth);
