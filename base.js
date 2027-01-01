// 가계부(app.js)와 다이어리(diary.js)가 함께 쓰는 것: 로그인, 저장소, 실시간 신호, 사진
import { initializeApp } from './lib/firebase-app.js';
import { initializeAuth, indexedDBLocalPersistence, browserSessionPersistence, signOut, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from './lib/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, deleteDoc } from './lib/firebase-firestore-lite.js';   // 실시간 연결 없이 일반 요청만 쓰는 판: 휴대폰에서 연결이 멈춰 저장이 안 되는 일을 막는다

if (top !== self) { document.body.replaceChildren(); throw new Error('다른 사이트 안에서는 열 수 없음'); }

// 웹용 공개 설정값(비밀이 아님). 데이터 보호는 firestore.rules가 한다.
const fb = initializeApp({ projectId: 'uri-ledger-1f13d9', apiKey: 'AIzaSyB_ZHbL6JnS1YKexSnenOyPYbdfGqT1n-4', appId: '1:672181877975:web:a8befb53aad422d2b7c492' });
export const auth = initializeAuth(fb, { persistence: [indexedDBLocalPersistence, browserSessionPersistence] });
export const db = getFirestore(fb);
export const NAMES = { icKXttirHJdlrKB44vOIH0m5VqB2: 'goosle', QvGB3fBVSmgsE7t0fRaO0LSnC1J2: 'yuri' };   // firestore.rules의 두 계정과 같아야 함
export const NICK = { goosle: '구슬', yuri: '유리' };   // 화면에는 아이디 대신 이 이름을 쓴다
// 봇(bot/main.py). index.html·diary.html의 connect-src와 같은 주소여야 한다
export const BOT = 'https://ledger-bot-4ahxjopqpq-an.a.run.app';

// 무료 한도(하루 읽기 5만 건)는 태평양 시간 자정에 풀린다
const pacific = () => (new Date().toLocaleString('en', { timeZone: 'America/Los_Angeles', timeZoneName: 'short' }).endsWith('PDT') ? 7 : 8) * 36e5;
export const full = () => `오늘 쓸 수 있는 무료 사용량을 다 썼어요. ${new Date(Math.ceil((Date.now() - pacific()) / 864e5) * 864e5 + pacific()).toLocaleTimeString('ko', { hour: 'numeric' })}에 풀립니다. 적어 둔 기록은 그대로 있어요.`;
export const why = err => (err.code === 'resource-exhausted' ? full() : err.message === 'slow' ? '서버가 답하지 않아요' : ['unknown', 'unavailable'].includes(err.code) ? '인터넷 연결을 확인해 주세요' : err.code || err.message);
// 응답이 없으면 끊고 한 번 더 시도한다. job은 두 번 실행돼도 결과가 같아야 한다.
export async function limit(job, ms = 10000, tries = 2) {
  for (;;) {
    let timer;
    try { return await Promise.race([job(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), ms); })]); }
    catch (err) { if (--tries < 1 || err.message !== 'slow') throw err; }
    finally { clearTimeout(timer); }
  }
}

// ---------- 실시간 ----------
// 내용은 Firestore에만 있고, 여기에는 '방금 바뀌었다'는 시각 하나만 둔다(database.rules.json). 저장은 이 연결을 거치지 않아 끊겨도 막히지 않는다
// index.html·diary.html의 connect-src와 같은 주소여야 한다
const SIGNAL = 'https://uri-ledger-1f13d9-default-rtdb.asia-southeast1.firebasedatabase.app/';
// path(): 볼 자리, changed(바뀌었나): 연결하거나 신호가 올 때마다 부른다
// own이 거짓이면 내가 보낸 신호는 알리지 않는다
export function signal(path, changed, own = true) {
  const url = async () => `${SIGNAL}${path()}.json?auth=${await auth.currentUser.getIdToken()}`;
  let live = null, opening = false, retry = 0, wait = 1000, last;
  async function ping(again = true) {
    try {
      const put = more => url().then(u => fetch(u, { method: 'PUT', keepalive: true, headers: more, body: '{".sv":"timestamp"}' }));
      if (own) { if (!(await put({})).ok) throw 0; return; }
      // 내 신호로 덮기 전에, 그사이 다른 기기가 바꾼 것이 있는지 본다(덮은 뒤에는 알 수 없다). 보고 쓰는 틈에 또 바뀌었으면(412) 다시 본다
      for (let n = 0; n < 5; n++) {
        const g = await fetch(await url(), { headers: { 'X-Firebase-ETag': 'true' } }); if (!g.ok) throw 0;
        const now = await g.json(); if (last !== undefined && now !== last) { last = now; changed(true); }
        const r = await put({ 'if-match': g.headers.get('etag') }); if (r.ok) { last = await r.json(); return; }
        if (r.status !== 412) throw 0;
      }
      throw 0;
    }
    catch { if (again) setTimeout(() => auth.currentUser && ping(false), 3000); }
  }
  async function listen() {
    if (live || opening || document.hidden || !auth.currentUser) return;
    opening = true; clearTimeout(retry);
    try {
      const es = live = new EventSource(await url());
      // 처음 연결할 때도 지금 값이 오므로, 끊겨 있던 사이에 바뀐 것도 알 수 있다
      es.addEventListener('put', e => { const v = JSON.parse(e.data).data, news = last !== undefined && v !== last; wait = 1000; last = v; changed(news); });
      for (const k of ['error', 'cancel', 'auth_revoked']) es.addEventListener(k, () => { if (live === es) again(); });   // 로그인 토큰은 1시간마다 바뀌므로 새 토큰으로 다시 연다
    } catch { again(); } finally { opening = false; }
  }
  function hangUp() { live?.close(); live = null; clearTimeout(retry); }
  function again() { hangUp(); retry = setTimeout(listen, wait); wait = Math.min(wait * 2, 60000); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) hangUp(); else { wait = 1000; listen(); } });
  return { ping, listen, on: () => live?.readyState === 1 };
}

// ---------- 사진 ----------
// 고른 사진 → 저장할 글자(data:). 움직이는 GIF는 다시 그리면 멈추므로 그대로 두고 크기만 막는다. 저장소 문서 하나가 1MB까지라 그보다 작아야 한다
const PHOTO_MAX = 1e6;
export async function photo(file, side, square) {
  const fail = say => Object.assign(Error(say), { say });
  const im = await createImageBitmap(file).catch(() => { throw fail('이 사진은 열 수 없어요.'); });
  let out;
  if (file.type === 'image/gif' && !square) {
    out = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
    if (out.length > PHOTO_MAX) throw fail(`GIF는 0.7MB까지 넣을 수 있어요. (고른 파일 ${(file.size / 1e6).toFixed(1)}MB)`);
  } else {
    const w = square ? Math.min(im.width, im.height) : im.width, h = square ? w : im.height, k = Math.min(1, side / Math.max(w, h)), cv = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
    cv.getContext('2d').drawImage(im, (im.width - w) / 2, (im.height - h) / 2, w, h, 0, 0, cv.width, cv.height); out = cv.toDataURL('image/jpeg', .8);
  }
  im.close(); return out;
}
export const isPhoto = src => /^data:image\/(jpeg|png|gif|webp);base64,/.test(src || '');

// 프로필 사진. 본인만 읽는 자리에 두고, 화면이 바로 나오게 이 기기에도 남긴다
const faceRef = () => doc(db, 'personal', auth.currentUser.uid, 'shared', 'face'), faceKey = () => 'face:' + auth.currentUser?.uid;
export const face = () => { const src = localStorage[faceKey()]; return isPhoto(src) ? src : ''; };
// 다른 기기에서 바꾼 사진을 받는다. 바뀌었으면 참
export async function readFace() { const src = (await limit(() => getDoc(faceRef()))).data()?.src || '', news = src !== face(); localStorage[faceKey()] = src; return news; }
export async function saveFace(file) { const src = await photo(file, 160, true); await limit(() => setDoc(faceRef(), { src })); localStorage[faceKey()] = src; }

// 로그아웃할 때 이 기기에서 지울 것: 프로필 사진, 근무표에서 읽은 이름 칸, 아직 저장하지 못한 다이어리, 추억 글과 작은 사진(diary.js shelf)
async function forget() { for (const k of Object.keys(localStorage)) if (/^(face:|shift$|diaryLeft:)/.test(k)) localStorage.removeItem(k); try { await caches.delete('mems'); } catch { /* 저장 공간을 못 쓰는 브라우저 */ } }

// ---------- 비밀번호·로그아웃 ----------
export const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const pushSub = async () => (canPush ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);
export const pushRef = async s => doc(db, 'push', [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.endpoint)))].map(b => b.toString(16).padStart(2, '0')).join(''));
export async function pushOff(s) {
  if (!s) return;
  const ref = await pushRef(s);
  await s.unsubscribe();
  await limit(() => deleteDoc(ref));
}
export async function changePw(old, next) {
  const user = auth.currentUser;
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, old));
    await updatePassword(user, next);
  } catch (err) { throw Object.assign(err, { say: /credential|wrong-password/.test(err.code) ? '지금 비밀번호가 맞지 않아요.' : `바꾸지 못했어요. (${err.code})` }); }
}
// 로그아웃한 휴대폰에 금액이 든 알림이 계속 가지 않게 알림도 끈다
export async function logOut() {
  try { await pushOff(await pushSub()); } catch { /* 알림을 못 꺼도 로그아웃은 한다 */ }
  await forget(); await signOut(auth);
}
