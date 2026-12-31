const clean = (s: string) =>
  s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** True only if the quote really appears on the page. Very short quotes don't count. */
export function quoteIsOnPage(quote: string, page: string): boolean {
  const q = clean(quote);
  return q.length >= 20 && clean(page).includes(q);
}
