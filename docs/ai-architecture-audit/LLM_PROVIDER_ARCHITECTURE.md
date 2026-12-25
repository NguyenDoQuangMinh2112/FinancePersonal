# Kiến trúc LLM Provider

> Đường dẫn tính từ `apps/api/src/`. Audit không gọi provider thật và không thay đổi cấu hình. Số đo ghi "đo trước đó" là của ngày 24/12/2026, trước audit, bằng key môi trường dev và dữ liệu giả.

## 1. Trả lời nhanh

| Câu hỏi | Trả lời | Trạng thái |
| --- | --- | --- |
| Có LLM Gateway không? | Có, tự viết, chạy trong tiến trình API: `LlmGatewayService` | IMPLEMENTED |
| Có Provider Abstraction không? | Có: `LlmChatRequest` vào, `LlmTurnResult` ra, chung cho mọi provider | IMPLEMENTED |
| Agent có gọi provider trực tiếp không? | Không. Cả 5 nơi gọi chat và script eval đều qua gateway | IMPLEMENTED |
| Định tuyến mô hình theo độ phức tạp? | Không. Một chuỗi fallback chung cho mọi tác vụ | PLANNED (blueprint §8) |
| Kiểm soát chi phí từng Agent? | Có token mỗi lời gọi và mỗi lượt chat. **Không** có tên tính năng hay người dùng trong log gateway | PARTIALLY IMPLEMENTED (F-16) |
| Đổi provider có ảnh hưởng business logic không? | Không ảnh hưởng logic. **Có** ảnh hưởng chất lượng, vì mô hình và nhiệt độ khác nhau | IMPLEMENTED |
| Streaming token? | Không | NOT FOUND |

## 2. Các provider

| Provider | Mô hình mặc định | Nhiệt độ | Giao thức | Điểm riêng |
| --- | --- | --- | --- | --- |
| Groq | `openai/gpt-oss-120b` | 0.6 | OpenAI-compatible | `reasoning_effort: low`, đọc header token còn lại |
| Cloudflare Workers AI | `@cf/zai-org/glm-4.7-flash` | 0.4 | OpenAI-compatible | Tắt thinking, ước tính neuron, nhận biết hết hạn mức ngày |
| Mistral | `mistral-small-latest` | 0.4 | OpenAI-compatible | Đổi id của tool call |
| Gemini | `gemini-3.5-flash-lite` | 0.2 | `generateContent` riêng | Giữ `thoughtSignature`, làm sạch schema, không đặt giới hạn token đầu ra |
| OpenRouter | `openai/gpt-oss-120b:free` | 0.4 | OpenAI-compatible | Đo trước đó: mô hình mặc định trả 404 (F-20) |
| `rules` | — | — | Không gọi mạng | Bước cuối cùng |

File: `modules/ai/llm/{groq,cloudflare,mistral,gemini,openrouter}.provider.ts`. Phần chung cho bốn provider OpenAI-compatible: `openai-compatible.ts`.

Embedding là đường riêng, chỉ có Cloudflare `@cf/baai/bge-m3` (`modules/ai/embeddings/embeddings.service.ts:19`).

Tình trạng key dev đo trước đó: Groq, Cloudflare, Gemini, OpenRouter hợp lệ; Mistral trả 402. **Key trên production: UNVERIFIED.** `docs/DEPLOYMENT.md` chủ động không đặt key Gemini và OpenRouter trên production.

## 3. Luồng fallback

```mermaid
flowchart TD
  S["generate(request)"] --> N{"Còn provider trong thứ tự?"}
  N -->|"hết, hoặc gặp rules"| RL["Trả rules: caller dùng đường không LLM"]
  N -->|"còn"| K{"Có key?"}
  K -->|"không"| N
  K -->|"có"| B{"Circuit đang mở?"}
  B -->|"có: ghi skipped"| N
  B -->|"không"| C["Gọi, timeout 12 giây"]
  C -->|"thành công"| OK["Trả kết quả, xoá trạng thái lỗi"]
  C -->|"5xx hoặc timeout, lần đầu"| W["Chờ 300 ms, thử lại"]
  W --> C
  C -->|"429, 401/402/403, 4xx khác, lỗi lần hai"| N
```

| Lỗi | Phân loại | Thời gian nghỉ |
| --- | --- | --- |
| 429 | `rate_limited` | Theo `retry-after`, hoặc 60 giây |
| Hết hạn mức ngày (Cloudflare) | `daily_quota` | Tới 00:00 UTC |
| 401, 402, 403 | `key_rejected` | 5 phút |
| 5xx, timeout | `server_error`, `timeout` | Mở sau 2 lần liên tiếp, 60 giây tăng dần tới 5 phút |
| 4xx khác | `http_error` | Không nghỉ |

Bằng chứng: `modules/ai/llm/circuit-breaker.ts:35-58`, `modules/ai/llm/llm-errors.ts:42-54`.

## 4. Đánh giá từng khía cạnh

### Function calling — IMPLEMENTED

Tool khai báo một lần bằng Zod. `compactToolSchema` bỏ các giới hạn mà server sẽ kiểm lại, nhờ đó giảm token (đo trước đó: trung bình 1.435 xuống 872 token mỗi lời gọi, tính cả prompt). Luôn dùng `tool_choice: auto`.

### Structured output — PARTIALLY IMPLEMENTED

Chỉ bằng prompt. Không có `response_format`.

### Streaming — NOT FOUND ở mức token

Verifier cần cả câu trước khi gửi, nên stream token xung đột với thiết kế kiểm số. Giữ nguyên là hợp lý; người dùng đã thấy trạng thái từng bước.

### Token usage — IMPLEMENTED

Token vào, ra do provider báo. Mỗi lời gọi một dòng log, mỗi lượt chat cộng dồn trong `ai_messages.metadata`. Bốn dịch vụ diễn giải chỉ có dòng log của gateway, không phân biệt được là tính năng nào.

### Context window — PARTIALLY IMPLEMENTED

Không đếm token trước khi gửi và không cắt bớt. Kích thước bị giới hạn gián tiếp: tối đa 8 tool, 8 ghi nhớ, giới hạn độ dài tin nhắn, giới hạn số dòng của từng tool, 4 vòng. Hiện chưa cần thêm. **Khi thêm lịch sử hội thoại thì phải có giới hạn token.**

### Retry và timeout — IMPLEMENTED, thiếu hạn tổng

Mỗi lần gọi tối đa 12 giây. Trường hợp xấu nhất theo lý thuyết cho **một** lời gọi khi cả 5 provider treo: 5 × (12 + 0,3 + 12) ≈ 2 phút, và một lượt có tối đa 4 lời gọi. Circuit breaker làm các lần sau ngắn lại. Cần một hạn chung cho cả lượt (F-12).

### Rate limiting

| Loại | Trạng thái | Ghi chú |
| --- | --- | --- |
| Theo người dùng | IMPLEMENTED | 30 lần mỗi 15 phút, trong RAM |
| Chung cho mọi tính năng AI | NOT FOUND | Chú thích trong `ai-rate-limit.ts` nói dùng chung ngân sách, nhưng mỗi endpoint có bucket riêng: tối đa 5 × 30 (F-13) |
| Theo hạn mức provider | PARTIALLY IMPLEMENTED | Phản ứng khi nhận 429, không chủ động chia hạn mức |

Hạn mức free tier của Groq đo trước đó là 8.000 token mỗi phút và 100 yêu cầu mỗi cửa sổ. **Một người dùng tích cực có thể dùng hết phần của mọi người.** Khi đó hệ thống vẫn chạy nhưng bằng luật.

### Bảo mật key

- Key chỉ ở server, không có `VITE_*`. Log không chứa key hay prompt.
- Gemini đặt key trong query string của URL (`modules/ai/llm/gemini.provider.ts:95`). URL dễ lọt vào log proxy hoặc thông báo lỗi. Google hỗ trợ header `x-goog-api-key` (F-08).
- Key Gemini sai trả HTTP 400 nên bị xếp là `http_error`, không nghỉ: mỗi lượt lại thử key hỏng (F-20).

### Tính nhất quán khi đổi provider

Nhiệt độ chạy từ 0.2 tới 0.6 và mức suy luận khác nhau. Cùng một câu hỏi có thể khác giọng hoặc chọn tool khác khi Groq hết hạn mức. Eval `pnpm --filter @finmate/api eval:llm` có 25 ca để so sánh, chạy tay.

## 5. Mức sẵn sàng cho Requesty

> Chỉ đánh giá. **Audit này không tích hợp Requesty và không đổi provider.** Trong code hiện không có Requesty: NOT FOUND.

Requesty là một cổng trung gian: một endpoint kiểu OpenAI chuyển tới nhiều mô hình.

| Tiêu chí | Mức sẵn sàng | Lý do |
| --- | --- | --- |
| Kiến trúc | Cao | Endpoint OpenAI-compatible, dùng lại được `callOpenAiCompatible` |
| Ảnh hưởng business logic | Không | Agent và service chỉ biết gateway |
| Tool calling | Đã thử trước đó với `google/gemma-4-31b-it`, dữ liệu giả | Chạy được, khoảng 3,5 giây mỗi lời gọi |
| Chi phí | Chưa sẵn sàng | Mô hình trả phí trả 402 khi thử vì tài khoản chưa có số dư |
| Chính sách dữ liệu | **Cần quyết định** | Lưu dữ liệu 30 ngày theo thông tin đã xem, trái với yêu cầu Zero Data Retention. Vài mô hình miễn phí dùng dữ liệu để huấn luyện |
| Quan sát | Trung bình | Cần nhãn tính năng trong log trước (F-16) |

Việc phải làm nếu quyết định tích hợp sau này:

1. Thêm tên vào `LLM_PROVIDER_NAMES` (`modules/ai/llm/types.ts`).
2. Thêm biến key và mô hình trong `config/env.ts` và `.env.example`, chỉ phía server.
3. Viết adapter mỏng theo mẫu `openrouter.provider.ts`.
4. Đăng ký trong constructor của gateway (`modules/ai/llm/llm-gateway.service.ts:51-95`).
5. Thêm test theo mẫu `llm-gateway.service.spec.ts`, rồi chạy eval bằng dữ liệu giả.
6. Cập nhật tài liệu và thông báo quyền riêng tư.

Lưu ý: gateway trung gian thêm một điểm hỏng và một bên nhìn thấy dữ liệu tài chính. Fallback của Requesty cũng trùng việc với fallback đã có. Nếu dùng, nên coi nó là **một mắt xích trong chuỗi**, không thay chuỗi.

**Kết luận:** kiến trúc sẵn sàng, chính sách dữ liệu và số dư thì chưa.
