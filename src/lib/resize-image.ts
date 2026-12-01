import { isAllowedType } from "./photo-rules";

/**
 * Prepares a photo in the browser before upload: phone photos are often larger
 * than 5 MB, and Claude does not need more than ~1568 px per side. Any image the
 * browser can open but the server doesn't accept (HEIC on Safari, AVIF, BMP, the
 * first frame of a GIF) is converted to JPEG. Throws if the browser can't open it.
 */
export async function resizeImage(file: File, maxSide = 1568): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 4 * 1024 * 1024 && isAllowedType(file.type)) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  // JPEG has no transparency: paint white first, or transparent pixels turn black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", {
    type: "image/jpeg",
  });
}
