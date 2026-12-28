import { tr } from '@/lib/i18n';
import { MILO_MOODS, type MiloMood } from '@finmate/contracts';

export { MILO_MOODS, type MiloMood };

/**
 * Paths for the 12 transparent 3D Milo mascot WebP images served from
 * `apps/web/public/milo/`. Keys are lowercase moods; file names are uppercase.
 */
export const MILO_IMAGES: Record<MiloMood, string> = {
  happy: '/milo/HAPPY.webp',
  celebration: '/milo/CELEBRATION.webp',
  saving: '/milo/SAVING.webp',
  reminder: '/milo/REMINDER.webp',
  warning: '/milo/WARNING.webp',
  thinking: '/milo/THINKING.webp',
  sleeping: '/milo/SLEEPING.webp',
  love: '/milo/LOVE.webp',
  travel: '/milo/TRAVEL.webp',
  encouragement: '/milo/ENCOURAGEMENT.webp',
  sad: '/milo/SAD.webp',
  welcome: '/milo/WELCOME.webp',
};

export const MILO_ALT_TEXT: Record<MiloMood, string> = {
  happy: tr('Milo vui vẻ'),
  celebration: tr('Milo đang ăn mừng'),
  saving: tr('Milo tiết kiệm'),
  reminder: tr('Milo nhắc nhở'),
  warning: tr('Milo cảnh báo'),
  thinking: tr('Milo đang suy nghĩ'),
  sleeping: tr('Milo đang ngủ'),
  love: tr('Milo yêu thương'),
  travel: tr('Milo du lịch'),
  encouragement: tr('Milo cổ vũ'),
  sad: tr('Milo buồn'),
  welcome: tr('Milo chào mừng'),
};
