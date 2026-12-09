import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/**
 * The picture shown when a Rootplate link is shared (ROO-118 · 56.5): 1200 by 630, in the
 * brand's colours (the light theme's --bg, --brand, --ink and --muted, as hex: the image
 * is drawn without the stylesheet). Every page uses it unless it brings its own; X uses it
 * too (it falls back to og:image). Built once, when the app is built, in the app's font
 * (Plus Jakarta Sans, its two weights in src/assets/og-fonts, under the SIL Open Font
 * Licence in OFL.txt there: the image can't use the page's web font).
 */
export const alt = "Rootplate: good health starts from your plate.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#f6f5ef";
const BRAND = "#12855b";
const INK = "#1b2420";
const MUTED = "#5f6863";

const font = (weight: string) =>
  readFile(join(process.cwd(), "src/assets/og-fonts", `PlusJakartaSans-${weight}.ttf`));

// Read when the module loads, as the docs do: the image then stays static (built once,
// where src/ is at hand). Were it ever drawn per request on a host, the fonts would have
// to be traced into the function (e.g. read through new URL(..., import.meta.url)).
const [regular, extraBold] = await Promise.all([font("Regular"), font("ExtraBold")]);

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        fontFamily: "Plus Jakarta Sans",
        flexDirection: "column",
        justifyContent: "center",
        padding: "0 96px",
        background: BG,
        borderBottom: `24px solid ${BRAND}`,
      }}
    >
      <div style={{ fontSize: 64, fontWeight: 800, color: BRAND, letterSpacing: -2 }}>
        Rootplate
      </div>
      <div
        style={{
          marginTop: 32,
          fontSize: 76,
          fontWeight: 800,
          color: INK,
          lineHeight: 1.1,
          letterSpacing: -2,
        }}
      >
        Good health starts from your plate.
      </div>
      <div style={{ marginTop: 32, fontSize: 34, color: MUTED, lineHeight: 1.35 }}>
        Snap your meal: what’s in it, roughly how many calories, and how healthy it is.
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: "Plus Jakarta Sans", data: regular, weight: 400, style: "normal" },
        { name: "Plus Jakarta Sans", data: extraBold, weight: 800, style: "normal" },
      ],
    },
  );
}
