# Agentic Design Patterns trong FinMate

> Mỗi pattern được xét theo logic thực tế, không theo tên class. Đường dẫn tính từ `apps/api/src/`. Mã `F-xx`: [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md#2-sổ-phát-hiện).

## 1. Bảng tổng hợp

| Nhóm | Pattern | Trạng thái | Một câu |
| --- | --- | --- | --- |
| A | Supervisor | PLANNED | Chỉ có router từ khoá, không có Agent cấp trên |
| A | Hierarchical Multi-Agent | PLANNED | Chỉ có một Agent |
| A | Router | IMPLEMENTED | Từ khoá, không dùng LLM |
| A | Sequential Workflow | IMPLEMENTED | Điều phối lượt chat, bốn dịch vụ diễn giải |
| A | Parallel Agent Execution | NOT FOUND | Tool cũng chạy tuần tự |
| A | Collaborative Multi-Agent | PLANNED | — |
| A | Network/Swarm | NOT FOUND | — |
| B | ReAct | IMPLEMENTED | Vòng lặp tool, không lộ suy luận |
| B | Plan-and-Execute | NOT FOUND | — |
| B | Chain of Thought | PARTIALLY IMPLEMENTED | Suy luận nội bộ của provider, đã ẩn |
| B | Task Decomposition | PARTIALLY IMPLEMENTED | Chỉ tách nhiều khoản chi, bằng code |
| B | Reflection | NOT FOUND | Không có bước LLM tự phê bình |
| B | Self-Correction | IMPLEMENTED | Một vòng, do luật kích hoạt |
| B | Iterative Refinement | PARTIALLY IMPLEMENTED | Đúng một vòng |
| C | Function Calling / Tool Calling | IMPLEMENTED | 29 tool |
| C | Dynamic Tool Selection | IMPLEMENTED | Tối đa 8 tool mỗi lượt |
| C | Structured Output | PARTIALLY IMPLEMENTED | Bằng prompt rồi kiểm sau |
| C | Tool Result Validation | PARTIALLY IMPLEMENTED | Kiểm câu trả lời, không kiểm output của tool |
| C | Retry and Fallback | IMPLEMENTED | Có circuit breaker |
| D | Working Memory | IMPLEMENTED | Trong một lượt |
| D | Short-term Memory | PARTIALLY IMPLEMENTED | Có lưu, không gửi cho LLM |
| D | Long-term Memory | IMPLEMENTED | Có đồng ý |
| D | Episodic Memory | NOT FOUND | — |
| D | Semantic Memory | IMPLEMENTED | `ai_memories` |
| D | Procedural Memory | PARTIALLY IMPLEMENTED | Loại `RULE`, chỉ là văn bản |
| D | RAG | PARTIALLY IMPLEMENTED | Chỉ truy hồi ghi nhớ |
| D | Semantic Search | IMPLEMENTED | pgvector, khi có trên 8 ghi nhớ |
| D | Hybrid Search | NOT FOUND | Từ khoá là phương án thay thế, không kết hợp |
| E | Multi-Agent Debate | NOT FOUND | — |
| E | Critic-Evaluator | PARTIALLY IMPLEMENTED | Bộ kiểm bằng luật, chỉ cho chat |
| E | Human-in-the-loop | IMPLEMENTED | Bắt buộc với mọi thao tác ghi |
| E | Event-driven Agents | NOT FOUND | Có job theo lịch, không có LLM |
| E | Autonomous Agents | NOT FOUND | Đúng với yêu cầu sản phẩm |
| E | Multi-Agent Planning | NOT FOUND | — |

## 2. Nhóm A: Orchestration

### Supervisor — PLANNED

- **Nguyên lý:** một Agent LLM nhận yêu cầu, giao cho Agent chuyên môn, rồi tổng hợp kết quả.
- **Trong FinMate:** `report_next_phase.md` §4 dùng từ "supervisor" và đánh dấu xong. Code tương ứng là `routeVnIntent` (`domain/assistant/vn-intent-router.ts:382`), một hàm thuần so khớp cụm từ. Nó không gọi LLM, không giao việc, không nhận kết quả về. `AiOrchestratorService` chạy đúng một vòng lặp Agent.
- **Đánh giá:** gọi đây là supervisor sẽ làm người tiếp quản hiểu sai. Tên đúng là *deterministic router*.
- **Khi nào nên áp dụng:** khi một câu hỏi thường xuyên cần từ hai chuyên môn trở lên và một Agent với 8 tool chọn sai có số liệu chứng minh.

### Hierarchical Multi-Agent — PLANNED

- **Nguyên lý:** nhiều tầng supervisor, mỗi tầng quản một nhóm Agent.
- **Trong FinMate:** không có Agent thứ hai nên không có phân cấp.
- **Khi nào nên áp dụng:** khi một supervisor đã phải quản quá nhiều Agent. FinMate chưa có tầng đầu tiên.

### Router — IMPLEMENTED

- **Nguyên lý:** phân loại đầu vào rồi chuyển sang nhánh xử lý phù hợp.
- **Trong FinMate:** 11 domain, mỗi domain một nhóm tool. Trần 8 tool. Câu không khớp nhận nhóm `general` gồm 6 tool đọc.
- **Đánh giá:** nhanh, miễn phí, kiểm thử được (bộ câu thử khoảng 365 dòng, mỗi câu chạy cả dạng có dấu và không dấu). Schema tool gửi đi giảm từ 3.755 token (đủ 29 tool) xuống còn một phần nhỏ.
- **Hạn chế:** chỉ hiểu cụm từ đã khai báo. Không phân biệt "sửa", "xoá", "chuyển" với "ghi mới" (F-01). Danh sách cụm từ trùng một phần với `RulesAssistantService` (F-25).

### Sequential Workflow — IMPLEMENTED

- **Nguyên lý:** các bước cố định, thứ tự do code quy định.
- **Trong FinMate:** `handleMessage` (`modules/ai/ai-orchestrator.service.ts:59`); bốn dịch vụ diễn giải (tính số → hỏi cache → gọi LLM → kiểm → lưu).
- **Đánh giá:** lựa chọn đúng. Bốn tính năng này không cần Agent.

### Parallel Agent Execution — NOT FOUND

- **Nguyên lý:** nhiều Agent chạy đồng thời rồi gộp.
- **Trong FinMate:** không có. Ngay cả nhiều tool call trong một lượt cũng chạy tuần tự (`modules/ai/agent-loop.ts:540`).
- **Nên làm gì:** nếu đo thấy độ trễ do tool, chạy song song **các tool đọc** trong cùng một lượt bằng `Promise.all`. Không cần thêm Agent.

### Collaborative Multi-Agent — PLANNED, Network/Swarm — NOT FOUND

- **Nguyên lý:** Agent ngang hàng trao đổi hoặc chuyển giao cho nhau, không có điều phối trung tâm.
- **Đánh giá:** không phù hợp với ứng dụng tài chính cần truy vết và chi phí thấp. Không khuyến nghị.

## 3. Nhóm B: Reasoning

### ReAct — IMPLEMENTED (dạng rút gọn)

- **Nguyên lý:** xen kẽ suy luận (Reason) và hành động (Act), dùng kết quả hành động để suy luận tiếp.
- **Trong FinMate:** `runAgentLoop` (`modules/ai/agent-loop.ts:426-628`) gọi mô hình, chạy tool, đưa kết quả lại, tối đa 4 vòng.
- **Khác bản gốc:** không yêu cầu mô hình viết "Thought". Suy luận nội bộ bị tắt hoặc ẩn. Vòng lặp dừng ngay khi có tool L2.
- **Đánh giá:** phù hợp. Thiếu phát hiện lời gọi lặp y hệt.

### Plan-and-Execute — NOT FOUND

- **Nguyên lý:** lập kế hoạch nhiều bước trước, thực hiện từng bước, lập lại khi cần.
- **Khi nào nên áp dụng:** yêu cầu như "lập kế hoạch trả nợ 6 tháng tới rồi điều chỉnh ngân sách". Phần tính toán nên là workflow bằng code trên `simulateForecast`; LLM chỉ nên chọn giả định và giải thích.

### Chain of Thought — PARTIALLY IMPLEMENTED

- **Nguyên lý:** mô hình suy luận từng bước trước khi trả lời.
- **Trong FinMate:** không có prompt yêu cầu CoT. Groq chạy với `reasoning_effort: 'low'` và `include_reasoning: false` (`modules/ai/llm/groq.provider.ts:23-25`). Cloudflare tắt thinking. Phần thinking của Gemini bị bỏ.
- **Đánh giá:** ẩn suy luận là đúng. Vì mỗi provider suy luận ở mức khác nhau, chất lượng thay đổi theo provider đang được dùng.

### Task Decomposition — PARTIALLY IMPLEMENTED

- **Nguyên lý:** chia việc lớn thành việc nhỏ.
- **Trong FinMate:** `parseVnExpenseItems` (`domain/assistant/vn-expense-parser.ts:620`) tách "phở 45k, cà phê 30k" thành nhiều khoản, bằng luật. LLM không phân rã.
- **Hạn chế:** câu có hai ý khác loại ("ghi phở 45k rồi cho xem ngân sách") không được xử lý trọn: vòng lặp dừng khi tool L2 đầu tiên chạy xong.

### Reflection — NOT FOUND

- **Nguyên lý:** LLM tự đánh giá kết quả của mình rồi cải thiện.
- **Trong FinMate:** bước kiểm là luật, không phải LLM. Vì vậy đây không phải Reflection.
- **Khuyến nghị:** chưa cần. Kiểm số bằng luật rẻ và đáng tin hơn nhờ LLM tự kiểm.

### Self-Correction — IMPLEMENTED

- **Nguyên lý:** phát hiện lỗi rồi thử lại với thông tin về lỗi.
- **Trong FinMate:** hai chỗ. (1) Lỗi tham số tool được trả về cho mô hình (`:542-609`). (2) Verifier phát hiện số lạ thì gửi `correctionMessage` và cho viết lại một lần (`:504-511`). Lần viết lại bị bỏ qua nếu Groq báo còn quá ít token (`:390`).
- **Đánh giá:** thiết kế tốt, có đường lùi an toàn. Bốn dịch vụ diễn giải không được hưởng (F-03).

### Iterative Refinement — PARTIALLY IMPLEMENTED

- **Nguyên lý:** cải thiện kết quả qua nhiều vòng.
- **Trong FinMate:** đúng một vòng sửa. Tăng số vòng không đáng với hạn mức free tier.

## 4. Nhóm C: Tools

### Function Calling và Tool Calling — IMPLEMENTED

- **Nguyên lý:** mô hình trả về tên hàm và tham số JSON, ứng dụng thực thi. Hai tên chỉ cùng một cơ chế.
- **Trong FinMate:** định nghĩa bằng Zod, chuyển sang JSON Schema trong `modules/ai/tool-schema.ts`, chuẩn hoá qua năm provider, thực thi ở `ToolRegistryService.execute`.
- **Đánh giá:** điểm mạnh. Mô hình không chạm được vào database hay `userId`.

### Dynamic Tool Selection — IMPLEMENTED

- **Nguyên lý:** chỉ đưa cho mô hình các tool liên quan.
- **Trong FinMate:** `selectForIntent` (`modules/ai/tool-registry.service.ts:119`). Tool ngoài danh sách bị từ chối khi mô hình tự gọi (`modules/ai/agent-loop.ts:553`).

### Structured Output — PARTIALLY IMPLEMENTED

- **Nguyên lý:** ép đầu ra đúng schema.
- **Trong FinMate:** bốn dịch vụ diễn giải yêu cầu JSON bằng câu chữ, sau đó parse và kiểm (hai nơi bằng Zod, hai nơi kiểm tay). Không dùng `response_format` hay JSON mode của provider.
- **Khuyến nghị:** dùng Zod cho cả bốn. Chỉ bật `response_format` nếu log cho thấy tỉ lệ parse lỗi đáng kể.

### Tool Result Validation — PARTIALLY IMPLEMENTED

- **Nguyên lý:** kiểm kết quả tool trước khi tin.
- **Trong FinMate:** kết quả tool đến từ service nội bộ nên không có schema kiểm. Thay vào đó, câu trả lời cuối được đối chiếu với kết quả tool.
- **Lỗ hổng đã chạy thử:** nói sai tên ví đi với số dư đúng thì vẫn lọt (F-17).

### Retry and Fallback — IMPLEMENTED

- **Trong FinMate:** thử lại một lần sau 300 ms cho lỗi 5xx và timeout; chuyển provider; circuit breaker; cuối cùng là luật (`modules/ai/llm/llm-gateway.service.ts:104-176`).
- **Hạn chế:** không có hạn thời gian tổng cho cả lượt (F-12).

## 5. Nhóm D: Memory

Phân tích đầy đủ ở [MEMORY_RAG_ARCHITECTURE.md](MEMORY_RAG_ARCHITECTURE.md).

| Pattern | Nguyên lý | Code | Đánh giá và khi nào cần thêm |
| --- | --- | --- | --- |
| Working | Dữ liệu đang xử lý | `messages`, `evidence` trong `modules/ai/agent-loop.ts:445-470` | Đủ |
| Short-term | Các lượt gần nhất của hội thoại | Lưu ở `ai_messages`, **không nạp vào prompt** | Cần sớm (F-02) |
| Long-term | Thông tin bền giữa các phiên | `modules/ai/memory/memory.service.ts:45` | Tốt, có đồng ý rõ ràng |
| Episodic | Sự kiện đã xảy ra, có thời điểm | — | Chưa cần: sổ giao dịch và activity log đã giữ sự kiện |
| Semantic | Sự thật, sở thích | Loại `PREFERENCE`, `GOAL_CONTEXT`, `HABIT` | Tốt |
| Procedural | Cách làm, quy tắc | Loại `RULE`. Chỉ là văn bản tham khảo, không ép được hành vi | Quy tắc quan trọng nên là cấu hình có cấu trúc |
| RAG | Truy hồi tài liệu rồi sinh | `recall` đưa ghi nhớ vào prompt | Không cần RAG cho số liệu: tool chính xác hơn |
| Semantic Search | Tìm theo nghĩa bằng vector | `closest` (`:136`) | Đủ cho 200 mục mỗi người |
| Hybrid Search | Trộn điểm vector và từ khoá | — | Chỉ thêm khi đánh giá truy hồi cho thấy thiếu |

## 6. Nhóm E: Advanced

### Multi-Agent Debate — NOT FOUND

- **Nguyên lý:** nhiều Agent tranh luận để chọn đáp án.
- **Đánh giá:** tốn gấp nhiều lần token, không giúp gì khi đáp án đúng đã nằm trong database. Không khuyến nghị.

### Critic-Evaluator — PARTIALLY IMPLEMENTED

- **Nguyên lý:** một thành phần riêng chấm kết quả và yêu cầu sửa.
- **Trong FinMate:** `verifyAnswer` là evaluator bằng luật, trong luồng chạy thật, chỉ cho chat. Bộ chấm `modules/ai/eval/` chạy tay, ngoài luồng.
- **Khuyến nghị:** mở rộng verifier bằng luật cho bốn dịch vụ diễn giải trước. LLM evaluator chỉ nên dùng ngoại tuyến để chấm giọng văn.

### Human-in-the-loop — IMPLEMENTED

- **Nguyên lý:** con người duyệt trước hành động có hậu quả.
- **Trong FinMate:** mọi tool L2 chỉ tạo đề xuất; `approve` validate lại, chống bấm đúp, hết hạn 15 phút (`modules/ai/proposal.service.ts:99`).
- **Đánh giá:** điểm mạnh nhất về an toàn. Tuy vậy người duyệt dễ bấm theo quán tính, nên đề xuất **sai loại** vẫn nguy hiểm (F-01).

### Event-driven Agents — NOT FOUND

- **Nguyên lý:** Agent khởi động khi có sự kiện (vượt ngân sách, đến ngày lương).
- **Trong FinMate:** notification engine phát hiện sự kiện bằng luật và gửi mẫu câu có sẵn, không có LLM.
- **Đánh giá:** hợp lý. Dùng LLM ở đây chỉ đổi lời văn, thêm chi phí và rủi ro gửi dữ liệu mà người dùng không yêu cầu.

### Autonomous Agents và Multi-Agent Planning — NOT FOUND

- **Đánh giá:** tự trị trong việc ghi tiền trái với ràng buộc "agent không tự ghi sổ". Không khuyến nghị.

## 7. Kết luận

FinMate dùng đúng những pattern đơn giản: router, vòng lặp có giới hạn, fallback, người duyệt. Phần thiếu đáng giá nhất không phải pattern nâng cao, mà là **short-term memory** và việc **áp dụng verifier cho mọi nơi LLM viết ra số tiền**.
