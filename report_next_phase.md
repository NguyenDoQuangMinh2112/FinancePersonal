# FinMate — Phân tích next phase: Agent & Page cần bổ sung

> **Ngày:** 2026-12-22  
> **Phạm vi:** đối chiếu codebase hiện tại (`apps/api`, `apps/web`, `packages/contracts`, Prisma schema) với các spec đã duyệt trong `docs/PRD.md`, `docs/DESIGN_SYSTEM.md` và `docs/DEVELOPMENT_ROADMAP.md` (gồm D20/D21).  
> **Mục tiêu:** xác định page nào cần làm tiếp, agent nào thực sự cần thêm, thứ tự ưu tiên và ranh giới an toàn trước khi mở rộng AI.

---

## 1. Tóm tắt điều hành

**Kết luận ngắn:** next phase không nên bắt đầu bằng việc tạo thêm nhiều chatbot/agent mới. Ưu tiên số 1 là **hoàn thiện các page nghiệp vụ còn thiếu và sửa các page đang lệch dữ liệu**, vì phần lớn backend cho tài chính cá nhân đã có sẵn. Sau đó mới mở rộng Milo thành **1 Supervisor + các domain agent dùng chung tool/proposal/orchestrator**, không tách mỗi agent thành một chatbot hay một page riêng. Bổ sung thêm **1 scheduled agent gửi email báo cáo định kỳ cho chính chủ tài khoản — Milo Email Digest** — ở Phase C, sau khi có hạ tầng D14/D21 Email.

### 1.1. Mười một kết luận chính

1. **Backend đã đi trước frontend khá xa.** Các module `accounts`, `transactions`, `transfers`, `budgets`, `reporting`, `forecast`, `recurring-transactions`, `activity`, `categories` đều đã có API, nhưng phần lớn chưa có page tương ứng.
2. **Rủi ro dữ liệu lớn nhất hiện tại:** `/goals` và `/savings` vẫn đọc/ghi `localStorage` (`useGoals.ts`, `goal-storage.ts`), trong khi backend `annual-goals` / `savings-goals`, dashboard, báo cáo và tool của Milo đọc dữ liệu PostgreSQL. Người dùng có thể thấy hai con số khác nhau cho cùng một mục tiêu. **Phải sửa trước khi làm agent cho mục tiêu/tiết kiệm.**
3. **`/budgets` hiện chỉ là hạn mức chi tiêu ngày.** Ngân sách tháng theo danh mục đã có backend (`/budgets` CRUD + `BudgetsService`) và đang được dashboard/tool dùng, nhưng chưa có UI.
4. **Các page đã có route nhưng đang là placeholder trên sidebar:** “Giao dịch”, “Tài khoản”, “Báo cáo”. Các page có backend nhưng chưa có route: `/transactions`, `/transactions/:id`, `/accounts`, `/accounts/:id`, `/reports`, `/forecast`, `/financial`, `/activity`.
5. **Milo hiện là một assistant tổng quát**, dùng `ToolRegistryService.selectForIntent()` chọn tool theo nhóm từ khóa regex. Có **11 tool L0 + 1 tool L2 `propose_transaction`**, chưa có supervisor/domain routing thực sự, chưa có tool cho báo cáo tháng/năm, forecast, recurring, daily budget, chi tiết sự kiện hay ngân sách đề xuất.
6. **L2 hiện chỉ có `propose_transaction`.** `ProposalService` đang hard-code `actionType === 'create_transaction'`. Nếu mở rộng L2 sang event/budget/goal/shopping, cần tổng quát hóa proposal executor và vẫn giữ nguyên tắc **chỉ tạo draft/proposal, người dùng xác nhận mới ghi DB**.
7. **D20 chưa được triển khai đầy đủ.** Calendar hiện có engine ngày lễ + `POST /events/ai-plan-holiday` (preview) + dialog tạo sự kiện thủ công, nhưng chưa có catalog endpoint/import idempotent, chưa có cột `holidayKey` trong Prisma, chưa có bảng `agent_event_drafts` và chưa có mode “Sự kiện” trong `/assistant`.
8. **D14/D21 (notifications) chưa có nền tảng backend.** Prisma chưa có `Notification`, `NotificationPreference`, `NotificationDelivery`; chưa có module/job notifications; `HeaderControls` chỉ nhận mảng demo rỗng từ `shellData`. Vì vậy không nên làm UI chuông thông báo trước khi có module nền.
9. **Attachment chưa có trong schema/API.** Các page transaction/event detail chưa thể làm upload file thật cho tới khi bổ sung model + storage + endpoint.
10. **Không nên làm ngay “Du lịch”, “Công nợ & Quỹ”, “Khoản khác”.** Đây là các mục ngoài scope v1 hoặc chưa có backend; giữ trạng thái “Sắp ra mắt” (hoặc ẩn) và xử lý nhu cầu du lịch thông qua Event + cost line + shopping + checklist.
11. **Email báo cáo tự động cho chính người dùng chưa có trong backend/D21.** Đề xuất thêm **Milo Email Digest** (scheduled agent tất định, không phải chatbot) ở Phase C, ngay sau D14/D21 Email: gửi theo lịch/timezone của chính chủ tài khoản, mặc định tắt và phải opt-in, chỉ gửi tới email tài khoản (không CC/BCC), chống trùng theo kỳ, ghi in-app notification + delivery ledger. Mặc định giữ D21/BR-39: email chỉ chứa copy chung + deep link vào `/reports`; nếu muốn email chứa số liệu tổng hợp hoặc PDF thì phải chốt quyết định mới và cập nhật D21 trước.

### 1.2. Đề xuất ưu tiên tổng quát

| Ưu tiên                                         | Page / nền tảng                                                                                                                                                                                                                  | Agent                                                                                                                                        |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **P0 — sửa nền & dùng được vòng lặp tài chính** | Chuyển `/goals`, `/savings`, `/savings/:id` sang API thật; `/transactions`, `/transactions/:id`; `/accounts`, `/accounts/:id`; bổ sung tab ngân sách tháng vào `/budgets`; thêm tab Danh mục + Giao dịch định kỳ vào `/settings` | Supervisor/router; Milo Sổ giao dịch & Tài khoản; Milo Ngân sách & Chi tiêu; Milo Mục tiêu & Tiết kiệm                                       |
| **P1 — hoàn thiện phân tích & kế hoạch**        | `/reports`, `/forecast`, `/financial`, `/activity`; nâng cấp `/calendar`, `/events/:id`, `/assistant` theo D20                                                                                                                   | Milo Dự báo & What-if; Milo Sự kiện & Ngày lễ; Milo Báo cáo tháng (có thể gộp vào Ngân sách & Chi tiêu)                                      |
| **P2 — chuyên sâu & chủ động**                  | Tab Thông báo trong `/settings` (gồm card “Báo cáo qua email”), chuông thông báo, attachment; tinh chỉnh `/shopping`, `/events/:id`                                                                                              | Milo Mua sắm; Milo Định kỳ & Đăng ký; **Milo Email Digest** (sau D14/D21 Email); Notification Engine (tất định, không phải LLM agent tự trị) |

---

## 2. Hiện trạng thực tế của codebase

### 2.1. Backend đã có gì

| Module / API             | Hiện trạng backend                                                                                                      | Frontend hiện tại                                            | Khoảng trống chính                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `auth`, `users`          | Register/login/refresh/logout, đổi mật khẩu, cập nhật hồ sơ                                                             | Login, Register, Onboarding, Settings profile/security       | Thiếu tab Danh mục, Giao dịch định kỳ, Thông báo, Dữ liệu & quyền riêng tư                                        |
| `categories`             | CRUD danh mục; register seed sẵn 15 danh mục                                                                            | Chỉ dùng gián tiếp trong budget/shopping/assistant           | Chưa có UI quản lý danh mục                                                                                       |
| `accounts`               | CRUD, archive, `GET /accounts/:id/activity`                                                                             | Onboarding có thể tạo tài khoản đầu tiên                     | Chưa có `/accounts`, `/accounts/:id`, chưa nối UI chuyển khoản                                                    |
| `transactions`           | CRUD, filter/search/pagination, `dryRun` cảnh báo overdraft, refund                                                     | Chỉ được tạo qua duyệt proposal của Milo hoặc mua sắm        | Chưa có `/transactions`, `/transactions/:id`, form thêm/sửa/hoàn tiền; chưa có attachment                         |
| `transfers`              | CRUD chuyển khoản nội bộ                                                                                                | Chưa có UI                                                   | Cần transfer dialog trong `/accounts`                                                                             |
| `budgets`                | CRUD ngân sách tháng + items, so sánh actual/planned, status OK/WARNING/OVER                                            | `/budgets` **chưa dùng** API này                             | Thiếu UI ngân sách tháng; cần tách rõ với daily budget                                                            |
| `daily-budget`           | `GET/PATCH /daily-budget-config`                                                                                        | `/budgets` hiện là hạn mức chi tiêu ngày                     | Chưa có tool cho Milo đọc daily budget; nên đặt thành tab riêng                                                   |
| `annual-goals`           | CRUD, count-progress, tổng hợp tiến độ, mục tiêu tiết kiệm năm                                                          | `/goals` dùng `localStorage` (`useGoals`, `goal-storage.ts`) | **Lệch dữ liệu với dashboard/API/tool**                                                                           |
| `savings-goals`          | CRUD, contribution/withdrawal, lịch sử đóng góp, summary                                                                | `/savings`, `/savings/:id` dùng `localStorage`               | **Lệch dữ liệu với API/tool**                                                                                     |
| `events`                 | CRUD, cost lines, schedule, checklist, link/create transaction, `upcoming-holidays`, `ai-plan-holiday` preview          | Calendar & Event Detail đã nối API                           | Chưa có D20 import/catalog/event draft; UI chưa nối `link-transaction` / `create-transaction`; chưa có attachment |
| `shopping`               | CRUD, mark-purchased, revert-purchase                                                                                   | `/shopping` đã nối API; Event Detail có liên kết mua sắm     | Cần tinh chỉnh liên kết với transaction/event và agent gợi ý                                                      |
| `recurring-transactions` | CRUD, pause/resume, occurrences, scheduler `setInterval`                                                                | Chưa có UI                                                   | Cần tab “Giao dịch định kỳ” trong `/settings`; chưa nối thông báo                                                 |
| `reporting`              | `/dashboard`, `/reports/monthly`, `/reports/annual`, export XLSX/PDF, `/forecast/simulate`                              | Chỉ `/dashboard` được nối                                    | Thiếu `/reports`, `/forecast`, `/financial`                                                                       |
| `activity`               | `GET /activity`                                                                                                         | Chưa có page; dashboard API có trả `recentActivity`          | Thiếu `/activity` và khối hoạt động gần đây đầy đủ                                                                |
| `ai`                     | SSE chat, conversations, approve/reject proposal; 12 tool (11 L0 + 1 L2)                                                | `/assistant` chat, proposal review card                      | Thiếu supervisor/domain agents, nhiều tool L0, event mode, rate limit riêng, eval tiếng Việt                      |
| Notifications            | **Chưa có** module/bảng/API/job                                                                                         | Chuông nhận `notifications: []` từ `shellData`               | Cần làm nền tảng D14 trước, rồi D21                                                                               |
| Email digest             | **Chưa có** job/template/preference/API; D21 hiện mới có Email channel cho notification và chưa có type `REPORT_DIGEST` | Chưa có card cấu hình trong Settings                         | Scheduled job + contract + UI card trong `/settings?tab=notifications` (xem §4.3.11)                              |
| Attachments              | **Chưa có model** trong Prisma                                                                                          | Chưa có UI upload                                            | Để P2, sau khi bổ sung backend                                                                                    |

### 2.2. Frontend routes hiện tại và routes còn thiếu

**Đang có route:**

`/login`, `/register`, `/onboarding`, `/dashboard`, `/assistant`, `/budgets`, `/goals`, `/savings`, `/savings/:id`, `/calendar`, `/events/:id`, `/shopping`, `/settings`.

**Có trong spec nhưng chưa có route hoặc chưa nối:**

- `/transactions`, `/transactions/:id`
- `/accounts`, `/accounts/:id`
- `/reports`
- `/forecast`
- `/financial`
- `/activity`
- Trong `/settings`: các tab `categories`, `recurring`, `notifications`, `data` (hiện chỉ có `profile`, `security`)

**Sidebar hiện tại (`Sidebar.tsx`):**

- Đã là link thật: Dashboard, Trợ lý AI, Ngân sách, Lịch & Sự kiện, Mua sắm, Mục tiêu năm, Tiết kiệm, Cài đặt.
- Đang là nút placeholder “sẽ ra mắt”: Giao dịch, Tài khoản, Báo cáo.
- Đang disabled “Sắp ra mắt”: Du lịch, Công nợ & Quỹ, Khoản khác.

### 2.3. Khoảng trống nền tảng cần biết trước khi lên kế hoạch

1. **Chưa có `agent_captures` / `agent_draft_items`.** Milo chat hiện tạo `AiActionProposal` đơn lẻ qua `propose_transaction`; chưa có luồng capture nhiều mục, lịch sử capture PENDING/CONFIRMED/DISCARDED/EXPIRED như PRD D17/D19 mô tả. Nếu muốn Quick Capture trên Dashboard và lịch sử bản nháp đầy đủ, cần chốt một pipeline thống nhất (xem §5.3).
2. **Chưa có `events.holiday_key`, `agent_event_drafts`.** D20 cần migration mới và các endpoint `/calendar/holidays`, `/calendar/holidays/import`, `/assistant/event-drafts`.
3. **Chưa có notifications tables/jobs.** D14/D21 cần `notifications`, `notification_preferences`, `web_push_subscriptions`, `zalo_link_states`, `notification_deliveries` và job định kỳ.
4. **`ToolRegistryService` đang chọn tool theo regex từ khóa.** Cách này tiết kiệm token nhưng dễ bỏ sót cách diễn đạt tiếng Việt và sẽ càng rủi ro khi thêm nhiều domain tool. Cần supervisor/router tốt hơn trước khi mở rộng số tool.
5. **`ProposalService` mới hỗ trợ một `actionType`.** Cần registry xử lý proposal theo loại hành động nếu mở L2, nhưng không được phá vỡ các bất biến: validate lại payload, hash, claim `PENDING` nguyên tử, ghi activity log, chống double-confirm.

---

## 3. Page cần bổ sung / hoàn thiện

### 3.1. Nguyên tắc ưu tiên

- **Không làm page mới khi backend chưa có dữ liệu thật** (trừ khi làm luôn backend như D20/D21).
- **Page phải là nơi người dùng kiểm tra được hành động của Milo:** giao dịch Milo đề xuất phải xem/sửa/refund được ở `/transactions`; mục tiêu Milo đọc phải khớp page `/goals`, `/savings`.
- **Tách rõ hai khái niệm ngân sách:** “Ngân sách tháng theo danh mục” (`budgets`) và “Hạn mức chi tiêu ngày” (`daily-budget-config`). Không trộn công thức hoặc số liệu.
- **Dùng lại contract và API sẵn có** (`packages/contracts/src/reporting.ts`, `goals.ts`, `accounts.ts`, `transactions.ts`...) trước khi tạo API mới.

### 3.2. P0 — Bắt buộc làm trước

| Route / Page                                       | Hiện trạng                    | Việc cần làm                                                                                                                                                                                                 | Backend sẵn có                                           |
| -------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `/goals`, `/savings`, `/savings/:id` (đã có route) | UI đang dùng `localStorage`   | **Chuyển toàn bộ sang API thật**; bỏ/cô lập preview store; giữ đúng loading/empty/error; nối contribution/withdrawal bằng transfer; đồng bộ cache với dashboard                                              | `annual-goals`, `savings-goals`, `savings-contributions` |
| `/transactions`                                    | Chưa có                       | Danh sách, search/filter theo ngày/loại/danh mục/tài khoản/số tiền, phân trang, tạo/sửa/xóa, refund, cảnh báo `dryRun`, hiển thị liên kết sự kiện/mua sắm/assistant; deep link từ dashboard/assistant        | `transactions`, `categories`, `accounts`                 |
| `/transactions/:id`                                | Chưa có                       | Chi tiết giao dịch, lịch sử hoàn tiền, liên kết sự kiện/mua sắm, trạng thái liên kết; nút sửa/xóa/refund; ghi chú                                                                                            | `transactions`, refunds; attachment để P2                |
| `/accounts`                                        | Chưa có                       | Danh sách tài khoản, tổng tài sản ròng/tiền khả dụng/số dư tiết kiệm, thêm/sửa/archive, transfer dialog                                                                                                      | `accounts`, `transfers`                                  |
| `/accounts/:id`                                    | Chưa có                       | Hero số dư, cơ cấu số dư (opening, income, refund, expense, transfer vào/ra), bảng hoạt động hợp nhất + số dư chạy, phân trang                                                                               | `accounts/:id`, `accounts/:id/activity`, `transfers`     |
| `/budgets` (đã có route)                           | Chỉ có giao diện daily budget | Thêm tab **“Ngân sách tháng”** (period picker, tạo/sửa/xóa, sao chép tháng trước, actual/planned/status, unbudgeted) và giữ tab **“Hạn mức ngày”** cho daily budget; URL sync `?tab=&year=&month=`           | `budgets`, `daily-budget-config`, `reports/monthly`      |
| `/settings` (đã có route)                          | Chỉ profile/security          | Thêm tab **Danh mục** (CRUD, system category guard, archive/delete rules) và **Giao dịch định kỳ** (list, tạo/sửa, pause/resume, xem occurrences, xóa); sau đó mới thêm Thông báo / Dữ liệu & quyền riêng tư | `categories`, `recurring-transactions`                   |

**Lý do P0:** đây là vòng lặp cơ bản “tài khoản → giao dịch → ngân sách → mục tiêu → báo cáo”. Nếu thiếu các page này thì Milo tạo giao dịch xong người dùng không có chỗ kiểm tra, còn dashboard/tool có thể hiển thị dữ liệu khác với `/goals`/`/savings`.

### 3.3. P1 — Nên làm trong next phase

| Route / Page             | Việc cần làm                                                                                                                                                                                                                         | Backend sẵn có                                                                                                                                                             | Ghi chú                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `/reports`               | Tab Tháng/Năm, PeriodPicker, summary KPI, bảng ngân sách, phân bổ danh mục, best/worst month, xuất XLSX/PDF bằng authenticated fetch; URL sync                                                                                       | `GET /reports/monthly`, `/reports/annual`, `.../export`                                                                                                                    | Backend đã hoàn chỉnh, chủ yếu là UI + error/loading/export states    |
| `/forecast`              | Assumptions panel (horizon, trailing/custom baseline, opening balance, safety buffer, include shopping/events, adjustments), chạy `POST /forecast/simulate`, KPI, biểu đồ, bảng tháng, annual assessment, cảnh báo “chỉ là ước tính” | `POST /forecast/simulate`                                                                                                                                                  | Không ghi DB; cần stale-result flow khi sửa input                     |
| `/financial`             | Tổng quan tháng: KPI, xu hướng 12 tháng, tổng quan tài khoản, chi tiêu theo danh mục, so sánh tháng trước; link sang `/reports`                                                                                                      | `reporting`, `accounts`, `reports/monthly                                                                                                                                  | annual`                                                               | Có thể giảm scope bằng cách gộp vào `/reports` nếu ưu tiên thấp, nhưng vẫn nên có route theo spec |
| `/activity`              | Activity feed có phân trang/load-more, lọc theo loại nếu cần; là nơi giải thích “ai làm gì” (assistant confirm, shopping purchase, budget, goal...)                                                                                  | `GET /activity`                                                                                                                                                            | Nối với notification bell khi có D14                                  |
| `/calendar` (nâng cấp)   | D20: card “Ngày lễ Việt Nam” theo năm, chọn/add selected hoặc add all, `alreadyAdded`/`Xem sự kiện`, nhắc trước mặc định 1 ngày; nút “Tạo bằng trợ lý” mở event draft composer                                                       | Cần bổ sung backend D20 (`/calendar/holidays`, `/calendar/holidays/import`); hiện có `/events/upcoming-holidays` và `/events/ai-plan-holiday` preview                      | Không để AI tự tính ngày âm lịch; ngày lễ resolve từ catalog tất định |
| `/events/:id` (nâng cấp) | Hoàn thiện UI liên kết khoản chi có sẵn / tạo giao dịch từ cost line (backend đã có `POST /event-expenses/:id/link-transaction`, `POST /event-expenses/:id/create-transaction`); rà soát tab Mua sắm, Ghi chú; attachment để P2      | `events` + event expense/schedule/checklist APIs                                                                                                                           | Không tự động sửa ledger ngoài hành động người dùng                   |
| `/assistant` (nâng cấp)  | Thêm mode **Chi tiêu                                                                                                                                                                                                                 | Sự kiện** (D20), lịch sử event draft, card review event draft, trạng thái source “Theo danh mục ngày lễ Việt Nam”, gợi ý câu hỏi theo domain; hiển thị tool/status rõ ràng | `ai` hiện có + cần `agent_event_drafts` D20                           | Giữ một giao diện Milo duy nhất, không tạo nhiều chatbot/page riêng cho từng agent                |
| `/dashboard` (nâng cấp)  | Thêm Quick Capture card đúng spec (hoặc CTA mở `/assistant` nếu chưa làm pipeline capture), khối hoạt động gần đây, deep link tới các page mới; sửa cảnh báo đang dẫn tới page chưa có                                               | `GET /dashboard` đã trả `recentActivity`, `alerts`, `annualSavings`                                                                                                        | Quick Capture nên làm sau khi chốt pipeline capture ở §5.3            |

### 3.4. P2 — Sau khi nền ổn định

| Hạng mục                                                     | Nội dung                                                                                                                                                                                                                                                     | Điều kiện                                                              |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `/settings?tab=notifications` + chuông thông báo             | D21 UI: In-app luôn bật, Web Push/Email/Zalo mặc định tắt, type toggles, quiet hours, test, delivery history, retry; payload ngoài chỉ chứa nội dung chung + link                                                                                            | Cần backend D14 + D21 trước                                            |
| Card “Báo cáo qua email” trong `/settings?tab=notifications` | Cấu hình Milo Email Digest: tắt mặc định, bật opt-in, tần suất tháng/tuần, ngày giờ gửi theo timezone, email nhận read-only từ tài khoản, xem trước trong app, gửi thử tới chính mình, lịch sử gửi, hủy nhận; thêm CTA “Nhận báo cáo qua email” ở `/reports` | Cần D14/D21 Email + preference/delivery + contract digest; xem §4.3.11 |
| Attachment UI                                                | Upload/download tệp cho transaction/event; giới hạn dung lượng/loại tệp                                                                                                                                                                                      | Cần bổ sung Prisma model + storage + endpoint (hiện chưa có)           |
| `/shopping` nâng cấp                                         | Gợi ý mua sắm theo ngân sách, liên kết rõ với transaction/event, hiển thị “đã mua” và hoàn tác an toàn                                                                                                                                                       | UI hiện tại đã nối API; chủ yếu bổ sung trải nghiệm/agent              |
| Notification center đầy đủ (nếu cần)                         | Có thể dùng bell panel + `/activity`; nếu cần route riêng `/notifications` thì thêm sau                                                                                                                                                                      | Không bắt buộc theo DESIGN_SYSTEM hiện tại                             |

### 3.5. Không nên làm ngay

- **Du lịch, Công nợ & Quỹ, Khoản khác:** chưa có module backend và nằm ngoài scope v1; giữ disabled hoặc ẩn khỏi sidebar. Nhu cầu du lịch có thể dùng Event (cost lines, schedule, checklist, shopping, notes).
- **Màn hình riêng cho từng agent:** không cần. Agent là năng lực bên trong Milo; UI dùng chung `/assistant`, card gợi ý trên dashboard và deep link tới module liên quan.
- **Upload tệp, notifications, external channels:** không làm UI trước backend vì sẽ tạo trạng thái giả hoặc phải hard-code demo.

---

## 4. Agent cần bổ sung

### 4.1. Kiến trúc đề xuất: 1 Supervisor + các domain agent

Giữ **một Milo duy nhất** ở UI (`/assistant`), nhưng tách phần điều phối và xử lý theo domain:

```text
User message
  → Supervisor / Router (xác định domain + tool pack, xử lý đa ý định)
  → Domain Agent (system prompt + tool subset + rules fallback + response format)
  → L0 read/compute tool → trả số liệu tất định
  → L1 preview (không ghi DB)
  → L2 proposal/draft (chỉ tạo PENDING, chờ người dùng xác nhận)
  → Proposal/Draft confirm → gọi service nghiệp vụ trong transaction + activity log
```

**Điểm quan trọng:**

- Các agent dùng chung `AiOrchestratorService`, `LlmGatewayService`, `ToolRegistryService`, `ProposalService` (hoặc một `ProposalExecutorRegistry` mới), `ActivityService` và SSE events.
- Không tạo một LLM client/API key riêng cho từng agent; vẫn dùng chuỗi fallback hiện tại `Groq → Gemini → OpenRouter → rules`.
- `Supervisor` không chỉ là keyword regex; nên kết hợp **deterministic router** cho intent rõ ràng + **LLM classification** cho câu mơ hồ, rồi chỉ gửi schema của 1–3 tool pack liên quan để tiết kiệm token.
- Mọi agent đều phải có rules fallback tối thiểu (hoặc trả lời lịch sự khi provider lỗi), không được bịa số.
- Kết quả tool trả về nên có cấu trúc ổn định + `uiPayloads` (summary card, chart, bảng) để UI render nhất quán.
- Ngoài các domain agent trong chat, Phase C có thêm **Milo Email Digest** — scheduled agent chạy theo lịch, không nhận câu lệnh chat tự do, không ghi sổ tài chính; dùng chung `ReportsService`, `NotificationDispatcher`/email adapter, delivery ledger và preference/settings (chi tiết §4.3.11).

### 4.2. Danh sách agent đề xuất

| #   | Agent                                          | Vai trò chính                                                                                                                                                                                                                      | Mức ưu tiên                                                | Page / điểm vào                                                                                           |
| --- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 0   | **Milo Supervisor**                            | Phân loại ý định, chọn domain agent/tool pack, xử lý câu hỏi nhiều domain, tổng hợp câu trả lời, điều phối fallback                                                                                                                | **P0**                                                     | `/assistant` (không cần page riêng)                                                                       |
| 1   | **Milo Sổ giao dịch & Tài khoản**              | Hỏi chi tiêu/thu nhập/giao dịch/số dư; tạo proposal giao dịch; giải thích giao dịch, tài khoản, chuyển khoản                                                                                                                       | **P0**                                                     | `/assistant`, `/transactions`, `/accounts`, dashboard                                                     |
| 2   | **Milo Ngân sách & Chi tiêu**                  | Đọc ngân sách tháng/ngày, so sánh kỳ, cảnh báo vượt, ước tính tác động khoản chi, gợi ý tiết kiệm                                                                                                                                  | **P0**                                                     | `/assistant`, `/budgets`, dashboard                                                                       |
| 3   | **Milo Mục tiêu & Tiết kiệm**                  | Tiến độ mục tiêu năm, số tiền cần tiết kiệm mỗi tháng, quỹ tiết kiệm, hạn chót, gợi ý điều chỉnh                                                                                                                                   | **P0** (sau khi sửa localStorage)                          | `/assistant`, `/goals`, `/savings`                                                                        |
| 4   | **Milo Dự báo & What-if**                      | Mô phỏng forecast, so sánh kịch bản mua/thu nhập/chi tiêu, annual assessment; không ghi DB                                                                                                                                         | **P1**                                                     | `/assistant`, `/forecast`                                                                                 |
| 5   | **Milo Sự kiện & Ngày lễ**                     | Tìm sự kiện/ngày lễ sắp tới, lập kế hoạch chi phí sự kiện, tạo event draft D20, giải thích checklist/ngân sách dự kiến                                                                                                             | **P1**                                                     | `/assistant?mode=event`, `/calendar`, `/events/:id`                                                       |
| 6   | **Milo Báo cáo tháng**                         | Tóm tắt báo cáo tháng/năm, chỉ ra điểm tăng/giảm, ngân sách chưa phân bổ, best/worst month, chuẩn bị xuất báo cáo                                                                                                                  | **P1–P2** (có thể gộp vào agent Ngân sách & Chi tiêu)      | `/assistant`, `/reports`, `/financial`                                                                    |
| 7   | **Milo Mua sắm**                               | Đọc danh sách mua sắm, ưu tiên món cần mua, đánh giá tác động lên ngân sách/số dư, nhắc món quá hạn                                                                                                                                | **P2** (có thể là sub-skill của Budget agent)              | `/assistant`, `/shopping`                                                                                 |
| 8   | **Milo Định kỳ & Đăng ký**                     | Tổng hợp chi phí định kỳ, khoản sắp đến hạn, quy tắc tạm dừng, cảnh báo trùng lặp/đăng ký không dùng                                                                                                                               | **P2**                                                     | `/assistant`, `/settings?tab=recurring`                                                                   |
| 9   | **Notification Engine (không phải LLM agent)** | Sinh thông báo tất định: nhắc sự kiện, ngưỡng ngân sách, mua sắm đến hạn, mục tiêu đến hạn, giao dịch định kỳ; in-app trước, external sau                                                                                          | **P2** (D14/D21)                                           | Chuông thông báo, `/activity`, `/settings?tab=notifications`                                              |
| 10  | **Milo Email Digest (scheduled agent)**        | Tự động tổng hợp báo cáo định kỳ (mặc định tháng, tùy chọn tuần) từ service tất định và gửi email tới **chính email tài khoản** theo lịch; ghi in-app notification + delivery ledger; không nhận người nhận hay nội dung từ prompt | **P2** — ưu tiên cao trong Phase C, ngay sau D14/D21 Email | `/settings?tab=notifications` (card “Báo cáo qua email”), `/reports` (CTA), email deep link về `/reports` |

> Ghi chú: **Không nên giao việc sinh số liệu tài chính cho LLM.** Các con số phải đến từ tool/service tất định; LLM chỉ diễn giải, đặt câu hỏi làm rõ và đề xuất bước tiếp theo. **Milo Email Digest** không phải chat agent: mặc định dùng template tất định, không gọi LLM để tính toán hoặc quyết định người nhận.

### 4.3. Chi tiết từng agent

#### 4.3.1. Milo Supervisor (P0)

**Vấn đề hiện tại:** `ToolRegistryService.selectForIntent()` dùng regex các cụm từ để chọn nhóm tool; nếu không khớp nhóm nào thì gửi **toàn bộ tool**. Khi thêm tool cho report/forecast/event/recurring, cách này sẽ tốn token và dễ chọn sai ngữ cảnh, đặc biệt với câu nhiều ý định.

**Cần làm:**

- Phân loại intent thành các domain: `ledger`, `budget`, `goals_savings`, `forecast`, `events_holidays`, `shopping`, `recurring`, `reports`, `meta/greeting`.
- Hỗ trợ **multi-intent**: ví dụ “tháng này chi bao nhiêu, có nên mua điện thoại không?” cần gọi cả `ledger` + `budget`/`forecast`; supervisor lập kế hoạch tool calls thay vì chỉ chọn một nhóm.
- Ưu tiên deterministic hints (số tiền, ngày, từ khóa rõ) rồi mới dùng LLM router khi mơ hồ; luôn có fallback gửi tool pack an toàn nếu router lỗi.
- Giới hạn số tool schema gửi mỗi lượt, số vòng lặp tool và thời gian xử lý; ghi log `toolsUsed`, `provider`, `model`, `iterations` (không ghi raw text/amount nhạy cảm).
- Hỗ trợ route sang event draft mode (D20) khi người dùng nói “nhắc sinh nhật…”, “thêm Tết…”, “tạo sự kiện…”.

**Không làm:** không để supervisor tự ghi DB, không để LLM tự truyền `userId`.

#### 4.3.2. Milo Sổ giao dịch & Tài khoản (P0)

**Tool L0 hiện có:** `get_spending_summary`, `get_transactions`, `get_account_balances`.

**Tool L0 nên thêm:**

- `get_account_activity`: đọc lịch sử hợp nhất của một tài khoản (dùng `accounts/:id/activity`) để trả lời “tài khoản này tháng rồi có gì?”.
- `get_transaction_detail`: chi tiết giao dịch + refund + liên kết sự kiện/mua sắm (nếu cần cho câu hỏi “khoản này hoàn tiền chưa?”).
- `get_transfer_history`: lịch sử chuyển khoản nội bộ (đọc từ `transfers`), phục vụ giải thích số dư.

**L2:**

- Giữ `propose_transaction`; đảm bảo mọi đề xuất vẫn đi qua `ProposalService.approve()` với validate lại payload và transaction.
- **Chưa nên thêm** `update_transaction`, `delete_transaction`, `refund_transaction`, `create_transfer` cho agent trong next phase vì PRD D17 giới hạn assistant chỉ tạo giao dịch/sự kiện mới sau xác nhận; các thao tác sửa/xóa/hoàn tiền/chuyển khoản nên làm thủ công trên page. Nếu sản phẩm muốn mở rộng, phải coi là quyết định mới và vẫn là proposal + confirm, không direct write.

**Page liên quan:** `/transactions`, `/transactions/:id`, `/accounts`, `/accounts/:id`.

**Điều kiện tiên quyết:** các page P0 phải có trước để người dùng kiểm tra giao dịch Milo tạo ra. Nếu muốn làm Quick Capture nhiều mục theo PRD D17, cần chốt thêm pipeline `agent_captures`/`agent_draft_items` hoặc mở rộng proposal thành batch draft.

#### 4.3.3. Milo Ngân sách & Chi tiêu (P0)

**Tool L0 hiện có:** `get_budget_status`, `get_spending_summary`, `compare_periods`, `estimate_purchase_impact`.

**Tool L0 nên thêm:**

- `get_monthly_report`: wrap `ReportsService`/`GET /reports/monthly` để có đủ summary, budgets, categories, unbudgeted; tránh agent tự ghép số từ nhiều tool rời rạc.
- `get_daily_budget_status`: đọc `daily-budget-config` + chi tiêu thực tế trong ngày để trả lời về hạn mức ngày (hiện tool `get_budget_status` chỉ đọc budget tháng).
- `get_unbudgeted_spending` (có thể lấy từ monthly report): khoản đã chi nhưng chưa nằm trong ngân sách tháng.

**Khả năng phân tích L1 (không ghi DB):**

- Cảnh báo danh mục gần/vượt ngân sách, mức độ sử dụng, số còn lại.
- So sánh tháng hiện tại với tháng trước, top danh mục tăng/giảm.
- Giải thích `safeToSpend` và các thành phần (remaining budget, liquid balance, planned outflows còn lại trong tháng).
- Ước tính tác động khoản chi lớn: dùng `estimate_purchase_impact`, nêu rõ là ước tính, không tạo giao dịch.

**L2 (đề xuất thận trọng):** chưa mở `update_budget`/`create_budget` trong next phase nếu giữ PRD D17. Nếu sản phẩm đồng ý mở rộng, chỉ cho phép **proposal tạo/cập nhật ngân sách tháng** sau khi hiển thị toàn bộ category lines và người dùng xác nhận; không cho AI tự xóa ngân sách. Trước mắt, agent có thể trả về gợi ý + deep link tới `/budgets?year=&month=` để người dùng tự tạo.

**Page liên quan:** `/budgets` (tab Ngân sách tháng + Hạn mức ngày), `/financial`, dashboard.

#### 4.3.4. Milo Mục tiêu & Tiết kiệm (P0, sau khi sửa dữ liệu)

**Tool L0 hiện có:** `get_savings_goals`, `get_annual_goals`.

**Tool L0 nên thêm:**

- `get_goal_contributions`: lịch sử đóng góp/rút tiền của một savings goal (đọc `GET /savings-goals/:id/contributions`).
- `get_annual_goal_progress`: chi tiết tiến độ năm, phân bổ tháng, required monthly amount nếu cần (có thể lấy từ `get_annual_goals`, nhưng tool chuyên biệt giúp prompt gọn hơn).

**Khả năng L1:**

- Cho biết mục tiêu nào đang đúng tiến độ/chậm, cần bao nhiêu mỗi tháng, còn bao nhiêu ngày.
- Liên kết mục tiêu năm với quỹ tiết kiệm tương ứng; giải thích “tiết kiệm thực tế” khác “số dư mục tiêu tiết kiệm”.
- Gợi ý điều chỉnh phân bổ hoặc nhắc deadline; mọi số liệu lấy từ backend.

**L2:** chưa mở tạo/rút/điều chỉnh mục tiêu trong next phase. Nếu mở rộng sau, chỉ tạo proposal (ví dụ `propose_savings_contribution`, `propose_savings_goal`) và bắt buộc confirm; không cho AI sửa/xóa lịch sử đóng góp.

**Điều kiện tiên quyết:** hoàn tất migrate `/goals` và `/savings` khỏi localStorage. Nếu chưa migrate, agent đọc DB sẽ nói “chưa có mục tiêu” trong khi UI local vẫn hiển thị mục tiêu — lỗi trải nghiệm nghiêm trọng.

#### 4.3.5. Milo Dự báo & What-if (P1)

**Hiện trạng:** backend đã có `POST /forecast/simulate`, engine tất định, không ghi DB; Milo chưa có tool gọi forecast.

**Tool L0/L1 nên thêm:**

- `simulate_forecast`: nhận `horizonMonths`, `baselineMode`, `customMonthlyIncome`, `customMonthlyExpenses`, `openingLiquidBalance`, `includePlannedShopping`, `includePlannedEvents`, `safetyBuffer`, `adjustments` (tối đa 20). Gọi `ForecastService.simulate`, trả kết quả đã format; có thể trả `uiPayload` dạng bảng/chart.
- `compare_forecast_scenarios`: gọi engine 2 lần với 2 bộ assumptions và so sánh phần chênh lệch; **tính toán do server thực hiện**, LLM chỉ diễn giải.

**Khả năng L1:**

- “Nếu mua xe 20 triệu vào tháng 3 thì số dư thấp nhất còn bao nhiêu?”
- “Nếu tăng thu nhập 2 triệu từ tháng 4, năm nay có đạt mục tiêu tiết kiệm không?”
- Giải thích cảnh báo âm dòng tiền, safety buffer, annual assessment; luôn gắn nhãn “ước tính”.

**Giới hạn:** không ghi DB, không tạo giao dịch/điều chỉnh thật từ forecast; không để LLM tự tính toán lại các con số. Page `/forecast` và agent nên dùng cùng engine/contract để đảm bảo “Dashboard vs Forecast” khớp nhau.

**Page liên quan:** `/forecast`, dashboard (card annual goal/projection), `/reports`.

#### 4.3.6. Milo Sự kiện & Ngày lễ (P1, gắn D20)

**Tool L0 hiện có:** `get_upcoming_events`, `get_upcoming_holidays`.

**Tool L0 nên thêm:**

- `get_event_detail`: chi tiết sự kiện + cost lines + schedule/checklist + shopping liên quan (dùng `EventsService.get`), để trả lời “chuyến Đà Lạt còn thiếu bao nhiêu?”.
- `get_holiday_catalog`: đọc danh mục ngày lễ tất định theo năm (D20), **không gọi LLM**; resolve ngày lễ từ catalog có `catalogVersion`.
- `plan_event_budget` / dùng planner hiện có: trả preview chi phí, checklist, weekly saving target; **bắt buộc** kiểm tra/giới hạn `suggestedBudget` theo số dư khả dụng hoặc ngân sách hiện tại thay vì chỉ validate Zod 0..1e12.

**L1/L2:**

- L1: preview kế hoạch sự kiện/ngày lễ, ước tính chi phí, gợi ý checklist; không ghi DB.
- L2 (D20): tạo **event draft** PENDING qua `/assistant/event-drafts`; người dùng xem/sửa/xác nhận mới tạo đúng một event; không cho agent sửa/xóa/reschedule event hiện có. Nếu dùng chung cơ chế proposal, cần thống nhất một trong hai: `AiActionProposal` với `actionType = create_event` hoặc bảng `agent_event_drafts` theo D20 — không duy trì hai luồng song song nếu không cần.

**Điều kiện tiên quyết:**

- Bổ sung Prisma `events.holiday_key` + partial unique index cho active event theo `(user_id, holiday_key)`.
- Bổ sung bảng/enum `agent_event_drafts` (theo D20) và endpoint `/assistant/event-drafts`.
- Thống nhất catalog ngày lễ: hiện code đã có engine `domain/events/vn-holidays.ts` và `events-holiday.service.ts`; D20 yêu cầu catalog versioned, vetted lunar table 2000–2100, endpoint import idempotent. Có thể tái sử dụng engine hiện tại nhưng cần bọc bằng catalog/contract/import đúng spec, không để LLM tính ngày.

**Page liên quan:** `/calendar` (holiday card + “Tạo bằng trợ lý”), `/assistant?mode=event`, `/events/:id`.

#### 4.3.7. Milo Báo cáo tháng (P1–P2, có thể gộp)

- **Tool L0 mới:** `get_monthly_report`, `get_annual_report` (wrap `ReportsService`); `get_activity_summary` nếu cần giải thích biến động.
- **Khả năng L0/L1:** tóm tắt báo cáo tháng/năm, nêu best/worst month, ngân sách thực tế/kế hoạch, danh mục tăng/giảm, mục tiêu năm, unbudgeted; gợi ý xuất XLSX/PDF (deep link/UI action, không tự tải).
- **Không ghi DB.**
- **Page liên quan:** `/reports`, `/financial`.
- **Khuyến nghị:** nếu muốn giảm số agent, gộp agent này vào **Milo Ngân sách & Chi tiêu** dưới dạng “report mode” vì cùng đọc báo cáo và cùng L0-only.

#### 4.3.8. Milo Mua sắm (P2, có thể là sub-skill)

- **Tool L0 hiện có:** `get_shopping_list`, `estimate_purchase_impact`.
- **Tool L0 nên thêm:** `get_shopping_summary` (nếu cần lọc theo event/priority/status) hoặc mở rộng `get_shopping_list` với filter; `get_event_shopping_summary` để tính planned vs purchased của event.
- **Khả năng L1:** gợi ý thứ tự ưu tiên mua, món quá hạn, tác động lên ngân sách tháng/số dư khả dụng; cảnh báo mua sắm chưa có ngày không được đưa vào forecast.
- **L2:** chưa nên cho AI tự “đánh dấu đã mua” vì thao tác này tạo transaction + event expense. Nếu mở rộng, phải là proposal có confirm gọi đúng `ShoppingService.markPurchased` (row lock, chống trùng) và hiển thị account/category/amount rõ ràng. Trước mắt, trả deep link tới `/shopping` để người dùng xác nhận qua dialog.
- **Page:** `/shopping` đã có; bổ sung điểm vào tư vấn từ Milo và liên kết giao dịch.

#### 4.3.9. Milo Định kỳ & Đăng ký (P2)

- **Tool L0 mới:** `get_recurring_rules`, `get_upcoming_recurring_occurrences`, `get_recurring_burden` (tổng chi phí định kỳ chuẩn hóa theo tháng, có thể tính ở service tất định).
- **Khả năng L1:** “mỗi tháng tôi có bao nhiêu khoản cố định?”, “khoản nào sắp đến hạn?”, “có quy tắc nào đang tạm dừng?”, cảnh báo nếu tổng định kỳ vượt thu nhập/ngân sách.
- **Không ghi DB.** Việc tạo/sửa/pause/resume/xóa quy tắc nên làm ở UI `/settings?tab=recurring`; nếu sau này cho AI hỗ trợ, vẫn phải là proposal + confirm.
- **Page:** tab Giao dịch định kỳ trong `/settings` (backend đã có API + scheduler).

#### 4.3.10. Notification Engine (P2, D14 → D21)

Đây **không nên là một LLM agent tự quyết định**. Nên là module/job tất định sinh notification từ các nguồn:

- Event reminder theo offset (đã có dữ liệu events).
- Ngân sách gần đạt 80% / vượt 100% (dùng budgets).
- Mua sắm đến hạn/quá hạn.
- Mục tiêu năm đến hạn.
- Giao dịch định kỳ sắp đến hạn (nếu bật).
- Ngày lễ đã import và reminder lead (D20).
- Capture/event draft hết hạn (khi có pipeline draft).

**Nguyên tắc:**

- Mỗi notification được lưu **in-app trước**, dedupe bằng `(user_id, dedupe_key)`; không phụ thuộc external channel.
- External channels (Web Push, Email, Zalo ZNS) mặc định tắt, chỉ gửi sau khi user bật và cấu hình; payload ngoài chỉ chứa loại thông báo + copy chung + link in-app, **không chứa số tiền, tên tài khoản, mô tả giao dịch, tên sự kiện hay nội dung assistant**.
- LLM (nếu dùng) chỉ có thể giúp viết câu chữ trong app ở mức gợi ý, không được thay đổi điều kiện kích hoạt, dedupe hay payload external.
- D21 UI nằm ở `/settings?tab=notifications`; chuông nằm trong AppShell/HeaderControls; lịch sử giao thông báo external không lưu nội dung nhạy cảm.

#### 4.3.11. Milo Email Digest — tự động gửi email báo cáo cho chính người dùng (P2, sau D14/D21 Email)

**Mục tiêu:** Người dùng bật nhận báo cáo định kỳ trong `/settings?tab=notifications`; hệ thống tự động tổng hợp báo cáo tháng (mặc định) hoặc tuần (tùy chọn) từ dữ liệu thật và gửi email tới **chính email tài khoản của người dùng đó** — không gửi cho người khác, không CC/BCC, không nhận địa chỉ từ chat/tool/LLM.

**Bản chất agent:** Đây là **scheduled agent tất định** (job theo lịch + template + delivery ledger), không phải chatbot tự do và không phải L2 proposal. Không cần LLM để tính toán hay viết nội dung; nếu sau này muốn thêm lời dẫn do LLM viết, chỉ được dùng dữ liệu tổng hợp đã tính sẵn, không gửi email/PII/số tiền chi tiết cho LLM và vẫn phải render qua template allowlist.

**Luồng đề xuất:**

```text
Scheduler (theo timezone người dùng)
  → tìm user có email digest enabled + đến kỳ gửi
  → tạo in-app notification loại REPORT_DIGEST
    (dedupe theo user + frequency + periodKey)
  → NotificationDispatcher / D21 Email adapter (ngoài DB transaction)
  → ghi delivery ledger (SENT / FAILED / SKIPPED / SUPPRESSED_QUIET_HOURS)
  → người dùng bấm link trong email → đăng nhập → /reports?year=&month=
```

**Nguồn dữ liệu & nội dung:**

- Dùng `ReportsService`/`ReportingMetricsService` (và các service domain nếu cần) để lấy báo cáo tháng/năm đã có; không tính lại ở client, không để LLM bịa số.
- **Phương án A — khuyến nghị, giữ nguyên D21/BR-39:** email chỉ chứa tiêu đề chung + kỳ báo cáo + lời mời mở FinMate + deep link `/reports?year=&month=` (hoặc trang đăng nhập rồi quay lại). Không có số tiền, số dư, tên tài khoản, danh mục, giao dịch, tên mục tiêu hay nội dung assistant.
- **Phương án B — gửi kèm số liệu tổng hợp (cần quyết định mới):** email có thể có KPI tổng thu/tổng chi/tiết kiệm ròng/ngân sách/mục tiêu hoặc file PDF đính kèm. Việc này **trái với BR-39 hiện tại** (“external payload chỉ gồm loại + copy chung + link”), nên phải được duyệt, cập nhật PRD/API/security review và thêm opt-in riêng; vẫn cấm chi tiết giao dịch, tên tài khoản, memo, số dư từng tài khoản.
- Không đính kèm file mặc định; PDF đính kèm (nếu làm) là quyết định riêng vì file chứa dữ liệu tài chính.
- Subject/body dùng template cố định, HTML-escape mọi biến; không tracking pixel; có bản text/plain; link quản lý/hủy nhận dùng token ký một mục đích, có hạn, không chứa email.

**Preference & UI:**

- Mặc định **tắt** theo D21; user bật trong `/settings?tab=notifications` → card **“Báo cáo qua email”**:
  - Tần suất: Hàng tháng (mặc định, báo cáo tháng trước gửi ngày 1) / Hàng tuần (tùy chọn, báo cáo tuần trước gửi sáng thứ Hai); giờ gửi theo timezone người dùng.
  - Email nhận hiển thị read-only từ tài khoản (v1 email cố định); không cho nhập email khác.
  - Xem trước trong app (gọi API preview, cần đăng nhập), gửi thử tới chính mình (rate limit, ví dụ 5/phút/user), lịch sử gửi (delivery ledger), tắt/hủy nhận.
- Tôn trọng quiet hours D21: nếu khung gửi rơi vào quiet hours, dời sang khung hợp lệ kế tiếp hoặc ghi `SUPPRESSED_QUIET_HOURS`, không gửi trùng; in-app notification vẫn được tạo.
- Server có thể tắt toàn bộ bằng `NOTIFY_EMAIL_ENABLED=false`; khi tắt/chưa cấu hình provider, UI hiện “Chưa khả dụng”, không gửi.

**Backend/schema cần bổ sung (đề xuất):**

- Mở rộng D21: thêm notification type `REPORT_DIGEST` (hoặc `EMAIL_DIGEST`) vào enum/type list; thêm preference digest (bảng `email_digest_preferences` hoặc mở rộng `notification_preferences`) gồm `userId`, `enabled`, `frequency`, `dayOfMonth`/`dayOfWeek`, `sendTime`, `contentMode`.
- Endpoint đề xuất: `GET/PATCH /email-digests/preferences`, `POST /email-digests/test`, `GET /email-digests/deliveries`; hoặc tái dùng `/notifications/preferences` + `/notifications/deliveries?channel=EMAIL` và bổ sung field digest. Chốt contract trong `packages/contracts` + API spec trước khi code.
- Job: `EmailDigestSchedulerService` chạy định kỳ (ví dụ mỗi 15 phút) theo timezone người dùng; dedupe key `email_digest:{userId}:{frequency}:{periodKey}` (ví dụ `2026-12`); claim row/unique constraint trước khi gửi để job lặp hoặc nhiều worker không gửi trùng.
- Gửi qua D21 `NotificationDispatcher`/Email adapter (`smtp`/`resend`, `EMAIL_FROM`), provider call ngoài DB transaction, retry tối đa 3 cho lỗi transient; lỗi provider không xoá in-app notification; log chỉ id/status/error code, không log email/số tiền/nội dung.
- Cấu hình deliverability: SPF/DKIM/DMARC cho domain gửi, `Reply-To`/no-reply rõ ràng; không dùng hộp thư cá nhân làm FROM.

**Giới hạn an toàn:**

- **Chỉ gửi cho chính người dùng:** recipient lấy từ `users.email` theo `userId` server-side; không có API/chat nào cho phép truyền `to`/`cc`/`bcc` tùy ý; test cũng chỉ gửi tới chính mình.
- Không phải L2 và không ghi giao dịch/ngân sách/mục tiêu; “gửi email” là external delivery của notification, có ledger và idempotency riêng.
- Không cho LLM quyết định người nhận, nội dung nhạy cảm, tần suất hay bật/tắt thay người dùng.
- Nếu người dùng hỏi trong chat “gửi báo cáo tháng cho tôi”, Milo chỉ hướng dẫn bật trong Cài đặt hoặc (nếu sau này cho phép) yêu cầu xác nhận gửi tới chính email tài khoản, rate-limited; không gửi ngay tự động theo câu chat.

### 4.4. Tổng hợp tool cần bổ sung

| Tool                                                                                | Loại                   | Agent dùng             | Nguồn backend                                                                            |
| ----------------------------------------------------------------------------------- | ---------------------- | ---------------------- | ---------------------------------------------------------------------------------------- |
| `get_monthly_report`, `get_annual_report`                                           | L0                     | Budget/Report          | `ReportsService`                                                                         |
| `get_daily_budget_status`                                                           | L0                     | Budget                 | `daily-budget-config` + transactions                                                     |
| `get_account_activity`, `get_transaction_detail`, `get_transfer_history`            | L0                     | Ledger/Accounts        | accounts, transactions, transfers                                                        |
| `get_goal_contributions`                                                            | L0                     | Goals/Savings          | savings-goals contributions                                                              |
| `simulate_forecast`                                                                 | L0/L1                  | Forecast               | `ForecastService`                                                                        |
| `get_event_detail`, `get_holiday_catalog`                                           | L0                     | Events/Holidays        | events + D20 catalog                                                                     |
| `plan_event_budget` (hoặc tận dụng planner hiện có)                                 | L1                     | Events/Holidays        | events planner + guardrail số dư                                                         |
| `get_shopping_summary` (hoặc mở rộng `get_shopping_list`)                           | L0                     | Shopping               | shopping service                                                                         |
| `get_recurring_rules`, `get_upcoming_recurring_occurrences`, `get_recurring_burden` | L0                     | Recurring              | recurring-transactions                                                                   |
| `propose_event_draft` / endpoint event draft D20                                    | L2                     | Events/Holidays        | `agent_event_drafts` + confirm                                                           |
| `propose_transaction`                                                               | L2 hiện có             | Ledger/Accounts        | `AiActionProposal`                                                                       |
| `preview_email_digest` (tùy chọn)                                                   | L0                     | Email Digest / Reports | `ReportsService` + template; chỉ preview trong app, không gửi email                      |
| Các proposal cho budget/goal/shopping/recurring                                     | L2 (đề xuất tương lai) | tùy domain             | **Chỉ mở sau quyết định sản phẩm**; dùng proposal executor chung, validate lại + confirm |

> **Ngoại lệ:** Milo Email Digest không dùng tool L0/L2 trong chat; job gọi service trực tiếp theo lịch, qua `NotificationDispatcher`/Email adapter và ghi delivery ledger.

### 4.5. Những gì không nên giao cho agent (giai đoạn next phase)

- Sửa/xóa giao dịch, tài khoản, ngân sách, sự kiện, mục tiêu, mua sắm hiện có.
- Tạo transfer/refund trực tiếp hoặc thay đổi số dư chỉ bằng một câu chat.
- Tự động xác nhận proposal/draft, tự retry confirm, hoặc bỏ qua bước xem trước.
- Tự tính ngày âm lịch/ngày lễ; tự bịa số tiền, tỷ lệ, số dư; tự tính toán tiền ở client.
- Tự bật external notifications hoặc gửi nội dung tài chính chi tiết ra ngoài.
- Gửi email tới bất kỳ địa chỉ nào khác ngoài chính email tài khoản, hoặc CC/BCC/forward báo cáo tài chính.
- Để LLM tự soạn nội dung email chứa số tiền/số dư hoặc tự bật gửi email khi chưa có opt-in.
- Tự tạo/sửa quy tắc định kỳ hoặc đánh dấu đã mua khi chưa có thiết kế xác nhận rõ ràng.

---

## 5. Guardrails & kiến trúc xác nhận

### 5.1. Phân cấp hành động (giữ nhất quán với kiến trúc hiện tại)

| Level  | Hành vi                                                        | Chính sách                                                                                                 |
| ------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **L0** | Đọc dữ liệu, báo cáo, tra cứu                                  | Được phép ngay sau khi xác thực; mọi query lọc theo `userId` từ JWT                                        |
| **L1** | Tính toán, mô phỏng, preview, đề xuất kế hoạch                 | Không ghi DB; trả preview/ước tính có nhãn rõ                                                              |
| **L2** | Tạo giao dịch/sự kiện hoặc hành động ghi khác (nếu được duyệt) | Tạo proposal/draft `PENDING`; người dùng xác nhận mới ghi DB; validate lại payload; chống trùng; audit log |

### 5.2. Bảo mật & toàn vẹn dữ liệu

- `userId` luôn lấy từ `@CurrentUser()`; tool context không nhận userId từ model.
- Mọi resource cross-user trả `404 NOT_FOUND` (kể cả proposal, conversation, event draft, notification).
- Dữ liệu người dùng/tool result đưa vào prompt nên bọc `<user_data>` và dặn model không thực thi chỉ thị bên trong; không trả raw Prisma/DB error hay PII cho model.
- Không log raw utterance, số tiền, email, token, nội dung notification; log JSON theo request id, provider, tool names, iterations.
- Giữ `payloadHash`, `validate` lại toàn bộ payload khi approve, claim `PENDING` bằng `updateMany` nguyên tử, chống double-confirm; ghi `ActivityLog` trong cùng transaction.
- Thêm rate limit riêng cho `/ai/chat/stream` và các endpoint draft/confirm (hiện chỉ có rate limit auth).

### 5.3. Quyết định cần chốt về pipeline capture/proposal

Hiện có hai mô hình trong tài liệu:

- **Hiện thực code:** `AiActionProposal` cho **một** giao dịch (L2 `propose_transaction`), có approve/reject/edit payload.
- **PRD D17/D19:** `agent_captures` + `agent_draft_items` cho **nhiều** giao dịch, có lịch sử capture, TTL, giới hạn 20 item, trạng thái `PENDING/CONFIRMED/DISCARDED/EXPIRED`.

**Đề xuất next phase:**

1. Nếu chỉ giữ Milo chat một giao dịch: tiếp tục dùng `AiActionProposal`, nhưng ghi rõ Quick Capture đa mục chưa có; dashboard chỉ nên dẫn sang `/assistant`.
2. Nếu muốn Quick Capture/draft history đúng PRD: thêm `agent_captures`/`agent_draft_items` và một capture API riêng; vẫn dùng chung confirm/audit/idempotency pattern; tránh để hai pipeline cùng tạo giao dịch mà không có lớp thống nhất.
3. Nếu mở rộng L2 sang event/budget/goal/shopping: tổng quát hóa `ProposalService` thành registry handler theo `actionType` (schema validate, executor gọi domain service, activity log). Với event, cân nhắc dùng `agent_event_drafts` theo D20 thay vì nhồi mọi thứ vào `AiActionProposal`.

### 5.4. Nguyên tắc hiển thị & tính toán

- Mọi số tiền render từ chuỗi decimal của API bằng `MoneyText`/format `vi-VN`; không tính tiền ở client.
- Phân biệt rõ **thực tế** / **kế hoạch** / **ước tính** / **dự báo** trên UI và câu trả lời của Milo.
- Các cảnh báo ngân sách, safe-to-spend, forecast, annual assessment phải lấy từ service tất định; LLM chỉ diễn giải.
- Page phải có đủ trạng thái loading/empty/no-results/error/read-only; filter/tab/period sync URL để refresh và bookmark được.

### 5.5. Email digest & privacy boundary

- **Người nhận duy nhất:** email lấy từ `users.email` theo `userId` phía server; không nhận `to`/`cc`/`bcc` từ request, chat, tool hay LLM; không forward báo cáo.
- **Xung đột D21/BR-39 cần chốt:** mặc định dùng Phương án A (copy chung + deep link vào `/reports`). Nếu muốn email chứa KPI tổng hợp hoặc PDF đính kèm (Phương án B), phải cập nhật PRD/D21, API spec và có opt-in riêng trước khi code; tuyệt đối không gửi chi tiết giao dịch, tên tài khoản, memo hay số dư từng tài khoản.
- **In-app trước, external sau:** tạo notification `REPORT_DIGEST` trong app trước; email là kênh ngoài, ghi delivery ledger, unique theo `(notificationId, channel)` và dedupe theo `(userId, frequency, periodKey)`; provider lỗi không làm mất in-app.
- **Idempotency & retry:** job chạy lặp hoặc nhiều worker không gửi trùng; claim row/unique constraint trước khi gửi; retry tối đa 3 cho lỗi transient; provider call ngoài DB transaction.
- **Mặc định tắt & server-disableable:** opt-in rõ ràng, `NOTIFY_EMAIL_ENABLED=false` mặc định; UI hiện “Chưa khả dụng” khi thiếu provider/`EMAIL_FROM`; tôn trọng quiet hours D21.
- **Template & log:** template cố định + allowlist biến, HTML-escape, có text/plain, không tracking pixel, không đính kèm mặc định; link hủy/quản lý có token ký, hết hạn, không chứa email; log chỉ id/status/error code, không log email/số tiền/nội dung.
- **Cô lập người dùng:** đọc/sửa preference, delivery, test của user khác đều trả `404 NOT_FOUND`.

---

## 6. Lộ trình đề xuất

### Phase A — Sửa nền dữ liệu & mở khóa vòng lặp tài chính (P0)

**Page / nền tảng:**

1. Migrate `/goals`, `/savings`, `/savings/:id` khỏi localStorage sang API thật; xóa/cô lập preview store; cập nhật test.
2. Làm `/transactions`, `/transactions/:id`.
3. Làm `/accounts`, `/accounts/:id` + transfer dialog.
4. Bổ sung tab Ngân sách tháng vào `/budgets` (giữ tab Hạn mức ngày).
5. Bổ sung tab Danh mục + Giao dịch định kỳ vào `/settings`.
6. Cập nhật sidebar: Giao dịch, Tài khoản, Ngân sách, Mục tiêu, Tiết kiệm, Cài đặt trỏ đúng route; bỏ placeholder “sẽ ra mắt” cho các mục đã có.

**Agent:**

1. Xây Supervisor/router nền tảng + tách tool pack theo domain; giữ rules fallback.
2. Hoàn thiện Milo Sổ giao dịch & Tài khoản, Milo Ngân sách & Chi tiêu, Milo Mục tiêu & Tiết kiệm trên dữ liệu API thật.
3. Thêm tool L0 `get_monthly_report`, `get_daily_budget_status`, `get_account_activity`, `get_goal_contributions`.
4. Test toàn bộ câu hỏi tiếng Việt của 3 agent này trên dữ liệu thật; kiểm tra cross-user isolation.

**Điều kiện xong:** người dùng tạo tài khoản → ghi giao dịch (thủ công hoặc qua Milo) → xem trong `/transactions` → thấy đúng số dư `/accounts` → thấy ngân sách tháng `/budgets` → thấy tiến độ `/goals`/`/savings` khớp dashboard/tool; không còn lệch localStorage/DB.

### Phase B — Báo cáo, dự báo & nâng cấp trải nghiệm Milo (P1)

**Page:**

1. `/reports` monthly/annual + export XLSX/PDF + CTA “Nhận báo cáo qua email” (dẫn tới card trong Settings).
2. `/forecast` what-if + annual assessment.
3. `/financial` (hoặc gộp khéo vào `/reports` nếu cần giảm scope).
4. `/activity`.
5. `/calendar` + `/assistant` theo D20 (event draft/catalog/import) — cần làm backend migration/API tương ứng.
6. `/events/:id` nối UI `link-transaction` / `create-transaction` từ cost lines.
7. `/dashboard`: Quick Capture/CTA + recent activity + deep link các page mới.

**Agent:**

1. Thêm `simulate_forecast` / forecast tool pack cho Milo Dự báo & What-if.
2. Thêm `get_event_detail`, `get_holiday_catalog`, event draft flow cho Milo Sự kiện & Ngày lễ; thêm guardrail chặn `suggestedBudget` vượt khả năng tài chính.
3. Thêm report tools; hoàn thiện Milo Báo cáo tháng hoặc gộp vào Budget agent.
4. Nâng cấp `/assistant`: mode Chi tiêu/Sự kiện, lịch sử event draft, card review, trạng thái nguồn catalog.

**Điều kiện xong:** báo cáo và export lấy đúng dữ liệu; forecast không ghi DB và khớp dashboard; event draft không tạo event trước confirm; ngày lễ lấy từ catalog tất định; câu hỏi nhiều domain được supervisor điều phối đúng.

### Phase C — Chuyên sâu & chủ động (P2)

1. Notification Engine D14 (in-app trước) + chuông/Activity; sau đó D21 (Web Push → Email → Zalo ZNS theo thứ tự rollout, cờ disabled mặc định) + `/settings?tab=notifications`.
2. **Milo Email Digest** (sau khi D21 Email chạy ổn định): bổ sung notification type `REPORT_DIGEST`, preference digest, scheduler theo timezone, template generic + deep link (giữ D21/BR-39), test gửi, delivery ledger, dedupe theo kỳ, card “Báo cáo qua email” trong Settings; nếu muốn email chứa KPI hoặc PDF thì chốt quyết định D21 mới trước.
3. Milo Mua sắm (read-only + deep link; cân nhắc proposal mua hàng sau quyết định sản phẩm).
4. Milo Định kỳ & Đăng ký (L0 tools + tab recurring đã có).
5. Attachment backend + UI (transaction/event) nếu được duyệt scope.
6. Tinh chỉnh `/shopping`, `/events/:id`; thêm eval bộ câu tiếng Việt, test prompt injection, rate limit `/ai/chat/stream`, observability.

**Điều kiện xong Phase C:** notification in-app hoạt động; email digest chỉ gửi khi opt-in, đúng chính chủ, đúng kỳ và không gửi trùng; email mặc định không chứa số liệu tài chính chi tiết (hoặc đã có quyết định D21 mới nếu bật KPI); lỗi provider không ảnh hưởng in-app; lịch sử gửi và hủy nhận hoạt động.

> Nếu sản phẩm muốn email báo cáo là ưu tiên bắt buộc ngay trong next phase, cần kéo **D14/D21 Email + Milo Email Digest** lên trước Phase C (làm sau Phase B, có thể song song một phần với Phase A/B) — xem quyết định cần chốt ở §8.

### 6.1. Bảng Must / Should / Later

| Mức                   | Hạng mục                                                                                                                                                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Must (next phase)** | Migrate goals/savings sang API; `/transactions` + detail; `/accounts` + detail; tab ngân sách tháng; Settings Danh mục + Định kỳ; Supervisor + 3 domain agent đầu; tool report/daily budget/account activity/goal contributions; sửa sidebar |
| **Should**            | `/reports` + export; `/forecast`; `/financial`; `/activity`; D20 event drafts + holiday catalog/import; `/assistant` event mode; `/events/:id` link/create transaction UI; Forecast & Event agents; report tools                             |
| **Later**             | Notification Engine D14/D21 + tab Thông báo; **Milo Email Digest** (sau D21 Email); Shopping/Recurring agents; attachment backend/UI; mở rộng L2 cho budget/goal/shopping; prompt-injection eval suite; external channels                    |

---

## 7. Tiêu chí nghiệm thu & test

### 7.1. Cho page mới/sửa

- [ ] Route lazy-load có skeleton, error retry, empty state, no-results state; filter/tab/period sync URL.
- [ ] Responsive 375 / 768 / 1280 / 1440; bàn phím dùng được; focus visible; dialog có focus trap/Esc.
- [ ] Không tính tiền ở client; mọi số tiền từ API decimal string; hiển thị đúng nhãn thực tế/kế hoạch/ước tính.
- [ ] Mutation có pending state, toast, refresh query; lỗi 409/422 map đúng field/thông báo; xóa/sửa nguy hiểm có ConfirmDialog.
- [x] `/goals`, `/savings`, `/savings/:id` không còn đọc/ghi localStorage trong runtime thật; dữ liệu khớp dashboard, báo cáo và tool Milo.
- [ ] Danh sách/giao dịch/tài khoản/báo cáo chỉ chứa dữ liệu của user đang đăng nhập; ID user khác trả 404.

### 7.2. Cho agent & tool

- [ ] Mỗi câu trả lời có số liệu lấy từ tool/service tất định; không có số bịa; `toolsUsed` được log và có thể kiểm tra.
- [x] Supervisor chọn đúng tool pack cho câu đơn domain và câu đa domain; câu không khớp vẫn có fallback an toàn; số tool schema gửi mỗi lượt có giới hạn.
- [ ] Không có write DB trước khi người dùng xác nhận; proposal/draft có TTL, trạng thái PENDING-only; double-confirm trả 409 và không tạo bản ghi thứ hai.
- [ ] Approve/confirm validate lại toàn bộ payload, kiểm tra ownership, gọi domain service trong transaction, ghi activity log.
- [ ] Cross-user: đọc/sửa/xóa/confirm proposal, conversation, event draft, notification của user khác đều 404.
- [x] Provider lỗi/timeout → fallback rules (nếu có) hoặc thông báo lỗi lịch sự; không rò rỉ raw error/PII.
- [ ] Không log raw utterance, số tiền, email, token; external notification payload chỉ chứa loại + copy chung + link.
- [x] Bộ eval tiếng Việt tối thiểu cho từng agent (ví dụ 30–50 câu/agent) gồm cách nói có/không dấu, viết tắt tiền (`45k`, `1.5tr`), ngày tương đối, câu nhiều ý định, câu mơ hồ và câu hỏi ngoài phạm vi.
- [x] Test prompt injection: nội dung người dùng/tool result chứa chỉ thị độc hại không làm thay đổi system prompt hay gọi tool ngoài phạm vi.

### 7.3. Cho D20/D21 khi triển khai

- D20: catalog ngày lễ deterministic, không gọi LLM; import idempotent; `holidayKey` unique active; event draft confirm tạo đúng 1 event; không edit/delete event hiện có.
- D21: in-app luôn được lưu trước; external mặc định tắt và server-disableable; unique `(notificationId, channel)`; retry bounded; quiet hours chỉ chặn external; delivery history không lộ nội dung nhạy cảm.
- Notification jobs chạy lặp lại không tạo duplicate; reschedule event có thể tạo reminder mới đúng offset.

### 7.4. Cho Milo Email Digest khi triển khai

- [x] Mặc định tắt; chỉ gửi khi user bật và `NOTIFY_EMAIL_ENABLED=true` + provider cấu hình; server tắt → UI “Chưa khả dụng”, không gửi.
- [x] Recipient luôn là `users.email` của chính user; không API/tool/chat nào nhận `to`/`cc`/`bcc`; test chỉ gửi tới chính mình; rate limit test (ví dụ 5/phút/user).
- [x] Scheduler chạy theo timezone; job lặp/concurrent chỉ tạo 1 notification + 1 email cho mỗi `(userId, frequency, periodKey)`; không gửi bù trùng sau retry.
- [x] In-app notification `REPORT_DIGEST` được tạo trước; provider lỗi/timeout không xoá in-app; delivery ghi `FAILED`/`SKIPPED` với error code chung, retry ≤ 3 cho lỗi transient.
- [x] Payload Phương án A (mặc định) chỉ có loại, copy chung, kỳ báo cáo, link in-app; test khẳng định không có số tiền, số dư, tên tài khoản, danh mục, giao dịch, tên sự kiện, nội dung assistant, email trong visible content.
- [ ] Nếu chọn Phương án B: đã cập nhật PRD/D21/BR-39 + opt-in riêng + test chỉ gồm KPI tổng hợp, không chi tiết giao dịch/tài khoản; không đính kèm mặc định. _(Không áp dụng — đã chọn Phương án A.)_
- [x] Template HTML-escape, có text/plain, không tracking pixel; link hủy/quản lý có token ký có hạn, không chứa email; log không chứa email/số tiền/nội dung.
- [x] Quiet hours: email rơi vào quiet hours được dời hoặc ghi `SUPPRESSED_QUIET_HOURS`, không gửi trùng; in-app vẫn còn.
- [x] Cross-user: đọc/sửa preferences, deliveries, test của user khác → 404.

---

## 8. Rủi ro & quyết định cần chốt

| Rủi ro / quyết định                                     | Ảnh hưởng                                                              | Đề xuất                                                                                                                                      |
| ------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Goals/Savings tiếp tục dùng localStorage                | Milo/dashboard/báo cáo nói một đằng, UI nói một nẻo; agent trả lời sai | **Chặn P0**, migrate ngay trước khi làm agent                                                                                                |
| Thêm nhiều tool nhưng giữ regex routing                 | Tốn token, chọn sai tool, multi-intent kém                             | Làm supervisor/router hybrid trước khi thêm tool pack                                                                                        |
| Mở L2 quá rộng                                          | Vi phạm PRD D17/D20, rủi ro ghi sai dữ liệu tài chính                  | Giữ L2 tối thiểu; mọi mở rộng phải có quyết định sản phẩm + confirm + audit; không edit/delete                                               |
| Trùng lặp pipeline capture (proposal vs agent_captures) | Hai nguồn giao dịch, khó audit, lệch lịch sử                           | Chốt một pipeline theo §5.3 trước khi làm Quick Capture                                                                                      |
| LLM tự tính ngày lễ/ngân sách                           | Sai ngày âm lịch, sai số tiền                                          | Catalog/engine tất định; LLM chỉ diễn giải; giới hạn `suggestedBudget` bằng số dư/ngân sách                                                  |
| Notifications làm UI trước backend                      | Trạng thái giả, khó test privacy                                       | Làm backend D14 trước; D21 theo rollout flag                                                                                                 |
| Email digest gửi số liệu chi tiết ra ngoài              | Trái BR-39/D21; rò rỉ tài chính nếu email bị lộ/chuyển tiếp            | Mặc định Phương án A (copy chung + deep link); muốn gửi KPI/PDF phải có quyết định D21 mới, opt-in riêng, không chi tiết giao dịch/tài khoản |
| Email digest gửi nhầm người/spam/trùng                  | Sự cố riêng tư, mất niềm tin                                           | Recipient server-side từ `userId` (không CC/BCC), mặc định tắt, dedupe theo kỳ, server flag, retry bounded, unsubscribe, test rate limit     |
| D21 chưa có type `REPORT_DIGEST`/preference digest      | Không thể triển khai đúng contract                                     | Bổ sung enum/type + preference/API spec + migration trước khi code; tái dùng Email adapter/ledger D21                                        |
| Deliverability email (SPF/DKIM/DMARC/provider)          | Email vào spam, không tới người dùng                                   | Cấu hình domain gửi/provider rõ ràng, test deliverability, FROM/no-reply, theo dõi delivery ledger; không chỉ dựa vào code                   |
| Attachment chưa có backend                              | UI upload không có nơi lưu                                             | Để P2, bổ sung schema + storage + endpoint trước                                                                                             |
| Flake test/timeout dưới tải                             | Khó xác nhận hồi quy                                                   | Chạy test theo nhóm/`--maxWorkers=1`; xử lý timeout hiện có khi có thời gian                                                                 |

---

## 9. File tham chiếu chính

- `docs/PRD.md` — scope, D14/D17/D19/D20/D21 (đặc biệt BR-37–BR-39 về payload external), quy tắc assistant không tự ghi dữ liệu.
- `docs/DESIGN_SYSTEM.md` — screen map §8, đặc tả page §9.1–9.16, D20/D21 UI.
- `docs/DEVELOPMENT_ROADMAP.md` — increment plan (đặc biệt Inc 7–17), D20/D21.
- `docs/API_SPECIFICATION.md` — contract chi tiết `/reports`, `/forecast`, `/assistant/event-drafts`, `/notifications` (D21 Email/preferences/deliveries).
- `docs/SYSTEM_ARCHITECTURE.md` — kiến trúc notification fan-out D21 (§7.1) và Email adapter; nơi cần bổ sung scheduler/template cho Email Digest.
- `docs/DATABASE_DESIGN.md` — các bảng notification D21 sẽ cần mở rộng (type `REPORT_DIGEST`, preference digest).
- `apps/api/prisma/schema.prisma` — danh sách model hiện có; chưa có Notification/Attachment/AgentEventDraft/holidayKey.
- `apps/api/src/modules/ai/tool-registry.service.ts` — 12 tool, nhóm tool và regex intent hiện tại.
- `apps/api/src/modules/ai/ai-orchestrator.service.ts`, `agent-loop.ts`, `proposal.service.ts` — luồng chat, fallback, proposal/confirm.
- `apps/api/src/modules/ai/tools/finance-tools.ts`, `planning-tools.ts`, `propose-transaction.ts` — tool L0/L2 hiện có.
- `apps/api/src/modules/reporting/` — dashboard, reports, export XLSX/PDF, forecast service; `reports.service.ts` là nguồn dữ liệu tất định cho Milo Email Digest.
- `apps/web/src/app/App.tsx` — danh sách route thực tế.
- `apps/web/src/components/layout/Sidebar.tsx` — link thật và placeholder.
- `apps/web/src/features/goals/useGoals.ts`, `goal-storage.ts` — điểm cần migrate khỏi localStorage.
- `apps/web/src/features/budget/BudgetPage.tsx` — hiện chỉ daily budget.
- `apps/web/src/features/auth/SettingsPage.tsx` — hiện chỉ profile/security.
- `apps/web/src/features/calendar/`, `features/shopping/` — các page đã nối API; `features/dashboard/DashboardPage.tsx` — dashboard API thật.

---

## 10. Trạng thái triển khai (cập nhật 2026-12-23)

> Phase A và Phase B đã có trong commit `7b07efb` và `5901a24`. Phase C được hoàn thiện trong đợt này, tiếp nối phần DeepSeek làm dở (backend notifications chưa có test, chưa có UI). Toàn bộ thay đổi Phase C **chưa commit** — đang nằm trong working tree của nhánh `feat/next-phase-phase-a`. Các ô đã tick ở §7 đều có test tự động chứng minh; ô chưa tick cần QA thủ công/trình duyệt hoặc thuộc Phase A/B và chưa được kiểm lại trong đợt này.

### 10.1. Tổng quan theo phase

| Phase                          | Trạng thái                          | Nội dung chính                                                                                                                                                    |
| ------------------------------ | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A — Sửa nền dữ liệu (P0)       | Xong                                | `/goals`, `/savings` dùng API; `/transactions`, `/accounts` (+ chi tiết, chuyển khoản); tab ngân sách tháng; Settings Danh mục + Định kỳ; supervisor + tool L0    |
| B — Báo cáo, dự báo, D20 (P1)  | Xong                                | `/reports`, `/forecast`, `/financial`, `/activity`; catalog ngày lễ + import; event draft; cost line → giao dịch; dashboard Quick Capture CTA + hoạt động gần đây |
| C — Chuyên sâu & chủ động (P2) | Xong phần lõi, còn giới hạn ở §10.4 | Xem §10.2                                                                                                                                                         |

### 10.2. Phase C — chi tiết

| #   | Hạng mục (§6, Phase C)                                                             | Trạng thái         | Đã làm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Notification Engine D14 + chuông/Activity, rồi D21 + `/settings?tab=notifications` | Xong               | 5 bảng `notifications`, `notification_preferences`, `web_push_subscriptions`, `zalo_link_states`, `notification_deliveries`. In-app lưu trước, dedupe `(userId, dedupeKey)`. Nguồn: ngân sách 80%/100% (hook sau commit ở giao dịch, ngân sách, mua sắm, chi phí sự kiện, giao dịch định kỳ), nhắc sự kiện theo offset, mua sắm đến hạn, mục tiêu đến hạn. Scheduler 5 phút không chạy chồng; giữ thông báo 60 ngày; hết hạn và xoá event draft sau 30 ngày. Kênh ngoài chỉ gửi khi server bật + user bật + type bật; payload theo BR-39; quiet hours chỉ chặn kênh ngoài; retry ≤ 3 có backoff; claim trong DB trước khi gọi provider. Web: chuông thật (badge, đánh dấu đã đọc, link `/activity`), tab Thông báo (banner riêng tư, in-app khoá bật, 3 kênh với “Chưa khả dụng”, type, quiet hours, gửi thử, lịch sử gửi + thử lại), service worker `sw.js` cho Web Push. |
| 2   | Milo Email Digest                                                                  | Xong (Phương án A) | Type `REPORT_DIGEST`; cột digest trên `notification_preferences` (bật, tháng/tuần, giờ gửi, `email_digest_since`); `GET/PATCH /email-digests/preferences`, `preview`, `test`, `deliveries`, `unsubscribe` (API §16.5). Scheduler theo timezone, dedupe `email_digest:{frequency}:{periodKey}`, dời nếu rơi vào quiet hours. Email chỉ có copy chung + kỳ báo cáo + link `/reports`, HTML escape + text/plain, không tracking pixel; người nhận = `users.email` phía server; link hủy nhận ký HMAC, hạn 60 ngày, không chứa email; trang `/email-digest/unsubscribe` phải bấm xác nhận (GET không hủy). Web: card “Báo cáo qua email” + CTA ở `/reports`.                                                                                                                                                                                                                   |
| 3   | Milo Mua sắm                                                                       | Xong               | `get_shopping_list` có lọc (trạng thái, ưu tiên, sự kiện, quá hạn, sắp đến hạn); `get_shopping_summary`. Chỉ đọc, deep link `/shopping`; không có tool “đánh dấu đã mua”.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 4   | Milo Định kỳ & Đăng ký                                                             | Xong               | Domain `recurring` trong supervisor; `get_recurring_rules`, `get_upcoming_recurring_occurrences` (≤ 90 ngày), `get_recurring_burden` (quy đổi theo tháng, hàm thuần trong `domain/`). Rules fallback trả lời mua sắm/định kỳ khi mọi LLM lỗi, không bịa số.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 5   | Attachment backend + UI                                                            | Xong               | Bảng `attachments`; `POST /attachments`, `GET /attachments?ownerType=&ownerId=`, `GET/DELETE /attachments/:id`. JPEG/PNG/WebP/PDF xác định bằng magic bytes, ≤ 5 MB, ≤ 5 tệp/mục; key ngẫu nhiên, chặn path traversal, không ghi đè; tải về dạng `attachment` + `nosniff` + `no-store`; dọn tệp mồ côi mỗi 6 giờ. UI ở chi tiết giao dịch và chi tiết sự kiện.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 6   | Tinh chỉnh, eval, prompt injection, rate limit, observability                      | Xong một phần      | Eval tiếng Việt tất định ≥ 30 câu/domain × 11 bộ, chạy cả có dấu và không dấu. Test prompt injection (escape `</user_data>`, bọc tên danh mục, tool ngoài pack bị từ chối, `userId` của server thắng tham số do model gửi). Rate limit: `/ai/chat/stream` 20/phút + 200/ngày, tạo event draft 20/phút + 200/ngày, xác nhận 30/phút, cùng các endpoint thông báo/digest. `?new=1` mở dialog tạo ở `/transactions`, `/calendar`, `/shopping`. **Chưa làm:** metrics/dashboard quan sát (mới có log JSON có cấu trúc).                                                                                                                                                                                                                                                                                                                                                        |

Ngoài danh sách Phase C, đợt này cũng đóng các khoảng trống shell DeepSeek đã audit: sidebar có `/financial`, `/forecast`, `/activity`; tìm kiếm toàn cục Ctrl/⌘K; menu thêm nhanh (Giao dịch, Sự kiện, Mua sắm, Hỏi Milo); menu tài khoản hiện email và xác nhận trước khi đăng xuất; `Modal` có focus trap và trả focus khi đóng.

### 10.3. Lỗi đã sửa

- **Web Push không giải mã được:** payload thiếu byte padding `0x02` của RFC 8188. Nay khớp từng byte với test vector RFC 8291 Phụ lục A, kèm test giải mã phía trình duyệt.
- **Web Push:** chỉ thử subscription đầu tiên; nay thử lần lượt và chỉ xoá subscription bị push service báo 404/410.
- **Gửi trùng:** hai worker có thể gửi cùng một delivery; nay claim trong DB trước khi gọi provider.
- **Rate limit:** request bị chặn bởi giới hạn ngày vẫn bị trừ lượt của giới hạn phút.
- **Activity log:** 3 lần ghi nằm ngoài transaction của thao tác.
- **Scheduler:** một job lỗi làm dừng các job sau (kể cả dọn dẹp), và có thể chạy chồng.
- **Báo lại sau khi dọn:** sau khi xoá dedupe 60 ngày, tháng ngân sách cũ và món mua sắm quá hạn lâu có thể bị báo lại; nay chỉ xét 58 ngày gần nhất.
- **Ngưỡng ngân sách bị bỏ sót:** chi phí sự kiện và giao dịch định kỳ không kích hoạt kiểm tra ngưỡng.
- **Lệch schema/migration:** index `zalo_link_states`.
- **Milo:**
  - Số tiền gõ không dấu sai 1.000 lần (“15 trieu” → 15.000đ, “2 cu” → 2.000đ).
  - “hôm kia” không được định tuyến; số sau “tháng 12”, “năm 2027” bị coi là giao dịch mới.
  - Chuỗi `</user_data>` trong tin nhắn đóng khối dữ liệu sớm; tên danh mục và mô tả món chưa được bọc trong prompt.
- **`/forecast`** sập khi API trả body rỗng; nay hiện thông báo lỗi.
- **Trang Hoạt động** hiện “Cập nhật dữ liệu” cho các thao tác thông báo; nay có nhãn tiếng Việt và link tới tab Thông báo.
- **`format:check` của CI** fail sẵn từ HEAD; nay toàn repo đạt chuẩn Prettier.

### 10.4. Giới hạn còn lại / chưa xác minh

- **Chưa kiểm tra trên trình duyệt** (môi trường làm việc không có công cụ trình duyệt): responsive 375/768/1280/1440 (§7.1), focus trap mới của `Modal` (dùng bởi khoảng 20 dialog), `HeroBanner` không còn cắt nội dung (để popover không bị che).
- **Chưa gửi thật qua dịch vụ ngoài:** Resend, push service của trình duyệt, Zalo. `EMAIL_PROVIDER=smtp` báo “provider unavailable”.
- **Zalo chưa dùng được:** bước liên kết gọi endpoint token của OA (không trả Zalo user id) nên luôn thất bại; gửi ZNS chưa làm. Kênh mặc định tắt và UI báo “Chưa khả dụng”. Cần đổi sang luồng OAuth của người dùng + Graph API khi có tài khoản OA thật. Redirect URI của ứng dụng Zalo phải là `<WEB_ORIGIN>/settings/notifications`.
- **Rate limiter** lưu trong bộ nhớ, chỉ đúng khi chạy một tiến trình API.
- **Attachment:** chưa nhận tệp ngay trong form tạo giao dịch; danh sách tệp lấy qua endpoint riêng thay vì nằm trong response chi tiết giao dịch/sự kiện (đã ghi vào API §5.6); chưa có kéo-thả và thanh tiến trình; khi xoá giao dịch/sự kiện, tệp bị ẩn ngay nhưng chỉ được soft-delete ở lượt dọn 6 giờ kế tiếp.
- **Digest:** “Lần gửi tiếp theo” chưa phản ánh kỳ đang chờ hết quiet hours hoặc đang gửi bù; bản xem trước chứa link hủy nhận thật của chính người xem.
- **Milo:**
  - “nào” được coi là từ để hỏi, nên câu không dấu “kham nao 2 trieu” không thành giao dịch (gõ có dấu vẫn đúng).
  - `get_shopping_summary` chỉ đếm tối đa 5 trang.
  - Gánh nặng định kỳ chỉ so với thu nhập định kỳ, chưa so với ngân sách.
- **Hook giao dịch định kỳ** chỉ kiểm tra ngưỡng ngân sách của tháng hiện tại.
- **Còn thiếu ở UI:** badge chưa đọc trên sidebar; công tắc Web Push không tự xin quyền trình duyệt (dùng nút “Bật trên trình duyệt này”); metrics/dashboard quan sát.
- **Migration có SQL viết tay mà Prisma 6 không biểu diễn được** (FK sở hữu `(id, user_id)`, partial index): `prisma migrate diff` luôn báo lệch các mục này. Khi sinh migration tự động phải xoá các lệnh DROP tương ứng.

### 10.5. Kết quả kiểm tra (2026-12-23, working tree chưa commit)

| Lệnh                                | Trước Phase C     | Sau                      |
| ----------------------------------- | ----------------- | ------------------------ |
| `pnpm format:check`                 | Fail (sẵn ở HEAD) | Pass                     |
| `pnpm lint`                         | Pass              | Pass                     |
| `pnpm typecheck`                    | Pass              | Pass                     |
| `pnpm test` — contracts / api / web | 95 / 240 / 290    | 95 / 418 / 314           |
| `pnpm test:e2e` (PostgreSQL thật)   | 34                | 50                       |
| `pnpm build`                        | Pass              | Pass                     |
| `prisma migrate status`             | 2 migration chờ   | 10 migration, up to date |

Migration mới: `20261223000000_add_notifications`, `20261223010000_add_attachments`, `20261223020000_add_email_digest`. Tài liệu đã cập nhật: `docs/API_SPECIFICATION.md` (§5.6 endpoint danh sách tệp, §16.5 Email Digest), `docs/DATABASE_DESIGN.md`, `docs/PRD.md` (ghi chú D21), `CLAUDE.md`.

---

**Tóm lại:** next phase nên đi theo thứ tự **“dữ liệu đúng → page kiểm tra được → agent đọc/đề xuất an toàn → tự động hóa chủ động”**. Trong bước tự động hóa có **Notification Engine** và **Milo Email Digest** — agent định kỳ chỉ gửi báo cáo tới chính chủ tài khoản, opt-in/mặc định tắt, chống trùng và giữ ranh giới privacy D21. Làm đúng thứ tự này giúp Milo không chỉ “trả lời hay” mà mọi câu trả lời đều kiểm chứng được trên màn hình, mọi thay đổi tài chính đều có xác nhận và mọi page đều là nguồn sự thật thống nhất.
