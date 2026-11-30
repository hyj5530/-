// DOM 요소 가져오기
const ownerBtn = document.getElementById('ownerBtn');
const customerBtn = document.getElementById('customerBtn');

// 가게 주인 버튼 클릭 이벤트
ownerBtn.addEventListener('click', function() {
    location.href = 'owner1.html';
});

// 손님 버튼 클릭 이벤트
customerBtn.addEventListener('click', function() {
    location.href = 'customer1.html';
});
