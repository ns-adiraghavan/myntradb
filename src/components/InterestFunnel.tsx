// Interested funnel: Interested -> Meeting scheduled / Not scheduled -> outcome / reason, drawn as a tree,
// plus the SCP extension (Final Phase Status after "SCP Submitted") as a stage board that opens below the
// tree when "SCP Submitted" is clicked: one column per stage group (Approval -> Catalogue -> QC -> Live),
// statuses as compact rows. A board stays short however many statuses are filled in, where a deeper tree
// would grow by the sum of every open branch.
// Data: interestFunnel() in src/data/metrics.ts (each set of branches adds up to its parent).
// Branches with no sellers are not drawn. Every number opens its seller list.
import { useState } from "react";
import { useUi } from "./UiContext";
import { Empty } from "./ui";
import { FINAL_BLANK, NOT_YET_SUBMITTED, type FunnelNode } from "../data/metrics";
import { num } from "../lib/format";

type Tone = "root" | "blue" | "good" | "warn" | "crit" | "mute";
const STAGE_NODE = "out:SCP Submitted";

function toneOf(node: FunnelNode, inherited: Tone): Tone {
  if (node.key === "interested") return "root";
  if (node.key === "scheduled") return "blue";
  if (node.key === "notScheduled") return "warn";
  if (node.key.startsWith("out:")) return node.label === "SCP Submitted" ? "good" : node.label === NOT_YET_SUBMITTED ? "mute" : "crit";
  if (/Rejected|Tech Issue/i.test(node.label)) return "crit";
  return inherited;
}

const share = (n: number, of: number) => {
  if (!of) return "";
  const p = (n / of) * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};
const visible = (n: FunnelNode) => n.children.filter((c) => c.sellers.length > 0);
/** Children drawn in the tree (the SCP extension is drawn in the stage board instead). */
const treeKids = (n: FunnelNode) => (n.key === STAGE_NODE ? [] : visible(n));
const hasStages = (n: FunnelNode) => n.key === STAGE_NODE && visible(n).length > 0;

interface Ctx { stagesOpen: boolean; toggleStages: () => void }

function Branch({ node, parent, path, inherited, ctx }: { node: FunnelNode; parent?: FunnelNode; path: string[]; inherited: Tone; ctx: Ctx }) {
  const ui = useUi();
  const tone = toneOf(node, inherited);
  const n = node.sellers.length;
  const pct = parent ? share(n, parent.sellers.length) : "";
  const width = parent && parent.sellers.length ? (n / parent.sellers.length) * 100 : 100;
  const kids = treeKids(node);
  // A long list of end-of-line branches (e.g. the not-scheduled reasons) spreads out to the right as a grid.
  const grid = kids.length >= 4 && kids.every((k) => treeKids(k).length === 0);
  const stages = hasStages(node);
  const title = [...path, node.label].join(" › ");
  const sub = parent ? `${pct} of ${parent.label}` : undefined;
  const openList = () => ui.openDrill(title, node.sellers, sub);
  const desc = `${node.label}: ${n} sellers${sub ? `, ${sub}` : ""}`;
  return (
    <div className="fn-node">
      <div className={`fn-block fn-${tone}${stages ? " fn-exp" : ""}${stages && ctx.stagesOpen ? " open" : ""}`}>
        <button
          type="button"
          className="fn-hit"
          onClick={stages ? ctx.toggleStages : openList}
          aria-expanded={stages ? ctx.stagesOpen : undefined}
          aria-controls={stages ? "fn-stages" : undefined}
          aria-label={`${desc}. ${stages ? (ctx.stagesOpen ? "Hide the final phase status." : "Show the final phase status.") : "Open the seller list."}`}
          title={[desc, node.help, stages ? "Click to see the final phase status below." : "Click to see these sellers."].filter(Boolean).join("\n")}
        />
        <span className="fn-l">{node.label}</span>
        <span className="fn-p">{pct}</span>
        {stages
          ? <button type="button" className="fn-v fn-count" onClick={openList} title="See these sellers" aria-label={`See the ${n} sellers: ${node.label}`}>{num(n)}</button>
          : <span className="fn-v">{num(n)}</span>}
        <span className="fn-bar" aria-hidden="true"><i style={{ width: `${width}%` }} /></span>
        {stages && <span className="fn-chev" aria-hidden="true">›</span>}
      </div>
      {kids.length > 0 && (
        <div className={grid ? "fn-kids fn-grid" : "fn-kids"}>
          {kids.map((k) => <Branch key={k.key} node={k} parent={node} path={node.key === "interested" ? [] : [...path, node.label]} inherited={tone} ctx={ctx} />)}
        </div>
      )}
    </div>
  );
}

/** Final Phase Status of the SCP-submitted sellers: one column per stage group, statuses as rows. */
function StageBoard({ node, path, onClose }: { node: FunnelNode; path: string[]; onClose: () => void }) {
  const ui = useUi();
  const total = node.sellers.length;
  const groups = visible(node);
  const drill = (n: FunnelNode, trail: string[], of: FunnelNode) => ui.openDrill([...trail, n.label].join(" › "), n.sellers, `${share(n.sellers.length, of.sellers.length)} of ${of.label}`);
  return (
    <section className="fn-stages" id="fn-stages" aria-label="Final phase status of SCP-submitted sellers">
      <div className="fn-stages-h">
        <div>
          <b>Final phase status</b>
          <span className="muted"> · {num(total)} SCP-submitted sellers · % of SCP Submitted for each stage, % of the stage for each status</span>
        </div>
        <button type="button" className="btn" onClick={onClose} aria-label="Hide the final phase status">Hide</button>
      </div>
      <div className="fn-cols">
        {groups.map((g) => {
          const rows = visible(g);
          const tone = g.label === FINAL_BLANK ? "mute" : "good";
          return (
            <div key={g.key} className={`fn-col fn-${tone}`}>
              <button type="button" className="fn-col-h" onClick={() => drill(g, [...path, node.label], node)} title={`See the ${g.sellers.length} sellers`}>
                <span className="fn-l">{g.label}</span>
                <span className="fn-p">{share(g.sellers.length, total)}</span>
                <span className="fn-v">{num(g.sellers.length)}</span>
                <span className="fn-bar" aria-hidden="true"><i style={{ width: `${(g.sellers.length / total) * 100}%` }} /></span>
              </button>
              {rows.length > 0 ? (
                <ul className="fn-rows">
                  {rows.map((r) => (
                    <li key={r.key}>
                      <button type="button" className={`fn-row${/Rejected|Tech Issue/i.test(r.label) ? " crit" : ""}`} onClick={() => drill(r, [...path, node.label, g.label], g)} title={`${r.label}: ${r.sellers.length} sellers, ${share(r.sellers.length, g.sellers.length)} of ${g.label}`}>
                        <span className="fn-row-l">{r.label}</span>
                        <span className="fn-row-v">{num(r.sellers.length)}</span>
                        <span className="fn-row-bar" aria-hidden="true"><i style={{ width: `${(r.sellers.length / g.sellers.length) * 100}%` }} /></span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : g.label === FINAL_BLANK ? <p className="fn-col-note">Final Phase Status not filled in yet.</p> : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function find(n: FunnelNode, key: string, path: string[] = []): { node: FunnelNode; path: string[] } | null {
  if (n.key === key) return { node: n, path };
  for (const c of n.children) { const f = find(c, key, n.key === "interested" ? [] : [...path, n.label]); if (f) return f; }
  return null;
}

export default function InterestFunnel({ root }: { root: FunnelNode }) {
  const [stagesOpen, setStagesOpen] = useState(false);
  if (!root.sellers.length) return <Empty>No interested sellers in this period.</Empty>;
  const st = find(root, STAGE_NODE);
  const showBoard = stagesOpen && !!st && hasStages(st.node);
  return (
    <div>
      <div className="fn">
        <Branch node={root} path={[]} inherited="root" ctx={{ stagesOpen: showBoard, toggleStages: () => setStagesOpen((v) => !v) }} />
      </div>
      {showBoard && <StageBoard node={st!.node} path={st!.path} onClose={() => setStagesOpen(false)} />}
    </div>
  );
}
