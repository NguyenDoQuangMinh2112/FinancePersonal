import type { ShoppingItemDto, ShoppingListResponse } from '@finmate/contracts';
import { localDateKeyInTimeZone, moneyStringToNumber } from '@/features/calendar/calendar-api';
import { apiRequest } from '@/lib/api-client';
import type { ShoppingData, ShoppingItem } from './types';

/**
 * Adapter between the Shopping Planner API contracts (docs/API_SPECIFICATION.md
 * §10) and the web view model. Money strings become whole VND numbers and
 * timestamps become local `YYYY-MM-DD` date keys in the user's timezone.
 */

const SHOPPING_PAGE_SIZE = 100;
const MAX_SHOPPING_PAGES = 100;

export function mapShoppingItemToModel(dto: ShoppingItemDto, timeZone: string): ShoppingItem {
  return {
    id: dto.id,
    name: dto.name,
    ...(dto.url ? { url: dto.url } : {}),
    estimatedPrice: moneyStringToNumber(dto.estimatedPrice),
    actualPrice: dto.actualPrice === null ? null : moneyStringToNumber(dto.actualPrice),
    plannedDate: dto.plannedPurchaseDate,
    priority: dto.priority,
    eventId: dto.event?.id ?? null,
    savingsGoalId: dto.savingsGoal?.id ?? null,
    ...(dto.notes ? { notes: dto.notes } : {}),
    status: dto.status,
    purchasedAt: dto.purchasedAt ? localDateKeyInTimeZone(dto.purchasedAt, timeZone) : null,
    createdAt: dto.createdAt,
  };
}

/** Loads every shopping item for the user (paginated endpoint, all pages). */
export async function fetchShoppingData(timeZone: string): Promise<ShoppingData> {
  const items: ShoppingItem[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const response = await apiRequest<ShoppingListResponse>('/shopping-items', {
      query: { page, pageSize: SHOPPING_PAGE_SIZE, sort: 'planned_asc' },
    });
    items.push(...response.data.map((dto) => mapShoppingItemToModel(dto, timeZone)));
    totalPages = response.meta.totalPages;
    page += 1;
  } while (page <= totalPages && page <= MAX_SHOPPING_PAGES);
  return { items };
}

function moneyInput(value: number): string {
  return String(Math.max(0, Math.round(value)));
}

/**
 * Applies the difference between the last server snapshot and the next local
 * snapshot through the shopping-item endpoints: deletes → creates (with an
 * optional follow-up cancel) → partial PATCH updates. Newly created items
 * register their local id → server id mapping in `idMap`.
 */
export async function applyShoppingDiff(
  base: ShoppingData,
  next: ShoppingData,
  timeZone: string,
  idMap: Map<string, string>,
): Promise<void> {
  const resolveId = (id: string) => idMap.get(id) ?? id;
  const baseById = new Map(base.items.map((item) => [item.id, item]));
  const resolvedNext = next.items.map((item) => ({ raw: item, serverId: resolveId(item.id) }));
  const nextServerIds = new Set(resolvedNext.map((entry) => entry.serverId));

  for (const old of base.items) {
    if (!nextServerIds.has(old.id)) {
      await apiRequest<void>(`/shopping-items/${old.id}`, { method: 'DELETE' });
    }
  }

  for (const { raw, serverId } of resolvedNext) {
    const previous = baseById.get(serverId);

    if (!previous) {
      const created = await apiRequest<ShoppingItemDto>('/shopping-items', {
        method: 'POST',
        body: {
          name: raw.name,
          url: raw.url ?? null,
          estimatedPrice: raw.estimatedPrice > 0 ? moneyInput(raw.estimatedPrice) : null,
          plannedPurchaseDate: raw.plannedDate ?? null,
          priority: raw.priority,
          eventId: raw.eventId ?? null,
          // Savings goals are not implemented yet; never forward preview ids.
          savingsGoalId: null,
          notes: raw.notes ?? null,
        },
      });
      idMap.set(raw.id, created.id);
      if (raw.status === 'CANCELLED') {
        await apiRequest<ShoppingItemDto>(`/shopping-items/${created.id}`, {
          method: 'PATCH',
          body: { status: 'CANCELLED' },
        });
      }
      continue;
    }

    const purchased = previous.status === 'PURCHASED';
    const body: Record<string, unknown> = {};

    if (previous.name !== raw.name) body.name = raw.name;
    if ((previous.url ?? null) !== (raw.url ?? null)) body.url = raw.url ?? null;
    if (previous.estimatedPrice !== raw.estimatedPrice) {
      body.estimatedPrice = moneyInput(raw.estimatedPrice);
    }
    if ((previous.notes ?? null) !== (raw.notes ?? null)) body.notes = raw.notes ?? null;
    if (previous.savingsGoalId && !raw.savingsGoalId) body.savingsGoalId = null;

    if (purchased) {
      // Purchased items only accept catalog/price fields; status changes go
      // through revert-purchase / mark-purchased.
      if (raw.actualPrice !== null && previous.actualPrice !== raw.actualPrice) {
        body.actualPrice = moneyInput(raw.actualPrice);
      }
    } else {
      if ((previous.plannedDate ?? null) !== (raw.plannedDate ?? null)) {
        body.plannedPurchaseDate = raw.plannedDate ?? null;
      }
      if (previous.priority !== raw.priority) body.priority = raw.priority;
      if ((previous.eventId ?? null) !== (raw.eventId ?? null)) {
        body.eventId = raw.eventId ?? null;
      }
      if (
        previous.status !== raw.status &&
        (raw.status === 'PLANNED' || raw.status === 'CANCELLED')
      ) {
        body.status = raw.status;
      }
    }

    if (Object.keys(body).length > 0) {
      await apiRequest<ShoppingItemDto>(`/shopping-items/${serverId}`, {
        method: 'PATCH',
        body,
      });
    }
  }

  // Keep the local mapper referenced for timezone-aware refreshes.
  void timeZone;
}
