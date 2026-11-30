import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, push, onValue, remove, update } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { getOrCreateOwnerId, getRatingSummary } from "./order-utils.js";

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

const CATEGORIES = ['한식', '중식', '양식', '일식', '패스트푸드', '분식', '디저트'];

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

document.addEventListener('DOMContentLoaded', () => {
    const submitBtn = document.getElementById('submitBtn');
    const categorySelect = document.getElementById('category');
    const menuNameInput = document.getElementById('menuName');
    const menuPriceInput = document.getElementById('menuPrice');
    const menuList = document.getElementById('menuList');
    const menuCount = document.getElementById('menuCount');
    const backBtn = document.getElementById('backBtn');
    const orderManageBtn = document.getElementById('orderManageBtn');

    const ownerId = getOrCreateOwnerId();
    let myMenuKeys = JSON.parse(localStorage.getItem('myWawaMenuKeys')) || [];
    let allMenusData = {};
    let editingKey = null; // 현재 수정 중인 메뉴 key

    if (menuRef) {
        onValue(menuRef, (snapshot) => {
            const data = snapshot.val();
            allMenusData = data || {};
            renderMyMenus(allMenusData);
        }, (error) => {
            console.error("데이터 읽기 실패:", error);
            menuList.innerHTML = '<li class="empty-item" style="color: #ff6b6b;">메뉴를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</li>';
            menuCount.textContent = '0개';
        });
    } else {
        menuList.innerHTML = '<li class="empty-item" style="color: #ff6b6b;">메뉴를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</li>';
    }

    // 메뉴 등록 버튼 클릭 이벤트
    submitBtn.addEventListener('click', () => {
        const category = categorySelect.value;
        const name = menuNameInput.value.trim();
        const priceRaw = menuPriceInput.value;

        if (!category || category === "카테고리를 선택해주세요") {
            alert('음식 카테고리를 선택해주세요!');
            categorySelect.focus();
            return;
        }
        if (!name) {
            alert('음식 이름을 입력해주세요!');
            menuNameInput.focus();
            return;
        }
        if (!priceRaw || priceRaw <= 0) {
            alert('올바른 가격을 입력해주세요!');
            menuPriceInput.focus();
            return;
        }

        const price = Number(priceRaw).toLocaleString();

        // 파이어베이스에 메뉴 등록 (soldOut: 품절 여부)
        const newMenuRef = push(menuRef, { category, name, price, ownerId, soldOut: false });

        // 내 기기 저장소에 키 저장
        myMenuKeys.push(newMenuRef.key);
        localStorage.setItem('myWawaMenuKeys', JSON.stringify(myMenuKeys));

        // 입력창 초기화
        categorySelect.selectedIndex = 0;
        menuNameInput.value = '';
        menuPriceInput.value = '';
        categorySelect.focus();

        renderMyMenus(allMenusData);
    });

    // 주인 화면: 내가 등록한 메뉴만 필터링해서 보여주기
    function renderMyMenus(data) {
        menuList.innerHTML = '';

        const validKeys = myMenuKeys.filter(key => data && data[key]);

        if (validKeys.length === 0) {
            menuList.innerHTML = '<li class="empty-item">등록된 메뉴가 없습니다</li>';
            menuCount.textContent = '0개';
            return;
        }

        validKeys.forEach((key) => {
            const menu = data[key];
            if (!menu) return;
            const li = document.createElement('li');
            li.dataset.key = key;

            if (key === editingKey) {
                // ✏️ 수정 모드
                li.className = 'editing';
                const priceNum = Number(String(menu.price).replace(/,/g, ''));
                li.innerHTML = `
                    <div class="edit-fields">
                        <select class="edit-category">
                            ${CATEGORIES.map(c => `<option value="${c}" ${c === menu.category ? 'selected' : ''}>${c}</option>`).join('')}
                        </select>
                        <input type="text" class="edit-name" value="${escapeHtml(menu.name)}" placeholder="음식 이름">
                        <input type="number" class="edit-price" value="${priceNum}" placeholder="가격">
                    </div>
                    <div class="menu-actions">
                        <button class="menu-btn save-edit-btn">저장</button>
                        <button class="menu-btn cancel-edit-btn">취소</button>
                    </div>
                `;
            } else {
                // 일반 모드
                const { avg, count } = getRatingSummary(menu);
                const ratingHtml = count > 0
                    ? `<span class="menu-rating">⭐ ${avg.toFixed(1)} (${count})</span>`
                    : '';
                const soldOutTag = menu.soldOut ? '<span class="soldout-tag">품절</span>' : '';
                if (menu.soldOut) li.classList.add('is-soldout');

                li.innerHTML = `
                    <span class="menu-title"><b>[${escapeHtml(menu.category)}]</b> ${escapeHtml(menu.name)} ${soldOutTag} ${ratingHtml}</span>
                    <div class="menu-actions">
                        <span class="menu-price">${menu.price}원</span>
                        <button class="menu-btn soldout-btn">${menu.soldOut ? '판매 재개' : '품절 처리'}</button>
                        <button class="menu-btn edit-menu-btn">수정</button>
                        <button class="menu-btn delete-menu-btn">삭제</button>
                    </div>
                `;
            }
            menuList.appendChild(li);
        });

        menuCount.textContent = `${validKeys.length}개`;
    }

    // 목록 버튼 (품절 / 수정 / 저장 / 취소 / 삭제)
    menuList.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        const li = btn.closest('li');
        const key = li && li.dataset.key;
        if (!key || !menuRef) return;

        if (btn.classList.contains('delete-menu-btn')) {
            remove(ref(db, `menus/${key}`));
            myMenuKeys = myMenuKeys.filter(k => k !== key);
            localStorage.setItem('myWawaMenuKeys', JSON.stringify(myMenuKeys));
            renderMyMenus(allMenusData);
        } else if (btn.classList.contains('soldout-btn')) {
            const menu = allMenusData[key];
            update(ref(db, `menus/${key}`), { soldOut: !(menu && menu.soldOut) });
        } else if (btn.classList.contains('edit-menu-btn')) {
            editingKey = key;
            renderMyMenus(allMenusData);
        } else if (btn.classList.contains('cancel-edit-btn')) {
            editingKey = null;
            renderMyMenus(allMenusData);
        } else if (btn.classList.contains('save-edit-btn')) {
            const category = li.querySelector('.edit-category').value;
            const name = li.querySelector('.edit-name').value.trim();
            const priceRaw = li.querySelector('.edit-price').value;

            if (!name) {
                alert('음식 이름을 입력해주세요!');
                return;
            }
            if (!priceRaw || Number(priceRaw) <= 0) {
                alert('올바른 가격을 입력해주세요!');
                return;
            }

            // 별점(ratings), 품절 여부 등 다른 값은 그대로 유지
            update(ref(db, `menus/${key}`), {
                category,
                name,
                price: Number(priceRaw).toLocaleString()
            });
            editingKey = null;
        }
    });

    // 주문접수 관리 페이지(owner2.html)로 이동
    if (orderManageBtn) {
        orderManageBtn.addEventListener('click', () => {
            location.href = 'owner2.html';
        });
    }

    // 처음으로 버튼
    backBtn.addEventListener('click', () => {
        location.href = 'index.html';
    });
});
