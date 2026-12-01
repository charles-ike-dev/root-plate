/**
 * Which photos the app accepts, shared by the browser (before upload) and the
 * server (readImage in api-helpers.ts), so both give the same reason.
 * GIF is not accepted: the design's photo rules list JPEG, PNG and WebP only.
 */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

/** For the file input's `accept` attribute. */
export const ACCEPT_IMAGES = ALLOWED_IMAGE_TYPES.join(",");

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const RULES = "Use a JPEG, PNG or WebP file under 5 MB, then try again.";

export const PHOTO_ERRORS = {
  type: `That photo can't be used because it isn't a JPEG, PNG or WebP file. ${RULES}`,
  size: `That photo can't be used because it's larger than 5 MB. ${RULES}`,
  unreadable: `That photo can't be used because it couldn't be opened. ${RULES}`,
} as const;

export const isAllowedType = (type: string): type is ImageType =>
  (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type);

/** The reason a photo can't be used, or null when it can. */
export function photoProblem(file: { type: string; size: number }): string | null {
  if (!isAllowedType(file.type)) return PHOTO_ERRORS.type;
  if (file.size > MAX_IMAGE_BYTES) return PHOTO_ERRORS.size;
  return null;
}
