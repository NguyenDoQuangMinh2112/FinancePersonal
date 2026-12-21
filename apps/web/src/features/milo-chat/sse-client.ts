import { SseEventSchema, type SseEvent } from '@finmate/contracts';
import { API_BASE_URL, getAccessToken } from '@/lib/api-client';

export interface StreamChatOptions {
  conversationId?: string;
  message: string;
  onEvent: (event: SseEvent) => void;
  signal?: AbortSignal;
}

function parseSseFrame(frame: string): SseEvent | null {
  let eventName: string | null = null;
  let dataLine: string | null = null;
  for (const line of frame.split('\n')) {
    if (line.startsWith('event:')) eventName = line.slice('event:'.length).trim();
    else if (line.startsWith('data:')) dataLine = line.slice('data:'.length).trim();
  }
  if (!eventName || !dataLine) return null;
  try {
    const parsed = SseEventSchema.safeParse({ event: eventName, data: JSON.parse(dataLine) });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * POSTs to /ai/chat/stream and parses the text/event-stream body as it
 * arrives. Browser EventSource can't POST or send an Authorization header,
 * so this reads `response.body` manually and splits frames on blank lines.
 */
export async function streamChat(options: StreamChatOptions): Promise<void> {
  const token = getAccessToken();
  const response = await fetch(`${API_BASE_URL}/ai/chat/stream`, {
    method: 'POST',
    credentials: 'include',
    signal: options.signal,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ conversationId: options.conversationId, message: options.message }),
  });

  if (!response.ok || !response.body) {
    throw new Error(`Milo chat stream failed with status ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let separatorIndex = buffer.indexOf('\n\n');
    while (separatorIndex !== -1) {
      const frame = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      const event = parseSseFrame(frame);
      if (event) options.onEvent(event);
      separatorIndex = buffer.indexOf('\n\n');
    }
  }
}
