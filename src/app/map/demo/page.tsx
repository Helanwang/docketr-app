// /map/demo: the Map board with sample documents, no sign-in, so it can be shown to anyone.
import Link from "next/link";
import { PixelD } from "../../detail";
import { DocMap, type Board, type MapDoc } from "../doc-map";

export const metadata = { title: "Docketr map demo", robots: { index: false, follow: false } };

// A paper-looking picture for each sample document, so the cards show a "file" like real ones do.
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
function paper(title: string, issuer: string) {
  const lines = Array.from({ length: 17 }, (_, i) => `<rect x="44" y="${190 + i * 26}" width="${i % 5 === 4 ? 200 : i % 3 === 2 ? 300 : 392}" height="9" fill="#d9d6c8"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="660" viewBox="0 0 480 660"><rect width="480" height="660" fill="#fff"/><rect x="44" y="40" width="64" height="64" fill="#0b0b0b"/><text x="124" y="66" font-family="Helvetica,Arial" font-size="16" fill="#5d5a52">${esc(issuer)}</text><text x="124" y="98" font-family="Helvetica,Arial" font-weight="700" font-size="27" fill="#0b0b0b">${esc(title)}</text><rect x="44" y="140" width="392" height="2" fill="#0b0b0b"/>${lines}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const doc = (id: string, name: string, issuer: string, folder: string, about: string, details: [string, string][]): MapDoc => ({
  id,
  name,
  about,
  folder,
  mime: "image/svg+xml",
  url: paper(name, issuer),
  details: details.map(([label, value]) => ({ label, value })),
});

const library: MapDoc[] = [
  { id: "leasepdf", name: "Apartment lease (PDF)", about: "The signed lease as a real two-page PDF.", folder: "Home › Apartment", mime: "application/pdf", url: "/demo-lease.pdf", details: [{ label: "Lease ends", value: "Jan 31, 2027" }] },
  doc("lease", "Apartment lease", "Hillside Apartments", "Home › Apartment", "A 12-month lease for a one-bedroom apartment in Berkeley.", [["Lease ends", "Jan 31, 2027"], ["Rent", "$2,400/mo"], ["Landlord", "Hillside Apartments"]]),
  doc("rent", "Rent receipt, October", "Hillside Apartments", "Home › Apartment", "Receipt for October rent, paid by bank transfer.", [["Paid", "Oct 1, 2026"], ["Amount", "$2,400"]]),
  doc("renew", "Lease renewal notice", "Hillside Apartments", "Home › Apartment", "Notice offering a renewal at a higher rent, with a reply deadline.", [["Reply by", "Dec 3, 2026"], ["New rent", "$2,550/mo"]]),
  doc("ins", "Car insurance policy", "Pacific Mutual", "Car › Insurance", "Six-month auto policy covering a 2019 Honda Civic.", [["Renews", "Mar 1, 2027"], ["Premium", "$612"], ["Policy no.", "PM-440912"]]),
  doc("reg", "DMV registration", "California DMV", "Car › Registration", "Annual vehicle registration renewal for the Honda Civic.", [["Expires", "Dec 16, 2026"], ["Fee", "$189"]]),
  doc("rx", "CVS prescription", "CVS Pharmacy", "Health › Prescriptions", "A 90-day prescription refill with two refills left.", [["Expires", "Dec 1, 2026"], ["Refills", "2"]]),
  doc("dent", "Dentist visit", "Bright Smile Dental", "Health › Visits", "Appointment confirmation for a cleaning and checkup.", [["Appointment", "Dec 9, 2026"], ["Time", "10:30 AM"]]),
  doc("w2", "W-2 tax form 2025", "Morgan Stanley", "Money › Taxes", "Wage and tax statement for the 2025 tax year.", [["Tax year", "2025"], ["Wages", "$18,400"]]),
  doc("offer", "Internship offer letter", "Morgan Stanley", "Work › Offers", "An offer for a summer wealth management internship.", [["Start date", "Jun 8, 2026"], ["Pay", "$32/hr"]]),
];

// What the demo opens with, so there is something to look at. The clear icon empties it.
const starter: Board = {
  ids: ["lease", "renew", "rent", "ins", "reg", "n-1", "leasepdf"],
  pos: {
    lease: { x: 60, y: 40 },
    renew: { x: 520, y: 330 },
    rent: { x: 60, y: 520 },
    ins: { x: 1000, y: 40 },
    reg: { x: 1000, y: 520 },
    "n-1": { x: 520, y: 40 },
    leasepdf: { x: 1360, y: 40 },
  },
  edges: [
    { a: "lease", b: "renew", label: "same landlord" },
    { a: "lease", b: "rent", label: "rent paid under this lease" },
    { a: "ins", b: "reg", label: "same car" },
  ],
  notes: { "n-1": "Reply to the renewal notice before Dec 3." },
  view: { x: 40, y: 40, k: 0.62 },
};

export default function MapDemo() {
  return (
    <>
      <Link href="/" className="brand mb-logo" aria-label="Docketr home">
        <PixelD />
        <span className="wordmark">docketr</span>
      </Link>
      <DocMap library={library} storageKey="docketr-whiteboard-demo-v2" starter={starter} noSidebar />
    </>
  );
}
