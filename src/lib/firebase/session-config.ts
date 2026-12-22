/** Firebase Admin limits session cookies to a maximum of two weeks. */
export const SESSION_COOKIE_MAX_AGE_SECONDS = 14 * 24 * 60 * 60;
export const SESSION_COOKIE_EXPIRES_IN_MS = SESSION_COOKIE_MAX_AGE_SECONDS * 1000;
