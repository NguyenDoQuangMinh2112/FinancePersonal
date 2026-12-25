# Memory và RAG

> Đường dẫn tính từ `apps/api/src/`. Mã `F-xx`: [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md#2-sổ-phát-hiện).

## 1. Tóm tắt

FinMate có **long-term memory thật**, do người dùng chủ động lưu, truy hồi bằng pgvector. FinMate **chưa có trí nhớ trong cuộc trò chuyện**: tin nhắn trước được lưu và hiển thị nhưng mô hình không nhìn thấy (F-02). Đây là khoảng cách lớn nhất giữa cảm nhận của người dùng và thực tế.

| Loại | Trạng thái | Bằng chứng |
| --- | --- | --- |
| Conversation history (lưu trữ) | IMPLEMENTED | `ai_conversations`, `ai_messages` (`apps/api/prisma/schema.prisma:675`, `:690`) |
| Conversation history (đưa vào LLM) | NOT FOUND | `modules/ai/agent-loop.ts:445` |
| Working memory | IMPLEMENTED | Biến trong `runAgentLoop` |
| Long-term memory | IMPLEMENTED | `modules/ai/memory/memory.service.ts` |
| Semantic memory | IMPLEMENTED | cùng bảng `ai_memories` |
| Episodic memory | NOT FOUND | — |
| Embedding | IMPLEMENTED | Cloudflare `@cf/baai/bge-m3`, timeout 3 giây |
| Vector storage | IMPLEMENTED | pgvector, cột `embedding` không cố định số chiều, không có ANN index |
| RAG trên tài liệu | NOT FOUND | — |
| Compression, tóm tắt | NOT FOUND | — |

## 2. Luồng ghi và đọc

```mermaid
flowchart TB
  subgraph Ghi["Ghi: luôn cần người dùng đồng ý"]
    F["Form Ghi nhớ"] -->|"USER_EXPLICIT"| Save["MemoryService.save"]
    Ch["'Nhớ giúp mình là...'"] --> PM["propose_memory"] --> Card["Thẻ đề xuất"] -->|"bấm Lưu: ASSISTANT_CONFIRMED"| Save
    Save --> T[("ai_memories, embedding để trống")]
  end
  subgraph Doc["Đọc: mỗi lượt chat"]
    Q["Tin nhắn"] --> Cnt{"Trên 8 mục?"}
    Cnt -->|"không"| All["Lấy tất cả, không gọi embedding"]
    Cnt -->|"có"| E{"Embedding dùng được?"}
    E -->|"có"| Vec["8 mục gần nghĩa nhất"]
    E -->|"không"| Kw["8 mục trùng nhiều từ nhất"]
    All --> P["Khối user_memory trong system prompt"]
    Vec --> P
    Kw --> P
  end
  T --> Cnt
```

## 3. Chi tiết từng khía cạnh

| Khía cạnh | Cách làm hiện tại | Đánh giá |
| --- | --- | --- |
| Tạo | Form hoặc đề xuất được duyệt. Không suy diễn từ chat | Đúng yêu cầu sản phẩm, có `consentAt` |
| Giới hạn | 200 mục, khoá 80 ký tự, nội dung 300 ký tự (`packages/contracts/src/ai/memory.ts`) | Hợp lý |
| Tạo embedding | Trễ, ở lần truy hồi đầu tiên cần tới | Lưu không phụ thuộc provider |
| Cập nhật | Upsert theo `(user_id, key)`, xoá nhãn mô hình embedding để tính lại (`:65-95`) | Đúng. Câu `UPDATE` vector so cả nội dung nên không gắn nhầm vector cũ |
| Mâu thuẫn | Hai khoá khác nhau có thể chứa ý trái nhau | Chưa xử lý |
| Truy hồi | Khoảng cách cosine, 8 mục đầu (`:136-166`) | **Không có ngưỡng**: luôn đưa 8 mục dù không liên quan |
| Xếp hạng | Một tiêu chí. Không trộn độ mới hay từ khoá | Đủ ở quy mô 200 mục |
| Xoá | Xoá cứng, activity log không giữ nội dung | Tốt |
| Hết hạn | Không có | Ghi nhớ kiểu "tháng này" sẽ cũ dần |
| Context window | Giới hạn bằng số mục | Đủ khi chưa có lịch sử |

`RulesAssistantService` không dùng ghi nhớ. Khi hệ thống rơi về luật, "ăn uống trừ vào MoMo" không có tác dụng.

## 4. Dữ liệu nào được lưu, dữ liệu nào không nên

| Dữ liệu | Hiện tại | Nên |
| --- | --- | --- |
| Sở thích, quy tắc, thói quen, bối cảnh mục tiêu | `ai_memories` khi được đồng ý | Giữ |
| Giao dịch, số dư, ngân sách | Bảng nghiệp vụ, đọc bằng tool | **Không bao giờ** đưa vào vector |
| Số tiền trong ghi nhớ ("lương 20 triệu") | Cho phép | Nên cảnh báo người dùng rằng giá trị có thể cũ. Verifier hiện coi số trong ghi nhớ là hợp lệ |
| Mật khẩu, số thẻ, CCCD | Không chặn | Nên chặn theo mẫu dễ nhận ra |
| Nội dung chat | `ai_messages`, văn bản thường, không có hạn | Đặt thời hạn lưu (F-15) |

**Dữ liệu tài chính thô và semantic memory phải tách nhau** vì vector cho kết quả "gần giống", còn câu hỏi về tiền cần kết quả đúng, mới và cộng được. FinMate đang tách đúng: không có code nào embed giao dịch.

## 5. Phân tách người dùng và couple space

**Theo người dùng: IMPLEMENTED.** Mọi truy vấn ghi nhớ lọc `user_id`, kể cả SQL thô (`modules/ai/memory/memory.service.ts:160-166`). `userId` lấy từ JWT. E2E kiểm việc người khác không thấy, không xoá được, và không xuất hiện trong prompt (`apps/api/test/ai-memory.e2e-spec.ts:162`). Audit đọc test này nhưng không chạy lại e2e.

**Couple space: NOT FOUND.** Không có không gian chung, nên hiện không có đường rò giữa hai người trong một cặp.

Nguy cơ rò rỉ giữa hai người dùng:

| Đường rò | Mức | Ghi chú |
| --- | --- | --- |
| Quên lọc `user_id` ở một truy vấn mới | Trung bình | Chỉ dựa vào kỷ luật code. Không có Row-Level Security. Bảng AI dùng khoá ngoại đơn, không dùng khoá ghép `(id, user_id)` như bảng nghiệp vụ (F-28) |
| Cache dùng chung | Thấp | Khoá duy nhất có `userId` |
| Hai người dùng chung một tài khoản | Ngoài kỹ thuật | Cách dùng "cặp đôi" hiện nay nếu có: người kia thấy toàn bộ chat và ghi nhớ |

Nếu sau này có couple space, phải có trước khi viết code: `scope` là PERSONAL hoặc SHARED cho từng ghi nhớ, mặc định PERSONAL; hai người cùng đồng ý trước khi chia sẻ; truy hồi lọc scope **trong SQL**, không nhờ prompt; khi rời không gian thì mất quyền ngay.

## 6. Long-term memory cho Milo: hướng phát triển (CHƯA CÓ)

Theo thứ tự giá trị trên công sức:

1. **Cửa sổ hội thoại.** Nạp khoảng 6 tin gần nhất cùng `conversationId`, có trần token, bọc như dữ liệu. Không cần bảng mới.
2. **Ngưỡng tương đồng.** Đặt sau khi có bộ đo truy hồi (xem [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md#5-evaluation-và-observability)).
3. **Hạn tuỳ chọn** cho ghi nhớ, ví dụ "chỉ trong tháng này".
4. **Quy tắc có cấu trúc.** "Ăn uống luôn trừ MoMo" nên là một luật mặc định trong code, không chỉ là văn bản nhắc mô hình.
5. **Tóm tắt hội thoại dài.** Chỉ khi cửa sổ 6 tin không đủ, vì tóm tắt tốn thêm một lời gọi LLM.

Không khuyến nghị: embed toàn bộ giao dịch, tự suy ra thói quen rồi lưu âm thầm (vi phạm ràng buộc sản phẩm), chuyển sang vector database riêng.
