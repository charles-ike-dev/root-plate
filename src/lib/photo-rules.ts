/**
 * Which photos the app accepts, shared by the browser (before upload) and the
 * server (readImage in api-helpers.ts), so both give the same reason.
 * The server accepts JPEG, PNG and WebP only, as the design's photo rules say. In the
 * browser, resizeImage converts other images it can open (HEIC, AVIF, a GIF's first
 * frame) to JPEG first, so only unreadable files fail on type.
 */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

/** For the file input's `accept` attribute. */
export const ACCEPT_IMAGES = ALLOWED_IMAGE_TYPES.join(",");

/** Photos must be smaller than this ("under 5 MB"). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const RULES = "Use a JPEG, PNG or WebP file under 5 MB, then try again.";

export const PHOTO_ERRORS = {
  type: `That photo can't be used because it isn't a JPEG, PNG or WebP file. ${RULES}`,
  size: `That photo can't be used because it's 5 MB or larger. ${RULES}`,
  unreadable: `That photo can't be used because it couldn't be opened. ${RULES}`,
} as const;

export const isAllowedType = (type: string): type is ImageType =>
  (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type);

/** The reason a photo can't be used, or null when it can. */
export function photoProblem(file: { type: string; size: number }): string | null {
  if (!isAllowedType(file.type)) return PHOTO_ERRORS.type;
  // "Under 5 MB", as the message says.
  if (file.size >= MAX_IMAGE_BYTES) return PHOTO_ERRORS.size;
  return null;
}
