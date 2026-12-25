# Lộ trình AI đề xuất

> **Cập nhật 25/12/2026:** toàn bộ P0 đã có trong code, cùng P1-3, P1-5, P1-9, P1-10 và phần "một bucket AI" của P1-4. Tool đọc chạy song song khi LLM gọi từ 2 tool trở lên. Đợt B cùng ngày thêm P1-1 (router lai), P1-6, P1-7, ghi nhớ có thời hạn, và phần luật của P1-2 (`ai-eval-gate.spec.ts` chạy trong CI). Các dòng còn lại vẫn là **đề xuất**; bảng giữ nguyên như lúc audit.
> Mã `F-xx`: [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md#2-sổ-phát-hiện).
> Độ phức tạp: **Thấp** sửa trong một vài file; **Trung bình** chạm nhiều module hoặc cần test mới đáng kể; **Cao** cần thiết kế, migration hoặc hạ tầng mới.

## Nguyên tắc chọn việc

1. Sửa chỗ sai trước khi thêm năng lực.
2. Không thêm Agent khi một hàm hoặc workflow giải quyết được.
3. Mọi tool ghi mới phải là L2, có duyệt.
4. Mỗi hạng mục P2 có **điều kiện mở**. Chưa đạt thì chưa làm.

```mermaid
flowchart LR
  P0["P0: đúng và minh bạch"] --> P1["P1: hội thoại, đo lường, vận hành"]
  P1 --> G{"Số liệu eval cho thấy thiếu?"}
  G -->|"có"| P2["P2: năng lực nâng cao"]
  G -->|"không"| Stop["Giữ kiến trúc một Agent"]
  P2 --> P3["P3: nghiên cứu"]
```

## P0 — Critical

| # | Vấn đề | Giải pháp | Thành phần | Công nghệ | Độ phức tạp | Lợi ích thực tế | Phụ thuộc |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P0-1 | Sửa, xoá, chuyển khoản, nạp quỹ, hoàn tiền bị đề xuất thành ghi mới (F-01) | Nhận diện ý định này trước parser, trả lời chưa hỗ trợ và chỉ đúng trang. Dùng chung cho router và đường luật | `vn-intent-router.ts`, `rules-assistant.service.ts`, `agent-loop.ts` | TypeScript, regex sẵn có | Thấp | Hết nguồn gây sai sổ lớn nhất | — |
| P0-2 | Mô hình không thấy lịch sử (F-02) | Nạp khoảng 6 tin gần nhất theo `conversationId` và `userId`, trần khoảng 600 token, bọc như dữ liệu. Router xét thêm domain của lượt trước khi câu hiện tại không khớp | `ai-orchestrator.service.ts`, `agent-loop.ts` | Bảng sẵn có | Trung bình | Hỏi nối tiếp được | Quyết định: số cũ trong lịch sử **không** được tính là bằng chứng cho verifier |
| P0-3 | Bốn dịch vụ diễn giải thiếu verifier và chống đóng thẻ (F-03, F-04) | Đưa `defangUserData` ra chỗ dùng chung, gọi `verifyAnswer` với bằng chứng là chính số liệu gửi đi | Bốn service, `answer-verifier.ts` | Có sẵn | Thấp đến trung bình | Không còn số sai trong nhận xét | — |
| P0-4 | Văn bản mẫu bị cache (F-05) | Không lưu khi provider là `rules` | Ba service có cache | Có sẵn | Thấp | AI tự trở lại sau sự cố | — |
| P0-5 | Lỗi tool vô hình (F-06) | Một dòng log ở registry, không kèm tham số | `tool-registry.service.ts` | Nest `Logger` | Thấp | Tìm được nguyên nhân | — |
| P0-6 | Thiếu thông báo quyền riêng tư (F-07) | Thông báo ở lần dùng đầu và trong Cài đặt; sửa tài liệu; bỏ UUID danh mục khỏi prompt | Web chat, `docs/` | React | Thấp | Minh bạch, đúng PRD D18 | Quyết định nội dung của chủ sản phẩm |
| P0-7 | Key Gemini trong URL và lỗi 400 (F-08, F-20) | Dùng header; coi lỗi key không hợp lệ là `key_rejected`; đổi mô hình OpenRouter mặc định | `gemini.provider.ts`, `llm-errors.ts` | `fetch` | Thấp | Giảm rủi ro lộ key, bớt lời gọi thừa | — |
| P0-8 | Đề xuất: cờ sai và không nguyên tử (F-09, F-10) | Chuẩn hoá payload lúc tạo; cho các service nhận transaction sẵn có, hoặc gắn id đề xuất vào bản ghi | `proposal.service.ts`, service nghiệp vụ | Prisma | Cờ: thấp. Nguyên tử: trung bình | Nhật ký đúng, đối soát được | — |

## P1 — High

### Cải thiện quan trọng và câu hỏi Multi-Agent

| # | Vấn đề | Giải pháp | Thành phần | Công nghệ | Độ phức tạp | Lợi ích thực tế | Phụ thuộc |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1-1 | Câu mơ hồ rơi vào nhóm `general` | Một lời gọi LLM nhỏ để phân loại domain, chỉ khi router không khớp. **Đây là lựa chọn thay cho supervisor Agent** | `vn-intent-router.ts`, gateway | Gateway sẵn có | Trung bình | Chọn tool tốt hơn mà không đổi kiến trúc | Đo tỉ lệ câu rơi vào `general` từ `metadata.domains` |
| P1-2 | Chưa đo được chất lượng (F-22) | Bộ đánh giá mục 5.2 của [TECHNICAL_ASSESSMENT.md](TECHNICAL_ASSESSMENT.md); phần luật vào CI | `modules/ai/eval/` | Vitest | Trung bình | Có căn cứ cho mọi quyết định P2 | — |
| P1-3 | Không biết tính năng nào tốn token (F-16) | Thêm `feature` vào request của gateway và log | Gateway, 5 nơi gọi | — | Thấp | Tính được chi phí | — |
| P1-4 | Hạn mức chung không được bảo vệ (F-13, F-14) | Một bucket AI cho mỗi người dùng. Chuyển state sang Postgres hoặc Redis **chỉ khi** chạy từ 2 instance | `ai-rate-limit.ts` | Hiện có | Thấp, phần chia sẻ trung bình | Không ai dùng hết hạn mức của người khác | — |
| P1-5 | LLM chạy tiếp khi rời trang; lượt có thể quá dài (F-12) | Truyền `AbortSignal` từ request xuống gateway; hạn khoảng 30 giây mỗi lượt | Controller, orchestrator, gateway, web | `AbortSignal` | Trung bình | Tiết kiệm hạn mức | — |
| P1-6 | Ví nêu tên không khớp bị thay âm thầm (F-11) | Thêm bí danh ngân hàng phổ biến; không khớp thì báo rõ trên thẻ | `category-account-resolver.ts`, web | — | Thấp | Ít ghi nhầm ví | — |
| P1-7 | Verifier bỏ lọt nhãn sai và câu "đã lưu" không chủ ngữ (F-17) | Mở rộng mẫu câu; đối chiếu số với tên gần nhất trong câu | `answer-verifier.ts` | — | Câu: thấp. Nhãn: trung bình | Câu trả lời đáng tin hơn | P1-2, để tránh chặn nhầm |
| P1-8 | Không có thời hạn lưu dữ liệu (F-15) | Job dọn theo hạn, xoá tài khoản | Scheduler sẵn có | Prisma | Trung bình | Riêng tư, database gọn | Quyết định thời hạn |
| P1-9 | Gợi ý ngân sách dùng tháng chưa hết (F-18) | Chỉ lấy các tháng đã trọn | `budget-ai-suggest.service.ts` | — | Thấp | Gợi ý đúng hơn | — |
| P1-10 | Mất tin nhắn khi lượt lỗi (F-21) | Lưu tin người dùng ngay đầu lượt | `ai-orchestrator.service.ts` | — | Thấp | Không mất tin | — |
| P1-11 | Milo chưa chuyển khoản, góp quỹ, hoàn tiền được | Thêm tool L2 cho từng loại, mỗi loại một `actionType` và schema | Tools, `proposal.service.ts`, contracts, web | Có sẵn | Trung bình | Biến P0-1 từ "từ chối" thành "làm được" | P0-1, P0-8 |

**Về Multi-Agent:** chưa khuyến nghị tách domain Agent. Chỉ xem lại khi eval cho thấy **cả ba**: chọn sai tool trên 10% dù đã có P1-1; lỗi tập trung ở câu cần nhiều domain; hạn mức token cho phép gấp đôi số lời gọi.

## P2 — Advanced

| Hạng mục | Vấn đề giải quyết | Giải pháp phù hợp với FinMate | Thành phần, công nghệ | Độ phức tạp | Lợi ích thực tế | Điều kiện mở |
| --- | --- | --- | --- | --- | --- | --- |
| Hierarchical Orchestration | Quá nhiều Agent cho một supervisor | Không làm khi chỉ có một Agent | — | Cao | Thấp ở quy mô này | Đã có ít nhất 5 Agent thật |
| Plan-and-Execute | Yêu cầu nhiều bước ("kế hoạch trả nợ rồi chỉnh ngân sách") | Workflow bằng code: LLM trích giả định → `simulateForecast` → LLM giải thích → nhiều đề xuất L2 | `domain/forecast`, tools | Cao | Trung bình | P1-11 xong, người dùng thật sự hỏi loại này |
| Evaluator Agent | Chấm giọng văn, độ hữu ích | LLM chấm **ngoại tuyến** trên dữ liệu giả | `modules/ai/eval/` | Trung bình | Trung bình | P1-2 |
| Reflection và Self-Correction | Câu trả lời thiếu ý | Giữ một vòng sửa bằng luật; chỉ thêm LLM reflection nếu eval chứng minh | `agent-loop.ts` | Trung bình | Thấp, tốn token | P1-2 cho thấy lỗi mà luật không bắt được |
| Advanced Memory | Ghi nhớ không liên quan hoặc đã cũ | Ngưỡng tương đồng, hạn tuỳ chọn, quy tắc có cấu trúc, trộn điểm từ khoá | `memory.service.ts`, pgvector, có migration | Trung bình | Trung bình | Eval truy hồi |
| Event-driven Agents | Cảnh báo chung chung | Giữ phát hiện bằng luật. LLM chỉ diễn giải **khi người dùng mở** cảnh báo | Notification engine | Trung bình | Trung bình | P0-6, vì có gửi dữ liệu |
| Phát hiện bất thường trong chat | Milo không trả lời được "khoản nào bất thường" | Đưa luật 30% sẵn có ra hàm chung và thêm tool L0. Không cần Agent | `ai-insights.service.ts:184`, insight tools | Thấp | Cao | Có thể làm sớm |
| Autonomous Financial Planning | Người dùng muốn "tự lo giúp" | Chỉ dừng ở bản kế hoạch chờ duyệt. **Không tự ghi** | Như Plan-and-Execute | Cao | Trung bình | Plan-and-Execute ổn định |
| Multi-Agent Collaboration | Câu hỏi nhiều chuyên môn | Cho một Agent gọi nhiều tool đọc song song trước | `agent-loop.ts:540` | Song song tool: thấp | Giảm độ trễ | Đo thấy độ trễ nằm ở tool |
| Requesty | Thêm nguồn mô hình | Adapter mỏng, một mắt xích trong chuỗi | [LLM_PROVIDER_ARCHITECTURE.md](LLM_PROVIDER_ARCHITECTURE.md#5-mức-sẵn-sàng-cho-requesty) | Thấp | Trung bình | Chấp nhận chính sách lưu 30 ngày, tài khoản có số dư, P1-3 |

## P3 — Future Research

| Hướng | Câu hỏi cần trả lời | Phụ thuộc |
| --- | --- | --- |
| Couple space | Ai thấy gì, ai duyệt, rời đi thì sao? Cần thiết kế quyền trước, AI sau | Quyết định sản phẩm, migration lớn |
| Mô hình chạy cục bộ | Mô hình nhỏ có đủ tiếng Việt và tool calling để bỏ bên thứ ba? | P1-2 để so sánh |
| Embedding cho phân loại giao dịch | Có tốt hơn luật cộng lịch sử người dùng không? | Dữ liệu gán nhãn |
| Dự báo thống kê | Có tốt hơn trung bình 3 tháng không? | Đủ lịch sử người dùng |
| Stream token kèm verifier | Có thể kiểm theo câu rồi mới gửi từng câu? | P1-7 |

## Thứ tự làm đề xuất

1. P0-1, P0-4, P0-5, P0-7 và phần cờ của P0-8: nhỏ, độc lập, giảm rủi ro ngay.
2. P0-3, P0-6.
3. P0-2 cùng vài ca eval nhiều lượt.
4. P1-3, P1-2, rồi dùng số liệu để quyết định phần còn lại.
