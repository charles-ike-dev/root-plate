import { describe, expect, it } from "vitest";
import {
  ACCEPT_IMAGES,
  MAX_IMAGE_BYTES,
  PHOTO_ERRORS,
  isAllowedType,
  photoProblem,
} from "@/lib/photo-rules";

describe("photo rules", () => {
  it("accepts JPEG, PNG and WebP under 5 MB", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      expect(photoProblem({ type, size: MAX_IMAGE_BYTES - 1 })).toBeNull();
    }
  });

  it("refuses GIF and other types with the type reason", () => {
    for (const type of ["image/gif", "image/heic", "application/pdf", ""]) {
      expect(photoProblem({ type, size: 10 })).toBe(PHOTO_ERRORS.type);
    }
  });

  it("refuses a file of 5 MB or more with the size reason", () => {
    expect(photoProblem({ type: "image/jpeg", size: MAX_IMAGE_BYTES })).toBe(PHOTO_ERRORS.size);
    expect(photoProblem({ type: "image/jpeg", size: MAX_IMAGE_BYTES + 1 })).toBe(PHOTO_ERRORS.size);
  });

  it("gives every reason with the same rules sentence", () => {
    for (const message of Object.values(PHOTO_ERRORS)) {
      expect(message).toMatch(
        /^That photo can't be used because .+\. Use a JPEG, PNG or WebP file under 5 MB, then try again\.$/,
      );
    }
  });

  it("lists the same types for the file picker", () => {
    expect(ACCEPT_IMAGES).toBe("image/jpeg,image/png,image/webp");
    expect(isAllowedType("image/gif")).toBe(false);
  });
});
