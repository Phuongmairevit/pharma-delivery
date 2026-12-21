const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const { initDatabase, run, get, all, saveDatabase } = require('./database');

const app = express();
const PORT = process.env.PORT || 3001;
const GROQ_API_KEY = process.env.GROQ_API_KEY; // Set trong Render Environment Variables
const JWT_SECRET = 'pharma-delivery-secret-key-2024';
const MAX_DISTANCE_KM = 5; // Bán kính tìm kiếm 5km

app.use(cors());
app.use(express.json());

// Serve static files cho cả 2 app
// __dirname là backend/, nên lùi 1 cấp để lấy patient-app/ và pharmacy-app/
const rootDir = path.join(__dirname, '..');
app.use('/patient', express.static(path.join(rootDir, 'patient-app')));
app.use('/pharmacy', express.static(path.join(rootDir, 'pharmacy-app')));

// Redirect root to patient app
app.get('/', (req, res) => res.redirect('/patient'));

// ============ AI CHAT API (Groq) ============

app.post('/api/ai/chat', async (req, res) => {
  const { message } = req.body;

  if (!message) {
    return res.status(400).json({ error: 'Thiếu tin nhắn' });
  }

  const systemPrompt = `Bạn là trợ lý tư vấn thuốc tại Việt Nam. Nhiệm vụ:
1. Lắng nghe triệu chứng của người dùng
2. Gợi ý các loại thuốc phổ biến, an toàn, không kê đơn phù hợp
3. Luôn nhắc nhở: "Đây chỉ là gợi ý tham khảo, vui lòng hỏi ý kiến dược sĩ hoặc bác sĩ trước khi dùng"
4. Nếu triệu chứng nghiêm trọng, khuyên đi khám bác sĩ ngay
5. Trả lời ngắn gọn, dễ hiểu, bằng tiếng Việt
6. KHÔNG tư vấn thuốc kê đơn, thuốc kiểm soát đặc biệt
7. Có thể gợi ý: thuốc hạ sốt (Paracetamol), thuốc cảm cúm (Decolgen, Tiffy), vitamin, thuốc dạ dày (Gastropulgite), thuốc ho (Prospan), thuốc dị ứng (Loratadin), thuốc bôi ngoài da...`;

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message }
        ],
        max_tokens: 500,
        temperature: 0.7
      })
    });

    if (!response.ok) {
      const errorData = await response.text();
      console.error('Groq API error:', errorData);
      throw new Error('Lỗi kết nối AI');
    }

    const data = await response.json();
    const aiResponse = data.choices[0]?.message?.content || 'Xin lỗi, tôi không thể trả lời lúc này.';

    res.json({ response: aiResponse });
  } catch (error) {
    console.error('AI Chat error:', error);
    res.status(500).json({ error: 'Không thể kết nối AI. Vui lòng thử lại.' });
  }
});

// ============ HELPER FUNCTIONS ============

// Tính khoảng cách giữa 2 điểm (Haversine formula) - trả về km
function calculateDistance(lat1, lng1, lat2, lng2) {
  const R = 6371; // Bán kính Trái Đất (km)
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng/2) * Math.sin(dLng/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// Middleware xác thực JWT
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Chưa đăng nhập' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Token không hợp lệ' });
    req.user = user;
    next();
  });
}

// ============ PATIENT APIs ============

// Đăng ký người bệnh
app.post('/api/patient/register', (req, res) => {
  const { phone, name, password } = req.body;

  if (!phone || !name || !password) {
    return res.status(400).json({ error: 'Thiếu thông tin bắt buộc' });
  }

  try {
    const existing = get('SELECT id FROM patients WHERE phone = ?', [phone]);
    if (existing) {
      return res.status(400).json({ error: 'Số điện thoại đã được đăng ký' });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);
    const result = run('INSERT INTO patients (phone, name, password) VALUES (?, ?, ?)', [phone, name, hashedPassword]);

    const token = jwt.sign({ id: result.lastInsertRowid, phone, type: 'patient' }, JWT_SECRET);
    res.json({ success: true, token, user: { id: result.lastInsertRowid, phone, name } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Lỗi server' });
  }
});

// Đăng nhập người bệnh
app.post('/api/patient/login', (req, res) => {
  const { phone, password } = req.body;

  const user = get('SELECT * FROM patients WHERE phone = ?', [phone]);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Sai số điện thoại hoặc mật khẩu' });
  }

  const token = jwt.sign({ id: user.id, phone: user.phone, type: 'patient' }, JWT_SECRET);
  res.json({ success: true, token, user: { id: user.id, phone: user.phone, name: user.name } });
});

// Tìm nhà thuốc gần đây (trong bán kính 5km)
app.get('/api/patient/nearby-pharmacies', authenticateToken, (req, res) => {
  const { lat, lng } = req.query;

  if (!lat || !lng) {
    return res.status(400).json({ error: 'Cần cung cấp vị trí' });
  }

  const pharmacies = all('SELECT id, name, address, lat, lng, is_open FROM pharmacies WHERE is_open = 1');

  const nearbyPharmacies = pharmacies
    .map(p => ({
      ...p,
      distance: calculateDistance(parseFloat(lat), parseFloat(lng), p.lat, p.lng)
    }))
    .filter(p => p.distance <= MAX_DISTANCE_KM)
    .sort((a, b) => a.distance - b.distance);

  res.json({ pharmacies: nearbyPharmacies });
});

// Tạo đơn hàng mới
app.post('/api/patient/order', authenticateToken, (req, res) => {
  const { medicineList, note, lat, lng, address, pharmacyId } = req.body;

  if (!medicineList || !lat || !lng || !address) {
    return res.status(400).json({ error: 'Thiếu thông tin đơn hàng' });
  }

  try {
    const result = run(
      `INSERT INTO orders (patient_id, pharmacy_id, medicine_list, note, patient_lat, patient_lng, patient_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, pharmacyId || null, medicineList, note || '', lat, lng, address]
    );

    res.json({ success: true, orderId: result.lastInsertRowid });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Lỗi tạo đơn hàng' });
  }
});

// Xem lịch sử đơn hàng của người bệnh
app.get('/api/patient/orders', authenticateToken, (req, res) => {
  const orders = all(`
    SELECT o.*, p.name as pharmacy_name, p.phone as pharmacy_phone
    FROM orders o
    LEFT JOIN pharmacies p ON o.pharmacy_id = p.id
    WHERE o.patient_id = ?
    ORDER BY o.created_at DESC
  `, [req.user.id]);

  res.json({ orders });
});

// ============ PHARMACY APIs ============

// Đăng ký nhà thuốc
app.post('/api/pharmacy/register', (req, res) => {
  const { phone, name, password, address, lat, lng } = req.body;

  if (!phone || !name || !password || !address || !lat || !lng) {
    return res.status(400).json({ error: 'Thiếu thông tin bắt buộc' });
  }

  try {
    const existing = get('SELECT id FROM pharmacies WHERE phone = ?', [phone]);
    if (existing) {
      return res.status(400).json({ error: 'Số điện thoại đã được đăng ký' });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);
    const result = run(
      'INSERT INTO pharmacies (phone, name, password, address, lat, lng) VALUES (?, ?, ?, ?, ?, ?)',
      [phone, name, hashedPassword, address, lat, lng]
    );

    const token = jwt.sign({ id: result.lastInsertRowid, phone, type: 'pharmacy' }, JWT_SECRET);
    res.json({ success: true, token, user: { id: result.lastInsertRowid, phone, name, address } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Lỗi server' });
  }
});

// Đăng nhập nhà thuốc
app.post('/api/pharmacy/login', (req, res) => {
  const { phone, password } = req.body;

  const user = get('SELECT * FROM pharmacies WHERE phone = ?', [phone]);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Sai số điện thoại hoặc mật khẩu' });
  }

  const token = jwt.sign({ id: user.id, phone: user.phone, type: 'pharmacy' }, JWT_SECRET);
  res.json({ success: true, token, user: { id: user.id, phone: user.phone, name: user.name, address: user.address } });
});

// Xem đơn hàng mới (chưa có nhà thuốc nhận, trong bán kính 5km)
app.get('/api/pharmacy/pending-orders', authenticateToken, (req, res) => {
  const pharmacy = get('SELECT lat, lng FROM pharmacies WHERE id = ?', [req.user.id]);

  if (!pharmacy) {
    return res.status(404).json({ error: 'Không tìm thấy nhà thuốc' });
  }

  const orders = all(`
    SELECT o.*, pt.name as patient_name, pt.phone as patient_phone
    FROM orders o
    JOIN patients pt ON o.patient_id = pt.id
    WHERE o.status = 'pending' AND (o.pharmacy_id IS NULL OR o.pharmacy_id = ?)
    ORDER BY o.created_at DESC
  `, [req.user.id]);

  // Lọc đơn hàng trong bán kính 5km
  const nearbyOrders = orders
    .map(o => ({
      ...o,
      distance: calculateDistance(pharmacy.lat, pharmacy.lng, o.patient_lat, o.patient_lng)
    }))
    .filter(o => o.distance <= MAX_DISTANCE_KM);

  res.json({ orders: nearbyOrders });
});

// Nhận đơn hàng
app.post('/api/pharmacy/accept-order/:orderId', authenticateToken, (req, res) => {
  const { orderId } = req.params;
  const { totalPrice } = req.body;

  const order = get('SELECT * FROM orders WHERE id = ?', [orderId]);

  if (!order) {
    return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
  }

  if (order.status !== 'pending') {
    return res.status(400).json({ error: 'Đơn hàng đã được xử lý' });
  }

  run(
    `UPDATE orders SET pharmacy_id = ?, status = 'accepted', total_price = ?, accepted_at = datetime('now') WHERE id = ?`,
    [req.user.id, totalPrice || 0, orderId]
  );

  res.json({ success: true });
});

// Cập nhật trạng thái đơn hàng (đang giao / đã giao)
app.post('/api/pharmacy/update-order/:orderId', authenticateToken, (req, res) => {
  const { orderId } = req.params;
  const { status } = req.body;

  const validStatuses = ['delivering', 'delivered', 'cancelled'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Trạng thái không hợp lệ' });
  }

  const order = get('SELECT * FROM orders WHERE id = ? AND pharmacy_id = ?', [orderId, req.user.id]);

  if (!order) {
    return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
  }

  if (status === 'delivered') {
    run(`UPDATE orders SET status = ?, delivered_at = datetime('now') WHERE id = ?`, [status, orderId]);
  } else {
    run(`UPDATE orders SET status = ? WHERE id = ?`, [status, orderId]);
  }

  res.json({ success: true });
});

// Xem đơn hàng của nhà thuốc (đã nhận)
app.get('/api/pharmacy/my-orders', authenticateToken, (req, res) => {
  const orders = all(`
    SELECT o.*, pt.name as patient_name, pt.phone as patient_phone
    FROM orders o
    JOIN patients pt ON o.patient_id = pt.id
    WHERE o.pharmacy_id = ?
    ORDER BY o.created_at DESC
  `, [req.user.id]);

  res.json({ orders });
});

// Bật/tắt trạng thái mở cửa
app.post('/api/pharmacy/toggle-open', authenticateToken, (req, res) => {
  const { isOpen } = req.body;

  run('UPDATE pharmacies SET is_open = ? WHERE id = ?', [isOpen ? 1 : 0, req.user.id]);

  res.json({ success: true, isOpen });
});

// ============ START SERVER ============

async function startServer() {
  await initDatabase();

  app.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════════════════════════╗
║           PHARMA DELIVERY - Server đang chạy!              ║
╠════════════════════════════════════════════════════════════╣
║  Backend API:    http://localhost:${PORT}/api               ║
║  App Người bệnh: http://localhost:${PORT}/patient           ║
║  App Nhà thuốc:  http://localhost:${PORT}/pharmacy          ║
╠════════════════════════════════════════════════════════════╣
║  Nhà thuốc mẫu (để test):                                  ║
║  - SĐT: 0901111111  |  Mật khẩu: 123456                    ║
║  - SĐT: 0902222222  |  Mật khẩu: 123456                    ║
║  - SĐT: 0903333333  |  Mật khẩu: 123456                    ║
╚════════════════════════════════════════════════════════════╝
    `);
  });
}

startServer();
