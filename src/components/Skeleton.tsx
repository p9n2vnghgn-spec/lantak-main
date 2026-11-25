/** Placeholder while a page's data loads: the page title in place, soft blocks where cards will land. */
export default function Skeleton({ title }: { title?: string }) {
  return (
    <div className="skel" aria-busy="true" aria-live="polite">
      <div className="head"><div>{title ? <h1>{title}</h1> : <span className="sk sk-h" />}<span className="sk sk-p" /></div></div>
      <div className="sk-row"><span className="sk sk-card" /><span className="sk sk-card" /><span className="sk sk-card" /></div>
      <span className="sk sk-block" />
      <span className="visually-hidden">Memuat…</span>
    </div>
  );
}
