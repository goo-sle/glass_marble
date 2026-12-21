import assert from 'node:assert/strict';
import { addMonth, daysIn, dueDate, byCat, csv, sum, only, kindOf, nextDay, toLunar, toSolar, worth } from './calc.js';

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
const { budgetSpent } = await import('./calc.js');
assert.equal(budgetSpent([...list, pay, out], ['공과금']), 1000);
assert.equal(budgetSpent([{ items: [{ cat: '공과금', amount: 300 }, { cat: '식료품', amount: 200 }] }], ['공과금']), 200);
assert.equal(budgetSpent(list, []), 1301);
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
console.log('OK');
