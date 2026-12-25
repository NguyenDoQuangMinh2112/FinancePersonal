import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MemoryDto } from '@finmate/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '@/lib/api-client';
import { MemoryDialog } from './MemoryDialog';

const memory: MemoryDto = {
  id: 'm-1',
  key: 'Ví ăn uống',
  value: 'MoMo',
  category: 'RULE',
  source: 'USER_EXPLICIT',
  expiresAt: null,
  defaultAccountRule: {
    type: 'DEFAULT_ACCOUNT_FOR_CATEGORY',
    categoryKeyword: 'an uong',
    accountKeyword: 'momo',
  },
  consentAt: '2026-12-24T00:00:00.000Z',
  createdAt: '2026-12-24T00:00:00.000Z',
  updatedAt: '2026-12-24T00:00:00.000Z',
};

/** An in-memory `/ai/memories`. */
function stubApi(rows: MemoryDto[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as MemoryDto;
      rows = [
        { ...memory, ...body, id: `m-${body.key}` },
        ...rows.filter((r) => r.key !== body.key),
      ];
      return Response.json(rows[0]);
    }
    if (init?.method === 'DELETE') {
      rows = rows.filter((row) => !String(input).endsWith(row.id));
      return new Response(null, { status: 204 });
    }
    return Response.json({ data: rows });
  });
  vi.stubGlobal('fetch', fetchMock);
  setAccessToken('jwt-1');
  /** The body of the latest save. */
  return () => {
    const put = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT').at(-1);
    return JSON.parse(String(put?.[1]?.body)) as Record<string, unknown>;
  };
}

function renderDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryDialog onClose={() => undefined} />
    </QueryClientProvider>,
  );
}

describe('MemoryDialog', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setAccessToken(null);
  });

  it('states the consent notice and adds a memory', async () => {
    stubApi([]);
    const user = userEvent.setup();
    renderDialog();
    expect(
      screen.getByText('Chỉ lưu những gì bạn đồng ý; không dùng để train trên Cloudflare'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Milo chưa ghi nhớ gì/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Tên mục'), 'Quán quen');
    await user.type(screen.getByLabelText('Nội dung cần nhớ'), 'Cà phê Cộng');
    await user.click(screen.getByRole('button', { name: 'Thêm ghi nhớ' }));

    expect(await screen.findByText('Cà phê Cộng')).toBeInTheDocument();
    expect(screen.getByLabelText('Tên mục')).toHaveValue('');
  });

  it('edits under the same name, warns before a same-name overwrite, and deletes', async () => {
    stubApi([memory]);
    const user = userEvent.setup();
    renderDialog();

    await user.click(await screen.findByRole('button', { name: 'Sửa ghi nhớ Ví ăn uống' }));
    expect(screen.getByLabelText('Tên mục')).toHaveAttribute('readonly');
    await user.clear(screen.getByLabelText('Nội dung cần nhớ'));
    await user.type(screen.getByLabelText('Nội dung cần nhớ'), 'Tiền mặt');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Tiền mặt')).toBeInTheDocument();
    expect(screen.queryByText('MoMo')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Tên mục'), 'Ví ăn uống');
    expect(screen.getByRole('status')).toHaveTextContent('lưu sẽ thay nội dung cũ');

    await user.click(screen.getByRole('button', { name: 'Xoá ghi nhớ Ví ăn uống' }));
    await waitFor(() => expect(screen.queryByText('Tiền mặt')).not.toBeInTheDocument());
  });

  it('labels a default-account rule and sends the end date the user picks', async () => {
    const lastSave = stubApi([memory]);
    const user = userEvent.setup();
    renderDialog();
    expect(await screen.findByText('Quy tắc mặc định')).toBeInTheDocument();

    const add = async (key: string, expiry: string) => {
      await user.type(screen.getByLabelText('Tên mục'), key);
      await user.type(screen.getByLabelText('Nội dung cần nhớ'), 'x');
      await user.selectOptions(screen.getByLabelText('Thời hạn'), expiry);
      await user.click(screen.getByRole('button', { name: 'Thêm ghi nhớ' }));
      await screen.findByRole('button', { name: `Sửa ghi nhớ ${key}` });
      return lastSave().expiresAt;
    };
    const now = new Date();
    const midnight = (month: number, day: number) =>
      new Date(now.getFullYear(), month, day).toISOString();

    expect(await add('A', 'Không hết hạn')).toBeNull();
    expect(await add('B', '7 ngày')).toBe(midnight(now.getMonth(), now.getDate() + 8));
    expect(await add('C', '30 ngày')).toBe(midnight(now.getMonth(), now.getDate() + 31));
    expect(await add('D', 'Cuối tháng')).toBe(midnight(now.getMonth() + 1, 1));
  });

  it('shows the last day a memory counts and keeps it through an edit', async () => {
    const expiresAt = new Date(2999, 0, 1).toISOString();
    const lastSave = stubApi([{ ...memory, expiresAt }]);
    const user = userEvent.setup();
    renderDialog();
    expect(await screen.findByText('Nhớ đến hết 31/12/2998')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sửa ghi nhớ Ví ăn uống' }));
    expect(screen.getByLabelText('Thời hạn')).toHaveDisplayValue('Giữ nguyên, đến hết 31/12/2998');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(lastSave()).toMatchObject({ key: 'Ví ăn uống', expiresAt }));
  });
});
