import assert from 'node:assert/strict';
import { addMonth, daysIn, dueDate, byCat, settle, csv, sum } from './calc.js';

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
assert.equal(settle(list, 'a').owed, 350);
assert.deepEqual(settle(list, 'a', ['공과금']), { total: 301, mine: 0, yours: 301, owed: -150 });
assert.equal(settle([], 'a').owed, 0);
const lines = csv(list, { a: '가', b: '나' }).split('\r\n');
assert.equal(lines.length, 4);
assert.equal(lines[1], `"2026-01-03","'=1+1","전기","공과금",1,301,"나","""따옴표"", 쉼표"`);
assert.ok(lines[3].includes(',-200,'));
console.log('OK');
