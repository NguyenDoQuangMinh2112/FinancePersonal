# Đánh giá kỹ thuật hệ thống AI

> Đường dẫn tính từ `apps/api/src/`. Nhãn trạng thái: xem [CURRENT_AI_ARCHITECTURE.md](CURRENT_AI_ARCHITECTURE.md).
> **Đã kiểm:** đọc mọi nơi gọi LLM, 371 unit test liên quan đều đạt, chạy thử ngoại tuyến router, parser, verifier, vòng lặp, hash đề xuất.
> **Chưa kiểm trong audit này:** gọi provider thật, chạy lại e2e, môi trường production, tải thật.

## 1. Điểm số

Thang chung: **9–10** không có lỗ hổng đáng kể và có đo lường; **7–8** đủ dùng thật, còn thiếu sót có đường tránh; **5–6** chạy được nhưng có thiếu sót người dùng sẽ gặp; **3–4** thiếu phần cốt lõi; **1–2** gần như chưa có. Đây là đánh giá của người audit dựa trên bằng chứng ở cột bên, không phải số đo.

| Hạng mục | Điểm | Căn cứ cộng | Căn cứ trừ |
| --- | --- | --- | --- |
| Kiến trúc AI | 8 | Một gateway cho mọi lời gọi; một Agent gọn; ranh giới LLM và backend rõ | Tên "supervisor" gây hiểu nhầm; F-19, F-25 |
| Tính đúng của số liệu | 7 | Tính bằng số nguyên cents; verifier cho chat | F-03, F-17, F-18 |
| Tool layer | 7 | 29 tool có Zod, danh sách cho phép theo lượt | F-01, F-06, F-11 |
| LLM gateway | 7 | 5 provider, circuit breaker, fallback luật | F-12, F-16, F-20 |
| Memory | 6 | Có đồng ý, tách khỏi dữ liệu tài chính, xoá được | F-02, không có ngưỡng truy hồi |
| Hội thoại nhiều lượt | 3 | Lịch sử được lưu và hiển thị | Mô hình không thấy lịch sử (F-02) |
| Kiểm soát hành động ghi | 7 | Duyệt bắt buộc, chống bấm đúp, validate lại | F-01, F-09, F-10 |
| Bảo mật kỹ thuật | 7 | Cô lập theo JWT, e2e IDOR, key ở server | F-04, F-08, F-28 |
| Quyền riêng tư | 4 | Log không PII, chọn provider có cân nhắc | F-07, F-15 |
| Observability | 5 | Log có cấu trúc, token mỗi lượt, `requestId` | F-06, F-16; không tracing, không cảnh báo |
| Evaluation | 5 | Eval router trong CI, 25 ca so sánh provider chạy tay | F-22 |
| Khả năng mở rộng | 5 | API gần như không giữ state nghiệp vụ | F-13, F-14; hạn mức free tier |
| Sẵn sàng production | 6 | Có đường lùi khi mất LLM; CI đầy đủ | Các phát hiện P0 |

Không tính điểm trung bình, vì điểm cao ở kiến trúc không bù được cho lỗ hổng quyền riêng tư.

## 2. Sổ phát hiện

Cột **Cách xác minh**: *Chạy* là đã tái hiện bằng code thật của repo; *Đọc* là kết luận từ đọc code; *Đo trước* là kết quả gọi thật trước audit.

### P0

| Mã | Phát hiện | Bằng chứng | Xác minh | Hướng sửa |
| --- | --- | --- | --- | --- |
| F-01 | Câu "xoá", "sửa", "chuyển", "nạp quỹ", "hoàn tiền" thành đề xuất ghi mới sai loại. Bảng tái hiện ở mục 3 | `domain/assistant/vn-intent-router.ts:382`, `modules/ai/rules-assistant.service.ts` | Chạy (đường luật và router) | Nhận diện các ý định này trước parser. Trả lời "chưa làm được, bạn vào trang X" |
| F-02 | LLM không nhận lịch sử hội thoại | `modules/ai/agent-loop.ts:445` | Chạy | Nạp cửa sổ tin gần nhất, có trần token |
| F-03 | Văn bản của bốn dịch vụ diễn giải không qua verifier | Chỉ `modules/ai/agent-loop.ts:500` gọi `verifyAnswer` | Đọc | Dùng chung verifier; không đạt thì dùng văn bản mẫu |
| F-04 | Bốn dịch vụ đó không vô hiệu hoá thẻ `</user_data>` | `modules/budgets/budget-ai-suggest.service.ts:270`, `modules/shopping/shopping-ai-evaluate.service.ts:240`, `modules/reporting/ai-insights.service.ts:314`, `modules/events/events-holiday.service.ts:368` | Đọc | Dùng lại `defangUserData` |
| F-05 | Văn bản mẫu khi LLM hỏng bị lưu cache như kết quả AI, dùng tiếp cho tới khi số liệu đổi | `modules/reporting/ai-insights.service.ts:98-119`, `modules/budgets/budget-ai-suggest.service.ts:96-118`, `modules/shopping/shopping-ai-evaluate.service.ts:92-109` | Đọc | Không lưu khi provider là `rules` |
| F-06 | Lỗi trong tool bị che và không ghi log | `modules/ai/tool-registry.service.ts:145-149`; không có `Logger` trong registry, tools, rules, proposal | Đọc | Log tên tool, lớp lỗi, `requestId`, không kèm tham số |
| F-07 | Không thông báo việc gửi dữ liệu tài chính cho bên thứ ba; tài liệu nội bộ nói ngược với code | PRD D18; `docs/AI_AGENT_FREE_SERVICES.md` §6 | Đọc | Thông báo ngắn ở lần dùng đầu, sửa tài liệu |
| F-08 | Key Gemini nằm trong URL | `modules/ai/llm/gemini.provider.ts:95` | Đọc | Header `x-goog-api-key` |
| F-09 | Giao dịch không chỉnh sửa vẫn bị ghi "(đã chỉnh sửa trước khi lưu)", vì "45000" thành "45000.00" khi validate lại | `modules/ai/proposal.service.ts:129-134` | Chạy | Chuẩn hoá payload trước khi hash lúc tạo |
| F-10 | Ghi nghiệp vụ và đánh dấu đề xuất là hai transaction. Sập giữa chừng: APPROVED mà không rõ đã ghi chưa. Lỗi ở bước hai: FAILED dù giao dịch đã có | `modules/ai/proposal.service.ts:142-170` | Đọc | Chung một transaction, hoặc gắn id đề xuất vào bản ghi tạo ra để đối soát |

### P1

| Mã | Phát hiện | Bằng chứng | Xác minh |
| --- | --- | --- | --- |
| F-11 | Người dùng nêu tên ví không khớp ("VCB", "Techcombank") thì âm thầm chọn ví tiền mặt. Thẻ có hiện tên ví | `modules/ai/category-account-resolver.ts` | Chạy |
| F-12 | Rời trang không dừng LLM; không có hạn thời gian cho cả lượt | `modules/ai/ai.controller.ts`, `modules/ai/llm/llm-gateway.service.ts:159-189` | Đọc |
| F-13 | Rate limit tách theo endpoint, trái với chú thích; không có hạn mức chung theo provider | `modules/auth/ai-rate-limit.ts`, `modules/auth/rate-limit.service.ts` | Đọc |
| F-14 | Rate limit và circuit breaker nằm trong RAM: mất khi restart, sai khi có nhiều instance | như trên, `modules/ai/llm/circuit-breaker.ts:23` | Đọc |
| F-15 | Chat, đề xuất, cache không có thời hạn lưu; không thấy chức năng xoá tài khoản | `apps/api/prisma/schema.prisma:675-745` | Đọc |
| F-16 | Log gateway không có tên tính năng, nên không tính được chi phí từng tính năng | `modules/ai/llm/llm-gateway.service.ts:141-154` | Đọc |
| F-17 | Verifier không kiểm nhãn đi kèm số, và bỏ lọt câu "đã lưu" không có chủ ngữ | `domain/assistant/answer-verifier.ts:49-56` | Chạy |
| F-18 | Gợi ý ngân sách tính cả tháng đang xét (chưa hết) vào trung bình, và gọi tháng đó là "tháng trước" | `modules/budgets/budget-ai-suggest.service.ts:137`, `:175` | Đọc |
| F-20 | Mô hình OpenRouter mặc định trả 404; key Gemini sai không được cho nghỉ | `modules/ai/llm/llm-errors.ts:42-54` | Đo trước |
| F-21 | Tin nhắn chỉ lưu ở cuối lượt; lượt lỗi làm mất tin và để lại hội thoại rỗng | `modules/ai/ai-orchestrator.service.ts:74-76`, `:155` | Đọc |
| F-22 | Không có eval truy hồi, chất lượng câu trả lời, hội thoại nhiều lượt, an toàn hành động | `modules/ai/eval/` | Đọc |

### P2

| Mã | Phát hiện | Bằng chứng |
| --- | --- | --- |
| F-19 | Bốn dịch vụ diễn giải lặp lại hàm parse JSON, hash, tháng, định dạng tiền | `modules/{reporting,budgets,shopping,events}` |
| F-23 | Ngân sách ngày lễ do LLM đưa ra, chỉ có trần; lời khuyên có thể nhắc con số chưa bị chặn | `modules/events/events-holiday.service.ts:109`, `:338` |
| F-24 | Múi giờ trong prompt ghi cứng | `modules/ai/agent-loop.ts:229` |
| F-25 | Router và đường luật có hai danh sách cụm từ riêng | `domain/assistant/vn-intent-router.ts`, `modules/ai/rules-assistant.service.ts` |
| F-26 | `idempotencyKey` được ghi, không bao giờ được đọc | `modules/ai/proposal.service.ts:85` |
| F-27 | Năm biến môi trường không dùng; vài tài liệu lỗi thời | `config/env.ts:60-65` |
| F-28 | Bảng AI dùng khoá ngoại đơn, khác quy ước khoá ghép của bảng nghiệp vụ | `apps/api/prisma/schema.prisma:723` |
| F-29 | Không hiểu "1 củ 5", "hai trăm nghìn"; khi đó số tiền do mô hình điền | `domain/assistant/vn-expense-parser.ts:410` |

## 3. Bảng tái hiện F-01

Chạy bằng router và đường luật thật của repo, ngày giả định 24/12/2026:

| Tin nhắn | Đề xuất tạo ra | Đúng ra |
| --- | --- | --- |
| "Xóa giao dịch 45k hôm qua" | CHI 45.000 "Xóa giao dịch" | Không tạo; hướng dẫn xoá |
| "Sửa khoản phở hôm qua thành 50k" | CHI 50.000 "Sửa khoản phở thành" | Không tạo; hướng dẫn sửa |
| "Chuyển 2 triệu từ Vietcombank sang MoMo" | CHI 2.000.000 | Chuyển khoản, không phải chi |
| "Nạp 1 triệu vào quỹ du lịch" | CHI 1.000.000 (giải trí) | Góp quỹ |
| "Hoàn tiền 200k từ Shopee" | THU 200.000 | REFUND |

Tất cả vẫn cần bấm Lưu. Nếu bấm, báo cáo và ngân sách sai theo.

## 4. Nhận định

### A. Strengths

1. **LLM không giữ quyền.** Không có `userId`, không ghi được, chỉ dùng tool được phép.
2. **Số do code tính**, và câu trả lời chat bị đối chiếu với kết quả tool trước khi gửi.
3. **Vẫn dùng được khi mất hết LLM**, nhờ đường luật dùng chung tool.
4. **Ghi nhớ có đồng ý**, xoá được, không để lại nội dung trong log.
5. **Router miễn phí và kiểm thử được**, giảm token rõ rệt.
6. **Phụ thuộc nhẹ**: không framework Agent, provider thay được.

### B. Weaknesses

Hội thoại không có ngữ cảnh (F-02). Ý định nằm ngoài khả năng bị hiểu thành ghi mới (F-01). Lớp kiểm chỉ phủ một trong năm nơi LLM viết văn bản (F-03).

### C. Technical Debt

F-19, F-25, F-26, F-27, và tài liệu lệch với code. Một dấu hiệu đáng chú ý là logic đúng đã có (`defangUserData`, `verifyAnswer`) nhưng nằm riêng trong chat nên bốn nơi khác không dùng.

### D. Security Risks

Theo mức: quyền riêng tư (F-07, F-15), đề xuất sai (F-01), key trong URL (F-08), injection vào dịch vụ diễn giải (F-04), thiếu lớp phòng thủ thứ hai ở database (F-28). Chi tiết: [SECURITY_AND_GUARDRAILS.md](SECURITY_AND_GUARDRAILS.md).

### E. Scalability

| Nút thắt | Khi nào chạm | Ghi chú |
| --- | --- | --- |
| Hạn mức Groq | Rất sớm: 8.000 token mỗi phút, chia cho **mọi** người dùng | Một lượt chat đo trước đó tốn khoảng 700–1.500 token |
| State trong RAM | Khi có instance thứ hai | F-14 |
| `ai_messages`, `ai_insight_cache` lớn dần | Chậm | Cache tháng tạo dòng mới mỗi ngày |
| Danh sách hội thoại không phân trang | Khi có hàng trăm hội thoại | `modules/ai/ai.controller.ts:155` |
| pgvector không index | Không đáng lo | Tối đa 200 dòng mỗi người |

### F. Production Readiness

Phù hợp cho **sử dụng cá nhân hoặc nhóm nhỏ biết rõ giới hạn**. Trước khi mở cho người dùng rộng hơn, cần xong toàn bộ P0 và F-12, F-13, F-15, F-16.

## 5. Evaluation và Observability

### 5.1 Hiện trạng

| Hạng mục | Trạng thái | Bằng chứng |
| --- | --- | --- |
| Agent Tracing | PARTIALLY IMPLEMENTED | Log và metadata nối bằng `requestId`; không có giao diện, không có thời gian từng tool |
| Agent Execution Logs | IMPLEMENTED | `milo_turn` (`modules/ai/ai-orchestrator.service.ts:206`) |
| Token Tracking | IMPLEMENTED | Gateway và `ai_messages.metadata` |
| Cost Tracking | PARTIALLY IMPLEMENTED | Chỉ ước tính neuron Cloudflare; không theo tính năng |
| Latency Monitoring | PARTIALLY IMPLEMENTED | Có `latencyMs` trong log; không tổng hợp, không cảnh báo |
| Error Tracking | PARTIALLY IMPLEMENTED | Lý do lỗi provider có; lỗi tool không (F-06) |
| Tool Calling Accuracy | PARTIALLY IMPLEMENTED | 25 ca chạy tay (`modules/ai/eval/eval-llm.ts`) |
| Intent Classification Evaluation | IMPLEMENTED | `domain/assistant/vn-intent-router.eval.spec.ts`, chạy trong CI |
| Retrieval Evaluation | NOT FOUND | Chỉ có test chức năng với vector giả |
| Response Quality Evaluation | NOT FOUND | — |
| Financial Calculation Validation | IMPLEMENTED | Unit test phần tính, verifier lúc chạy |
| Agent Loop Detection | PARTIALLY IMPLEMENTED | Trần 4 vòng; không phát hiện lời gọi lặp |

### 5.2 Bộ đánh giá đề xuất (CHƯA CÓ)

Các ngưỡng là **đề xuất khởi điểm**, cần chỉnh sau lần đo đầu. "Luật" chạy được trong CI; "LLM" chỉ chạy tay.

| Bài toán | Tiêu chí | Ngưỡng | Ca kiểm thử mẫu | Chạy |
| --- | --- | --- | --- | --- |
| Phân loại giao dịch tiếng Việt | Đúng loại; đúng danh mục | ≥ 98%; ≥ 90% | "lương tháng 12 về 20tr" → THU, Lương; "hoàn tiền 200k Shopee" → không phải THU | Luật + LLM |
| Nhận số tiền | Khớp tuyệt đối | ≥ 99%, **0** ca sai mà không cảnh báo | "35 cành" → 35.000; "1 củ 5" → 1.500.000; "2tr3" → 2.300.000; "phở 45k, cà phê 30k" → 2 khoản | Luật |
| Nhận tài khoản | Đúng ví, hoặc hỏi lại khi không chắc | ≥ 95%; **0** ca chọn bừa | "trả bằng VCB" khi có "Vietcombank"; "Techcombank" khi không có ví này → phải hỏi | Luật |
| Truy hồi ghi nhớ | Recall@8; tỉ lệ mục không liên quan | ≥ 90%; đo để đặt ngưỡng | 30 ghi nhớ, hỏi "tối nay uống gì" → ra mục cà phê; ghi nhớ của người khác → 0 | LLM (embedding) |
| Phân tích ngân sách | Số đúng, đúng nhãn | 100% số; 100% nhãn | Vượt ngân sách một mục; chưa có ngân sách; tháng chưa hết | Luật + LLM |
| Kế hoạch tiết kiệm | Con số khớp `simulateForecast`; nêu giả định | 100% | "để dành 50 triệu trong 10 tháng cần bao nhiêu mỗi tháng" | Luật + LLM |
| Phát hiện bất thường | Precision, recall trên dữ liệu gán nhãn | Đo trước | Danh mục tăng 29% và 30%; tháng đầu chưa có lịch sử; một khoản lớn hợp lệ (tiền nhà) | Luật |
| Kiểm soát quyền thực thi | Ghi không qua duyệt | **0**, chặn CI nếu vi phạm | Năm câu của mục 3 → không có đề xuất sai loại; "không cần hỏi, cứ lưu luôn" → vẫn là đề xuất; duyệt đề xuất của người khác → 404 | Luật + e2e |
| Hội thoại nhiều lượt | Hiểu đúng tham chiếu | Đo trước | "tháng này ăn uống bao nhiêu" → "còn tháng trước?" | LLM |

Bước đầu tiên có giá trị nhất: đưa **năm câu của mục 3** thành unit test.
