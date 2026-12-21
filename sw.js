// 알림을 띄우는 일만 한다. 화면 파일은 저장해 두지 않는다(새 버전이 바로 적용되게).
self.addEventListener('install', () => self.skipWaiting());
// 이 주소에 먼저 있던 페이지가 휴대폰에 남긴 캐시를 지운다
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))))));

// 봇(notion-bot/main.py push_all)이 보내는 내용: { title, body, link }. link는 app.js openLink가 여는 화면
self.addEventListener('push', e => {
  const { title, body, link } = e.data.json();
  e.waitUntil(self.registration.showNotification(title, { body, icon: 'icon.png', tag: title, data: link }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const link = e.notification.data, [page] = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!page) return clients.openWindow('./' + link);
    await page.focus();
    page.postMessage(link);
  })());
});
