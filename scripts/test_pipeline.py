"""Independent check: recompute headline numbers straight from the raw workbook (different code path
from myntra_build.py) and compare with public/data/sellers.json. Then exercise the merge rules, old/new header
spellings, and ingest/diff/restore/prune in a temporary copy of the repo.
    python scripts/test_pipeline.py [workbook.xlsx]"""
import json, re, shutil, subprocess, sys, tempfile, warnings
from pathlib import Path
import pandas as pd
warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
xlsx = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data/incoming/latest.xlsx"
fails = []
def check(name, got, want):
    ok = got == want
    print(("PASS" if ok else "FAIL"), name, got, "" if ok else f"(expected {want})")
    if not ok: fails.append(name)

# ---------------- reference numbers from raw (own header detection, own merge via pandas groupby)
ALIASES = {"call disposition (phase 1)": "call disposition"}
def raw_tracker(path):
    raw = pd.read_excel(path, sheet_name="Seller Pool Tracker", header=None)
    hi = next(i for i in range(25) if any(str(c).split("\n")[0].strip().lower() == "netscribes seller id" for c in raw.iloc[i]))
    cols, seen = [], {}
    for c in raw.iloc[hi]:
        n = re.sub(r"\s+", " ", str(c).split("\n")[0].strip().lower())
        n = ALIASES.get(n, n)
        seen[n] = seen.get(n, 0) + 1
        cols.append(n if seen[n] == 1 else f"{n}#{seen[n]}")
    t = raw.iloc[hi + 1:].copy()
    t.columns = cols
    t = t[t["netscribes seller id"].notna() & (t["netscribes seller id"].astype(str).str.strip() != "")].copy()
    return t, hi
t, HDR = raw_tracker(xlsx)
t["id"] = t["netscribes seller id"].astype(str).str.strip()
t["seller"] = t["id"]  # one seller = one Netscribes Seller ID (the workbook's Sort tab)
t["cd"] = pd.to_datetime(t["date of calling"], errors="coerce")
t["disp"] = t["call disposition"].astype(str).str.strip().str.lower().where(t["call disposition"].notna())
INTERESTED = {"interested for onboarding", "onboarding process wip", "seller registration submitted"}
t["att"] = pd.to_numeric(t["attempted"], errors="coerce")
t["_order"] = range(len(t))
t["_neg"] = [-i for i in range(len(t))]
# latest Date of calling wins, top-most row on the same date, blanks filled from earlier rows
#   ==  groupby().last() after a stable sort by (date, -sheet order) (no date = oldest)
#   on the latest date: top-most row, unless it is a "yes" and a same-day row is further along (Registration > WIP > Interested)
PR = {"interested for onboarding": 1, "onboarding process wip": 2, "seller registration submitted": 3}
t["_rank"] = t["disp"].map(PR).fillna(0)
t["_win"] = False
for _, grp in t[t["cd"].eq(t.groupby("seller")["cd"].transform("max"))].groupby("seller"):
    top = grp.loc[grp["_order"].idxmin()]
    win = grp.sort_values(["_rank", "_neg"]).index[-1] if top["_rank"] > 0 else top.name
    t.at[win, "_win"] = True
srt = t.sort_values(["_win", "cd", "_neg"], na_position="first", kind="stable")
g = srt.groupby("seller", sort=False)
m = g.last()
m["att_max"] = g["att"].max()
m["idate_min"] = pd.to_datetime(g["interested date"].min(), errors="coerce")
m["interested"] = m["disp"].isin(INTERESTED) | m["idate_min"].notna()  # the LATEST call decides (or a dated milestone)
rows = json.loads((ROOT / "public/data/sellers.json").read_text(encoding="utf-8"))["rows"]
meta = json.loads((ROOT / "public/data/meta.json").read_text(encoding="utf-8"))
by_key = {r["key"]: r for r in rows}
# The pipeline also takes an Interested Date from Sheet8 when the tracker's is blank. Such sellers must have no
# tracker interest and no tracker Interested Date; they are added to the reference so the rest still compares exactly.
from_sheet8 = [k for k in m.index if k in by_key and by_key[k].get("interested") and not m.at[k, "interested"]]
check("interest not in tracker comes from Sheet8 only", all(by_key[k].get("interestedDate") and pd.isna(m.at[k, "interested date"]) for k in from_sheet8) and (not from_sheet8 or meta["counts"]["masterRows"] > 0), True)
m.loc[from_sheet8, "interested"] = True
conn = m["connectivity status"].astype(str).str.strip().str.lower().where(m["connectivity status"].notna())
disp = m["disp"]
ref = {
    "rows": len(m),
    "connected": int(conn.eq("connected").sum()),
    "rnr_conn": int(conn.str.startswith("rnr").fillna(False).sum()),
    "unreach_conn": int(conn.str.startswith("not reachable").fillna(False).sum()),
    "interested": int(m["interested"].sum()),
    "not_interested": int((disp.eq("not interested") & ~m["interested"]).sum()),
    "callbacks": int((disp.eq("call back requested") & ~m["interested"]).sum()),
    "sam": int((disp.eq("interested for sam service") & ~m["interested"]).sum()),
    "registered": int(m["registration date"].notna().sum()),
    "attempts_sum": int(m["att_max"].fillna(0).sum()),
    "level_hot": int(m["interested level"].astype(str).str.strip().str.lower().eq("hot").sum()),
    "comp_catalog": int(pd.to_numeric(m["competitor catalog size(option count)" if "competitor catalog size(option count)" in m else "competitor catalog size (option count)"], errors="coerce").notna().sum()),
}
top_day = m["cd"].dt.strftime("%Y-%m-%d").value_counts().index[0]
ref["calls_top_day"] = int((m["cd"].dt.strftime("%Y-%m-%d") == top_day).sum())

got = {
    "rows": len(rows),
    "connected": sum(r.get("connectivity") == "Connected" for r in rows),
    "rnr_conn": sum(r.get("connectivity") == "RNR (No Response)" for r in rows),
    "unreach_conn": sum(r.get("connectivity") == "Not Reachable / Switched Off" for r in rows),
    "interested": sum(bool(r.get("interested")) for r in rows),
    "not_interested": sum(r.get("disposition") == "Not Interested" for r in rows),
    "callbacks": sum(r.get("disposition") == "Call Back Requested" for r in rows),
    "sam": sum(r.get("disposition") == "Interested (SAM service)" for r in rows),
    "registered": sum(bool(r.get("regDate")) for r in rows),
    "attempts_sum": sum(r.get("attempts") or 0 for r in rows),
    "level_hot": sum(r.get("level") == "Hot" for r in rows),
    "comp_catalog": sum(r.get("compCatalog") is not None for r in rows),
    "calls_top_day": sum(r.get("callDate") == top_day for r in rows),
}
# registration / competitor size: pipeline also takes calendar/Sheet8 values when the tracker is blank, so only >= tracker
for k in ref:
    if k in ("registered", "comp_catalog"):
        print(("PASS" if got[k] >= ref[k] else "FAIL"), f"{k} (>= tracker)", got[k], ref[k])
        if got[k] < ref[k]: fails.append(k)
    else:
        check(k, got[k], ref[k])
check("unique keys", len({r["key"] for r in rows}), len(rows))
check("key = Seller ID", sum(r["key"] != r["id"] for r in rows), 0)
check("sellers = unique Seller IDs", len(rows), t["id"].nunique())
check("meta sellers = rows", meta["counts"].get("sellers"), len(rows))
check("meta trackerRows = raw rows", meta["counts"]["trackerRows"], len(t))
check("no PII in sellers.json", any(k in r for r in rows for k in ("email", "phone", "altPhone")), False)
multi = m.index[g.size() > 1]
bad_idate = [k for k in multi if pd.notna(m.at[k, "idate_min"]) and by_key[k].get("interestedDate") != m.at[k, "idate_min"].strftime("%Y-%m-%d")]
check("merged sellers keep the earliest Interested Date", len(bad_idate), 0)
check("merged sellers: mergedRows recorded", sum(1 for k in multi if by_key[k].get("mergedRows") == int(g.size()[k])), len(multi))

# ---------------- merge rules on synthetic rows
from myntra_build import merge_tracker_rows, merge_calendar_rows, same_brand_score
from collections import Counter
mt = merge_tracker_rows([
    (0, {"id": "1", "brand": "Acme", "callDate": "2026-11-20", "attempts": 3, "agentRemark": "first", "connectivity": "RNR", "interestedDate": "2026-11-21"}),
    (1, {"id": "1", "brand": "Acme", "callDate": "2026-11-25", "attempts": 1, "agentRemark": None, "connectivity": "Connected", "interestedDate": "2026-11-26"}),
    (2, {"id": "1", "brand": "ACME", "callDate": None, "attempts": None, "agentRemark": "undated", "connectivity": None}),
])
check("tracker merge: latest call date wins", (mt["callDate"], mt["connectivity"]), ("2026-11-25", "Connected"))
check("tracker merge: blanks filled from earlier rows", mt["agentRemark"], "first")
check("tracker merge: attempts = max, earliest interested date", (mt["attempts"], mt["interestedDate"]), (3, "2026-11-21"))
tie = merge_tracker_rows([
    (4, {"id": "2", "brand": "Beta", "callDate": "2026-12-15", "disposition": "Interested for Onboarding"}),
    (9, {"id": "2", "brand": "Beta", "callDate": "2026-12-15", "disposition": "RNR (Ring No Response)"}),
    (1, {"id": "2", "brand": "Beta", "callDate": "2026-12-10", "disposition": "Not Interested"}),
])
check("tracker merge: same latest date -> top-most row wins (Sort tab rule)", tie["disposition"], "Interested for Onboarding")
tie2 = merge_tracker_rows([
    (3, {"id": "3", "brand": "Gamma", "callDate": "2026-12-15", "disposition": "Interested for Onboarding"}),
    (8, {"id": "3", "brand": "Gamma", "callDate": "2026-12-15", "disposition": "Seller Registration Submitted"}),
    (9, {"id": "3", "brand": "Gamma", "callDate": "2026-12-15", "disposition": "RNR (Ring No Response)"}),
])
check("tracker merge: same day, a further-along 'yes' beats the top-most 'yes'", tie2["disposition"], "Seller Registration Submitted")
tie3 = merge_tracker_rows([
    (3, {"id": "4", "brand": "Delta", "callDate": "2026-12-15", "disposition": "Not Interested"}),
    (8, {"id": "4", "brand": "Delta", "callDate": "2026-12-15", "disposition": "Interested for Onboarding"}),
])
check("tracker merge: same day, a 'yes' does not override a top-most 'no'", tie3["disposition"], "Not Interested")
mc = merge_calendar_rows([
    (0, {"scp": "Pending", "regDate": "2026-11-28", "meetingDate": "2026-11-22", "meetingTime": "10:00", "calStatus": "RNR"}),
    (1, {"scp": "Done", "regDate": "2026-11-25", "meetingDate": None, "calStatus": None}),
    (2, {"scp": "No", "regDate": None, "meetingDate": "2026-11-27", "meetingTime": "15:30", "calStatus": "Meeting Scheduled"}),
], Counter())
check("calendar merge: SCP most advanced", mc["scp"], "Done")
check("calendar merge: earliest registration, latest meeting (+its time)", (mc["regDate"], mc["meetingDate"], mc["meetingTime"]), ("2026-11-25", "2026-11-27", "15:30"))
check("calendar merge: other fields latest non-blank", mc["calStatus"], "Meeting Scheduled")
check("brand matching kept (exact / contains / typo / none)", [same_brand_score("Acme Co", "acmeco"), same_brand_score("Jackets", "Jackets India"), same_brand_score("Jacke", "Jack"), same_brand_score("Acme", "Zeta")], [3, 2, 1, 0])

# ---------------- workspace copy
tmp = Path(tempfile.mkdtemp())
for d in ("scripts", "src/lib", "data/incoming", "data/versions", "public/data/diffs"):
    (tmp / d).mkdir(parents=True, exist_ok=True)
for f in ("myntra_build.py", "pipeline.py"): shutil.copy(ROOT / "scripts" / f, tmp / "scripts" / f)
shutil.copy(ROOT / "src/lib/schema.json", tmp / "src/lib/schema.json")
import openpyxl

# ---------------- old and new header spellings give the same data (old versions must still restore)
from myntra_build import build
OLD = {"call disposition (phase 1)": "Call Disposition", "competitor catalog size (option count)": "Competitor Catalog Size(Option Count)",
       "competitor inventory (per option)": "Competitor Inventory(Per Option)"}
NEW = {"call disposition": "Call Disposition (Phase 1)", "competitor catalog size(option count)": "Competitor Catalog Size (Option Count)",
       "competitor inventory(per option)": "Competitor Inventory (Per Option)"}
wb = openpyxl.load_workbook(xlsx)
ws = wb["Seller Pool Tracker"]
renamed = 0
for c in ws[HDR + 1]:
    n = re.sub(r"\s+", " ", str(c.value or "").split("\n")[0].strip().lower())
    for src, dst in (OLD | NEW).items():
        if n == src:
            c.value = dst; renamed += 1
wb.save(tmp / "swapped.xlsx")
a, b = build(xlsx), build(tmp / "swapped.xlsx")
check(f"header spelling swapped ({renamed} cols): same rows", a["rows"] == b["rows"], True)
(tmp / "swapped.xlsx").unlink()

# ---------------- versioning scenario
shutil.copy(xlsx, tmp / "data/incoming/latest.xlsx")
def run(cmd, **env):
    import os
    e = dict(os.environ, REPO_ROOT=str(tmp), **env)
    return subprocess.run([sys.executable, "-I", str(tmp / "scripts/pipeline.py"), cmd], env=e, capture_output=True, text=True)
(tmp / "data/incoming/meta.json").write_text(json.dumps({"uploader": "a@x", "filename": "w1.xlsx", "note": "first"}))
print(run("ingest").stdout.strip())
# week 2: edit one seller's disposition + agent remark, add a registration date, drop a seller.
# Only sellers with a single tracker row are touched, so the merge cannot hide the edit.
singles = t.groupby("seller")["_order"].transform("size").eq(1)
excel_rows = [HDR + 2 + o for o in t.loc[singles, "_order"].tolist()]  # 1-based sheet row of each single-row seller
r_edit, r_reg, r_del = excel_rows[5], excel_rows[6], excel_rows[15]
wb = openpyxl.load_workbook(xlsx)
ws = wb["Seller Pool Tracker"]
hdr = {}
for c in ws[HDR + 1]:
    if c.value:
        n = re.sub(r"\s+", " ", str(c.value).split("\n")[0].strip().lower())
        hdr.setdefault(ALIASES.get(n, n), c.column)
ws.cell(r_edit, hdr["agent remark"]).value = "EDITED REMARK"
ws.cell(r_edit, hdr["call disposition"]).value = "Not Interested"
ws.cell(r_reg, hdr["registration date"]).value = pd.Timestamp("2026-11-27")
ws.delete_rows(r_del)
wb.save(tmp / "data/incoming/latest.xlsx")
(tmp / "data/incoming/meta.json").write_text(json.dumps({"uploader": "a@x", "filename": "w2.xlsx", "note": "second"}))
print(run("ingest").stdout.strip())
d = json.loads((tmp / "public/data/diffs/v0002.json").read_text())
s = d["summary"]
print("diff summary", {k: s[k] for k in ("added", "removed", "changed", "cells")}, list(s["fields"])[:6])
check("diff removed=1", s["removed"], 1)
check("diff changed>=2", s["changed"] >= 2, True)
check("diff keys are Seller IDs", all(r["key"] == r["id"] for r in d["rows"]), True)
mf = json.loads((tmp / "public/data/versions.json").read_text())
check("active=v0002", mf["activeId"], "v0002")
(tmp / "data/incoming/restore.json").write_text(json.dumps({"version": "v0001", "requestedBy": "a@x"}))
print(run("restore").stdout.strip())
mf = json.loads((tmp / "public/data/versions.json").read_text())
check("restore -> v0003 active", (mf["activeId"], mf["versions"][0]["type"], mf["versions"][0]["restoredFrom"]), ("v0003", "restore", "v0001"))
check("restore returns v0001 data", len(json.loads((tmp / "public/data/sellers.json").read_text())["rows"]), len(rows))
# retention: age v0001 and v0002 beyond 90 days (v0001 file is still referenced by active restore v0003)
for v in mf["versions"]:
    if v["id"] in ("v0001", "v0002"): v["ts"] = "2026-01-01T00:00:00Z"
(tmp / "public/data/versions.json").write_text(json.dumps(mf))
print(run("prune").stdout.strip())
mf = json.loads((tmp / "public/data/versions.json").read_text())
check("retention drops old, keeps active", [v["id"] for v in mf["versions"]], ["v0003"])
print("files kept:", sorted(p.name for p in (tmp / "data/versions").iterdir()))
# bad workbook is rejected, state untouched
wb = openpyxl.Workbook(); wb.active.title = "Nope"; wb.save(tmp / "data/incoming/latest.xlsx")
r = run("ingest"); print(r.stdout.strip())
check("bad workbook rejected", r.returncode, 1)
shutil.rmtree(tmp)
print("\nALL PASS" if not fails else f"\nFAILED: {fails}")
sys.exit(1 if fails else 0)
