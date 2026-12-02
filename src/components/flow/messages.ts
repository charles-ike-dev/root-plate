/** Messages the analysis flow shows (see useMealFlow). */

export const NOT_FOOD =
  "We couldn't find any food in that photo. Try another one or answer our questions.";

/** The photo couldn't be restored after a refresh: on confirm, and on any other step. */
export const PHOTO_LOST = {
  confirm: "We couldn't keep your photo when the page reloaded. Please add it again.",
  other:
    "We couldn't keep your photo when the page reloaded, so a new analysis will use the description only.",
};
