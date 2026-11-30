// 실행: node test-order-utils.mjs
import assert from 'node:assert/strict';
import { visibleGroups, pruneOrders, isOrderFullyDone, getStoreStatus, groupItemsByStore, DONE } from './order-utils.js';

const mkOrder = () => ({
  id: 'o1',
  items: [
    { id: 'm1', name: '떡볶이', price: 5000, quantity: 1, ownerId: 'storeA' },
    { id: 'm2', name: '짜장면', price: 7000, quantity: 2, ownerId: 'storeB' },
  ],
  storeStatus: { storeA: '접수대기', storeB: '접수대기' },
});

let n = 0;
const t = (name, fn) => { fn(); console.log('✓', ++n, name); };

t('가게별 그룹으로 분리됨', () => {
  assert.deepEqual(Object.keys(groupItemsByStore(mkOrder().items)).sort(), ['storeA', 'storeB']);
});

t('A 가게 상태 변경이 B 가게에 영향 없음', () => {
  const o = mkOrder();
  o.storeStatus.storeA = '조리중';
  assert.equal(getStoreStatus(o, 'storeA'), '조리중');
  assert.equal(getStoreStatus(o, 'storeB'), '접수대기');
});

t('A만 배달완료: 주문은 남고, 손님 화면엔 B만 보임', () => {
  const o = mkOrder();
  o.storeStatus.storeA = DONE; o.storeStatus.storeB = '조리중';
  assert.equal(isOrderFullyDone(o), false);
  const g = visibleGroups(o);
  assert.equal(g.length, 1);
  assert.equal(g[0].key, 'storeB');
  assert.equal(g[0].status, '조리중');
  assert.equal(pruneOrders([{ id: 'o1' }], { o1: o }).length, 1);
});

t('A·B 모두 완료: 주문 완료로 판정, 손님 목록에서 제거', () => {
  const o = mkOrder();
  o.storeStatus.storeA = DONE; o.storeStatus.storeB = DONE;
  assert.equal(isOrderFullyDone(o), true);
  assert.equal(visibleGroups(o).length, 0);
  assert.equal(pruneOrders([{ id: 'o1' }], { o1: o }).length, 0);
});

t('DB에서 주문이 삭제되면 손님 목록에서 제거', () => {
  assert.equal(pruneOrders([{ id: 'o1' }], {}).length, 0);
});

t('동시 주문 2건: 한 주문 완료가 다른 주문에 영향 없음', () => {
  const a = mkOrder(); a.id = 'o1';
  const b = mkOrder(); b.id = 'o2';
  a.storeStatus = { storeA: DONE, storeB: DONE };
  const left = pruneOrders([{ id: 'o1' }, { id: 'o2' }], { o1: a, o2: b });
  assert.deepEqual(left.map((x) => x.id), ['o2']);
  assert.equal(visibleGroups(left[0]).length, 2);
});

t('예전 주문(storeStatus/ownerId 없음)도 동작', () => {
  const legacy = { id: 'old', status: '조리중', items: [{ name: 'x', price: 1, quantity: 1 }] };
  assert.equal(visibleGroups(legacy)[0].status, '조리중');
  legacy.status = DONE;
  assert.equal(isOrderFullyDone(legacy), true);
});
console.log(`\n전체 ${n}개 통과`);

import { getRatingSummary, sanitizeCart } from './order-utils.js';
t('별점 평균/개수 계산', () => {
  assert.deepEqual(getRatingSummary({}), { avg: 0, count: 0 });
  const r = getRatingSummary({ ratings: { a: 5, b: 4, c: 3 } });
  assert.equal(r.avg, 4); assert.equal(r.count, 3);
  assert.equal(getRatingSummary({ ratings: { a: 9, b: 'x' } }).count, 0);
});
t('장바구니 복원 시 잘못된 데이터 제거', () => {
  assert.deepEqual(sanitizeCart(null), []);
  assert.equal(sanitizeCart([{ id: '1', name: 'a', price: 1, quantity: 2 }, { name: 'bad' }, null]).length, 1);
});
console.log(`\n최종 ${n}개 통과`);

import { setStoreName, getStoreName, storeLabel, completedGroups } from './order-utils.js';
const mem = () => { const d = {}; return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = v; } }; };
t('가게 이름 → 같은 이름은 같은 ID, 다른 이름은 다른 ID', () => {
  const s = mem();
  const a = setStoreName(' 와와 분식 ', s);
  assert.equal(getStoreName(s), '와와 분식');
  assert.equal(setStoreName('와와 분식', mem()), a);
  assert.notEqual(setStoreName('치킨집', mem()), a);
});
t('손님 화면 가게 라벨/완료 가게 목록', () => {
  const o = mkOrder();
  o.items[0].storeName = '와와 분식';
  assert.equal(storeLabel(o.items.slice(0, 1), 0), '와와 분식');
  assert.equal(storeLabel(o.items.slice(1), 1), '가게 2');
  o.storeStatus.storeA = DONE;
  assert.deepEqual(completedGroups(o).map((g) => g.key), ['storeA']);
});
console.log(`\n최종2 ${n}개 통과`);

import { CANCELLED, cancelledGroups, canCancel } from './order-utils.js';
t('접수대기에서만 취소 가능', () => {
  const o = mkOrder();
  assert.equal(canCancel(o, 'storeA'), true);
  o.storeStatus.storeA = '조리중';
  assert.equal(canCancel(o, 'storeA'), false);
  assert.equal(canCancel(o, 'storeB'), true);
});
t('A 취소 → A만 사라지고 B 유지, 주문은 남음', () => {
  const o = mkOrder();
  o.storeStatus.storeA = CANCELLED;
  assert.deepEqual(visibleGroups(o).map((g) => g.key), ['storeB']);
  assert.deepEqual(cancelledGroups(o).map((g) => g.key), ['storeA']);
  assert.equal(isOrderFullyDone(o), false);
});
t('전부 취소 / 취소+배달완료 → 주문 정리 대상', () => {
  const o = mkOrder();
  o.storeStatus = { storeA: CANCELLED, storeB: CANCELLED };
  assert.equal(isOrderFullyDone(o), true);
  assert.equal(pruneOrders([{ id: 'o1' }], { o1: o }).length, 0);
  o.storeStatus = { storeA: CANCELLED, storeB: DONE };
  assert.equal(isOrderFullyDone(o), true);
});
console.log(`\n최종3 ${n}개 통과`);
