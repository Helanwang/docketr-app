// Shown on the Documents page until the first document is saved: what to upload first and
// what will happen next, so a new person isn't left with an empty page.

const FIRST = [
  "A lease or sublet",
  "A bill with a due date",
  "A driver license or ID card",
  "An insurance card or policy",
  "A receipt with a warranty",
];

export function FirstRun() {
  return (
    <section className="results">
      <div className="box first-run">
        <span className="box-label">START HERE</span>
        <h2>Upload your first paper</h2>
        <p>Pick one you&apos;d hate to dig for later. Good first ones:</p>
        <ul className="first-list">
          {FIRST.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <ol className="first-steps">
          <li>
            <b>Upload it</b> below. A photo from your phone works.
          </li>
          <li>
            <b>Docketr reads it</b>, names it, files it in a folder, and lists the dates, amounts and deadlines, each with the exact line it came from.
          </li>
          <li>
            <b>Ask a question</b> in the Ask tab, or check Reminders. You&apos;ll get an email before a deadline.
          </li>
        </ol>
        <p className="muted">Only you can see your documents.</p>
      </div>
    </section>
  );
}
