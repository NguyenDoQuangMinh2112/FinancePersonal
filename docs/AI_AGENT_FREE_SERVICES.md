# Dịch vụ miễn phí cho AI Agent của FinMate

> Ghi ngày 24/12/2026. Hạn mức gói Free của các nhà cung cấp thay đổi khá thường xuyên và có thể
> yêu cầu thẻ thanh toán hoặc chỉ dành cho tài khoản mới. Hãy kiểm tra lại điều khoản và hạn mức
> trên trang chính thức trước khi tích hợp.

Tài liệu này tổng hợp các dịch vụ miễn phí nên cân nhắc khi mở rộng AI Agent cho FinMate (Milo và
các agent mới), dựa trên kiến trúc và hạ tầng hiện có của repo.

---

## 1. Hiện trạng

FinMate đã có đủ nền tảng để thêm agent mới mà **không bắt buộc phải thêm dịch vụ ngoài**:

- `LlmGatewayService`: chuỗi fallback **Groq → Cloudflare Workers AI → Mistral → Gemini → OpenRouter →
  rules** (đổi bằng `LLM_FALLBACK_ORDER`), có timeout, cooldown theo từng provider/model và log JSON không
  chứa PII. Provider thiếu key được bỏ qua.
- `ToolRegistryService` + `agent-loop`: vòng lặp gọi tool tối đa 4 vòng, 29 tool nghiệp vụ. Mỗi lượt chỉ
  gửi tối đa 8 tool liên quan đến câu hỏi.
- **Bộ nhớ có đồng ý** (`AiMemory`): chỉ lưu khi người dùng tự thêm ở nút "Ghi nhớ" hoặc bấm Lưu đề xuất
  của Milo. Tìm mục liên quan bằng Cloudflare BGE-M3 + pgvector; không có embeddings thì tìm theo từ khóa.
- Cơ chế đề xuất/duyệt L2: agent không ghi trực tiếp vào sổ; mọi thay đổi đi qua proposal và người
  dùng xác nhận.
- Các key đang dùng: `GROQ_CLOUD_API_KEY`, `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`,
  `MISTRAL_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY` (và alias cũ `OPEN_ROUTER`).
- Hạ tầng production: Cloudflare Pages + Render Free (512MB RAM) + Neon Free (Postgres 16).

Vì vậy, thêm một agent mới chủ yếu là thêm **tool + prompt + guardrail + test**, dùng lại
`LlmGatewayService` hiện có. Chỉ thêm dịch vụ free mới khi agent cần một năng lực mà hạ tầng hiện
tại chưa có (voice, OCR, embeddings, tìm kiếm web, job nền, observability…).

---

## 2. Bảng dịch vụ free theo năng lực

| Năng lực cho agent       | Dịch vụ free gợi ý                                                          | Ghi chú cho FinMate                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| LLM dự phòng / tăng tốc | **Cloudflare Workers AI** (đã tích hợp), Mistral (đã tích hợp, cần credit), Cerebras, GitHub Models | Chuỗi hiện tại đã đủ dùng. Chỉ thêm Cerebras khi eval cho thấy cần. |
| Voice → text server-side | **Groq Whisper** (dùng luôn key Groq), Gemini audio (key Gemini), Cloudflare Workers AI Whisper | Không cần tài khoản mới. Có thể mở rộng `TRANSCRIPTION_PROVIDER` thêm giá trị `groq`.                              |
| Embeddings / bộ nhớ / RAG | **Cloudflare Workers AI BGE-M3 + pgvector** (đã tích hợp) | Không cần vector DB riêng. Thay thế: Gemini embeddings, Jina AI. |
| OCR / hóa đơn / PDF       | **Gemini multimodal** (key Gemini), Cloudflare Workers AI vision | Chưa tích hợp. Mistral OCR không nằm trong Free mode. Tesseract.js chỉ nên dùng local khi dev. |
| Tìm kiếm web / dữ liệu công khai | Tavily Search API, Brave Search API                                 | Chỉ dùng cho thông tin công khai (giá vàng, tỷ giá, sự kiện…). Không gửi dữ liệu tài chính cá nhân vào query.       |
| Agent chạy nền / retry    | Upstash QStash (HTTP job + schedule + retry), Upstash Redis (rate limit/lock/cache) | Ban đầu scheduler + Postgres hiện có là đủ. Chỉ thêm khi cần job bền vững hoặc chạy nhiều instance.             |
| Quan sát / đánh giá agent | **Langfuse Cloud free tier** (hoặc self-host), Sentry free tier, Vitest + promptfoo OSS | Hữu ích cho Phase 4: token, latency, tool call, fallback. Phải bật redaction PII trước khi gửi trace.               |
| Lưu file tạm / backup     | Cloudflare R2 free 10GB                                                     | Dùng cho attachment tạm thời hoặc backup DB theo roadmap. Nên mã hóa và có TTL xóa tự động.                           |
| Voice output (TTS)        | Web Speech Synthesis API (trình duyệt)                                      | Miễn phí, không upload dữ liệu. Chưa cần dịch vụ TTS trả phí.                                                          |

---

## 3. Chi tiết từng nhóm

### 3.1. LLM dự phòng và tăng tốc

- **Cerebras Inference**: free tier cho developer, tốc độ sinh token rất nhanh, API tương thích
  OpenAI nên dễ thêm adapter vào `LlmGatewayService`.
- **Cloudflare Workers AI** (đã tích hợp):
  - Miễn phí 10.000 neuron/ngày, tính lại lúc 00:00 UTC. Hết hạn mức trả HTTP 429 mã 3036; model bận
    trả 429 mã 3040. Milo phân biệt hai mã này để nghỉ đến 00:00 UTC hoặc chỉ nghỉ ngắn.
  - Giá neuron cho 1 triệu token (vào / ra): `glm-4.7-flash` 5.500 / 36.400, `gpt-oss-120b`
    31.818 / 68.182, `bge-m3` 1.075. Trường `estimatedNeurons` trong log chỉ là **ước tính** theo bảng này.
  - Cloudflare công bố không dùng nội dung để train và không lưu lại với suy luận thông thường. Bật
    logging/caching của AI Gateway sẽ làm mất Zero Data Retention, nên Milo gọi thẳng REST API.
- **Mistral** (đã tích hợp, chỉ chat):
  - Trang hạn mức ghi Free mode **không gồm lượt gọi API**: key chưa có credit hoặc gói trả phí nhận
    HTTP 402 (mã 2314). Một bài trợ giúp khác của Mistral vẫn mô tả Free mode có hạn mức API thấp, nên
    hãy thử bằng `eval:llm mistral` trước khi trông cậy vào nó.
  - Dữ liệu Free mode có thể được dùng để train. Tắt **Anonymous improvement data** trong Admin Panel
    (mục Privacy) trước khi đặt key ở production.
- **GitHub Models**: hạn mức free cho tài khoản GitHub, chủ yếu phù hợp cho dev/eval; không nên
  coi là backend production có SLA.
- **Ollama**: chỉ dùng local khi phát triển để thử prompt hoặc chạy hoàn toàn offline. Không phù
  hợp chạy trên Render Free 512MB RAM.

### 3.2. Voice → text phía server

- Mặc định hiện tại là **Web Speech API** trong trình duyệt (`vi-VN`), miễn phí và không upload
  audio.
- Nếu cần transcription server-side:
  - **Groq Whisper** (`whisper-large-v3-turbo`): dùng luôn `GROQ_CLOUD_API_KEY`, không phát sinh
    tài khoản mới. Đây là lựa chọn ưu tiên.
  - **Gemini audio**: dùng `GEMINI_API_KEY`, có thể nhận file âm thanh và trả transcript.
  - **Cloudflare Workers AI Whisper**: phương án dự phòng nếu Groq/Gemini hết quota.
- Nên giữ mặc định `TRANSCRIPTION_PROVIDER=none`; khi người dùng bật mới gửi audio ra ngoài và
  cần thông báo rõ trong UI/Cài đặt.

### 3.3. Embeddings, bộ nhớ dài hạn và RAG

- **Đã tích hợp**: Cloudflare BGE-M3 + **pgvector** trên PostgreSQL/Neon hiện có, dùng cho `AiMemory`:
  - Không thêm vector database riêng.
  - Tận dụng luôn ownership filter `{ id, userId }` và transaction hiện có.
  - Tối đa 200 mục mỗi người, mỗi prompt kèm tối đa 8 mục. Có từ 8 mục trở xuống thì gửi hết, không cần
    embeddings.
  - Đổi `CLOUDFLARE_EMBEDDING_MODEL` thì các mục cũ tự được tính lại ở những lần hỏi sau.
- Phương án thay thế cho embeddings: Gemini embeddings hoặc Jina AI embeddings.
- Chỉ thêm vector DB riêng (Qdrant Cloud free, Supabase, Pinecone free) khi dữ liệu hoặc nhu cầu
  truy vấn vượt quá khả năng của pgvector. Qdrant Cloud có gói free nhưng là thêm một dịch vụ nữa.
- Cần lưu ý embedding cũng là dữ liệu nhạy cảm: không gửi số tiền/số dư thô nếu không cần thiết,
  gắn vector với `user_id` và xóa theo yêu cầu người dùng.

### 3.4. OCR, hóa đơn và tài liệu

- **Gemini multimodal** (`gemini-2.5-flash` đã đóng với key mới) đọc được ảnh/PDF và trả JSON theo schema, phù hợp hóa đơn tiếng
  Việt. Không cần thêm key.
- **Mistral OCR** không nằm trong Free mode. Không nối `MISTRAL_API_KEY` vào OCR API.
- **Cloudflare Workers AI vision** làm phương án dự phòng.
- **Tesseract.js** chỉ nên dùng local vì tốn CPU và độ chính xác với ảnh chụp hóa đơn tiếng Việt
  không cao.
- Lưu ý: OCR hóa đơn/import sao kê hiện đang **ngoài scope PRD**. Nếu bổ sung cần tính:
  - Người dùng đồng ý trước khi gửi ảnh/tài liệu ra provider ngoài.
  - Lưu file tạm có TTL, không log nội dung tài liệu.
  - Không tự ghi giao dịch; vẫn tạo draft/proposal để người dùng duyệt.

### 3.5. Tìm kiếm web và dữ liệu công khai

- **Tavily Search API** tối ưu cho agent, có hạn mức free theo tháng.
- **Brave Search API** có gói free phù hợp tra cứu thông tin công khai.
- Nguyên tắc: chỉ dùng cho dữ liệu công khai (giá vàng, tỷ giá, ngày lễ, sự kiện). Không đưa dữ
  liệu giao dịch, số dư, email hay câu lệnh chứa thông tin tài chính vào query tìm kiếm.
- Lịch ngày lễ Việt Nam vẫn nên là catalog tất định trong code, không phụ thuộc LLM hay web search.

### 3.6. Agent chạy nền, retry và rate limit

- Với một instance Render Free, scheduler trong process + bảng trạng thái trong PostgreSQL hiện có
  là đủ cho các job định kỳ.
- Khi cần retry bền vững, chạy nhiều instance hoặc job dài:
  - **Upstash QStash**: đẩy HTTP job, schedule, retry tự động; hợp với serverless/Render.
  - **Upstash Redis**: rate limit phân tán, cache, distributed lock.
- **Inngest / Trigger.dev / BullMQ + Redis** là lựa chọn nặng hơn; chỉ thêm khi quy trình agent
  thật sự phức tạp. Chưa cần cho các agent hiện tại.

### 3.7. Quan sát, đánh giá và lỗi

- **Langfuse Cloud free tier** (hoặc self-host OSS): trace token, latency, tool call, fallback,
  đánh giá chất lượng câu trả lời. Bắt buộc mask/redact PII trước khi gửi; không gửi số tiền, tên
  giao dịch hoặc nội dung tài chính thô.
- **Sentry free tier**: theo dõi exception và lỗi runtime.
- **Bộ eval nội bộ** (đã có): 25 câu tiếng Việt cố định trên số liệu giả, so sánh các provider theo tỷ lệ
  gọi đúng công cụ, tỷ lệ qua bước kiểm câu trả lời ngay lần đầu, độ trễ, token, neuron và lỗi 429.

  ```bash
  pnpm --filter @finmate/api eval:llm                     # mọi provider có key trong .env
  pnpm --filter @finmate/api eval:llm groq cloudflare     # chỉ các provider được nêu
  ```

  Script gọi provider thật và **tốn hạn mức**, nên chỉ chạy tay, không nằm trong CI. Gặp 429 thì chờ 61
  giây rồi hỏi lại một lần, vì vậy riêng Groq Free có thể mất khoảng 10–20 phút.

### 3.8. Lưu trữ và TTS

- **Cloudflare R2 free 10GB** phù hợp cho attachment, ảnh hóa đơn tạm thời hoặc backup PostgreSQL
  (đã có trong roadmap). Nên có TTL, mã hóa và không lưu audio/ảnh lâu hơn mức cần thiết.
- **Web Speech Synthesis API** đủ cho phản hồi voice miễn phí phía trình duyệt. Chưa cần dịch vụ
  TTS trả phí.

---

## 4. Ưu tiên triển khai cho FinMate

1. **Không thêm dịch vụ mới**: thêm agent bằng tool + prompt + guardrail trên hạ tầng hiện có
   (`LlmGatewayService`, `ToolRegistryService`, `agent-loop`, proposal L2).
2. **Nên thêm đầu tiên khi cần năng lực mới** (đều không cần tài khoản mới):
   - Groq Whisper cho voice server-side.
   - Gemini vision cho hóa đơn/chứng từ.
3. **Đã làm**: Cloudflare Workers AI và Mistral làm LLM fallback, pgvector cho bộ nhớ, bộ eval nội bộ.
4. **Làm khi vận hành phức tạp hơn**: Cerebras, Langfuse, Upstash QStash/Redis, Tavily/Brave.

---

## 5. Biến môi trường

Mọi biến đều tùy chọn và chỉ nằm ở server, không dùng tiền tố `VITE_`.

### 5.1. Đã dùng trong code

| Biến môi trường                                 | Mặc định                                            | Dùng cho                                      |
| ----------------------------------------------- | --------------------------------------------------- | --------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | —                                                   | Chat và embeddings; phải có cả hai            |
| `CLOUDFLARE_CHAT_MODEL`                         | `@cf/zai-org/glm-4.7-flash`                         | Chat                                          |
| `CLOUDFLARE_REASONING_MODEL`                    | `@cf/openai/gpt-oss-120b`                           | Chỉ dùng cho làn `cloudflare-reasoning` của eval |
| `CLOUDFLARE_EMBEDDING_MODEL`                    | `@cf/baai/bge-m3`                                   | Tìm mục ghi nhớ liên quan                     |
| `MISTRAL_API_KEY`, `MISTRAL_MODEL`              | —, `mistral-small-latest`                           | Chỉ chat                                      |
| `LLM_FALLBACK_ORDER`                            | `groq,cloudflare,mistral,gemini,openrouter,rules`   | Thứ tự thử khi `MILO_LLM_PROVIDER=auto`       |

### 5.2. Dự kiến

Chỉ thêm khi thực sự tích hợp dịch vụ tương ứng.

| Biến môi trường                                      | Dùng cho                          |
| ---------------------------------------------------- | --------------------------------- |
| `CEREBRAS_API_KEY`                                   | LLM fallback Cerebras             |
| `JINA_API_KEY`                                       | Jina embeddings                   |
| `TAVILY_API_KEY`                                     | Tavily search                     |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST` | Langfuse observability   |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis                     |
| `QSTASH_TOKEN`                                       | Upstash QStash                    |
| `SENTRY_DSN`                                         | Sentry                            |

Ghi chú: `TRANSCRIPTION_PROVIDER` hiện có các giá trị `none | openai | gemini | local`; nếu dùng
Groq Whisper nên mở rộng thành `none | openai | gemini | groq | local` và cập nhật tài liệu/env
tương ứng.

---

## 6. Bảo mật và quyền riêng tư

- **Có gửi cho LLM**: câu hỏi; tối đa 6 tin nhắn gần nhất của cùng cuộc trò chuyện (khoảng 600
  token); tên ví và danh mục; kết quả tool của lượt đó, gồm mô tả và số tiền giao dịch, **số dư**, số
  liệu tổng hợp, sự kiện, mục tiêu; ngày và tháng sinh; các mục Ghi nhớ người dùng đã lưu.
- **Không gửi**: email tài khoản, mật khẩu, token, năm sinh, `userId` và các ID trong database. Danh
  mục trong prompt gợi ý ngân sách mang mã `c1`, `c2`; server tự đổi lại thành ID thật.
- **Vẫn phải tối giản**: mỗi lượt chỉ mở tối đa 8 tool và chỉ gửi kết quả của tool được gọi, không
  gửi cả sổ. Con số chính xác lấy từ tool/database, không lấy từ tin nhắn cũ.
- **Tiêu đề cuộc trò chuyện**: Requesty (nếu có key) chỉ nhận tin nhắn của người dùng, đã ẩn số tiền,
  và lưu nội dung gửi đi 30 ngày.
- **Báo cho người dùng**: trang `/assistant` hiện thông báo ở lần dùng đầu; **Cài đặt → Bảo mật →
  Quyền riêng tư AI** nhắc lại và có nút quản lý Ghi nhớ. Đổi dữ liệu gửi đi thì sửa cả hai chỗ này
  (`AiPrivacyNotice.tsx`) và mục này.
- **Điều khoản provider free**: nhiều gói free (đặc biệt OpenRouter free models, Gemini free tier, Mistral Free mode)
  có thể dùng dữ liệu đầu vào để cải thiện model hoặc lưu log. Production nên đặt
  `LLM_FALLBACK_ORDER=groq,cloudflare,rules`. Với Groq, bật Zero Data Retention trong phần Data
  Controls của tài khoản.
- **Không ghi log thô**: giữ log JSON không có PII/nội dung người dùng/API key như hiện tại.
- **Quyền riêng tư khi OCR/voice**: FinMate không nhận file âm thanh. Nút micro dùng Web Speech API,
  nên trình duyệt có thể gửi âm thanh tới dịch vụ nhận dạng của hãng trình duyệt. Ảnh/tài liệu chỉ
  gửi khi người dùng chủ động yêu cầu và có TTL.
- **Không để agent tự ghi**: mọi thao tác thay đổi sổ sách vẫn phải qua đề xuất L2 và người dùng
  duyệt.
- **Kiểm tra prompt injection**: tool trả dữ liệu người dùng nhập phải được đặt trong ranh giới rõ
  ràng và không được cấp thêm quyền ngoài phạm vi đã định.

---

## 7. Ràng buộc hạ tầng và vận hành

- **Render Free 512MB RAM**: không self-host Ollama, Whisper, OCR nặng hoặc vector DB trong
  production. Ưu tiên API free bên ngoài + pgvector trên Neon.
- **Neon Free**: chú ý dung lượng khi thêm bảng embeddings/vector index; theo dõi kích thước và có
  chiến lược xóa dữ liệu cũ.
- **Free tier thay đổi**: hạn mức RPM/RPD/token/tháng có thể đổi mà không báo trước. Gateway đã
  có cooldown theo từng provider/model: 429 nghỉ theo `retry-after` (hoặc 60 giây), hết hạn mức ngày nghỉ
  đến 00:00 UTC, key bị từ chối nghỉ 5 phút, lỗi 5xx/timeout liên tiếp nghỉ từ 60 giây đến 5 phút.
  Trạng thái này nằm trong RAM, nên mỗi instance tự học riêng.
- **Tránh khóa cứng provider**: giữ các interface adapter (`LlmGatewayService`, parser,
  transcription provider) để dễ thay dịch vụ hoặc thêm fallback.
- **Kiểm tra trước khi triển khai**: xác nhận gói free có cần thẻ thanh toán không, có bị dùng dữ
  liệu để train không, giới hạn khu vực và SLA ra sao.

---

## 8. Nguồn tham khảo

- [Groq Console](https://console.groq.com)
- [Google AI Studio / Gemini API](https://aistudio.google.com)
- [OpenRouter](https://openrouter.ai)
- [Cerebras Cloud](https://cloud.cerebras.ai)
- [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/)
- [Mistral La Plateforme](https://console.mistral.ai)
- [Jina AI Embeddings](https://jina.ai/embeddings/)
- [pgvector](https://github.com/pgvector/pgvector)
- [Tavily](https://tavily.com)
- [Brave Search API](https://brave.com/search/api/)
- [Langfuse Pricing](https://langfuse.com/pricing)
- [Upstash QStash](https://upstash.com/docs/qstash)
- [Upstash Redis](https://upstash.com/docs/redis)
- [Cloudflare R2](https://developers.cloudflare.com/r2/)
