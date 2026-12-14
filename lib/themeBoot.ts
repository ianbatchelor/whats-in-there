import { KEYS } from "@/lib/storage";

/**
 * Runs in <head> before the first paint, so the page never flashes the wrong colours.
 * Kept tiny and self-contained: it can't import anything.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var c=localStorage.getItem(${JSON.stringify(KEYS.theme)});var d=c==="dark"||(c!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var m=d?"dark":"light";var r=document.documentElement;r.dataset.theme=m;r.style.colorScheme=m;}catch(e){}})();`;
