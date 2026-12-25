import type { EventCategory, EventStatus } from './types';

export interface EventPalette {
  /** Chip for category labels and calendar entries. */
  chip: string;
  /** Small solid dot used in legends and agenda rows. */
  dot: string;
  /** Icon tile background + foreground. */
  tile: string;
}

/**
 * Category tones use semantic tokens only so light and dark themes share one
 * palette. Every tone is paired with its category label in the UI.
 */
export const EVENT_PALETTES: Record<EventCategory, EventPalette> = {
  HOLIDAY: {
    chip: 'border-success/25 bg-success-bg text-success-text',
    dot: 'bg-success',
    tile: 'bg-success-bg text-success-text',
  },
  BIRTHDAY: {
    chip: 'border-danger/25 bg-danger-bg text-danger-text',
    dot: 'bg-danger',
    tile: 'bg-danger-bg text-danger-text',
  },
  ANNIVERSARY: {
    chip: 'border-category-shopping/30 bg-surface-subtle text-category-shopping',
    dot: 'bg-category-shopping',
    tile: 'bg-surface-subtle text-category-shopping',
  },
  TRAVEL: {
    chip: 'border-category-fun/30 bg-surface-subtle text-category-fun',
    dot: 'bg-category-fun',
    tile: 'bg-surface-subtle text-category-fun',
  },
  APPOINTMENT: {
    chip: 'border-link-teal/25 bg-surface-subtle text-link-teal',
    dot: 'bg-link-teal',
    tile: 'bg-surface-subtle text-link-teal',
  },
  DEADLINE: {
    chip: 'border-warning/30 bg-warning-bg text-warning-text',
    dot: 'bg-warning',
    tile: 'bg-warning-bg text-warning-text',
  },
  PERSONAL: {
    chip: 'border-border bg-surface-subtle text-navy-900',
    dot: 'bg-text-primary',
    tile: 'bg-surface-subtle text-navy-900',
  },
  OTHER: {
    chip: 'border-border bg-surface-subtle text-text-secondary',
    dot: 'bg-text-tertiary',
    tile: 'bg-surface-track text-text-secondary',
  },
};

export function eventStatusChip(status: EventStatus): string {
  switch (status) {
    case 'COMPLETED':
      return 'border-success/30 bg-success-bg text-success-text';
    case 'CANCELLED':
      return 'border-border bg-surface-track text-text-secondary line-through';
    case 'POSTPONED':
      return 'border-warning/30 bg-warning-bg text-warning-text';
    default:
      return 'border-info/25 bg-info-bg text-info-text';
  }
}
