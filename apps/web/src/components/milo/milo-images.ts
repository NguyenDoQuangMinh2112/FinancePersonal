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
  happy: 'Milo vui vẻ',
  celebration: 'Milo đang ăn mừng',
  saving: 'Milo tiết kiệm',
  reminder: 'Milo nhắc nhở',
  warning: 'Milo cảnh báo',
  thinking: 'Milo đang suy nghĩ',
  sleeping: 'Milo đang ngủ',
  love: 'Milo yêu thương',
  travel: 'Milo du lịch',
  encouragement: 'Milo cổ vũ',
  sad: 'Milo buồn',
  welcome: 'Milo chào mừng',
};
