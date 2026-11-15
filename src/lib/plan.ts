// Plan limits and prices, in one place. Used by the Plan page and the upload check.
// Server-only: reads UNLIMITED_EMAILS from .env.local.

export const PLUS_PRICE = 7; // dollars per month
export const PLUS_YEARLY = 50; // dollars per year (saves $34 vs paying monthly)
export const FREE_LIMIT = 2; // documents a free account can keep

// Accounts that skip the free limit (the owner, for testing). Comma-separated emails in
// .env.local, e.g. UNLIMITED_EMAILS=me@example.com,friend@example.com
export function isUnlimited(email: string | undefined | null): boolean {
  if (!email) return false;
  const list = (process.env.UNLIMITED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}
