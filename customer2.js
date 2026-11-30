import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, onValue, runTransaction, get, remove } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { visibleGroups, pruneOrders, completedGroups, cancelledGroups, storeLabel, groupItemsByStore, getStoreStatus, isOrderFullyDone, canCancel, CANCELLED } from "./order-utils.js";

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const firebaseConfig = {
    apiKey: "AIzaSyA6Cp4wtBdLj5qccadneCWfCSe2qfg1FDU",
    authDomain: "deliverywawa.firebaseapp.com",
    databaseURL: "https://deliverywawa-default-rtdb.firebaseio.com",
    projectId: "deliverywawa",
    storageBucket: "deliverywawa.firebasestorage.app",
    messagingSenderId: "137660899274",
    appId: "1:137660899274:web:957d0dc6e86715c3a6f933",
    measurementId: "G-1KRDR5LGD8"
};

let db, ordersRef;
try {
    const app = initializeApp(firebaseConfig);
    db = getDatabase(app);
    ordersRef = ref(db, 'orders');
} catch (e) {
    console.error("Firebase 초기화 오류:", e);
}

document.addEventListener('DOMContentLoaded', () => {
    const orderStatusList = document.getElementById('orderStatusList');
    const menuBackBtn = document.getElementById('menuBackBtn');
    const homeBtn = document.getElementById('homeBtn');

    let myOrders = JSON.parse(localStorage.getItem('myWawaOrders')) || [];

    if (ordersRef) {
        onValue(ordersRef, (snapshot) => {
            const liveOrders = snapshot.val() || {};
            renderCustomerOrders(liveOrders);
        }, (error) => {
            console.error("주문 현황 조회 실패:", error);
            orderStatusList.innerHTML = `<div class="empty-status" style="color: #ff6b6b;">주문 현황을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div>`;
        });
    } else {
        orderStatusList.innerHTML = `<div class="empty-status" style="color: #ff6b6b;">주문 현황을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div>`;
    }

    function renderCustomerOrders(liveOrders) {
        const savedOrders = JSON.parse(localStorage.getItem('myWawaOrders')) || [];

        // DB에서 삭제됐거나 모든 가게가 배달완료된 주문은 목록에서 제거
        myOrders = pruneOrders(savedOrders, liveOrders);
        localStorage.setItem('myWawaOrders', JSON.stringify(myOrders));

        if (myOrders.length === 0) {
            orderStatusList.innerHTML = `<div class="empty-status">진행 중인 주문이 없습니다! 메뉴판에서 맛있는 음식을 주문해 보세요 🐾</div>`;
            return;
        }

        orderStatusList.innerHTML = '';

        const steps = [
            { icon: '📩', label: '접수대기' },
            { icon: '🍳', label: '조리중' },
            { icon: '✅', label: '조리완료' },
            { icon: '🛵', label: '배달출발' }
        ];

        // 최신 주문이 맨 위에 오도록 역순 렌더링
        [...myOrders].reverse().forEach((order) => {
            const groups = visibleGroups(order); // 배달완료된 가게는 제외됨

            const groupsHtml = groups.map((group, groupIdx) => {
                const status = group.status;

                // 단계 인덱스 매핑 (0: 접수대기, 1: 조리중, 2: 조리완료, 3: 배달중/배달출발)
                let currentStep = 0;
                let badgeText = '주문 접수 대기중';
                let badgeClass = 'current-state-pill';

                if (status === '조리중') {
                    currentStep = 1;
                    badgeText = '맛있게 조리중 🔥';
                    badgeClass = 'current-state-pill cooking';
                } else if (status === '조리완료') {
                    currentStep = 2;
                    badgeText = '조리 완료 · 기사 호출 대기 ✅';
                    badgeClass = 'current-state-pill done';
                } else if (status === '배달중' || status === '배달출발') {
                    currentStep = 3;
                    badgeText = '배달기사 배정 완료 · 배달 출발 🛵';
                    badgeClass = 'current-state-pill delivery';
                }

                const stepsHtml = steps.map((step, idx) => {
                    let cls = 'step-box';
                    if (idx < currentStep) cls += ' passed';
                    if (idx === currentStep) cls += ' active';
                    return `
                        <div class="${cls}">
                            <div class="step-icon">${step.icon}</div>
                            <div class="step-label">${step.label}</div>
                        </div>
                    `;
                }).join('');

                const itemsHtml = group.items.map(item =>
                    `<li>• ${item.name} × ${item.quantity}개 (${(item.price * item.quantity).toLocaleString()}원)</li>`
                ).join('');

                const groupTotal = group.items.reduce((sum, item) => sum + item.price * item.quantity, 0);

                return `
                    <div class="store-group">
                        <div class="store-group-top">
                            <span class="store-group-title">🏪 ${escapeHtml(storeLabel(group.items, groupIdx))}</span>
                            <span class="${badgeClass}">${badgeText}</span>
                        </div>
                        <div class="progress-steps">
                            ${stepsHtml}
                        </div>
                        <div class="ordered-items-box">
                            <ul class="ordered-items-list">
                                ${itemsHtml}
                            </ul>
                            <div class="ordered-total-row">
                                <span>가게 결제 금액</span>
                                <span>${groupTotal.toLocaleString()}원</span>
                            </div>
                        </div>
                        ${status === '접수대기'
                            ? `<button class="cancel-order-btn" data-order="${order.id}" data-store="${group.key}">❌ 주문 취소</button>`
                            : ''}
                    </div>
                `;
            }).join('');

            // 이미 배달이 끝난 가게는 한 줄로만 안내
            const doneList = completedGroups(order);
            const doneHtml = doneList.length > 0
                ? `<div class="store-done-note">✅ 배달 완료된 가게: ${doneList.map((g, i) => escapeHtml(storeLabel(g.items, i))).join(', ')}</div>`
                : '';
            const cancelList = cancelledGroups(order);
            const cancelHtml = cancelList.length > 0
                ? `<div class="store-cancel-note">🚫 취소한 가게: ${cancelList.map((g, i) => escapeHtml(storeLabel(g.items, i))).join(', ')}</div>`
                : '';
            const storeCount = Object.keys(groupItemsByStore(order.items)).length;

            const card = document.createElement('div');
            card.className = 'status-card';
            card.innerHTML = `
                <div class="status-card-top">
                    <span class="order-time-text">🕒 주문 시간: ${order.createdAt || '방금 전'} · 🏪 ${storeCount}개 가게</span>
                </div>
                ${doneHtml}
                ${cancelHtml}
                ${groupsHtml}
            `;

            orderStatusList.appendChild(card);
        });
    }

    // 주문 취소: '접수대기' 상태일 때만 가능 (가게별로 취소)
    orderStatusList.addEventListener('click', async (e) => {
        const btn = e.target.closest('.cancel-order-btn');
        if (!btn || !db) return;

        const orderId = btn.dataset.order;
        const storeKey = btn.dataset.store;
        if (!confirm('이 가게의 주문을 취소할까요?')) return;

        btn.disabled = true;
        const orderRef = ref(db, `orders/${orderId}`);
        let applied = false;

        try {
            await runTransaction(orderRef, (order) => {
                applied = false;
                if (order === null) return order; // 서버 값으로 재시도
                if (!canCancel(order, storeKey)) return; // 이미 조리 시작 → 취소 불가
                applied = true;
                return { ...order, storeStatus: { ...(order.storeStatus || {}), [storeKey]: CANCELLED } };
            });

            if (!applied) {
                alert('이미 조리가 시작되어 취소할 수 없어요 😢');
                return;
            }

            // 모든 가게가 끝났다면 주문 자체를 정리
            const snap = await get(orderRef);
            if (snap.exists() && isOrderFullyDone(snap.val())) {
                await remove(orderRef);
            }
        } catch (err) {
            console.error('주문 취소 실패:', err);
            alert('주문 취소 중 오류가 발생했습니다. 다시 시도해 주세요.');
            btn.disabled = false;
        }
    });

    // 메뉴판(customer1.html)으로 이동
    menuBackBtn.addEventListener('click', () => {
        location.href = 'customer1.html';
    });

    // 홈(index.html)으로 이동
    homeBtn.addEventListener('click', () => {
        location.href = 'index.html';
    });
});
