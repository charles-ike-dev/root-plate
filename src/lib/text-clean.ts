/**
 * Cleaning people's text (ROO-135): kept apart from schema.ts, which loads Zod, so
 * browser code can use it without Zod (whose eval probe the Content Security Policy
 * blocks). schema.ts re-exports all of it.
 */

/**
 * Control and hidden characters in text that is stored (Postgres refuses NUL, and none
 * belong in a food name): C0 and C1 controls, DEL, the Unicode line and paragraph
 * separators, and invisible ones that change how text reads (zero-width space, direction
 * marks and overrides, word joiner, byte-order mark). The zero-width joiner and
 * non-joiner stay: some scripts, Persian among them, need them inside words. Invisible
 * ones are removed; controls become a space. Names lose them all; longer text keeps tabs
 * and line breaks.
 */
/** Invisible characters that change how text reads: removed outright, never split a word. */
const INVISIBLE = /[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]+/g;

export const stripControl = (s: string) =>
  s
    .replace(INVISIBLE, "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
    .trim();
export const stripControlButLines = (s: string) =>
  s
    .replace(INVISIBLE, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
    .trim();

/** The longest food name a person can give (ROO-135). */
export const FOOD_NAME_MAX = 80;

/**
 * Characters a food name may hold (ROO-135): letters and marks of any script, digits,
 * spaces, the zero-width joiner and non-joiner some scripts need, and the punctuation
 * dish names use (' ’ & , . ( ) / + - % °). Anything else (angle brackets, quotes, braces)
 * is removed, so a name can't close a prompt block or a quotation around it.
 */
const NOT_NAME = /[^\p{L}\p{M}\p{N}\u200c\u200d '’&,.()/+%°-]+/gu;

/**
 * A food name as stored and sent to the AI: any kind of space made a plain one and any
 * dash a plain one, other punctuation and symbols turned into spaces (so words never
 * join), characters that show nothing removed (but the joiners some scripts need between
 * letters), and kept to `max` characters. A name with no letter or digit left is "".
 */
export const cleanFoodName = (s: string, max = FOOD_NAME_MAX) => {
  const name = cutTo(
    max,
    stripControl(s.replace(/\s+/g, " "))
      .replace(/(?![\u200c\u200d])\p{Default_Ignorable_Code_Point}/gu, "")
      .replace(/\p{Pd}/gu, "-")
      .replace(NOT_NAME, " ")
      .replace(/(?<![\p{L}\p{M}])[\u200c\u200d]+|[\u200c\u200d]+(?![\p{L}\p{M}])/gu, "")
      .replace(/ +/g, " ")
      .trim(),
  ).trim();
  return /[\p{L}\p{N}]/u.test(name) ? name : "";
};

/** The first `max` characters, counted by code point (never half a surrogate pair). */
const cutTo = (max: number, s: string) => Array.from(s).slice(0, max).join("");
