// 화면과 무관한 계산. 확인: node test_calc.mjs
const z = n => String(n).padStart(2, '0');
export const sum = list => list.reduce((s, e) => s + e.total, 0);

export function addMonth(m, n) {
  const [y, k] = m.split('-').map(Number), d = new Date(y, k - 1 + n, 1);
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}`;
}
export const daysIn = m => { const [y, k] = m.split('-').map(Number); return new Date(y, k, 0).getDate(); };
// 31일 고정지출은 짧은 달에는 말일로
export const dueDate = (m, day) => `${m}-${z(Math.min(day, daysIn(m)))}`;

// 분류별 합계, 큰 순서
export function byCat(list) {
  const map = {};
  for (const e of list) for (const i of e.items) map[i.cat] = (map[i.cat] || 0) + i.amount;
  return Object.entries(map).sort((a, b) => b[1] - a[1]);
}

// 반반으로 나눌 때 내가 받을 돈(음수면 보낼 돈). cats를 주면 그 분류만
export function settle(list, me, cats) {
  let total = 0, mine = 0;
  for (const e of list) for (const i of e.items) {
    if (cats && !cats.includes(i.cat)) continue;
    total += i.amount;
    if (e.paidBy === me) mine += i.amount;
  }
  return { total, mine, yours: total - mine, owed: Math.round(mine - total / 2) };
}

// 엑셀에서 열 파일. 품목 한 줄씩. 수식으로 실행될 수 있는 글자는 앞에 '를 붙인다
export function csv(list, names) {
  const cell = v => (typeof v === 'number' ? v : `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`);
  const out = [['날짜', '상호', '품목', '분류', '수량', '금액', '낸 사람', '메모']];
  for (const e of [...list].sort((a, b) => a.date.localeCompare(b.date)))
    for (const i of e.items) out.push([e.date, e.store, i.name, i.cat, i.qty || 1, i.amount, names[e.paidBy] || '', e.memo]);
  return '\ufeff' + out.map(r => r.map(cell).join(',')).join('\r\n');
}
