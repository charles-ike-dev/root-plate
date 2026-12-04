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
 * comments, text chunks), before it is stored or sent to the AI. The image itself and
 * its colour profile are kept. Bytes it can't follow are returned as they are, since the
 * browser has already re-encoded any photo it resized (which drops metadata too).
 */
export function stripImageMetadata(bytes: Uint8Array, type: ImageType): Uint8Array {
  try {
    if (type === "image/jpeg") return stripJpeg(bytes);
    if (type === "image/png") return stripPng(bytes);
    return stripWebp(bytes);
  } catch {
    return bytes;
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

/** JPEG: drops APP1 (EXIF, XMP), APP13 (IPTC) and comment segments before the image data. */
function stripJpeg(b: Uint8Array): Uint8Array {
  const keep: Uint8Array[] = [b.subarray(0, 2)]; // SOI
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new Error("Not a JPEG segment");
    const marker = b[i + 1];
    // Start of scan: the image data follows, with no more metadata to look for.
    if (marker === 0xda) {
      keep.push(b.subarray(i));
      return concat(keep);
    }
    const length = (b[i + 2] << 8) | b[i + 3];
    const end = i + 2 + length;
    if (length < 2 || end > b.length) throw new Error("Bad JPEG segment length");
    const drop = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!drop) keep.push(b.subarray(i, end));
    i = end;
  }
  throw new Error("JPEG without image data");
}

/** PNG: drops eXIf and text (tEXt, zTXt, iTXt) chunks, and tIME. */
function stripPng(b: Uint8Array): Uint8Array {
  const keep: Uint8Array[] = [b.subarray(0, 8)];
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 8;
  while (i + 12 <= b.length) {
    const length = view.getUint32(i);
    const type = String.fromCharCode(...b.subarray(i + 4, i + 8));
    const end = i + 12 + length;
    if (end > b.length) throw new Error("Bad PNG chunk length");
    if (!["eXIf", "tEXt", "zTXt", "iTXt", "tIME"].includes(type)) keep.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") return concat(keep);
  }
  throw new Error("PNG without its end");
}

/** WebP: drops the EXIF and XMP chunks, and clears their flags in the VP8X header. */
function stripWebp(b: Uint8Array): Uint8Array {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const keep: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = String.fromCharCode(...b.subarray(i, i + 4));
    const size = view.getUint32(i + 4, true);
    const end = i + 8 + size + (size % 2); // chunks are padded to an even length
    if (end > b.length && i + 8 + size !== b.length) throw new Error("Bad WebP chunk size");
    const chunk = b.slice(i, Math.min(end, b.length));
    if (type === "VP8X") chunk[8] &= ~(0x08 | 0x04); // the EXIF and XMP flags
    if (type !== "EXIF" && type !== "XMP ") keep.push(chunk);
    i = end;
  }
  const body = concat(keep);
  const header = b.slice(0, 12);
  new DataView(header.buffer).setUint32(4, body.length + 4, true); // "WEBP" + chunks
  return concat([header, body]);
}
