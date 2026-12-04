import { PHOTO_ERRORS, photoProblem } from "./photo-rules";

/**
 * The photo to upload, or the reason it can't be used. Resized first: that also
 * converts readable images of other types (HEIC, AVIF, a GIF's first frame) to JPEG.
 * Then checked, so a photo that can't be used is never uploaded.
 */
export async function photoForUpload(file: File): Promise<File | string> {
  let small: File;
  try {
    small = await resizeImage(file);
  } catch {
    return photoProblem({ type: file.type, size: 0 }) ?? PHOTO_ERRORS.unreadable;
  }
  return photoProblem(small) ?? small;
}

/**
 * Prepares a photo in the browser before upload: phone photos are often larger
 * than 5 MB, and Claude does not need more than ~1568 px per side. Every photo is
 * drawn afresh as a JPEG (ROO-135), small ones too: the browser applies its orientation
 * (so it arrives upright, whatever its format), its metadata (location, camera) is left
 * behind, and a file the browser can open but the server can't follow (a truncated
 * JPEG, HEIC on Safari, AVIF, BMP, a GIF's first frame) still uploads. Throws if the
 * browser can't open it.
 */
export async function resizeImage(file: File, maxSide = 1568): Promise<File> {
  // Upright as shot (the EXIF orientation applied), whatever the browser's default; a
  // browser that doesn't know the option refuses it, and then its default is used.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() =>
    createImageBitmap(file),
  );
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  // JPEG has no transparency: paint white first, or transparent pixels turn black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  // Never the original instead: it would go up with its metadata, maybe sideways.
  if (!blob) throw new Error("The photo couldn't be redrawn.");
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", {
    type: "image/jpeg",
  });
}
