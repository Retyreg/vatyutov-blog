/** Тот же формат, что у существующих slug-ов: латиница, цифры, дефисы. */
export function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export const COVER_BUCKET = "blog-covers";
