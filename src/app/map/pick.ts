// Picks the few details worth showing on a board card: dates and deadlines first, then amounts, then names.
export type CardDetail = { label: string; value: string };
type Row = { kind?: string; label?: string; value?: string };

export function pickKeyDetails(details: unknown, n = 3): CardDetail[] {
  const rows = (Array.isArray(details) ? (details as Row[]) : []).filter((r) => r.label && r.value && String(r.value).length <= 40);
  const rank = (k?: string) => (k === "deadline" ? 0 : k === "date" ? 1 : k === "amount" ? 2 : k === "name" ? 3 : 4);
  return [...rows]
    .sort((a, b) => rank(a.kind) - rank(b.kind))
    .slice(0, n)
    .map((r) => ({ label: String(r.label), value: String(r.value) }));
}
