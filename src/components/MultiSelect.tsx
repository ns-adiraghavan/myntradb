import { useEffect, useRef, useState } from "react";

export default function MultiSelect({ label, options, selected, onChange }: { label: string; options: string[]; selected: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div className="ms" ref={ref}>
      <button type="button" className="field" style={{ width: "100%", textAlign: "left", display: "flex", justifyContent: "space-between", gap: 8, background: selected.length ? "#eef5fd" : "#fff" }} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}{selected.length ? ` · ${selected.length}` : ""}</span><span className="muted">▾</span>
      </button>
      {open && (
        <div className="pop">
          {selected.length > 0 && <button className="link" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => onChange([])}>Clear {label.toLowerCase()}</button>}
          {options.map((o) => (
            <label key={o}><input type="checkbox" checked={selected.includes(o)} onChange={() => onChange(selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o])} />{o}</label>
          ))}
          {!options.length && <div className="muted" style={{ padding: 8 }}>No values</div>}
        </div>
      )}
    </div>
  );
}
