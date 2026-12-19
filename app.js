import { initializeApp } from './lib/firebase-app.js';
import { initializeAuth, indexedDBLocalPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from './lib/firebase-auth.js';
import { getFirestore, collection, doc, query, where, onSnapshot, getDoc, getDocs, setDoc, writeBatch, serverTimestamp } from './lib/firebase-firestore.js';

if (top !== self) { document.body.replaceChildren(); throw new Error('다른 사이트 안에서는 열 수 없음'); }

// 웹용 공개 설정값(비밀이 아님). 데이터 보호는 firestore.rules가 한다.
const fb = initializeApp({ projectId: 'uri-ledger-1f13d9', apiKey: 'AIzaSyB_ZHbL6JnS1YKexSnenOyPYbdfGqT1n-4', appId: '1:672181877975:web:a8befb53aad422d2b7c492' });
const auth = initializeAuth(fb, { persistence: indexedDBLocalPersistence });
const db = getFirestore(fb);
const IDS = ['icKXttirHJdlrKB44vOIH0m5VqB2', 'QvGB3fBVSmgsE7t0fRaO0LSnC1J2'];   // goosle, yuri (firestore.rules와 같아야 함)
const CATS = ['식료품', '배달외식', '생활비', '꾸밈비', '의료비', '교통비', '여행/자기계발', '경조사비', '공과금', '통신/구독', '월세', '보험비', '계모임', '집대출'].map(c => [c, c]);
const VIS = { all: '전부 공개', sum: '합계만 공개', private: '비공개' };
const VIS_NOTE = { all: '내 개인 품목도 배우자에게 보입니다.', sum: '내 개인 품목은 배우자에게 월 합계 금액만 보입니다.', private: '내 개인 품목은 배우자에게 금액도, 있다는 사실도 보이지 않습니다.' };

let ME, YOU, defaultVis = 'sum', month = today().slice(0, 7), stops = [];
let shared = [], mine = [], yourHidden = 0;   // 보고 있는 달의 자료
let editing = null;                           // 적고 있는 지출. 새 지출이면 isNew
let known = {};                               // 바코드 → { name, cat }

function today() { return new Date().toLocaleDateString('sv'); }
const won = s => Math.trunc(Number(String(s).replace(/[^\d-]/g, ''))) || 0;
const fmt = n => n.toLocaleString() + '원';
const label = who => (who === 'both' ? '공동' : who === ME ? '나' : '배우자');
const WHO = () => [['both', '공동'], [ME, '나'], [YOU, '배우자']];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const rows = () => [...$('items').children];
const options = (sel, list) => sel.replaceChildren(...list.map(([value, text]) => el('option', { value, textContent: text })));
const read = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
const limit = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), 12000))]);

window.show = id => { for (const s of ['boot', 'login', 'home', 'camera', 'busy', 'form', 'settings']) $(s).hidden = s !== id; scrollTo(0, 0); };
window.say = (id, msg) => { $(id).textContent = msg; };

// ---------- 로그인 ----------
onAuthStateChanged(auth, async user => {
  stops.forEach(f => f()); stops = []; shared = []; mine = []; known = {}; yourHidden = 0; editing = null;
  $('list').replaceChildren(); $('items').replaceChildren(); say('raw', ''); Scan.reset();
  if (!user || !IDS.includes(user.uid)) { if (user) signOut(auth); return show('login'); }
  ME = user.uid; YOU = IDS.find(x => x !== ME);
  options($('paidBy'), [[ME, '나'], [YOU, '배우자']]);
  for (const s of ['vis', 'defaultVis']) options($(s), Object.entries(VIS));
  month = today().slice(0, 7); defaultVis = 'sum';
  show('home'); watchMonth();
  try { defaultVis = (await getDoc(doc(db, 'personal', ME, 'settings', 'main'))).data()?.vis || 'sum'; } catch { /* 기본값으로 계속 */ }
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
const PERSONAL = () => ['personal', ME, 'expenses'];
const inMonth = (path, m) => query(collection(db, ...path), where('date', '>=', m + '-01'), where('date', '<=', m + '-31'));

function watchMonth() {
  stops.forEach(f => f());
  shared = []; mine = []; yourHidden = 0;
  draw();
  const m = month, bad = () => say('homeError', '자료를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.');
  stops = [
    onSnapshot(inMonth(['expenses'], m), s => { shared = read(s); draw(); }, bad),
    onSnapshot(inMonth(PERSONAL(), m), s => { mine = read(s); draw(); }, bad),
    onSnapshot(doc(db, 'sums', `${YOU}_${m}`), s => { yourHidden = s.data()?.total || 0; draw(); }, bad),
  ];
  syncSum(m).catch(() => {});   // 지난번에 합계 갱신이 끊겼더라도 여기서 맞춰진다
}

// "합계만 공개" 지출의 월 합계를 내 자료에서 다시 계산해 배우자에게 보이는 값과 맞춘다.
async function syncSum(m) {
  const total = read(await getDocs(inMonth(PERSONAL(), m))).reduce((s, d) => s + (d.vis === 'sum' ? d.total : 0), 0);
  const ref = doc(db, 'sums', `${ME}_${m}`), old = (await getDoc(ref)).data()?.total ?? 0;
  if (old !== total) await setDoc(ref, { month: m, total });
}

// 한 지출은 공유 문서와 내 비공개 문서로 나뉘어 있을 수 있다(같은 id). 화면에서는 하나로 보여 준다.
function merged(a, b) {
  const map = new Map(a.map(x => [x.id, x]));
  for (const x of b) {
    const s = map.get(x.id);
    map.set(x.id, { ...x, ...s, vis: x.vis, items: [...(s?.items || []), ...x.items], total: (s?.total || 0) + x.total });
  }
  return [...map.values()];
}

function draw() {
  const time = e => e.at?.seconds ?? 9e12;   // 방금 저장해 서버 시각이 아직 없는 것은 맨 위
  const all = merged(shared, mine).sort((a, b) => b.date.localeCompare(a.date) || time(b) - time(a));
  const sum = { both: 0, [ME]: 0, [YOU]: yourHidden };
  for (const e of all) for (const i of e.items) sum[i.who] += i.amount;
  const [y, m] = month.split('-');
  say('month', `${y}년 ${+m}월`);
  say('sumAll', fmt(sum.both + sum[ME] + sum[YOU])); say('sumBoth', fmt(sum.both)); say('sumMe', fmt(sum[ME])); say('sumYou', fmt(sum[YOU]));
  say('sumNote', yourHidden ? `배우자 금액에는 합계만 공개한 ${fmt(yourHidden)}이 들어 있습니다.` : '');
  const out = [];
  let day = '';
  for (const e of all) {
    if (e.date !== day) { day = e.date; out.push(el('h2', { textContent: new Date(day + 'T00:00').toLocaleDateString('ko', { month: 'long', day: 'numeric', weekday: 'short' }) })); }
    const whos = [...new Set(e.items.map(i => label(i.who)))].join('·'), cats = [...new Set(e.items.map(i => i.cat))];
    const info = [whos, cats.length > 2 ? `${cats[0]} 외 ${cats.length - 1}` : cats.join('·'), `${label(e.paidBy)} 결제`, VIS[e.vis]].filter(Boolean).join(' · ');
    out.push(el('button', { className: 'entry', onclick: () => openEntry(e) },
      el('strong', { textContent: e.store || e.memo || e.items[0].name || '이름 없음' }), el('span', { className: 'won', textContent: fmt(e.total) }), el('small', { textContent: info })));
  }
  $('list').replaceChildren(...(out.length ? out : [el('p', { className: 'note empty', textContent: '이 달에 적은 지출이 없습니다.' })]));
}

function move(n) {
  const [y, m] = month.split('-').map(Number), d = new Date(y, m - 1 + n, 1);
  month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  say('saved', ''); watchMonth();
}
$('prev').onclick = () => move(-1);
$('next').onclick = () => move(1);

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
  const cat = el('select', { className: 'rowCat', ariaLabel: '분류', onchange: refreshCommon }), who = el('select', { className: 'rowWho', ariaLabel: '누구 몫', onchange: refreshCommon });
  options(cat, CATS); options(who, WHO());
  cat.value = x.cat; who.value = x.who;
  const li = el('li', { className: x.look ? 'look' : '' }, name, price, el('button', { textContent: '✕', ariaLabel: '품목 삭제', onclick: () => { li.remove(); refreshCommon(); check(); } }), cat, who);
  if (x.qty > 1) li.append(el('small', { textContent: `${x.qty}개` }));
  li.dataset.code = x.code || ''; li.dataset.qty = x.qty || 1;
  $('items').append(li);
}

const formItems = () => rows().map(li => ({
  name: li.children[0].value.trim(), amount: won(li.children[1].value), cat: li.querySelector('.rowCat').value,
  who: li.querySelector('.rowWho').value, qty: +li.dataset.qty, code: li.dataset.code,
}));

function refreshCommon() {
  const list = formItems();
  if (list.length) { pick($('who'), WHO(), common(list, 'who')); pick($('cat'), CATS, common(list, 'cat')); }
  refreshVis();
}
function refreshVis() {
  // 숨길 수 있는 것은 내가 내고 내가 쓴 것뿐. 나머지는 배우자도 알아야 서로 낼 돈이 맞는다.
  const list = formItems(), can = $('paidBy').value === ME && (list.length ? list.some(i => i.who === ME) : $('who').value === ME), vis = $('vis').value;
  $('visRow').hidden = !can;
  say('visNote', can ? VIS_NOTE[vis] + (vis !== 'all' && list.some(i => i.who !== ME) ? ' 상호와 메모는 다른 품목과 함께 보입니다.' : '') : '');
}
$('who').onchange = () => { if ($('who').value) rows().forEach(li => { li.querySelector('.rowWho').value = $('who').value; }); refreshCommon(); };
$('cat').onchange = () => { if ($('cat').value) rows().forEach(li => { li.querySelector('.rowCat').value = $('cat').value; }); refreshCommon(); };
$('paidBy').onchange = $('vis').onchange = refreshVis;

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
  $('paidBy').value = e.paidBy; $('vis').value = e.vis;
  // 품목 없이 금액만 적은 지출은 이름 없는 품목 하나로 저장돼 있다 → 다시 열 때도 금액 칸만 보여 준다
  const plain = e.items.length === 1 && !e.items[0].name && !e.items[0].code;
  $('items').replaceChildren(); if (!plain) e.items.forEach(addRow);
  pick($('who'), WHO(), e.items.length ? common(e.items, 'who') : 'both');
  pick($('cat'), CATS, e.items.length ? common(e.items, 'cat') : '식료품');
  $('remove').hidden = !!editing.isNew; $('rawBox').hidden = !Scan.active; $('save').disabled = false;
  refreshVis(); check(); show('form');
}
const newEntry = () => ({ id: doc(collection(db, 'expenses')).id, isNew: true });

$('start').onclick = () => { editing = null; say('saved', ''); Scan.start(); };
$('more').onclick = () => Scan.more();
$('manual').onclick = () => {
  Scan.reset(); editing = newEntry();
  openForm({ date: month === today().slice(0, 7) ? today() : month + '-01', store: '', memo: '', total: 0, paidBy: ME, vis: defaultVis, items: [] }, '지출 적기');
};
function openEntry(e) {
  Scan.reset(); editing = e;
  // 내 개인 품목이 공유 문서에 있었다면 전부 공개로 적은 것이다
  openForm({ ...e, vis: e.vis || (e.items.some(i => i.who === ME) ? 'all' : defaultVis) }, '지출 고치기');
}

window.onScan = async (r, info) => {
  const keep = editing?.isNew && rows().length;   // 이어 찍은 경우 이미 고른 값을 유지
  const codes = [...new Set(r.items.map(i => i.code).filter(c => /^\d{12,14}$/.test(c) && !known[c]))];
  // 전에 고친 이름을 불러온다. 내 비공개 쪽에 있으면 그것이 우선
  await limit(Promise.all(codes.map(async c => {
    const [a, b] = await Promise.all([getDoc(doc(db, 'products', c)), getDoc(doc(db, 'personal', ME, 'products', c))]);
    if (a.exists() || b.exists()) known[c] = { ...a.data(), ...b.data() };
  }))).catch(() => {});
  const who = (keep && $('who').value) || 'both', cat = (keep && $('cat').value) || '식료품';
  editing ||= newEntry();
  say('raw', r.text); say('info', info);
  openForm({
    date: r.date || (keep && $('date').value) || today(), store: r.store || (keep ? $('store').value : ''), memo: keep ? $('memo').value : '', total: r.total,
    paidBy: keep ? $('paidBy').value : ME, vis: keep ? $('vis').value : defaultVis,
    items: r.items.map(i => ({ code: i.code, qty: i.qty, amount: i.amount - i.discount, name: known[i.code]?.name || i.name, cat: known[i.code]?.cat || cat, who, look: !known[i.code] && (i.check || !/[가-힣]/.test(i.name)) })),
  }, '영수증 확인');
  if (!r.date) say('formError', '날짜를 못 읽었어요. 맞는지 확인해 주세요.');
};

async function sameDay(date, total) {
  const on = path => getDocs(query(collection(db, ...path), where('date', '==', date)));
  const [a, b] = await Promise.all([on(['expenses']), on(PERSONAL())]);
  return merged(read(a), read(b)).find(e => e.id !== editing.id && e.total === total);
}

$('save').onclick = async () => {
  const date = $('date').value, store = $('store').value.trim(), memo = $('memo').value.trim(), paidBy = $('paidBy').value, vis = $('vis').value;
  const items = formItems().filter(i => i.name || i.amount), sum = items.reduce((s, i) => s + i.amount, 0), total = won($('total').value) || sum;
  if (!/^20\d\d-\d\d-\d\d$/.test(date)) return say('formError', '날짜를 정해 주세요.');
  if (!total) return say('formError', '금액을 적어 주세요.');
  // 품목 합계와 결제금액이 늘 같아야 분류별·사람별 합계가 맞는다
  if (total !== sum) items.push({ name: items.length ? (total > sum ? '기타' : '할인') : '', amount: total - sum, cat: $('cat').value || items[0].cat, who: $('who').value || 'both', qty: 1, code: '' });
  if (items.length > 200) return say('formError', '품목이 너무 많아요.');
  const hide = i => i.who === ME && paidBy === ME && vis !== 'all';
  const parts = [items.filter(i => !hide(i)), items.filter(hide)], e = editing;
  $('save').disabled = true; say('formError', '저장하는 중');
  try {
    if (e.isNew && !e.sent) {
      const same = await limit(sameDay(date, total));
      if (same && !confirm(`${date}에 같은 금액(${fmt(total)})이 이미 있어요${same.store ? ` (${same.store})` : ''}. 그래도 저장할까요?`)) { say('formError', ''); $('save').disabled = false; return; }
    }
    const batch = writeBatch(db), base = { date, store, memo, paidBy, by: ME, at: serverTimestamp() };
    const refs = [doc(db, 'expenses', e.id), doc(db, ...PERSONAL(), e.id)];
    parts.forEach((list, k) => {
      if (list.length) batch.set(refs[k], { ...base, total: list.reduce((s, i) => s + i.amount, 0), items: list, ...(k ? { vis } : {}) });
      else if (!e.isNew || e.sent) batch.delete(refs[k]);
      // 이름·분류 기억. 비공개 품목의 이름은 배우자가 볼 수 없는 곳에 둔다
      for (const i of list) {
        if (!/^\d{12,14}$/.test(i.code) || !i.name || (known[i.code]?.name === i.name && known[i.code]?.cat === i.cat)) continue;
        known[i.code] = { name: i.name, cat: i.cat };
        batch.set(k ? doc(db, 'personal', ME, 'products', i.code) : doc(db, 'products', i.code), known[i.code]);
      }
    });
    e.sent = true;
    await limit(batch.commit());
    await syncMonths(e.date, date);
    done(date, '저장했습니다.');
  } catch (err) { trouble(err, '저장'); }
};

$('remove').onclick = async () => {
  const e = editing;
  if (!confirm(`${e.store || '이 지출'} ${fmt(e.total)}을 삭제할까요? 되돌릴 수 없습니다.`)) return;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'expenses', e.id)); batch.delete(doc(db, ...PERSONAL(), e.id));
    await limit(batch.commit());
    await syncMonths(e.date);
    done(e.date, '삭제했습니다.');
  } catch (err) { trouble(err, '삭제'); }
};

async function syncMonths(...dates) {
  // 실패해도 지출 자체는 저장됐고, 그 달을 다시 열 때 맞춰진다
  for (const m of new Set(dates.filter(Boolean).map(d => d.slice(0, 7)))) await limit(syncSum(m)).catch(() => {});
}
function done(date, msg) {
  Scan.reset(); editing = null;
  if (month !== date.slice(0, 7)) { month = date.slice(0, 7); watchMonth(); }
  say('saved', msg); show('home');
}
function trouble(err, what) {
  $('save').disabled = false;
  say('formError', err.message === 'slow' ? `연결이 느려 ${what}됐는지 확인하지 못했어요. 연결을 확인하고 다시 눌러 주세요(두 번 들어가지 않습니다).` : `${what}하지 못했어요. (${err.code || err.message})`);
}

$('add').onclick = () => { addRow({ name: '', amount: 0, cat: $('cat').value || '식료품', who: $('who').value || 'both' }); refreshCommon(); check(); };
$('cancel').onclick = () => { Scan.reset(); editing = null; show('home'); };
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText([$('info').textContent, $('check').textContent, $('raw').textContent].join('\n')); say('copy', '복사했어요'); } catch { say('copy', '복사 실패 · 글자를 직접 선택해 주세요'); }
  setTimeout(() => say('copy', '인식 결과 복사'), 2000);
};

// ---------- 설정 ----------
$('openSettings').onclick = () => {
  const id = auth.currentUser.email.split('@')[0];
  say('whoami', `로그인한 아이디: ${id}`); say('settingsMsg', ''); $('pwUser').value = id; $('defaultVis').value = defaultVis; show('settings');
};
$('closeSettings').onclick = () => show('home');
$('defaultVis').onchange = async () => {
  const vis = $('defaultVis').value;
  try { await limit(setDoc(doc(db, 'personal', ME, 'settings', 'main'), { vis })); defaultVis = vis; say('settingsMsg', '저장했습니다.'); } catch { $('defaultVis').value = defaultVis; say('settingsMsg', '저장하지 못했어요. 다시 해 주세요.'); }
};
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
