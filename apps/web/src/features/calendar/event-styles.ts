import type { EventCategory, EventStatus } from './types';

export interface EventPalette {
  /** Pill for category labels and calendar chips. */
  chip: string;
  /** Small solid dot used in legends and agenda rows. */
  dot: string;
  /** Icon tile background + foreground. */
  tile: string;
  /** Left accent border on cards. */
  accentBorder: string;
  /** Detail hero border, background, ring and progress gradient. */
  heroBorder: string;
  heroBackground: string;
  heroIcon: string;
  heroRing: string;
  barFrom: string;
  barTo: string;
  heroChip: string;
}

export const EVENT_PALETTES: Record<EventCategory, EventPalette> = {
  HOLIDAY: {
    chip: 'border-success/25 bg-success-bg text-success-text',
    dot: 'bg-success',
    tile: 'bg-success-bg text-success-text',
    accentBorder: 'border-l-success',
    heroBorder: 'border-[#bfe7d8]',
    heroBackground:
      'radial-gradient(380px 200px at 92% 0%, rgba(53, 185, 151, 0.28), transparent 72%), linear-gradient(120deg, #e3f8f0 0%, #f2fcf8 52%, #eef9ff 100%)',
    heroIcon: 'bg-[linear-gradient(140deg,#35b997_0%,#0e9384_100%)]',
    heroRing: '#9adcc8',
    barFrom: '#35b997',
    barTo: '#0e9384',
    heroChip: 'border-[#bfe7d8] bg-white/70 text-success-text',
  },
  BIRTHDAY: {
    chip: 'border-danger/25 bg-danger-bg text-danger-text',
    dot: 'bg-danger',
    tile: 'bg-danger-bg text-danger-text',
    accentBorder: 'border-l-danger',
    heroBorder: 'border-[#f6cad3]',
    heroBackground:
      'radial-gradient(380px 200px at 92% 0%, rgba(241, 107, 120, 0.26), transparent 72%), linear-gradient(120deg, #ffe8ed 0%, #fff4f6 52%, #fff1e6 100%)',
    heroIcon: 'bg-[linear-gradient(140deg,#f47290_0%,#c2394b_100%)]',
    heroRing: '#f2b6c3',
    barFrom: '#f47290',
    barTo: '#c2394b',
    heroChip: 'border-[#f6cad3] bg-white/70 text-danger-text',
  },
  ANNIVERSARY: {
    chip: 'border-[#e2d5fb] bg-accent-purple-soft text-accent-purple',
    dot: 'bg-accent-purple',
    tile: 'bg-accent-purple-soft text-accent-purple',
    accentBorder: 'border-l-accent-purple',
    heroBorder: 'border-[#e2d5fb]',
    heroBackground:
      'radial-gradient(380px 200px at 92% 0%, rgba(167, 139, 250, 0.3), transparent 72%), linear-gradient(120deg, #f0eaff 0%, #f8f4ff 52%, #fff0f6 100%)',
    heroIcon: 'bg-[linear-gradient(140deg,#a78bfa_0%,#7c5cf0_100%)]',
    heroRing: '#cdbdf8',
    barFrom: '#a78bfa',
    barTo: '#7c5cf0',
    heroChip: 'border-[#e2d5fb] bg-white/70 text-[#5b4bc4]',
  },
  TRAVEL: {
    chip: 'border-info/25 bg-info-bg text-info-text',
    dot: 'bg-info',
    tile: 'bg-info-bg text-info-text',
    accentBorder: 'border-l-info',
    heroBorder: 'border-[#c8dafc]',
    heroBackground:
      'radial-gradient(380px 200px at 92% 0%, rgba(79, 125, 243, 0.26), transparent 72%), linear-gradient(120deg, #e4edff 0%, #f1f6ff 52%, #eefaff 100%)',
    heroIcon: 'bg-[linear-gradient(140deg,#4f7df3_0%,#3559c7_100%)]',
    heroRing: '#a9c2fb',
    barFrom: '#4f7df3',
    barTo: '#3559c7',
    heroChip: 'border-[#c8dafc] bg-white/70 text-info-text',
  },
  APPOINTMENT: {
    chip: 'border-[#b7e4ea] bg-[#e6f8fb] text-[#0e6f7c]',
    dot: 'bg-[#0e93a4]',
    tile: 'bg-[#e6f8fb] text-[#0e6f7c]',
    accentBorder: 'border-l-[#0e93a4]',
    heroBorder: 'border-[#b7e4ea]',
    heroBackground:
      'radial-gradient(380px 200px at 92% 0%, rgba(14, 147, 164, 0.22), transparent 72%), linear-gradient(120deg, #e4f7fa 0%, #f0fbfd 52%, #eef6ff 100%)',
    heroIcon: 'bg-[linear-gradient(140deg,#22b8c9_0%,#0e7f8c_100%)]',
    heroRing: '#9ad7e0',
    barFrom: '#22b8c9',
    barTo: '#0e7f8c',
    heroChip: 'border-[#b7e4ea] bg-white/70 text-[#0e6f7c]',
  },
  DEADLINE: {
    chip: 'border-warning/30 bg-warning-bg text-warning-text',
    dot: 'bg-warning',
    tile: 'bg-warning-bg text-warning-text',
    accentBorder: 'border-l-warning',
    heroBorder: 'border-[#f6d8a8]',
    heroBackground:
      'radial-gradient(380px 200px at 92% 0%, rgba(245, 158, 11, 0.24), transparent 72%), linear-gradient(120deg, #fff1dd 0%, #fff8ee 52%, #fff0ea 100%)',
    heroIcon: 'bg-[linear-gradient(140deg,#f6a524_0%,#d97706_100%)]',
    heroRing: '#f2c98f',
    barFrom: '#f6a524',
    barTo: '#d97706',
    heroChip: 'border-[#f6d8a8] bg-white/70 text-warning-text',
  },
  PERSONAL: {
    chip: 'border-[#d5d9f6] bg-[#eef0ff] text-[#4b55b8]',
    dot: 'bg-[#5b67d8]',
    tile: 'bg-[#eef0ff] text-[#4b55b8]',
    accentBorder: 'border-l-[#5b67d8]',
    heroBorder: 'border-[#d5d9f6]',
    heroBackground:
      'radial-gradient(380px 200px at 92% 0%, rgba(91, 103, 216, 0.22), transparent 72%), linear-gradient(120deg, #edf0ff 0%, #f6f7ff 52%, #eef9ff 100%)',
    heroIcon: 'bg-[linear-gradient(140deg,#6b78e8_0%,#4450b8_100%)]',
    heroRing: '#b9c1f2',
    barFrom: '#6b78e8',
    barTo: '#4450b8',
    heroChip: 'border-[#d5d9f6] bg-white/70 text-[#4b55b8]',
  },
  OTHER: {
    chip: 'border-border bg-surface-subtle text-text-secondary',
    dot: 'bg-text-tertiary',
    tile: 'bg-surface-track text-text-secondary',
    accentBorder: 'border-l-border-strong',
    heroBorder: 'border-[#d5daeb]',
    heroBackground:
      'radial-gradient(380px 200px at 92% 0%, rgba(138, 148, 174, 0.2), transparent 72%), linear-gradient(120deg, #eef1fa 0%, #f7f8fd 52%, #eef9f7 100%)',
    heroIcon: 'bg-[linear-gradient(140deg,#7c8aa8_0%,#4b5875_100%)]',
    heroRing: '#c5cde0',
    barFrom: '#7c8aa8',
    barTo: '#4b5875',
    heroChip: 'border-[#d5daeb] bg-white/70 text-text-secondary',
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
