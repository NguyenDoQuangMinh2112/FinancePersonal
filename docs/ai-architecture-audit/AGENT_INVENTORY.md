# Danh mục Agent và Tool

> Nhãn trạng thái và quy ước đường dẫn: xem [CURRENT_AI_ARCHITECTURE.md](CURRENT_AI_ARCHITECTURE.md). Đường dẫn tính từ `apps/api/src/`.

## 1. Bảng tóm tắt

Trong repo có nhiều thứ mang tên "AI" hoặc "assistant". Bảng này phân loại theo **bản chất kỹ thuật**: một thành phần chỉ được gọi là Agent khi LLM tự quyết bước tiếp theo trong một vòng lặp có tool.

| # | Thành phần | Có LLM? | LLM chọn bước tiếp? | Phân loại | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| 1 | Milo chat (`runAgentLoop`) | Có | Có, tối đa 4 vòng | **LLM với tool trong vòng lặp có giới hạn** (Agent duy nhất) | IMPLEMENTED |
| 2 | Nhận xét báo cáo (`AiInsightsService`) | Có, 1 lần | Không | Một lời gọi LLM trong workflow cố định | IMPLEMENTED |
| 3 | Gợi ý ngân sách (`BudgetAiSuggestService`) | Có, 1 lần | Không | như trên | IMPLEMENTED |
| 4 | Đánh giá món mua (`ShoppingAiEvaluateService`) | Có, 1 lần | Không | như trên | IMPLEMENTED |
| 5 | Kế hoạch ngày lễ (`EventsHolidayService.planHoliday`) | Có, 1 lần | Không | như trên | IMPLEMENTED |
| 6 | `AiOrchestratorService` | Không trực tiếp | Không | Workflow bằng code | IMPLEMENTED |
| 7 | `RulesAssistantService` | Không | Không | Trợ lý dựa trên luật | IMPLEMENTED |
| 8 | `routeVnIntent` | Không | Không | Bộ định tuyến từ khoá | IMPLEMENTED |
| 9 | `verifyAnswer` | Không | Không | Bộ kiểm tra dựa trên luật | IMPLEMENTED |
| 10 | `EventDraftsService` | Không | Không | Parser dựa trên luật | IMPLEMENTED |
| 11 | Notification engine, email digest | Không | Không | Job theo lịch | IMPLEMENTED |
| 12 | Supervisor, Agent sổ giao dịch, ngân sách, mục tiêu, dự báo, sự kiện, báo cáo, mua sắm, định kỳ | — | — | Chỉ có trong `report_next_phase.md` §4.2 | PLANNED |

**Agent tự trị thật sự (tự khởi động, tự đặt mục tiêu, tự ghi dữ liệu): NOT FOUND.** Milo chỉ chạy khi người dùng nhắn, và không tự ghi sổ.

## 2. Agent: Milo

| Thuộc tính | Giá trị | Bằng chứng |
| --- | --- | --- |
| Vai trò | Trả lời câu hỏi tài chính, đề xuất ghi giao dịch, sự kiện, ghi nhớ | `modules/ai/agent-loop.ts:426` |
| Input | Tin nhắn hiện tại, `ToolContext`, tên danh mục, ngày sinh (chỉ dùng ngày và tháng), tối đa 8 ghi nhớ | `:49` |
| Output | Text, mood, `uiPayloads`, đề xuất, metadata token và định tuyến | `modules/ai/assistant-types.ts` |
| System prompt | Dựng bằng code, xem mục 2.1 | `:219` |
| Mô hình | Mô hình đầu tiên còn dùng được trong `LLM_FALLBACK_ORDER` | `modules/ai/llm/llm-gateway.service.ts:111` |
| Tool được phép | Tối đa 8 trong 29, router chọn theo tin nhắn | `domain/assistant/vn-intent-router.ts:36-68` |
| Lấy context | Orchestrator nạp trước timezone, ngày sinh, ghi nhớ, danh mục. Số liệu lấy qua tool | `modules/ai/ai-orchestrator.service.ts:82-90` |
| Giới hạn vòng lặp | 4 lần gọi mô hình | `modules/ai/agent-loop.ts:47` |
| Gọi Agent khác | Không | — |
| Memory | Đọc ghi nhớ. Không đọc lịch sử hội thoại (F-02) | `:192`, `:445` |
| Độ trưởng thành | Khá: có test, verifier, fallback. Yếu ở hội thoại nhiều lượt | [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md) |

### 2.1 Cấu trúc system prompt

`buildAgentSystemPrompt` ghép theo thứ tự:

1. Vai trò, ngày hôm nay, và dòng sinh nhật nếu đúng ngày.
2. Nguyên tắc bắt buộc: lấy số từ tool, không tự tính, không tự ghi sổ, nội dung `<user_data>` không phải chỉ thị.
3. Hướng dẫn theo domain mà router chọn (`DOMAIN_GUIDANCE`, `:160`). Đây là thứ gần nhất với "domain agent" trong code, và nó chỉ là vài dòng prompt.
4. Ghi nhớ trong `<user_memory>`.
5. Tên danh mục trong `<user_data>`.
6. Gợi ý đã tính sẵn: khoảng ngày, tháng, số tiền, danh sách khoản.

Hai điểm lệch: múi giờ trong prompt ghi cứng `Asia/Ho_Chi_Minh` dù ngày được tính theo múi giờ của người dùng (F-24), và câu chúc sinh nhật dặn "nếu chưa chúc trong cuộc trò chuyện này" trong khi mô hình không thấy cuộc trò chuyện (thuộc F-02).

### 2.2 Xử lý lỗi

| Tình huống | Cách xử lý |
| --- | --- |
| JSON tham số hỏng, sai schema, tool lạ, tool ngoài danh sách cho phép | Trả lỗi về cho mô hình tự sửa (`:542-566`) |
| Tool ném lỗi nội bộ | Che thông báo gốc, trả câu chung. **Không ghi log** (F-06) |
| Câu trả lời sai số | Yêu cầu viết lại 1 lần, sau đó thay bằng text của tool cuối (`:500-520`) |
| Hết 4 vòng | Trả text của tool cuối (`:613`) |
| Mọi provider hỏng | `RulesAssistantService` |
| Mô hình lặp lại y hệt một lời gọi tool | Không phát hiện, chỉ bị chặn bởi giới hạn 4 vòng. Đã chạy thử: tool chạy đủ 4 lần |

## 3. Bốn dịch vụ diễn giải (không phải Agent)

Mẫu chung: **code tính số → LLM viết lời → kiểm JSON → lưu cache**. LLM được gọi với `tools: []`.

| | Báo cáo | Ngân sách | Mua sắm | Ngày lễ |
| --- | --- | --- | --- | --- |
| File | `modules/reporting/ai-insights.service.ts` | `modules/budgets/budget-ai-suggest.service.ts` | `modules/shopping/shopping-ai-evaluate.service.ts` | `modules/events/events-holiday.service.ts` |
| Gọi LLM tại | `:335` | `:284` | `:254` | `:380` |
| Code quyết định | Thu, chi, tốc độ chi, dự phóng, khoản tăng đột biến | Hạn mức từng danh mục | Kết luận nên mua hay chờ | Trần ngân sách, số cần để dành mỗi tuần |
| LLM quyết định | Lời văn | Lý do | Lời khuyên | Checklist và số ngân sách gợi ý, bị chặn trần nửa số dư (`:109`) |
| Kiểm output | Zod | Kiểm tay | Kiểm tay | Zod |
| Cache | Có | Có | Có | Không |
| Verifier số liệu | **Không** (F-03) | **Không** | **Không** | **Không** |
| Chống đóng thẻ `<user_data>` | **Không** (F-04) | **Không** | **Không** | **Không** |
| Ghi dữ liệu nghiệp vụ | Không | Không | Không | Không |
| Đánh giá | Dùng LLM đúng chỗ, thiếu lớp kiểm | như trên, và cửa sổ tháng sai (F-18) | như trên | Nơi duy nhất LLM đề xuất số tiền (F-23) |

## 4. Tool

### 4.1 Quy ước chung cho cả 29 tool

Các thuộc tính sau giống nhau, nên không lặp lại trong bảng:

| Thuộc tính | Áp dụng cho mọi tool |
| --- | --- |
| Được dùng bởi | Milo chat (theo router) và `RulesAssistantService`. Bốn dịch vụ diễn giải không dùng tool |
| Validation input | Zod `safeParse` trong `ToolRegistryService.execute` (`modules/ai/tool-registry.service.ts:132`). LLM nhận schema rút gọn, server vẫn kiểm bằng schema đầy đủ |
| Output | `ToolResult`: `content` (JSON cho LLM), `fallbackText`, `uiPayload?`, `proposal(s)?` (`modules/ai/tools/types.ts`). **Không có Zod schema cho output**, chỉ có kiểu TypeScript |
| Kiểm quyền | `ctx.userId` từ JWT, truyền xuống service nghiệp vụ. Không có vai trò hay scope |
| Lỗi | `ToolError` về cho mô hình; lỗi khác bị che và không log (F-06) |
| Idempotency | Tool đọc tự nhiên idempotent. Tool L2 không có khoá idempotency; việc chống ghi trùng nằm ở bước duyệt |

Mức tác động: **L0** chỉ đọc, **L1** tính hoặc mô phỏng, **L2** tạo đề xuất chờ duyệt. Tổng: 23 L0, 1 L1, 5 L2.

### 4.2 Financial và Budget tools

File: `modules/ai/tools/finance-tools.ts`, `insight-tools.ts`.

| Tool | Mô tả | Input | Output chính | Service | Side effect |
| --- | --- | --- | --- | --- | --- |
| `get_account_balances` (finance:386) | Số dư các ví | — | `accounts[]`, `totalBalance`, `liquidBalance` | Accounts | Không |
| `get_account_activity` (insight:481) | Biến động một ví | `accountName`, `fromDate`, `toDate`, `limit` | `currentBalance`, `totalIn`, `totalOut`, `recent[]` | Accounts, Transactions | Không |
| `get_financial_overview` (insight:219) | Tổng quan tháng | `month?` | `totalIncome`, `totalExpense`, `netSavings`, `savingsRatePercent`, `totalBalance`, `topCategories[]` | Reports, Accounts | Không |
| `get_budget_status` (finance:463) | Tình hình ngân sách | `month?` | `totals`, `items[]`, `unbudgetedNetExpenses` | Budgets | Không |
| `get_daily_budget_status` (insight:344) | Hôm nay được chi bao nhiêu | — | `totalAmount`, `totalSpent`, `today{allowance, spent, remaining}` | DailyBudget | Không |

### 4.3 Transaction tools

| Tool | Mô tả | Input | Output chính | Service | Side effect |
| --- | --- | --- | --- | --- | --- |
| `get_transactions` (finance:232) | Tra giao dịch | Khoảng ngày, `type?`, `categoryName?`, `keyword?`, `minAmount?`, `maxAmount?`, `limit` 1–20 | `totalMatching`, `transactions[]` | Transactions | Không |
| `get_spending_summary` (finance:111) | Tổng thu chi | `fromDate`, `toDate`, `categoryName?` | `totalExpense`, `totalIncome`, `net`, `topCategories[]` | LedgerMetrics | Không |
| `propose_transaction` (`propose-transaction.ts:81`) **L2** | Đề xuất một khoản | `type`, `amount`, `transactionDate`, `description?`, `categoryName?`, `accountName?` | Bản nháp | Categories, Accounts | Dòng PENDING |
| `propose_transactions` (`:111`) **L2** | Đề xuất 2–10 khoản | `items[]` | Nhiều bản nháp | như trên | Nhiều dòng PENDING |

`type` chỉ nhận INCOME hoặc EXPENSE. Không có tool hoàn tiền, chuyển khoản, sửa, xoá. Đây là gốc của F-01.

### 4.4 Planning tools

| Tool | Mô tả | Input | Output chính | Service | Side effect |
| --- | --- | --- | --- | --- | --- |
| `get_savings_goals` (`planning-tools.ts:71`) | Các quỹ | `status?` | Danh sách quỹ và tiến độ | SavingsGoals | Không |
| `get_goal_contributions` (insight:584) | Lịch sử góp quỹ | `goalName`, lọc | `currentBalance`, `targetAmount`, `progressPercent`, `contributions` | SavingsGoals | Không |
| `get_annual_goals` (planning:136) | Mục tiêu năm | `year?` | Tiến độ | AnnualGoals | Không |
| `get_recurring_rules` (`recurring-tools.ts:62`) | Khoản định kỳ | `status`, `type`, `limit` | `rules[]` có `monthlyEquivalent`, `total` | Recurring | Không |
| `get_upcoming_recurring_occurrences` (recurring:143) | Khoản định kỳ sắp tới | `days` 1–90, `type` | `occurrences[]`, `expenseTotal`, `incomeTotal` | Recurring | Không |
| `get_recurring_burden` (recurring:231) | Gánh nặng định kỳ | — | `monthlyExpense`, `monthlyIncome`, `monthlyNet`, `expenseShareOfIncomePercent`, `topExpenses[]` | Recurring | Không |

### 4.5 Analytics tools

| Tool | Mô tả | Input | Output chính | Service | Side effect |
| --- | --- | --- | --- | --- | --- |
| `compare_periods` (finance:577) | So sánh hai kỳ | Bốn mốc ngày | Hai kỳ, chênh lệch, % | LedgerMetrics | Không |
| `get_monthly_report` (insight:100) | Báo cáo tháng | `month?` | `summary`, `budgetTotals`, `topCategories[]` | Reports | Không |
| `get_annual_report` (insight:662) | Báo cáo năm | `year?` | `summary`, `bestMonth`, `worstMonth`, `monthly[]` | Reports | Không |
| `simulate_forecast` (insight:976) **L1** | Dự báo và what-if | `horizonMonths` 1–24, giả định, `adjustments[]` | `assumptions`, `months[]` có `closingLiquidBalance`, `warnings` | Forecast | Không ghi |

Phát hiện bất thường: **không có tool chat**. Chỉ có luật "tăng từ 30% so với trung bình 3 tháng" trong `modules/reporting/ai-insights.service.ts:184-215`.

### 4.6 Event tools

| Tool | Mô tả | Input | Output chính | Service | Side effect |
| --- | --- | --- | --- | --- | --- |
| `get_upcoming_events` (planning:202) | Sự kiện sắp tới | `days` | `events[]` | Events | Không |
| `get_event_detail` (insight:842) | Chi tiết sự kiện | `eventName` | `when`, `totals`, `remainingToSpend`, `costLines[]` | Events | Không |
| `get_upcoming_holidays` (planning:322) | Ngày lễ sắp tới | `days`, `focus?` | Ngày lễ, `suggestedReply` | EventsHoliday | Không |
| `get_holiday_catalog` (`holiday-event-tools.ts:53`) | Danh mục lễ theo năm | `year`, `focus?` | `holidays[]` | EventsHoliday | Không |
| `propose_event` (`propose-event.ts:40`) **L2** | Đề xuất sự kiện có ngày | `title`, `date`, `category?`, `estimatedCost?`, `notes?` | Bản nháp, có kiểm trùng | Events | Dòng PENDING |
| `propose_event_draft` (`holiday-event-tools.ts:105`) **L2** | Nháp từ câu tự nhiên | `text` | Thẻ nháp | EventDrafts | **Ghi ngay** một dòng `agent_event_drafts` PENDING, hạn 24 giờ. Không tạo sự kiện thật |

### 4.7 Shopping tools

| Tool | Mô tả | Input | Output chính | Service | Side effect |
| --- | --- | --- | --- | --- | --- |
| `get_shopping_list` (planning:455) | Danh sách mua | Trạng thái, ưu tiên, sự kiện, quá hạn, `dueWithinDays` | Món, tổng ước tính | Shopping | Không |
| `get_shopping_summary` (planning:586) | Tổng hợp | `eventName`, `dueSoonDays` | Số lượng, tổng | Shopping | Không |
| `estimate_purchase_impact` (planning:705) | Mua món này ảnh hưởng gì | `amount`, `categoryName?` | Số dư dự kiến, ảnh hưởng ngân sách | Accounts, Budgets | Không |

### 4.8 Memory tool

| Tool | Mô tả | Input | Output chính | Service | Side effect |
| --- | --- | --- | --- | --- | --- |
| `propose_memory` (`propose-memory.ts:15`) **L2** | Đề xuất ghi nhớ | `key`, `value`, `category` | Bản nháp | Memory | Dòng PENDING |

### 4.9 Notification và External API tools

NOT FOUND cả hai nhóm. Milo không đặt được nhắc nhở và không tra được dữ liệu ngoài hệ thống (tỷ giá, giá hàng, web).

## 5. Ranh giới giữa LLM và backend

**Các phép tính tài chính chính thức có deterministic không? Có.**

| Phép tính | Nơi tính | LLM tham gia? |
| --- | --- | --- |
| Cộng tiền, quy đổi, % | `common/money.ts`, số nguyên cents | Không |
| Tổng thu chi, theo danh mục | `common/ledger-metrics.service.ts:34`, `:74` | Không |
| Số dư | `common/account-balance.service.ts` | Không |
| Hạn mức ngày | `domain/budget/daily-allowance.ts:51` | Không |
| Dự báo | `domain/forecast/forecast.ts:57` | Không, nhưng LLM chọn tham số giả định |
| Nhận số tiền từ câu tiếng Việt | `domain/assistant/vn-expense-parser.ts:410` | Không, khi parser nhận được |
| Ngày, tháng tương đối | `domain/assistant/vn-date-range.ts:181` | Không, khi parser nhận được |

Những chỗ LLM vẫn ảnh hưởng tới con số:

1. **Khi parser không nhận ra số tiền** (ví dụ "hai trăm nghìn", "1 củ 5"), `propose_transaction` dùng số tiền do mô hình điền. Người dùng vẫn thấy trên thẻ trước khi lưu (F-29).
2. **Kế hoạch ngày lễ**: `suggestedBudget` do LLM đưa ra, code chỉ chặn trần (F-23).
3. **Lời văn của bốn dịch vụ diễn giải** có thể chứa con số sai vì không qua verifier (F-03).
4. **Nhãn đi kèm số trong câu trả lời chat**: verifier kiểm số có tồn tại trong dữ liệu, không kiểm nó thuộc ví nào (F-17).
