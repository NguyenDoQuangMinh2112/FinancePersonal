/** Application-wide constants shared by the API and the web client. */

export const APP_NAME = 'CoupleOS';
export const APP_VERSION = '0.1.0';

/** Global API prefix without leading slash, as used by Nest's setGlobalPrefix. */
export const API_PREFIX = 'api/v1';
/** Absolute API base path. */
export const API_BASE_PATH = '/api/v1';

export const DEFAULT_CURRENCY = 'VND';
export const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const UI_LANGUAGE = 'en';
export const NUMBER_FORMAT_LOCALE = 'vi-VN';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ATTACHMENTS_PER_TARGET_LIMIT = 5;

export const NOTIFICATION_RETENTION_DAYS = 60;
export const REFRESH_TOKEN_DEFAULT_TTL_DAYS = 30;
export const ACCESS_TOKEN_DEFAULT_TTL = '15m';
export const AUTH_COOKIE_PATH = '/api/v1/auth';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
