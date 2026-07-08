const DIACRITICS = /[̀-ͯ]/g;

/** Slug URL-safe a partir do nome (sem acentos, minúsculo, hífens). */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(DIACRITICS, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
