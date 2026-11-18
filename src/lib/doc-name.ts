// How a document's name is shown: the name first, then (when it matters) the date in brackets,
// "Official Transcript (Jan 2025)". Used by the Folders view and the document page.

type Detail = { label?: string; value?: string };

// Saved names carry their date in different places ("2025-05 Clark County Immunization Report",
// "IRS Wage and Income Transcript 2024", "Financial Aid Summary 2025-26", or none). The tree shows
// every name the same way: the name, then (only when needed, see needsDate) the date after it in
// brackets, "Month Year" when the month is known: "Official Transcript (Jan 2025)" (Helan, 2026-11-17).
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function splitName(name: string, details: Detail[] = []): { name: string; date: string | null } {
  // 1. Date in front: "2025-05 Name" or "2025 Name".
  const front = name.match(/^(\d{4})(?:-(\d{2}))?(?:-\d{2})?\s+(.+)$/);
  const rest = front ? front[3] : name;
  // 2. A year (or school/aid year like 2025-26) at the end: "Transcript 2024". This is the year the
  //    paper is about (tax year, aid year), so it wins over the date in front (when it was printed).
  const end = rest.match(/^(.+?)\s+\(?((?:19|20)\d{2}(?:\s*[-–]\s*(?:\d{4}|\d{2}))?)\)?$/);
  if (end) return { name: end[1], date: end[2].replace(/\s*[-–]\s*/, "-") };
  if (front) {
    const month = front[2] ? MONTHS[Number(front[2]) - 1] : undefined;
    return { name: rest, date: month ? `${month} ${front[1]}` : front[1] };
  }
  // 3. No date in the name: the tax or aid year from the saved details ("Tax period requested: 12-31-2023").
  const yearDetail = details.find((x) => /tax (year|period)|aid year|academic year/i.test(x.label ?? ""));
  const year = yearDetail?.value?.match(/(?:19|20)\d{2}(?!.*(?:19|20)\d{2})/)?.[0];
  return { name, date: year ?? null };
}

// School and tax papers come every year, so they always show their date (Helan, 2026-11-17).
const DATED_AREAS = ["school", "taxes"];
export function alwaysDated(folderPath: string[] | null | undefined) {
  return DATED_AREAS.includes((folderPath?.[0] ?? "").toLowerCase());
}
