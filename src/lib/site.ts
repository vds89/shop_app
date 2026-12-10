/**
 * Public base URL from SITE_URL, reduced to its origin. A path such as "/it" (an easy mistake) would otherwise
 * produce redirects like https://site/it/it/order/... and canonical links with a doubled locale.
 */
export function normalizeSiteUrl(raw: string | undefined): string {
  const fallback = "http://localhost:3000";
  const value = (raw ?? "").trim();
  if (!value) return fallback;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`).origin;
  } catch {
    return fallback;
  }
}
