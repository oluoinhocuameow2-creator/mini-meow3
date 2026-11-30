# Ổ Lười Nhỏ Của Meow (Mini Meow)

Web đọc truyện trực tuyến, cộng đồng chat/bình luận, ví xu, điểm danh 7 ngày, bảng xếp hạng, mini game và cổng quản trị/nhà edit.

- **Frontend:** React + Vite + Tailwind CSS + Anime.js + PWA (deploy trên **Cloudflare Pages**)
- **Backend API:** Cloudflare Worker (`mini-meow-api`)
- **Cơ sở dữ liệu & Media:** Firebase Realtime Database (RTDB) + Cloudflare R2 (`mini-meow-media`)
- **Bảo mật & Chống bot:** HMAC-SHA256 Token + Edge Rate Limiting + Cloudflare Turnstile

---

## 1. Cấu trúc thư mục & trách nhiệm từng phần

```text
Oluoinhocuameow/
├── index.html                  # Khung HTML, metadata SEO/OG, PWA manifest, font Be Vietnam Pro
├── package.json                # Dependencies & scripts (dev, build, preview)
├── database.rules.json         # Quy tắc bảo mật Firebase RTDB (mặc định khóa read/write)
├── public/
│   ├── manifest.webmanifest    # Cấu hình cài đặt ứng dụng (PWA)
│   ├── sw.js                   # Service Worker (hỗ trợ PWA & thông báo trình duyệt)
│   ├── icon-192.png            # Biểu tượng ứng dụng 192x192
│   └── icon-512.png            # Biểu tượng ứng dụng 512x512
├── src/
│   ├── main.jsx                # Entry React + đăng ký Service Worker
│   ├── App.jsx                 # Shell chính: Header, Menu, Thông báo, Chat, BXH, Đăng nhập/Hồ sơ, Điểm danh, Cổng 18+/Turnstile, Routes
│   ├── styles/
│   │   ├── index.css           # Tailwind base, biến màu Rimuru, micro-interaction nút bấm, keyframe animation
│   │   └── rimuru-theme.css    # Theme pastel Rimuru (Sáng/Tối)
│   ├── contexts/
│   │   ├── AuthContext.jsx     # Quản lý phiên đăng nhập khách (ID/Google), số dư ví, đồng bộ localStorage
│   │   ├── ThemeContext.jsx    # Chuyển đổi giao diện Sáng / Tối
│   │   ├── AudioContext.jsx    # Điều khiển nhạc nền (BGM) toàn trang
│   │   └── WebSettingsContext.jsx # Tùy biến nền, font, ảnh nền web của người dùng
│   ├── services/
│   │   ├── api.js              # HTTP client gọi Cloudflare Worker (tự gắn Bearer token & X-Meow-Gate)
│   │   ├── firebase.js         # Khởi tạo Firebase Auth (Google Sign-in) & hằng số path
│   │   └── storyService.js     # Lấy & cache dữ liệu truyện, chương mới, bình luận, BXH, ví
│   ├── components/
│   │   ├── CanvasReader.jsx    # Bộ đọc chương vẽ trên HTML5 Canvas (chống copy, HiDPI, chống giật cuộn)
│   │   ├── TurnstileBox.jsx    # Widget Cloudflare Turnstile tự nạp theo cấu hình Worker
│   │   ├── MeowHomeCalendar.jsx# Lịch âm/dương + đồng hồ GMT+7 + nhật ký đọc theo ngày
│   │   ├── MeowGameModal.jsx   # 3 mini game giải trí (Rắn săn mồi, Né bom, Tìm hình)
│   │   ├── EditorModal.jsx     # Hồ sơ Nhà edit & tính năng Donate xu
│   │   └── MusicPlayer.jsx     # Trình phát nhạc nền góc màn hình
│   ├── pages/
│   │   ├── reader/
│   │   │   ├── HomePage.jsx        # Trang chủ: Banner, tìm kiếm/lọc truyện, Chương mới, Bình luận gần đây, Lịch, Game
│   │   │   ├── StoryDetailPage.jsx # Chi tiết truyện, danh sách chương, mua lẻ/full bộ, cảm xúc, bình luận
│   │   │   ├── ChapterReadPage.jsx # Đọc chương (CanvasReader), cài đặt đọc, bình luận theo đoạn, tự chuyển chương
│   │   │   └── WalletPage.jsx      # Ví Meow: Nạp chuyển khoản (VietQR), nhập Voucher, đổi điểm, sao kê, tủ truyện
│   │   ├── editor/
│   │   │   └── EditorStudioPage.jsx# Trang quản lý truyện/chương/giá dành riêng cho Nhà edit
│   │   └── admin/
│   │       └── AdminLayout.jsx     # Trang Quản trị (/admin): Duyệt nạp, Voucher hàng loạt, Truyện/Chương, VIP, Banner, Khách, Hệ thống
│   └── utils/
│       ├── browserNotify.js    # Xin quyền & hiển thị thông báo đẩy của trình duyệt
│       ├── calendarReads.js    # Ghi/đọc nhật ký chương đã đọc theo ngày (localStorage)
│       └── imageWebp.js        # Nén ảnh sang WebP & upload lên Cloudflare R2 qua Worker
├── worker/
│   ├── wrangler.toml           # Cấu hình Worker (R2 binding, FIREBASE_RTDB_URL, ALLOWED_ORIGINS)
│   └── src/
│       ├── index.js            # Toàn bộ API backend (/api/*)
│       └── lib/
│           ├── firebase.js     # Helper REST Firebase RTDB (GET/PUT/PATCH/POST/DELETE, fbUpdateAtomic ETag)
│           ├── points.js       # Tính điểm tích lũy & đồng bộ index BXH (/meowPointsIndex)
│           ├── notifications.js# Ghi thông báo cá nhân (/meowUserNotifications)
│           └── security.js     # Rate limiting (Edge Cache), hash IP, xác minh Cloudflare Turnstile
└── scripts/                    # Script bảo trì 1 lần (chuyển ảnh WebP, dọn node thừa Firebase, migrate ví)
```

---

## 2. Chạy phát triển & Build

Mở terminal tại thư mục dự án:

```powershell
# Cài đặt thư viện
npm install

# Chạy bản dev local (mặc định http://localhost:5173)
npm run dev

# Build bản production ra thư mục dist/
npm run build
```

---

## 3. Cấu hình Secrets & Deploy lên Cloudflare

### 3.1. Thiết lập Secret cho Worker (chỉ cần làm 1 lần hoặc khi đổi key)

```powershell
npx wrangler secret put ADMIN_PASSWORD --config worker/wrangler.toml
npx wrangler secret put FIREBASE_DB_SECRET --config worker/wrangler.toml
npx wrangler secret put AUTH_SECRET --config worker/wrangler.toml
npx wrangler secret put TURNSTILE_SITE_KEY --config worker/wrangler.toml
npx wrangler secret put TURNSTILE_SECRET_KEY --config worker/wrangler.toml
```

### 3.2. Deploy lên môi trường thật

```powershell
# Deploy Backend Worker (https://mini-meow-api.oluoinhocuameow.workers.dev)
npx wrangler deploy --config worker/wrangler.toml

# Build & Deploy Frontend Pages (https://oluoinhocuameow.pages.dev)
npm run build
npx wrangler pages deploy dist --project-name=oluoinhocuameow --branch=production
```

*(Để tạo link preview test riêng mà không đụng bản production, thay `--branch=production` bằng `--branch=preview`.)*

---

## 4. Lưu ý bảo mật
- Không bao giờ commit file `.env*`, `.dev.vars*`, hay đưa Secret Key vào `wrangler.toml`.
- `ALLOWED_ORIGINS` trong `worker/wrangler.toml` kiểm soát các domain được phép gọi API; nếu gắn thêm domain riêng, cần bổ sung vào biến này và deploy lại Worker.
- Luôn đảm bảo `database.rules.json` giữ `.read: false, .write: false` ở root để mọi thao tác ví, điểm danh, VIP và nội dung chương phải đi qua Worker.
