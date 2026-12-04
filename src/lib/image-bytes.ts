import type { ImageType } from "./photo-rules";

/**
 * What a photo really is, from its first bytes (ROO-135): the type the browser reports
 * is only the file's name, so a text file renamed to .jpg would pass it. Null when the
 * bytes aren't a JPEG, PNG or WebP image.
 */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
  const at = (i: number, ...want: number[]) => want.every((b, k) => bytes[i + k] === b);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  // RIFF....WEBP
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

/**
 * A copy of a photo without its location, camera and other metadata (EXIF, XMP, IPTC,
 * comments, text chunks), before it is stored or sent to the AI. The image itself, its
 * colour profile and a JPEG's orientation (which way is up) are kept. Null when the
 * bytes can't be followed: such a photo is refused, never passed on with its metadata.
 */
export function stripImageMetadata(bytes: Uint8Array, type: ImageType): Uint8Array | null {
  try {
    if (type === "image/jpeg") return stripJpeg(bytes);
    if (type === "image/png") return stripPng(bytes);
    return stripWebp(bytes);
  } catch {
    return null;
  }
}

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const startsWith = (b: Uint8Array, at: number, text: string) =>
  [...text].every((ch, k) => b[at + k] === ch.charCodeAt(0));

/**
 * The EXIF orientation (1 to 8) in an APP1 segment's body, or null. Phones store photos
 * as shot and record which way is up here, so it must survive the stripping.
 */
function exifOrientation(body: Uint8Array): number | null {
  try {
    return readOrientation(body);
  } catch {
    return null; // an EXIF block that points outside itself: no orientation, nothing more
  }
}

function readOrientation(body: Uint8Array): number | null {
  if (!startsWith(body, 0, "Exif\0\0")) return null;
  const tiff = body.subarray(6);
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = startsWith(tiff, 0, "II");
  if (!little && !startsWith(tiff, 0, "MM")) return null;
  const ifd = view.getUint32(4, little);
  const count = view.getUint16(ifd, little);
  for (let k = 0; k < count; k++) {
    const entry = ifd + 2 + k * 12;
    if (view.getUint16(entry, little) === 0x0112) {
      const value = view.getUint16(entry + 8, little);
      return value >= 1 && value <= 8 ? value : null;
    }
  }
  return null;
}

/** An APP1 segment holding only an orientation (big-endian TIFF, one IFD entry). */
function orientationSegment(o: number): Uint8Array {
  const body = [
    ...[0x45, 0x78, 0x69, 0x66, 0, 0], // "Exif\0\0"
    ...[0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8], // "MM", 42, IFD at 8
    ...[0, 1], // one entry
    ...[0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0], // Orientation, SHORT, 1, value
    ...[0, 0, 0, 0], // no next IFD
  ];
  return new Uint8Array([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body]);
}

/**
 * The application segments a JPEG keeps; every other APPn (EXIF, XMP, IPTC, maker notes,
 * GPS tracks, content credentials, the multi-picture index) and comments are dropped.
 */
function keepApp(marker: number, body: Uint8Array): boolean {
  if (marker === 0xe0) return startsWith(body, 0, "JFIF\0"); // not JFXX: a thumbnail
  if (marker === 0xe2) return startsWith(body, 0, "ICC_PROFILE\0"); // the colour profile
  if (marker === 0xee) return startsWith(body, 0, "Adobe"); // how colours are encoded
  return false;
}

/**
 * A JFIF header without the thumbnail it may carry (which can show a cropped-out part of
 * the photo): its first 14 bytes, with the thumbnail's size set to 0.
 */
function jfifWithoutThumbnail(body: Uint8Array): Uint8Array {
  if (body.length < 14) throw new Error("Short JFIF header");
  const head = body.slice(0, 14);
  head[12] = 0; // thumbnail width
  head[13] = 0; // thumbnail height
  return new Uint8Array([0xff, 0xe0, 0, 16, ...head]);
}

/**
 * JPEG: keeps only the image and the segments it needs to show right (keepApp), with the
 * orientation as a minimal EXIF, and ends the file at the first image's end: images
 * appended after it (gain or depth maps, previews) carry their own EXIF.
 */
function stripJpeg(b: Uint8Array): Uint8Array {
  const keep: Uint8Array[] = [b.subarray(0, 2)]; // SOI
  let orientation: number | null = null;
  let scanned = false;
  let i = 2;
  while (i + 2 <= b.length) {
    // Stray bytes between segments: decoders skip them to the next marker, and so do we.
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    // Fill bytes: any number of 0xFF may come before a marker.
    if (b[i + 1] === 0xff) {
      i++;
      continue;
    }
    const marker = b[i + 1];
    if (marker === 0xd9) {
      if (!scanned) throw new Error("JPEG without image data");
      keep.push(b.subarray(i, i + 2)); // EOI: whatever follows is another image
      if (orientation && orientation !== 1) {
        // After the JFIF header (APP0) when there is one, as it must come first.
        keep.splice(keep[1]?.[1] === 0xe0 ? 2 : 1, 0, orientationSegment(orientation));
      }
      return concat(keep);
    }
    // TEM, a restart marker or a repeated SOI between segments: no length to read.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2;
      continue;
    }
    const length = (b[i + 2] << 8) | b[i + 3];
    const end = i + 2 + length;
    if (length < 2 || end > b.length) throw new Error("Bad JPEG segment length");
    const body = b.subarray(i + 4, end);
    if (marker === 0xe1) orientation ??= exifOrientation(body);
    const isApp = marker >= 0xe0 && marker <= 0xef;
    const drop = marker === 0xfe || (isApp && !keepApp(marker, body));
    if (!drop) keep.push(marker === 0xe0 ? jfifWithoutThumbnail(body) : b.subarray(i, end));
    i = end;
    if (marker === 0xda) {
      scanned = true;
      // Scan data: up to the next marker that isn't a stuffed byte or a restart marker.
      let j = i;
      while (
        j + 1 < b.length &&
        !(b[j] === 0xff && b[j + 1] !== 0 && (b[j + 1] < 0xd0 || b[j + 1] > 0xd7))
      )
        j++;
      keep.push(b.subarray(i, j));
      i = j;
    }
  }
  throw new Error("JPEG without its end");
}

/**
 * The PNG chunks kept: the image, its palette and transparency, colour and pixel-size
 * information, and animation frames. Everything else (eXIf, text, time, content
 * credentials, private chunks) is dropped.
 */
const PNG_CHUNKS = new Set([
  "IHDR",
  "PLTE",
  "IDAT",
  "IEND",
  "tRNS",
  "gAMA",
  "cHRM",
  "sRGB",
  "iCCP",
  "sBIT",
  "pHYs",
  "cICP",
  "mDCV",
  "cLLI",
  "acTL",
  "fcTL",
  "fdAT",
]);

/** PNG: keeps only the PNG_CHUNKS, up to the end of the image. */
function stripPng(b: Uint8Array): Uint8Array {
  const keep: Uint8Array[] = [b.subarray(0, 8)];
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 8;
  while (i + 12 <= b.length) {
    const length = view.getUint32(i);
    const type = String.fromCharCode(...b.subarray(i + 4, i + 8));
    const end = i + 12 + length;
    if (end > b.length) throw new Error("Bad PNG chunk length");
    if (PNG_CHUNKS.has(type)) keep.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") {
      // No picture left (no IDAT): not an image to pass on.
      if (!keep.some((k) => String.fromCharCode(...k.subarray(4, 8)) === "IDAT")) {
        throw new Error("PNG without image data");
      }
      return concat(keep);
    }
  }
  throw new Error("PNG without its end");
}

/** The WebP chunks kept: the image, its transparency, colour profile and animation. */
const WEBP_CHUNKS = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP", "ANIM", "ANMF"]);

/**
 * WebP: keeps only the WEBP_CHUNKS, up to the end the RIFF header gives (anything after
 * it is another file), and clears the EXIF and XMP flags in the VP8X header.
 */
function stripWebp(b: Uint8Array): Uint8Array {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const riffEnd = 8 + view.getUint32(4, true);
  if (riffEnd > b.length) throw new Error("WebP shorter than its header says");
  b = b.subarray(0, riffEnd);
  const keep: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = String.fromCharCode(...b.subarray(i, i + 4));
    const size = view.getUint32(i + 4, true);
    const end = i + 8 + size + (size % 2); // chunks are padded to an even length
    if (end > b.length && i + 8 + size !== b.length) throw new Error("Bad WebP chunk size");
    const chunk = b.slice(i, Math.min(end, b.length));
    if (type === "VP8X") chunk[8] &= ~(0x08 | 0x04); // the EXIF and XMP flags
    if (WEBP_CHUNKS.has(type)) keep.push(chunk);
    i = end;
  }
  const picture = ["VP8 ", "VP8L", "ANMF"];
  if (!keep.some((k) => picture.includes(String.fromCharCode(...k.subarray(0, 4))))) {
    throw new Error("WebP without image data"); // no picture left: not an image to pass on
  }
  const body = concat(keep);
  const header = b.slice(0, 12);
  new DataView(header.buffer).setUint32(4, body.length + 4, true); // "WEBP" + chunks
  return concat([header, body]);
}
