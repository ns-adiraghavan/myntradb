import type { ReactNode } from "react";

export function Card({ title, sub, right, children, className = "" }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || right) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div>{title && <h3>{title}</h3>}{sub && <div className="sub">{sub}</div>}</div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}
export const SectionTitle = ({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) => (
  <div className="section-title"><h2>{title}</h2>{sub && <p>{sub}</p>}<span style={{ marginLeft: "auto" }}>{right}</span></div>
);
export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return <div className="seg" role="group">{options.map((o) => <button key={o.value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>;
}
export const Info = ({ text }: { text: string }) => <span className="info-dot" title={text} aria-label={text}>i</span>;
export const Tag = ({ children, tone }: { children: ReactNode; tone?: "good" | "warn" | "crit" | "blue" }) => <span className={`tag ${tone ?? ""}`}>{children}</span>;
export const Center = ({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) => (
  <div className="center"><div><h3>{title}</h3>{sub && <div style={{ maxWidth: 480 }}>{sub}</div>}{children}</div></div>
);
export const Switch = ({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} className={`sw ${on ? "on" : ""}`} disabled={disabled} onClick={() => onChange(!on)} />
);
export function Empty({ children }: { children: ReactNode }) {
  return <div style={{ padding: "26px 12px", textAlign: "center", color: "var(--ink-3)" }}>{children}</div>;
}
