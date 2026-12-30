import assert from 'node:assert/strict';
import { yy, isGift, sideOf, addMonth, daysIn, dueDate, byCat, csv, sum, only, kindOf, nextDay, toLunar, toSolar, worth, saved, taken, moved, budgetSpent } from './calc.js';

assert.equal(addMonth('2026-01', -1), '2025-12');
assert.equal(addMonth('2026-12', 1), '2027-01');
assert.equal(daysIn('2028-02'), 29);
assert.equal(dueDate('2026-02', 31), '2026-02-28');
const list = [
  { date: '2026-01-05', store: '가게', memo: '', paidBy: 'a', total: 1000, items: [{ name: '빵', cat: '식료품', amount: 1200 }, { name: '할인', cat: '식료품', amount: -200 }] },
  { date: '2026-01-03', store: '=1+1', memo: '"따옴표", 쉼표', paidBy: 'b', total: 301, items: [{ name: '전기', cat: '공과금', amount: 301 }] },
];
assert.equal(sum(list), 1301);
assert.deepEqual(byCat(list), [['식료품', 1000], ['공과금', 301]]);
const pay = { date: '2026-01-25', store: '월급', memo: '', total: 5000, items: [{ name: '', cat: '고정수입', amount: 5000 }] };
const out = { date: '2026-01-26', store: '적금 해지', memo: '', total: -700, items: [{ name: '', cat: '예적금', amount: -700 }] };
assert.equal(sum(only([...list, pay, out], 'out')), 1301);
assert.equal(sum(only([...list, pay, out], 'in')), 5000);
assert.equal(sum(only([...list, pay, out], 'save')), -700);
// 저축에서 꺼내도 저축한 금액은 줄지 않는다
const put = { ...out, total: 1000, items: [{ name: '', cat: '예적금', amount: 1000 }] };
assert.deepEqual([saved([put, out, pay]), saved([out])], [1000, 0]);
// 저축에서 꺼내 쓴 지출은 쓴 돈에는 들어가고 예산에서는 빠지며, 계좌 잔액을 줄인다
const trip = { ...list[0], asset: 'a' }, putA = { ...put, asset: 'a' };
assert.deepEqual([sum(only([trip, putA], 'out')), taken([trip, putA, list[1]]), budgetSpent([trip, list[1]], []), moved([trip, putA])], [1000, 1000, 301, 0]);
assert.equal(kindOf('월세'), 'out');
const lines = csv(list).split('\r\n');
assert.equal(lines.length, 4);
assert.equal(lines[1], `"2026-01-03","지출","'=1+1","전기","공과금",1,301,"""따옴표"", 쉼표"`);
assert.ok(lines[3].includes(',-200,'));
const next = (date, repeat, from, lunar = false) => { const r = nextDay({ date, repeat, lunar }, from); return r && [r.date, r.left, r.n]; };
assert.deepEqual(next('2020-02-29', 'year', '2026-12-19'), ['2027-02-28', 71, 7]);
assert.deepEqual(next('2020-02-29', 'year', '2028-02-29'), ['2028-02-29', 0, 8]);
assert.deepEqual(next('2026-12-25', 'once', '2026-12-19'), ['2026-12-25', 6, 0]);
assert.equal(next('2026-12-25', 'once', '2026-12-26'), null);
assert.deepEqual(next('2030-05-01', 'year', '2026-12-19').slice(0, 1), ['2030-05-01']);
assert.deepEqual(next('2025-05-31', 'month', '2026-02-10'), ['2026-02-28', 18, 0]);
assert.deepEqual(next('2025-05-16', 'month', '2026-12-19'), ['2027-01-16', 28, 0]);
assert.deepEqual(next('2020-01-01', '100', '2020-01-01'), ['2020-04-09', 99, 100]);
assert.deepEqual(next('2020-01-01', '100', '2020-04-10'), ['2020-07-18', 99, 200]);
// 음력: 설날·추석, 윤달이 있는 해, 양력으로 다음 해에 오는 섣달 생일, 30일이 없는 달
assert.deepEqual(next('1960-01-01', 'year', '2026-12-19', true), ['2027-02-07', 50, 67]);
assert.deepEqual(next('1960-08-15', 'year', '2026-01-01', true), ['2026-09-25', 267, 66]);
assert.equal(toSolar('2025-06-01'), '2025-06-25');
assert.equal(toSolar('2025-07-01'), '2025-08-23');
assert.equal(toLunar('2025-07-25'), '2025-06-01');
assert.deepEqual(next('1960-12-20', 'year', '2026-01-01', true), ['2026-02-07', 37, 65]);
for (let m = 1; m <= 12; m++) { const k = `2026-${String(m).padStart(2, '0')}-`, gap = Date.parse(toSolar(k + '30')) - Date.parse(toSolar(k + '29')); assert.ok(gap === 0 || gap === 864e5); }
assert.equal(worth({ type: '적금', value: 100, buy: 0 }, 50), 150);
assert.equal(worth({ type: '부동산', value: 500, buy: 300 }), 500);
assert.equal(worth({ type: '주식', value: 0, buy: 300 }, 50), 350);
// 용량은 수량 칸으로 나눠 보여 주고, 저장할 때 이름에 다시 붙인다
const { splitVol, joinVol } = await import('./calc.js');
for (const [name, qty, show, text] of [['시험맥주 500ml', 3, '시험맥주', '500ml×3'], ['시험맥주(얼음) 300ml', 1, '시험맥주(얼음)', '300ml'], ['5K시험갈비500g', 1, '5K시험갈비', '500g'], ['시험소주_360m', 3, '시험소주', '360ml×3'], ['시험음료 1.5L', 2, '시험음료', '1.5L×2'], ['시험사과4', 1, '시험사과4', '1'], ['시험볼', 12, '시험볼', '12'], ['500ml', 1, '500ml', '1'], ['', 1, '', '1']]) {
  const s = splitVol(name, qty), j = joinVol(s.name, s.qty);
  assert.deepEqual([s.name, s.qty, j.qty], [show, text, qty]);
  assert.deepEqual(splitVol(j.name, j.qty), s);
}
assert.deepEqual([joinVol('시험맥주', '500ml 2'), joinVol('시험맥주', ''), joinVol('시험맥주', '2개')], [{ name: '시험맥주 500ml', qty: 2 }, { name: '시험맥주', qty: 1 }, { name: '시험맥주', qty: 2 }]);
// 예산에 안 넣는 분류
const { earned } = await import('./calc.js');
assert.equal(budgetSpent([...list, pay, out], ['공과금']), 1000);
assert.equal(budgetSpent([{ items: [{ cat: '공과금', amount: 300 }, { cat: '식료품', amount: 200 }] }], ['공과금']), 200);
assert.equal(budgetSpent(list, []), 1301);
// 경조사는 공동만 예산에 센다. 경조사 분류가 아니어도 누구 쪽인지 적었으면 경조사다
const gift = (cat, amount, side) => ({ items: [{ cat, amount }], ...(side && { side }) });
assert.equal(budgetSpent([gift('경조사비', 1, '구슬'), gift('경조사비', 10, '유리'), gift('경조사비', 100, '없음'), gift('경조사비', 1000), gift('생활비', 10000, '구슬'), gift('경조사비', 100000, '공동'), gift('생활비', 1000000)], []), 1100000);
assert.equal(budgetSpent([{ side: '구슬', items: [{ cat: '경조사비', amount: 500 }, { cat: '식료품', amount: 30 }] }, gift('경조사비', 7, '공동')], ['경조사비']), 30);
// 수입도 경조사는 공동만 센다
assert.equal(earned([gift('고정수입', 1), gift('받은 경조사', 10, '구슬'), gift('받은 경조사', 100, '유리'), gift('받은 경조사', 1000, '없음'), gift('받은 경조사', 10000), gift('받은 경조사', 100000, '공동'), gift('경조사비', 1000000, '공동')]), 100001);
// 공휴일·절기: 한국천문연구원 달력자료(2025·2027·2028)와 대조한 값
const { holidays } = await import('./calc.js');
const offs = y => Object.entries(holidays(y)).filter(([, l]) => l.some(x => x.off)).map(([d]) => d.slice(5)).sort().join(' ');
assert.equal(offs(2027), '01-01 02-06 02-07 02-08 02-09 03-01 05-01 05-03 05-05 05-13 06-06 07-17 07-19 08-15 08-16 09-14 09-15 09-16 10-03 10-04 10-09 10-11 12-25 12-27');
assert.ok(offs(2025).includes('05-05 05-06 06-03') && !offs(2025).includes('05-01') && offs(2028).includes('10-02 10-03 10-04 10-05 10-09'));   // 어린이날·부처님 오신 날, 추석·개천절이 겹친 해
const named = (d, name) => holidays(+d.slice(0, 4))[d].some(x => x.name === name && !x.off);
for (const [d, name] of [['2025-12-22', '동지'], ['2026-12-22', '동지'], ['2026-12-24', '크리스마스 이브'], ['2027-02-04', '입춘'], ['2027-02-21', '정월대보름'], ['2027-04-05', '식목일'], ['2027-04-06', '한식'], ['2027-07-20', '초복'], ['2027-07-30', '중복'], ['2027-08-09', '말복'], ['2027-10-24', '상강']]) assert.ok(named(d, name), name);
// 앱에서 추가·삭제한 분류
const { setCats, payout, labelOf } = await import('./calc.js');
setCats({ in: ['용돈'], save: ['비상금'], hide: ['용돈'] });
assert.deepEqual(['용돈', '비상금', '반려동물', '예적금'].map(kindOf), ['in', 'save', 'out', 'save']);
setCats({ names: { 식료품: '장보기' } });
assert.deepEqual([labelOf('식료품'), labelOf('월세'), kindOf('식료품')], ['장보기', '월세', 'out']);
assert.ok(csv(list).includes('"장보기"') && !csv(list).includes('식료품'));
setCats();
assert.equal(kindOf('용돈'), 'out');
// 만기 예상 수령액: 매달 10만원 연 3% 1년
const term = { date: '2026-01-15', end: '2027-01-15', rate: 3 };
assert.equal(payout({ ...term, monthly: 1e5 }), 1216497);
for (const miss of [{ rate: 0 }, { date: '' }, { end: '' }, { end: '2025-01-01' }, { monthly: 0 }]) assert.equal(payout({ ...term, monthly: 1e5, ...miss }), 0);
// 경조사: 제목에서 이름과 종류를 나누고 사람마다 모은다
const { person, gifts, GIFT_IN, GIFT_OUT, span, report } = await import('./calc.js');
assert.deepEqual(person('김철수 결혼 축의금'), { name: '김철수', event: '결혼 축의금' });
assert.deepEqual(['돌쇠', '이모 돌잔치', '집들이 선물', ' 박영희  장례식 '].map(x => person(x).name), ['돌쇠', '이모', '', '박영희']);
const rec = (date, store, ...items) => ({ date, store, memo: '', total: items.reduce((x, [, n]) => x + n, 0), items: items.map(([cat, amount]) => ({ cat, amount })) });
const people = gifts([rec('2026-01-01', '김철수 결혼', [GIFT_OUT, 50000]), rec('2026-03-01', '김철수 돌', [GIFT_IN, 30000]), rec('2026-02-01', '선물', [GIFT_OUT, 1000], ['식료품', 9000]), rec('2026-02-02', '마트', ['식료품', 1])]);
assert.deepEqual(people.map(p => [p.name, p.given, p.got, p.list.length]), [['김철수', 50000, 30000, 2], ['', 1000, 0, 1]]);
// '○○ 경조사' 분류는 누구 손님인지로 나뉜다
setCats({ in: ['신랑 경조사', '신부 경조사'] });
assert.deepEqual(['신랑 경조사', '신부 경조사', '공동 경조사', GIFT_OUT, '유리 경조사'].map(sideOf), ['구슬', '유리', '공동', '없음', '유리']);
assert.deepEqual(['신랑 경조사', '고정수입'].map(isGift), [true, false]);
const guests = [rec('2026-01-01', '김철수 결혼', ['신랑 경조사', 50000]), rec('2026-01-01', '박영희 결혼', ['신부 경조사', 70000]), rec('2026-01-02', '김철수 돌', [GIFT_OUT, 10000])];
assert.deepEqual([gifts(guests).length, ...gifts(guests, '구슬').map(p => [p.name, p.got, p.given, p.list[0].side])], [2, ['김철수', 50000, 0, '구슬']]);
// 내역에 적은 것이 분류 이름보다 먼저이고, 경조사 분류가 아니어도 모인다
const marked = [{ ...rec('2026-01-01', '이영수 회갑연', ['고정수입', 30000]), side: '구슬', event: '회갑연' }, { ...rec('2026-01-01', '박영희', ['신부 경조사', 1000]), side: '없음', event: '' }];
assert.deepEqual(gifts(marked).map(p => [p.name, p.list[0].event, p.list[0].side]), [['이영수', '회갑연', '구슬'], ['박영희', '', '없음']]);
assert.deepEqual([gifts(marked, '구슬').length, gifts(marked, '유리').length], [1, 0]);
setCats();
assert.deepEqual(['2025년', '1960.10.5', 2005, '10월 11일'].map(yy), ['25년', '1960.10.5', '05', '10월 11일']);
// 리포트 기간: 진행 중이면 직전 기간은 같은 날수까지만
assert.deepEqual(span(1, '2026-03', '2026-03-31'), { name: '26년 3월', start: '2026-03', last: '2026-03', before: '2026-02', from: '2026-03-01', to: '2026-03-31', now: false, prevTo: '2026-02-28' });
assert.deepEqual([1, 3, 6, 12].map(n => { const x = span(n, '2026-05', '2026-05-10'); return [x.name, x.from, x.to, x.before, x.prevTo].join(' '); }),
  ['26년 5월 2026-05-01 2026-05-10 2026-04 2026-04-10', '26년 2분기 2026-04-01 2026-05-10 2026-01 2026-02-09', '26년 상반기 2026-01-01 2026-05-10 2025-07 2025-11-07', '26년 2026-01-01 2026-05-10 2025-01 2025-05-10']);
const told = report([rec('2026-04-05', '카페', ['배달외식', 4000]), rec('2026-04-06', '카페', ['배달외식', 6000]), rec('2026-04-20', '비교에서 빠짐', ['식료품', 99999]),
  rec('2026-05-01', '월세', ['월세', 500000]), rec('2026-05-04', '카페', ['배달외식', 7000]), rec('2026-05-04', '카페', ['배달외식', 9000]), rec('2026-05-05', '월급', ['고정수입', 1000000]), rec('2026-05-06', '적금', ['예적금', 100000])], span(1, '2026-05', '2026-05-10'), ['월세']);
assert.deepEqual([told.total, told.before, told.income, told.saved, told.steady, told.top, told.few], [516000, 10000, 1000000, 100000, 500000, ['2026-05-01', 500000], { n: 2, sum: 16000 }]);
assert.deepEqual(told.cats, [{ cat: '월세', n: 500000, diff: 500000 }, { cat: '배달외식', n: 16000, diff: 6000 }]);
assert.deepEqual([told.shop, told.week], [{ name: '카페', now: 8000, before: 5000 }, [0, 16000, 0, 0, 0, 0, 0]]);
assert.equal(report([], span(12, '2026-05', '2026-05-10'), []).total, 0);
// 자산 변화: 저축 기록으로 지난달을 되살리고, 값은 고친 달부터 바뀐다
const { keepValue, assetLine } = await import('./calc.js');
const bank = { id: 'b', type: '예금', value: 100, buy: 0, date: '2026-10-05' }, home = { id: 'h', type: '부동산', value: 0, buy: 1000, date: '' }, put1 = [{ asset: 'b', date: '2026-11-03', total: 10, items: [{ cat: '예적금' }] }, { asset: 'b', date: '2026-12-01', total: 20, items: [{ cat: '예적금' }] }];
const line = (...a) => assetLine(...a).map(p => p.n);
assert.deepEqual(line([bank, home], put1, '2026-12', 6), [1000, 1000, 1000, 1100, 1110, 1130]);
assert.deepEqual(assetLine([bank], put1, '2026-12', 0).map(p => p.m)[0], '2026-07');
assert.equal(assetLine([{ ...home, date: '2024-12-31' }], [], '2026-12', 0).length, 25);
assert.deepEqual(line([{ ...bank, date: '2026-12-01' }], put1, '2026-12', 3), [0, 110, 130]);   // 시작일보다 먼저 적은 기록
assert.deepEqual(keepValue(null, '주식', 5, '2026-12'), { '2026-12': 5 });
assert.deepEqual(keepValue({ type: '주식', value: 5 }, '주식', 5, '2026-12'), {});
assert.deepEqual(keepValue({ type: '주식', value: 5 }, '주식', 7, '2027-01'), { '2026-12': 5, '2027-01': 7 });
assert.deepEqual(keepValue({ type: '주식', value: 5, hist: { '2026-10': 5 } }, '예금', 7, '2026-12'), { '2026-12': 7 });
const stock = { id: 's', type: '주식', value: 9, buy: 1, date: '', hist: { '2026-09': 5, '2026-11': 7, '2026-12': 9 } };
assert.deepEqual(line([stock], [], '2026-12', 6), [5, 5, 5, 5, 7, 9]);
// 날마다 쌓이는 지출과 같은 가게 묶기
const { pace, shopKey, shopStats, UNSORTED } = await import('./calc.js');
const buy = (date, store, n, cat = '식료품') => rec(date, store, [cat, n]);
const spend = [buy('2026-02-01', '마트', 100), buy('2026-02-03', '마트 ', 50, UNSORTED), buy('2026-02-03', '월급', 999, '고정수입'), buy('2026-02-28', '마트', 7), buy('2026-01-31', '마트', 30)];
assert.deepEqual([pace(spend, '2026-02', 4), pace(spend, '2026-02').length, pace(spend, '2026-02').at(-1), pace(spend, '2026-01').at(-1)], [[100, 100, 150, 150], 28, 157, 30]);
assert.deepEqual(['스타벅스 목동점', '(주)스타 벅스', '스타벅스 본점'].map(shopKey), ['스타벅스', '스타벅스', '스타벅스']);
assert.deepEqual(['사거리점(메가MGC커피)', '메가MGC커피', '동네 편의점', '초록 상점', '중앙 서점', '사거리점', '(주)', ''].map(shopKey), ['메가mgc커피', '메가mgc커피', '동네편의점', '초록상점', '중앙서점', '사거리점', '', '']);
const at1 = shopStats(spend, '마트', '2026-02');
assert.deepEqual([at1.now.length, at1.mean, at1.before, at1.beforeMean, at1.count, at1.months.at(-1), at1.months[0]], [3, 52, 1, 30, 4, ['2026-02', 157], ['2025-09', 0]]);
assert.equal(shopStats([buy('2026-02-01', '', 1)], '', '2026-02').count, 0);
console.log('OK');
