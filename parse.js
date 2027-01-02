// 같은 영수증을 여러 번 읽은 결과 → { store, date, total, items, matched, text }. DOM 없음(Node 테스트용).
// 한 번 읽으면 매번 다른 줄이 1~4개씩 빠지므로, 읽은 결과끼리 상품을 맞대어 빈 곳을 채운다.
// 긴 영수증을 나눠 찍은 것도 같은 방법으로 이어진다(겹친 상품은 하나로).
(function (root) {
  const MONEY = '\\d{1,3}(?:[.,]\\s?\\d{3})+|\\d{1,7}';
  const num = s => Number(s.replace(/\D/g, ''));
  const hangul = s => s.replace(/[^가-힣]/g, '');
  const lastMoney = l => { const m = l.match(new RegExp(`(${MONEY})\\s*원?\\s*$`)); return m ? num(m[1]) : 0; };
  // '액'은 '맥·악'으로 자주 읽힌다
  const FINAL = /(?:결제대상|결제|받을|청구|합계|카드|승인|총)금[액맥악]|[간카][편면드]결제|공급대가|총액|합계|판매계|계수량금/;
  const TAX = /[과면]세|부가(?:가치)?세|공급가|거래금|포인트|쿠폰/;   // 세금 줄('과세 합계')·쿠폰 안내는 결제금액이 아니다
  const FOOTER = /면세물품|과세물품|과세금액|공급[가대]|부가(?:가치)?세|결제대상|[결걸]제금|받을금액|카드금|[간카][편면드]결제|합계|총액|소계|판매계|계수량금/;
  const HEADER = /상품명|품명|메뉴명|단가|수량금액/;
  const PRIVATE = /카드|일시불|할부|승인|포인트|고객|회원|바코드/;
  const FULL = new RegExp(`^(.*?)(?:^|\\s)(${MONEY})\\s+(\\d{1,3})\\s+(${MONEY})$`);
  const QTY = /^(.*?)(?:^|\s)(\d{1,2})\s+(\d{1,3}(?:[.,]\s?\d{3})+)$/;   // 단가 없이 이름·수량·금액만 있는 양식(식당)
  const MINUS = new RegExp(`[-–—~]\\s?(${MONEY})$`);
  const PROMO = new RegExp(`(?:행사|할인|에누리|쿠폰).*\\s(${MONEY})$`);
  const BROKEN = /^\W*_?(\d{12,14})\s(?:.*\s)?(\d{1,3}(?:[.,]\d{3})+)$/;   // 바코드로 시작해 금액으로 끝나면 수량 칸이 깨져도 상품
  const COUNT = /량\s?[\]】)]|^\W*\w{0,3}\W+\d{1,3}개$/;   // '[수량] 1개'는 상품명이 아니라 수량 칸(상품명은 윗줄)
  const COUNTED = new RegExp(`량\\s?[\\]】)]\\s*(\\S+(?:\\s\\d)?)\\s+(${MONEY})(?=\\s|$)`);   // '[수량] 1개 7,980'까지만 읽힌 줄
  const PERCENT = /(?:할|인|민|쿠|폰|[\]】]).{0,4}?(\d{1,2})\s?%/;
  const WEIGHED = new RegExp(`^(.*?)(?:^|\\s)(${MONEY})\\s+(\\d{1,3}[.,]\\d{1,3})\\s?(?:kg|g|l)?\\s+(${MONEY})$`, 'i');   // 단가 × 무게·리터
  const SIMPLE = /^(.*[가-힣A-Za-z]{2}.*?)\s(\d{1,3}(?:[.,]\d{3})+)$/;   // 이름과 금액만
  const NOTITEM = /금액|합계|총액|소계|부담금|거스름|잔돈|잔액|승인|카드|현금|포인트|사업자|전화|매출|할인|쿠폰|에누리|교환권|기프티콘/;
  const VOUCHER = /교환권|기프티콘|모바일쿠폰/;   // 결제 수단처럼 찍히지만 실제로 낸 돈이 아니다
  const STORES = [[/emar|이마트/i, '이마트'], [/homeplus|홈플러스/i, '홈플러스'], [/lotte\s*mart|롯데마트/i, '롯데마트'],
    [/costco|코스트코/i, '코스트코'], [/gs\s?25|재미있는 일상/i, 'GS25'], [/seven|세븐일레븐/i, '세븐일레븐'], [/starbucks|스타벅스/i, '스타벅스'],
    [/daiso|다이소/i, '다이소'], [/olive\s?young|올리브영/i, '올리브영'], [/\bCU\b|씨유/, 'CU']];

  // 흔한 오인식: 수량 1 → ㅣ|lI, '2,000' → '2 000'·'2, 000', '원' → 9·%·21, '300ml' → '3000]', 줄 끝의 종이 테두리·잡티 → | ~ i
  // 표기 통일: ₩·원 떼기, '1,000 x 3'·'7,000 2개' → 수량 칸은 숫자만
  const plain = t => t.replace(/(\d)\s?([.,])\s?(\d{3})(?!\d)/g, '$1$2$3').replace(/[₩￦\\W]\s?(?=\d)/g, '').replace(/([가-힣)])(?=\d{1,3}[.,]\d{3}(?!\d))/g, '$1 ').replace(/(\d)\s?원(?=\s|$)/g, '$1').replace(/(\d[.,]\d{3})\s?[xX×*]\s?(\d{1,3})(?=\s)/g, '$1 $2').replace(/(\s\d{1,3})\s?(?:개|EA|ea)(?=\s\d{1,3}(?:[.,]\d{3})+$)/, '$1')
    .replace(/(\d{1,3}(?:[.,]\d{3})+|\s\d{3}) (\d{1,4}(?:[.,]\d{3})*)$/, (all, a, b) => { for (let n = 1; n < 10; n++) if (`${num(b)}` === `${n}${n * num(a)}`) return `${a} ${n} ${b.slice(1)}`; return all; });   // 수량과 금액이 붙은 것: '4,500 14,500' → '4,500 1 4,500'
  const tidy = t => plain(t.replace(/\s+/g, ' ').trim()).replace(/\s[|_.ㅣ]$/, '').replace(/(\d[.,]\s?\d{3})(?:\s[^\s\d가-힣]{1,4})+$/, '$1').replace(/(\d[.,]\s?\d{3})[\d%]{1,2}$/, '$1').replace(/(\d)\s?([.,])\s?(\d{3})(?!\d)/g, '$1$2$3').replace(/(\d) 000(?=\s|$)/g, '$1,000')
    .replace(/(^|\s)[1ㅣ|lI\]] (\d{1,3}) (\d{3})$/, '$11 $2,$3').replace(/(^|\s)[ㅣ|lI\]](?=\s\d{1,3}(?:[.,]\s?\d{3})+$)/, '$11').replace(/(\s[1-9]\d0)0[\]|)](?=\s|$)/g, '$1ml').replace(/(\d{2})\s?m[\]\[|)ㅣI1](?=\s|$)/g, '$1ml');

  function cleanName(line, n) {
    const idx = line.match(new RegExp(`(?:^|\\s)(?:0?${n}|\\d{2})\\s*[*%_]?[\\s_]+(.*[가-힣].*)$`));
    return (idx ? idx[1] : line.replace(/^[^가-힣A-Za-z]*(?:[a-z][A-Za-z]{0,2}\s+(?=[가-힣]))?/, '')).replace(/(?:[ㄱ-ㅎㅏ-ㅣ]+[^가-힣A-Za-z0-9)]*|[\s_]+)$/, '').replace(/^[^가-힣A-Za-z0-9(]+/, '').replace(/\s+/g, ' ').trim();
  }

  // 한 번 읽은 줄들에서 상품을 뽑는다. amounts·discounts·names는 [값, 점수] 후보 목록.
  function scan(lines) {
    const items = [];
    let prev = { t: '', c: 0 }, last = -1, firm = -1;   // last: 마지막 상품·할인 줄, firm: 수량까지 읽혀 상품이 확실한 마지막 줄
    const add = (code, src, amounts) => {
      items.push({ code, names: [[cleanName(src.t, items.length + 1), src.c]], amounts, discounts: [[0, 0.5]], seen: 1 });
      prev = { t: '', c: 0 };
    };
    for (let i = 0; i < lines.length; i++) {
      let w;
      const l = lines[i].t, m = l.match(FULL), b = l.match(BROKEN), q = !m && !b && !TAX.test(hangul(l)) && !FOOTER.test(hangul(l)) && l.match(QTY);
      if (items.length && FOOTER.test(hangul(l))) break;
      const c = !m && !b && l.match(COUNTED), pct = !m && items.length && !prev.t && l.match(PERCENT);
      if (c && /[,.]/.test(c[2]) && /[가-힣]{2}/.test(prev.t)) {
        const n = /^\d{1,2}개$/.test(c[1]) ? parseInt(c[1], 10) || 1 : 1;
        add('', prev, [[num(c[2]) * n, 1, n]]);
        const cut = l.match(MINUS);
        if (cut) items[items.length - 1].discounts = [[num(cut[1]), 1]];
        last = i;
        continue;
      }
      if (pct && +pct[1]) {
        // 할인율이 함께 찍히면 금액이 깨져도 계산할 수 있다. 어느 쪽이 맞는지는 합계로 고른다
        const x = items[items.length - 1], cut = l.match(MINUS), off = Math.round(x.amounts[0][0] * pct[1] / 100), read = cut ? num(cut[1]) : 0, was = x.discounts[0][0];
        x.discounts = read === off ? [[was + off, 3]] : [...(read ? [[was + read, 1]] : [[was, 0.5]]), [was + off, 0.9]];
        last = i;
        continue;
      }
      const d = l.match(MINUS) || (!/\d{8}/.test(l) && !m && l.match(PROMO));   // '-'가 안 읽혀도 행사·할인 줄이면 할인
      if (d && items.length && !/\d{4}-\d/.test(l)) {
        const ds = items[items.length - 1].discounts;
        // 상품명만 있고 금액 줄이 없거나 할인이 겹치면, 사이에 빠진 상품의 할인일 수 있어 덜 믿는다
        ds.splice(0, 1, [ds[0][0] + num(d[1]), prev.t || ds[0][0] ? 0.3 : 1]);
        prev = { t: '', c: 0 };
        last = i;
      } else if (m && +m[3] > 0 && num(m[4]) >= 10) {
        const head = m[1].trim(), code = (head.match(/\d{8,14}/) || [''])[0], rest = head.replace(code, '');
        const calc = num(m[2]) * +m[3], read = num(m[4]);
        // 단가×수량과 금액이 한 자리만 다르면 잘못 읽은 것, 많이 다르면 행사가로 싸게 찍힌 것(1+1 등)
        // 상품명이 윗줄에 있는 양식(대형마트)과 같은 줄에 있는 양식(편의점·식당)
        add(code, /[가-힣A-Za-z]{2}/.test(rest) && !(COUNT.test(rest.trim()) && /[가-힣]{2}/.test(prev.t)) ? { t: rest, c: lines[i].c } : prev, calc === read ? [[calc, 3, +m[3]]] : [[calc, oneOff(calc, read) ? 1.1 : 1, +m[3]], [read, oneOff(calc, read) ? 1 : 1.1, +m[3] > 20 ? 1 : +m[3]]]);
        last = i;
      } else if (b) { add(b[1], prev, [[num(b[2]), 1, 1]]); last = i; }
      else if (q && +q[2] > 0 && (/[가-힣A-Za-z]{2}/.test(q[1]) || /[가-힣]{2}/.test(prev.t))) {
        // 윗줄이 이름이면 수량 앞의 깨진 조각보다 윗줄을 쓴다
        add('', /[가-힣]{2}/.test(q[1]) || !/[가-힣]{2}/.test(prev.t) ? { t: q[1], c: lines[i].c } : prev, [[num(q[3]), 1, +q[2]]]);
        last = i;
      } else if ((w = l.match(WEIGHED)) && Math.abs(num(w[2]) * parseFloat(w[3].replace(',', '.')) / num(w[4]) - 1) < 0.01) {
        const own = w[1].replace(/\d{8,14}/, '');
        add((w[1].match(/\d{8,14}/) || [''])[0], /[가-힣A-Za-z]{2}/.test(own) ? { t: own, c: lines[i].c } : prev, [[num(w[4]), 2, 1]]);
        last = i;
      } else if ((w = l.match(SIMPLE)) && !NOTITEM.test(hangul(l)) && !TAX.test(hangul(l)) && !/total/i.test(l)) {
        add('', { t: w[1], c: lines[i].c }, [[num(w[2]), 1, 1]]);
        last = i;
        continue;
      } else if (/\d{4}/.test(l) && !/[가-힣A-Za-z]{2}/.test(l)) continue;   // 상품명과 금액 사이의 긴 상품코드 줄
      else prev = HEADER.test(hangul(l)) || /20\d{2}-\d/.test(l) ? { t: '', c: 0 } : lines[i];   // 표 머리글·날짜 줄은 상품명이 아니다
      if (last === i) firm = i;
    }
    return { items, last, firm };
  }

  const ean = c => c.length === 13 && [...c].reduce((s, d, i) => s + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
  const differ = (a, b) => [...a].filter((x, i) => x !== b[i]).length;
  const oneOff = (a, b) => `${a}`.length === `${b}`.length && differ(`${a}`, `${b}`) === 1;
  function similar(a, b) {
    const g = s => { s = s.replace(/[^가-힣A-Za-z0-9]/g, ''); return Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)); };
    const x = g(a), y = g(b);
    return x.length && y.length ? 2 * x.filter(v => y.includes(v)).length / (x.length + y.length) : 0;
  }
  function same(a, b) {
    if (a.code && a.code === b.code) return true;
    if (ean(a.code) && ean(b.code)) return false;   // 둘 다 검증번호가 맞으면 숫자 하나만 달라도 다른 상품
    const price = a.amounts.some(x => b.amounts.some(y => x[0] === y[0])), name = a.names.some(x => b.names.some(y => similar(x[0], y[0]) >= 0.6));
    // 이름이 같고 금액이 한 자리만 다르면 금액을 잘못 읽은 같은 상품
    if (!a.code && !b.code && a.names.some(x => b.names.some(y => similar(x[0], y[0]) >= 0.9)) && a.amounts.some(x => b.amounts.some(y => oneOff(x[0], y[0])))) return true;
    const near = a.code.length > 11 && a.code.length === b.code.length && differ(a.code, b.code) <= 2;
    return near ? price || name : price && name;
  }
  function vote(list, more) {
    for (const m of more) { const o = list.find(x => x[0] === m[0]); if (o) o[1] += m[1]; else list.push(m); }
  }

  function merge(into, items) {
    let from = 0;
    const at = items.map(x => { const i = into.findIndex((y, k) => k >= from && same(y, x)); if (i >= 0) from = i + 1; return i >= 0 ? into[i] : null; });
    // 바코드 없는 영수증에서 맞춰진 상품이 하나도 없어도, 금액이 같은 순서로 둘 이상 이어지면(상품이 하나뿐이면 그 하나가) 같은 상품들이다
    if ((items.length > 1 || into.length === 1) && !at.some(Boolean) && !items.some(x => x.code)) {
      const i = into.findIndex((_, i) => items.every((x, j) => into[i + j] && x.amounts.some(p => into[i + j].amounts.some(q => p[0] === q[0]))));
      if (i >= 0) items.forEach((_, j) => { at[j] = into[i + j]; });
    }
    // 바코드·이름이 모두 깨졌어도, 앞뒤로 맞춰진 상품 사이에 있고 금액이 같으면 같은 상품이다
    items.forEach((x, j) => {
      if (at[j]) return;
      const before = at.slice(0, j).findLast(Boolean), after = at.slice(j + 1).find(Boolean);
      if (!before && !after) return;
      at[j] = into.slice(before ? into.indexOf(before) + 1 : 0, after ? into.indexOf(after) : into.length)
        .find(y => !at.includes(y) && !(ean(y.code) && ean(x.code)) && y.amounts.some(p => x.amounts.some(q => p[0] === q[0]))) || null;
    });
    items.forEach((x, j) => {
      const y = at[j];
      if (!y) {
        const next = at.slice(j + 1).find(Boolean), before = j ? at[j - 1] : null;
        into.splice(before ? into.indexOf(before) + 1 : next ? into.indexOf(next) : into.length, 0, x);
        at[j] = x;
        return;
      }
      if (!ean(y.code) && (ean(x.code) || x.code.length > y.code.length)) y.code = x.code;
      y.seen++;
      vote(y.names, x.names); vote(y.amounts, x.amounts); vote(y.discounts, x.discounts);
    });
  }

  // 합계가 맞아도 억지로 맞춘 조합(여러 줄을 빼거나 할인을 여럿 무시)은 우연일 수 있다. 실측에서 정답은 모두 5점 이하였다.
  const MAX_COST = 5;

  // 후보 조합 중 합이 결제금액과 맞는 것을, 점수가 높은 조합부터 찾는다.
  // ponytail: 합계별 최선 3000개만 유지. 품목이 아주 많고 후보도 많으면 놓칠 수 있고, 그땐 "차이 있음"으로 표시된다.
  const sumOf = (l, k) => l.reduce((s, x) => s + x[k], 0);
  function solve(items, totals, many) {   // totals: v = 상품 합계여야 할 값, pay = 결제금액, cut = 전체에서 뺀 할인들
    let states = new Map([[0, { cost: 0, pick: null }]]);
    for (const x of items) {
      // 줄이 빠지면 할인이 엉뚱한 상품에 붙기도 하므로 '할인 없음'도 늘 후보에 둔다
      const discounts = x.discounts.some(d => !d[0]) ? x.discounts : [...x.discounts, [0, -3]];
      const best = l => Math.max(...l.map(o => o[1])), A = best(x.amounts), D = best(x.discounts), next = new Map();
      for (const [sum, s] of states) for (const a of x.amounts) for (const d of discounts) {
        const v = sum + a[0] - d[0], cost = s.cost + A - a[1] + D - d[1];
        if (a[0] >= d[0] && !(next.get(v)?.cost <= cost)) next.set(v, { cost, pick: [a, d, s.pick] });
      }
      // 여러 번 읽었는데 한 번만 나온 줄은 깨진 글자일 수 있다 → 빼야 합계가 맞을 때만 뺀다
      // 금액이 결제금액과 같은 줄은 이름이 깨진 합계 줄이 상품으로 들어온 것이라 쉽게 뺀다
      const isTotal = !x.code && items.length > 1 && totals.some(t => x.amounts.some(a => a[0] === t.pay)), drop = isTotal ? 0.5 : 4;
      if (isTotal || (many && x.seen === 1 && !ean(x.code))) for (const [sum, s] of states) if (!(next.get(sum)?.cost <= s.cost + drop)) next.set(sum, { cost: s.cost + drop, pick: [null, null, s.pick] });
      states = next.size > 3000 ? new Map([...next].sort((p, q) => p[1].cost - q[1].cost).slice(0, 3000)) : next;
    }
    const hits = totals.filter(t => states.get(t.v)?.cost + t.cost <= MAX_COST).sort((p, q) => states.get(p.v).cost + p.cost - states.get(q.v).cost - q.cost);
    const won = hits[0] ? states.get(hits[0].v) : [...states.values()].reduce((p, q) => (q.cost < p.cost ? q : p), { cost: Infinity, pick: null });
    const picks = [];
    for (let p = won.pick; p; p = p[2]) picks.unshift(p);
    return { total: hits[0]?.pay, cut: hits[0]?.cut || [], picks };
  }

  function parseReceipt(reads) {
    if (!Array.isArray(reads[0])) reads = [reads];
    reads = reads.map(r => r.map(l => (typeof l === 'string' ? { t: l, c: 50 } : l)).map(l => ({ t: tidy(l.t), c: l.c })).filter(l => l.t));
    const items = [], dates = [], tails = [], totals = [], cuts = [], text = [];
    let store = '';
    for (const lines of reads) {
      const all = lines.map(l => l.t).join('\n');
      const d = [...all.matchAll(/(20\d{2})\s?[-./년]\s?(\d{1,2})\s?[-./월]\s?(\d{1,2})/g)].find(m => +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31);
      if (d) vote(dates, [[[d[1], d[2].padStart(2, '0'), d[3].padStart(2, '0')].join('-'), 1]]);
      const short = all.match(/\b([23]\d)\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])\s\d{1,2}:\d{2}/);   // 21/04/10 16:20
      if (short && !d) vote(dates, [['20' + short.slice(1, 4).join('-'), 1]]);
      const tail = all.match(/\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\s?\//);   // 맨 아래 거래번호(20260105/…)
      if (tail) vote(tails, [[tail.slice(1, 4).join('-'), 1]]);
      store ||= (STORES.find(([re]) => re.test(lines.slice(0, 8).map(l => l.t).join(' '))) || [, ''])[1];

      store ||= (lines.map(l => l.t.match(/(?:(?:상\s?|^|^\S\s)호|가\s?맹\s?점\s?명)\s?[:;：]\s?([가-힣].*?)(?:\s*대표자.*)?$/)).find(Boolean) || [, ''])[1];

      // 결제금액 후보: 합계류 줄 + 카드 결제 줄
      for (const { t } of lines) {
        const h = hangul(t), v = lastMoney(t), w = v < 100 || TAX.test(h) || /진료비총액|공단부담/.test(h) || /sub\s*total/i.test(t) ? 0 : /본인부담|납부할|수납금/.test(h) ? 1.3 : /total/i.test(t) && !h ? 1 : FINAL.test(h) ? (/결제|받을|청구/.test(h) ? 1.2 : 1) : /일시불/.test(h) ? 1 : 0;
        if (w) vote(totals, [[v, w]]);
        // 상품에 붙지 않고 전체에서 빼는 할인(단수할인·쿠폰). 상품 합계는 결제금액보다 이만큼 많다
        const off = lastMoney(t), end = /단수|절사/.test(h);
        if (off && (end ? off < 1000 : /할인|쿠폰|에누리|포인트사용/.test(h) && MINUS.test(t)) && !cuts.some(c => c.off === off)) cuts.push({ off, name: end ? '단수할인' : h, cost: end ? 0 : 1.5 });
      }
      // 교환권 금액 + 카드(현금) 금액 = 합계로 찍힌 영수증: 실제로 낸 돈은 카드 금액이고 교환권은 할인이다
      const paid = lines.filter(l => /카드|현금/.test(hangul(l.t))).map(l => lastMoney(l.t)).filter(v => v >= 100);
      for (const { t } of lines) {
        const off = VOUCHER.test(hangul(t)) ? lastMoney(t) : 0, pay = off && paid.find(v => totals.some(x => x[0] === v + off));
        if (pay) { vote(totals, [[pay, 9]]); if (!cuts.some(c => c.off === off)) cuts.push({ off, name: hangul(t), cost: -1 }); }
      }
      const s = scan(lines);
      // 공급가 + 부가세(공급가의 10%) = 함께 찍힌 금액이면, 이름을 못 읽었어도 그것이 결제금액
      const nums = new Set(lines.map(l => lastMoney(l.t)).filter(v => v >= 10));
      for (const v of nums) if (v >= 500 && [...nums].some(t => Math.abs(t - v / 11) <= 1 && nums.has(v - t))) vote(totals, [[v, 1]]);
      // 이름이 깨져도 결제금액은 상품 아래에 여러 번 찍힌다 → 한 번 읽은 것 안에서 두 번 이상 나온 가장 큰 금액도 후보
      const below = s.firm < 0 ? [] : lines.slice(s.firm + 1).filter(l => /\d[.,]\s?\d{3}\s?원?$/.test(l.t) && !TAX.test(hangul(l.t))).map(l => lastMoney(l.t));
      const again = Math.max(0, ...below.filter((v, i) => below.indexOf(v) !== i));
      if (again) vote(totals, [[again, 0.3]]);
      merge(items, s.items);
      // 화면·복사용 글자에는 카드·이름·포인트를 남기지 않는다. 흐려서 합계 줄을 못 찾아도 되도록
      // 마지막 상품 아래는 금액이 읽힌 합계류 줄만 남기고 모두 버린다(상품이 없으면 합계류 줄만).
      text.push(lines.map(l => l.t).filter((l, i) => i <= s.last || (FOOTER.test(hangul(l)) && lastMoney(l)))
        .filter(l => !PRIVATE.test(hangul(l)) && !/\d\S*\*/.test(l) && !(l.match(/\d{8,}/g) || []).some(n => n.length < 12 || n.length > 14)).join('\n'));
    }
    const top = l => l.reduce((p, q) => (q[1] > p[1] ? q : p), ['', 0])[0];
    const r = solve(items, totals.flatMap(([v]) => [[], ...cuts.map(c => [c]), ...cuts.flatMap((a, i) => cuts.slice(i + 1).map(b => [a, b]))].map(cut => ({ v: v + sumOf(cut, 'off'), pay: v, cut, cost: sumOf(cut, 'cost') }))), reads.length > 1), matched = items.length > 0 && r.total > 0;
    return {
      store, date: top(dates) || top(tails), total: matched ? r.total : top(totals) || 0, matched,
      items: items.map((x, i) => r.picks[i][0] && ({
        code: x.code, qty: r.picks[i][0][2], amount: r.picks[i][0][0], discount: r.picks[i][1][0],
        // 같은 이름이 여러 번 나오면 점수가 쌓인다. 한글이 거의 없는 이름은 뒤로 미룬다.
        name: top(x.names.filter(n => n[0]).map(n => [n[0], n[1] + 1 - (hangul(n[0]).length < 2 ? 1000 : 0) + 1000])) || '',
        check: !matched && (x.amounts.length > 1 || x.amounts[0][1] < 3),
      })).filter(Boolean).concat(r.cut.map(c => ({ code: '', qty: 1, amount: -c.off, discount: 0, name: c.name, check: false }))),
      text: text.join('\n---\n'),
    };
  }
  if (typeof module !== 'undefined') module.exports = { parseReceipt }; else root.parseReceipt = parseReceipt;
})(this);
