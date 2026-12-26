// 양식별 가짜 영수증(test_receipts.txt)을 글자 그대로 해석한다: node test_receipts.js
const { parseReceipt } = require('./parse.js');
const norm = s => s.replace(/\(국내산\)|\s/g, '');
let bad = 0;
for (const part of require('fs').readFileSync(__dirname + '/test_receipts.txt', 'utf8').replace(/\r/g, '').split(/^== /m).slice(1)) {
  const [head, ...lines] = part.trimEnd().split('\n'), [name, total, items] = head.split('|').map(s => s.trim());
  const r = parseReceipt(lines), got = r.items.map(i => `${norm(i.name)}=${i.amount - i.discount}`).filter(x => !/^단수할인/.test(x)).join(), want = items ? items.split(', ').map(norm).join() : '';
  const ok = r.total === +total && got === want && r.date === '2026-03-04' && r.matched === !!want;
  if (!ok) { bad++; console.log('!!', name, '\n   읽음', r.total, r.date, r.matched, got, '\n   정답', total, want); }
}
console.log(bad ? `실패 ${bad}` : 'OK');
process.exitCode = bad ? 1 : 0;
