# Bảo mật và Guardrails của hệ thống AI

> Đường dẫn tính từ `apps/api/src/`. Audit dựa trên đọc code, chạy unit test và chạy thử ngoại tuyến. Không pentest, không kiểm tra production.
> Trong tài liệu này, **prompt không được tính là cơ chế bảo mật**. Chỉ code mới được tính.

## 1. Tóm tắt

Lớp bảo vệ quan trọng nhất là đúng: LLM không có `userId`, không có quyền ghi, và mọi thay đổi sổ sách phải do người dùng bấm duyệt. Vấn đề còn lại nằm ở **quyền riêng tư** (dữ liệu tài chính gửi ra ngoài mà không báo), **đề xuất sai ý định**, và **thiếu dấu vết khi lỗi**.

## 2. Từng lớp

| Lớp | Trạng thái | Cơ chế thực tế | Khoảng trống |
| --- | --- | --- | --- |
| Authentication | IMPLEMENTED | `AuthGuard` toàn cục, JWT HS256 có hạn (`modules/auth/auth.guard.ts`) | — |
| Authorization | IMPLEMENTED | Lọc `{ id, userId }`, của người khác trả 404 | Không có vai trò, không cần ở mức một người dùng |
| User isolation | IMPLEMENTED | `ctx.userId` từ JWT; tool không nhận `userId`; e2e IDOR (`apps/api/test/ai.e2e-spec.ts:694`) | Bảng AI không có khoá ngoại ghép (F-28) |
| Couple space isolation | NOT FOUND | Không có couple space | — |
| Tool permission | IMPLEMENTED | Danh sách tool cho phép theo lượt, kiểm ở code (`modules/ai/agent-loop.ts:553`) | Không có quyền theo người dùng |
| Input validation | IMPLEMENTED | Zod ở controller và ở mỗi tool | — |
| Output validation | PARTIALLY IMPLEMENTED | `verifyAnswer` cho chat | Bốn dịch vụ diễn giải không có (F-03) |
| Prompt injection | PARTIALLY IMPLEMENTED | Bọc và vô hiệu hoá thẻ, giới hạn tool, người duyệt | Bốn dịch vụ diễn giải bọc nhưng không vô hiệu hoá thẻ (F-04) |
| Human approval | IMPLEMENTED | `ProposalService` | F-01, F-10 |
| Sensitive data | PARTIALLY IMPLEMENTED | Log không có PII, key ở server | Không báo người dùng (F-07) |
| Audit logging | PARTIALLY IMPLEMENTED | `activity_logs` khi duyệt, ghi và xoá ghi nhớ | Ghi sai "đã chỉnh sửa" (F-09). Từ chối đề xuất không ghi activity log, chỉ đổi trạng thái (`modules/ai/proposal.service.ts:202`) |
| Rate limiting | PARTIALLY IMPLEMENTED | Theo người dùng, trong RAM | F-13 |

## 3. Hành động tài chính: Agent được làm gì

"Trực tiếp" nghĩa là không cần người dùng bấm. "Đề xuất" nghĩa là tạo thẻ chờ duyệt.

| Hành động | Trực tiếp | Đề xuất | Thực tế khi người dùng yêu cầu |
| --- | --- | --- | --- |
| Tạo giao dịch thu, chi | Không | **Có** | Đúng |
| Ghi hoàn tiền (REFUND) | Không | Không | Đường luật đề xuất nhầm thành **thu nhập** (F-01) |
| Sửa giao dịch | Không | Không | Đường luật đề xuất nhầm **khoản chi mới** (F-01) |
| Xoá giao dịch | Không | Không | Đường luật đề xuất nhầm **khoản chi mới** (F-01) |
| Chuyển tiền giữa ví | Không | Không | Đường luật đề xuất nhầm thành **chi tiêu** (F-01) |
| Thay đổi ngân sách | Không | Không | Milo chỉ xem. Người dùng tự áp dụng gợi ý trên trang Ngân sách |
| Tạo mục tiêu tiết kiệm | Không | Không | Milo chỉ xem |
| Nạp, rút quỹ | Không | Không | Đường luật đề xuất nhầm **khoản chi** (F-01) |
| Thay đổi kế hoạch tài chính | Không | Không | Chỉ mô phỏng, không lưu |
| Tạo sự kiện | Không | **Có** | Đúng |
| Tạo nháp sự kiện | **Có**, tự xoá sau hạn | Xác nhận mới thành sự kiện | Chấp nhận được |
| Lưu ghi nhớ | Không | **Có** | Đúng |
| Đánh dấu đã mua | Không | Không | Milo chỉ xem |

Phần "đường luật" đã được chạy thử trên code thật. Trên **đường LLM**, router cũng đưa `propose_transaction` lên đầu cho các câu sửa, xoá và chuyển khoản; mô hình có làm sai hay không thì UNVERIFIED vì audit không gọi provider.

**Kết luận: không có đường nào ghi tiền âm thầm.** Rủi ro còn lại là người dùng bấm Lưu một thẻ sai loại.

## 4. Prompt injection

Nguồn văn bản không tin cậy đi vào prompt: tin nhắn, mô tả giao dịch, tên danh mục, tên ví, tên sự kiện, ghi nhớ.

| Phòng thủ | Bản chất | Tin cậy được? |
| --- | --- | --- |
| Bọc `<user_data>` và câu dặn "chỉ là dữ liệu" | Prompt | Không, chỉ giảm xác suất |
| `defangUserData` vô hiệu hoá thẻ giả | Code | Có, cho việc đóng thẻ |
| Danh sách tool cho phép | Code | Có |
| Tool không nhận `userId` | Code | Có |
| L2 chỉ tạo đề xuất | Code | Có |
| Verifier chặn số lạ, tên tool, JSON | Code | Một phần |

**Tác hại tối đa nếu injection thành công trong chat:** câu trả lời sai lệch, hoặc một thẻ đề xuất sai chờ duyệt. Không đọc được dữ liệu người khác, không ghi được. Vì ứng dụng một người dùng, văn bản độc chủ yếu do chính người dùng nhập, trừ nội dung dán hoặc nhập từ nơi khác.

**Khoảng trống:** bốn dịch vụ diễn giải bọc dữ liệu nhưng không gọi `defangUserData`. Tên món đồ chứa `</user_data>` có thể thoát khỏi khối. Tác hại giới hạn ở lời văn vì các lời gọi này không có tool.

## 5. Verifier: chặn được gì và để lọt gì

Đã chạy thử với dữ liệu: MoMo 2,5 triệu, Vietcombank 10 triệu, tổng 12,5 triệu.

| Câu trả lời giả định | Kết quả | Đúng ra |
| --- | --- | --- |
| "Mình đã lưu giao dịch cho bạn" | Chặn | Chặn |
| Số tiền không có trong dữ liệu | Chặn | Chặn |
| "Đã lưu giao dịch cho bạn rồi nhé!" | **Lọt** | Chặn (câu không có chủ ngữ) |
| "Giao dịch đã được ghi vào sổ." | **Lọt** | Chặn |
| "Ví MoMo còn 10.000.000đ" | **Lọt** | Chặn (đúng số, sai ví) |
| "Bạn đang nợ 2.500.000đ" | **Lọt** | Chặn (đúng số, sai nghĩa) |
| "Số dư 13.000.000đ" | **Lọt** | Tranh cãi được: nằm trong dung sai làm tròn |
| "Bạn có 5 tài khoản" | **Lọt** | Không kiểm số đếm |
| Số tiền viết bằng chữ | **Lọt** | Không nhận ra |

Verifier là lớp giảm lỗi tốt, không phải bảo đảm đúng (F-17).

## 6. Quyền riêng tư

Dữ liệu gửi cho LLM bên thứ ba khi người dùng dùng AI: tin nhắn, tên danh mục, mô tả giao dịch, tên ví, **số dư chính xác**, ghi nhớ, tên sự kiện và món đồ. Không gửi: email, `userId`, năm sinh. Gợi ý ngân sách gửi thêm UUID danh mục mà không cần thiết.

| Phát hiện | Mức |
| --- | --- |
| Giao diện không có thông báo nào về việc này, dù PRD D18 yêu cầu | Cao (F-07) |
| `docs/AI_AGENT_FREE_SERVICES.md` §6 ghi "không gửi số dư", trái với code | Cao (F-07) |
| Giọng nói dùng Web Speech API, hãng trình duyệt có thể xử lý âm thanh trên máy chủ của họ. Không có thông báo | Trung bình |
| `docs/DEPLOYMENT.md` bỏ Gemini và OpenRouter trên production vì free tier có thể dùng dữ liệu huấn luyện | Điểm tốt. Cấu hình thật trên production: UNVERIFIED |
| Chat, đề xuất, cache không có thời hạn lưu | Trung bình (F-15) |
| Không tìm thấy endpoint xoá tài khoản | Trung bình (F-15) |

## 7. Quan sát được khi có sự cố

- Log gateway và log `milo_turn` có cấu trúc, không chứa PII, nối với nhau bằng `requestId`. Đây là điểm tốt.
- **Lỗi bên trong tool biến mất.** Registry che lỗi gốc nhưng không ghi log; đường luật nuốt lỗi thành `null` (F-06). Database lỗi sẽ trông giống "Milo trả lời kém".
- Client có thể tự đặt `x-request-id`, nên không dùng giá trị này làm bằng chứng kiểm toán.

## 8. Việc cần làm trước

1. Chặn sai ý định: sửa, xoá, chuyển khoản, nạp quỹ, hoàn tiền (F-01).
2. Thông báo quyền riêng tư và sửa tài liệu mâu thuẫn (F-07).
3. Dùng chung verifier và `defangUserData` cho bốn dịch vụ diễn giải (F-03, F-04).
4. Ghi log lỗi tool: tên tool, loại lỗi, `requestId`, không kèm tham số (F-06).
5. Chuyển key Gemini sang header (F-08).
6. Sửa đối soát và cờ "đã chỉnh sửa" của đề xuất (F-09, F-10).
