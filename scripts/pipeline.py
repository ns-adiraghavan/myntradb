"""
Myntra dashboard pipeline - run by the GitHub Action (and runnable locally).

    python scripts/pipeline.py ingest [tracker] [at]
                                         # new version from data/incoming/latest.xlsx (Seller Pool Master) and/or
                                         # data/incoming/at.xlsx (AT status bifurcation); the file not named is carried
                                         # over from the active version. No argument = tracker.
    python scripts/pipeline.py restore   # data/incoming/restore.json -> make an old version current again
    python scripts/pipeline.py rebuild   # regenerate outputs from the active version
                                         #   (the Action runs this when myntra_build.py / pipeline.py /
                                         #   schema.json change, or on "Run workflow" - re-uploading an
                                         #   identical workbook changes nothing on GitHub, so it would not)
    python scripts/pipeline.py prune     # apply the retention window

Inputs : data/incoming/latest.xlsx, data/incoming/at.xlsx, data/incoming/meta.json, data/incoming/restore.json
Store  : data/versions/vNNNN_<stamp>.xlsx (+ vNNNN_<stamp>_at.xlsx)   (private repo - holds the raw workbooks)
         A version is a PAIR: the master workbook (`file`) + the AT file (`atFile`, optional). Both are rebuilt together.
Outputs: public/data/{sellers,pii,dq,meta,versions}.json  and  public/data/diffs/<version>.json
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from myntra_build import ROW_FIELDS, WorkbookError, build  # noqa: E402

ROOT = Path(os.environ.get("REPO_ROOT", Path(__file__).resolve().parent.parent))
INCOMING = ROOT / "data/incoming"
VERSIONS = ROOT / "data/versions"
OUT = ROOT / "public/data"
DIFFS = OUT / "diffs"
RETENTION_DAYS = int(os.environ.get("RETENTION_DAYS", "90"))
MAX_DIFF_ROWS = 1500

LABELS = {
    "brand": "Brand name", "sellerName": "Seller name", "agent": "Allocated agent", "callDate": "Date of calling",
    "attempts": "Attempts", "mode": "Mode of calling", "connectivity": "Connectivity status",
    "disposition": "Call disposition", "dispositionLogged": "Call disposition", "interested": "Interested",
    "level": "Interested level", "niReason": "Not-interested reason", "existing": "Existing on Myntra",
    "leadType": "Lead type", "agentRemark": "Agent remark", "category": "Category", "competitor": "Competitor platform",
    "compBrand": "Brand on competitor", "compLink": "Competitor link", "compCatalog": "Competitor catalogue size",
    "compInventory": "Competitor inventory", "myntraInventory": "Myntra inventory", "margin": "Margin",
    "priceBracket": "Listing price bracket", "asp": "ASP (price range)", "atBucket": "AT bucket", "commission": "Commission %", "stage": "Current stage", "priority": "Priority",
    "remarks": "Remarks", "interestedDate": "Interested date", "regDate": "Registration date",
    "activationDate": "Account activation date", "uploadDate": "Catalogue upload date", "goLiveDate": "Catalogue go-live date",
    "liveOptions": "Live options", "meetingDate": "Meeting date", "meetingTime": "Meeting time", "meetLink": "Google Meet",
    "scp": "SCP submission", "calConnectivity": "Calendar connectivity", "calRemark": "Calendar remark", "id": "Seller ID",
    "meetingStatus": "Meeting schedule status", "trackerMeetingDate": "Meeting date (tracker)",
    "phase2": "Seller status after meeting (Phase 2)", "finalStatus": "Final phase status", "calStatus": "Calendar status",
    "iris": "IRIS Done", "group": "Lead group", "attempted": "Attempted", "atStatus": "AT file status",
    "clientName": "Seller name in client data", "meeshoWidth": "Meesho catalogue width",
}
# derived fields are not diffed; the logged value is
SKIP_DIFF = {"key", "flags", "stageSource", "id", "disposition", "interested", "calRows", "mergedRows",
             "dispositionSource", "niReasonSource", "ats"}


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    h.update(p.read_bytes())
    return h.hexdigest()


def write_json(p: Path, obj) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def read_json(p: Path, default):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def load_manifest() -> dict:
    return read_json(OUT / "versions.json", {"activeId": None, "retentionDays": RETENTION_DAYS, "versions": []})


def idnum(i: str) -> int:
    try:
        return int(str(i).rsplit("_", 1)[1])
    except Exception:
        return 0


# --------------------------------------------------------------------------- diff

def make_diff(prev: dict | None, new: dict, vid: str, vs: str | None) -> dict:
    new_rows = {r["key"]: r for r in new["rows"]}
    if prev is None:
        return {"id": vid, "vs": None, "summary": {"added": len(new_rows), "removed": 0, "changed": 0, "cells": 0, "unchanged": 0, "fields": {}},
                "rows": [], "truncated": False}
    old_rows = {r["key"]: r for r in prev["rows"]}
    rows, fields = [], {}
    cells = changed = unchanged = 0
    for k, n in new_rows.items():
        o = old_rows.get(k)
        if o is None:
            rows.append({"kind": "added", "key": k, "id": n["id"], "brand": n.get("brand"),
                         "info": {"Date of calling": n.get("callDate"), "Agent": n.get("agent"), "Disposition": n.get("disposition")}})
            continue
        ch = []
        for f in ROW_FIELDS:
            if f in SKIP_DIFF:
                continue
            if o.get(f) != n.get(f):
                ch.append({"f": LABELS.get(f, f), "o": o.get(f), "n": n.get(f)})
                fields[LABELS.get(f, f)] = fields.get(LABELS.get(f, f), 0) + 1
        if prev["pii"].get(k) != new["pii"].get(k):
            ch.append({"f": "Contact details", "o": "(hidden)", "n": "(updated)"})
            fields["Contact details"] = fields.get("Contact details", 0) + 1
        if ch:
            changed += 1
            cells += len(ch)
            rows.append({"kind": "changed", "key": k, "id": n["id"], "brand": n.get("brand"), "changes": ch})
        else:
            unchanged += 1
    removed = 0
    for k, o in old_rows.items():
        if k not in new_rows:
            removed += 1
            rows.append({"kind": "removed", "key": k, "id": o["id"], "brand": o.get("brand"),
                         "info": {"Date of calling": o.get("callDate"), "Agent": o.get("agent"), "Disposition": o.get("disposition")}})
    order = {"changed": 0, "added": 1, "removed": 2}
    rows.sort(key=lambda r: (order[r["kind"]], idnum(r["id"])))
    added = sum(1 for r in rows if r["kind"] == "added")
    return {"id": vid, "vs": vs,
            "summary": {"added": added, "removed": removed, "changed": changed, "cells": cells, "unchanged": unchanged,
                        "fields": dict(sorted(fields.items(), key=lambda x: -x[1]))},
            "rows": rows[:MAX_DIFF_ROWS], "truncated": len(rows) > MAX_DIFF_ROWS}


# --------------------------------------------------------------------------- outputs

def write_outputs(res: dict, v: dict) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    write_json(OUT / "sellers.json", {"rows": res["rows"]})
    write_json(OUT / "pii.json", res["pii"])
    write_json(OUT / "dq.json", {"versionId": v["id"], "issues": res["dq"]})
    meta = dict(res["meta"])
    meta.update({"versionId": v["id"], "generatedAt": now_iso(), "sourceFile": v["filename"], "atSourceFile": v.get("atFilename"),
                 "uploadedBy": v.get("uploader"), "schema": 1})
    write_json(OUT / "meta.json", meta)


def build_version(v: dict) -> dict:
    """Build the dataset of a version entry: its master workbook + its AT file (when it has one)."""
    at = v.get("atFile")
    return build(ROOT / v["file"], ROOT / at if at and (ROOT / at).exists() else None)


def prune(m: dict) -> list[str]:
    cutoff = (datetime.now(timezone.utc) - timedelta(days=RETENTION_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    newest = m["versions"][0]["id"] if m["versions"] else None
    drop = [v for v in m["versions"] if v["ts"] < cutoff and v["id"] not in (m["activeId"], newest)]
    keep = [v for v in m["versions"] if v not in drop]
    m["versions"] = keep
    live_files = {f for v in keep for f in (v["file"], v.get("atFile")) if f}  # a file may be shared by several versions
    for v in drop:
        (DIFFS / f'{v["id"]}.json').unlink(missing_ok=True)
        for f in (v["file"], v.get("atFile")):
            if f and f not in live_files:
                (ROOT / f).unlink(missing_ok=True)
    return [v["id"] for v in drop]


def next_id(m: dict) -> str:
    n = max([int(v["id"][1:]) for v in m["versions"]] or [0]) + 1
    return f"v{n:04d}"


def summarise(res: dict) -> dict:
    return {"rows": len(res["rows"]), "interested": res["meta"]["counts"]["interested"], "dateRange": res["meta"]["callDateRange"]}


# --------------------------------------------------------------------------- commands

AT_KEYS = ("atFile", "atSha256", "atFilename", "atSize")


def cmd_ingest(parts: list[str] | None = None) -> int:
    parts = set(parts or ["tracker"])
    xlsx, at_xlsx = INCOMING / "latest.xlsx", INCOMING / "at.xlsx"
    new_tracker = "tracker" in parts and xlsx.exists()
    new_at = "at" in parts and at_xlsx.exists()
    if not (new_tracker or new_at):
        print("No new workbook in data/incoming - nothing to ingest.")
        return 0
    meta_in = read_json(INCOMING / "meta.json", {})
    m = load_manifest()
    active = next((v for v in m["versions"] if v["id"] == m["activeId"]), None)
    if not new_tracker and not active:
        print("::error::Upload the Seller Pool Master workbook first: the AT file is added to an existing version.")
        return 1
    t_digest = sha256(xlsx) if new_tracker else active["sha256"]
    a_digest = sha256(at_xlsx) if new_at else (active or {}).get("atSha256")
    if active and active["sha256"] == t_digest and active.get("atSha256") == a_digest:
        print("Uploaded file(s) identical to the active version - no new version created.")
        return 0
    try:
        new = build(xlsx if new_tracker else ROOT / active["file"],
                    at_xlsx if new_at else (ROOT / active["atFile"] if active and active.get("atFile") else None))
    except WorkbookError as e:
        print(f"::error::{e}")
        return 1
    prev = build_version(active) if active and (ROOT / active["file"]).exists() else None
    vid = next_id(m)
    ts = now_iso()
    stamp = f"{vid}_{ts[:10].replace('-', '')}-{ts[11:16].replace(':', '')}"
    VERSIONS.mkdir(parents=True, exist_ok=True)
    if new_tracker:
        rel = f"data/versions/{stamp}.xlsx"
        shutil.copyfile(xlsx, ROOT / rel)
        tracker_part = {"filename": meta_in.get("filename") or "upload.xlsx", "file": rel, "sha256": t_digest, "size": xlsx.stat().st_size}
    else:
        tracker_part = {k: active[k] for k in ("filename", "file", "sha256", "size")}
    if new_at:
        arel = f"data/versions/{stamp}_at.xlsx"
        shutil.copyfile(at_xlsx, ROOT / arel)
        at_part = {"atFile": arel, "atSha256": a_digest, "atFilename": meta_in.get("atFilename") or "at.xlsx", "atSize": at_xlsx.stat().st_size}
    else:
        at_part = {k: active[k] for k in AT_KEYS if active and active.get(k)}
    diff = make_diff(prev, new, vid, active["id"] if active else None)
    write_json(DIFFS / f"{vid}.json", diff)
    entry = {"id": vid, "type": "upload", "ts": ts, "uploader": meta_in.get("uploader"), "note": meta_in.get("note") or "",
             "uploaded": sorted(p for p, ok in (("tracker", new_tracker), ("at", new_at)) if ok),
             **tracker_part, **at_part,
             **summarise(new), "diff": {k: diff["summary"][k] for k in ("added", "removed", "changed", "cells")}}
    m["versions"].insert(0, entry)
    m["activeId"] = vid
    dropped = prune(m)
    write_json(OUT / "versions.json", m)
    write_outputs(new, entry)
    print(f"Ingested {vid} ({'+'.join(entry['uploaded'])}): {entry['rows']} rows | +{diff['summary']['added']} ~{diff['summary']['changed']} -{diff['summary']['removed']} | pruned {dropped}")
    return 0


def cmd_restore() -> int:
    rp = INCOMING / "restore.json"
    req = read_json(rp, None)
    if not req:
        print("No restore request.")
        return 0
    m = load_manifest()
    target = next((v for v in m["versions"] if v["id"] == req.get("version")), None)
    if not target:
        print(f"::error::Version {req.get('version')} not found (it may be older than the {RETENTION_DAYS}-day retention window).")
        return 1
    active = next((v for v in m["versions"] if v["id"] == m["activeId"]), None)
    if active and active["sha256"] == target["sha256"] and active.get("atSha256") == target.get("atSha256"):
        print("That version is already current.")
        rp.unlink(missing_ok=True)
        return 0
    new = build_version(target)
    prev = build_version(active) if active else None
    vid = next_id(m)
    diff = make_diff(prev, new, vid, active["id"] if active else None)
    write_json(DIFFS / f"{vid}.json", diff)
    entry = {"id": vid, "type": "restore", "restoredFrom": target["id"], "ts": now_iso(), "uploader": req.get("requestedBy"),
             "filename": target["filename"], "note": f'Restored {target["id"]}', "file": target["file"], "sha256": target["sha256"],
             "size": target["size"], **{k: target[k] for k in AT_KEYS if target.get(k)},
             **summarise(new), "diff": {k: diff["summary"][k] for k in ("added", "removed", "changed", "cells")}}
    m["versions"].insert(0, entry)
    m["activeId"] = vid
    prune(m)
    write_json(OUT / "versions.json", m)
    write_outputs(new, entry)
    rp.unlink(missing_ok=True)
    print(f"Restored {target['id']} as {vid}")
    return 0


def cmd_rebuild() -> int:
    m = load_manifest()
    active = next((v for v in m["versions"] if v["id"] == m["activeId"]), None)
    if not active:
        print("No active version.")
        return 0
    write_outputs(build_version(active), active)
    print(f"Rebuilt outputs from {active['id']}")
    return 0


def cmd_prune() -> int:
    m = load_manifest()
    dropped = prune(m)
    write_json(OUT / "versions.json", m)
    print(f"Pruned {dropped}")
    return 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    fn = {"ingest": cmd_ingest, "restore": cmd_restore, "rebuild": cmd_rebuild, "prune": cmd_prune}.get(cmd)
    if not fn:
        print(__doc__)
        sys.exit(2)
    sys.exit(fn(sys.argv[2:]) if cmd == "ingest" else fn())
