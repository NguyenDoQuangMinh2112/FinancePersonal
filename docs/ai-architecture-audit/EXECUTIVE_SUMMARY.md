# Audit kiến trúc AI của FinMate: tóm tắt

> Ngày 24/12/2026. Nhánh `feat/next-phase-phase-a`, commit `4cfbbf8` cộng thay đổi chưa commit.
> **Cập nhật 25/12/2026:** các vấn đề P0 trong bảng bên dưới đã được sửa, và F-11, F-17, F-26, F-29 cũng vậy. Nội dung còn lại là ảnh chụp lúc audit.
> Phạm vi: chỉ đọc và phân tích. Không sửa code, cấu hình, database; không tích hợp Requesty; không gọi LLM thật.

## Kết luận

**FinMate là hệ thống một Agent, không phải Multi-Agent.** Agent đó là Milo: một LLM được gọi tool trong vòng lặp tối đa 4 bước, chỉ đọc dữ liệu và chỉ đề xuất thay đổi để người dùng duyệt. Bốn tính năng "AI" còn lại (nhận xét báo cáo, gợi ý ngân sách, đánh giá món mua, kế hoạch ngày lễ) là một lời gọi LLM để viết lời cho số liệu đã tính sẵn.

Nền tảng này đúng hướng và nên giữ. Nó phù hợp cho dùng cá nhân hoặc nhóm nhỏ. **Trước khi mở rộng người dùng, cần sửa các lỗi P0 dưới đây.** Chưa có lý do kỹ thuật để tách thành nhiều Agent.

## Hệ thống đang chạy thế nào

```mermaid
flowchart LR
  U["Người dùng"] --> R["Router từ khoá"]
  R --> M["Milo: LLM và tối đa 8 tool"]
  M --> T["29 tool gọi service nghiệp vụ"]
  T --> DB[("PostgreSQL")]
  M --> V["Kiểm số liệu bằng luật"]
  V --> U
  M -->|"muốn ghi"| P["Đề xuất chờ duyệt"]
  P -->|"người dùng bấm Lưu"| DB
  M -.->|"mọi LLM hỏng"| F["Trả lời bằng luật"]
  F --> U
```

- **LLM Provider:** Groq → Cloudflare → Mistral → Gemini → OpenRouter → luật, qua một gateway chung.
- **Số tiền:** luôn do code tính. LLM chỉ chọn tool và viết câu.
- **Ghi nhớ:** chỉ lưu khi người dùng đồng ý, tìm bằng pgvector.

## Điểm mạnh

1. LLM không có quyền ghi và không biết `userId`. Mọi thay đổi sổ sách cần người dùng bấm duyệt.
2. Số tiền và phần trăm trong câu trả lời chat được đối chiếu với dữ liệu thật trước khi gửi.
3. Mất toàn bộ LLM thì ứng dụng vẫn trả lời được.
4. Dữ liệu giữa người dùng được tách ở tầng code và có e2e test.
5. Log có cấu trúc, không chứa nội dung tài chính.

## Vấn đề cần xử lý trước (P0)

| Vấn đề | Người dùng gặp gì | Mã |
| --- | --- | --- |
| Hiểu nhầm ý định | "Xóa giao dịch 45k hôm qua" cho ra thẻ **ghi thêm** khoản chi 45.000. Chuyển khoản, nạp quỹ, hoàn tiền cũng bị sai loại. Đã tái hiện trên đường trả lời bằng luật | F-01 |
| Không nhớ câu vừa nói | "Còn tháng trước thì sao?" mất ngữ cảnh, dù lịch sử vẫn hiện trên màn hình | F-02 |
| Không báo về dữ liệu gửi đi | Số dư và mô tả giao dịch được gửi cho LLM bên thứ ba mà giao diện không nói | F-07 |
| Nhận xét AI không được kiểm số | Báo cáo, ngân sách, mua sắm, ngày lễ có thể nêu con số sai | F-03, F-04 |
| Văn bản mẫu bị lưu cache | Sau khi LLM hỏng tạm thời, người dùng tiếp tục thấy văn bản mẫu | F-05 |
| Lỗi tool không được ghi log | Lỗi database trông giống Milo trả lời kém | F-06 |
| Key Gemini trong URL | Key có thể lọt vào log trung gian | F-08 |
| Nhật ký và đối soát đề xuất | Giao dịch không sửa bị ghi "đã chỉnh sửa"; sập giữa chừng thì không rõ đã ghi chưa | F-09, F-10 |

Không có vấn đề nào khiến tiền bị ghi âm thầm.

## Điểm số

| Mạnh | | Trung bình | | Yếu | |
| --- | --- | --- | --- | --- | --- |
| Kiến trúc AI | 8 | Memory | 6 | Quyền riêng tư | 4 |
| Tính đúng của số liệu | 7 | Sẵn sàng production | 6 | Hội thoại nhiều lượt | 3 |
| Tool layer | 7 | Observability | 5 | | |
| LLM gateway | 7 | Evaluation | 5 | | |
| Kiểm soát hành động ghi | 7 | Khả năng mở rộng | 5 | | |
| Bảo mật kỹ thuật | 7 | | | | |

Thang điểm và căn cứ: [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md#1-điểm-số).

## Tên gọi dễ hiểu nhầm

| Tên trong repo | Thực chất |
| --- | --- |
| "Supervisor" (`report_next_phase.md`) | Router từ khoá, không có LLM |
| `AiOrchestratorService` | Điều phối một lượt chat, không điều phối nhiều Agent |
| "CoupleOS", "Couple Space" (README) | Không có không gian chung; ứng dụng một người dùng |
| `familyId` | Nhóm refresh token của một lần đăng nhập |
| "Streaming" | Stream từng bước xử lý, không phải từng chữ |

## Quyết định cần chủ sản phẩm đưa ra

1. **Quyền riêng tư:** có chấp nhận gửi số dư chính xác cho LLM bên thứ ba không? Nếu có, thông báo thế nào?
2. **Requesty:** kiến trúc sẵn sàng, chỉ cần một adapter mỏng. Nhưng dịch vụ này lưu dữ liệu 30 ngày, trái với yêu cầu Zero Data Retention hiện có. Khuyến nghị: chưa tích hợp.
3. **Thời hạn lưu** nội dung chat.
4. **Milo có nên** chuyển khoản, góp quỹ, ghi hoàn tiền không? Nếu có, làm bằng đề xuất chờ duyệt sau khi xong P0.

## Audit chưa xác minh

- Hành vi của LLM thật trên các câu của F-01. Audit chỉ chạy router và đường luật.
- Cấu hình, key và log trên production.
- E2E test không được chạy lại; 371 unit test liên quan đến AI đều đạt.
- Hiệu năng dưới tải thật.

## Đọc tiếp

| Bạn cần | File |
| --- | --- |
| Hiểu luồng và thành phần | [CURRENT_AI_ARCHITECTURE.md](CURRENT_AI_ARCHITECTURE.md) |
| Danh sách Agent, 29 tool | [AGENT_INVENTORY.md](AGENT_INVENTORY.md) |
| Pattern nào có, pattern nào không | [AGENTIC_DESIGN_PATTERNS.md](AGENTIC_DESIGN_PATTERNS.md) |
| Provider, fallback, Requesty | [LLM_PROVIDER_ARCHITECTURE.md](LLM_PROVIDER_ARCHITECTURE.md) |
| Ghi nhớ và truy hồi | [MEMORY_RAG_ARCHITECTURE.md](MEMORY_RAG_ARCHITECTURE.md) |
| Bảo mật, quyền của Agent | [SECURITY_AND_GUARDRAILS.md](SECURITY_AND_GUARDRAILS.md) |
| Mọi phát hiện, điểm, eval | [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md) |
| Việc nên làm và thứ tự | [AI_ROADMAP.md](AI_ROADMAP.md) |
| Tra cứu code | [SOURCE_CODE_REFERENCES.md](SOURCE_CODE_REFERENCES.md) |
