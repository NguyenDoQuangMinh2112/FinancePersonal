import { tr } from '@/lib/i18n';
import { useQuery } from '@tanstack/react-query';
import {
  UPCOMING_HOLIDAYS_MAX_DAYS,
  type HolidayPlanRequest,
  type HolidayPlanResponse,
  type HolidaySuggestionItemDto,
} from '@finmate/contracts';
import { useAuth } from '@/features/auth/auth-context';
import { getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { fetchHolidayPlan, fetchUpcomingHolidays } from './calendar-api';
import { PREVIEW_HOLIDAYS, buildPreviewHolidayPlan } from './holiday-preview';

/** One year of deterministic holiday suggestions so the block can always show the next 3–4. */
const HOLIDAY_WINDOW_DAYS = UPCOMING_HOLIDAYS_MAX_DAYS;

export interface UseUpcomingHolidaysResult {
  holidays: HolidaySuggestionItemDto[];
  isLoading: boolean;
  error: string | null;
  retry: () => void;
  refetch: () => Promise<void>;
  planHoliday: (request: HolidayPlanRequest) => Promise<HolidayPlanResponse>;
}

/**
 * Upcoming Vietnamese holidays (solar/lunar dates computed server-side).
 *
 * - Dev/build: TanStack Query calls `GET /events/upcoming-holidays` (zero LLM
 *   calls); `planHoliday` calls `POST /events/ai-plan-holiday` only when the
 *   user explicitly asks Milo to plan.
 * - Unit tests (`USE_PREVIEW_STORES`): deterministic preview fixtures.
 */
export function useUpcomingHolidays(): UseUpcomingHolidaysResult {
  const { user } = useAuth();
  const userId = user?.id ?? 'preview-guest';
  const query = useQuery({
    queryKey: ['upcoming-holidays', userId, HOLIDAY_WINDOW_DAYS] as const,
    queryFn: () => fetchUpcomingHolidays(HOLIDAY_WINDOW_DAYS),
    enabled: !USE_PREVIEW_STORES && Boolean(user),
    staleTime: 60_000,
  });

  if (USE_PREVIEW_STORES) {
    return {
      holidays: PREVIEW_HOLIDAYS,
      isLoading: false,
      error: null,
      retry: () => undefined,
      refetch: async () => undefined,
      // One macrotask so the Milo chat loader is observable before the preview plan resolves.
      planHoliday: (request) =>
        new Promise((resolve) => {
          window.setTimeout(() => {
            resolve(buildPreviewHolidayPlan(request));
          }, 0);
        }),
    };
  }

  const data = query.data;
  return {
    holidays: data?.data ?? [],
    isLoading: !data && query.isLoading,
    error:
      !data && query.isError
        ? getApiErrorMessage(query.error, tr('Không thể tải gợi ý ngày lễ. Vui lòng thử lại.'))
        : null,
    retry: () => {
      void query.refetch();
    },
    refetch: async () => {
      await query.refetch();
    },
    planHoliday: (request) => fetchHolidayPlan(request),
  };
}
