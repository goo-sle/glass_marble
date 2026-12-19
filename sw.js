// 이 주소에 먼저 있던 페이지의 서비스워커가 휴대폰에 남아 있으면 캐시를 지우고 스스로 해제한다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.registration.unregister();
})()));
