/** The shortest admin key accepted. */
export const MIN_ADMIN_KEY_LENGTH = 32;

/**
 * Only printable ASCII can go in an HTTP header: a key with a curly quote or an en dash
 * (pasted from a document) can never be sent. Shared by the server's startup check and
 * the admin page's key form.
 */
export const isSendableKey = (key: string) =>
  [...key].every((c) => c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) <= 0x7e);
