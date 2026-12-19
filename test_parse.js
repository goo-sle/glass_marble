// node test_parse.js — 저장소가 공개라 가짜 영수증만 쓴다.
const assert = require('assert');
const { parseReceipt } = require('./parse.js');

// 대형마트 양식: 금액 오인식(2,960), 할인 줄, 합계 오인식(8,580), 공병은 더하지 않음
let r = parseReceipt(`emart 가나점
[구 매]2026-01-05 20:37 POS:1
01* 시험우유
8800000000017 2,980 1 2,960
Sa 02 시험두부 ㅎㅎ.
8800000000024 1,500 2 3,000
[행사] 1+1 -1,500
12 시험소주
8800000000031 1,400 3 4,200
공 병 300
(*)면 세 물 품 4,480
합| 계 8,580
결제대상금액 8,580
0012 카드 12345678**011*/999
일시불 / 8,680
홍*동 고객님의 포인트`.split('\n'));
assert.deepEqual([r.store, r.date, r.total, r.matched], ['이마트', '2026-01-05', 8680, true]);
assert.deepEqual(r.items.map(x => [x.name, x.qty, x.amount, x.discount]), [['시험우유', 1, 2980, 0], ['시험두부', 2, 3000, 1500], ['12 시험소주'.slice(3), 3, 4200, 0]]);
assert(!/카드|고객|12345678/.test(r.text));

// 한 줄 양식 + 금액 쪽이 맞는 경우
r = parseReceipt(['시험식당', '2026.1.5 12:00', '김치찌개 9,000 2 18,000', '공기밥 1,600 1 1,000', '합계 19,000원']);
assert.deepEqual([r.date, r.total, r.matched], ['2026-01-05', 19000, true]);
assert.deepEqual(r.items.map(x => x.amount), [18000, 1000]);

// 수량 칸이 깨진 줄도 바코드가 있으면 상품으로 살린다
r = parseReceipt(['01 시험빵', '8800000000017 4,980 le 4,980', '02 시험닭', '8800000000024 77280808| 7,280', '합계 12,260']);
assert.deepEqual([r.items.map(x => [x.name, x.amount]), r.matched], [[['시험빵', 4980], ['시험닭', 7280]], true]);

// 안 맞으면 맞는 척하지 않는다
r = parseReceipt(['커피 4,500 1 4,500', '합계 9,900']);
assert.equal(r.matched, false);
// 품목을 못 읽은 영수증도 카드·고객 줄은 남기지 않는다
r = parseReceipt(['무언가', '카드번호 1234-56**-****-1234', '홍*동 고객님', '결제금액 5,000']);
assert.equal(r.total, 5000); assert(!/1234|고객/.test(r.text));
// 나눠 찍은 긴 영수증: 겹친 상품은 한 번만, '-' 빠진 할인·잘린 줄·거래번호 날짜 처리
const top = ['hal 시험면 _', '8800000000017 2,000 1 2,000', '02 시험사과', '8800000000024 7,980 1 7,980', 'S-Point 행사 2,000', '03 시험밀', '_8800000000031 4,980'];
r = parseReceipt(top);
assert.deepEqual([r.items.map(x => [x.name, x.amount - x.discount]), r.matched], [[['시험면', 2000], ['시험사과', 5980], ['시험밀', 4980]], false]);
const bottom = ['사괴', '8800000000024 7,980 1 7,980', 'S-Point 행사 -2,000', '03 시험밀', '8800000000031 4,980 2 9,960', '04 시험소주', '8800000000048 1,400 3 4,200', '합 계 22,140', '홍*동 고객님', '20260105/76130000/80'];
r = parseReceipt([top, bottom]);
assert.deepEqual([r.items.map(x => x.amount - x.discount), r.total, r.matched, r.date], [[2000, 5980, 9960, 4200], 22140, true, '2026-01-05']);
assert(/22,140/.test(r.text) && !/고객/.test(r.text));
// 같은 영수증을 두 번 읽음: 서로 빠진 줄을 채우고, 한 자리 다른 진짜 다른 상품은 합치지 않는다
const a = ['01 시험빵', '8800000000017 4,980 1 4,960', '03 시험면', '8800000000031 1,000 1 1,000', '합계 10,980'];
const b = ['01 시험빵', '8800000000017 4,980 1 4,980', '02 시험닭', '8800000000024 5,000 1 5,000', '03 시험면', '8800000000037 1,000 1 1,000', '합계 10,980'];
for (const reads of [[a, b], [b, a]]) {
  r = parseReceipt(reads);
  assert.deepEqual([r.items.map(x => [x.name, x.amount]), r.matched], [[['시험빵', 4980], ['시험닭', 5000], ['시험면', 1000]], true]);
}
// 같은 상품을 따로 두 번 찍은 영수증은 두 줄을 유지한다
const twice = ['시험빵', '8800000000017 1,000 1 1,000', '시험빵', '8800000000017 1,000 1 1,000', '합계 2,000'];
r = parseReceipt([twice, twice]);
assert.deepEqual([r.items.length, r.matched], [2, true]);
// 가운데 줄이 빠져 할인이 더 싼 상품에 붙어도 멈추지 않고, 다시 읽은 결과로 바로잡는다
const lost = ['시험빵', '8800000000017 1,000 1 1,000', '[행사] -3,000', '합계 10,000'];
r = parseReceipt(lost);
assert.deepEqual([r.items.length, r.matched], [1, false]);
r = parseReceipt([lost, ['시험빵', '8800000000017 1,000 1 1,000', '시험고기', '8800000000024 12,000 1 12,000', '[행사] -3,000', '합계 10,000']]);
assert.deepEqual([r.items.map(x => x.amount - x.discount), r.matched], [[1000, 9000], true]);
// 흐려서 합계 줄을 못 찾아도 카드·포인트 쪽 글자는 남기지 않는다
r = parseReceipt(['시험빵', '8800000000017 1,000 1 1,000', '걸제대싱굼액 1,000', '0012 하니 12345678++011#/99', '홍*동 고걕님의 포언트', 'T1234**567* 96']);
assert(!/1234|홍|하니|96/.test(r.text) && /시험빵/.test(r.text), r.text);
// 바코드·이름이 심하게 깨진 줄이 섞여도 새 상품으로 늘어나지 않는다(여러 번 읽을수록 나빠지면 안 됨)
const good = ['01 시험빵', '8800000000017 4,980 1 4,980', '02 시험피자', '8800000000024 15,980 1 15,980', '03 시험고기', '8800000000031 4,980 1 4,980', '04 시험두부', '8800000000048 2,000 1 2,000', '합계 27,940'];
const bad1 = ['Xx Qz', '20700 4,980 1 4,980', '8800000000024 15,980 1 15,980', 'SKA FER', '00003400474 4,980 1 4,980', '04 시험두부', '8800000000048 2,000 1 2,000', '합계 27,940'];
const bad2 = ['01 시험빵', '8800000000017 4,980 1 4,980', 'oo', '777 3,300 1 3,300', '04 시험두부', '8800000000048 2,000 1 2,000'];
for (const reads of [[good, bad1], [bad1, good], [bad1, bad2, good], [good, bad2, bad1], [bad2, bad1, good, bad1]]) {
  r = parseReceipt(reads);
  assert.deepEqual([r.items.map(x => x.amount), r.matched], [[4980, 15980, 4980, 2000], true]);
}
// 할인받은 상품의 금액 줄이 빠진 읽기가 섞여도, 할인은 제 상품에 붙는다
const full = ['01 시험빵', '8800000000017 9,000 1 9,000', '02 시험고기', '8800000000024 12,000 1 12,000', '에누리 -3,000', '합계 18,000'];
const gap = ['01 시험빵', '8800000000017 9,000 1 9,000', '02 시험고기', '에누리 -3,000', '합계 18,000'];
for (const reads of [[full, gap], [gap, full], [gap, full, gap]]) assert.deepEqual(parseReceipt(reads).items.map(x => x.amount - x.discount), [9000, 9000]);
// 첫 상품명 줄을 못 읽으면 표 머리글을 이름으로 쓰지 않고 비워 두며, 다시 읽은 결과로 채운다
const noName = ['[구 매]2026-01-05 20:37', '상품명 단 가 수량 39', '8800000000017 1,000 1 1,000', '합계 1,000'];
assert.equal(parseReceipt(noName).items[0].name, '');
assert.equal(parseReceipt([noName, ['01 시험빵', ...noName.slice(2)]]).items[0].name, '시험빵');
// 식당 양식: 단가 없이 이름·수량·금액, 긴 이름은 수량·금액이 다음 줄. 합계 이름이 깨져도 두 번 찍힌 금액으로 맞춘다
const diner = ['y 호 ： 시험식당 가나점', '계산시간 : 2026/01/05 12:00:00', '테이블 : 14', '메 뉴 명 수 량 금 액', '시험볶이 1 10,000', '시험음료 3000] ㅣ 3,500', '시험음료 500ml 3 12,600 i', '시험맥주(얼음) 300ml', 'weve ] 4,500', 'IES 액 ; 30,600 |', '공 급 가 액 : 27,818', '부 가 세 : 2,782', '기 시용는. 1 30,600', 'SHWE; 30,600', '합 계: 30,6009'];
r = parseReceipt(diner);
assert.deepEqual([r.store, r.date, r.total, r.matched], ['시험식당 가나점', '2026-01-05', 30600, true]);
assert.deepEqual(r.items.map(x => [x.name, x.qty, x.amount]), [['시험볶이', 1, 10000], ['시험음료 300ml', 1, 3500], ['시험음료 500ml', 3, 12600], ['시험맥주(얼음) 300ml', 1, 4500]]);
// 금액 한 자리를 잘못 읽은 것이 섞여도 다시 읽은 결과로 바로잡는다
r = parseReceipt([diner.map(l => l.replace('1 10,000', '1 19,000')), diner]);
assert.deepEqual([r.items.map(x => x.amount), r.matched], [[10000, 3500, 12600, 4500], true]);
// 과세 합계(세금 뺀 금액)를 결제금액으로 쓰지 않는다
r = parseReceipt(['다이소', '시험마카 2.000 ㅣ 2 000', '[1000001]', '시험샤워볼 1,500 1 1, 500', '과세 합계 3, 182', '부 가 세 318', '판매 합계 3, 500', '카드/간편결제 3,500']);
assert.deepEqual([r.total, r.matched, r.items.length], [3500, true, 2]);
assert.equal(parseReceipt(['시험마카 2,000 1 2,000', '과세 합계 2,727', '승인금맥 3,000']).total, 3000);
// 단가·수량이 함께 깨지면 깨진 수량을 쓰지 않는다
r = parseReceipt(['05 시험사과', '8800000000024 18807 41 7,980', '합계 7,980']);
assert.deepEqual([r.items[0].qty, r.items[0].amount, r.matched], [1, 7980, true]);
// 합계 이름을 못 읽어도 공급가 + 부가세 = 합계로 찾는다(품목 없는 카드전표), 두 자리 연도
r = parseReceipt(['가맹점명:시험가게', '2!/n 21/04/10 16:20:04', '파[금액 4 , 546원', '부가세 454원', '합 A 5, 000원', '승인번호 12345678']);
assert.deepEqual([r.store, r.date, r.total, r.items.length], ['시험가게', '2021-04-10', 5000, 0]);
// 편의점: '맘계수량/금액'은 상품이 아니다. 천 단위가 띄어 읽혀도 금액으로 본다
r = parseReceipt(['재미있는 일상 플랫폼 (3525', '시험과자 1 2 700', '시험초코 ㅣ 1 700', '맘계수량/금액 ~ 2 4.400', '과세 매출 4,000', '부가세 400']);
assert.deepEqual([r.store, r.total, r.matched, r.items.map(x => x.amount)], ['GS25', 4400, true, [2700, 1700]]);
// 약국: 원을 다른 글자로 읽은 금액, 행사가로 단가보다 싼 줄
assert.equal(parseReceipt(['01 시험약', '시험제약 27.000 1 27.000', '일반 의약품 : 27. 0009', '게 : 27. 00021']).total, 27000);
r = parseReceipt(['1) 시험크림', '8800000000017 25,200 1 16, 900', '5% 할인쿠폰 -840', '총액쿠폰:7,000원 할인, 1234567', '신용카드']);
assert.deepEqual([r.items[0].amount, r.total], [16900, 0]);
console.log('OK');
