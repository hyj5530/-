import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, onValue, push, set } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { getOrCreateCustomerId, getRatingSummary, sanitizeCart } from "./order-utils.js";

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

let db, menuRef;
try {
    const app = initializeApp(firebaseConfig);
    db = getDatabase(app);
    menuRef = ref(db, 'menus');
} catch (e) {
    console.error("Firebase 초기화 오류:", e);
}

const CART_KEY = 'myWawaCart';
const ORDERED_MENUS_KEY = 'myWawaOrderedMenus';

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function loadJson(key, fallback) {
    try {
        const v = JSON.parse(localStorage.getItem(key));
        return v === null || v === undefined ? fallback : v;
    } catch (e) {
        return fallback;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const categoryBtnGrid = document.getElementById('categoryBtnGrid');
    const menuGrid = document.getElementById('menuGrid');
    const currentCategoryTitle = document.getElementById('currentCategoryTitle');
    const cartList = document.getElementById('cartList');
    const totalPriceEl = document.getElementById('totalPrice');
    const cartBadge = document.getElementById('cartBadge');
    const orderBtn = document.getElementById('orderBtn');
    const orderStatusBtn = document.getElementById('orderStatusBtn');
    const backBtn = document.getElementById('backBtn');

    const customerId = getOrCreateCustomerId();

    let menus = [];
    let menusLoaded = false;
    let cart = sanitizeCart(loadJson(CART_KEY, [])); // 🛒 새로고침해도 유지
    let orderedMenus = new Set(loadJson(ORDERED_MENUS_KEY, [])); // 주문해 본 메뉴 (별점 가능)
    let selectedCategory = null;
    let isMenuLoadError = false;

    const parsePrice = (p) => Number(String(p).replace(/,/g, ''));
    const findMenu = (id) => menus.find((m) => m.id === id);
    const isSoldOut = (id) => {
        const m = findMenu(id);
        return !!(m && m.soldOut);
    };

    renderCart();

    if (menuRef) {
        onValue(menuRef, (snapshot) => {
            isMenuLoadError = false;
            const data = snapshot.val();
            menus = data ? Object.keys(data).map(key => ({ id: key, ...data[key] })) : [];
            menusLoaded = true;

            reconcileCart();
            renderCart();

            if (selectedCategory) {
                renderMenus();
            }
        }, (error) => {
            console.error("메뉴 조회 실패:", error);
            isMenuLoadError = true;
            menuGrid.innerHTML = `<div class="no-menu" style="color: #ff6b6b;">메뉴를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div>`;
        });
    } else {
        isMenuLoadError = true;
        menuGrid.innerHTML = `<div class="no-menu" style="color: #ff6b6b;">메뉴를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div>`;
    }

    // 저장돼 있던 장바구니를 최신 메뉴 정보와 맞춤 (삭제된 메뉴 제거, 이름/가격 갱신)
    function reconcileCart() {
        cart = cart
            .filter((item) => findMenu(item.id))
            .map((item) => {
                const m = findMenu(item.id);
                return { ...item, name: m.name, price: parsePrice(m.price), ownerId: m.ownerId || 'legacy', storeName: m.storeName || '' };
            });
    }

    categoryBtnGrid.addEventListener('click', (e) => {
        if (!e.target.classList.contains('cat-select-btn')) return;

        document.querySelectorAll('.cat-select-btn').forEach(btn => btn.classList.remove('active'));
        e.target.classList.add('active');

        selectedCategory = e.target.dataset.category;
        currentCategoryTitle.textContent = selectedCategory === '전체'
            ? '🍽️ 전체 메뉴판'
            : `🍽️ [${selectedCategory}] 메뉴판`;

        renderMenus();
    });

    function renderMenus() {
        menuGrid.innerHTML = '';

        if (isMenuLoadError) {
            menuGrid.innerHTML = `<div class="no-menu" style="color: #ff6b6b;">메뉴를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div>`;
            return;
        }

        if (!selectedCategory) {
            menuGrid.innerHTML = `<div class="no-menu">위에서 카테고리를 선택해 주세요! 🐾</div>`;
            return;
        }

        const filteredMenus = selectedCategory === '전체'
            ? menus
            : menus.filter(menu => menu.category === selectedCategory);

        if (filteredMenus.length === 0) {
            menuGrid.innerHTML = `<div class="no-menu">등록된 메뉴가 없습니다</div>`;
            return;
        }

        filteredMenus.forEach((menu) => {
            const sold = !!menu.soldOut;
            const { avg, count } = getRatingSummary(menu);
            const ratingText = count > 0 ? `⭐ ${avg.toFixed(1)} (${count})` : '아직 별점이 없어요';

            // 주문해 본 메뉴만 별점 남기기 가능
            let myStarsHtml = '';
            if (orderedMenus.has(menu.id)) {
                const myScore = Number((menu.ratings || {})[customerId]) || 0;
                const stars = [1, 2, 3, 4, 5].map((n) =>
                    `<span class="star ${n <= myScore ? 'on' : ''}" data-id="${menu.id}" data-score="${n}">★</span>`
                ).join('');
                myStarsHtml = `<div class="my-stars"><span class="my-stars-label">내 별점</span>${stars}</div>`;
            }

            const card = document.createElement('div');
            card.className = 'menu-card' + (sold ? ' soldout' : '');
            card.innerHTML = `
                <div class="card-name">${escapeHtml(menu.name)} ${sold ? '<span class="soldout-badge">품절</span>' : ''}</div>
                ${menu.storeName ? `<div class="card-store">🏪 ${escapeHtml(menu.storeName)}</div>` : ''}
                <div class="card-price">${menu.price}원</div>
                <div class="card-rating">${ratingText}</div>
                ${myStarsHtml}
                <button class="add-cart-btn" data-id="${menu.id}" ${sold ? 'disabled' : ''}>${sold ? '품절' : '담기'}</button>
            `;
            menuGrid.appendChild(card);
        });
    }

    menuGrid.addEventListener('click', (e) => {
        // ⭐ 별점 남기기
        if (e.target.classList.contains('star')) {
            const id = e.target.dataset.id;
            const score = Number(e.target.dataset.score);
            if (db && id && score >= 1 && score <= 5) {
                set(ref(db, `menus/${id}/ratings/${customerId}`), score)
                    .catch((err) => console.error('별점 저장 실패:', err));
            }
            return;
        }

        if (!e.target.classList.contains('add-cart-btn') || e.target.disabled) return;
        addToCart(e.target.dataset.id);
    });

    function addToCart(id) {
        const menu = findMenu(id);
        if (!menu) return;
        if (menu.soldOut) {
            alert('품절된 메뉴입니다 😢');
            return;
        }

        const existingItem = cart.find(item => item.id === id);
        if (existingItem) {
            existingItem.quantity += 1;
        } else {
            cart.push({
                id,
                name: menu.name,
                price: parsePrice(menu.price),
                ownerId: menu.ownerId || 'legacy',
                storeName: menu.storeName || '',
                quantity: 1
            });
        }
        renderCart();
    }

    cartList.addEventListener('click', (e) => {
        const index = e.target.dataset.index;
        if (index === undefined) return;

        if (e.target.classList.contains('plus-btn')) {
            cart[index].quantity += 1;
        } else if (e.target.classList.contains('minus-btn')) {
            cart[index].quantity -= 1;
            if (cart[index].quantity <= 0) {
                cart.splice(index, 1);
            }
        } else if (e.target.classList.contains('delete-item-btn')) {
            cart.splice(index, 1);
        }
        renderCart();
    });

    function renderCart() {
        // 변경될 때마다 저장
        try {
            localStorage.setItem(CART_KEY, JSON.stringify(cart));
        } catch (e) {
            console.error('장바구니 저장 실패:', e);
        }

        cartList.innerHTML = '';

        if (cart.length === 0) {
            cartList.innerHTML = `<li class="empty-cart">장바구니가 비어 있습니다.</li>`;
            totalPriceEl.textContent = '0원';
            cartBadge.textContent = '0';
            return;
        }

        let totalPrice = 0;
        let totalCount = 0;

        cart.forEach((item, index) => {
            const itemTotal = item.price * item.quantity;
            totalPrice += itemTotal;
            totalCount += item.quantity;
            const sold = isSoldOut(item.id);

            const li = document.createElement('li');
            li.className = 'cart-item' + (sold ? ' soldout' : '');
            li.innerHTML = `
                <div class="cart-item-info">
                    <span class="cart-item-name">${escapeHtml(item.name)}${item.storeName ? ` <small class="cart-store">· ${escapeHtml(item.storeName)}</small>` : ''} ${sold ? '<span class="soldout-badge">품절</span>' : ''}</span>
                    <span class="cart-item-price">${itemTotal.toLocaleString()}원 (${item.quantity}개)</span>
                </div>
                <div class="cart-item-controls">
                    <button class="plus-btn" data-index="${index}">+</button>
                    <button class="minus-btn" data-index="${index}">-</button>
                    <button class="delete-item-btn" data-index="${index}">✕</button>
                </div>
            `;
            cartList.appendChild(li);
        });

        totalPriceEl.textContent = `${totalPrice.toLocaleString()}원`;
        cartBadge.textContent = totalCount;
    }

    // 주문하기 클릭 -> 확인 후 customer2.html로 이동
    orderBtn.addEventListener('click', () => {
        if (cart.length === 0) {
            alert('장바구니에 담긴 메뉴가 없습니다!');
            return;
        }

        // 품절 메뉴가 담겨 있으면 주문 막기
        const soldOutItems = cart.filter((item) => isSoldOut(item.id));
        if (soldOutItems.length > 0) {
            alert(`품절된 메뉴가 있어요: ${soldOutItems.map((i) => i.name).join(', ')}\n장바구니에서 빼고 다시 주문해 주세요.`);
            return;
        }

        if (db) {
            const ordersRef = ref(db, 'orders');
            const totalPrice = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
            const createdAt = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });

            // 가게별 상태를 따로 저장 (한 가게의 처리가 다른 가게에 영향을 주지 않도록)
            const storeStatus = {};
            cart.forEach((item) => { storeStatus[item.ownerId || 'legacy'] = '접수대기'; });
            const orderData = {
                items: cart,
                totalPrice,
                storeStatus,
                createdAt
            };

            const newOrderRef = push(ordersRef, orderData);
            newOrderRef
                .then(() => {
                    // customer2 화면에서 내 주문 내역과 실시간 상태를 추적하기 위해 로컬에 저장
                    const myOrders = JSON.parse(localStorage.getItem('myWawaOrders')) || [];
                    myOrders.push({
                        id: newOrderRef.key,
                        ...orderData
                    });
                    localStorage.setItem('myWawaOrders', JSON.stringify(myOrders));

                    // 주문한 메뉴는 이제 별점을 남길 수 있음
                    cart.forEach((item) => orderedMenus.add(item.id));
                    localStorage.setItem(ORDERED_MENUS_KEY, JSON.stringify([...orderedMenus]));

                    alert('성공적으로 주문이 완료되었습니다! 🐾 맛있게 준비해 드릴게요.');
                    cart = [];
                    renderCart();
                    location.href = 'customer2.html';
                })
                .catch((error) => {
                    console.error("주문 실패:", error);
                    alert("주문 전송 중 오류가 발생했습니다.");
                });
        } else {
            alert("데이터베이스 연결에 실패했습니다. 잠시 후 다시 시도해 주세요.");
        }
    });

    // 주문현황확인 버튼 클릭 -> customer2.html로 이동
    if (orderStatusBtn) {
        orderStatusBtn.addEventListener('click', () => {
            location.href = 'customer2.html';
        });
    }

    backBtn.addEventListener('click', () => {
        location.href = 'index.html';
    });
});
