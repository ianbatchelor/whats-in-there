/**
 * Turning a whole pasted list (from Notes, WhatsApp, an email or a chatbot) into one thing per line,
 * so it doesn't land on the list as one long item. Aisle headings ("FISH & SEAFOOD", "Dairy:") are
 * kept as the aisle for the things under them; the list's own title ("Weekly shopping list") is left out.
 */

export type PastedLine = { text: string; aisle: string | null };

/** Bullets and dashes that start a line, or separate things when a list has been squashed onto one line. */
const BULLET = /^(?:[-*•·▪◦●○‣⁃–—>]|\[[ xX✓✔]?\]|[☐☑✅✔✓]️?)\s*/u;
const NUMBERED = /^\d{1,3}[.)]\s+/;
const INLINE_BULLET = /\s+[•·▪◦●‣⁃]\s+/gu;
/** Emoji and the joiners and variation marks that hold them together. */
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f\u20e3]/gu;
const TITLE_WORDS = /\b(?:shopping|list|shop|groceries|grocery|meal plan|week(?:ly)?)\b/i;

export const MAX_AISLE = 40;

type Raw = { text: string; bulleted: boolean; markedHeading: boolean };

function readLine(line: string): Raw | null {
  const start = line.trim();
  // A line that starts with an emoji ("🥛 Milk", "✅ Flour") is marked like a bullet point,
  // unless it's a heading in capitals ("🐟 FISH").
  const emojiLed = new RegExp(`^${EMOJI.source}`, "u").test(start);
  let t = start.replace(EMOJI, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  let markedHeading = false;
  // Markdown: "## Dairy", "**Dairy**", "__Dairy__".
  if (/^#{1,6}\s/.test(t)) {
    t = t.replace(/^#+\s*/, "");
    markedHeading = true;
  }
  const bold = t.match(/^(\*\*|__)(.+?)\1:?$/);
  if (bold) {
    t = bold[2]!.trim();
    markedHeading = true;
  }
  let bulleted = emojiLed && !markedHeading && !isShouting(t) && !/:$/.test(t);
  for (;;) {
    const next = t.replace(BULLET, "").replace(NUMBERED, "");
    if (next === t) break;
    bulleted = true;
    t = next.trim();
  }
  t = t
    .replace(/\*\*|__/g, "")
    .replace(/[\s,;.]+$/, "")
    .trim();
  if (!t || !/[\p{L}\p{N}]/u.test(t)) return null;
  return { text: t, bulleted, markedHeading };
}

/** A line that's clearly a heading on its own: "Veg:", "## Bakery", "FISH & SEAFOOD". */
function overHeading(r: Raw | undefined): boolean {
  return !!r && !r.bulleted && (r.markedHeading || /:$/.test(r.text) || isShouting(r.text));
}

function isShouting(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  return letters.length >= 3 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
}

/** "FISH & SEAFOOD:" reads as "Fish & seafood". */
export function tidyAisle(text: string): string {
  let t = text.replace(/:+$/, "").trim();
  if (t === t.toUpperCase()) t = t.toLowerCase().replace(/^\p{L}/u, (c) => c.toUpperCase());
  return t.slice(0, MAX_AISLE).trim();
}

/** Splits "Milk, eggs, bread" into three. Brackets are kept together: "Cheese (cheddar, brie)" is one. */
function splitCommas(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of text) {
    if (ch === "(" || ch === "[") depth++;
    if ((ch === ")" || ch === "]") && depth > 0) depth--;
    if ((ch === "," || ch === ";") && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

/**
 * One line per thing on the list, each with the aisle heading it sat under. Repeats are left out.
 * `commas` also splits "Milk, eggs, bread" into three; off by default, since "Salmon, smoked" is one thing.
 */
export function parsePastedList(text: string, opts: { commas?: boolean; maxLength?: number } = {}): PastedLine[] {
  const max = opts.maxLength ?? 120;
  const lines = text
    .replace(/\r\n?/g, "\n")
    .replace(INLINE_BULLET, "\n• ")
    .split("\n")
    .map(readLine)
    .filter((r): r is Raw => r !== null);
  if (lines.length === 0) return [];

  const bulletedCount = lines.filter((r) => r.bulleted).length;
  // When most lines have bullets, a line without one is a heading over them ("Dairy", "FISH & SEAFOOD").
  const bulletsMark = bulletedCount >= 2 && bulletedCount >= (lines.length - bulletedCount) * 1.5;
  // Without bullets, short lines in capitals are headings only when a few of them break up the rest,
  // so "BBQ sauce" or "PG TIPS" on a plain list stays a thing to buy.
  const shouted = lines.filter((r) => !r.bulleted && isShouting(r.text) && r.text.split(" ").length <= 5).length;
  const capsMark = shouted >= 2 && shouted * 3 <= lines.length;
  const heads = lines.map(
    (r, i) =>
      r.markedHeading ||
      // "Weekly shop" over "Veg:" is the list's name, as a heading, so it's left out below.
      (i === 0 && !r.bulleted && TITLE_WORDS.test(r.text) && r.text.split(" ").length <= 5 && (bulletedCount > 0 || overHeading(lines[1]))) ||
      (!r.bulleted && (/:$/.test(r.text) || bulletsMark || (capsMark && isShouting(r.text) && r.text.split(" ").length <= 5))),
  );

  const out: PastedLine[] = [];
  const seen = new Set<string>();
  let aisle: string | null = null;
  const headingCount = heads.filter(Boolean).length;
  lines.forEach((r, i) => {
    if (heads[i]) {
      // The list's own title ("PESCATARIAN SHOPPING LIST", "Weekly shop") isn't an aisle.
      const isTitle = (i === 0 && (TITLE_WORDS.test(r.text) || headingCount === 1)) || /\blist\b/i.test(r.text);
      aisle = isTitle ? null : tidyAisle(r.text);
      return;
    }
    // "Cheddar, parmesan" split up reads "Cheddar", "Parmesan", like the rest of the list.
    const capital = /^\p{Lu}/u.test(r.text);
    const parts = opts.commas ? splitCommas(r.text).map((p) => (capital ? p.replace(/^\p{Ll}/u, (c) => c.toUpperCase()) : p)) : [r.text];
    for (const p of parts) {
      const t = p.slice(0, max).trim();
      const key = t.toLowerCase();
      if (!t || seen.has(key)) continue;
      seen.add(key);
      out.push({ text: t, aisle });
    }
  });
  return out;
}

/** Whether a paste is a whole list, worth splitting, rather than one thing. */
export function isPastedList(text: string): boolean {
  if (parsePastedList(text).length >= 2) return true;
  // One line with commas, as from a message: "milk, eggs, bread, bin bags".
  return !/\n/.test(text.trim()) && (text.match(/,/g)?.length ?? 0) >= 2 && parsePastedList(text, { commas: true }).length >= 3;
}

/** Whether splitting at commas is worth offering for this paste. */
export function hasCommas(text: string): boolean {
  return parsePastedList(text).some((l) => /[,;]/.test(l.text));
}
