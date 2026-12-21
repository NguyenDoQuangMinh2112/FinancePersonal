export const MILO_MOODS = [
  'happy',
  'celebration',
  'saving',
  'reminder',
  'warning',
  'thinking',
  'sleeping',
  'love',
  'travel',
  'encouragement',
  'sad',
  'welcome',
] as const;

export type MiloMood = (typeof MILO_MOODS)[number];

/**
 * Paths for the 12 transparent 3D Milo mascot PNGs served from
 * `apps/web/public/milo/`. Keys are lowercase moods; file names are uppercase.
 */
export const MILO_IMAGES: Record<MiloMood, string> = {
  happy: '/milo/HAPPY.png',
  celebration: '/milo/CELEBRATION.png',
  saving: '/milo/SAVING.png',
  reminder: '/milo/REMINDER.png',
  warning: '/milo/WARNING.png',
  thinking: '/milo/THINKING.png',
  sleeping: '/milo/SLEEPING.png',
  love: '/milo/LOVE.png',
  travel: '/milo/TRAVEL.png',
  encouragement: '/milo/ENCOURAGEMENT.png',
  sad: '/milo/SAD.png',
  welcome: '/milo/WELCOME.png',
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
