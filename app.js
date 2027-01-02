import { indexedDBLocalPersistence, browserSessionPersistence, setPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut } from './lib/firebase-auth.js';
import { collection, doc, query, where, getDoc, getDocs, getCount, orderBy, limit as first, writeBatch, serverTimestamp } from './lib/firebase-firestore-lite.js';
import { auth, db, NAMES, NICK, BOT, full, why, limit, signal, face, readFace, saveFace, canPush, pushSub, pushRef, pushOff, changePw, logOut } from './base.js?v=4';
import { UNSORTED, yy, pace, shopStats, sum, only, kindOf, CATS_IN, CATS_SAVE, addMonth, daysIn, dueDate, nextDay, toLunar, toSolar, VALUED, worth, keepValue, assetLine, payout, added, setCats, labelOf, holidays, budgetSpent, earned, saved, taken, isTaken, moved, byCat, csv, splitVol, joinVol, GIFT_OUT, GIFT_IN, isGift, SIDES, sideOf, person, gifts, span, report, isBirth, feastColor } from './calc.js?v=62';

// 가계부 두 개: us 공동(두 사람), me 개인(firestore.rules의 personal/<uid> 아래라 본인만 읽는다). 자료가 섞이지 않게 바꿀 때는 앱을 새로 연다.
// 개인은 지금 쓰지 않아 주석으로 꺼 두었다. 주석만 풀면 바꾸기 메뉴까지 함께 돌아온다(저장된 개인 내역은 그대로 있다)
const BOOKS = { us: ['캐시북', '공동 · 2명'], /* me: ['내 가계부', '개인 · 나만 보기'] */ }, book = localStorage.book in BOOKS ? localStorage.book : 'us', mine = book === 'me';
const at = p => (mine ? ['personal', ME, ...p] : p), ref = (...p) => doc(db, ...at(p)), col = name => collection(db, ...at([name]));
const IDS = Object.keys(NAMES);
// 분류 → [아이콘 선, 색]. 색은 흰 글자가 읽히는 진하기로 고를 것(캘린더 칸·구슬 위에 흰 글자를 얹는다)
const HOUSE = 'M4 20V9l8-5 8 5v11zM9 20v-6h6v6', PIG = 'M12 4v10M8 10l4 4 4-4M4 19h16', CHART = 'M3 17l6-6 4 4 8-9M15 6h6v6', KEY = 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8M11 12l9-9M16 7l3 3', SPROUT = 'M12 21v-9M12 12c0-5 3-7 8-7 0 5-3 7-8 7M12 15c0-4-3-6-8-6 0 4 3 6 8 6', BANK = 'M3 9l9-5 9 5zM5 20h14M7 10v7M12 10v7M17 10v7', COIN = 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v8M8 12h8', SWAP = 'M4 8h15l-4-4M20 16H5l4 4';
const ICON = {
  식료품: ['M4 9h16l-2 11H6zM8 9l3-5M16 9l-3-5', '#0b7d52'], 배달외식: ['M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-3 3-3 8 0 9v9', '#d03f1b'], 생활비: ['M8 3h8v4H8zM8 7c-3 3-3 14-1 14h10c2 0 2-11-1-14M9 14h6', '#7a5a2e'],
  꾸밈비: ['M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z', '#c2307a'], 의료비: ['M12 5v14M5 12h14', '#b3264a'], 교통비: ['M4 16v-4l2-6h12l2 6v4zM4 12h16M7 16v3M17 16v3', '#0b78a0'], '여행/자기계발': ['M3 12l18-8-6 16-3-7z', '#0a7a80'],
  경조사비: ['M3 6h18v12H3zM3 7l9 7 9-7', '#98409b'], 공과금: ['M13 3L5 14h6l-1 7 8-11h-6z', '#a86000'], '통신/구독': ['M7 3h10v18H7zM11 18h2', '#4b5bb5'], 월세: [HOUSE, '#5a6378'], 보험비: ['M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', '#3f6f3a'],
  계모임: ['M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 20c0-4 2-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M17 14c3 0 4 3 4 6', '#8a5a00'], 집대출: [BANK, '#2146e0'],
  고정수입: ['M4 6l4 12 4-12 4 12 4-12M3 11h18', '#0b7d52'], 부수입: [COIN, '#0b7d52'], [GIFT_IN]: ['M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9C8 9 7 4 10 4c2 0 2 5 2 5s0-5 2-5c3 0 2 5-2 5', '#0b7d52'], 예적금: [PIG, '#6a4be0'], 연금저축: [SPROUT, '#6a4be0'], 주식코인: [CHART, '#6a4be0'], 청약: [KEY, '#6a4be0'], 현금이체: [SWAP, '#6a4be0'] };
const RECEIPT = ['M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', '#5a6378'];
// 앱에서 추가한 분류의 모양. 수입·저축은 구분마다 한 색, 지출은 추가한 순서대로 색을 돌려 쓴다
const TAG = 'M4 4h8l8 8-8 8-8-8zM8 8v0', TAG_COLORS = ['#9c4221', '#1f6f6a', '#7b3fa0', '#4a6b1f', '#345a8a', '#a03050'];
// 아이콘 고르기에 나오는 모양. 이름이 그대로 저장되므로 바꾸거나 지우지 말 것
const GLYPH = { ...Object.fromEntries(Object.entries(ICON).map(([k, [d]]) => [k, d])), 태그: TAG, 영수증: RECEIPT[0], 케이크: 'M4 20h16v-8H4zM4 16h16M12 12V8M12 5v0', 하트: 'M12 20C5 15 3 12 3 9a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 3-2 6-9 11z', 달력: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', 반복: 'M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5',
  커피: 'M5 8h12v7a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10h2a2 2 0 0 1 0 5h-2M9 3v2M13 3v2', 발바닥: 'M12 12c-3 0-6 3-6 6 0 3 3 2 6 2s6 1 6-2c0-3-3-6-6-6M5 10v1M9 5v2M15 5v2M19 10v1', 옷: 'M8 4L3 8l2 4 2-1v9h10v-9l2 1 2-4-5-4c-1 3-7 3-8 0z',
  책: 'M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2 2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14', 운동: 'M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12', 음악: 'M9 18V5l10-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3M19 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3', 별: 'M12 3l3 6 6 1-4.5 4.5 1 6.5-5.5-3-5.5 3 1-6.5L3 10l6-1z', 얼굴: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9 10v0M15 10v0M8 14c2 3 6 3 8 0' };
const lookOf = cat => { const [d, c] = baseLook(cat), l = added.look[cat] || {}; return [GLYPH[l.icon] || d, l.color || c]; };   // 직접 고른 것이 먼저
const tagLook = (kind, i) => [TAG, { in: '#0b7d52', save: '#6a4be0' }[kind] || TAG_COLORS[i % TAG_COLORS.length]];
const SIDE_COLOR = { 유리: '#c2417c', 구슬: '#2563a8', 공동: '#0b7d52' }, giftLook = (kind, side) => [ICON[kind === 'in' ? GIFT_IN : GIFT_OUT][0], SIDE_COLOR[side] || SIDE_COLOR.공동];
const baseLook = cat => ICON[cat] || (isGift(cat) ? giftLook(kindOf(cat), sideOf(cat)) : ['out', 'in', 'save'].some(k => added[k].includes(cat)) ? tagLook(kindOf(cat), added.out.indexOf(cat)) : RECEIPT);
const CATS = { out: Object.keys(ICON).filter(c => kindOf(c) === 'out'), in: CATS_IN, save: CATS_SAVE };
const KINDS = { out: '지출', in: '수입', save: '저축' };
// 고를 수 있는 분류. keep은 뺀 분류라도 이미 쓰고 있어 보여 줄 것
const catsOf = (k, keep) => [...CATS[k], ...added[k]].filter(c => c === keep || !added.hide.includes(c));
// 고르는 화면의 지출 분류는 두 묶음. 추가한 분류는 생활에 들어간다
const MONTHLY = ['월세', '집대출', '공과금', '통신/구독', '보험비', '계모임'], LIVING = ['식료품', '배달외식', '생활비', '교통비', '꾸밈비', '의료비', '여행/자기계발', '경조사비'];
const BILLS = ['공과금', '집대출', '월세'], RENT = '월세';   // 월세는 절반씩 자동이체라 합계에만 넣고 절반에서는 뺀다(봇 정산에는 월세가 아예 없음)

let ME, month = today().slice(0, 7);
let assets = [], linked = null, flows = [];   // 자산, 자산 id → 연결된 기록 합계(아직 못 불러왔으면 null), 연결된 기록
let days = [];                                // 기념일
const SKIP = ['공과금'];   // 예산에 안 넣는 분류의 기본값
let skip = SKIP;
let expenses = null, budget = 0;  // 홈에서 보고 있는 달의 자료. expenses가 null이면 아직 못 불러옴
let half = null;                              // 통계: 최근 6개월 내역
let seen = new Map();                         // 달 → 받아 둔 내역. 달을 넘기면 이것을 바로 보여 주고 뒤에서 다시 읽는다
let all = null;                               // 검색·내보내기용 전체 지출
let picked = '';                              // 캘린더에서 고른 날짜
let editing = null, clean = '';               // 적고 있는 지출(새 지출이면 isNew), 열었을 때의 내용
let cur = 'boot', from = 'home';              // 지금 화면, 입력·자산 화면을 닫으면 돌아갈 화면
let known = {};                               // 바코드 → { name, cat }

function today() { return new Date().toLocaleDateString('sv'); }
const won = s => Math.trunc(Number(String(s).replace(/[^\d-]/g, ''))) || 0;
const fmt = n => n.toLocaleString() + '원';
const short = n => (Math.abs(n) < 10000 ? n.toLocaleString() : `${+(n / 10000).toFixed(Math.abs(n) < 100000 ? 1 : 0)}만`);
const dayName = (d, year) => yy(new Date(d + 'T00:00').toLocaleDateString('ko', { year: year ? 'numeric' : undefined, month: 'long', day: 'numeric', weekday: 'short' }));
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const options = (sel, list) => sel.replaceChildren(...list.map(([value, text]) => el('option', { value, textContent: text })));
const svg = (tag, attrs, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
const tint = (e, color) => { e.style.setProperty('--c', color); return e; };
const colorOf = cat => lookOf(cat)[1];
// 고른 색이 밝으면 그 위의 흰 글자가 안 보이므로 검은 글자로 바꾼다
const isLight = (c = '') => { const n = parseInt(c.slice(1), 16); return (n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114 > 150; };
const bead = ([d, color]) => tint(el('span', { className: 'cico', ariaHidden: 'true' }, svg('svg', { viewBox: '0 0 24 24', class: 'ico' }, svg('path', { d }))), color);
const icon = cat => bead(lookOf(cat));
const skeleton = n => Array.from({ length: n }, () => el('div', { className: 'card skeleton', ariaHidden: 'true' }));
const read = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
const loadFail = err => (err.code === 'resource-exhausted' ? full() : `자료를 불러오지 못했어요. 오른쪽 위 새로고침을 눌러 주세요. (${why(err)})`);

// ---------- 화면 틀 ----------
const TITLE = { home: BOOKS[book][0], gift: '경조사', report: '통계', calendar: '캘린더', stats: '통계', search: '검색', settings: '설정', assets: '자산', busy: '' };   // 읽는 화면은 가운데 안내 문구가 있어 제목을 비운다
const TAB = { home: 'goHome', calendar: 'goCal', stats: 'goStats', search: 'goSearch', settings: 'openSettings' };
const LOAD = { home: loadMonth, calendar: loadMonth, stats: loadStats, search: loadSearch, settings: loadSettings, assets: loadAssets, gift: loadGift, report: loadReport };
const SIDE = { assets: ['sideAssets', 'openAssets'], gift: ['sideGift', 'goGift'] };   // 하단 탭이 없는 화면 → 여는 버튼들
const tabOf = id => (id === 'report' ? 'stats' : id);   // 리포트는 휴대폰에서는 통계 안의 탭, PC에서는 따로 있는 메뉴
let back = 'home';   // 그 화면을 닫으면 돌아갈 곳
let homeScroll = 0, toastTimer;

window.say = (id, msg) => { $(id).textContent = msg; };
window.show = id => {
  endPick(); openAdds(false);
  if (cur === 'home') homeScroll = scrollY;
  const toHome = id === 'home' && cur !== 'home', out = ['boot', 'login'].includes(id);
  cur = document.body.dataset.page = id; const tab = tabOf(id);
  for (const s of ['boot', 'login', 'home', 'calendar', 'stats', 'search', 'busy', 'form', 'settings', 'assets', 'gift', 'report']) $(s).hidden = s !== id;
  $('appbar').hidden = $('nav').hidden = out;
  $('nav').inert = id === 'busy';
  $('cancel').hidden = !['form', 'search', 'settings', ...Object.keys(SIDE)].includes(id); $('goSearch').hidden = !['home', 'calendar', 'stats'].includes(tab); $('logo').hidden = id !== 'home'; $('tabIcon').replaceChildren(...['calendar', 'stats'].includes(tab) ? [$(TAB[tab]).querySelector('svg').cloneNode(true)] : []); $('face').hidden = ['form', 'search', 'busy'].includes(id);
  if (id in TITLE) say('title', id === 'report' && wide.matches ? '리포트' : TITLE[id]);
  for (const [page, b] of [['report', 'sideReport'], ...Object.entries(SIDE).map(([k, [x]]) => [k, x])]) $(b).ariaCurrent = id === page ? 'page' : null;
  if (!['search', 'form'].includes(id)) $('q').value = '';   // 검색에서 내역을 열었다 돌아오면 찾던 말이 남아 있게
  for (const [page, b] of Object.entries(TAB)) $(b).ariaCurrent = page === tabOf(TAB[tab] ? id : id === 'assets' ? '' : SIDE[id] ? back : from) ? 'page' : null;
  // 휴대폰의 뒤로 가기가 앱을 닫지 않고 앞 화면으로 가도록 기록을 하나 둔다
  if (id !== 'home' && !['boot', 'login'].includes(id) && !history.state?.inside) history.pushState({ inside: true }, '');
  moveLens();
  scrollTo(0, toHome ? homeScroll : 0);
  lastY = scrollY; $('nav').classList.remove('mini');
};
async function go(id) {
  if (!await leave()) return false;
  if (cur === id) scrollTo({ top: 0, behavior: 'smooth' }); else show(id);
  LOAD[id]();
  return true;
}
for (const [page, tab] of Object.entries(TAB)) $(tab).onclick = () => go(page);
// 프로필 메뉴. 고르면 닫고 연다(새로고침은 도는 것이 보이게 열어 둔다)
$('meMenu').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.id !== 'reload') $('meMenu').hidePopover(); });
$('meMenu').addEventListener('beforetoggle', () => { const f = $('face').getBoundingClientRect(), z = getComputedStyle(document.body).getPropertyValue('--z'); $('meMenu').style.top = `${f.bottom / z + 8}px`; $('meMenu').style.right = `${(document.documentElement.clientWidth - f.right) / z}px`; });
$('meSettings').onclick = () => go('settings');
const toDiary = async () => { if (await leave()) location.href = 'diary.html'; };
$('goDiary').onclick = $('meDiary').onclick = toDiary;
const drawFace = () => { for (const id of ['face', 'myFace']) { const src = face(); $(id).replaceChildren(src ? el('img', { src, alt: '' }) : svg('svg', { viewBox: '0 0 24 24', class: 'ico' }, svg('path', { d: 'M12 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4.5 20.5a7.5 7.5 0 0 1 15 0' }))); } };
$('myPhoto').onclick = () => $('faceFile').click();
$('faceFile').onchange = async () => {
  const f = $('faceFile').files[0]; $('faceFile').value = ''; if (!f) return;
  try { await saveFace(f); drawFace(); toast('저장했습니다.'); } catch (err) { toast(err.say || `저장하지 못했어요. (${why(err)})`); }
};
for (const b of document.querySelectorAll('.tabs button')) b.onclick = async e => { if (await go(b.dataset.go) && !e.detail) document.querySelector(`#${cur} .tabs [aria-current]`).focus(); };   // detail 0은 키보드로 누른 것
$('sideReport').onclick = () => go('report');
$('goSearch').addEventListener('click', () => $('q').focus());   // 누르면 바로 적을 수 있게
for (const [page, ids] of Object.entries(SIDE)) for (const id of ids) $(id).onclick = () => { if (TAB[tabOf(cur)]) back = cur; else if (!SIDE[cur]) back = 'home'; go(page); };

// 메뉴: 렌즈가 고른 메뉴를 따라가고(휴대폰은 옆으로, PC는 위아래로), +를 누르면 펼쳐진다. 휴대폰은 화면을 내리면 작아진다
const still = matchMedia('(prefers-reduced-motion: reduce)');
let lensAt = -1, lastY = 0;   // 렌즈 자리: 휴대폰은 몇 번째 메뉴, PC는 위에서 몇 px
function moveLens(slide = true) {
  const tabs = [...$('navTabs').querySelectorAll('button')], pc = wide.matches, b = pc && $('nav').querySelector('.side[aria-current]') || tabs.find(t => t.ariaCurrent);
  const at = !b ? -1 : pc ? b.offsetTop : tabs.indexOf(b), by = lensAt - at, far = Math.min(Math.abs(by) / (pc ? 50 : 1) * .22, .7);
  const to = (n, x = 1, y = 1) => ({ transform: pc ? `translateY(${by * n}px) scale(${y}, ${x})` : `translateX(${by * n * 100}%) scale(${x}, ${y})` });
  $('lens').hidden = at < 0; if (at >= 0) $('lens').style.setProperty(pc ? '--y' : '--i', pc ? at + 'px' : at);
  if (slide && at >= 0 && lensAt >= 0 && by && !still.matches) $('lens').animate([to(1), { ...to(.5, 1 + far, pc ? .94 : .84), offset: .4 }, { ...to(-.05, .96, 1.03), offset: .75 }, to(0)], { duration: 480, easing: 'ease-out' });
  lensAt = at;
}
// PC 메뉴 접기·펼치기(이 PC에만 기억)와 마우스를 올린 메뉴를 따라다니는 알약
function fold(on, now) {
  const root = document.documentElement;
  root.style.transition = now ? 'none' : ''; root.classList.toggle('thin', on); localStorage.thin = on ? 1 : '';
  $('fold').ariaExpanded = !on; $('fold').title = $('fold').ariaLabel = on ? '메뉴 펼치기' : '메뉴 접기';
}
const folded = () => document.documentElement.classList.contains('thin');
fold(!!localStorage.thin, true);
$('fold').onclick = () => fold(!folded());
$('q').addEventListener('focus', () => { if (wide.matches && folded()) fold(false, true); });   // 바로 펼친다. 폭이 움직이는 동안 친 한글은 거꾸로 들어간다
$('nav').addEventListener('pointerover', e => {
  const b = e.target.closest('#navTabs button, button.side');
  $('trail').classList.toggle('on', !!b && !b.ariaCurrent); if (b) $('trail').style.setProperty('--ty', b.offsetTop + 'px');
});
for (const type of ['pointerleave', 'click']) $('nav').addEventListener(type, () => $('trail').classList.remove('on'));
function openAdds(on) {
  $('nav').classList.toggle('open', on); $('plus').ariaExpanded = on; $('plus').ariaLabel = on ? '닫기' : '내역 추가';
  if (on) $('nav').classList.remove('mini');
}
$('plus').onclick = e => { const on = !$('nav').classList.contains('open'); openAdds(on); if (on && !e.detail) $('manual').focus(); };   // detail 0은 키보드로 누른 것
$('adds').addEventListener('click', () => openAdds(false));
addEventListener('pointerdown', e => { if (!$('nav').contains(e.target)) openAdds(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && $('nav').classList.contains('open')) { openAdds(false); $('plus').focus(); } });
addEventListener('scroll', () => {
  const y = Math.max(0, Math.min(scrollY, document.documentElement.scrollHeight - innerHeight));   // 아이폰은 끝에서 튕길 때 범위를 벗어난 값이 온다
  if (Math.abs(y - lastY) < 6) return;
  openAdds(false); $('nav').classList.toggle('mini', y > lastY && y > 20 && cur !== 'form'); lastY = y;
}, { passive: true });
addEventListener('popstate', async () => {
  const sheet = document.querySelector('dialog[open]');
  if (sheet) sheet.close();
  else if ($('nav').classList.contains('open')) openAdds(false);
  else if (picks) endPick();
  else if (cur === 'form') { if (await go(from)) return; }
  else if (SIDE[cur]) return go(back);
  else if (TAB[tabOf(cur)] && cur !== 'home') return go('home');
  if ((cur !== 'home' || picks) && cur !== 'login') history.pushState({ inside: true }, '');
});

// ---------- 본문 효과 ----------
// 등장 효과는 앱을 켠 뒤 화면마다 처음 한 번만 나온다. 자료를 다시 받아 그리면 지난 시간만큼 건너뛰어 이어지고, 끝난 뒤에는 움직이지 않는다
const began = {};   // 화면 → 등장 효과를 시작한 때
let slid = 0, fresh = null;   // 달을 넘긴 방향(1 다음 달, -1 이전 달), 방금 저장한 내역
const EASE = 'cubic-bezier(.2, .8, .2, 1)', ago = t => `${Math.round(t - performance.now())}ms`;
// 화면(id)에 자료를 그릴 때 부른다. parts는 style.css에서 --t를 쓰는 칸. 처음이면 참
function enter(id, ...parts) {
  if (cur !== id) return false;   // 다른 화면을 보는 동안 뒤늦게 그려진 것은 본 것으로 치지 않는다
  const first = !began[id]; began[id] ||= performance.now();
  for (const p of parts) $(p).style.setProperty('--t', ago(began[id]));
  if (slid && !still.matches) $(id).querySelector('.month h2').animate([{ opacity: 0, transform: `translateX(${slid * 18}px)` }, {}], { duration: 340, easing: EASE });
  slid = 0;
  return first && !still.matches;
}
// 넘긴 달의 자료를 기다리는 동안 앞 달의 내용을 비우지 않고 흐리게 둔다(비우면 화면이 줄었다 늘어 깜빡인다)
const waiting = (id, on) => { $(id).classList.toggle('waiting', on); $(id).ariaBusy = on; };
// 0에서 1까지 ms 동안 부르는 되풀이. 마지막은 늘 1
function run(ms, start, job) {
  const step = () => { const k = still.matches || document.hidden ? 1 : Math.min(1, (performance.now() - start) / ms); job(1 - (1 - k) ** 4); if (k < 1) requestAnimationFrame(step); };
  step();
}
// 앞서 보이던 값에서 새 값으로 굴러간다. 값이 그대로면 움직이지 않는다
const rolls = {};
function roll(id, to, put = n => say(id, fmt(n))) {
  const r = rolls[id] ||= { now: 0 };
  if (r.to === to) return put(r.now);
  const from = r.now; r.to = to;
  run(750, performance.now(), k => { if (r.to === to) put(r.now = Math.round(from + (to - from) * k)); });
}
// 불러오는 동안의 '…'. 굴러가던 숫자를 멈춰 새 달 제목 아래에 앞 달의 금액이 나오지 않게 한다
const hold = id => { if (rolls[id]) rolls[id].to = null; say(id, '…'); };
// 고른 자리의 바탕(::before)이 앞 자리(from)에서 미끄러져 온다
function glide(e, from) {
  if (!e || !from?.width || still.matches) return;
  const to = e.getBoundingClientRect(), z = getComputedStyle(document.body).getPropertyValue('--z'), x = (from.left + from.width / 2 - to.left - to.width / 2) / z, y = (from.top + from.height / 2 - to.top - to.height / 2) / z;
  if (Math.hypot(x, y) < 2) return;
  const flat = Math.abs(x) > Math.abs(y), at = (n, a = 1, b = 1) => `translate(${x * n}px, ${y * n}px) scale(${flat ? a : b}, ${flat ? b : a})`;
  e.animate([{ transform: at(1) }, { transform: at(.45, 1.22, .9), offset: .4 }, { transform: at(-.04, .97, 1.02), offset: .76 }, { transform: 'none' }], { duration: 420, easing: 'ease-out', pseudoElement: '::before' });
}
let segFrom;
for (const type of ['pointerdown', 'keydown']) addEventListener(type, e => { segFrom = e.target.closest?.('.seg')?.querySelector(':checked + span')?.getBoundingClientRect(); }, true);
addEventListener('change', e => glide(e.target.closest('.seg')?.querySelector(':checked + span'), segFrom));
addEventListener('click', e => { const s = e.target.closest?.('.folds summary'); if (s) s.parentElement.classList.add('opened'); });
addEventListener('touchstart', () => {}, { passive: true });   // 아이폰은 이것이 있어야 누르는 동안 :active가 켜진다

// 아래에서 올라오는 확인 창
// alt를 주면 가운데 버튼이 생기고, 그걸 누르면 'alt'
const ask = (title, body, ok, danger, alt) => new Promise(done => {
  const d = $('ask');
  say('askTitle', title); say('askBody', body); say('askOk', ok); $('askOk').className = danger ? 'danger' : 'primary';
  say('askAlt', alt || ''); $('askAlt').hidden = !alt;
  d.returnValue = ''; d.onclose = () => done(d.returnValue === 'alt' ? 'alt' : d.returnValue === 'ok'); openSheet(d);
});
$('askOk').onclick = () => $('ask').close('ok');
$('askAlt').onclick = () => $('ask').close('alt');
$('askNo').onclick = () => $('ask').close();
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });
for (const b of document.querySelectorAll('.closeSheet')) b.onclick = () => b.closest('dialog').close();
// 창을 열면 브라우저가 첫 버튼을 골라 테두리를 그린다 → 창 자체를 고른다(키보드는 그대로 Tab으로 들어감)
function openSheet(d) { d.showModal(); d.tabIndex = -1; d.focus(); }
function sheet(id) { for (const p of document.querySelectorAll('.sheetError')) p.textContent = ''; openSheet($(id)); }

// 공동 내역이나 예산을 바꾼 뒤 봇에게 예산을 확인하게 한다(고른 %를 넘었으면 봇이 두 사람에게 알림). 로그인 토큰만 보내고, 실패하면 아침 9시 확인이 대신한다
async function checkBudget() {
  if (mine) return;
  try { await fetch(`${BOT}/budget`, { method: 'POST', mode: 'no-cors', keepalive: true, body: await auth.currentUser.getIdToken() }); } catch { /* 저장은 이미 끝났다 */ }
}
const changed = () => { half = null; seen = new Map(); checkBudget(); };   // 내역을 쓴 뒤: 통계를 다시 읽게 하고 예산을 확인한다
// 열린 창(dialog)보다 앞에 보이려면 popover를 매번 다시 띄워야 한다
// undo를 주면 '되돌리기' 버튼이 붙고 조금 더 오래 떠 있다
function toast(msg, undo) {
  const box = $('saved');
  (document.querySelector('dialog[open]') || document.body).append(box);   // 창이 열려 있으면 그 바깥의 버튼은 눌리지 않는다
  say('saved', msg); if (undo) box.append(el('button', { textContent: '되돌리기', onclick: undo })); clearTimeout(toastTimer); box.hidePopover?.(); box.showPopover?.();
  toastTimer = setTimeout(() => { say('saved', ''); box.hidePopover?.(); }, undo ? 7000 : 2500);
}
// 지우면서 그 순간 저장돼 있던 것을 돌려준다(배우자가 그사이 고친 내용까지). 응답이 늦어 두 번 실행돼도 처음 읽은 것을 지킨다
async function wipe(target) {
  let kept;
  await limit(async () => { const d = await getDoc(target); if (d.exists()) kept = d.data(); await commit(writeBatch(db).delete(target)); });
  return kept;
}
// 같은 id로 다시 저장한다. 내역은 저장 규칙이 적은 사람·시각을 지금 것으로 요구한다
function toastWiped(target, kept) {
  const isEntry = target.parent.id === 'expenses';
  const undo = async () => {
    toast('되돌리는 중');
    try { await put(target, { ...kept, ...(isEntry && { by: ME, at: serverTimestamp() }) }); if (isEntry) changed(); toast('되돌렸습니다.'); LOAD[cur]?.(); } catch (err) { toast(`되돌리지 못했어요. (${why(err)})`, undo); }
  };
  toast('삭제했습니다.', kept && undo);
}

// 적던 내용이 있으면 물어보고 입력 화면을 닫는다
const snap = () => JSON.stringify([$('date').value, $('store').value, $('event').value, $('side').value, $('memo').value, won($('total').value), kind, $('take').checked, $('asset').value, catNow(), formItems()]);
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

// ---------- 로그인 ----------
onAuthStateChanged(auth, user => {
  if (ME && ME !== user?.uid) return location.reload();   // 앞 사람의 자료가 화면이나 변수에 남지 않게 앱을 새로 연다
  if (!user || !IDS.includes(user.uid)) { if (user) signOut(auth); return show('login'); }
  ME = user.uid;
  drawBook(); drawFace(); show('home'); loadMonth(); live.listen(); openLink(location.hash); readFace().then(x => x && drawFace()).catch(() => {}); pushSync().catch(() => {});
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
const between = (a, b) => getDocs(query(col('expenses'), where('date', '>=', a + '-01'), where('date', '<=', b + '-31'))).then(read);
// 추가한 분류를 모르면 수입·저축이 지출로 세어지므로 내역과 늘 함께 불러온다
// 개인 가계부는 분류를 처음 고치기 전까지 공동 가계부의 분류를 그대로 쓴다
const loadCats = async () => setCats((await getDoc(ref('shared', 'cats'))).data() || (mine ? (await getDoc(doc(db, 'shared', 'cats'))).data() : undefined));
async function loadShared() {
  const [a, b, s] = await Promise.all([getDocs(col('days')), getDoc(ref('shared', 'budget')), getDocs(col('assets')), loadCats()]);
  assets = read(s);
  days = read(a);
  budget = b.data()?.total || 0; skip = b.data()?.skip || SKIP;
}

// a부터 b까지 받아 달마다 나눠 둔다. 그사이 내역을 고쳤으면(changed) 옛 값이므로 버려지는 쪽에 담긴다
async function fetchMonths(a, b) {
  const box = seen, list = await between(a, b);
  for (let k = a; k <= b; k = addMonth(k, 1)) box.set(k, list.filter(e => e.date.startsWith(k)));
  return list;
}
// a부터 b까지 모두 받아 두었으면 그 내역, 하나라도 없으면 null
function have(a, b) {
  const list = [];
  for (let k = a; k <= b; k = addMonth(k, 1)) { if (!seen.has(k)) return null; list.push(...seen.get(k)); }
  return list;
}
async function loadMonth() {
  const m = month, stale = () => m !== month || !auth.currentUser;
  expenses ||= seen.get(m) || null;
  draw();
  try {
    const [list] = await limit(() => Promise.all([fetchMonths(addMonth(m, -1), addMonth(m, 1)), loadShared()]));   // 앞뒤 달은 넘길 때 바로 보여 주려고 함께 받는다
    if (stale()) return;
    expenses = list.filter(e => e.date.startsWith(m)); say('homeError', ''); say('calError', ''); draw(); askSalary(list); askPaid(list);
    // 통계·리포트를 처음 열 때 빈칸부터 보이지 않게 미리 받아 둔다. 실패하면 그 화면에서 다시 받는다
    if (m === today().slice(0, 7) && !have(addMonth(m, -6), m)) fetchMonths(addMonth(m, -6), addMonth(m, -2)).catch(() => {});
  } catch (err) {
    if (stale()) return;
    for (const id of ['homeError', 'calError']) say(id, loadFail(err));
    if (!expenses) draw(true);
  }
}
async function loadStats() {
  const m = month, stale = () => m !== month || !auth.currentUser;
  const got = half?.m !== m && have(addMonth(m, -5), m);
  if (got) half = { m, list: got };
  drawStats();
  try {
    const [list] = await limit(() => Promise.all([fetchMonths(addMonth(m, -6), addMonth(m, 1)), loadCats()]));
    if (stale()) return;
    half = { m, list }; say('statsError', ''); drawStats();
  } catch (err) {
    if (stale()) return;
    say('statsError', loadFail(err));
    if (half?.m === m) return;
    // 새 달 제목 아래에 앞서 본 달의 금액이 남지 않게 비운다
    waiting('stats', false); say('statDiff', '');
    for (const id of ['trend', 'jar', 'cats', 'saves']) $(id).replaceChildren();
    for (const id of ['billSum', 'billRest', 'billHalf']) say(id, '…');
  }
}
// ponytail: 전체를 받아 휴대폰에서 찾는다. 몇 년치(수천 건)까지 충분하고, 느려지면 기간을 나눠 받을 것
// 한 번 받은 뒤에는 그 뒤에 바뀐 것만 받아 합친다(무료 읽기 한도). 지운 것은 바뀐 목록에 안 나오므로 전체 건수가 맞지 않으면 다시 다 받는다
async function loadAll() {
  const had = all && await limit(() => changes(all), 8000, 1).catch(() => null);
  return all = had || (await limit(() => Promise.all([getDocs(col('expenses')).then(read), loadCats()]), 20000))[0];
}
async function changes(old) {
  const since = new Date((Math.max(0, ...old.map(time)) - 60) * 1000);   // 거의 동시에 저장된 것을 놓치지 않게 1분 겹쳐 받는다
  const [list, n] = await Promise.all([getDocs(query(col('expenses'), where('at', '>=', since))).then(read), getCount(col('expenses')), loadCats()]);
  const map = new Map([...old, ...list].map(e => [e.id, e]));
  return map.size === n.data().count ? [...map.values()] : null;
}
async function loadSearch() {
  drawSearch();
  try { await loadAll(); if (auth.currentUser) drawSearch(); } catch (err) { if (!all) say('found', `자료를 불러오지 못했어요. 검색 탭을 다시 눌러 주세요. (${why(err)})`); }
}
async function loadSettings() {
  drawSettings(); drawPush();
  try { await limit(loadShared); say('settingsError', ''); drawSettings(); } catch (err) { say('settingsError', `설정을 불러오지 못했어요. (${why(err)})`); }
}

function move(m) {
  if (m > '2099-12' || m < '2000-01') return;
  endPick(); slid = m > month ? 1 : -1; month = m; expenses = null; picked = ''; homeScroll = 0;
  LOAD[cur]();
}
// 달 이름을 누르면 바로 아래에 해와 달을 펼친다. 리포트는 고른 달이 든 기간을 보여 준다
let year, openedAt = 0;
function drawMonths() {
  say('yearName', `${yy(year)}년`); $('yearPrev').disabled = year <= 2000; $('yearNext').disabled = year >= 2099;
  $('months').replaceChildren(...Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, '0')}`;
    return el('button', { className: m === today().slice(0, 7) ? 'this' : '', textContent: `${i + 1}월`, ariaCurrent: m === month ? 'true' : null, onclick: () => { $('monthMenu').hidePopover(); if (m !== month) move(m); } });
  }));
}
$('monthMenu').addEventListener('beforetoggle', e => {
  if (e.newState !== 'open') return;
  const r = $(cur).querySelector('.pickMonth').getBoundingClientRect(), z = getComputedStyle(document.body).getPropertyValue('--z');
  $('monthMenu').style.top = `${r.bottom / z + 4}px`; $('monthMenu').style.left = `${Math.max(12, Math.min(r.left / z - 44, innerWidth / z - 272))}px`;
  year = +month.slice(0, 4); openedAt = scrollY; drawMonths();
});
$('yearPrev').onclick = () => { year--; drawMonths(); };
$('yearNext').onclick = () => { year++; drawMonths(); };
addEventListener('scroll', () => { if (Math.abs(scrollY - openedAt) > 30) $('monthMenu').hidePopover(); }, { passive: true });   // 화면이 멈추기 직전에 연 것까지 닫지 않게 조금은 봐준다
// 오늘이 든 달(기간)을 보고 있으면 '오늘'을 숨긴다. 캘린더는 다른 날을 골랐을 때도 보인다
function drawNow() {
  const now = today().slice(0, 7), away = month !== now;
  for (const b of document.querySelectorAll('.now')) b.hidden = !(b.closest('#report') ? span(size, month, today()).name !== span(size, now, today()).name : away || b.closest('#calendar') && picked && picked !== today());
}
for (const b of document.querySelectorAll('.now')) b.onclick = () => { if (month !== today().slice(0, 7)) move(today().slice(0, 7)); else { picked = today(); drawCalendar(); } };
for (const b of document.querySelectorAll('[data-move]')) b.onclick = () => move(addMonth(month, b.dataset.move * (cur === 'report' ? size : 1)));
// 내역을 다시 불러오고, 새 버전이 배포돼 있으면(index.html의 app.js?v= 숫자가 다르면) 앱도 새로 연다
$('reload').onclick = async () => {
  const b = $('reload');
  if (b.classList.contains('spin')) return;
  b.classList.add('spin');
  // 금방 끝나도 한 바퀴는 돌아 눌린 것이 보이게
  Promise.allSettled([LOAD[cur]?.(), new Promise(r => setTimeout(r, 800))]).then(() => { b.classList.remove('spin'); $('meMenu').hidePopover(); });
  const html = await fetch('./', { cache: 'reload' }).then(r => (r.ok ? r.text() : '')).catch(() => '');
  const v = html.match(/app\.js(\?v=\d+)/)?.[1];
  // 확인하는 사이 입력 화면이나 창을 열었으면 적던 내용이 사라지지 않게 그대로 둔다
  if (v && v !== new URL(import.meta.url).search && !['form', 'busy'].includes(cur) && !document.querySelector('dialog[open]')) location.reload();
};
// 배우자가 적은 것은 앱으로 돌아올 때 새로 불러온다
let thisMonth = month;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  // 앱을 켜 둔 채 달이 바뀌었으면 새 달로 넘긴다
  const now = today().slice(0, 7), turned = now !== thisMonth && month === thisMonth;
  thisMonth = now;
  if (turned) { month = now; expenses = null; picked = ''; }
  if (['home', 'calendar', 'stats'].includes(cur) || turned && cur === 'report') LOAD[cur]();
});

// ---------- 실시간 ----------
const live = signal(() => (mine ? `me/${ME}` : 'us'), news => { if (news) due = true; catchUp(); });
let due = false, quiet = 0;
// 저장·삭제는 모두 이것으로 끝내야 다른 휴대폰에 바로 보인다
// 내가 저장한 신호로 새 내역 표시가 끊기지 않게 잠시 뒤에 다시 읽는다. 신호를 못 보내면 다른 휴대폰의 watch가 알아낸다
async function commit(batch) { await batch.commit(); quiet = Date.now() + 3000; live.ping(); }
// 적는 중·창이 열림·여러 건 고르는 중에는 화면을 건드리지 않고, 끝난 뒤에 따라잡는다
const LIVE = ['home', 'calendar', 'stats', 'report', 'search', 'gift', 'assets', 'settings'];
// 누르는 동안과 손을 뗀 직후에 다시 그리면 누르던 줄이 사라져 길게 누르기나 클릭이 끊긴다
let pressed = 0;   // 이 시각까지는 누르는 중으로 본다
addEventListener('pointerdown', () => { pressed = Date.now() + 10000; }, true);   // 손 떼는 신호를 놓쳐도 10초 뒤에는 풀린다
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { pressed = Date.now() + 1500; }, true);
const busyNow = () => Date.now() < pressed || document.hidden || !auth.currentUser || !LIVE.includes(cur) || picks || document.querySelector('dialog[open]');
function catchUp() {
  if (!due || Date.now() < quiet || busyNow()) return;
  due = false; seen = new Map(); LOAD[cur]();
}
setInterval(catchUp, 1000);
// 신호를 못 받을 때를 대비해 가장 늦게 저장된 내역 1건과 건수를 직접 묻는다(한 번에 읽기 2건). 연결돼 있으면 1분, 끊겼으면 10초마다
let lastSeen = '', asking = false, turn = 0;
async function watch() {
  if (asking || busyNow() || live.on() && ++turn % 6) return;
  asking = true;
  try {
    const [top, n] = await limit(() => Promise.all([getDocs(query(col('expenses'), orderBy('at', 'desc'), first(1))), getCount(col('expenses'))]), 10000, 1);
    const d = top.docs[0], at = d?.data().at, now = [d?.id, at?.seconds, at?.nanoseconds, n.data().count].join();
    if (lastSeen && now !== lastSeen) due = true;
    lastSeen = now; catchUp();
  } catch { /* 연결이 안 되면 다음 번에 다시 묻는다 */ } finally { asking = false; }
}
setInterval(watch, 10000);

// ---------- 홈 ----------
const time = e => e.at?.seconds ?? 0;
const recent = list => [...list].sort((a, b) => b.date.localeCompare(a.date) || time(b) - time(a));
// 받은 경조사는 준 사람 이름만 제목으로 쓴다('장모님 생일'로 적으면 준 사람의 생일로 읽힌다). 누구 쪽·행사는 둘째 줄에 보인다
const giver = e => (e.event && kindOfEntry(e) === 'in' ? person(e.store, e.event).name : '');
const giftNote = e => (e.side && kindOfEntry(e) === 'in' ? [e.side !== '없음' && e.side, e.event] : []);
const nameOf = e => giver(e) || e.store || e.memo || (e.items[0].name && e.items[0].name + (e.items.length > 1 ? ` 외 ${e.items.length - 1}개` : '')) || [...new Set(e.items.map(i => labelOf(i.cat)))].join('·');

// 수입은 +, 저축은 보라색(꺼낸 돈은 -)
const money = (n, cat) => el('span', { className: `won ${kindOf(cat)}`, textContent: (kindOf(cat) === 'in' ? '+' : '') + fmt(n) });
// 취소로 남긴 내역: 금액은 모두 0으로 저장해 합계·예산·자산과 봇의 정산에서 저절로 빠지고, 원래 금액은 was([합계, ...품목마다])에 둔다
const paidFor = (e, i) => (e.was ? e.was[e.items.indexOf(i) + 1] : i.amount);
const wonOf = (e, n) => el(e.was ? 's' : 'span', { className: 'won', textContent: fmt(n) });
function entry(e) {
  const cats = byCat([e]), more = cats.length - 1;
  const b = pickable(e, icon(cats[0][0]),
    el('span', { className: 'what' }, el('strong', { textContent: nameOf(e) }), el('small', { textContent: [e.was && '취소됨', `${labelOf(cats[0][0])}${more ? ` 외 ${more}` : ''}`, ...giftNote(e), isTaken(e) && '저축에서 꺼냄', e.store && e.memo].filter(Boolean).join(' · ') })), e.was ? wonOf(e, e.was[0]) : money(e.total, cats[0][0]));
  if (e.id === fresh?.id) { b.classList.add('fresh'); b.style.setProperty('--t', ago(fresh.at ||= performance.now())); }
  return b;
}

// ---------- 여러 건 골라 분류 바꾸기 ----------
let picks = null, held = false;   // 고른 내역(id → 내역, 고르는 중이 아니면 null), 방금 길게 눌러서 고른 것인지
// 누르면 열리고, 길게 누르면 고르기가 시작되는 내역 한 줄. PC 화면(style.css의 1000px)에서는 "여러 건 선택" 버튼으로만 시작한다
const wide = matchMedia('(min-width: 1000px)');
wide.addEventListener('change', () => moveLens(false));
function pickable(e, ...kids) {
  let timer, x, y;
  const b = el('button', { className: 'entry', onclick: () => {
    if (held) held = false;   // 길게 누른 손을 뗄 때의 클릭
    else if (!picks) openEntry(e);
    else if (picks.delete(e.id)) drawPicks(); else pick(e);
  } }, ...kids);
  b.dataset.id = e.id; if (picks) b.ariaPressed = String(picks.has(e.id));
  b.onpointerdown = ev => { held = false; [x, y] = [ev.clientX, ev.clientY]; if (!ev.button && !wide.matches) timer = setTimeout(() => { held = true; pick(e); }, 450); };
  b.onpointermove = ev => { if (Math.hypot(ev.clientX - x, ev.clientY - y) > 10) clearTimeout(timer); };
  b.onpointerup = b.onpointercancel = b.onpointerleave = () => clearTimeout(timer);
  b.oncontextmenu = ev => { if (wide.matches) return; ev.preventDefault(); pick(e); };
  return b;
}
const kindOfEntry = e => kindOf(e.items[0].cat);
function pick(e) {
  if (picks?.size && kindOfEntry([...picks.values()][0]) !== kindOfEntry(e)) return toast('지출·수입·저축은 따로 골라 주세요.');
  startPick(); picks.set(e.id, e); drawPicks();
}
function startPick() {
  if (!picks && !history.state?.inside) history.pushState({ inside: true }, '');   // 뒤로 가기가 앱을 닫지 않고 고르기만 끝내게
  picks ||= new Map();
}
function drawPicks() {
  if (!picks?.size && !wide.matches) picks = null;   // PC는 버튼으로 시작하므로 고른 것이 없어도 이어진다
  $('pickBar').hidden = !picks; say('pickCount', !picks ? '' : picks.size ? `${picks.size}건 선택` : '내역을 눌러 고르세요'); $('pickCat').disabled = !picks?.size;
  for (const b of document.querySelectorAll('.pickStart')) b.textContent = picks ? '선택 취소' : '여러 건 선택';
  for (const b of document.querySelectorAll('.entry[data-id]')) b.ariaPressed = picks && String(picks.has(b.dataset.id));
}
const endPick = () => { picks = null; drawPicks(); };
wide.onchange = endPick;   // 고르는 중에 창을 넓히면 고르기를 끝낸다
$('pickNo').onclick = endPick;
for (const b of document.querySelectorAll('.pickStart')) b.onclick = () => { if (picks) return endPick(); startPick(); drawPicks(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && picks && !document.querySelector('dialog[open]')) endPick(); });
$('pickCat').onclick = () => {
  const list = [...picks.values()], cats = [...new Set(list.flatMap(e => e.items.map(i => i.cat)))];
  say('pickTitle', `${list.length}건의 분류 바꾸기`);
  say('pickNote', list.some(e => new Set(e.items.map(i => i.cat)).size > 1) ? '상품마다 분류가 다른 내역은 모든 상품이 고른 분류로 바뀝니다.' : '');
  $('pickCats').replaceChildren(...chipSets('pickTo', catsOf(kindOfEntry(list[0])))); setRadio('pickTo', cats.length === 1 ? cats[0] : '');
  sheet('pickSheet');
};
$('pickForm').onsubmit = e => submit(e, async () => {
  const cat = chosen('pickTo'), ids = [...picks.keys()];
  if (!cat) throw { say: '분류를 골라 주세요.' };
  // 배우자가 그사이 고치거나 지운 내역을 되돌리지 않도록 지금 저장된 것을 읽어 분류만 바꾼다
  await limit(async () => {
    const batch = writeBatch(db);
    for (const d of await Promise.all(ids.map(id => getDoc(ref('expenses', id))))) {
      if (d.exists() && kindOfEntry(d.data()) === kindOf(cat)) stage(batch, d.id, { ...d.data(), items: d.data().items.map(i => ({ ...i, cat })) });
    }
    return commit(batch);
  });
  known = {}; endPick(); changed();   // 상품의 분류도 바뀌었으므로 기억을 다시 읽게 한다
}, '분류를 바꿨습니다.');
const spent = n => (n ? fmt(n) : '');   // 날짜 옆 합계는 지출만
function groups(list, year, rowsOf = e => [entry(e)], total = e => e.total) {
  const out = [];
  let day = '';
  for (const e of recent(list)) {
    if (e.date !== day) {
      day = e.date;
      const paid = only(list.filter(x => x.date === day), 'out').reduce((s, x) => s + total(x), 0);
      out.push(year ? el('section', { className: 'card days' }, el('h3', {}, el('span', { textContent: dayName(day, year) }), el('span', { className: 'won', textContent: spent(paid) })))
        : el('section', { className: 'daily' }, el('h3', { ariaLabel: `${dayName(day)} ${spent(paid)}` }, el('span', { textContent: `${+day.slice(8)}일 ${'일월화수목금토'[new Date(day + 'T00:00').getDay()]}요일` }), el('span', { className: 'won', textContent: spent(paid) }))));
    }
    out.at(-1).append(...rowsOf(e));
  }
  return out;
}
// [이름, 금액] 막대. on은 진하게 칠할 순서, 없으면 가장 큰 것
const bars = (list, on) => { const max = Math.max(1, ...list.map(([, n]) => n)); return el('div', { className: 'bars' }, ...list.map(([name, n], at) => { const i = el('i', { className: (on === undefined ? n === max : at === on) ? 'max' : '' }); i.style.height = `${Math.max(0, n) / max * 100}%`; return el('div', {}, el('small', { textContent: n ? short(n) : '' }), el('span', {}, i), el('small', { textContent: name })); })); };
const empty = (text, note) => el('div', { className: 'card empty' }, bead(RECEIPT), el('p', { textContent: text }), el('p', { className: 'note', textContent: note }));

// ---------- 기념일 ----------
const REPEAT = { year: '매년', month: '매달', 100: '100일마다', once: '한 번만' };
const isOn = (a, date) => nextDay(a, date)?.left === 0;
// 등록한 날의 양력과 음력. 매달은 날짜(일)만 쓰므로 뺀다
const bothDates = a => (a.repeat === 'month' ? [] : [['양력', a.lunar ? toSolar(a.date) : a.date], ['음력', a.lunar ? a.date : toLunar(a.date)]].map(([k, d]) => `${k} ${yy(d.split('-').map(Number).join('.'))}`));
const nth = (a, n) => (!n ? '' : a.repeat === '100' ? ` · ${n}일` : isBirth(a) ? ` · 만 ${n}세` : ` · ${n}주년`);
const dayIcon = a => [GLYPH[a.icon] || GLYPH[isBirth(a) ? '케이크' : { month: '반복', once: '달력' }[a.repeat] || '하트'],
  feastColor(a)];
const dayEntry = (a, next, badge) => el('button', { className: 'entry wrap', onclick: () => openDay(a) }, bead(dayIcon(a)),
  el('span', { className: 'what' }, el('strong', { textContent: a.name }), el('small', { textContent: next ? dayName(next.date, next.date.slice(0, 4) !== today().slice(0, 4)) + nth(a, next.n) : dayName(a.date, true) }), el('small', {}, ...whole(bothDates(a).join(' · ')))), ...(badge ? [el('span', { className: 'pill', textContent: badge })] : []));
const onDay = () => (cur === 'calendar' ? picked : '');   // 캘린더에서 고른 날짜에 바로 적는다
// 아이콘·색 고르기(분류 cat, 기념일 day, 자산 asset 공용). look에는 직접 고른 것만 담고, 안 고른 것은 이름·반복·순서·종류에 따라 정해진다
const look = { day: {}, cat: {}, asset: {} };
for (const k of Object.keys(look)) {
  $(k + 'Icons').replaceChildren(...Object.entries(GLYPH).map(([n, d]) => el('label', {}, el('input', { type: 'radio', name: k + 'Icon', value: n, ariaLabel: `${n} 모양` }), bead([d, '']))));
  $(k + 'Icons').oninput = e => { look[k].icon = e.target.value; showLook(k, [GLYPH[e.target.value], $(k + 'Color').value]); };
  $(k + 'Icons').onclick = e => { if (e.detail && e.target.closest('label')) openIcons(k, false); };   // 눌러서 고르면 접는다. 화살표 키로 옮기는 중(detail 0)에는 그대로 둔다
  $(k + 'Color').oninput = e => { look[k].color = e.target.value; showLook(k, [GLYPH[chosen(k + 'Icon')], e.target.value]); };
  $(k + 'Look').onclick = () => openIcons(k, $(k + 'Icons').hidden);
}
function showLook(k, [d, color]) { setRadio(k + 'Icon', Object.keys(GLYPH).find(n => GLYPH[n] === d)); $(k + 'Color').value = color; tint($(k + 'Sheet'), color); $(k + 'Bead').replaceChildren(bead([d, color])); }
function openIcons(k, on) {
  $(k + 'Icons').hidden = !on; $(k + 'Look').ariaExpanded = on;
  if (on) $(k + 'Icons').querySelector(':checked')?.parentElement.scrollIntoView({ block: 'nearest', inline: 'center' });
}
const ownLook = a => ({ ...(a?.icon && { icon: a.icon }), ...(a?.color && { color: a.color }) });
let dayId;   // 고치고 있는 기념일의 id
function openDay(a) {
  dayId = a?.id || doc(col('days')).id;
  say('dayTitle', a ? '기념일 고치기' : '기념일 추가'); $('dayRemove').hidden = !a;
  const base = a?.date || onDay() || today();
  look.day = ownLook(a); $('dayName').value = a?.name || ''; $('dayRepeat').value = a?.repeat || 'year'; $('dayLunar').checked = !!a?.lunar;
  setYmd('day', a?.lunar ? toSolar(base) : base); setYmd('lun', a?.lunar ? base : toLunar(base));
  drawDay(); openIcons('day', false); sheet('daySheet');
}
options($('dayRepeat'), ['year', 'month', '100', 'once'].map(k => [k, REPEAT[k]])); $('dayRepeat').value = 'year';
// 날짜 칸은 양력(day)과 음력(lun) 두 벌
for (const k of ['day', 'lun']) options($(k + 'M'), Array.from({ length: 12 }, (_, i) => [i + 1, `${i + 1}월`]));
const two = n => String(n).padStart(2, '0');
const ymd = k => `${$(k + 'Y').value}-${two($(k + 'M').value)}-${two($(k + 'D').value)}`;
// 양력은 그 달의 마지막 날까지, 음력은 30일까지 고를 수 있다
function fillDays(k, day) {
  const last = k === 'lun' ? 30 : $('dayY').checkValidity() ? daysIn(ymd(k).slice(0, 7)) : 31;
  options($(k + 'D'), Array.from({ length: last }, (_, i) => [i + 1, `${i + 1}일`])); $(k + 'D').value = Math.min(day, last);
}
function setYmd(k, d) { $(k + 'Y').value = d.slice(0, 4); $(k + 'M').value = +d.slice(5, 7); fillDays(k, +d.slice(8)); }
const dayData = () => { const lunar = $('dayRepeat').value === 'year' && $('dayLunar').checked; return { name: $('dayName').value.trim(), date: ymd(lunar ? 'lun' : 'day'), repeat: $('dayRepeat').value, lunar, ...look.day }; };
// 한쪽 날짜를 적으면 다른 쪽도 같은 날로 채우고, 캘린더에 나올 다음 날짜를 바로 보여 준다. 음력으로 지내는 것은 매년만
function drawDay(e) {
  const k = e?.target.id.match(/^(day|lun)[YMD]$/)?.[1];
  if (k) {
    fillDays(k, +$(k + 'D').value);
    if ($(k + 'Y').checkValidity()) k === 'day' ? setYmd('lun', toLunar(ymd('day'))) : setYmd('day', toSolar(ymd('lun')));
  }
  const d = dayData(), next = $('dayY').checkValidity() && $('lunY').checkValidity() && nextDay(d, today());
  $('lunarRow').hidden = d.repeat !== 'year'; showLook('day', dayIcon(d));
  say('dayNext', next ? `다음 날짜: ${dayName(next.date, true)}${nth(d, next.n)}` : '');
}
$('dayForm').oninput = drawDay;
$('addDay').onclick = () => openDay();
$('dayForm').onsubmit = e => submit(e, () => put(ref('days', dayId), dayData()), '저장했습니다.');
// 창의 삭제 버튼: 창을 닫고, 물어본 뒤 지운다
async function erase(id, title, body, target) {
  $(id).close();
  if (!await ask(title, body, '삭제', true)) return;
  try { toastWiped(target, await wipe(target)); } catch (err) { return toast(`삭제하지 못했어요. (${why(err)})`); }
  LOAD[cur]?.();
}
$('dayRemove').onclick = () => erase('daySheet', '이 기념일을 삭제할까요?', mine ? '' : '두 사람 모두에게서 사라집니다.', ref('days', dayId));

// ---------- 급여 ----------
// 급여는 알림이 오지 않아 급여일부터 그달 안에 본인에게만 묻는다. 급여일은 캘린더의 기념일(days 문서)을 따른다
const SALARY = { icKXttirHJdlrKB44vOIH0m5VqB2: ['notion-04', '구슬 급여'], QvGB3fBVSmgsE7t0fRaO0LSnC1J2: ['notion-05', '유리 급여'] };
const salaryId = m => `salary-${ME}-${m}`;   // 한 사람이 한 달에 하나라 두 기기에서 저장해도 한 번만 적힌다
let salaryAsked = '', salaryNow = '';   // 물어본 날(닫으면 앱을 새로 열거나 다음 날 다시 묻는다), 지금 묻는 기록의 id
function askSalary(list) {
  const now = today(), m = now.slice(0, 7), day = days.find(d => d.id === SALARY[ME][0] && d.repeat === 'month'), id = salaryId(m);
  if (mine || !day || month !== m || cur !== 'home' || document.hidden || picks || salaryAsked === now || localStorage.salarySkip === id || document.querySelector('dialog[open]')) return;
  const due = dueDate(m, +day.date.slice(8));
  if (due > now || list.some(e => e.id === id || e.paidBy === ME && e.date.startsWith(m) && e.items.some(i => i.cat === '고정수입'))) return;
  salaryAsked = now; salaryNow = id;
  $('salary').value = list.find(e => e.id === salaryId(addMonth(m, -1)))?.total.toLocaleString() || ''; $('salaryDate').value = due;
  sheet('salarySheet');
}
$('salarySkip').onclick = () => { localStorage.salarySkip = salaryNow; $('salarySheet').close(); };
$('salaryForm').onsubmit = e => submit(e, async () => {
  const total = won($('salary').value);
  if (total <= 0) throw { say: '금액을 적어 주세요.' };
  await limit(() => {
    const batch = writeBatch(db);
    stage(batch, salaryNow, { date: $('salaryDate').value, store: SALARY[ME][1], memo: '', paidBy: ME, total, items: [{ name: '', amount: total, cat: '고정수입', who: 'both', qty: 1, code: '' }] });
    return commit(batch);
  });
  fresh = { id: salaryNow }; changed();
}, '급여를 저장했습니다.');

// ---------- 정산 입금 확인 ----------
// 1일 아침 9시의 정산 알림 뒤부터 그달 안에, 입금하는 유리에게만 '예'를 누를 때까지 묻는다. 답은 계정에 저장해 휴대폰·PC에서 한 번만 답하면 된다
const paidRef = () => doc(db, 'personal', ME, 'shared', 'paid');
let paidMonth = '', paidAsked = false;   // 입금했다고 답한 정산 달, 이번에 물었는지(앱을 나갔다 들어오면 다시 묻는다)
async function askPaid(list) {
  const now = today(), prev = addMonth(now.slice(0, 7), -1);
  const skip = () => mine || NAMES[ME] !== 'yuri' || paidAsked || paidMonth === prev || month !== now.slice(0, 7) || cur !== 'home' || document.hidden || picks || document.querySelector('dialog[open]');
  if (skip() || now.endsWith('-01') && new Date().getHours() < 9) return;
  // 항목 이름과 순서는 봇 정산 문구와 같다
  const parts = { 도시가스: 0, 전기요금: 0, 수도요금: 0 };
  let loan = 0;
  for (const e of list) if (e.date.startsWith(prev)) for (const i of e.items) {
    if (i.cat === '공과금') { const name = e.store || i.name || '기타'; parts[name] = (parts[name] || 0) + i.amount; } else if (i.cat === '집대출') loan += i.amount;
  }
  const used = Object.entries({ ...parts, 대출이자: loan }).filter(([, n]) => n), bills = used.reduce((s, [, n]) => s + n, 0);
  if (bills <= 0) return;
  try { paidMonth = (await limit(() => getDoc(paidRef()))).data()?.month || ''; } catch { return; }   // 못 읽으면 다음에 열 때 묻는다
  if (skip()) return;
  paidAsked = true; $('paidForm').dataset.month = prev;
  say('paidTitle', `${+prev.slice(5)}월 정산 금액 입금했나요?`); say('paidSum', fmt(Math.round(bills / 2))); say('paidNames', used.map(([name]) => name).join('·'));
  sheet('paidSheet');
}
document.addEventListener('visibilitychange', () => { if (document.hidden) paidAsked = false; });
$('paidForm').onsubmit = e => submit(e, async () => {
  const done = $('paidForm').dataset.month;
  await put(paidRef(), { month: done }); paidMonth = done;
}, '입금한 것으로 저장했습니다.');

// ---------- 확인할 내역 ----------
// 봇이 분류를 몰라 미분류로 적은 것과 취소된 것 같은 결제. 두 사람 중 누구나 홈에서 정한다
function drawTodo() {
  // 이번 달을 볼 때는 지난달 말에 적힌 것도 놓치지 않게 함께 보여 준다
  const near = expenses && (month === today().slice(0, 7) && have(addMonth(month, -1), month) || expenses), list = recent((near || []).filter(e => e.cancel || e.items.some(i => i.cat === UNSORTED)));
  $('todoBox').hidden = !list.length;
  if (!list.length) return $('todo').replaceChildren();
  say('todoTitle', `확인할 내역 ${list.length}건`);
  const often = {}, able = catsOf('out');
  for (const e of near) for (const c of new Set(e.items.map(i => i.cat))) if (able.includes(c) && !MONTHLY.includes(c)) often[c] = (often[c] || 0) + 1;
  const quick = [...new Set([...Object.keys(often).sort((a, b) => often[b] - often[a]), ...LIVING.filter(c => able.includes(c))])].slice(0, 3);
  $('todo').replaceChildren(...list.slice(0, 3).map(e => {
    const box = el('div', { className: 'ask' }), act = (textContent, job, className = '') => el('button', { textContent, className, onclick: () => job(e, box) });
    box.append(el('p', {}, el('strong', { textContent: nameOf(e) }), ' ', el('span', { className: 'won', textContent: fmt(e.total) })),
      el('small', { textContent: `${dayName(e.date)} · ${e.cancel ? '결제가 취소된 것 같아요. 어떻게 할까요?' : '어떤 분류인가요?'}` }),
      el('div', { className: 'acts' }, ...(e.cancel ? [act('기록 지우기', dropCancelled, 'primary'), act('취소로 남기기', keepCancelled)] : [...quick.map(c => act(labelOf(c), (e, box) => sortOut(e, box, c))), act('다른 분류', openEntry)])));
    return box;
  }));
}
// 저장된 것을 다시 읽어 고친다. 배우자가 먼저 정했으면(edit이 null) 그대로 두고 정해진 것을 알린다
async function settle(e, box, edit, msg) {
  box.inert = true;
  try {
    const now = await limit(async () => {
      const d = await getDoc(ref('expenses', e.id));
      if (!d.exists()) return null;
      const next = edit(d.data());
      if (!next) return d.data();
      const batch = writeBatch(db); stage(batch, e.id, next); await commit(batch);
      return next;
    });
    settled(e.id, now && { ...now, id: e.id, at: e.at });
    toast(now ? msg(now) : '이미 지워진 내역입니다.');
  } catch (err) { box.inert = false; toast(`저장하지 못했어요. (${why(err)})`); }
}
// 다시 불러오는 동안 이미 정한 것이 또 나오지 않게 화면의 자료부터 고친다
function settled(id, now) {
  changed(); known = {};
  if (expenses) expenses = expenses.flatMap(x => (x.id !== id ? [x] : now ? [now] : []));
  if (cur === 'home') loadMonth();
}
const sortOut = (e, box, cat) => settle(e, box, d => (d.items.some(i => i.cat === UNSORTED) ? { ...d, items: d.items.map(i => (i.cat === UNSORTED ? { ...i, cat } : i)) } : null), d => `${nameOf(d)} · ${labelOf(d.items[0].cat)}`);
const keepCancelled = (e, box) => settle(e, box, ({ cancel, ...d }) => (cancel ? { ...d, total: 0, items: d.items.map(i => ({ ...i, amount: 0 })), was: [d.total, ...d.items.map(i => i.amount)] } : null), () => '취소된 내역으로 남겼습니다.');
// 취소로 남긴 내역을 누르면 고치는 대신 지우거나 지출로 되돌린다(잘못 표시했을 때)
async function openCancelled(e) {
  const what = await ask('취소로 남긴 내역이에요', `${nameOf(e)} ${fmt(e.was[0])}. 합계에는 들어가지 않아요.`, '지우기', true, '되돌리기');
  if (!what) return;
  if (what === 'alt') await settle(e, {}, ({ was, ...d }) => (was ? { ...d, total: was[0], items: d.items.map((i, n) => ({ ...i, amount: was[n + 1] })) } : null), () => '다시 지출로 되돌렸습니다.');
  else await dropCancelled(e, {});
  if (cur !== 'home') LOAD[cur]?.();
}
async function dropCancelled(e, box) {
  box.inert = true;
  try { const target = ref('expenses', e.id), kept = await wipe(target); settled(e.id, null); toastWiped(target, kept); } catch (err) { box.inert = false; toast(`삭제하지 못했어요. (${why(err)})`); }
}
function draw(failed) {
  const [y, m] = month.split('-'), now = month === today().slice(0, 7);
  for (const h of document.querySelectorAll('.monthName')) h.textContent = `${yy(y)}년 ${+m}월`;
  drawNow();
  if (cur === 'calendar') drawCalendar(failed);
  const keep = !expenses && !failed && $('list').childElementCount && !$('list').querySelector('.skeleton');
  waiting('home', !!keep);
  if (keep) return hold('sumMain');
  drawTodo();
  $('budgetBox').hidden = !expenses || !budget; $('setBudget').hidden = !expenses || !!budget;
  if (!expenses) { say('sumLabel', ''); hold('sumMain'); $('mixBox').hidden = $('leftRow').hidden = $('flow').hidden = $('soonBox').hidden = true; return $('list').replaceChildren(...skeleton(3)); }
  // 휴대폰 첫 화면에는 내역이 두어 줄뿐이라 그 위의 칸부터 차례로 떠오르고 내역이 뒤를 잇는다
  if (enter('home', 'list', 'mix')) ['flow', 'mixBox', 'leftRow', 'soonBox'].forEach((id, n) => $(id).animate([{ opacity: 0, transform: 'translateY(24px)' }, {}], { duration: 550, delay: n * 80, easing: EASE, fill: 'backwards' }));
  const total = sum(only(expenses, 'out')), used = budgetSpent(expenses, skip), left = budget - used, income = earned(expenses), put = saved(expenses), took = taken(expenses);
  say('sumAll', fmt(total)); say('sumIn', fmt(income)); say('sumSave', fmt(put)); say('sumLeft', fmt(income - put - total + took));
  $('leftNote').replaceChildren(...whole(took ? `저축에서 꺼내 쓴 ${fmt(took)}은 빼지 않았어요` : ''));
  const when = now ? '이번 달' : `${+m}월`;
  say('sumLabel', !budget ? `${when} 쓴 돈` : left < 0 ? `${when} 예산을 넘은 돈` : `${when} 남은 예산`); roll('sumMain', budget ? Math.abs(left) : total);
  $('flow').hidden = !budget && !income && !put; $('sumIn').parentElement.hidden = $('leftRow').hidden = !income;   // 수입을 안 적은 달은 남은 돈을 알 수 없다
  $('sumSave').parentElement.hidden = !put;
  const mix = byCat(only(expenses, 'out')).filter(([, n]) => n > 0);
  $('mixBox').hidden = !mix.length;
  $('mix').replaceChildren(...mix.map(([c, n]) => { const i = tint(el('i'), colorOf(c)); i.style.flexGrow = n; return i; }));
  $('mixKey').replaceChildren(...mix.slice(0, 4).map(([c]) => tint(el('span', { textContent: labelOf(c) }), colorOf(c))));
  if (budget) {
    const days = daysIn(month) - +today().slice(8) + 1;
    roll('budgetBar', Math.round(Math.min(1, Math.max(0, used / budget)) * 1000), n => { $('budgetBar').value = n / 1000; }); $('budgetBar').className = left < 0 ? 'over' : '';
    say('budgetText', (now && left >= 0 ? `하루 ${short(Math.floor(left / days))}${left / days < 10000 ? '원' : ' 원'}씩 쓸 수 있어요\n` : '') + `예산 ${fmt(budget)} 중 ${Math.round(used / budget * 100)}% 사용`);
  }
  // 이번 달은 다가오는 기념일, 다른 달은 그 달에 있는 기념일
  const soon = (now ? days.map(a => [a, nextDay(a, today())]).filter(([a, n]) => n && n.left <= (a.repeat === 'month' ? 3 : 30)) : days.map(a => [a, nextDay(a, month + '-01')]).filter(([, n]) => n?.date.startsWith(month))).sort((x, y) => x[1].left - y[1].left);
  $('soonBox').ariaLabel = now ? '다가오는 기념일' : `${+m}월 기념일`;
  $('soonBox').hidden = !soon.length;
  $('soon').replaceChildren(...soon.map(([a, n]) => el('button', { className: 'entry dday', onclick: () => openDay(a) }, el('b', { textContent: !now ? `${+n.date.slice(8)}일` : n.left ? `D-${n.left}` : '오늘' }), el('span', { className: 'what' }, el('strong', { textContent: a.name }), el('small', { textContent: dayName(n.date) + nth(a, n.n) })))));
  $('list').replaceChildren(...(expenses.length ? groups(expenses) : [empty('아직 적은 내역이 없습니다', '직접 적거나 영수증 사진을 골라 보세요.')]));
}

// ---------- 캘린더 ----------
const special = d => holidays(+d.slice(0, 4))[d] || [];   // 그 날의 공휴일·절기
const CELL = 3;   // 한 칸에 이름을 보여 줄 개수. 나머지는 +몇으로 줄인다
function drawCalendar(failed) {
  const keep = !expenses && !failed && $('cal').childElementCount;
  waiting('calendar', !!keep);
  if (keep) return say('calSum', '…');
  if (!expenses) { say('calSum', '…'); say('calToday', ''); $('calDayBox').hidden = true; return $('cal').replaceChildren(); }
  enter('calendar');
  if (!picked.startsWith(month)) picked = month === today().slice(0, 7) ? today() : '';
  drawNow();
  const first = new Date(month + '-01T00:00').getDay(), sums = Object.keys(KINDS).map(k => [k, k === 'in' ? earned(expenses) : k === 'save' ? saved(expenses) : sum(only(expenses, k))]);
  $('calSum').replaceChildren(...whole(sums.filter(([k, n]) => n || k === 'out').map(([k, n]) => `${KINDS[k]} ${fmt(n)}`).join(' · ')));
  $('cal').replaceChildren(...'일월화수목금토'.split('').map(d => el('span', { className: 'dow', textContent: d })), ...Array.from({ length: first }, () => el('span')),
    ...Array.from({ length: daysIn(month) }, (_, i) => {
      const d = dueDate(month, i + 1), marks = special(d), list = recent(expenses.filter(e => e.date === d)), out = sum(only(list, 'out'));
      const rows = [...days.filter(a => isOn(a, d)).map(a => ['day', a.name, '', dayIcon(a)[1]]), ...list.map(e => [kindOfEntry(e), nameOf(e), e.was ? '취소됨' : fmt(e.total), colorOf(byCat([e])[0][0])])];
      return el('button', { className: `${d === today() ? 'today' : ''} ${marks.some(x => x.off) ? 'off' : ''}`, ariaPressed: String(d === picked), ariaLabel: `${i + 1}일 ${marks.map(x => x.name + ' ').join('')}${rows.map(([k, name, n]) => [KINDS[k], name, n].filter(Boolean).join(' ')).join(', ') || '내역 없음'}`, onclick: () => {
        const from = $('cal').querySelector('[aria-pressed=true]')?.getBoundingClientRect();
        picked = d; drawCalendar(); glide($('cal').querySelector('[aria-pressed=true]'), from);
        if (!still.matches) [...$('calList').children].forEach((x, n) => x.animate([{ opacity: 0, transform: 'translateY(10px)' }, {}], { duration: 300, delay: n * 45, easing: EASE, fill: 'backwards' }));
      } },
        el('b', { textContent: i + 1 }), ...marks.map(x => el('small', { className: x.off ? 'hol off' : 'hol', textContent: x.name })), ...rows.slice(0, CELL).map(([k, name, , color]) => tint(el('small', { className: k === 'day' && isLight(color) ? 'day light' : k, textContent: name }), color || '')), ...(rows.length > CELL ? [el('small', { className: 'rest', textContent: `+${rows.length - CELL}` })] : []), ...(out ? [el('small', { className: 'total', textContent: short(out) })] : []));
    }));
  const count = d => [['기념일', days.filter(a => isOn(a, d))], ['내역', expenses.filter(e => e.date === d)]].filter(([, l]) => l.length).map(([k, l]) => `${k} ${l.length}건`), said = d => [...special(d).map(x => x.name), ...count(d)].join(' · ');
  $('calToday').hidden = !today().startsWith(month); say('calToday', `오늘 ${said(today()) || '기념일·내역 없음'}`);
  $('calDayBox').hidden = !picked;
  if (!picked) return;
  say('calCount', said(picked));
  const list = recent(expenses.filter(e => e.date === picked)), rows = [...days.filter(a => isOn(a, picked)).map(a => dayEntry(a, nextDay(a, picked))), ...list.map(entry)];
  say('calDate', dayName(picked)); say('calOut', spent(sum(only(list, 'out'))));
  $('calList').replaceChildren(...(rows.length ? rows : [el('p', { className: 'note', textContent: '이 날은 내역이 없습니다.' })]));
}
$('calAdd').onclick = () => $('manual').click();
$('calAddDay').onclick = () => openDay();

// ---------- 통계 ----------
// 많이 쓴 분류일수록 큰 구슬. 넓이가 금액에 비례하고, 바닥에 나란히 놓아 서로 닿게 한다
function drawJar(list) {
  let x = 0, prev = 0;
  const balls = list.map(([cat, n]) => { const r = Math.sqrt(n / list[0][1]); x += prev ? 2 * Math.sqrt(r * prev) : r; prev = r; return { cat, r, x }; });
  const k = Math.min(46, 346 / Math.max(1, ...balls.map(b => b.x + b.r)));
  $('jar').toggleAttribute('hidden', !list.length);   // 칸 높이는 늘 같다(index.html viewBox). 달마다 다르면 아래 목록이 오르내린다
  $('jar').replaceChildren(...balls.map((b, i) => {   // 이름은 앞의 3개에만. 그중에도 작은 구슬은 이름이 짧아도 글자를 넣지 않는다(두 글자만 보이면 들쭉날쭉하다)
    const r = b.r * k, cx = b.x * k + 2, cy = 93 - r;
    return svg('g', {}, svg('circle', { cx, cy, r, 'fill-opacity': [1, .85, .72, .5, .38][i] || .28 }), svg('path', { d: `M${cx - r * .68} ${cy - r * .25}Q${cx - r * .55} ${cy - r * .66} ${cx - r * .12} ${cy - r * .74}`, 'stroke-width': r * .11 }),
      ...(i < 3 && r > Math.max(3, labelOf(b.cat).length) * 8 ? [svg('text', { x: cx, y: cy + 5, 'font-size': 13 }, labelOf(b.cat))] : []));
  }));
}
let dropped = 0;   // 구슬이 떨어지기 시작한 때. 처음 열 때와 달을 넘길 때마다 다시 떨어진다
function drawStats() {
  const [y, m] = month.split('-');
  for (const h of document.querySelectorAll('.monthName')) h.textContent = `${yy(y)}년 ${+m}월`;
  drawNow();
  const wait = half?.m !== month, filled = !!$('trend').childElementCount;
  waiting('stats', wait && filled);
  if (wait) { hold('statSum'); say('statDiff', filled ? '…' : ''); return; }
  if (slid) dropped = performance.now();
  enter('stats', 'trend'); dropped ||= began.stats || 0; $('jar').style.setProperty('--t', ago(dropped));
  const out = only(half.list, 'out'), of = k => out.filter(e => e.date.startsWith(k)), list = of(month), total = sum(list), prev = addMonth(month, -1);
  // 이번 달은 아직 안 끝났으므로 지난달 같은 날까지와 비교한다
  const now = month === today().slice(0, 7), past = of(prev).filter(e => !now || e.date <= dueDate(prev, +today().slice(8))), before = sum(past), diff = total - before, had = Object.fromEntries(byCat(past));
  roll('statSum', total);
  $('statDiff').replaceChildren(...whole(!before ? '비교할 지난달 기록이 없어요.' : `지난달${now ? ' 같은 기간' : ''}${diff ? `보다 ${fmt(Math.abs(diff))} ${diff > 0 ? '더' : '덜'} 썼습니다.` : '과 같습니다.'}`));

  const months = Array.from({ length: 6 }, (_, i) => addMonth(month, i - 5)), sums = months.map(k => sum(of(k))), max = Math.max(1, ...sums);
  const tall = [...$('trend').querySelectorAll('i')].map(i => getComputedStyle(i).height);
  $('trend').replaceChildren(...months.map((k, i) => {
    const bar = el('i');
    bar.style.height = `${Math.max(0, sums[i]) / max * 100}%`;
    const b = el('button', { title: fmt(sums[i]), ariaLabel: `${+k.slice(5)}월 ${fmt(sums[i])}`, onclick: () => k !== month && move(k) }, el('span', { className: 'val', textContent: sums[i] ? short(sums[i]) : '' }), el('span', { className: 'col' }, bar), `${+k.slice(5)}월`);
    if (k === month) b.ariaCurrent = 'true';
    return b;
  }));
  // 막대는 제자리에서 앞 달의 높이부터 새 높이로 늘고 준다
  if (!still.matches) $('trend').querySelectorAll('i').forEach((i, n) => tall[n] && tall[n] !== getComputedStyle(i).height && i.animate([{ height: tall[n] }, {}], { duration: 550, easing: EASE }));

  const cats = byCat(list), more = (cat, n) => { const d = n - (had[cat] || 0); return !before ? '' : d ? `지난달보다 ${fmt(Math.abs(d))} ${d > 0 ? '늘었어요' : '줄었어요'}` : '지난달과 같아요'; };
  drawJar(cats.filter(([, n]) => n > 0).slice(0, 6));
  const was = Object.fromEntries([...$('cats').querySelectorAll('details')].map(d => [d.dataset.cat, d.querySelector('progress').position]));
  const open = new Set([...$('cats').querySelectorAll('details[open]')].map(d => d.dataset.cat));
  $('cats').replaceChildren(...(cats.length ? cats.map(([cat, n]) => {
    const d = el('details', { open: open.has(cat) }, el('summary', {}, icon(cat), el('span', { className: 'what' }, el('span', { className: 'line' }, el('strong', { textContent: labelOf(cat) }), el('span', { className: 'won', textContent: fmt(n) })),
      el('span', { className: 'line' }, el('progress', { max: Math.max(1, total), value: Math.max(0, n), ariaHidden: 'true' }), el('small', { textContent: `${total > 0 ? Math.round(n / total * 100) : 0}%` })), el('small', { className: 'more', textContent: more(cat, n) }))));
    d.dataset.cat = cat; tint(d, colorOf(cat));
    for (const e of recent(list)) {
      const part = e.items.filter(i => i.cat === cat);
      if (part.length) d.append(el('button', { className: 'sub', onclick: () => openEntry(e) }, el('small', { textContent: `${+e.date.slice(8)}일` }), el('span', { textContent: nameOf(e) }), wonOf(e, part.reduce((s, i) => s + paidFor(e, i), 0))));
    }
    return d;
  }) : [el('p', { className: 'note', textContent: '이 달에 적은 지출이 없습니다.' })]));

  const bars = [...$('cats').querySelectorAll('details')].map(d => { const b = d.querySelector('progress'); return [b, b.value, (was[d.dataset.cat] || 0) * b.max]; });
  run(800, performance.now(), k => { for (const [b, n, from] of bars) b.value = from + (n - from) * k; });

  const bill = names => cats.reduce((s, [c, n]) => s + (names.includes(c) ? n : 0), 0);
  const rest = bill(BILLS.filter(c => c !== RENT));
  say('billSum', fmt(bill(BILLS))); say('billRest', fmt(rest)); say('billHalf', fmt(Math.round(rest / 2)));
  const others = half.list.filter(e => e.date.startsWith(month) && kindOfEntry(e) !== 'out');
  $('saveBox').hidden = !others.length; $('billBox').hidden = mine;
  $('saves').replaceChildren(...recent(others).map(entry));
}

// 공과금·집대출·월세의 합계나 절반을 누르면 이 달 내역을 띄운다. 분류가 섞인 영수증은 해당하는 품목의 금액만
function openBills() {
  if (half?.m !== month) return;
  const part = e => e.items.filter(i => BILLS.includes(i.cat)), list = recent(half.list.filter(e => e.date.startsWith(month) && part(e).length));
  say('billSheetTitle', `${+month.slice(5)}월 ${BILLS.map(labelOf).join('·')}`);
  $('billList').replaceChildren(...(list.length ? list.map(e => el('button', { className: 'entry', onclick: () => { $('billSheet').close(); openEntry(e); } }, icon(part(e)[0].cat),
    el('span', { className: 'what' }, el('strong', { textContent: nameOf(e) }), el('small', { textContent: `${dayName(e.date)} · ${labelOf(part(e)[0].cat)}` })), wonOf(e, part(e).reduce((s, i) => s + paidFor(e, i), 0)))) : [el('p', { className: 'note', textContent: '이 달에 적은 내역이 없습니다.' })]));
  say('billListSum', $('billSum').textContent); say('billListRest', $('billRest').textContent); say('billListHalf', $('billHalf').textContent);
  sheet('billSheet');
}
for (const b of document.querySelectorAll('.openBills')) b.onclick = openBills;

// ---------- 검색 ----------
function drawSearch() {
  const q = $('q').value.trim().toLowerCase(), has = s => s.toLowerCase().includes(q);
  if (!q) { say('found', '지금까지 적은 모든 달에서 찾습니다.'); return $('results').replaceChildren(); }
  if (!all) { say('found', '불러오는 중'); return $('results').replaceChildren(...skeleton(2)); }
  const items = e => e.items.filter(i => has(i.name) || has(labelOf(i.cat))), hit = e => has(e.store) || has(e.memo);
  const list = recent(all.filter(e => hit(e) || items(e).length));
  // 상품으로 찾으면 그 상품만 한 줄씩, 상호·메모로 찾으면 지출 전체를 보여 주고 더한다
  const part = e => (hit(e) ? e.total : items(e).reduce((t, i) => t + i.amount, 0)), sums = Object.keys(KINDS).map(k => [KINDS[k], only(list, k).filter(e => k !== 'save' || e.total > 0)]).filter(([, l]) => l.length).map(([name, l]) => `${name} ${fmt(l.reduce((s, e) => s + part(e), 0))}`);
  // 여러 상품 중 하나만 보이는 줄은 고를 수 없다(고르면 안 보이는 상품의 분류까지 바뀐다)
  const line = e => i => (e.items.length > 1 ? (...kids) => el('button', { className: 'entry', onclick: () => { if (picks) toast('상품이 여러 개인 내역은 눌러서 열고 바꿔 주세요.'); else openEntry(e); } }, ...kids) : (...kids) => pickable(e, ...kids))(icon(i.cat),
    el('span', { className: 'what' }, el('strong', { textContent: i.name || nameOf(e) }), el('small', { textContent: [e.was && '취소됨', giver(e) || e.store, i.qty > 1 && `${i.qty}개`, labelOf(i.cat)].filter(Boolean).join(' · ') })), e.was ? wonOf(e, paidFor(e, i)) : money(i.amount, i.cat));
  $('found').replaceChildren(...whole(list.length ? `${[`${list.length}건`, ...sums].join(' · ')}${list.length > 100 ? ' · 최근 100건만 표시' : ''}` : '찾은 내역이 없습니다.'));
  $('results').replaceChildren(...groups(list.slice(0, 100), true, e => (hit(e) ? [entry(e)] : items(e).map(line(e))), part));
}
// PC는 검색창이 늘 보이므로 적기 시작하면 결과 화면을 연다
$('q').oninput = async () => { if (cur === 'search') drawSearch(); else if ($('q').value.trim() && !await go('search')) $('q').value = ''; };

// ---------- 지출 적기 ----------
const chip = (input, text, color) => tint(el('label', { className: isLight(color) ? 'light' : '' }, el('input', input), el('span', { textContent: text })), color || '');
const radio = (name, value, text, color) => chip({ type: 'radio', name, value }, text, color);
const chosen = name => document.querySelector(`[name=${name}]:checked`)?.value || '';
const catNow = () => chosen('cat');
const setRadio = (name, value) => { for (const r of document.querySelectorAll(`[name=${name}]`)) r.checked = r.value === value; };
const rows = () => [...$('items').children];
const common = list => (new Set(list.map(i => i.cat)).size === 1 ? list[0].cat : '');
$('kind').replaceChildren(...Object.entries(KINDS).map(([k, text]) => radio('kind', k, text)));
let kind = 'out';
function chipSets(name, list) {
  const chips = l => el('div', { className: 'chips' }, ...l.map(c => radio(name, c, labelOf(c), colorOf(c))));
  if (kindOf(list[0]) !== 'out') return [chips(list)];
  const at = c => (LIVING.includes(c) ? LIVING.indexOf(c) : 99), monthly = MONTHLY.filter(c => list.includes(c)), living = list.filter(c => !MONTHLY.includes(c)).sort((a, b) => at(a) - at(b));
  return [['생활', living], ['매달 나가는 돈', monthly]].filter(([, l]) => l.length).map(([title, l]) => el('div', { className: 'chipset', role: 'group', ariaLabel: title }, el('h3', { textContent: title }), chips(l)));
}
function setCat(cat) {
  $('cat').replaceChildren(...chipSets('cat', catsOf(kind, cat))); setRadio('cat', cat); drawGiftRows();
}
// 경조사 화면에서 적거나 경조사 분류를 고르면 행사와 누구 쪽인지를 함께 적는다. 제목은 '이름 행사'로 저장해 목록·검색에도 그대로 보인다
let asGift = false;
const giftOn = () => kind !== 'save' && (asGift || isGift(catNow() || ''));
options($('side'), [['', '선택'], ...SIDES.map(s => [s, s === '없음' ? '해당 없음' : s])]);
function drawGiftRows() { const on = giftOn(); $('eventRow').hidden = $('sideRow').hidden = !on; say('storeName', on ? '이름' : '제목'); }
function setKind(k, cat) {
  kind = k; setRadio('kind', k); setCat(cat ?? catsOf(k)[0]);
  $('itemBox').hidden = k !== 'out'; if (k === 'in') { $('take').checked = false; $('asset').value = ''; }
  drawTake();
}
// 지출은 저축에서 꺼낸 돈일 때만 계좌를 고른다. 저축에서 체크하면 음수로 저장된다(만기·해지로 뽑거나 다른 계좌로 옮길 때)
function drawTake() { $('takeRow').hidden = kind === 'in'; $('assetRow').hidden = kind === 'in' || (kind === 'out' && !$('take').checked); }
$('take').onchange = drawTake;
$('kind').onchange = () => {
  const k = chosen('kind');
  if (k === 'save' && !(editing.total < 0)) $('take').checked = false;   // 지출에서 체크한 것이 저축으로 따라가 음수로 저장되지 않게
  setKind(k);
};

// 금액 칸 앞의 +를 누르면 −(할인)가 된다. 휴대폰 숫자판에 '-'가 없어 부호는 칸 밖(li.dataset.off)에 두고 칸에는 숫자만 적는다.
// 직접 할인으로 바꾼 줄(follow)은, 결제금액이 할인 전 합계이거나 품목 합계와 맞던 중이면 결제금액도 함께 줄인다
const amountOf = li => (li.dataset.off ? -1 : 1) * Math.abs(won(li.querySelector('.won').value)) || 0;
function addRow(x) {
  let off = x.amount < 0, last = x.amount || 0, follow = false;
  const others = () => formItems().reduce((s, i) => s + i.amount, 0) - amountOf(li);
  const settleTotal = typing => {
    const now = amountOf(li), total = $('total'), rest = others(), next = rest + (off ? now : 0);
    if (follow && total.value && [rest, rest + last].includes(won(total.value)) && (typing || next >= 0)) total.value = next.toLocaleString();
    last = now; check();
  };
  const draw = () => { flip.textContent = off ? '−' : '+'; flip.ariaPressed = `${off}`; price.ariaLabel = off ? '할인 금액' : '금액'; if (off) li.dataset.off = 1; else delete li.dataset.off; };   // 금액을 안 적은 할인 줄은 저장하지 않는다
  const flip = el('button', { className: 'flip', ariaLabel: '할인', title: '누르면 할인으로 바뀝니다', onclick: () => {
    off = !off; draw();
    const total = won($('total').value);
    if (off) {
      follow = true;
      // 금액만 적은 내역은 그 금액을 품목으로 옮기고 거기서 뺀다
      if (rows().length === 1 && total > 0 && won(price.value) !== total) { addRow({ name: '', amount: total, cat: li.dataset.cat }); $('items').prepend($('items').lastChild); }
      if (!won(price.value) && total > 0 && total < others()) price.value = (others() - total).toLocaleString();   // 이미 모자란 만큼 채워 준다
      name.value ||= '할인';
    } else if (name.value === '할인') name.value = '';
    settleTotal();
    if (!off) follow = false;
    if (!price.value) price.focus();
  } });
  const v = splitVol(x.name, x.qty || 1);
  const name = el('input', { value: v.name, placeholder: '상품명', maxLength: 100, ariaLabel: '상품명' });
  const price = el('input', { value: x.amount ? Math.abs(x.amount).toLocaleString() : '', placeholder: '0', className: 'won money', inputMode: 'numeric', oninput: () => {
    if (price.value.includes('-')) { price.value = price.value.replace(/-/g, ''); off = true; draw(); }   // PC 자판으로 -를 친 경우
    settleTotal(true);
  } });
  const qty = el('input', { value: v.qty, className: 'qty', maxLength: 12, ariaLabel: '수량 또는 용량' });
  const li = el('li', { className: x.look ? 'look' : '' }, name, qty, el('span', { className: 'signed' }, flip, price), el('button', { textContent: '✕', ariaLabel: '품목 삭제', onclick: async () => {
    const what = [name.value.trim(), price.value && fmt(amountOf(li))].filter(Boolean).join(' · ');
    if (what && !await ask('이 품목을 삭제할까요?', what, '삭제', true)) return;   // 빈 줄은 바로 지운다
    if (off) { price.value = ''; settleTotal(); }
    li.remove(); refreshCommon(); check();
  } }));
  li.dataset.code = x.code || ''; li.dataset.cat = x.cat; draw();
  $('items').append(li);
  return name;
}

// who(누구 몫)와 paidBy(낸 사람)는 화면에 없고 모두 공동·적은 사람으로 저장된다. 개인 지출을 붙일 때 기존 기록을 고치지 않아도 되도록 함께 저장한다
const formItems = () => rows().map(li => ({
  ...joinVol(li.children[0].value.trim(), li.querySelector('.qty').value), amount: amountOf(li), cat: li.dataset.cat,
  who: 'both', code: li.dataset.code,
}));

function refreshCommon() {
  const list = formItems();
  if (list.length) setCat(common(list));
  say('catNote', list.length && !common(list) ? '상품마다 분류가 다릅니다. 여기서 고르면 모두 바뀝니다.' : '');
}
$('cat').onchange = () => { rows().forEach(li => { li.dataset.cat = catNow(); }); refreshCommon(); drawGiftRows(); };
// 배우자가 방금 고친 분류를 덮어쓰지 않도록 새로 읽은 목록을 고친다
async function saveCats(edit) {
  await limit(loadCats);
  const next = edit();
  await put(ref('shared', 'cats'), next); setCats(next);
}
let renaming = '';   // 이름을 고치고 있는 분류. 비어 있으면 새 분류 추가
function openCat(cat = '') {
  renaming = cat;
  say('catTitle', cat ? `'${labelOf(cat)}' 수정` : `${KINDS[kind]} 분류 추가`); say('catOk', cat ? '저장' : '추가'); $('catName').value = cat && labelOf(cat);
  look.cat = { ...added.look[cat] }; showLook('cat', cat ? lookOf(cat) : tagLook(kind, added.out.length)); openIcons('cat', false); sheet('catSheet');
}
$('catAdd').onclick = () => openCat();
$('catForm').onsubmit = e => submit(e, async () => {
  const name = $('catName').value.trim();
  let cat = renaming;
  const looks = () => (Object.keys(look.cat).length ? { look: { ...added.look, [cat]: look.cat } } : {});
  await saveCats(() => {
    const known = Object.keys(KINDS).flatMap(k => [...CATS[k], ...added[k]]), same = known.find(c => c !== cat && labelOf(c) === name), no = say => { throw Object.assign(new Error(), { say }); };
    if (name === UNSORTED) no('봇이 분류를 모를 때 쓰는 이름이에요. 다른 이름으로 적어 주세요.');
    if (cat) {
      if (same) no('이미 쓰는 이름이에요. 다른 이름으로 적어 주세요.');
      const names = { ...added.names, [cat]: name };
      if (name === cat) delete names[cat];
      return { ...added, names, ...looks() };
    }
    if (same && (kindOf(same) !== kind || !added.hide.includes(same))) no(`${KINDS[kindOf(same)]} 분류에서 쓰는 이름이에요. 다른 이름으로 적어 주세요.`);
    if (!same && known.includes(name)) no(`지금 '${labelOf(name)}' 분류의 원래 이름이에요. 다른 이름으로 적어 주세요.`);
    cat = same || name;
    return { ...added, hide: added.hide.filter(c => c !== cat), ...(!same && { [kind]: [...added[kind], name] }), ...looks() };
  });
  if (renaming) return setCat(catNow());
  setCat(cat); $('cat').onchange();
}, '저장했습니다.');
// 분류를 고치거나 뺀다. 뺐으면 true
async function dropCat(cat) {
  const what = await ask(`'${labelOf(cat)}' 분류`, '이름·아이콘·색을 수정하면 이미 적은 내역에도 적용됩니다. 빼면 목록에서만 사라지고 이미 적은 내역은 그대로 남습니다.', '빼기', true, '수정');
  if (!what) return;
  if (what === 'alt') return openCat(cat);
  if (!catsOf(kind).some(c => c !== cat)) return toast('분류는 하나 이상 있어야 해요.');
  try { await saveCats(() => ({ ...added, hide: [...new Set([...added.hide, cat])] })); } catch (err) { return toast(`빼지 못했어요. (${why(err)})`); }
  toast('분류를 뺐습니다.');
  return true;
}
$('catDel').onclick = async () => {
  const cat = catNow(), e = editing;
  if (!cat) return say('catNote', '수정하거나 뺄 분류를 먼저 골라 주세요.');
  if (!await dropCat(cat)) return;
  if (editing !== e || catNow() !== cat) return;
  // 다른 분류로 몰래 바뀌어 저장되지 않게 비워 두고 다시 고르게 한다
  rows().forEach(li => { li.dataset.cat = ''; }); setCat(''); say('catNote', '분류를 다시 골라 주세요.');
};

function check() {
  const n = rows().length, parts = formItems().reduce((s, i) => s + i.amount, 0), total = won($('total').value), diff = total - parts, ok = total && (!n || !diff), box = $('check');
  say('count', n ? `${n}개` : '금액만 적어도 됩니다');
  $('kind').hidden = !!n || Scan.active;   // 품목이 있으면 영수증이므로 지출
  box.hidden = !n && !Scan.active;
  box.className = ok ? '' : 'bad';
  box.textContent = !total ? (Scan.active ? '결제금액을 못 읽었어요. 영수증이 길면 아래쪽을 상품 2~3개가 겹치게 이어서 찍어 주세요.' : '금액을 비워 두면 품목 합계로 저장합니다.')
    : !n ? `상품 없이 결제금액 ${fmt(total)}만 저장합니다`
    : !diff ? `품목 합계와 결제금액이 ${fmt(total)}으로 일치합니다`
    : `품목 합계 ${fmt(parts)} · 결제금액과 ${fmt(Math.abs(diff))} 차이. 그대로 저장하면 차이는 "${diff > 0 ? '기타' : '할인'}" 품목으로 들어갑니다.`;
  $('more').hidden = !Scan.active;
  $('more').className = ok ? '' : 'primary';
}
$('total').oninput = check;

function openForm(e, title) {
  asGift = from === 'gift' || !!e.side;
  for (const id of ['formError', 'homeError']) say(id, '');
  $('date').value = e.date; $('store').value = e.store; $('memo').value = e.memo; const first = e.items[0]?.cat || e.cat || catsOf('out')[0], k = kindOf(first), minus = k === 'save' && e.total < 0;
  $('total').value = e.total ? (minus ? -e.total : e.total).toLocaleString() : '';
  // 품목 없이 금액만 적은 지출은 이름 없는 품목 하나로 저장돼 있다 → 다시 열 때도 금액 칸만 보여 준다
  const plain = e.items.length === 1 && !e.items[0].name && !e.items[0].code;
  $('items').replaceChildren(); if (!plain) e.items.forEach(addRow);
  // 자산 목록을 못 불러왔거나 지운 계좌여도 연결이 사라지지 않게 한다
  options($('asset'), [['', '선택 안 함'], ...(e.asset && !assets.some(a => a.id === e.asset) ? [[e.asset, '연결된 계좌']] : []), ...assets.filter(a => ASSET[a.type][1]).map(a => [a.id, a.name])]);
  $('asset').value = e.asset || '';
  setKind(k, e.items.length ? common(e.items) : first); $('take').checked = minus || isTaken({ ...e, items: [{ cat: first }] }); drawTake();
  $('shopBox').hidden = true; $('remove').hidden = !!editing.isNew; saving(false);
  refreshCommon(); check();
  const guess = e.side || sideOf(first), who = giftOn() ? person(e.store, e.event) : { name: e.store, event: '' };
  $('store').value = who.name; $('event').value = who.event; $('side').value = (e.side || guess !== '없음' && !editing.isNew ? guess : ''); drawGiftRows();
  say('title', title); show('form');
  clean = Scan.active ? '' : snap();   // 방금 읽은 영수증은 손대지 않았어도 나갈 때 물어본다
}
const newEntry = () => { from = ['calendar', 'gift'].includes(cur) ? cur : 'home'; return { id: doc(col('expenses')).id, isNew: true }; };

const scanBy = run => async () => {
  if (!await leave()) return;
  if (cur === 'form') { show('home'); LOAD.home(); }   // 카메라를 그냥 닫아도 비운 입력 화면에 남지 않게
  run();
};
$('start').onclick = scanBy(() => Scan.start());
$('photo').onclick = scanBy(() => $('file').click());
$('more').onclick = () => Scan.more();
$('manual').onclick = async () => {
  if (!await leave()) return;
  Scan.reset(); editing = newEntry();
  openForm({ date: onDay() || today(), store: '', memo: '', total: 0, items: [] }, '내역 적기');
};
function openEntry(e) {
  if (e.was) return openCancelled(e);
  from = cur; Scan.reset(); editing = e;
  openForm(e, '내역 고치기'); showShop(e);
}
// 연 내역의 가게에서 여섯 달 동안 쓴 것. 처음 간 곳이면 보여 줄 것이 없다
async function showShop(e) {
  if (kindOfEntry(e) !== 'out' || !e.store) return;
  const m = e.date.slice(0, 7), first = addMonth(m, -5);
  try {
    const s = shopStats(have(first, m) || await limit(() => fetchMonths(first, m)), e.store, m);
    if (editing !== e || cur !== 'form' || s.count < 2 || !s.now.length) return;
    const when = m === today().slice(0, 7) ? '이번 달' : `${+m.slice(5)}월`;
    $('shopText').replaceChildren(...whole(`${when} ${s.now.length}번, 한 번에 평균 ${fmt(s.mean)} 썼어요.`));
    $('shopNote').replaceChildren(...whole(s.before ? `그 전달에는 ${s.before}번, 평균 ${fmt(s.beforeMean)}이었어요.` : '그 전달에는 기록이 없어요.'));
    $('shopBars').replaceChildren(bars(s.months.map(([k, n]) => [`${+k.slice(5)}월`, n]), 5));
    $('shopList').replaceChildren(...recent(s.now).map(x => el('div', { className: 'entry' }, el('span', { className: 'what' }, el('strong', { textContent: x.store }), el('small', { textContent: dayName(x.date) })), el('span', { className: 'won', textContent: fmt(x.total) }))));
    $('shopBox').hidden = false;
  } catch { /* 덧붙이는 정보라 못 받아도 내역은 고칠 수 있다 */ }
}

// 영수증 사진을 봇에게 보내 Gemini로 읽는다. 봇이 켜지는 시간까지 기다리고, 실패하면 scan.js가 휴대폰 인식으로 읽는다
window.askAI = async photos => {
  const r = await fetch(`${BOT}/scan`, { method: 'POST', signal: AbortSignal.timeout(40000), body: [await auth.currentUser.getIdToken(), ...photos].join('\n') });
  if (!r.ok) throw new Error(r.status);
  return r.json();
};
// 전에 고친 이름을 불러온다. 늦으면 읽은 이름 그대로 보여 준다
async function recall(items) {
  const codes = [...new Set(items.map(i => i.code).filter(c => /^\d{12,14}$/.test(c) && !known[c]))];
  await limit(() => Promise.all(codes.map(async c => { const d = await getDoc(ref('products', c)); if (d.exists()) known[c] = d.data(); })), 4000, 1).catch(() => {});
}
// 읽은 상품 → 품목 줄
const scanned = (i, cat) => ({ code: i.code, qty: i.qty, amount: i.amount - i.discount, name: known[i.code]?.name || i.name, cat, look: !known[i.code] && (i.check || !/[가-힣]/.test(i.name)) });
window.onScan = async r => {
  const keep = editing?.isNew && rows().length;   // 이어 찍은 경우 이미 고른 값을 유지
  await recall(r.items);
  // 분류는 영수증 전체에 하나. 전에 기억한 상품들의 분류가 모두 같으면 그것으로 시작한다
  const cat = (keep && catNow()) || common(r.items.map(i => known[i.code]).filter(Boolean)) || catsOf('out')[0];
  editing ||= newEntry();
  openForm({
    date: r.date || (keep && $('date').value) || today(), store: r.store || (keep ? $('store').value : ''), memo: keep ? $('memo').value : '', total: r.total,
    items: r.items.map(i => scanned(i, cat)),
  }, '영수증 확인');
  if (!r.date) say('formError', '날짜를 못 읽었어요. 맞는지 확인해 주세요.');
};
// 적던 내역에 사진 속 상품만 더한다. 이미 적은 값은 바꾸지 않고 빈 칸만 채운다
window.onAdd = async r => {
  await recall(r.items);
  const first = !rows().length, blank = editing.isNew && snap() === clean;
  show('form');
  if (!r.items.length) return say('formError', '사진에서 상품을 찾지 못했어요. 다른 사진으로 해 주세요.');
  // 분류를 아직 안 고른 내역(미분류)은 비워 두어 저장하기 전에 고르게 한다
  const cat = catNow() || (first ? '' : catsOf('out')[0]);
  if (blank && r.date) $('date').value = r.date;
  if (!$('store').value.trim()) $('store').value = r.store;
  if (first && !won($('total').value) && r.total) $('total').value = r.total.toLocaleString();   // 다른 품목이 있으면 사진의 합계는 전체 금액이 아니다
  r.items.forEach(i => addRow(scanned(i, cat)));
  refreshCommon(); check();
  if (!cat) say('catNote', '분류를 골라 주세요.');
  $('add').scrollIntoView({ block: 'center' });
};

const sameDay = async (id, date, total) => read(await getDocs(query(col('expenses'), where('date', '==', date)))).find(e => e.id !== id && e.total === total);
// 바코드가 있고 이름이나 분류가 기억과 다르면 새로 기억한다
const learn = i => /^\d{12,14}$/.test(i.code) && i.name && (known[i.code]?.name !== i.name || known[i.code]?.cat !== i.cat);
// 내역 하나와 그 상품들의 기억을 함께 저장할 목록에 넣는다
function stage(batch, id, data) {
  batch.set(ref('expenses', id), { ...data, by: ME, at: serverTimestamp() });
  for (const i of data.items) if (learn(i)) batch.set(ref('products', i.code), { name: i.name, cat: i.cat });
}
const saving = on => { $('save').disabled = $('remove').disabled = on; say('save', on ? '저장하는 중' : '저장'); };

$('save').onclick = async () => {
  const date = $('date').value, event = $('event').value.trim(), store = [$('store').value.trim(), event].filter(Boolean).join(' '), gift = giftOn(), memo = $('memo').value.trim(), e = editing;
  const items = formItems().filter((i, n) => i.amount || (i.name && !rows()[n].dataset.off)), parts = items.reduce((s, i) => s + i.amount, 0), total = kind === 'save' && $('take').checked ? -Math.abs(won($('total').value)) : won($('total').value) || parts;
  if (!/^20\d\d-\d\d-\d\d$/.test(date)) return say('formError', '날짜를 정해 주세요.');
  if (!total) return say('formError', '금액을 적어 주세요.');
  if (kind === 'out' && items.length && total < 0) return say('formError', '할인이 품목 금액보다 많아요.');
  if (items.length ? items.some(i => !i.cat) : !catNow()) return say('formError', '분류를 골라 주세요.');
  // 품목 합계와 결제금액이 늘 같아야 분류별·사람별 합계가 맞는다
  if (total !== parts) items.push({ name: items.length ? (total > parts ? '기타' : '할인') : '', amount: total - parts, cat: catNow() || items[0].cat, who: 'both', qty: 1, code: '' });
  let asset = kind === 'save' || $('take').checked ? $('asset').value : '';
  if (kind === 'out' && $('take').checked && !asset) return say('formError', '어느 계좌에서 꺼냈는지 골라 주세요.');
  if (gift && !$('side').value) return say('formError', '누구 쪽인지 골라 주세요.');
  if (store.length > 100) return say('formError', '이름이 너무 길어요.');
  if (items.length > 200) return say('formError', '품목이 너무 많아요.');
  saving(true); say('formError', '');
  try {
    if (e.isNew && !e.sent) {
      const same = await limit(() => sameDay(e.id, date, total));
      const swap = same && Scan.active && kindOfEntry(same) === 'out';   // 먼저 적어 둔 지출의 영수증을 찍은 경우
      const what = !same || await ask('같은 내역이 이미 있어요', `${dayName(date)} ${nameOf(same)} ${fmt(total)}. ${swap ? '이 내역을 영수증으로 바꾸거나, 따로 하나 더 저장할 수 있어요.' : '그래도 저장할까요?'}`, swap ? '따로 저장' : '저장', false, swap && '영수증으로 바꾸기');
      if (!what) return saving(false);
      if (what === 'alt') { e.id = same.id; e.cancel = same.cancel; e.paidBy = same.paidBy; e.memo = same.memo; asset ||= same.asset; }
    }
    e.sent = true;
    await limit(() => {
      const batch = writeBatch(db);
      stage(batch, e.id, { date, store, memo: memo || (e.isNew && e.memo) || '', paidBy: e.paidBy || ME, total, items, ...(asset && { asset }), ...(e.cancel && { cancel: true }), ...(gift && { side: $('side').value, event }) });
      return commit(batch);
    });
    for (const i of items) if (learn(i)) known[i.code] = { name: i.name, cat: i.cat };
    fresh = { id: e.id }; done(date); toast('저장했습니다.');
  } catch (err) { trouble(err, '저장'); }
};

$('remove').onclick = async () => {
  const e = editing;
  if (!await ask('이 내역을 삭제할까요?', `${nameOf(e)} ${fmt(e.total)}`, '삭제', true)) return;
  saving(true); say('save', '삭제하는 중');
  try {
    const target = ref('expenses', e.id), kept = await wipe(target);
    done(e.date); toastWiped(target, kept);
  } catch (err) { trouble(err, '삭제'); }
};

function done(date) {
  Scan.reset(); editing = null; saving(false); changed();
  if (['home', 'calendar'].includes(from) && month !== date.slice(0, 7)) { month = date.slice(0, 7); expenses = null; picked = ''; homeScroll = 0; }
  if (from === 'calendar') picked = date;
  show(from); LOAD[from]();
}
function trouble(err, what) {
  saving(false);
  say('formError', err.message === 'slow' ? `서버가 답하지 않아 ${what}됐는지 확인하지 못했어요. 다시 눌러도 두 번 들어가지 않습니다.` : `${what}하지 못했어요. (${why(err)})`);
}

$('add').onclick = () => { addRow({ name: '', amount: 0, cat: catNow() || catsOf('out')[0] }).focus(); refreshCommon(); check(); };
$('addPhoto').onclick = () => $('itemFile').click();
$('cancel').onclick = () => go(['search', 'settings'].includes(cur) ? 'home' : SIDE[cur] ? back : from);

// ---------- 자산 ----------
// 종류 → [그림, 저축 기록을 연결하면 고를 분류]
const ASSET = { 예금: [[BANK, '#0b78a0'], '예적금'], 적금: [[PIG, '#6a4be0'], '예적금'], 현금: [[SWAP, '#0b7d52'], '현금이체'], 청약: [[KEY, '#a86000'], '청약'], 연금: [[SPROUT, '#3f6f3a'], '연금저축'], 주식: [[CHART, '#d03f1b'], '주식코인'], 코인: [[COIN, '#8a5a00'], '주식코인'], 부동산: [[HOUSE, '#2146e0'], ''] };
// 자산 화면의 묶음(이 순서로 한 줄씩)
const HOLD = { 적금: ['적금', '청약'], 예금: ['예금', '현금'], 투자: ['주식', '코인', '연금', '부동산'] };
const assetLook = a => { const [d, c] = ASSET[a.type][0]; return [GLYPH[a.icon] || d, a.color || c]; };
$('asset').onchange = () => { const a = assets.find(x => x.id === $('asset').value); if (a && kind === 'save') setCat(ASSET[a.type][1]); };
async function loadAssets() {
  drawAssets();
  try {
    const [list] = await limit(() => Promise.all([getDocs(query(col('expenses'), where('asset', '>', ''))).then(read), loadShared()]));
    if (!auth.currentUser) return;
    flows = list; linked = {}; for (const e of list) linked[e.asset] = (linked[e.asset] || 0) + moved([e]);
    say('assetError', ''); drawAssets();
  } catch (err) { say('assetError', `자산을 불러오지 못했어요. 오른쪽 위 새로고침을 눌러 주세요. (${why(err)})`); }
}
// 1억 5,000만처럼 짧게
const big = n => (n < 10000 ? fmt(n) : [n >= 1e8 && `${Math.floor(n / 1e8)}억`, Math.floor(n % 1e8 / 1e4) && `${Math.floor(n % 1e8 / 1e4).toLocaleString()}만`].filter(Boolean).join(' '));
// 아이폰은 5,000만·2021.01.01 중간에서 줄을 바꾸므로 숫자가 든 낱말은 묶는다
const whole = s => s.split(' ').flatMap(w => [/^\S{0,3}\d[\d.,]*\S{0,3}$/.test(w) ? el('span', { className: 'nowrap', textContent: w }) : w, ' ']);
function drawAssets() {
  drawLine();
  if (!linked) { hold('assetSum'); return $('assetList').replaceChildren(...skeleton(2)); }
  const now = a => worth(a, linked[a.id]), add = l => l.reduce((s, a) => s + now(a), 0), all = add(assets);
  roll('assetSum', all); say('assetNote', assets.length ? '' : '통장, 적금, 집처럼 가진 것을 추가해 보세요.');
  const groups = Object.entries(HOLD).map(([name, types]) => [name, assets.filter(a => types.includes(a.type))]).filter(([, l]) => l.length);
  $('assetList').replaceChildren(...groups.map(([name, l]) => el('section', { className: 'card days' }, el('h3', {}, el('span', { textContent: name }), el('span', { className: 'won', textContent: fmt(add(l)) })),
    ...l.sort((x, y) => now(y) - now(x) || x.name.localeCompare(y.name)).map(a => {
      const t = a.type, paid = VALUED.includes(t) && a.buy, gain = now(a) - a.buy, term = TERM.includes(t), end = t === '적금' && a.end, get = end && payout(a);
      return el('button', { className: 'entry wrap', onclick: () => openFlows(a) }, bead(assetLook(a)),
        el('span', { className: 'what' }, el('strong', { textContent: a.name }), el('small', {}, ...whole([t !== name && t, a.place, paid && gain && `산 값보다 ${gain > 0 ? '+' : '-'}${big(Math.abs(gain))} (${Math.round(gain / a.buy * 100)}%)`, !term && a.date && `${dot(a.date)}부터`, a.note].filter(Boolean).join(' · '))),
          ...(term ? [a.date && `시작일 ${dot(a.date)}`, end && `만기일 ${dot(end)}`, a.rate && `연 ${a.rate}%`, get && `만기 예상 수령액 ${fmt(get)}`].filter(Boolean).map(s => el('small', {}, ...whole(s))) : [])),
        el('span', { className: 'won', textContent: fmt(now(a)) }));
    }))));
}
// 자산을 누르면 연결된 저축과 꺼내 쓴 지출을 띄운다. 자산 고치기는 이 창에서
function openFlows(a) {
  const list = recent(flows.filter(e => e.asset === a.id));
  say('flowTitle', a.name); say('flowNow', fmt(worth(a, linked[a.id])));
  $('flowList').replaceChildren(...(list.length ? list.map(e => el('button', { className: 'entry', onclick: () => { $('flowSheet').close(); openEntry(e); } }, icon(e.items[0].cat),
    el('span', { className: 'what' }, el('strong', { textContent: nameOf(e) }), el('small', { textContent: [dayName(e.date, true), e.store && e.memo].filter(Boolean).join(' · ') })), wonOf(e, e.was ? e.was[0] : moved([e])))) : [el('p', { className: 'note', textContent: '이 자산에 연결한 내역이 없습니다. 저축을 적을 때 계좌를 고르면 여기에 모입니다.' })]));
  $('flowEdit').onclick = () => { $('flowSheet').close(); openAsset(a); };
  sheet('flowSheet');
}
// 자산 변화 그래프
let points = [];
$('lineSize').replaceChildren(...[[6, '6개월'], [12, '1년'], [0, '전체']].map(([k, text]) => radio('lineSize', k, text))); setRadio('lineSize', '6');
$('lineSize').onchange = drawLine;
function drawLine() {
  if ($('lineBox').hidden = !linked || !assets.length) return;
  points = assetLine(assets, flows, today().slice(0, 7), +chosen('lineSize'));
  const all = points.map(p => p.n), low = Math.min(...all), gap = Math.max(...all) - low, last = points.length - 1, diff = all[last] - all[0], name = ({ m }) => (last < 6 ? `${+m.slice(5)}월` : m.slice(2).replace('-', '.'));
  // 0원부터 그리면 집값에 눌려 변화가 안 보이므로 가장 적은 달을 바닥으로 둔다. 변화가 없으면 가운데 한 줄
  points.forEach((p, i) => { p.x = i / last * 100; p.y = gap ? 92 - (p.n - low) / gap * 84 : 50; });
  enter('assets', 'linePlot');
  const path = points.map(p => `${p.x} ${p.y}`).join('L');
  $('linePlot').replaceChildren(svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { class: 'under', d: `M0 100L${path}L100 100z` }), svg('path', { class: 'over', d: `M${path}` })), el('i'));
  $('lineSum').replaceChildren(...whole(`${dot(points[0].m)}${diff ? `보다 ${big(Math.abs(diff))}${Math.abs(diff) < 1e4 ? '' : '원'} ${diff > 0 ? '늘었어요.' : '줄었어요.'}` : ' 이후 달라지지 않았어요.'}`));
  $('lineMonths').replaceChildren(...[0, 1, 2, 3, 4, 5].map(i => el('span', { textContent: name(points[Math.round(i / 5 * last)]) })));
  $('linePick').max = last; pickMonth(last);
}
const dot = d => yy(d.replaceAll('-', '.'));
function pickMonth(i) {
  const p = points[i], [y, m] = p.m.split('-'), text = `${yy(y)}년 ${+m}월 · ${fmt(p.n)}`, mark = $('linePlot').querySelector('i'), tip = $('lineTip');
  $('linePick').value = i; $('linePick').ariaValueText = text;
  mark.style.left = `${p.x}%`; mark.style.setProperty('--y', `${p.y}%`);
  tip.textContent = text; tip.style.left = `${p.x}%`; tip.style.transform = `translateX(-${p.x}%)`;   // 양 끝에서 화면 밖으로 나가지 않게
}
$('linePick').oninput = e => pickMonth(+e.target.value);
// 선을 짚거나 마우스를 올리면 그 자리를 고른다
const slide = (id, last, pick) => { $(id).onpointerdown = $(id).onpointermove = e => {
  if (e.type === 'pointermove' && e.pointerType !== 'mouse' && !e.buttons) return;
  const r = $(id + 'Plot').getBoundingClientRect();
  pick(Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * last()));
}; };
slide('line', () => points.length - 1, pickMonth); slide('pace', () => paces.n - 1, pickPace);
const TERM = ['예금', '적금'];   // 이자율이 있는 종류. 만기는 적금만
let assetId;   // 고치고 있는 자산의 id
options($('assetType'), Object.keys(ASSET).map(t => [t, t]));
function assetFields() {
  const t = $('assetType').value, valued = VALUED.includes(t);
  showLook('asset', assetLook({ type: t, ...look.asset }));
  say('assetNowName', valued ? '지금 가치' : '지금 잔액'); $('assetBuyRow').hidden = !valued; $('assetPlaceRow').hidden = t !== '부동산';
  $('assetRateRow').hidden = $('assetRate').disabled = !TERM.includes(t);   // 숨긴 칸의 잘못된 값이 저장을 막지 않게
  $('assetEndRow').hidden = $('assetEnd').disabled = $('assetMonthlyRow').hidden = t !== '적금';
  say('assetTip', valued ? '지금 가치를 비우면 산 값으로 셉니다.' : '저축을 적을 때 이 계좌를 고르면 잔액이 저절로 바뀝니다. 실제 잔액과 다르면 여기서 맞추세요.'
    + (t === '적금' ? ' 시작일, 만기일, 이자율, 매달 넣는 돈을 모두 적으면 만기 예상 수령액(단리, 이자 세금 15.4%를 뺀 금액)이 나옵니다.' : ''));
}
$('assetType').onchange = assetFields;
function openAsset(a) {
  if (!linked) return;
  assetId = a?.id || doc(col('assets')).id;
  const n = x => (x ? x.toLocaleString() : '');
  say('assetTitle', a ? '자산 고치기' : '자산 추가'); $('assetRemove').hidden = !a;
  $('assetName').value = a?.name || ''; $('assetType').value = a?.type || '예금'; $('assetNow').value = n(a && (VALUED.includes(a.type) ? a.value : worth(a, linked[a.id]))); $('assetBuy').value = n(a?.buy);
  $('assetDate').value = a?.date || ''; $('assetEnd').value = a?.end || ''; $('assetRate').value = a?.rate || ''; $('assetMonthly').value = n(a?.monthly); $('assetPlace').value = a?.place || ''; $('assetMemo').value = a?.note || '';
  look.asset = ownLook(a); assetFields(); openIcons('asset', false); sheet('assetSheet');
}
$('addAsset').onclick = () => openAsset();
$('assetForm').onsubmit = e => submit(e, () => {
  const type = $('assetType').value, valued = VALUED.includes(type), now = won($('assetNow').value), term = TERM.includes(type), date = $('assetDate').value, end = type === '적금' ? $('assetEnd').value : '';
  if (date && end && end <= date) throw Object.assign(new Error(), { say: '만기일은 시작일보다 뒤여야 해요.' });
  // 계좌는 적은 잔액에서 연결된 기록을 뺀 값을 저장해, 뒤에 적는 저축이 그 위에 더해지게 한다
  const value = valued ? now : now - (linked[assetId] || 0);
  return put(ref('assets', assetId), { name: $('assetName').value.trim(), type, value, hist: keepValue(assets.find(a => a.id === assetId), type, value, today().slice(0, 7)), buy: valued ? won($('assetBuy').value) : 0, date, end, rate: term ? +$('assetRate').value : 0, monthly: type === '적금' ? Math.max(0, won($('assetMonthly').value)) : 0, place: type === '부동산' ? $('assetPlace').value.trim() : '', note: $('assetMemo').value.trim(), ...look.asset });
}, '저장했습니다.');
$('assetRemove').onclick = () => erase('assetSheet', '이 자산을 삭제할까요?', '연결된 저축 기록은 그대로 남습니다.', ref('assets', assetId));

// ---------- 경조사 ----------
let giftShow = '', giftSide = '';   // 전체·보냄(given)·받음(got), 누구 손님인지
$('giftKind').replaceChildren(...[['', '전체'], ['given', '보냄'], ['got', '받음']].map(([k, text]) => radio('giftKind', k, text))); setRadio('giftKind', '');
$('giftKind').onchange = () => { giftShow = chosen('giftKind'); drawGift(); };
$('giftSide').replaceChildren(...['', '유리', '구슬', '공동'].map(s => radio('giftSide', s, s || '모두'))); setRadio('giftSide', '');
$('giftSide').onchange = () => { giftSide = chosen('giftSide'); drawGift(); };
$('giftQ').oninput = drawGift;
async function loadGift() {
  drawGift();
  try { await loadAll(); say('giftError', ''); if (auth.currentUser) drawGift(); } catch (err) { say('giftError', loadFail(err)); }
}
function drawGift() {
  if (!all) { say('giftGiven', '…'); say('giftGot', '…'); return $('giftList').replaceChildren(...skeleton(2)); }
  const everyone = gifts(recent(all), giftSide), q = $('giftQ').value.trim().toLowerCase(), add = k => everyone.reduce((s, p) => s + p[k], 0), named = p => p.name || '이름 없는 기록';
  const list = everyone.filter(p => (!giftShow || p[giftShow]) && named(p).toLowerCase().includes(q));
  say('giftGiven', fmt(add('given'))); say('giftGot', fmt(add('got')));
  const open = new Set([...$('giftList').querySelectorAll('details[open]')].map(d => d.dataset.name));
  $('giftList').replaceChildren(...(list.length ? list.map(p => {
    const d = el('details', { open: open.has(p.name) }, el('summary', {}, icon(p.list[0].cat),
      el('span', { className: 'what' }, el('strong', { textContent: named(p) }), !giftSide && p.list[0].side !== '없음' ? el('small', { textContent: `· ${p.list[0].side}` }) : ''),
      el('span', { className: 'gave' }, ...[['보냄', p.given, ''], ['받음', p.got, 'in']].filter(([, n]) => n).map(([k, n, c]) => el('span', { className: `won ${c}` }, el('small', { textContent: k + ' ' }), fmt(n))))),
    ...p.list.map(x => el('button', { className: 'sub', onclick: () => openEntry(x.e) }, el('small', { textContent: x.key === 'got' ? '받음' : '보냄' }), el('span', { textContent: [dot(x.e.date), x.event, ...new Set(x.e.items.filter(i => i.cat === x.cat).map(i => i.name)), x.e.memo].filter(Boolean).join(' · ') }), wonOf(x.e, x.e.was ? x.e.was[0] : x.amount))));
    d.dataset.name = p.name;
    return d;
  }) : [everyone.length ? el('p', { className: 'note', textContent: '해당하는 기록이 없습니다.' }) : empty('경조사 기록이 없습니다', '제목에 이름을 적으면 사람마다 모입니다.')]));
}
for (const [id, cat] of [['giftOut', GIFT_OUT], ['giftIn', GIFT_IN]]) $(id).onclick = () => {
  const list = catsOf(kindOf(cat)).filter(isGift), of = s => list.find(c => sideOf(c) === s), mine = of(giftSide) || of('공동') || list[0] || catsOf(kindOf(cat))[0];   // 고른 쪽의 분류로 시작
  Scan.reset(); editing = newEntry();
  openForm({ date: today(), store: '', memo: '', total: 0, items: [], cat: mine, side: giftSide }, cat === GIFT_IN ? '받은 돈 적기' : '보낸 돈 적기');
};

// ---------- 리포트 ----------
let size = 1, told = null;   // 몇 달짜리 리포트인지, 불러온 자료
$('reportSize').replaceChildren(...[[1, '월간'], [3, '분기'], [6, '반기'], [12, '연간']].map(([n, text]) => radio('reportSize', String(n), text))); setRadio('reportSize', '1');
$('reportSize').onchange = () => { size = +chosen('reportSize'); loadReport(); };
async function loadReport() {
  const s = span(size, month, today()), stale = () => s.name !== span(size, month, today()).name || !auth.currentUser;
  if (told?.name !== s.name) { const got = have(s.before.slice(0, 7), s.last.slice(0, 7)); told = got && { name: s.name, list: got }; }
  drawReport(s);
  try {
    const [list] = await limit(() => Promise.all([between(s.before, s.last), loadCats()]), 20000);
    if (stale()) return;
    told = { name: s.name, list }; say('reportError', ''); drawReport(s);
  } catch (err) { if (!stale()) { say('reportError', loadFail(err)); if (!told) drawReport(s, true); } }
}
// 이번 달과 지난달을 날짜별로 쌓아 겹쳐 그린다(월간 리포트만). 이번 달 선은 오늘까지만
let paces = null;
function drawPace(list, now) {
  const prev = addMonth(month, -1), a = pace(list, month, now ? +today().slice(8) : 31), b = pace(list, prev), n = Math.max(daysIn(month), daysIn(prev));
  if ($('paceBox').hidden = month > today().slice(0, 7) || !b.some(Boolean)) return;
  const low = Math.min(0, ...a, ...b), gap = Math.max(1, ...a, ...b) - low, x = i => i / (n - 1) * 100, y = v => 97 - (v - low) / gap * 94, path = l => 'M' + l.map((v, i) => `${x(i)} ${y(v)}`).join('L');
  paces = { a, b, n, x, y };
  $('pacePlot').replaceChildren(svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { class: 'before', d: path(b) }), svg('path', { class: 'over', d: path(a) })), el('i'));
  say('paceNowName', now ? '이번 달' : `${+month.slice(5)}월`); say('paceOldName', now ? '지난달' : `${+prev.slice(5)}월`);
  $('paceDays').replaceChildren(...[1, 10, 20, n].map(d => { const s = el('span', { textContent: `${d}일` }); s.style.left = `${x(d - 1)}%`; return s; }));
  $('pacePick').max = n - 1; pickPace(a.length - 1);
}
function pickPace(i) {
  const { a, b, x, y } = paces, now = a[i], old = b[Math.min(i, b.length - 1)], mark = $('pacePlot').querySelector('i'), text = n => (n === undefined ? '아직' : fmt(n));
  say('paceDay', `${i + 1}일까지`); say('paceNow', text(now)); say('paceOld', text(old));
  $('pacePick').value = i; $('pacePick').ariaValueText = `${i + 1}일까지 ${$('paceNowName').textContent} ${text(now)}, ${$('paceOldName').textContent} ${text(old)}`;
  mark.style.left = `${x(i)}%`; mark.style.setProperty('--y', `${y(now ?? old)}%`); mark.className = now === undefined ? 'old' : '';
}
$('pacePick').oninput = e => pickPace(+e.target.value);
function drawReport(s, failed) {
  say('reportName', s.name); drawNow();
  const keep = !told && !failed && $('reportCards').childElementCount && !$('reportCards').querySelector('.skeleton');
  waiting('report', !!keep);
  if (size > 1 || !told && !keep) $('paceBox').hidden = true;
  if (keep) { say('reportHead', '…'); return say('reportSub', '…'); }
  if (!told) { say('reportHead', '…'); say('reportSub', ''); return $('reportCards').replaceChildren(...skeleton(3)); }
  enter('report', 'reportCards', 'pacePlot');
  if (size === 1) drawPace(told.list, s.now);
  const r = report(told.list, s, MONTHLY), diff = r.total - r.before, pct = (n, of) => Math.round(n / of * 100), than = `${{ 1: '지난달', 3: '지난 분기', 6: '지난 반기', 12: '지난해' }[size]}${s.now ? ' 같은 기간' : ''}`;
  $('reportHead').replaceChildren(...whole(r.total ? `${fmt(r.total)} 썼습니다.` : '적은 지출이 없습니다.'));
  $('reportSub').replaceChildren(...whole(!r.hasPrev ? '비교할 이전 기록이 없어요.' : `${than}${diff ? `보다 ${fmt(Math.abs(diff))} ${diff > 0 ? '더' : '덜'} 썼어요.` : `${s.now || size === 1 ? '과' : '와'} 같아요.`}`));
  const card = (title, text, ...kids) => el('section', { className: 'card told' }, el('h2', { textContent: title }), el('p', {}, ...whole(text)), ...kids);
  const line = (look, name, note, n) => el('div', { className: 'entry' }, look, el('span', { className: 'what' }, el('strong', { textContent: name }), el('small', {}, ...whole(note))), el('span', { className: 'won', textContent: fmt(n) }));
  const tiles = list => el('dl', { className: 'tiles' }, ...list.map(([k, n]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: fmt(n) }))));
  const DAYS = '일월화수목금토', best = r.week.indexOf(Math.max(...r.week)), [first] = r.cats, cards = [];
  if (r.total > 0) {
    if (size > 1 && r.months.length > 1) cards.push(card('달별 지출', `한 달 평균 ${fmt(Math.round(r.total / r.months.length))} 썼습니다.`, bars(r.months.map(([m, n]) => [`${+m.slice(5)}월`, n]))));
    cards.push(card('많이 쓴 분류', `${labelOf(first.cat)}에 가장 많이 썼습니다. 전체의 ${pct(first.n, r.total)}%예요.`, ...r.cats.filter(c => c.n > 0).slice(0, 5).map(c => line(icon(c.cat), labelOf(c.cat), !r.hasPrev ? `${pct(c.n, r.total)}%` : c.diff ? `${than}보다 ${short(Math.abs(c.diff))}${Math.abs(c.diff) < 1e4 ? '원' : ' 원'} ${c.diff > 0 ? '늘었어요' : '줄었어요'}` : '그대로예요', c.n))));
    if (r.income) cards.push(card('수입과 지출', `지출은 수입의 ${pct(r.total, r.income)}%입니다.${r.taken ? ` 저축에서 꺼내 쓴 ${fmt(r.taken)}은 남은 돈에서 빼지 않았어요.` : ''}`, tiles([['수입', r.income], ['저축', r.saved], ['남은 돈', r.income - r.saved - r.total + r.taken]])));
    if (r.steady > 0) cards.push(card('매달 나가는 돈', `월세·공과금처럼 매달 나가는 돈이 전체의 ${pct(r.steady, r.total)}%입니다.`, tiles([['매달 나가는 돈', r.steady], ['생활에 쓴 돈', r.total - r.steady]])));
    if (r.week[best] > 0) cards.push(card('요일별 하루 평균', `${DAYS[best]}요일에 가장 많이 썼습니다. 매달 나가는 돈은 뺀 금액이에요.`, bars(r.week.map((n, i) => [DAYS[i], n]))));
    cards.push(card('가장 많이 쓴 날', `${dayName(r.top[0])}에 ${fmt(r.top[1])} 썼습니다.`));
    if (r.shop) cards.push(card('자주 간 곳', `${r.shop.name}에서 한 번에 쓰는 돈이 ${fmt(Math.abs(r.shop.now - r.shop.before))} ${r.shop.now > r.shop.before ? '늘었습니다' : '줄었습니다'}. 1회 평균 ${fmt(r.shop.now)}이에요.`));
    if (r.few.n) cards.push(card('1만 원 미만 결제', `${r.few.n}건을 모으면 ${fmt(r.few.sum)}입니다.`));
  }
  $('reportCards').replaceChildren(...(cards.length ? cards : [empty('보여 줄 기록이 없습니다', '지출을 적으면 여기에 정리됩니다.')]));
}

// ---------- 가계부 바꾸기 ----------
function drawBook() {
  $('topBook').hidden = Object.keys(BOOKS).length < 2;   // 하나뿐이면 바꿀 것이 없다
  for (const b of document.querySelectorAll('.bookName')) b.textContent = BOOKS[book][0];
  say('topBookName', mine ? '개인' : '공동'); say('sideBookSub', BOOKS[book][1]); for (const b of document.querySelectorAll('.nick')) b.textContent = NICK[NAMES[ME]]; document.body.dataset.book = book; dress();
  $('bookList').replaceChildren(...Object.entries(BOOKS).map(([k, [name, sub]]) => el('button', { className: 'entry', ariaCurrent: k === book ? 'true' : null, onclick: () => changeBook(k) },
    el('span', { className: `mark ${k}`, ariaHidden: 'true', textContent: name[0] }), el('span', { className: 'what' }, el('strong', { textContent: name }), el('small', { textContent: sub })))));
  say('budgetNote', `${mine ? '' : '두 사람에게 똑같이 적용됩니다. '}비워 두면 예산을 쓰지 않습니다.`);
  say('dayNote', `등록하면 캘린더에 나오고, 30일 전부터 홈에 뜹니다.${mine ? ' 휴대폰 알림은 공동 가계부의 기념일만 옵니다.' : ''}`);
}
async function changeBook(k) {
  $('bookMenu').hidePopover();
  if (k === book || !await leave()) return;
  localStorage.book = k; location.reload();
}
// 누른 버튼 바로 아래에 펼친다
$('bookMenu').addEventListener('beforetoggle', e => {
  if (e.newState !== 'open') return;
  const r = $('topBook').getBoundingClientRect(), z = getComputedStyle(document.body).getPropertyValue('--z');   // z: 글자 크게의 배율
  $('bookMenu').style.top = `${r.bottom / z + 6}px`; $('bookMenu').style.left = `${Math.min(r.left / z, innerWidth / z - 232)}px`;
});
$('bookSettings').onclick = () => { $('bookMenu').hidePopover(); go('settings'); };
$('bookLogout').onclick = () => { $('bookMenu').hidePopover(); $('logout').click(); };

// ---------- 설정 ----------
function drawSettings() {
  $('payRow').hidden = NAMES[ME] !== 'goosle';   // 봇이 지금은 goosle의 결제만 받는다
  say('budgetNow', budget ? fmt(budget) : '안 정함'); say('dayCount', days.length ? `${days.length}개` : '없음'); drawCats();
  $('dayList').replaceChildren(...days.map(a => [a, nextDay(a, today())]).sort((x, y) => (x[1]?.date || '9').localeCompare(y[1]?.date || '9')).map(([a, n]) => dayEntry(a, n, n ? REPEAT[a.repeat] : '지남')));
}
// 창의 저장 버튼: 보내는 동안 막고, 실패하면 창 안에 이유를 보여 준다
async function submit(e, job, msg) {
  e.preventDefault();
  const form = e.target.closest('form'), b = form.querySelector('.primary'), error = form.querySelector('.sheetError');
  error.textContent = ''; b.disabled = true;
  try { await job(); form.closest('dialog').close(); toast(msg); LOAD[cur]?.(); } catch (err) { error.textContent = err.say || `저장하지 못했어요. 다시 해 주세요. (${why(err)})`; }
  b.disabled = false;
}
const put = (to, data) => limit(() => commit(writeBatch(db).set(to, data)));

const openBudget = () => { $('budget').value = budget ? budget.toLocaleString() : '';
  $('budgetCats').replaceChildren(...catsOf('out').map(c => chip({ type: 'checkbox', value: c, checked: !skip.includes(c) }, labelOf(c), colorOf(c))));
  sheet('budgetSheet');
};
$('budgetRow').onclick = $('setBudget').onclick = openBudget;
$('dayRow').onclick = () => sheet('dayBox');
$('pushOpen').onclick = () => sheet('pushBox');
// 분류 목록. 고르고 있는 구분(kind)은 입력 화면과 함께 쓰며, 입력 화면은 열 때마다 새로 정한다
$('catsKind').replaceChildren(...Object.entries(KINDS).map(([k, text]) => radio('catsKind', k, text)));
$('catsKind').onchange = () => { setKind(chosen('catsKind')); drawCats(); };
$('catsRow').onclick = () => { setRadio('catsKind', 'out'); setKind('out'); drawCats(); sheet('catsBox'); };
$('catsAdd').onclick = () => openCat();
function drawCats() {
  say('catsCount', `${Object.keys(KINDS).flatMap(k => catsOf(k)).length}개`);
  $('catsList').replaceChildren(...catsOf(kind).map(c => el('button', { className: 'entry', onclick: async () => { if (await dropCat(c)) drawCats(); } }, icon(c), el('span', { className: 'what' }, el('strong', { textContent: labelOf(c) })))));
}
// 화면 모드와 글자 크기는 휴대폰마다 따로 기억한다
const night = matchMedia('(prefers-color-scheme: dark)');
$('theme').replaceChildren(...[['light', '밝게'], ['dark', '어둡게'], ['auto', '기기 설정']].map(([k, text]) => radio('theme', k, text))); setRadio('theme', localStorage.theme || 'light');
$('size').replaceChildren(...[['normal', '보통'], ['big', '크게']].map(([k, text]) => radio('size', k, text))); setRadio('size', localStorage.size || 'normal');
function dress() {
  const { dataset } = document.documentElement, theme = chosen('theme');
  dataset.theme = theme === 'auto' ? (night.matches ? 'dark' : 'light') : theme; dataset.size = chosen('size');
  document.querySelector('[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--head').trim();
}
$('theme').onchange = $('size').onchange = () => { localStorage.theme = chosen('theme'); localStorage.size = chosen('size'); dress(); };
night.onchange = dress; dress();
// 지금 목록에 없는(뺀) 분류의 설정은 그대로 둔다
const budgetSkip = () => { const boxes = [...$('budgetCats').querySelectorAll('input')]; return [...skip.filter(c => !boxes.some(b => b.value === c)), ...boxes.filter(b => !b.checked).map(b => b.value)]; };
$('budgetForm').onsubmit = e => submit(e, async () => { await put(ref('shared', 'budget'), { total: Math.max(0, won($('budget').value)), skip: budgetSkip() }); checkBudget(); }, '예산을 저장했습니다.');

// 휴대폰은 공유 창(파일에 저장·메일 등), PC는 바로 내려받기
async function give(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (err) { if (err.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  el('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
$('export').onclick = async () => {
  const b = $('export');
  b.disabled = true; say('settingsError', '');
  try {
    const file = new File([csv(await loadAll())], `캐시북_${today()}.csv`, { type: 'text/csv' });
    await give(file);
  } catch (err) { say('settingsError', `파일을 만들지 못했어요. (${why(err)})`); }
  b.disabled = false;
};

$('openPw').onclick = () => { $('pwUser').value = NAMES[ME]; $('pwOld').value = $('pwNew').value = ''; sheet('pwSheet'); };
$('pwForm').onsubmit = e => submit(e, () => changePw($('pwOld').value, $('pwNew').value), '비밀번호를 바꿨습니다.');
$('logout').onclick = async () => {
  if (!await ask('로그아웃할까요?', '이 휴대폰의 알림도 꺼집니다. 다시 쓰려면 비밀번호가 필요합니다.', '로그아웃')) return;
  logOut();
};

// ---------- 토스 결제 연결 ----------
// 웹앱은 단축어를 대신 만들 수 없다(파일은 iCloud에 로그인한 애플 기기만 서명할 수 있음). 넣을 값을 복사해 주고 새 단축어 화면을 연다
const PAY_URL = `${BOT}/pay`;
let payKey = '';
const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); say('payError', ''); toast(`${what} 복사했습니다.`); } catch { toast('복사하지 못했어요. 다시 눌러 주세요.'); } };
$('payRow').onclick = async () => {
  sheet('paySheet'); $('payKey').disabled = true; say('payError', '');
  try { payKey = (await limit(() => getDoc(doc(db, 'personal', ME, 'shared', 'pay')))).data()?.key || ''; } catch (err) { return say('payError', loadFail(err)); }
  if (payKey) $('payKey').disabled = false; else say('payError', '이 계정의 비밀 값이 아직 없어요.');
};
$('payUrl').onclick = () => copy(PAY_URL, '주소를');
$('payHead').onclick = () => copy('X-Pay-Secret', '헤더 이름을');
$('payKey').onclick = () => copy(payKey, '비밀 값을');

// ---------- 알림 ----------
// 보내는 쪽은 봇(bot/main.py). 짝이 되는 비밀 키는 Cloud Run 환경변수 VAPID_PRIVATE_KEY에만 있다
const PUSH_KEY = 'BIoKc7nvfBZeiPVE2MaiW6hHZXRT_dCpZbfJXFHrYU-9eYxcndeVTipJ5yQBGe8HCkpZhCle7yHGMjt-_CgHCFc';
// 받을 알림. 저장소의 push 문서는 앱이 못 읽으므로 고른 값을 이 휴대폰에도 적어 둔다
const PUSH_KINDS = [['bill', '매달 1일 정산'], ['budget', '예산 알림'], ['pay', '카드 결제 자동 기록'], ['1', '기념일 1일 전'], ['7', '기념일 7일 전']];
const ALL_KINDS = PUSH_KINDS.map(([k]) => k), pushKinds = () => (localStorage.pushPicks ?? ALL_KINDS.join()).split(',').filter(Boolean);
// 예산 알림을 받을 퍼센트. 봇의 기본값·firestore.rules의 목록과 같아야 한다
const LEVELS = [50, 60, 70, 80, 90, 100], pushLevels = () => (localStorage.pushLevels || '80,100').split(',').map(Number);
async function pushSave(s, kinds, levels = pushLevels()) {
  const { endpoint, keys } = s.toJSON();
  // 이 휴대폰의 등록이 새로 바뀌었으면 기억해 둔 이전 등록(pushId)만 함께 지운다. 남겨 두면 안 쓰는 등록으로도 계속 보낸다
  const to = await pushRef(s), old = localStorage.pushId;
  await limit(() => { const b = writeBatch(db).set(to, { endpoint, p256dh: keys.p256dh, auth: keys.auth, kinds, levels }); if (old && old !== to.id) b.delete(doc(db, 'push', old)); return commit(b); });
  localStorage.pushId = to.id; localStorage.pushPicks = kinds.join(); localStorage.pushLevels = levels.join();
}
// 앱을 열 때: 휴대폰이 등록을 바꿨으면 새것으로 고치고, 등록이 없어졌으면 이전 것을 지운다
async function pushSync() {
  const s = await pushSub(), old = localStorage.pushId;
  if (s) { if ((await pushRef(s)).id !== old) await pushSave(s, pushKinds()); }
  else if (old) { await limit(() => commit(writeBatch(db).delete(doc(db, 'push', old)))); delete localStorage.pushId; }
}
async function pushOn() {
  if (!canPush) throw { say: '이 화면에서는 알림을 켤 수 없어요. 아이폰은 사파리의 공유 버튼에서 "홈 화면에 추가"를 하고, 홈 화면의 캐시북에서 켜 주세요.' };
  if (await Notification.requestPermission() !== 'granted') throw { say: '알림이 막혀 있어요. 휴대폰 설정에서 캐시북 알림을 허용한 뒤 다시 눌러 주세요.' };
  await navigator.serviceWorker.register('sw.js');
  const s = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: PUSH_KEY });
  try { await pushSave(s, ALL_KINDS); } catch (err) { await s.unsubscribe(); throw err; }
}
async function drawPush() {
  const s = await pushSub().catch(() => null), on = !!s && Notification.permission === 'granted';
  $('pushRow').checked = on; say('pushNow', on ? '켜짐' : '꺼짐');
  $('pushKinds').replaceChildren(...PUSH_KINDS.map(([k, name]) => el('label', { className: 'switch' }, el('span', { textContent: name }), el('input', { className: 'toggle', type: 'checkbox', role: 'switch', value: k, checked: pushKinds().includes(k), disabled: !on }))));
  $('pushLevelBox').hidden = !on || !pushKinds().includes('budget');
  $('pushLevels').replaceChildren(...LEVELS.map(n => chip({ type: 'checkbox', value: n, checked: pushLevels().includes(n) }, `${n}%`, 'var(--main)')));
}
$('pushKinds').onchange = $('pushLevels').onchange = async e => {
  const boxes = [...$('pushBox').querySelectorAll('#pushKinds input, #pushLevels input')], on = id => [...$(id).querySelectorAll(':checked')].map(b => b.value), kinds = on('pushKinds'), levels = on('pushLevels').map(Number);
  if (!levels.length) { e.target.checked = true; return toast('알림 시점을 하나 이상 선택해 주세요.'); }
  for (const b of boxes) b.disabled = true;
  say('pushError', '');
  try { await pushSave(await pushSub(), kinds, levels); $('pushLevelBox').hidden = !kinds.includes('budget'); toast('저장했습니다.'); } catch (err) { e.target.checked = !e.target.checked; say('pushError', `저장하지 못했어요. 다시 해 주세요. (${why(err)})`); }
  for (const b of boxes) b.disabled = false;
};
$('pushRow').onchange = async () => {
  const b = $('pushRow'), on = !b.checked;   // 누르기 전 상태
  b.disabled = true; say('pushError', '');
  try { if (on) await pushOff(await pushSub()); else await pushOn(); toast(on ? '알림을 껐습니다.' : '알림을 켰습니다.'); } catch (err) { say('pushError', err.say || `바꾸지 못했어요. 다시 해 주세요. (${why(err)})`); }
  await drawPush(); b.disabled = false;
};
// 알림을 누르면 여는 화면: '#stats=2026-12', '#calendar=2027-01'
async function openLink(link) {
  // 다이어리에서 로그인하러 온 것
  if (link === '#diary' && auth.currentUser) { history.replaceState(history.state, '', './'); return toDiary(); }
  const [, id, m] = /^#(home|stats|calendar)=(20\d\d-(?:0[1-9]|1[0-2]))$/.exec(link) || [];
  if (!id || !auth.currentUser || !await leave()) return;
  if (mine) { localStorage.book = 'us'; history.replaceState(history.state, '', link); return location.reload(); }   // 알림은 공동 가계부의 것
  history.replaceState(history.state, '', './');
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  month = m; expenses = null; picked = ''; show(id); LOAD[id]();
}
if (canPush) navigator.serviceWorker.addEventListener('message', e => openLink(e.data));
addEventListener('hashchange', () => openLink(location.hash));
