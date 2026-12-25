import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AttachmentDto } from '@finmate/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '@/lib/api-client';
import { AttachmentsSection } from './AttachmentsSection';

const OWNER_ID = '7d0f4b8e-2a51-4a35-9a43-5c1b6a8f0e21';

function attachment(
  id: string,
  originalName: string,
  mimeType: AttachmentDto['mimeType'],
  sizeBytes: number,
): AttachmentDto {
  return {
    id,
    originalName,
    mimeType,
    sizeBytes,
    ownerType: 'TRANSACTION',
    ownerId: OWNER_ID,
    createdAt: '2026-12-20T03:00:00.000Z',
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiError(status: number, code: string): Response {
  return json({ error: { code, message: code, details: null, requestId: 'req_test' } }, status);
}

function setup(handler: (method: string, url: URL) => Response) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(init?.method ?? 'GET', new URL(String(input), 'http://localhost')),
  );
  vi.stubGlobal('fetch', fetchMock);
  const onNotify = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AttachmentsSection ownerType="TRANSACTION" ownerId={OWNER_ID} onNotify={onNotify} />
    </QueryClientProvider>,
  );
  const requests = (method: string) =>
    fetchMock.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method);
  return { onNotify, requests };
}

// jsdom has no object URLs; the download only needs stable stubs.
const createObjectURL = vi.fn(() => 'blob:attachment');
Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });

afterEach(() => {
  vi.unstubAllGlobals();
  createObjectURL.mockClear();
  setAccessToken(null);
});

describe('AttachmentsSection', () => {
  it('lists the files of the item and uploads a new one as multipart form data', async () => {
    let items = [attachment('a1', 'Hóa đơn.pdf', 'application/pdf', 1_572_864)];
    const { onNotify, requests } = setup((method, url) => {
      if (url.pathname !== '/api/v1/attachments') return apiError(404, 'NOT_FOUND');
      if (method === 'POST') {
        const created = attachment('a2', 'bien-lai.png', 'image/png', 2048);
        items = [...items, created];
        return json(created, 201);
      }
      return json({ data: items });
    });
    const user = userEvent.setup();

    expect(await screen.findByText('Hóa đơn.pdf')).toBeInTheDocument();
    expect(screen.getByText('1,5 MB')).toBeInTheDocument();
    const listUrl = new URL(String(requests('GET')[0]?.[0]), 'http://localhost');
    expect(Object.fromEntries(listUrl.searchParams)).toEqual({
      ownerType: 'TRANSACTION',
      ownerId: OWNER_ID,
    });

    await user.upload(
      screen.getByLabelText('Chọn tệp đính kèm'),
      new File(['png'], 'bien-lai.png', { type: 'image/png' }),
    );

    expect(await screen.findByText('bien-lai.png')).toBeInTheDocument();
    expect(onNotify).toHaveBeenCalledWith('Đã tải tệp lên.');
    const [, init] = requests('POST')[0]!;
    const form = init?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get('ownerType')).toBe('TRANSACTION');
    expect(form.get('ownerId')).toBe(OWNER_ID);
    expect((form.get('file') as File).name).toBe('bien-lai.png');
    // fetch must add the multipart boundary itself.
    expect(new Headers(init?.headers).has('Content-Type')).toBe(false);
  });

  it('explains rejected files in Vietnamese and skips uploads the server would refuse', async () => {
    const { requests } = setup((method) =>
      method === 'POST' ? apiError(422, 'ATTACHMENT_LIMIT_REACHED') : json({ data: [] }),
    );
    const user = userEvent.setup({ applyAccept: false });
    expect(await screen.findByText(/Chưa có tệp nào/)).toBeInTheDocument();
    const input = screen.getByLabelText('Chọn tệp đính kèm');

    await user.upload(input, new File(['hi'], 'note.txt', { type: 'text/plain' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Chỉ hỗ trợ tệp JPEG, PNG, WebP hoặc PDF.');

    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 5 * 1024 * 1024 + 1 });
    await user.upload(input, big);
    expect(screen.getByRole('alert')).toHaveTextContent('Tệp vượt quá giới hạn 5 MB.');
    expect(requests('POST')).toHaveLength(0);

    await user.upload(input, new File(['png'], 'scan.png', { type: 'image/png' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Mỗi mục chỉ có tối đa 5 tệp đính kèm.'),
    );
  });

  it('describes the accepted files on the upload button and explains when the item is full', async () => {
    const items = Array.from({ length: 5 }, (_, index) =>
      attachment(`a${index}`, `hoa-don-${index}.pdf`, 'application/pdf', 2048),
    );
    setup(() => json({ data: items }));

    expect(await screen.findByText('hoa-don-4.pdf')).toBeInTheDocument();
    const upload = screen.getByRole('button', { name: 'Thêm tệp' });
    expect(upload).toBeDisabled();
    expect(upload).toHaveAccessibleDescription(
      'JPEG, PNG, WebP hoặc PDF · tối đa 5 MB mỗi tệp · 5/5 tệp. Đã đủ số tệp, hãy xoá bớt một tệp để thêm tệp mới.',
    );
  });

  it('downloads with the access token and deletes after confirmation', async () => {
    setAccessToken('token-123');
    let items = [attachment('a1', 'Hóa đơn.pdf', 'application/pdf', 2048)];
    const { onNotify, requests } = setup((method, url) => {
      if (url.pathname === '/api/v1/attachments') return json({ data: items });
      if (url.pathname !== '/api/v1/attachments/a1') return apiError(404, 'NOT_FOUND');
      if (method === 'DELETE') {
        items = [];
        return new Response(null, { status: 204 });
      }
      return new Response('%PDF-1.7', { headers: { 'Content-Type': 'application/pdf' } });
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Tải xuống Hóa đơn.pdf' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
    const download = requests('GET').find(([input]) => String(input).endsWith('/attachments/a1'));
    expect(new Headers(download?.[1]?.headers).get('Authorization')).toBe('Bearer token-123');

    await user.click(screen.getByRole('button', { name: 'Xoá Hóa đơn.pdf' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Xoá tệp đính kèm?' });
    await user.click(within(dialog).getByRole('button', { name: 'Xoá tệp' }));

    expect(await screen.findByText(/Chưa có tệp nào/)).toBeInTheDocument();
    expect(onNotify).toHaveBeenCalledWith('Đã xoá tệp đính kèm.');
    expect(requests('DELETE')).toHaveLength(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
