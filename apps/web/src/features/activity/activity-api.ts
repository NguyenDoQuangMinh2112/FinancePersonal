import type { ActivityEntityType, ActivityListResponse } from '@finmate/contracts';
import { apiRequest } from '@/lib/api-client';

export function fetchActivity(params: {
  cursor?: string;
  entityType?: ActivityEntityType;
}): Promise<ActivityListResponse> {
  return apiRequest<ActivityListResponse>('/activity', { query: params });
}
