"use client";

import { useEffect, useState } from "react";
import { KEYS, readLocal, writeLocal } from "@/lib/storage";
import { COVER_FIELDS, anyCoverId, bookQuery, englishCoverId, englishEditionCover, workKey, type CoverDoc, type EditionEntry } from "@/lib/domain/covers";

/**
 * Book covers from Open Library, the free public library catalogue the barcode lookup already uses.
 * A book's title and author are looked up once per device; the answer (a cover number, or "none")
 * is remembered, so a shelf of books is only asked about the first time it's shown.
 */

type Answer = number; // Open Library cover id, or 0 for "no cover found"
const MAX_REMEMBERED = 800;
const AT_ONCE = 2;

let remembered: Map<string, Answer> | null = null;
const listeners = new Map<string, ((id: Answer) => void)[]>();
const queue: { key: string; title: string; author: string | null }[] = [];
let running = 0;

function memory(): Map<string, Answer> {
  if (remembered) return remembered;
  remembered = new Map();
  try {
    const raw = JSON.parse(readLocal(KEYS.covers) ?? "[]") as [string, number][];
    for (const [k, v] of raw) if (typeof k === "string" && typeof v === "number") remembered.set(k, v);
  } catch {
    /* start afresh */
  }
  return remembered;
}

function remember(key: string, id: Answer) {
  const m = memory();
  m.delete(key);
  m.set(key, id);
  while (m.size > MAX_REMEMBERED) m.delete(m.keys().next().value!);
  writeLocal(KEYS.covers, JSON.stringify([...m]));
}

async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  return res.ok ? ((await res.json()) as T) : null;
}

/**
 * Finds a cover, English first. Open Library's search (asked with lang=en) usually hands back an
 * English edition, but often one without a picture; then the book's list of editions is checked
 * for an English one that has a picture. Only when there isn't one is the usual cover used, which
 * may be another language's.
 */
async function lookUp(title: string, author: string | null): Promise<Answer | null> {
  const params = new URLSearchParams({ title, fields: COVER_FIELDS, lang: "en", limit: "1" });
  if (author) params.set("author", author);
  try {
    const data = await getJson<{ docs?: CoverDoc[] }>(`https://openlibrary.org/search.json?${params}`);
    if (!data) return null;
    const doc = data.docs?.[0];
    const english = englishCoverId(doc);
    if (english) return english;
    const key = workKey(doc);
    if (key) {
      const editions = await getJson<{ entries?: EditionEntry[] }>(`https://openlibrary.org${key}/editions.json?limit=100`).catch(() => null);
      const found = englishEditionCover(editions?.entries);
      if (found) return found;
    }
    return anyCoverId(doc) ?? 0;
  } catch {
    // Offline or blocked: don't remember, so it's tried again another time.
    return null;
  }
}

function pump() {
  while (running < AT_ONCE && queue.length > 0) {
    const job = queue.shift()!;
    running++;
    lookUp(job.title, job.author).then((id) => {
      running--;
      if (id !== null) remember(job.key, id);
      for (const done of listeners.get(job.key) ?? []) done(id ?? 0);
      listeners.delete(job.key);
      pump();
    });
  }
}

export function coverUrl(id: number, size: "M" | "L" = "M"): string {
  return `https://covers.openlibrary.org/b/id/${id}-${size}.jpg`;
}

/** The cover picture for a book, or null while looking or when there isn't one. Pass null for things that aren't books. */
export function useBookCover(book: { title: string; author: string | null; coverId?: number | null } | null): string | null {
  // A book found by its barcode already knows its cover: no need to look it up by title.
  const q = book && !book.coverId ? bookQuery(book.title, book.author) : null;
  const known = q ? memory().get(q.key) : undefined;
  const [found, setFound] = useState<{ key: string; id: Answer } | null>(null);

  useEffect(() => {
    if (!q || known !== undefined) return;
    let active = true;
    const done = (id: Answer) => active && setFound({ key: q.key, id });
    const waiting = listeners.get(q.key);
    if (waiting) waiting.push(done);
    else {
      listeners.set(q.key, [done]);
      queue.push(q);
      pump();
    }
    return () => {
      active = false;
    };
  }, [q?.key, known]); // eslint-disable-line react-hooks/exhaustive-deps

  if (book?.coverId) return coverUrl(book.coverId);
  const id = known ?? (found && q && found.key === q.key ? found.id : 0);
  return id ? coverUrl(id) : null;
}
