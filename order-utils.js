// 주문/가게별 상태 계산용 공용 로직 (owner2.js, customer2.js에서 사용)
export const LEGACY_STORE = 'legacy';
export const DONE = '배달완료';
export const WAITING = '접수대기';
export const CANCELLED = '주문취소';

// 가게 식별자 (예전 데이터는 ownerId가 없으므로 'legacy'로 묶음)
export function storeKeyOf(item) {
    return (item && item.ownerId) || LEGACY_STORE;
}

// 이 기기의 주인 ID (없으면 생성)
export function getOrCreateOwnerId(storage = localStorage) {
    let id = storage.getItem('myWawaOwnerId');
    if (!id) {
        id = 'store_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        storage.setItem('myWawaOwnerId', id);
    }
    return id;
}

// 주문 상품들을 가게별로 묶기: { storeKey: [items] }
export function groupItemsByStore(items) {
    const groups = {};
    Object.values(items || {}).forEach((item) => {
        const key = storeKeyOf(item);
        if (!groups[key]) groups[key] = [];
        groups[key].push(item);
    });
    return groups;
}

// 가게별 상태 (예전 주문은 order.status로 대체)
export function getStoreStatus(order, key) {
    return (order && order.storeStatus && order.storeStatus[key]) || (order && order.status) || WAITING;
}

// 주문에 포함된 모든 가게가 끝났는지 (배달완료 또는 주문취소)
export function isOrderFullyDone(order) {
    const keys = Object.keys(groupItemsByStore(order && order.items));
    return keys.length > 0 && keys.every((k) => {
        const st = getStoreStatus(order, k);
        return st === DONE || st === CANCELLED;
    });
}

// 손님 화면에 보여줄 가게 그룹 (배달완료된 가게는 제외)
export function visibleGroups(order) {
    const groups = groupItemsByStore(order && order.items);
    return Object.keys(groups)
        .map((key) => ({ key, items: groups[key], status: getStoreStatus(order, key) }))
        .filter((g) => g.status !== DONE && g.status !== CANCELLED);
}

// 내 주문 목록에서 DB에 없거나(삭제됨) 전부 완료된 주문 제거
export function pruneOrders(myOrders, liveOrders) {
    const remaining = [];
    (myOrders || []).forEach((saved) => {
        const live = liveOrders && liveOrders[saved.id];
        if (!live) return;
        const merged = { ...saved, ...live };
        if (visibleGroups(merged).length === 0) return;
        remaining.push(merged);
    });
    return remaining;
}

// 이 기기의 손님 ID (별점을 1인 1표로 저장할 때 사용)
export function getOrCreateCustomerId(storage = localStorage) {
    let id = storage.getItem('myWawaCustomerId');
    if (!id) {
        id = 'cust_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        storage.setItem('myWawaCustomerId', id);
    }
    return id;
}

// 메뉴 별점 평균/개수: menu.ratings = { 손님ID: 1~5 }
export function getRatingSummary(menu) {
    const scores = Object.values((menu && menu.ratings) || {})
        .map(Number)
        .filter((n) => n >= 1 && n <= 5);
    if (scores.length === 0) return { avg: 0, count: 0 };
    return { avg: scores.reduce((a, b) => a + b, 0) / scores.length, count: scores.length };
}

// 장바구니 복원용: 저장된 값이 올바른 배열인지 확인
export function sanitizeCart(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter((i) => i && i.id && i.name && Number(i.price) >= 0 && Number(i.quantity) > 0);
}

// ---- 가게 이름 (가게 식별 + 손님 화면 표시용) ----
function hashName(s) {
    let h = 5381;
    for (const ch of s) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
    return h.toString(36);
}

export function getStoreName(storage = localStorage) {
    return storage.getItem('myWawaStoreName') || '';
}

// 가게 이름을 저장하고, 이름으로부터 가게 ID를 만든다 (같은 이름 = 같은 가게)
export function setStoreName(name, storage = localStorage) {
    const clean = String(name).trim();
    const id = 'store_n_' + hashName(clean.toLowerCase());
    storage.setItem('myWawaStoreName', clean);
    storage.setItem('myWawaOwnerId', id);
    return id;
}

// 손님 화면에 표시할 가게 이름 (없으면 "가게 N")
export function storeLabel(items, index) {
    const named = (items || []).find((i) => i && i.storeName);
    return named ? named.storeName : `가게 ${index + 1}`;
}

// 이미 배달완료된 가게들
export function completedGroups(order) {
    const groups = groupItemsByStore(order && order.items);
    return Object.keys(groups)
        .filter((key) => getStoreStatus(order, key) === DONE)
        .map((key) => ({ key, items: groups[key] }));
}

// 손님이 취소한 가게들
export function cancelledGroups(order) {
    const groups = groupItemsByStore(order && order.items);
    return Object.keys(groups)
        .filter((key) => getStoreStatus(order, key) === CANCELLED)
        .map((key) => ({ key, items: groups[key] }));
}

// 취소는 '접수대기' 상태일 때만 가능
export function canCancel(order, key) {
    return getStoreStatus(order, key) === WAITING;
}
