# 💊 Giao Thuốc Nhanh

Ứng dụng kết nối người bệnh với nhà thuốc, hỗ trợ giao thuốc tận nơi trong bán kính 5km.

## Tính năng

### App Người bệnh (`/patient`)
- Đăng ký / Đăng nhập
- Tìm nhà thuốc gần (GPS, bán kính 5km)
- Tư vấn thuốc với AI (Ollama local)
- Đặt mua thuốc
- Theo dõi trạng thái đơn hàng

### App Nhà thuốc (`/pharmacy`)
- Đăng ký / Đăng nhập
- Nhận đơn hàng mới trong khu vực
- Cập nhật trạng thái giao hàng
- Bật/tắt trạng thái mở cửa

## Cài đặt local

```bash
npm install
npm start
```

Mở trình duyệt:
- Người bệnh: http://localhost:3001/patient
- Nhà thuốc: http://localhost:3001/pharmacy

## Tài khoản demo

**Nhà thuốc:**
- SĐT: 0901111111 | MK: 123456
- SĐT: 0902222222 | MK: 123456
- SĐT: 0903333333 | MK: 123456

## Deploy lên Render.com

1. Push code lên GitHub
2. Vào [render.com](https://render.com) → New Web Service
3. Kết nối GitHub repo
4. Settings:
   - Build Command: `npm install`
   - Start Command: `npm start`
5. Deploy!

## Công nghệ

- **Backend:** Node.js, Express, SQLite (sql.js)
- **Frontend:** HTML, CSS, JavaScript (PWA)
- **AI:** Ollama (local only)
