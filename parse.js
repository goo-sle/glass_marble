// 영수증 글자(위→아래 줄 배열) → { store, date, total, items, matched, text }. DOM 없음(Node 테스트용).
(function (root) {
  const MONEY = '\\d{1,3}(?:[.,]\\s?\\d{3})+|\\d{1,7}';
  const num = s => Number(s.replace(/\D/g, ''));
  const hangul = s => s.replace(/[^가-힣]/g, '');
  const lastMoney = l => { const m = l.match(new RegExp(`(${MONEY})\\s*원?\\s*$`)); return m ? num(m[1]) : 0; };
  const FINAL = /결제대상금액|결제금액|받을금액|청구금액|합계금액|총금액|총액|합계/;
  const FOOTER = /면세물품|과세물품|과세금액|공급가액|부가세|결제대상|결제금액|받을금액|합계|총액|소계/;
  const PRIVATE = /카드|일시불|할부|승인|포인트|고객|회원|바코드/;
  const STORES = [[/emar|이마트/i, '이마트'], [/homeplus|홈플러스/i, '홈플러스'], [/lotte\s*mart|롯데마트/i, '롯데마트'],
    [/costco|코스트코/i, '코스트코'], [/gs\s?25/i, 'GS25'], [/seven|세븐일레븐/i, '세븐일레븐'], [/starbucks|스타벅스/i, '스타벅스'],
    [/daiso|다이소/i, '다이소'], [/olive\s?young|올리브영/i, '올리브영'], [/\bCU\b|씨유/, 'CU']];

  function cleanName(line, n) {
    const idx = line.match(new RegExp(`(?:^|\\s)0?${n}\\s*[*%_]?[\\s_]+(.+)$`));
    return (idx ? idx[1] : line.replace(/^[^가-힣A-Za-z]*(?:[a-z][A-Za-z]{0,2}\s+(?=[가-힣]))?/, '')).replace(/(?:[ㄱ-ㅎㅏ-ㅣ]+[^가-힣A-Za-z0-9)]*|[\s_]+)$/, '').replace(/\s+/g, ' ').trim();
  }

  function parseReceipt(lines) {
    lines = lines.map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const all = lines.join('\n');

    let date = '';
    for (const m of all.matchAll(/(20\d{2})\s?[-./년]\s?(\d{1,2})\s?[-./월]\s?(\d{1,2})/g)) {
      if (+m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) { date = [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')].join('-'); break; }
    }
    // 날짜 줄을 못 읽었으면 영수증 맨 아래 거래번호(20260105/…)에서 찾는다
    const tail = !date && all.match(/\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\s?\//);
    if (tail) date = tail.slice(1, 4).join('-');
    const store = (STORES.find(([re]) => re.test(lines.slice(0, 8).join(' '))) || [, ''])[1];

    // 결제금액 후보: 합계류 줄 + 카드 결제 줄(한쪽이 잘못 읽혀도 품목 합과 맞는 쪽을 쓴다)
    const totals = [];
    for (const l of lines) {
      const h = hangul(l), v = lastMoney(l);
      if (v >= 100 && FINAL.test(h)) totals.push({ v, rank: /결제|받을|청구/.test(h) ? 0 : 1 });
      else if (v >= 100 && /일시불/.test(h)) totals.push({ v, rank: 2 });
    }
    totals.sort((a, b) => a.rank - b.rank);

    const items = [];
    const full = new RegExp(`^(.*?)(?:^|\\s)(${MONEY})\\s+(\\d{1,3})\\s+(${MONEY})$`);
    const minus = new RegExp(`[-–—~]\\s?(${MONEY})$`);
    // 수량·단가 칸이 깨져도 바코드로 시작해 금액으로 끝나면 상품이다
    const broken = /^\W*_?(\d{12,14})\s(?:.*\s)?(\d{1,3}(?:[.,]\d{3})+)$/;
    let prev = '', end = lines.length;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (items.length && FOOTER.test(hangul(l))) { end = i; break; }
      // '-' 기호가 안 읽혀도 행사·할인 줄이면 할인으로 본다
      const d = l.match(minus) || (/행사|할인|에누리|쿠폰/.test(l) && !/\d{8}/.test(l) && !full.test(l) && l.match(new RegExp(`\\s(${MONEY})$`)));
      if (d && items.length && !/\d{4}-\d/.test(l)) { items[items.length - 1].discount += num(d[1]); continue; }
      const m = l.match(full);
      if (m && +m[3] > 0 && num(m[4]) >= 10) {
        const head = m[1].trim(), code = (head.match(/\d{8,14}/) || [''])[0];
        // 상품명이 윗줄에 있는 양식(대형마트)과 같은 줄에 있는 양식(편의점·식당)
        const name = cleanName(/[가-힣A-Za-z]{2}/.test(head.replace(code, '')) ? head.replace(code, '') : prev, items.length + 1);
        const calc = num(m[2]) * +m[3], read = num(m[4]);
        items.push({ code, name, qty: +m[3], options: calc === read ? [calc] : [calc, read], amount: calc, discount: 0 });
        prev = '';
        continue;
      }
      const b = l.match(broken);
      if (b) {
        items.push({ code: b[1], name: cleanName(prev, items.length + 1), qty: 1, options: [num(b[2])], amount: num(b[2]), discount: 0, guess: true });
        prev = '';
        continue;
      }
      prev = l;
    }

    // 단가×수량과 금액이 다르게 읽힌 줄은, 합이 결제금액과 맞는 조합을 고른다.
    const net = () => items.reduce((s, x) => s + x.amount - x.discount, 0);
    const unsure = items.filter(x => x.options.length > 1).slice(0, 10);
    let total = totals.length ? totals[0].v : 0, matched = false;
    for (let bits = 0; items.length && !matched && bits < 1 << unsure.length; bits++) {
      unsure.forEach((x, k) => { x.amount = x.options[bits >> k & 1]; });
      const hit = totals.find(t => t.v === net());
      if (hit) { total = hit.v; matched = true; }
    }
    if (!matched) unsure.forEach(x => { x.amount = x.options[0]; });

    return {
      store, date, total, matched,
      items: items.map(x => ({ code: x.code, name: x.name, qty: x.qty, amount: x.amount, discount: x.discount, check: !matched && (x.guess || x.options.length > 1) })),
      // 화면·복사용 글자에는 합계 아래(카드·이름·포인트)를 남기지 않는다
      text: (items.length ? lines.filter((l, i) => i < end || (FOOTER.test(hangul(l)) && lastMoney(l))) : lines).filter(l => !PRIVATE.test(hangul(l)) && !/\d{4}\S*\*+\S*/.test(l)).join('\n'),
    };
  }
  // 긴 영수증을 나눠 찍었을 때: 두 장에 모두 있는 첫 줄(바코드 우선)을 기준으로 이어 붙인다.
  function joinShots(a, b) {
    const code = l => (l.match(/\d{12,14}/) || [''])[0], plain = l => l.replace(/[^가-힣A-Za-z0-9]/g, '');
    for (const key of [code, l => (plain(l).length >= 6 ? plain(l) : '')]) {
      const keys = a.map(key);
      for (let j = 0; j < b.length; j++) {
        const i = key(b[j]) ? keys.lastIndexOf(key(b[j])) : -1;
        if (i >= 0) return [...a.slice(0, i), ...b.slice(j)];
      }
    }
    return [...a, ...b];
  }
  if (typeof module !== 'undefined') module.exports = { parseReceipt, joinShots }; else Object.assign(root, { parseReceipt, joinShots });
})(this);
