# Deploy FinMate miễn phí: Cloudflare Pages + Render + Neon

> Viết ngày 24/12/2026. Hạn mức gói Free của các dịch vụ thay đổi khá thường xuyên. Trước khi làm,
> hãy mở các link ở [mục 14](#14-nguồn-tham-khảo) để đối chiếu lại.

Tổng chi phí là 0đ. Không dịch vụ nào trong hướng dẫn này cần thẻ thanh toán. Riêng Cloudflare R2 ở
mục 2.5 là lựa chọn thêm và chưa xác minh được điều này.

---

## 0. Tổng quan

```
Trình duyệt
   │  https://<pages-project>.pages.dev        (web và API cùng một origin)
   ▼
Cloudflare Pages ── file tĩnh apps/web/dist (SPA)
   │  /api/*  →  Pages Function functions/api/[[path]].ts (proxy)
   ▼
Render Free (Docker, apps/api/Dockerfile) ── NestJS API + 5 job định kỳ chạy trong process
   │  DATABASE_URL (kết nối trực tiếp, TLS)
   ▼
Neon Free (Postgres 16, 0,25 CU, tự ngủ sau 5 phút không có truy vấn)

UptimeRobot ── ping 5 phút/lần ──► Render /api/v1/health/live (không chạm DB)
API gọi ra ngoài: Groq (Milo) · Resend (email) · Web Push (VAPID)
```

| Thành phần   | Dịch vụ                     | Giới hạn gói Free cần nhớ                                                                                                                   |
| ------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Web (SPA)    | Cloudflare Pages            | File tĩnh miễn phí, không giới hạn. Mỗi request `/api/*` tính vào hạn mức 100.000 request/ngày và 10 ms CPU/lần của Workers Free.            |
| API          | Render Web Service (Docker) | Ngủ sau 15 phút không có request, mất khoảng 1 phút để dậy. 750 giờ/tháng cho **cả workspace**. Không có ổ đĩa bền. Có thể restart bất kỳ lúc nào. |
| Database     | Neon                        | 100 CU-giờ/tháng và 1 GB mỗi project, 5 GB truyền dữ liệu/tháng. Hết CU-giờ thì compute bị dừng tới kỳ sau.                                  |
| Giữ API thức | UptimeRobot                 | Ping tối thiểu 5 phút/lần.                                                                                                                  |
| AI Milo      | Groq                        | Không có key thì Milo dùng bộ phân tích `rules`.                                                                                             |
| Email        | Resend                      | 100 email/ngày, 3.000 email/tháng.                                                                                                           |

**Thứ tự làm:**

1. Commit và push code lên nhánh sẽ deploy. Các thay đổi ở mục 2 đã có trong code.
2. Tạo database Neon.
3. Deploy API lên Render.
4. Deploy web lên Cloudflare Pages.
5. Cài UptimeRobot.
6. Bật thông báo.
7. Chạy checklist ở mục 8.

---

## 1. Vì sao thiết kế như vậy

### 1.1 Web và API phải cùng origin

Refresh token nằm trong cookie `finmate_rt`. Cookie này có `HttpOnly` và `SameSite=Lax`, path là
`/api/v1/auth`, và được đặt ở `apps/api/src/modules/auth/token.service.ts`.

Giả sử web chạy ở `*.pages.dev` nhưng gọi thẳng API ở `*.onrender.com`. Khi đó trình duyệt coi đây là
hai site khác nhau và không gửi cookie trong `fetch`. Kết quả là cứ F5 là bị đăng xuất.

Proxy `/api/*` qua một Pages Function giúp trình duyệt chỉ thấy một origin. Cách này giống
`location /api/` trong `apps/web/nginx.conf` khi chạy Docker. Bạn **không** cần đặt
`VITE_API_BASE_URL`, vì `apps/web/src/lib/api-client.ts` mặc định đã gọi đường dẫn tương đối `/api/v1`.

### 1.2 API phải chạy 24/7

Có năm job chạy bằng `setInterval` ngay trong process API. Cả năm đều truy vấn DB, và đều khởi động
cùng lúc khi API boot:

- `NotificationSchedulerService` chạy 5 phút/lần. Nó lo nhắc sự kiện, đồ cần mua, hạn mục tiêu, gửi
  lại thông báo bị lỗi và dọn dữ liệu cũ.
- `EmailDigestSchedulerService` chạy 15 phút/lần. Nó gửi Email Digest.
- `RecurringSchedulerService` chạy 1 giờ/lần. Nó sinh các giao dịch định kỳ đã đến hạn.
- `AttachmentsService` chạy 6 giờ/lần. Nó dọn file đính kèm không còn thuộc giao dịch hay sự kiện nào.
- `CalendarSyncService` chạy lúc boot rồi 24 giờ/lần. Nó tự thêm ngày lễ Việt Nam trong một năm tới
  và sinh nhật vào lịch của mọi tài khoản. Lần chạy lúc boot cũng điền lịch cho các tài khoản đã có.

API trên Render Free sẽ ngủ sau 15 phút không có request. Khi API ngủ thì không job nào chạy. Vì vậy
cần UptimeRobot ping đều để giữ API thức. Một tháng 31 ngày chạy liên tục tốn 744 giờ, vừa đủ trong
750 giờ của Render. **Workspace Render này chỉ nên có đúng một dịch vụ Free.**

### 1.3 Ngân sách 100 CU-giờ của Neon

Neon tính compute theo công thức CU-giờ = kích thước compute × số giờ compute thức. Compute chỉ ngủ khi
đã có 5 phút liền không có truy vấn. Gói Free không tắt được cơ chế ngủ này, cũng không đổi được mốc 5
phút.

Nếu DB thức suốt tháng ở 0,25 CU thì tốn 744 × 0,25 = **186 CU-giờ**, gần gấp đôi hạn mức. DB sẽ bị
dừng vào khoảng ngày 16.

Scheduler thông báo hiện chạy 5 phút/lần, nên DB không bao giờ có đủ 5 phút rảnh. Hệ quả là DB thức
24/7. **Phải giãn chu kỳ scheduler** (mục 2.4).

Với chu kỳ N phút, mỗi chu kỳ DB thức khoảng 5,5 phút: 5 phút chờ ngủ, cộng thời gian dậy và truy vấn.

| Chu kỳ scheduler         | DB thức | CU-giờ/tháng (chỉ tính scheduler) | Nhắc lịch trễ tối đa |
| ------------------------ | ------- | --------------------------------- | -------------------- |
| 5 phút (hiện tại)        | 100%    | ~186, vượt hạn mức                | 5 phút               |
| 10 phút                  | ~55%    | ~102, vượt hạn mức                | 10 phút              |
| 15 phút                  | ~37%    | ~68                               | 15 phút              |
| **20 phút (khuyến nghị)** | ~28%    | ~51                               | 20 phút              |
| 30 phút                  | ~18%    | ~34                               | 30 phút              |

Mọi chu kỳ trong bảng đều là ước của 60. Vì vậy job 1 giờ và job 6 giờ luôn chạy trùng nhịp với
scheduler, và không đánh thức DB thêm lần nào (xem mục 2.4).

Phần còn lại của 100 CU-giờ dành cho lúc bạn dùng app. Mỗi lần dùng, DB thức thêm 5 phút sau truy vấn
cuối cùng.

Những thứ sau đây giữ DB thức và làm cạn ngân sách. Cần tránh:

- **Health check có chạm DB.** `GET /api/v1/health` chạy `SELECT 1`. Nếu UptimeRobot hoặc health check
  của Render gọi route này, DB sẽ không bao giờ ngủ. Vì vậy cần route `/api/v1/health/live` không chạm
  DB (mục 2.3).
- **Tab FinMate đang mở và hiển thị.** Chuông thông báo hỏi API 60 giây/lần
  (`apps/web/src/features/notifications/hooks.ts`). Khi tab bị ẩn hoặc thu nhỏ, TanStack Query tự
  ngừng hỏi.
- **Máy dev trỏ vào Neon.** `pnpm dev:api` cũng chạy scheduler 5 phút/lần. Khi dev, luôn dùng Postgres
  local (`pnpm db:up`). Đừng đưa `DATABASE_URL` của Neon vào `.env` local.
- **Thêm branch hoặc compute trong cùng project Neon.** 100 CU-giờ được tính cho cả project, nên mọi
  branch và compute trong project dùng chung con số này.

---

## 2. Thay đổi trong code cho bản deploy này

Các thay đổi từ 2.1 đến 2.4 **đã có trong code**. Chỉ còn mục 2.5 là cần bạn quyết định.

| #   | Thay đổi                                      | Nằm ở                                                                         | Lý do                                    |
| --- | --------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------- |
| 2.1 | Pages Function proxy `/api/*`                 | `functions/api/[[path]].ts`                                                   | Cookie refresh (mục 1.1)                 |
| 2.2 | Header bảo mật và cache                       | `apps/web/public/_headers`                                                    | Giống nginx khi chạy Docker              |
| 2.3 | Route `GET /api/v1/health/live` không chạm DB | `apps/api/src/modules/health/health.controller.ts`                            | Để ping không đánh thức Neon             |
| 2.4 | Biến `SCHEDULER_INTERVAL_MINUTES`             | `apps/api/src/config/env.ts`, hai scheduler, `notification-engine.service.ts` | Ngân sách CU-giờ (mục 1.3)               |
| 2.5 | Nơi lưu file đính kèm                         | Chưa đổi                                                                      | Ổ đĩa của Render Free bị xoá khi restart |

Những phần sau **không** cần sửa:

- **Dockerfile.** Lúc khởi động, Dockerfile đã tự chạy `prisma migrate deploy`.
- **`PORT`.** Render tự cấp biến này và API đọc nó.
- **CORS.**
- **`trust proxy`.** Đứng sau proxy, mọi request tới API đều mang IP nội bộ của Render. Chỉ có hai giới
  hạn dùng IP: đăng ký tài khoản (5 lần/giờ) và link huỷ nhận Email Digest (20 lần/phút). Với app cá
  nhân, hai giới hạn này trở thành giới hạn chung cho mọi người, và như vậy vẫn chấp nhận được.

### 2.1 Proxy `/api/*`

- Proxy giữ nguyên method, header, body và `Set-Cookie`. Luồng SSE của Milo vẫn chạy vì response được
  trả thẳng về, không đọc body.
- Nếu thiếu biến `API_ORIGIN`, mọi request `/api/*` nhận lỗi 500 với nội dung "Thiếu API_ORIGIN trong
  cài đặt Cloudflare Pages.", thay vì lỗi 1101 khó hiểu của Cloudflare.
- Thư mục `functions/` phải nằm ở **Root directory** của project Pages, ở đây là gốc repo. Nó không
  được nằm trong `apps/web/dist`.
- Pages tự sinh `_routes.json`, nên chỉ request `/api/*` mới chạy Function và bị tính vào hạn mức.
- Hàm proxy đã được kiểm tra bằng Node với một server giả: request, cookie, SSE và trường hợp thiếu
  biến đều đúng. Nhưng đó không phải runtime thật của Cloudflare, nên vẫn phải chạy checklist ở mục 8.

### 2.2 `_headers`

- File này đặt các header bảo mật giống nginx (`X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy`), và cache 1 năm cho `/assets/*`.
- Vite chép `public/` vào `dist/`, và Pages đọc file `dist/_headers`.
- File này chỉ áp dụng cho file tĩnh. Response của `/api/*` đã có sẵn header `helmet` từ API.
- `index.html` và `sw.js` giữ cache mặc định của Pages (luôn kiểm tra bản mới), nên bản deploy mới có
  hiệu lực ngay.

### 2.3 Route liveness

`GET /api/v1/health/live` trả về `{"status":"ok"}` mà không chạm DB hay ổ đĩa. Test e2e kiểm tra rằng
route này vẫn trả 200 khi DB hỏng, và không gửi truy vấn nào tới DB. Route `GET /api/v1/health` (có
`SELECT 1`) vẫn giữ nguyên để kiểm tra bằng tay sau khi deploy.

### 2.4 Chu kỳ scheduler: `SCHEDULER_INTERVAL_MINUTES`

- **Không đặt:** giữ như cũ, thông báo chạy 5 phút/lần và Email Digest 15 phút/lần. Khi dev, cứ để
  trống.
- **Đặt một số (ví dụ 20):** cả hai scheduler chạy theo cùng chu kỳ đó. Nhắc "Khi bắt đầu" nhìn lại
  đúng một chu kỳ nên không bị sót. Email Digest cũng không sót kỳ nào: mọi kỳ đã đến hạn đều được
  gửi, chỉ là muộn hơn.
- **Chỉ nhận ước của 60** (ví dụ 15, 20, 30). Giá trị khác làm API dừng ngay khi khởi động, kèm thông
  báo lỗi rõ ràng. Lý do: job giao dịch định kỳ (1 giờ/lần), job dọn file đính kèm (6 giờ/lần) và
  job đồng bộ lịch (24 giờ/lần) giữ chu kỳ riêng. Mọi timer khởi động cùng lúc khi API boot, nên với ước của 60, các job này luôn chạy
  trùng nhịp với scheduler, và mỗi chu kỳ DB chỉ phải dậy một lần.
- **Không để giá trị rỗng:** chuỗi rỗng bị hiểu là 0, và API sẽ không khởi động được. Trong `.env`,
  hãy để dòng này ở dạng comment như trong `.env.example`.

Cái giá phải trả: nhắc lịch và Email Digest có thể trễ tới một chu kỳ. Ví dụ với chu kỳ 20 phút, lời
nhắc "15 phút trước" có thể tới muộn nhất là 5 phút sau giờ bắt đầu. Nếu cần nhắc đúng giờ hơn thì chọn
chu kỳ 15 phút, chấp nhận khoảng 68 CU-giờ/tháng cho riêng scheduler.

### 2.5 File đính kèm

`StorageService` (`apps/api/src/infrastructure/storage/storage.service.ts`) ghi file vào ổ đĩa local
(`UPLOAD_DIR`). Render Free không có ổ đĩa bền, nên mỗi lần deploy hoặc restart là mất hết file. Dòng
`attachments` trong DB vẫn còn, nhưng khi tải file xuống sẽ nhận 404. Lỗi này đã được xử lý trong
`attachments.service.ts`, nên app không bị sập.

Chọn một trong ba cách:

- **A. Tạm chấp nhận, không sửa code.** Không dùng file đính kèm trên bản deploy, hoặc coi file đính
  kèm chỉ là tạm thời.
- **B. Lưu file vào chính Postgres trên Neon.**
  - Cách làm: thêm một bảng chứa cột `bytea` và một migration, rồi chuyển `StorageService` sang dùng
    Prisma.
  - Ưu điểm: không thêm dịch vụ, không cần thẻ, và backup DB là có luôn file.
  - Nhược điểm: file chiếm vào 1 GB của Neon. Giới hạn upload hiện tại là 5 MB/file.
- **C. Cloudflare R2 (giao tiếp qua API S3, miễn phí 10 GB).**
  - Cách làm: thêm `@aws-sdk/client-s3` và viết lại `StorageService`.
  - Lưu ý: cần kiểm tra lại xem R2 có bắt thêm phương thức thanh toán khi kích hoạt không.

Khuyến nghị: bắt đầu với A. Khi thật sự cần đính kèm thì chuyển sang B, như vậy là đủ cho một người
dùng.

---

## 3. Bước 1: tạo database Neon

> **Làm trước bước này:** mở form tạo Web Service của Render (bước 2) để xem gói Free có cho chọn
> **Singapore** không. Region của Neon không đổi được sau khi tạo, và nên cùng vùng với Render:
>
> - Render Singapore đi với Neon _AWS Asia Pacific (Singapore)_.
> - Nếu Free không có Singapore: Render Oregon đi với Neon _AWS US West (Oregon)_.

1. Đăng ký tại <https://console.neon.tech>. Không cần thẻ.
2. Bấm **Create project**:
   - Postgres version: **16**, trùng với `docker-compose.yml` và CI.
   - Region: theo ghi chú ở trên.
3. Vào **Branches → `main` → Computes → Edit**. Đặt kích thước compute **cố định 0,25 CU**: min = max =
   0,25. Nếu cho autoscale lên cao hơn thì mỗi giờ thức sẽ tốn nhiều CU-giờ hơn.
4. Bấm **Connect**. Chọn branch `main` và role mặc định, rồi **tắt "Connection pooling"** để lấy chuỗi
   kết nối **trực tiếp** (host không có `-pooler`). Lý do:
   - `prisma migrate deploy` chạy lúc container khởi động, và nó cần advisory lock. Lệnh này không chạy
     được qua PgBouncer ở chế độ transaction.
   - API chỉ có một instance với pool nhỏ, nên kết nối trực tiếp là đủ.
5. Từ chuỗi đó, tạo `DATABASE_URL` cho Render:

   ```
   postgresql://<user>:<password>@<host>.ap-southeast-1.aws.neon.tech/<db>?sslmode=require&channel_binding=require&sslaccept=strict&connection_limit=5&connect_timeout=15&pool_timeout=20&max_idle_connection_lifetime=60
   ```

   | Tham số                           | Vì sao                                                                                                                                                                             |
   | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `sslmode=require`                 | Bắt buộc dùng TLS.                                                                                                                                                                 |
   | `channel_binding=require` | Có sẵn trong chuỗi của Neon. Tham số này gắn bước xác thực mật khẩu với kênh TLS, chống tấn công xen giữa. Engine của Prisma 6 nhận tham số này. |
   | `sslaccept=strict`                | Mặc định của Prisma là `accept_invalid_certs`, tức không kiểm tra chứng chỉ. `strict` có kiểm tra. Nếu API báo lỗi TLS hoặc certificate lúc khởi động thì bỏ tham số này.          |
   | `connection_limit=5`              | Mặc định của Prisma là `số CPU × 2 + 1`, tính theo máy chủ của Render nên có thể khá lớn. 5 là đủ.                                                                                 |
   | `connect_timeout=15`              | Đủ thời gian chờ Neon dậy. Mặc định 5 giây có thể không đủ.                                                                                                                        |
   | `pool_timeout=20`                 | Thời gian chờ có kết nối rảnh trong pool. Mặc định là 10 giây.                                                                                                                     |
   | `max_idle_connection_lifetime=60` | Đóng kết nối rảnh sau 60 giây (mặc định 300). Khi ngủ, Neon cắt mọi kết nối, và Prisma không tự chạy lại truy vấn trên kết nối đã chết. Đóng sớm thì không còn kết nối rảnh nào sống tới lúc đó. |

   - Prisma bỏ qua những tham số nó không biết mà không báo lỗi. Vì vậy hãy chép đúng tên tham số: chỉ
     cần gõ sai một chữ là tham số đó mất tác dụng, mà không có dấu hiệu gì.
   - Giữ riêng chuỗi gốc của Neon (chỉ có `sslmode=require&channel_binding=require`) để dùng cho
     `pg_dump` và `psql` ở mục 11. Các tham số như `connection_limit` là của Prisma, `pg_dump` không
     hiểu chúng.
   - Không đưa chuỗi này vào `.env` local và không commit lên git. Nếu lỡ để lộ, vào **Roles → Reset
     password** trên Neon rồi cập nhật lại `DATABASE_URL` trên Render.

---

## 4. Bước 2: deploy API lên Render

1. Đăng ký tại <https://render.com>. Không cần thẻ. Kết nối GitHub và cấp quyền cho repo.
2. Chọn **New → Web Service**, rồi chọn repo.
3. Điền cấu hình:

   | Mục                                | Giá trị                                                                                     |
   | ---------------------------------- | ------------------------------------------------------------------------------------------- |
   | Name                               | `finmate-api`, tạo URL `https://finmate-api.onrender.com`. Nếu tên đã có người dùng, Render sẽ thêm hậu tố, nên hãy ghi lại URL thật. |
   | Language                           | Docker                                                                                      |
   | Branch                             | Nhánh bạn deploy (ví dụ `main` sau khi merge)                                               |
   | Region                             | Singapore, hoặc Oregon (cùng vùng với Neon)                                                 |
   | Root Directory                     | Để trống                                                                                    |
   | Dockerfile Path                    | `./apps/api/Dockerfile`                                                                     |
   | Docker Build Context Directory     | `.`, vì Dockerfile chép file từ gốc repo                                                    |
   | Instance Type                      | **Free**                                                                                    |
   | Health Check Path (mục Advanced)   | `/api/v1/health/live`                                                                       |
   | Auto-Deploy                        | On Commit                                                                                   |

4. Điền các biến môi trường theo mục 4.1.
5. Bấm **Create Web Service**. Lần build đầu mất vài phút. Khi khởi động, container chạy
   `prisma migrate deploy` để tạo toàn bộ bảng trên Neon, rồi chạy `node apps/api/dist/main.js`. Log
   báo thành công trông như sau:
   `FinMate API listening on http://localhost:10000/api/v1 (production)`.
6. Kiểm tra: `curl https://finmate-api.onrender.com/api/v1/health/live` phải trả về `{"status":"ok"}`.

### 4.1 Biến môi trường trên Render

Các key dưới đây **chỉ** đặt trên Render. Không bao giờ đặt chúng dưới dạng `VITE_*`, và không đưa
chúng vào bản build của web.

| Biến                         | Giá trị                                                                       | Ghi chú                                                     |
| ---------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `DATABASE_URL`               | Chuỗi tạo ở bước 1.5                                                          | Bí mật                                                      |
| `JWT_ACCESS_SECRET`          | Chuỗi ngẫu nhiên, ít nhất 32 ký tự                                            | Tạo bằng lệnh bên dưới. Bí mật. Đặt một lần rồi giữ nguyên: secret này còn dùng để ký link huỷ nhận Email Digest, nên đổi secret thì link trong các email đã gửi sẽ hết hiệu lực.                             |
| `WEB_ORIGIN`                 | `https://<pages-project>.pages.dev`                                           | Không có `/` ở cuối. Dùng cho CORS và cho link trong email, thông báo. |
| `COOKIE_SECURE`              | `true`                                                                        | Bắt buộc ở production                                       |
| `SCHEDULER_INTERVAL_MINUTES` | `20`                                                                          | Phải là ước của 60: 15, 20 hoặc 30 (mục 2.4)                                  |
| `LOG_LEVEL`                  | `info`                                                                        |                                                             |
| `GROQ_CLOUD_API_KEY`         | Key Groq                                                                      | Tuỳ chọn. Để trống thì Milo chỉ dùng `rules`.               |
| `CLOUDFLARE_API_TOKEN`       | Token chỉ có quyền **Workers AI**                                             | Tuỳ chọn, phải đi cùng `CLOUDFLARE_ACCOUNT_ID`. Xem mục 4.2. |
| `CLOUDFLARE_ACCOUNT_ID`      | Account ID trên Cloudflare                                                    | Tuỳ chọn.                                                   |
| `MISTRAL_API_KEY`            | Key Mistral                                                                   | Tuỳ chọn. Đọc mục 4.2 **trước khi** đặt.                    |
| `REQUESTY_API_KEY`           | Key Requesty                                                                  | Tuỳ chọn. Đặt tiêu đề cho cuộc trò chuyện với Milo. Requesty lưu nội dung gửi đi 30 ngày; Milo chỉ gửi tin nhắn của bạn, đã ẩn số tiền. |
| `LLM_FALLBACK_ORDER`         | `groq,cloudflare,rules`                                                       | Hai provider này mặc định không lưu prompt. Groq vẫn có thể giữ tới 30 ngày khi điều tra sự cố, nên hãy bật Zero Data Retention ở [Data Controls](https://console.groq.com/settings/data-controls). Để trống thì Milo thử cả Mistral, Gemini, OpenRouter nếu có key. |
| `MILO_LLM_PROVIDER`          | `auto`                                                                        |                                                             |
| `AI_TURN_TIMEOUT_MS`         | Để trống                                                                      | Mặc định `25000`, tối đa `30000`: hết giờ thì Milo trả lời bằng dữ liệu đã có. |
| Web Push, Email              | Xem bước 5                                                                    |                                                             |

```bash
# Tạo JWT_ACCESS_SECRET (64 ký tự)
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Những biến **không** đặt:

- `PORT`: Render tự cấp.
- `NODE_ENV`: Dockerfile đã đặt `production`.
- `UPLOAD_DIR`: mặc định là `/app/uploads`.
- `GEMINI_API_KEY`, `OPENROUTER_API_KEY`: gói miễn phí của hai bên này có thể dùng nội dung prompt để
  cải thiện mô hình, mà prompt thì chứa dữ liệu chi tiêu của bạn. Provider không có key sẽ được bỏ qua.
- `ZALO_*`: tính năng này chưa hoạt động.
- `AGENT_*`, `TRANSCRIPTION_PROVIDER`: Milo không dùng các biến này.
- `SEED_DEMO_DATA`.

Nếu sau này code cần thêm biến mới, hãy thêm biến đó trên Render **trước** khi push. API kiểm tra env
lúc khởi động và sẽ dừng nếu thiếu biến hoặc biến sai.

### 4.2 Cloudflare Workers AI, Mistral và pgvector

**Cloudflare Workers AI** (LLM dự phòng và embeddings cho phần "Ghi nhớ" của Milo):

- Tạo token ở **My Profile → API Tokens**, chỉ cấp quyền **Workers AI**. Đừng dùng lại token deploy
  của Pages. Cần đủ cả token và Account ID, thiếu một trong hai thì Milo bỏ qua Cloudflare.
- Gói Free có 10.000 neuron/ngày, tính lại lúc 00:00 UTC (7:00 sáng giờ Việt Nam). Hết hạn mức thì
  Milo tự bỏ qua Cloudflare đến giờ đó.
- Milo gọi thẳng REST API. **Không** đặt nó sau AI Gateway có bật logging hoặc caching, vì khi đó prompt
  sẽ được lưu lại và không còn Zero Data Retention.

**Mistral**, làm theo đúng thứ tự:

1. Vào [admin.mistral.ai](https://admin.mistral.ai) → **Privacy** → **Anonymous improvement data** và
   **tắt** công tắc. Công tắc của Vibe là mục khác, tắt nó không có tác dụng với API.
2. Sau đó mới đặt `MISTRAL_API_KEY` trên Render.

Theo trang hạn mức của Mistral (đọc ngày 24/12/2026), Free mode không gồm lượt gọi API: key chưa có gói
trả phí hoặc credit sẽ nhận lỗi HTTP 402. Khi đó Milo bỏ qua Mistral và thử lại sau 5 phút, không ảnh
hưởng người dùng. `MISTRAL_API_KEY` chỉ dùng cho chat, không nối vào Mistral OCR.

**pgvector**: migration `20261224010000_add_ai_memories` chạy `CREATE EXTENSION vector`. Neon có sẵn
extension này nên không phải làm gì thêm. Nếu dùng Postgres ở nơi khác, server phải cài pgvector, không
thì migration lỗi và API không khởi động. Ở máy dev, `pnpm db:up` tự build image `docker/db`; volume dữ
liệu cũ vẫn dùng được.

Tạo extension cần quyền superuser (Neon cho phép role mặc định của project). Nếu migration báo
`permission denied to create extension "vector"`, hãy chạy một lần bằng role superuser
`CREATE EXTENSION vector;` trong đúng database đó, rồi
`prisma migrate resolve --rolled-back 20261224010000_add_ai_memories` và chạy lại migration.

---

## 5. Bước 3: deploy web lên Cloudflare Pages

1. Trên Cloudflare dashboard, vào **Workers & Pages → Create → Pages → Connect to Git**, rồi chọn repo.
2. Cấu hình build:

   | Mục                    | Giá trị                                                                              |
   | ---------------------- | ------------------------------------------------------------------------------------ |
   | Project name           | `finmate`, tạo URL `https://finmate.pages.dev`. URL này phải khớp với `WEB_ORIGIN` trên Render. |
   | Production branch      | Cùng nhánh với Render                                                                |
   | Framework preset       | None                                                                                 |
   | Build command          | `pnpm --filter @finmate/contracts build && pnpm --filter @finmate/web build`         |
   | Build output directory | `apps/web/dist`                                                                      |
   | Root directory         | Để trống (gốc repo), để Pages thấy được `pnpm-lock.yaml` và thư mục `functions/`     |

3. Đặt biến môi trường cho Production, và cho Preview nếu bạn dùng:

   | Biến             | Giá trị                                                                   |
   | ---------------- | ------------------------------------------------------------------------- |
   | `NODE_VERSION`   | `22`                                                                      |
   | `PNPM_VERSION`   | `10.34.10`, khớp với `packageManager` trong `package.json`                |
   | `API_ORIGIN`     | `https://finmate-api.onrender.com`: URL thật của Render, không có `/` ở cuối |

   Pages Function đọc `API_ORIGIN` lúc chạy. Thay đổi biến môi trường chỉ có hiệu lực từ lần deploy
   sau, nên mỗi lần đổi biến phải bấm **Retry deployment**. Đừng đặt `VITE_API_BASE_URL`.

4. Bấm **Save and Deploy**. Build mất vài phút, vì Pages cài toàn bộ workspace.
5. Kiểm tra: mở `https://finmate.pages.dev/api/v1/health`, phải thấy `"db":"up"`. Request này đi qua
   proxy và có chạm DB, nên chỉ gọi bằng tay khi cần kiểm tra.

Nếu tên project đã có người dùng, Pages sẽ cấp một URL khác. Lúc đó hãy sửa `WEB_ORIGIN` trên Render
theo URL mới. Nếu sau này gắn tên miền riêng thì cũng phải sửa `WEB_ORIGIN`.

---

## 6. Bước 4: giữ API luôn thức bằng UptimeRobot

1. Đăng ký tại <https://uptimerobot.com> (gói Free).
2. Tạo **New monitor** loại HTTP(s), URL `https://finmate-api.onrender.com/api/v1/health/live`, interval
   **5 minutes**.
   - Gọi thẳng vào Render, không đi qua `pages.dev`, để không tốn hạn mức Workers.
   - **Không** dùng `/api/v1/health`. Route đó có `SELECT 1` và sẽ giữ Neon thức 24/7.
3. Tuỳ chọn: bật cảnh báo qua email khi API không phản hồi.

Có thể dùng cron-job.org (miễn phí) với cùng URL để thay UptimeRobot. Không nên dùng `schedule` của
GitHub Actions để ping: lịch này hay bị trễ, và với repo public sẽ tự tắt sau 60 ngày repo không có
hoạt động.

---

## 7. Bước 5: thông báo (tuỳ chọn)

### 7.1 Web Push

1. Tạo cặp khoá VAPID trên máy bạn:

   ```bash
   npx --yes web-push generate-vapid-keys
   ```

2. Đặt các biến sau trên Render:

   | Biến                      | Giá trị                          |
   | ------------------------- | -------------------------------- |
   | `NOTIFY_WEB_PUSH_ENABLED` | `true`                           |
   | `VAPID_PUBLIC_KEY`        | Public Key                       |
   | `VAPID_PRIVATE_KEY`       | Private Key (bí mật)             |
   | `VAPID_SUBJECT`           | `mailto:<email-của-bạn>`         |

3. Web Push cần HTTPS, và `*.pages.dev` đã có sẵn HTTPS. Service worker là `apps/web/public/sw.js`,
   được phục vụ ở đường dẫn `/sw.js`.
4. Đã dùng cặp khoá nào thì giữ nguyên cặp đó. Nếu đổi khoá, mọi thiết bị đã đăng ký sẽ phải bật lại
   thông báo.

### 7.2 Email qua Resend

1. Đăng ký tại <https://resend.com>, rồi tạo API key có quyền Sending.
2. Đặt các biến sau trên Render:

   | Biến                   | Giá trị                           |
   | ---------------------- | --------------------------------- |
   | `NOTIFY_EMAIL_ENABLED` | `true`                            |
   | `EMAIL_PROVIDER`       | `resend`                          |
   | `EMAIL_FROM`           | `FinMate <onboarding@resend.dev>` |
   | `RESEND_API_KEY`       | Key vừa tạo (bí mật)              |

3. Khi chưa có tên miền riêng đã xác minh, địa chỉ `onboarding@resend.dev` chỉ gửi được tới email của
   chính tài khoản Resend. Vì vậy hãy đăng ký tài khoản FinMate bằng đúng email đó. Khi có tên miền
   riêng, xác minh domain trong Resend rồi đổi `EMAIL_FROM`.

Zalo chưa hoạt động, nên để tắt.

---

## 8. Kiểm tra sau khi deploy

- [ ] `https://<render>/api/v1/health/live` trả về `{"status":"ok"}`.
- [ ] `https://<pages>/api/v1/health` có `"db":"up"`.
- [ ] Đăng nhập lại sau khi F5:
  1. Mở `https://<pages>` và đăng ký tài khoản.
  2. Bấm F5. Bạn phải vẫn đang đăng nhập.
  3. Mở DevTools → Application → Cookies. Phải thấy `finmate_rt` thuộc `<pages>.pages.dev`, path là
     `/api/v1/auth`, có `HttpOnly` và `Secure`.
- [ ] Milo: gửi "cà phê 30k". Câu trả lời hiện ra cùng thẻ đề xuất. Bấm **Lưu**, rồi kiểm tra giao dịch
  có xuất hiện ở trang Giao dịch.
- [ ] Nhắc lịch: tạo một sự kiện bắt đầu sau khoảng 10 phút, chọn nhắc "Khi bắt đầu". Trong vòng
  `SCHEDULER_INTERVAL_MINUTES` phút sau giờ bắt đầu, chuông phải có thông báo. Log Render không được
  có dòng nào chứa `run failed` hoặc `cleanup failed`.
- [ ] Web Push: vào Cài đặt → Thông báo, bấm **Gửi thử**.
- [ ] Email: ở thẻ Email Digest, bấm **Gửi thử tới email của tôi**.
- [ ] Để yên app ít nhất 10 phút rồi dùng lại. App không được báo lỗi, và log không có `P1017` hay
  `Server has closed the connection`.
- [ ] Sau 24 giờ, xem CU-giờ trong ngày ở trang Neon Monitoring/Usage. Với chu kỳ 20 phút, con số nên
  vào khoảng 1,5–2. Hạn mức trung bình là 100 / 31 ≈ **3,2 CU-giờ/ngày**.

---

## 9. Theo dõi CU-giờ của Neon

- Trong Neon Console, mở project → **Monitoring**. Biểu đồ compute phải cho thấy DB dậy theo nhịp
  scheduler và về 0 giữa các nhịp. Trang **Usage/Billing** cho biết số CU-giờ đã dùng trong kỳ.
- Nếu tốn hơn 3,2 CU-giờ/ngày, nghĩa là có thứ đang giữ DB thức. Xem bảng ở mục 12.
- Khi hết 100 CU-giờ, compute bị dừng tới kỳ sau và app sẽ báo lỗi mỗi khi đọc hoặc ghi dữ liệu. Lúc
  đó chỉ có hai cách: chờ sang kỳ mới, hoặc nâng lên gói trả phí. Cách phòng là tăng
  `SCHEDULER_INTERVAL_MINUTES`.

---

## 10. Cập nhật, migration và rollback

- **Deploy bản mới:** push lên nhánh deploy. Render tự build lại API, Pages tự build lại web.
- **Migration:** commit thư mục migration mới như bình thường. Container chạy `prisma migrate deploy`
  mỗi lần khởi động.
  - Nếu migration lỗi, container mới không qua được health check, và Render tiếp tục chạy bản cũ.
  - Prisma ghi nhận migration đó là failed, và các lần deploy sau sẽ dừng ở đúng chỗ đó. Cách xử lý:
    sửa migration, rồi từ máy bạn chạy
    `pnpm --filter @finmate/api exec prisma migrate resolve --rolled-back <tên_migration>`. Lệnh này cần
    `DATABASE_URL` của Neon. Chỉ đặt biến đó tạm thời trong shell, không ghi vào `.env`.
- **Rollback code:**
  - Render: vào **Deploys**, chọn bản cũ, bấm **Rollback**.
  - Pages: vào **Deployments**, chọn bản cũ, bấm **Rollback to this deployment**.
  - Rollback code **không** rollback schema của DB.

---

## 11. Backup hằng đêm (tuỳ chọn, nên có)

Gói Free của Neon chỉ giữ lịch sử khôi phục trong thời gian ngắn. Workflow dưới đây chạy `pg_dump` mỗi
đêm, mã hoá file dump rồi lưu thành artifact trong 30 ngày.

`.github/workflows/db-backup.yml`:

```yaml
name: db-backup
on:
  schedule:
    - cron: '0 18 * * *' # 01:00 giờ Việt Nam
  workflow_dispatch:

jobs:
  backup:
    runs-on: ubuntu-latest
    steps:
      - name: Dump và mã hoá
        env:
          BACKUP_DATABASE_URL: ${{ secrets.BACKUP_DATABASE_URL }}
          BACKUP_PASSPHRASE: ${{ secrets.BACKUP_PASSPHRASE }}
        run: |
          docker run --rm postgres:16-alpine pg_dump "$BACKUP_DATABASE_URL" -Fc > finmate.dump
          gpg --batch --yes --pinentry-mode loopback --passphrase "$BACKUP_PASSPHRASE" \
            --symmetric --cipher-algo AES256 -o finmate.dump.gpg finmate.dump
          rm finmate.dump
      - uses: actions/upload-artifact@v4
        with:
          name: finmate-db-${{ github.run_id }}
          path: finmate.dump.gpg
          retention-days: 30
```

- Tạo hai secret trong GitHub → Settings → Secrets and variables → Actions:
  - `BACKUP_DATABASE_URL`: chuỗi kết nối Neon gốc (chỉ có `sslmode` và `channel_binding`), không có
    tham số nào của Prisma.
  - `BACKUP_PASSPHRASE`: một mật khẩu dài. Lưu nó ở một nơi khác ngoài GitHub, vì mất mật khẩu này là
    không giải mã được backup.
- Bắt buộc phải mã hoá: với repo public, bất kỳ ai đăng nhập GitHub cũng tải được artifact.
- Nếu Neon không chạy Postgres 16, đổi `postgres:16-alpine` cho khớp version. Image này không cần có
  pgvector: `pg_dump`/`pg_restore` chỉ là phía client. Database **đích** thì phải có extension `vector`.
- Mỗi lần backup đánh thức Neon khoảng 5 phút, tức khoảng 0,02 CU-giờ, không đáng kể.
- Lịch `schedule` có thể chạy trễ, và với repo public sẽ tự tắt sau 60 ngày repo không có hoạt động.
  Thỉnh thoảng hãy xem tab Actions.
- Khi khôi phục, đừng ghi đè lên database đang chạy. Hãy khôi phục vào một database mới, kiểm tra,
  rồi mới chuyển API sang:
  1. Trên Neon, vào branch `main` → **Databases → New database**, đặt tên ví dụ `finmate_restore`.
     Database mới dùng chung compute của branch, nên không sinh thêm compute riêng.
  2. Trên máy có Docker, giải mã rồi khôi phục vào database mới:

     ```bash
     gpg -d finmate.dump.gpg > finmate.dump
     docker run --rm -i postgres:16-alpine pg_restore --no-owner \
       -d "<chuỗi Neon gốc, đổi tên database thành finmate_restore>" < finmate.dump
     ```

  3. Kiểm tra dữ liệu. Sau đó trên Render, đổi tên database trong `DATABASE_URL` thành
     `finmate_restore`, lưu lại và deploy lại.
  4. Chỉ xoá database cũ khi đã chắc chắn mọi thứ ổn.

---

## 12. Xử lý sự cố

| Hiện tượng                                                       | Nguyên nhân thường gặp                                                         | Cách xử lý                                                                                                    |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Build Pages báo `Cannot find module '@finmate/contracts'`        | Chưa build contracts                                                            | Dùng đúng build command ở mục 5                                                                               |
| Build Pages dùng sai version Node hoặc pnpm                      | Thiếu biến môi trường                                                           | Đặt `NODE_VERSION` và `PNPM_VERSION`                                                                          |
| `/api/...` trên pages.dev trả về HTML của SPA, hoặc báo `Thiếu API_ORIGIN`      | Thư mục `functions/` không nằm ở Root directory, hoặc thiếu `API_ORIGIN`        | Kiểm tra vị trí thư mục, đặt `API_ORIGIN`, rồi bấm Retry deployment                                           |
| F5 là bị đăng xuất                                               | Đang mở thẳng URL onrender.com, hoặc sai `COOKIE_SECURE` / `WEB_ORIGIN`         | Luôn dùng URL pages.dev. Kiểm tra cookie `finmate_rt`.                                                       |
| Deploy trên Render hỏng ở bước health check                      | Sai Health Check Path, hoặc API không khởi động được                            | Xem Logs. Nguyên nhân thường là thiếu hoặc sai biến env, hoặc `migrate deploy` bị lỗi.                       |
| `P1001 Can't reach database server`                              | Sai host, thiếu `sslmode=require`, hoặc Neon dậy chậm                           | Kiểm tra chuỗi kết nối và tham số `connect_timeout=15`                                                        |
| Lỗi TLS, certificate hoặc channel binding lúc khởi động                           | Do `sslaccept=strict` hoặc `channel_binding=require`                                                           | Bỏ `sslaccept=strict` khỏi `DATABASE_URL` trước. Nếu vẫn lỗi, bỏ tiếp `channel_binding=require`. Kết nối vẫn được mã hoá nhờ `sslmode=require`.                                                                     |
| `P1017` hoặc `Server has closed the connection` sau khi app để yên | Neon ngủ và cắt kết nối rảnh                                                    | Kiểm tra có `max_idle_connection_lifetime=60` trong `DATABASE_URL`. Nếu vẫn lỗi, cần thêm cơ chế chạy lại truy vấn trong `PrismaService`. |
| Lần đầu mở app phải chờ khoảng 1 phút                            | Render đang ngủ                                                                 | Kiểm tra monitor UptimeRobot                                                                                  |
| Neon tốn hơn 3,2 CU-giờ/ngày                                     | Có thứ gọi DB đều đặn                                                           | Xem bên dưới bảng                                                                                             |
| Cloudflare báo lỗi 1027                                          | Vượt 100.000 request/ngày của Workers Free                                      | Thường do client gọi API liên tục. Hạn mức được đặt lại mỗi ngày.                                             |
| File đính kèm báo không tìm thấy                                 | Render restart hoặc deploy đã xoá ổ đĩa                                         | Xem mục 2.5                                                                                                   |
| Render báo hết giờ Free                                          | Workspace có thêm dịch vụ Free khác                                             | Chỉ giữ một dịch vụ Free                                                                                      |
| Không nhận được email                                            | `onboarding@resend.dev` chỉ gửi được tới email chủ tài khoản Resend             | Xem mục 7.2                                                                                                   |

Nếu Neon tốn hơn 3,2 CU-giờ/ngày, kiểm tra lần lượt:

- Health check của Render hoặc UptimeRobot đang trỏ vào `/health` thay vì `/health/live`.
- Chưa đặt `SCHEDULER_INTERVAL_MINUTES`.
- Máy dev đang trỏ vào Neon.
- Có tab FinMate mở và hiển thị cả ngày.
- Compute đang autoscale lên trên 0,25 CU.

---

## 13. Rủi ro và giới hạn

| Rủi ro                                             | Ảnh hưởng                                                                                  | Giảm thiểu                                                                                     |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Hết 100 CU-giờ của Neon                            | DB bị dừng tới kỳ sau, app không dùng được                                                 | Chu kỳ scheduler từ 15 phút trở lên, dùng route liveness, theo dõi như mục 9                    |
| Hết 750 giờ của Render                             | API bị tạm ngưng tới kỳ sau                                                                | Mỗi workspace chỉ một dịch vụ Free                                                             |
| Render restart bất kỳ lúc nào                      | Mất khoảng 1 phút, mất file đính kèm, một nhịp scheduler bị trễ                            | Mục 2.5                                                                                        |
| Nhắc lịch và Email Digest trễ tới một chu kỳ        | Với chu kỳ 20 phút, lời nhắc "15 phút trước" có thể tới sau giờ bắt đầu                     | Chọn chu kỳ 15 phút nếu cần đúng giờ hơn                                                       |
| Ai có URL cũng đăng ký được tài khoản              | Người lạ dùng hết hạn mức LLM, CU-giờ và email                                             | Đăng ký chỉ được 5 lần/giờ. Sau khi tạo xong tài khoản của bạn, có thể thêm cờ tắt đăng ký (code chưa có). |
| Dữ liệu chi tiêu đi qua LLM miễn phí               | Prompt chứa dữ liệu cá nhân                                                                | Chỉ dùng Groq và Cloudflare Workers AI. Để trống Gemini và OpenRouter; Mistral xem mục 4.2.    |
| Điều khoản gói Free thay đổi                       | Có thể phải chuyển nhà cung cấp                                                            | Kiểm tra định kỳ và giữ backup (mục 11)                                                        |

---

## 14. Nguồn tham khảo

- Render Free: <https://render.com/docs/free>
- Các gói của Neon: <https://neon.com/docs/introduction/plans>
- Giới hạn gói Free của Neon: <https://neon.com/faqs/free-plan-limits-and-quotas>
- Vòng đời compute của Neon (scale to zero): <https://neon.com/docs/introduction/compute-lifecycle>
- Kết nối Neon từ Prisma: <https://neon.com/docs/guides/prisma>
- Giá Cloudflare Pages Functions: <https://developers.cloudflare.com/pages/functions/pricing/>
- Giới hạn Workers: <https://developers.cloudflare.com/workers/platform/limits/>
- Build image của Cloudflare Pages: <https://developers.cloudflare.com/pages/configuration/build-image/>
- File `_headers` của Cloudflare Pages: <https://developers.cloudflare.com/pages/configuration/headers/>
- Routing của Pages Functions: <https://developers.cloudflare.com/pages/functions/routing/>
- Prisma 6, connector PostgreSQL: <https://www.prisma.io/docs/orm/v6/overview/databases/postgresql>
- Prisma 6, kết nối database: <https://www.prisma.io/docs/orm/v6/prisma-client/setup-and-configuration/databases-connections>
- Prisma, connection pool (có bảng tham số URL của v6, gồm `max_idle_connection_lifetime` mặc định
  300 giây): <https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/databases-connections/connection-pool>
- Thảo luận về Prisma và timeout khi kết nối Neon: <https://github.com/prisma/orm/discussions/24490>
- Hạn mức của Resend: <https://resend.com/docs/knowledge-base/account-quotas-and-limits>
- Cloudflare R2: <https://www.cloudflare.com/developer-platform/products/r2/>
