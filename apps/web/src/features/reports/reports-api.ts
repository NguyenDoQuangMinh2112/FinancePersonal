import type { AnnualReportDto, ApiErrorEnvelope, MonthlyReportDto } from '@finmate/contracts';
import {
  API_BASE_URL,
  ApiError,
  apiRequest,
  getAccessToken,
  notifyAuthFailure,
  refreshAccessToken,
} from '@/lib/api-client';

export type ExportFormat = 'xlsx' | 'pdf';

/** Every key starts with `reports` so budget/ledger mutations can invalidate them by prefix. */
export const reportKeys = {
  monthly: (year: number, month: number) => ['reports', 'monthly', year, month] as const,
  annual: (year: number) => ['reports', 'annual', year] as const,
};

export function fetchMonthlyReport(year: number, month: number): Promise<MonthlyReportDto> {
  return apiRequest<MonthlyReportDto>('/reports/monthly', { query: { year, month } });
}

export function fetchAnnualReport(year: number): Promise<AnnualReportDto> {
  return apiRequest<AnnualReportDto>('/reports/annual', { query: { year } });
}

/**
 * Downloads `/reports/{monthly|annual}/export` as a file. `apiRequest` only
 * parses JSON, so this mirrors its auth rules: Bearer token, refresh cookie,
 * one refresh-and-retry on 401, and the API error envelope as `ApiError`.
 */
export async function downloadReport(
  kind: 'monthly' | 'annual',
  query: { year: number; month?: number; format: ExportFormat },
): Promise<void> {
  const search = new URLSearchParams({ year: String(query.year), format: query.format });
  if (query.month !== undefined) search.set('month', String(query.month));
  const url = `${API_BASE_URL}/reports/${kind}/export?${search.toString()}`;
  const perform = (token: string | null) =>
    fetch(url, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

  let response = await perform(getAccessToken());
  if (response.status === 401) {
    const token = await refreshAccessToken();
    if (token) response = await perform(token);
    if (response.status === 401) notifyAuthFailure();
  }
  if (!response.ok) {
    const envelope = (await response.json().catch(() => null)) as ApiErrorEnvelope | null;
    const error = envelope?.error;
    throw new ApiError(
      response.status,
      error?.code ?? (response.status === 401 ? 'UNAUTHENTICATED' : 'UNKNOWN'),
      error?.message ?? 'Export failed.',
      { details: error?.details, requestId: error?.requestId },
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const period =
    query.month === undefined
      ? String(query.year)
      : `${query.year}-${String(query.month).padStart(2, '0')}`;
  const filename =
    /filename="([^"]+)"/.exec(disposition)?.[1] ?? `bao-cao-${period}.${query.format}`;

  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoking in the same tick can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}
