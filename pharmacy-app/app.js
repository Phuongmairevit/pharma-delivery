// ============ CONFIG ============
// Auto-detect API URL (localhost for dev, same origin for production)
const API_URL = window.location.hostname === 'localhost'
  ? 'http://localhost:3001/api'
  : window.location.origin + '/api';
const REFRESH_INTERVAL = 30000; // 30 giây refresh đơn hàng mới

// ============ STATE ============
let currentUser = null;
let authToken = null;
let isOpen = true;
let refreshTimer = null;

// ============ DOM ELEMENTS ============
const $ = id => document.getElementById(id);

// Screens
const loadingScreen = $('loading');
const loginScreen = $('login-screen');
const registerScreen = $('register-screen');
const mainApp = $('main-app');

// Forms
const loginForm = $('login-form');
const registerForm = $('register-form');

// Modal
const orderModal = $('order-modal');

// ============ UTILITY FUNCTIONS ============

function showToast(message, type = 'info') {
  const toast = $('toast');
  toast.textContent = message;
  toast.className = `toast ${type}`;
  toast.classList.remove('hidden');

  setTimeout(() => {
    toast.classList.add('hidden');
  }, 3000);
}

function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatDistance(km) {
  if (km < 1) {
    return `${Math.round(km * 1000)}m`;
  }
  return `${km.toFixed(1)}km`;
}

function formatPrice(price) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price);
}

function getStatusText(status) {
  const statusMap = {
    'pending': 'Chờ nhận',
    'accepted': 'Đã nhận',
    'delivering': 'Đang giao',
    'delivered': 'Đã giao',
    'cancelled': 'Đã hủy'
  };
  return statusMap[status] || status;
}

function playNotificationSound() {
  try {
    const audio = $('notification-sound');
    audio.currentTime = 0;
    audio.play();
  } catch (e) {
    // Ignore audio errors
  }
}

// ============ API FUNCTIONS ============

async function apiCall(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(authToken && { 'Authorization': `Bearer ${authToken}` })
  };

  try {
    const response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: { ...headers, ...options.headers }
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Có lỗi xảy ra');
    }

    return data;
  } catch (error) {
    if (error.message.includes('Failed to fetch')) {
      throw new Error('Không thể kết nối server');
    }
    throw error;
  }
}

// ============ LOCATION FUNCTIONS ============

function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Trình duyệt không hỗ trợ định vị'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      position => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude
        });
      },
      error => {
        reject(new Error('Không thể lấy vị trí'));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

// ============ AUTH FUNCTIONS ============

function saveAuth(token, user) {
  authToken = token;
  currentUser = user;
  localStorage.setItem('pharmacy_token', token);
  localStorage.setItem('pharmacy_user', JSON.stringify(user));
}

function loadAuth() {
  authToken = localStorage.getItem('pharmacy_token');
  const userStr = localStorage.getItem('pharmacy_user');
  if (userStr) {
    currentUser = JSON.parse(userStr);
  }
  return !!authToken;
}

function clearAuth() {
  authToken = null;
  currentUser = null;
  localStorage.removeItem('pharmacy_token');
  localStorage.removeItem('pharmacy_user');
}

// ============ UI FUNCTIONS ============

function showScreen(screen) {
  [loadingScreen, loginScreen, registerScreen].forEach(s => s.classList.add('hidden'));
  mainApp.classList.add('hidden');
  screen.classList.remove('hidden');
}

function showMainApp() {
  [loadingScreen, loginScreen, registerScreen].forEach(s => s.classList.add('hidden'));
  mainApp.classList.remove('hidden');
  $('pharmacy-name').textContent = currentUser.name;

  // Load data
  loadAllOrders();

  // Start auto-refresh
  startAutoRefresh();
}

function switchTab(tabName) {
  // Update nav
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  // Update panels
  document.querySelectorAll('.tab-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === `tab-${tabName}`);
  });
}

function updateToggleButton() {
  const btn = $('toggle-open-btn');
  const icon = btn.querySelector('.toggle-icon');
  const text = btn.querySelector('.toggle-text');

  if (isOpen) {
    btn.classList.add('active');
    icon.textContent = '🟢';
    text.textContent = 'Đang mở';
  } else {
    btn.classList.remove('active');
    icon.textContent = '🔴';
    text.textContent = 'Đã đóng';
  }
}

function showModal(content) {
  $('modal-body').innerHTML = content;
  orderModal.classList.remove('hidden');
}

function hideModal() {
  orderModal.classList.add('hidden');
}

// ============ DATA LOADING ============

let previousPendingCount = 0;

async function loadPendingOrders() {
  const listDiv = $('pending-orders-list');

  try {
    const data = await apiCall('/pharmacy/pending-orders');
    const orders = data.orders;

    // Update stats
    $('stat-pending').textContent = orders.length;

    // Update badge
    const badge = $('badge-pending');
    badge.textContent = orders.length > 0 ? orders.length : '';

    // Notify if new orders
    if (orders.length > previousPendingCount && previousPendingCount !== 0) {
      playNotificationSound();
      showToast('🆕 Có đơn hàng mới!', 'success');
    }
    previousPendingCount = orders.length;

    if (orders.length === 0) {
      listDiv.innerHTML = '<p class="empty-text">Không có đơn hàng mới trong bán kính 5km</p>';
      return;
    }

    listDiv.innerHTML = orders.map(order => `
      <div class="order-card ${order.distance < 1 ? 'urgent' : ''}">
        <div class="order-header">
          <div>
            <div class="order-id">Đơn #${order.id}</div>
            <div class="order-time">📅 ${formatDate(order.created_at)}</div>
          </div>
          <span class="order-distance">📏 ${formatDistance(order.distance)}</span>
        </div>

        <div class="order-customer">
          <h4>👤 ${order.patient_name}</h4>
          <p>📞 ${order.patient_phone}</p>
          <p>📍 ${order.patient_address}</p>
        </div>

        <div class="order-medicines">${order.medicine_list}</div>

        ${order.note ? `<div class="order-note">${order.note}</div>` : ''}

        <div class="order-price-input">
          <input type="number" id="price-${order.id}" placeholder="Nhập giá tiền (VNĐ)">
          <span>đ</span>
        </div>

        <div class="order-actions">
          <button class="btn btn-success btn-small" onclick="acceptOrder(${order.id})">
            ✅ Nhận đơn
          </button>
          <button class="btn btn-secondary btn-small" onclick="openMaps(${order.patient_lat}, ${order.patient_lng})">
            🗺️ Chỉ đường
          </button>
        </div>
      </div>
    `).join('');

  } catch (error) {
    listDiv.innerHTML = `<p class="empty-text">❌ ${error.message}</p>`;
  }
}

async function loadMyOrders() {
  try {
    const data = await apiCall('/pharmacy/my-orders');
    const orders = data.orders;

    // Split into active and history
    const activeOrders = orders.filter(o => ['accepted', 'delivering'].includes(o.status));
    const historyOrders = orders.filter(o => ['delivered', 'cancelled'].includes(o.status));

    // Count today's delivered
    const today = new Date().toDateString();
    const todayDelivered = orders.filter(o =>
      o.status === 'delivered' &&
      new Date(o.delivered_at).toDateString() === today
    ).length;

    // Update stats
    $('stat-active').textContent = activeOrders.length;
    $('stat-today').textContent = todayDelivered;

    // Update badge
    const badge = $('badge-active');
    badge.textContent = activeOrders.length > 0 ? activeOrders.length : '';

    // Render active orders
    renderOrders('active-orders-list', activeOrders, true);

    // Render history
    renderOrders('history-orders-list', historyOrders.slice(0, 20), false);

  } catch (error) {
    console.error('Load orders error:', error);
  }
}

function renderOrders(listId, orders, showActions) {
  const listDiv = $(listId);

  if (orders.length === 0) {
    listDiv.innerHTML = '<p class="empty-text">Không có đơn hàng</p>';
    return;
  }

  listDiv.innerHTML = orders.map(order => `
    <div class="order-card">
      <div class="order-header">
        <div>
          <div class="order-id">Đơn #${order.id}</div>
          <div class="order-time">📅 ${formatDate(order.created_at)}</div>
        </div>
        <span class="order-status status-${order.status}">${getStatusText(order.status)}</span>
      </div>

      <div class="order-customer">
        <h4>👤 ${order.patient_name}</h4>
        <p>📞 ${order.patient_phone}</p>
        <p>📍 ${order.patient_address}</p>
      </div>

      <div class="order-medicines">${order.medicine_list}</div>

      ${order.note ? `<div class="order-note">${order.note}</div>` : ''}

      ${order.total_price ? `<div style="font-size:18px;font-weight:700;color:var(--primary);margin-bottom:12px;">${formatPrice(order.total_price)}</div>` : ''}

      ${showActions ? `
        <div class="order-actions">
          ${order.status === 'accepted' ? `
            <button class="btn btn-warning btn-small" onclick="updateOrderStatus(${order.id}, 'delivering')">
              🚚 Bắt đầu giao
            </button>
          ` : ''}
          ${order.status === 'delivering' ? `
            <button class="btn btn-success btn-small" onclick="updateOrderStatus(${order.id}, 'delivered')">
              ✅ Đã giao xong
            </button>
          ` : ''}
          <button class="btn btn-secondary btn-small" onclick="openMaps(${order.patient_lat}, ${order.patient_lng})">
            🗺️ Chỉ đường
          </button>
          ${order.status !== 'delivered' ? `
            <button class="btn btn-danger btn-small" onclick="updateOrderStatus(${order.id}, 'cancelled')">
              ❌ Hủy
            </button>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `).join('');
}

async function loadAllOrders() {
  await Promise.all([loadPendingOrders(), loadMyOrders()]);
}

function startAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(loadPendingOrders, REFRESH_INTERVAL);
}

function stopAutoRefresh() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

// ============ ORDER ACTIONS ============

async function acceptOrder(orderId) {
  const priceInput = $(`price-${orderId}`);
  const price = parseFloat(priceInput?.value) || 0;

  try {
    await apiCall(`/pharmacy/accept-order/${orderId}`, {
      method: 'POST',
      body: JSON.stringify({ totalPrice: price })
    });

    showToast('Đã nhận đơn hàng!', 'success');
    loadAllOrders();
    switchTab('active');

  } catch (error) {
    showToast(error.message, 'error');
  }
}

async function updateOrderStatus(orderId, status) {
  const statusText = {
    'delivering': 'bắt đầu giao hàng',
    'delivered': 'hoàn thành đơn hàng',
    'cancelled': 'hủy đơn hàng'
  };

  if (!confirm(`Bạn có chắc muốn ${statusText[status]}?`)) {
    return;
  }

  try {
    await apiCall(`/pharmacy/update-order/${orderId}`, {
      method: 'POST',
      body: JSON.stringify({ status })
    });

    showToast('Cập nhật thành công!', 'success');
    loadAllOrders();

  } catch (error) {
    showToast(error.message, 'error');
  }
}

function openMaps(lat, lng) {
  // Open in Google Maps
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  window.open(url, '_blank');
}

// ============ EVENT HANDLERS ============

// Auth events
$('show-register').addEventListener('click', e => {
  e.preventDefault();
  showScreen(registerScreen);
});

$('show-login').addEventListener('click', e => {
  e.preventDefault();
  showScreen(loginScreen);
});

loginForm.addEventListener('submit', async e => {
  e.preventDefault();

  const phone = $('login-phone').value.trim();
  const password = $('login-password').value;

  try {
    const data = await apiCall('/pharmacy/login', {
      method: 'POST',
      body: JSON.stringify({ phone, password })
    });

    saveAuth(data.token, data.user);
    showToast('Đăng nhập thành công!', 'success');
    showMainApp();

  } catch (error) {
    showToast(error.message, 'error');
  }
});

registerForm.addEventListener('submit', async e => {
  e.preventDefault();

  const name = $('register-name').value.trim();
  const phone = $('register-phone').value.trim();
  const password = $('register-password').value;
  const address = $('register-address').value.trim();
  const lat = parseFloat($('register-lat').value);
  const lng = parseFloat($('register-lng').value);

  if (!lat || !lng) {
    showToast('Vui lòng nhập tọa độ nhà thuốc', 'error');
    return;
  }

  try {
    const data = await apiCall('/pharmacy/register', {
      method: 'POST',
      body: JSON.stringify({ name, phone, password, address, lat, lng })
    });

    saveAuth(data.token, data.user);
    showToast('Đăng ký thành công!', 'success');
    showMainApp();

  } catch (error) {
    showToast(error.message, 'error');
  }
});

$('get-coords-btn').addEventListener('click', async () => {
  const btn = $('get-coords-btn');
  btn.disabled = true;
  btn.textContent = '⏳ Đang lấy...';

  try {
    const pos = await getCurrentPosition();
    $('register-lat').value = pos.lat;
    $('register-lng').value = pos.lng;
    showToast('Đã lấy vị trí!', 'success');
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '📍 Lấy vị trí hiện tại';
  }
});

$('logout-btn').addEventListener('click', () => {
  stopAutoRefresh();
  clearAuth();
  showScreen(loginScreen);
  showToast('Đã đăng xuất');
});

// Toggle open/close
$('toggle-open-btn').addEventListener('click', async () => {
  try {
    const newState = !isOpen;
    await apiCall('/pharmacy/toggle-open', {
      method: 'POST',
      body: JSON.stringify({ isOpen: newState })
    });

    isOpen = newState;
    updateToggleButton();
    showToast(isOpen ? 'Nhà thuốc đã mở cửa' : 'Nhà thuốc đã đóng cửa');

  } catch (error) {
    showToast(error.message, 'error');
  }
});

// Navigation
document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Modal
$('close-modal').addEventListener('click', hideModal);
document.querySelector('.modal-backdrop')?.addEventListener('click', hideModal);

// Refresh buttons
$('refresh-pending').addEventListener('click', loadPendingOrders);
$('refresh-active').addEventListener('click', loadMyOrders);
$('refresh-history').addEventListener('click', loadMyOrders);

// ============ INIT ============

async function init() {
  if (loadAuth()) {
    try {
      await apiCall('/pharmacy/my-orders');
      showMainApp();
    } catch (error) {
      clearAuth();
      showScreen(loginScreen);
    }
  } else {
    showScreen(loginScreen);
  }
}

// Start app
init();
