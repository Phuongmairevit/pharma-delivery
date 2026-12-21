// ============ CONFIG ============
// Auto-detect API URL (localhost for dev, same origin for production)
const API_URL = window.location.hostname === 'localhost'
  ? 'http://localhost:3001/api'
  : window.location.origin + '/api';
const OLLAMA_URL = 'http://localhost:11434/api/generate'; // Ollama local AI (chỉ hoạt động trên máy local)
const AI_MODEL = 'llama3.2'; // Có thể đổi sang model khác: mistral, phi3, etc.

// ============ STATE ============
let currentUser = null;
let authToken = null;
let currentPosition = null;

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
const orderForm = $('order-form');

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
    year: 'numeric',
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
    'pending': 'Chờ xác nhận',
    'accepted': 'Đã nhận đơn',
    'delivering': 'Đang giao',
    'delivered': 'Đã giao',
    'cancelled': 'Đã hủy'
  };
  return statusMap[status] || status;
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
      throw new Error('Không thể kết nối server. Vui lòng kiểm tra server đang chạy.');
    }
    throw error;
  }
}

// ============ AI CHAT FUNCTIONS ============

async function sendToAI(message) {
  const systemPrompt = `Bạn là trợ lý tư vấn thuốc tại Việt Nam. Nhiệm vụ:
1. Lắng nghe triệu chứng của người dùng
2. Gợi ý các loại thuốc phổ biến, an toàn, không kê đơn phù hợp
3. Luôn nhắc nhở: "Đây chỉ là gợi ý tham khảo, vui lòng hỏi ý kiến dược sĩ hoặc bác sĩ trước khi dùng"
4. Nếu triệu chứng nghiêm trọng, khuyên đi khám bác sĩ ngay
5. Trả lời ngắn gọn, dễ hiểu, bằng tiếng Việt
6. KHÔNG tư vấn thuốc kê đơn, thuốc kiểm soát đặc biệt
7. Có thể gợi ý: thuốc hạ sốt (Paracetamol), thuốc cảm cúm (Decolgen, Tiffy), vitamin, thuốc dạ dày (Gastropulgite), thuốc ho (Prospan), thuốc dị ứng (Loratadin), thuốc bôi ngoài da...`;

  try {
    const response = await fetch(OLLAMA_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: AI_MODEL,
        prompt: `${systemPrompt}\n\nNgười dùng hỏi: ${message}\n\nTrả lời:`,
        stream: false,
        options: {
          temperature: 0.7,
          num_predict: 500
        }
      })
    });

    if (!response.ok) {
      throw new Error('Không thể kết nối AI');
    }

    const data = await response.json();
    return data.response;
  } catch (error) {
    console.error('AI Error:', error);
    // Fallback response khi không có Ollama
    return `⚠️ Không thể kết nối AI local (Ollama).

Để sử dụng tính năng tư vấn AI:
1. Cài đặt Ollama: https://ollama.ai
2. Chạy lệnh: ollama pull ${AI_MODEL}
3. Khởi động Ollama

Hiện tại bạn vẫn có thể đặt thuốc trực tiếp bên dưới!`;
  }
}

function addAIMessage(text, isUser = false) {
  const messagesDiv = $('ai-messages');
  const messageDiv = document.createElement('div');
  messageDiv.className = `ai-message ${isUser ? 'user' : 'bot'}`;
  messageDiv.innerHTML = `<p>${text.replace(/\n/g, '<br>')}</p>`;
  messagesDiv.appendChild(messageDiv);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function showTypingIndicator() {
  const messagesDiv = $('ai-messages');
  const typingDiv = document.createElement('div');
  typingDiv.id = 'typing-indicator';
  typingDiv.className = 'ai-message bot';
  typingDiv.innerHTML = '<div class="typing-indicator"><span></span><span></span><span></span></div>';
  messagesDiv.appendChild(typingDiv);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

function removeTypingIndicator() {
  const typingDiv = $('typing-indicator');
  if (typingDiv) typingDiv.remove();
}

async function handleAIChat() {
  const input = $('ai-input');
  const message = input.value.trim();

  if (!message) return;

  // Show user message
  addAIMessage(message, true);
  input.value = '';

  // Show typing indicator
  showTypingIndicator();

  // Get AI response
  const response = await sendToAI(message);

  // Remove typing and show response
  removeTypingIndicator();
  addAIMessage(response);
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
        currentPosition = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };
        resolve(currentPosition);
      },
      error => {
        let message = 'Không thể lấy vị trí';
        if (error.code === 1) message = 'Bạn đã từ chối quyền truy cập vị trí';
        if (error.code === 2) message = 'Không thể xác định vị trí';
        if (error.code === 3) message = 'Hết thời gian chờ lấy vị trí';
        reject(new Error(message));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

async function getAddressFromCoords(lat, lng) {
  try {
    // Dùng Nominatim (OpenStreetMap) - miễn phí
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
      { headers: { 'Accept-Language': 'vi' } }
    );
    const data = await response.json();
    return data.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  } catch (error) {
    return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  }
}

// ============ AUTH FUNCTIONS ============

function saveAuth(token, user) {
  authToken = token;
  currentUser = user;
  localStorage.setItem('pharma_token', token);
  localStorage.setItem('pharma_user', JSON.stringify(user));
}

function loadAuth() {
  authToken = localStorage.getItem('pharma_token');
  const userStr = localStorage.getItem('pharma_user');
  if (userStr) {
    currentUser = JSON.parse(userStr);
  }
  return !!authToken;
}

function clearAuth() {
  authToken = null;
  currentUser = null;
  localStorage.removeItem('pharma_token');
  localStorage.removeItem('pharma_user');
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
  $('user-greeting').textContent = `Xin chào, ${currentUser.name}!`;

  // Load data
  loadNearbyPharmacies();
  loadOrders();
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

  // Refresh data if needed
  if (tabName === 'orders') {
    loadOrders();
  }
}

// ============ DATA LOADING ============

async function loadNearbyPharmacies() {
  const listDiv = $('pharmacies-list');
  listDiv.innerHTML = '<p class="loading-text">Đang tìm nhà thuốc...</p>';

  try {
    if (!currentPosition) {
      await getCurrentPosition();
    }

    const data = await apiCall(`/patient/nearby-pharmacies?lat=${currentPosition.lat}&lng=${currentPosition.lng}`);

    if (data.pharmacies.length === 0) {
      listDiv.innerHTML = '<p class="empty-text">Không có nhà thuốc nào trong bán kính 5km</p>';
      return;
    }

    listDiv.innerHTML = data.pharmacies.map(p => `
      <div class="pharmacy-card">
        <h4>🏪 ${p.name}</h4>
        <p class="address">📍 ${p.address}</p>
        <span class="distance">📏 ${formatDistance(p.distance)}</span>
      </div>
    `).join('');

  } catch (error) {
    listDiv.innerHTML = `<p class="empty-text">❌ ${error.message}</p>`;
  }
}

async function loadOrders() {
  const listDiv = $('orders-list');
  listDiv.innerHTML = '<p class="loading-text">Đang tải...</p>';

  try {
    const data = await apiCall('/patient/orders');

    if (data.orders.length === 0) {
      listDiv.innerHTML = '<p class="empty-text">Chưa có đơn hàng nào</p>';
      return;
    }

    listDiv.innerHTML = data.orders.map(order => `
      <div class="order-card">
        <div class="order-header">
          <div>
            <div class="order-id">Đơn #${order.id}</div>
            <div class="order-time">📅 ${formatDate(order.created_at)}</div>
          </div>
          <span class="order-status status-${order.status}">${getStatusText(order.status)}</span>
        </div>
        <div class="order-medicines">${order.medicine_list}</div>
        ${order.pharmacy_name ? `
          <div class="order-pharmacy">
            <strong>🏪 ${order.pharmacy_name}</strong>
            ${order.pharmacy_phone ? `<br>📞 ${order.pharmacy_phone}` : ''}
          </div>
        ` : '<div class="order-pharmacy">⏳ Đang tìm nhà thuốc...</div>'}
        ${order.total_price ? `<div class="order-price">${formatPrice(order.total_price)}</div>` : ''}
      </div>
    `).join('');

  } catch (error) {
    listDiv.innerHTML = `<p class="empty-text">❌ ${error.message}</p>`;
  }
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
    const data = await apiCall('/patient/login', {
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

  try {
    const data = await apiCall('/patient/register', {
      method: 'POST',
      body: JSON.stringify({ name, phone, password })
    });

    saveAuth(data.token, data.user);
    showToast('Đăng ký thành công!', 'success');
    showMainApp();

  } catch (error) {
    showToast(error.message, 'error');
  }
});

$('logout-btn').addEventListener('click', () => {
  clearAuth();
  showScreen(loginScreen);
  showToast('Đã đăng xuất');
});

// Navigation
document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Location
$('get-location-btn').addEventListener('click', async () => {
  const btn = $('get-location-btn');
  const addressInput = $('delivery-address');

  btn.disabled = true;
  btn.textContent = '⏳ Đang lấy...';
  addressInput.value = 'Đang xác định vị trí...';

  try {
    const pos = await getCurrentPosition();
    const address = await getAddressFromCoords(pos.lat, pos.lng);

    addressInput.value = address;
    $('delivery-lat').value = pos.lat;
    $('delivery-lng').value = pos.lng;

    showToast('Đã lấy vị trí!', 'success');

    // Refresh pharmacies list
    loadNearbyPharmacies();

  } catch (error) {
    showToast(error.message, 'error');
    addressInput.value = '';
  } finally {
    btn.disabled = false;
    btn.textContent = '📍 Lấy vị trí hiện tại';
  }
});

// Order form
orderForm.addEventListener('submit', async e => {
  e.preventDefault();

  const medicineList = $('medicine-list').value.trim();
  const note = $('order-note').value.trim();
  const address = $('delivery-address').value.trim();
  const lat = parseFloat($('delivery-lat').value);
  const lng = parseFloat($('delivery-lng').value);

  if (!lat || !lng) {
    showToast('Vui lòng lấy vị trí giao hàng', 'error');
    return;
  }

  try {
    const data = await apiCall('/patient/order', {
      method: 'POST',
      body: JSON.stringify({ medicineList, note, address, lat, lng })
    });

    showToast('Đặt hàng thành công! Nhà thuốc sẽ liên hệ bạn.', 'success');

    // Clear form
    $('medicine-list').value = '';
    $('order-note').value = '';

    // Switch to orders tab
    switchTab('orders');

  } catch (error) {
    showToast(error.message, 'error');
  }
});

// Refresh buttons
$('refresh-pharmacies').addEventListener('click', loadNearbyPharmacies);
$('refresh-orders').addEventListener('click', loadOrders);

// AI Chat
$('ai-send-btn').addEventListener('click', handleAIChat);
$('ai-input').addEventListener('keypress', e => {
  if (e.key === 'Enter') handleAIChat();
});

// ============ INIT ============

async function init() {
  // Check if logged in
  if (loadAuth()) {
    try {
      // Verify token still valid
      await apiCall('/patient/orders');
      showMainApp();

      // Try to get location in background
      getCurrentPosition().catch(() => {});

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
