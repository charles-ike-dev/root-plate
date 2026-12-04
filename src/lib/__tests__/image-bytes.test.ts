import { describe, expect, it } from "vitest";
import { sniffImageType, stripImageMetadata } from "@/lib/image-bytes";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((p) => (typeof p === "string" ? [...new TextEncoder().encode(p)] : p)),
  );
const be16 = (n: number) => [n >> 8, n & 0xff];
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const le32 = (n: number) => be32(n).reverse();
const has = (b: Uint8Array, text: string) => Buffer.from(b).includes(text);
/** A JFIF header: "JFIF\0", version 1.2, no units, 1x1 density, no thumbnail. */
const JFIF_BYTES = [0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 0, 0, 1, 0, 1, 0, 0];
const JFIF = String.fromCharCode(...JFIF_BYTES);

describe("what a photo really is (its first bytes)", () => {
  it("knows JPEG, PNG and WebP, and nothing else", () => {
    expect(sniffImageType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageType(bytes("RIFF", [0, 0, 0, 0], "WEBP"))).toBe("image/webp");
    expect(sniffImageType(bytes("just some text renamed to .jpg"))).toBeNull();
    expect(sniffImageType(bytes("GIF89a"))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});

describe("removing location and camera data", () => {
  it("drops a JPEG's EXIF, XMP, IPTC and comments, and keeps the image", () => {
    const segment = (marker: number, body: string) => [
      0xff,
      marker,
      ...be16(body.length + 2),
      ...new TextEncoder().encode(body),
    ];
    const jpeg = bytes(
      [0xff, 0xd8],
      segment(0xe0, JFIF),
      segment(0xe1, "Exif\0\0GPS 51.5N 0.1W Canon EOS"),
      segment(0xe1, "http://ns.adobe.com/xap/1.0/ xmp"),
      segment(0xed, "Photoshop IPTC by someone"),
      segment(0xfe, "a comment"),
      segment(0xe2, "ICC_PROFILE\0"),
      [0xff, 0xda, 0, 2],
      "image data",
      [0xff, 0xd9],
    );
    const out = stripImageMetadata(jpeg, "image/jpeg")!;
    for (const gone of ["GPS", "Canon", "xmp", "IPTC", "comment"])
      expect(has(out, gone)).toBe(false);
    for (const kept of ["JFIF", "ICC_PROFILE", "image data"]) expect(has(out, kept)).toBe(true);
    expect(sniffImageType(out)).toBe("image/jpeg");
  });

  it("drops a PNG's eXIf and text chunks, and keeps the image", () => {
    const chunk = (type: string, body: string) =>
      bytes(be32(body.length), type, body, [0, 0, 0, 0]); // the CRC isn't checked here
    const png = new Uint8Array(
      Buffer.concat([
        bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", "header-13-byt"),
        chunk("eXIf", "GPS 51.5N"),
        chunk("tEXt", "Author\0someone"),
        chunk("iTXt", "XML:com.adobe.xmp"),
        chunk("IDAT", "pixels"),
        chunk("IEND", ""),
      ]),
    );
    const out = stripImageMetadata(png, "image/png")!;
    for (const gone of ["GPS", "someone", "adobe"]) expect(has(out, gone)).toBe(false);
    for (const kept of ["IHDR", "pixels", "IEND"]) expect(has(out, kept)).toBe(true);
  });

  it("drops a WebP's EXIF and XMP chunks, clears their flags and fixes the size", () => {
    const chunk = (type: string, body: number[] | string) => {
      const b = typeof body === "string" ? [...new TextEncoder().encode(body)] : body;
      return [
        ...new TextEncoder().encode(type),
        ...le32(b.length),
        ...b,
        ...(b.length % 2 ? [0] : []),
      ];
    };
    const chunks = [
      ...chunk("VP8X", [0x08 | 0x04 | 0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      ...chunk("VP8 ", "pixels"),
      ...chunk("EXIF", "GPS 51.5N"),
      ...chunk("XMP ", "<x:xmpmeta/>"),
    ];
    const webp = bytes("RIFF", le32(chunks.length + 4), "WEBP", chunks);
    const out = stripImageMetadata(webp, "image/webp")!;
    expect(has(out, "GPS")).toBe(false);
    expect(has(out, "xmpmeta")).toBe(false);
    expect(has(out, "pixels")).toBe(true);
    const view = new DataView(out.buffer, out.byteOffset);
    expect(view.getUint32(4, true)).toBe(out.length - 8);
    expect(out[20]).toBe(0x10); // the VP8X flags: alpha kept, EXIF and XMP cleared
  });

  const segment = (marker: number, body: number[]) => [
    0xff,
    marker,
    ...be16(body.length + 2),
    ...body,
  ];
  const exif = (orientation: number, extra: string) => {
    const enc = [...new TextEncoder().encode(extra)];
    return [
      ...new TextEncoder().encode("Exif\0\0"),
      ...[0x49, 0x49, 0x2a, 0, 8, 0, 0, 0], // "II", 42, IFD at 8 (little-endian)
      ...[2, 0], // two entries
      ...[0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0], // Orientation
      ...[0x0f, 0x01, 2, 0, enc.length, 0, 0, 0, 38, 0, 0, 0], // Make, text at 38
      ...[0, 0, 0, 0],
      ...enc,
    ];
  };

  it("keeps a JPEG's orientation, so a portrait photo stays upright", () => {
    const jpeg = bytes(
      [0xff, 0xd8],
      segment(0xe0, [...JFIF_BYTES]),
      segment(0xe1, exif(6, "Canon GPS")),
      [0xff, 0xda, 0, 2],
      "image data",
      [0xff, 0xd9],
    );
    const out = stripImageMetadata(jpeg, "image/jpeg")!;
    expect(has(out, "Canon")).toBe(false);
    // APP0 first, then the minimal EXIF holding orientation 6.
    expect([out[2], out[3]]).toEqual([0xff, 0xe0]);
    const app1 = Buffer.from(out).indexOf(Buffer.from([0xff, 0xe1]));
    expect(app1).toBeGreaterThan(0);
    expect(Buffer.from(out).includes(Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6]))).toBe(true);
  });

  it("drops images appended after a JPEG's end, with their own EXIF", () => {
    const second = bytes(
      [0xff, 0xd8],
      segment(0xe1, exif(1, "GPS 51.5N")),
      [0xff, 0xda, 0, 2],
      "gain map",
      [0xff, 0xd9],
    );
    const jpeg = bytes(
      [0xff, 0xd8],
      segment(0xe2, [...new TextEncoder().encode("MPF\0index")]),
      [0xff, 0xda, 0, 2],
      [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56], // a stuffed byte and a restart marker
      [0xff, 0xd9],
      [...second],
    );
    const out = stripImageMetadata(jpeg, "image/jpeg")!;
    for (const gone of ["GPS", "gain map", "MPF"]) expect(has(out, gone)).toBe(false);
    expect([out.at(-2), out.at(-1)]).toEqual([0xff, 0xd9]);
    expect(Buffer.from(out).includes(Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]))).toBe(
      true,
    );
  });

  it("skips stray bytes between JPEG segments, and refuses a JPEG with no scan", () => {
    const padded = bytes([0xff, 0xd8, 0, 0], [0xff, 0xda, 0, 2], "image data", [0xff, 0xd9]);
    expect(has(stripImageMetadata(padded, "image/jpeg")!, "image data")).toBe(true);
    const empty = bytes([0xff, 0xd8, 0xff, 0xe1, 0, 8], "Exif\0\0", [0xff, 0xd9]);
    expect(stripImageMetadata(empty, "image/jpeg")).toBeNull();
  });

  it("gives nothing for an image with no picture left", () => {
    const riff = bytes("RIFF", le32(4), "WEBP"); // only a header
    expect(stripImageMetadata(riff, "image/webp")).toBeNull();
    const png = bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a], be32(0), "IEND", [0, 0, 0, 0]);
    expect(stripImageMetadata(png, "image/png")).toBeNull();
  });

  it("gives nothing for bytes it can't follow, so the photo is refused", () => {
    expect(stripImageMetadata(bytes([0xff, 0xd8, 0x12, 0x34]), "image/jpeg")).toBeNull();
    // A JPEG cut short before its end, with GPS in it.
    expect(
      stripImageMetadata(bytes([0xff, 0xd8, 0xff, 0xe1, 0, 8], "GPS 51"), "image/jpeg"),
    ).toBeNull();
  });

  it("drops a JFIF thumbnail and a JFXX one, and a PNG's or WebP's unknown chunks", () => {
    const withThumb = [...JFIF_BYTES.slice(0, 12), 1, 1, 0xaa, 0xbb, 0xcc]; // a 1x1 thumbnail
    const jpeg = bytes(
      [0xff, 0xd8, 0xff, 0xe0, ...be16(withThumb.length + 2), ...withThumb],
      [0xff, 0xe0, 0, 12, ...new TextEncoder().encode("JFXX\0thumb")],
      [0xff, 0xda, 0, 2],
      "image data",
      [0xff, 0xd9],
    );
    const out = stripImageMetadata(jpeg, "image/jpeg")!;
    expect(Buffer.from(out).includes(Buffer.from([0xaa, 0xbb, 0xcc]))).toBe(false);
    expect(has(out, "JFXX")).toBe(false);
    expect(has(out, "image data")).toBe(true);

    const chunk = (type: string, body: string) =>
      bytes(be32(body.length), type, body, [0, 0, 0, 0]);
    const png = new Uint8Array(
      Buffer.concat([
        bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", "header-13-byt"),
        chunk("caBX", "c2pa author GPS"),
        chunk("prIV", "private data"),
        chunk("IDAT", "pixels"),
        chunk("IEND", ""),
      ]),
    );
    const cleanPng = stripImageMetadata(png, "image/png")!;
    for (const gone of ["c2pa", "private"]) expect(has(cleanPng, gone)).toBe(false);
    expect(has(cleanPng, "pixels")).toBe(true);
  });

  it("drops every application segment but JFIF, the colour profile and Adobe's", () => {
    const seg = (marker: number, text: string) => [
      0xff,
      marker,
      ...be16(text.length + 2),
      ...new TextEncoder().encode(text),
    ];
    const jpeg = bytes(
      [0xff, 0xd8],
      seg(0xe6, "GoPro GPMF GPS"),
      seg(0xeb, "JUMBF c2pa author"),
      seg(0xe2, "ICC_PROFILE\0colours"),
      seg(0xee, "Adobe transform"),
      [0xff, 0xff, 0xda, 0, 2], // a fill byte before the scan
      "image data",
      [0xff, 0xd9],
    );
    const out = stripImageMetadata(jpeg, "image/jpeg")!;
    for (const gone of ["GPMF", "c2pa"]) expect(has(out, gone)).toBe(false);
    for (const kept of ["ICC_PROFILE", "Adobe", "image data"]) expect(has(out, kept)).toBe(true);
  });
});
