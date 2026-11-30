/**
 * Night reading without the white flash (NOOR-FE-10, matrix F13).
 * The header switch already stores the choice in localStorage "nai-theme" and sets <html data-theme>.
 * This tiny script runs in <head> before the first paint, so a reader who chose the dark theme never sees the light page
 * flash first. It only reads the stored choice: no stored choice keeps the light theme (no change for anyone else).
 * It is a plain string because it runs before any bundle loads. Allowed by the current CSP (script-src unsafe-inline).
 */
export const THEME_KEY = "nai-theme";

export const THEME_BOOT =
  "(function(){try{var t=localStorage.getItem(\"" + THEME_KEY + "\");" +
  "document.documentElement.dataset.theme=t===\"dark\"?\"dark\":\"light\";}catch(e){}})();";
