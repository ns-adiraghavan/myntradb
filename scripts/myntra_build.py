"""
Myntra x Netscribes - Seller Pool dashboard: workbook -> clean, joined seller rows.
Pushing a change to this file (or pipeline.py / schema.json) makes the refresh Action rebuild the live data from the
active version, so new rules show on the dashboard without re-uploading the workbook.

Pure functions, no file output. `pipeline.py` writes the JSON and handles versions.

Rules (see docs/BUILD_PLAN.md):
  * One row per seller = Netscribes Seller ID + brand (slug). Repeated tracker rows of a seller are merged:
    latest Date of calling wins, blanks filled from earlier rows, attempts = max, interested if any row is,
    earliest Interested Date. Key stays "<id>|<brand slug>".
  * Interested Calendar + Sheet8 rows are joined on Seller ID and brand-matched (exact / contains / small typo);
    several calendar rows of one seller are merged (see merge_calendar_rows).
    Tracker wins on overlaps; the other sheets only fill blanks. Conflicts are reported.
  * Nothing is fabricated: missing stays missing.  KPIs are NOT computed here - the browser
    computes every KPI from these rows (src/data/metrics.ts).
"""
from __future__ import annotations

from difflib import SequenceMatcher
import json
import math
import re
from collections import Counter, defaultdict
from datetime import date, datetime, time
from pathlib import Path

import pandas as pd

SCHEMA = json.loads((Path(__file__).resolve().parent.parent / "src/lib/schema.json").read_text(encoding="utf-8"))

# --------------------------------------------------------------------------- helpers

def norm_header(h) -> str:
    s = str(h).replace("\xa0", " ")
    s = s.split("\n")[0].lower()
    return re.sub(r"\s+", " ", s).strip()


def slug(s) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def blank(v) -> bool:
    if v is None:
        return True
    if isinstance(v, float) and math.isnan(v):
        return True
    if v is pd.NaT:
        return True
    if isinstance(v, str) and v.strip() == "":
        return True
    return False


def clean_str(v):
    if blank(v):
        return None
    if isinstance(v, (datetime, date, pd.Timestamp)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = re.sub(r"\s+", " ", str(v).replace("\xa0", " ")).strip()
    return s or None


def to_date(v):
    if blank(v):
        return None, False
    try:
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            d = pd.to_datetime(v, unit="D", origin="1899-12-30")
        else:
            d = pd.to_datetime(v, errors="raise", dayfirst=True)
        return d.strftime("%Y-%m-%d"), False
    except Exception:
        return None, True


def to_num(v):
    if blank(v):
        return None, False
    try:
        f = float(str(v).replace(",", "").strip())
        return (int(f) if f.is_integer() else round(f, 2)), False
    except Exception:
        return None, True


def to_time(v):
    if blank(v):
        return None
    if isinstance(v, (time, datetime, pd.Timestamp)):
        return v.strftime("%H:%M")
    return clean_str(v)


# --------------------------------------------------------------------------- canonical value maps

def _canon(mapping: dict, v, unmapped: Counter, field: str):
    s = clean_str(v)
    if s is None:
        return None
    k = slug(s)
    for pat, label in mapping.items():
        if k == pat or (pat.endswith("*") and k.startswith(pat[:-1])):
            return label
    unmapped[(field, s)] += 1
    return s


CONNECTIVITY = {"connected": "Connected", "rnr*": "RNR (No Response)", "notreachable*": "Not Reachable / Switched Off"}
DISPOSITION = {
    "rnr*": "RNR (No Response)",
    "callbackrequested": "Call Back Requested",
    "notinterested": "Not Interested",
    "callpickeddisconnected": "Picked & Disconnected",
    "notreachable*": "Not Reachable / Switched Off",
    "interestedforonboarding": "Interested for Onboarding",
    "onboardingprocesswip": "Onboarding Process WIP",
    "sellerregistrationsubmitted": "Seller Registration Submitted",
    "interestedforsamservice": "Interested (SAM service)",
}
# Logged dispositions that mean the seller said yes (the later two are further along than plain interest).
INTERESTED_DISPOSITIONS = {"Interested for Onboarding", "Onboarding Process WIP", "Seller Registration Submitted"}
INTERESTED_SLUGS = {slug(v) for v in INTERESTED_DISPOSITIONS}
# Onboarding progression among those, used to break a tie between two "yes" calls on the same day.
PROGRESS_RANK = {"interestedforonboarding": 1, "onboardingprocesswip": 2, "sellerregistrationsubmitted": 3}
MODE = {"phone": "Phone", "convox": "Convox", "whatsapp": "WhatsApp", "ubona": "UBONA (dialer)"}
LEVEL = {"hot": "Hot", "warm": "Warm", "cold": "Cold"}
EXISTING = {"yes": "Yes", "no": "No", "pending": "Yet to identify"}
NI_REASON = {
    "businessisclosed": "Business closed",
    "nocurrentrequirement": "No current requirement",
    "trademarkcertificatenotavaiable": "Trademark certificate not available",
    "trademarkcertificatenotavailable": "Trademark certificate not available",
    "workinothercategory": "Works in other category",
    "marginissue": "Margin issue",
    "inventoryissue": "Inventory issue",
    "aspisbelow200": "ASP below 200",
    "abusiveseller": "Abusive seller",
    "focusesonofflinebusiness": "Focuses on offline business",
    "languagebarrier*": "Language barrier",
    "brandnumebrisincorrect": "Incorrect brand number", "brandnumberisincorrect": "Incorrect brand number",
    "wrongnumber": "Incorrect brand number",
}
CATEGORY = {
    "womensethnic": "Women's Ethnic", "womensethnicwear": "Women's Ethnic",
    "womenswesternwear": "Women's Western Wear", "womenswestern": "Women's Western Wear",
    "mensethnicwear": "Men's Ethnic Wear", "mensethnic": "Men's Ethnic Wear",
    "menswesternwear": "Men's Western Wear", "menswestern": "Men's Western Wear",
    "jewellery": "Jewellery", "kidswear": "Kids Wear",
    "womensfootwear": "Women's Footwear", "mensfootwear": "Men's Footwear",
    "luggagetravelaccessories": "Luggage, Travel & Accessories",
    "homehomefurnishings": "Home & Home Furnishings", "homefurnishings": "Home & Home Furnishings",
    "womenssportsapparel": "Women's Sports Apparel", "menssportsapparel": "Men's Sports Apparel",
    "beautypersonalcare": "Beauty & Personal Care",
    "mensinnerwear": "Men's Innerwear", "womenslingerieinnerwear": "Women's Lingerie & Innerwear",
    "toys": "Toys", "others": "Others", "other": "Others",
}
STAGES = ["Outreach WIP", "Onboarding WIP", "Awaiting Myntra Approval", "Cataloguing", "Inventory Upload", "Catalogue Go-Live"]
STAGE = {slug(s): s for s in STAGES}
STAGE["cataloguegolive"] = "Catalogue Go-Live"
STAGE["golive"] = "Catalogue Go-Live"
STAGE["awaitingajioapproval"] = "Awaiting Myntra Approval"  # workbook copied from the Ajio template
PRIORITY = {"high": "High", "medium": "Medium", "low": "Low"}
SCP = {"done": "Done", "wip": "WIP", "pending": "Pending", "no": "No"}
SCP_RANK = {"Done": 4, "WIP": 3, "Pending": 2, "No": 1}  # most advanced wins when calendar rows are merged
YES_NO = {"yes": "Yes", "no": "No"}
# Full dropdown strings, taken from the workbook's data validation (Seller Pool Tracker).
PHASE2_VALUES = ["SCP Submitted", "Seller Did Not Join", "Tech Issue while SCP", "Seller Docs Incorrect/Missing"]
PHASE2 = {slug(v): v for v in PHASE2_VALUES}
FINAL_VALUES = [
    "L1 & L2 Approval Pending", "L1 Approved - L2 Approval Pending", "L1 Rejected - Sent Back to Seller",
    "L2 Rejected - Sent Back to Seller", "Not Submitted", "Active", "Catalogue Pending with Seller", "Cataloge WIP",
    "Catalogue Uploaded (Auto-QC WIP)", "Auto-QC Rejected (Rework WIP)", "Catalogue Uploaded (Manual-QC WIP)",
    "Catalogue Tech Issue", "All QCs Passed - System Processing", "Options LIVE on Myntra",
]
FINAL = {slug(v): v for v in FINAL_VALUES}
FINAL.update({  # short forms / spelling variants
    "l1rejected*": "L1 Rejected - Sent Back to Seller", "l2rejected*": "L2 Rejected - Sent Back to Seller",
    "cataloguewip": "Cataloge WIP", "catalogwip": "Cataloge WIP",
    "autoqcwip": "Catalogue Uploaded (Auto-QC WIP)", "catalogueuploadedautoqc*": "Catalogue Uploaded (Auto-QC WIP)",
    "manualqcwip": "Catalogue Uploaded (Manual-QC WIP)", "catalogueuploadedmanualqc*": "Catalogue Uploaded (Manual-QC WIP)",
    "autoqcrejected*": "Auto-QC Rejected (Rework WIP)", "allqcspassed*": "All QCs Passed - System Processing",
    "optionsliveonmyntra*": "Options LIVE on Myntra", "optionsliveonajio*": "Options LIVE on Myntra",
})
OPEN_OUTCOMES = {"Call Back Requested", "RNR (No Response)", "Not Reachable / Switched Off", "Picked & Disconnected"}

# --------------------------------------------------------------------------- reading

class WorkbookError(Exception):
    pass


def _find_sheet(xl: pd.ExcelFile, names):
    lookup = {n.strip().lower(): n for n in xl.sheet_names}
    for n in names:
        if n.lower() in lookup:
            return lookup[n.lower()]
    return None


def _read_table(xl, sheet, spec: dict, id_header: str):
    """Return (rows[dict field->raw], header_row_index, missing_required[list], unknown_headers[list])."""
    raw = xl.parse(sheet, header=None, dtype=object)
    hdr_idx = None
    for i in range(min(25, len(raw))):
        if any(norm_header(c) == id_header for c in raw.iloc[i].tolist() if not blank(c)):
            hdr_idx = i
            break
    if hdr_idx is None:
        raise WorkbookError(f'Sheet "{sheet}": could not find the header row (a column called "{id_header.title()}").')
    alias = {}
    for k, v in spec.items():
        alias[k] = k
        for a in v.get("aliases", []):
            alias[a] = k
    seen = Counter()
    cols = {}
    for j, c in enumerate(raw.iloc[hdr_idx].tolist()):
        if blank(c):
            continue
        n = norm_header(c)
        seen[n] += 1
        key = n if seen[n] == 1 else f"{n}#{seen[n]}"
        key = alias.get(key, key)
        if key in spec and spec[key]["field"] not in cols.values():
            cols[j] = spec[key]["field"]
    missing = [k for k, v in spec.items() if v.get("required") and v["field"] not in cols.values()]
    rows = []
    for i in range(hdr_idx + 1, len(raw)):
        r = raw.iloc[i].tolist()
        rec = {f: r[j] for j, f in cols.items() if j < len(r)}
        rows.append(rec)
    return rows, hdr_idx, missing, cols


def _coerce(rec: dict, spec: dict, issues: list, ctx: str):
    """Apply type coercion declared in the schema; returns a new dict of cleaned values."""
    by_field = {v["field"]: v for v in spec.values()}
    out = {}
    for f, v in rec.items():
        t = by_field.get(f, {}).get("type")
        if t == "date":
            val, bad = to_date(v)
            if bad:
                issues.append((ctx, f, clean_str(v)))
        elif t == "num":
            val, bad = to_num(v)
            if bad:
                issues.append((ctx, f, clean_str(v)))
        elif t == "time":
            val = to_time(v)
        else:
            val = clean_str(v)
        out[f] = val
    return out


def read_workbook(path: str | Path):
    with pd.ExcelFile(path) as xl:  # close the file handle (Windows keeps it locked otherwise)
        return _read_workbook(xl)


def _read_workbook(xl: pd.ExcelFile):
    found = {}
    errors = []
    for key, sh in SCHEMA["sheets"].items():
        name = _find_sheet(xl, sh["names"])
        if name is None and sh["required"]:
            errors.append(f'Missing sheet "{sh["names"][0]}"')
        found[key] = name
    if errors:
        raise WorkbookError("; ".join(errors))
    out = {"sheets": found, "bad_values": [], "unmapped": Counter()}
    for key in ("tracker", "calendar", "master", "pool"):
        if not found.get(key):
            out[key] = []
            continue
        try:
            rows, _, missing, _cols = _read_table(xl, found[key], SCHEMA[key], SCHEMA["sheets"][key].get("idHeader", SCHEMA["idHeader"]))
        except WorkbookError:
            if SCHEMA["sheets"][key]["required"]:
                raise
            out[key] = []  # an optional sheet without a Seller ID header is treated as absent
            continue
        if missing and SCHEMA["sheets"][key]["required"]:
            labels = ", ".join(f'"{m}"' for m in missing)
            raise WorkbookError(f'Sheet "{found[key]}" is missing required column(s): {labels}')
        cleaned = [_coerce(r, SCHEMA[key], out["bad_values"], found[key]) for r in rows]
        out[key] = [r for r in cleaned if r.get("id")]
    return out


# --------------------------------------------------------------------------- build

ROW_FIELDS = [
    "id", "key", "brand", "sellerName", "agent", "callDate", "attempts", "mode", "connectivity",
    "disposition", "dispositionLogged", "interested", "level", "niReason", "existing", "leadType", "agentRemark",
    "category", "competitor", "compBrand", "compLink", "compCatalog", "compInventory", "myntraInventory",
    "margin", "priceBracket", "commission", "stage", "stageSource", "priority", "remarks",
    "interestedDate", "regDate", "activationDate", "uploadDate", "goLiveDate", "liveOptions",
    "meetingDate", "meetingTime", "meetLink", "calConnectivity", "scp", "calRemark", "flags",
    "meetingStatus", "trackerMeetingDate", "phase2", "finalStatus", "calStatus", "calRows", "mergedRows",
]


def same_brand_score(a, b) -> int:
    """Existing brand matching, as a score: 3 exact (slug), 2 one contains the other, 1 small typo, 0 no match."""
    a, b = slug(a or ""), slug(b or "")
    if not (a and b):
        return 0
    if a == b:
        return 3
    if min(len(a), len(b)) >= 5 and (a in b or b in a):
        return 2
    return 1 if SequenceMatcher(None, a, b).ratio() >= 0.85 else 0  # tolerate small typos, e.g. "Jacke" vs "Jack"


def merge_tracker_rows(group):
    """group: [(sheet_index, row)] of one seller (same Seller ID).
    The row with the latest Date of calling wins; on the same date the TOP-most row wins (same rule as the
    workbook's Sort tab: tracker sorted by date, newest first, first match per ID) - except that when that row is
    already a "yes" (Interested / Onboarding WIP / Registration Submitted), a same-day row further along that
    progression wins (e.g. Interested then Seller Registration Submitted on one day -> Registration Submitted).
    Its blanks are filled from older rows (rows without a call date count as oldest).
    Attempts = max; Interested Date = earliest."""
    if len(group) == 1:
        return dict(group[0][1])
    ordered = sorted(group, key=lambda x: (x[1].get("callDate") or "", -x[0]))
    last_day = [x for x in ordered if (x[1].get("callDate") or "") == (ordered[-1][1].get("callDate") or "")]
    top = min(last_day, key=lambda x: x[0])
    win = top
    if slug(top[1].get("disposition") or "") in PROGRESS_RANK:
        win = max(last_day, key=lambda x: (PROGRESS_RANK.get(slug(x[1].get("disposition") or ""), 0), -x[0]))
    ordered = [x for x in ordered if x is not win] + [win]  # the winning call is applied last
    t = {}
    for _, r in ordered:
        for f, v in r.items():
            if v is not None:
                t[f] = v
    atts = [r["attempts"] for _, r in group if r.get("attempts") is not None]
    t["attempts"] = max(atts) if atts else None
    ids = [r["interestedDate"] for _, r in group if r.get("interestedDate")]
    t["interestedDate"] = min(ids) if ids else None
    return t


def merge_calendar_rows(group, unmapped):
    """group: [(sheet_index, row)] of one seller, in sheet order (later row = later entry).
    SCP: most advanced (Done > WIP > Pending > No > blank). Registration Done Date: earliest.
    Meeting Schedule Date: latest (time / Meet link taken from that row when present).
    Every other field: latest non-blank."""
    ordered = sorted(group, key=lambda x: x[0])
    c = {}
    for _, r in ordered:
        for f, v in r.items():
            if v is not None:
                c[f] = v
    scps = [_canon(SCP, r.get("scp"), unmapped, "SCP Submission Status") for _, r in ordered]
    scps = [s for s in scps if s]
    c["scp"] = max(scps, key=lambda s: (SCP_RANK.get(s, 0.5), 0)) if scps else None
    regs = [r["regDate"] for _, r in ordered if r.get("regDate")]
    c["regDate"] = min(regs) if regs else None
    dated = [r for _, r in ordered if r.get("meetingDate")]
    if dated:
        last = max(dated, key=lambda r: r["meetingDate"])  # max keeps the first of equal dates; prefer the later row
        last = [r for r in dated if r["meetingDate"] == last["meetingDate"]][-1]
        c["meetingDate"] = last["meetingDate"]
        for f in ("meetingTime", "meetLink"):
            if last.get(f):
                c[f] = last[f]
    else:
        c["meetingDate"] = None
    return c


def build(path: str | Path) -> dict:
    wb = read_workbook(path)
    unmapped: Counter = wb["unmapped"]
    dq = []  # list of {code, severity, title, detail, count, rows[]}

    def add(code, severity, title, detail, items):
        if items:
            dq.append({"code": code, "severity": severity, "title": title, "detail": detail,
                       "count": len(items), "rows": items[:60]})

    # ---- one record per seller = one Netscribes Seller ID (as the workbook's Sort tab counts them). Every tracker
    # row of that ID is one call; the latest call wins (see merge_tracker_rows) and its brand is the seller's brand.
    groups: dict[str, list] = {}
    for i, r in enumerate(wb["tracker"]):
        groups.setdefault(r["id"], []).append((i, r))
    tracker, merged_tracker = [], []
    brand_names: dict[str, list] = {}
    for k, grp in groups.items():
        t = merge_tracker_rows(grp)
        t["key"] = k
        t["mergedRows"] = len(grp) if len(grp) > 1 else None
        names = {}
        for _, r in grp:
            if r.get("brand"):
                names.setdefault(slug(r["brand"]), r["brand"])
        brand_names[k] = list(names.values())
        # interested on an earlier call but not on the latest one: reported, not counted
        t["earlierInterested"] = next((r.get("callDate") for _, r in sorted(grp, key=lambda x: x[1].get("callDate") or "")
                                       if slug(r.get("disposition") or "") in INTERESTED_SLUGS), None)
        tracker.append(t)
        if len(grp) > 1:
            calls = sorted({r.get("callDate") or "no date" for _, r in grp})
            merged_tracker.append({"key": k, "id": t["id"], "brand": t.get("brand"),
                                   "detail": f'{len(grp)} tracker rows merged (calls: {", ".join(calls)})'})

    id_counts = {t["id"]: len(brand_names[t["key"]]) for t in tracker}  # brand names logged per Seller ID
    tracker_ids = set(id_counts)

    # ---- secondary sheets: a row goes to the seller with the same Seller ID. Rows whose ID is not on the tracker
    # are not used and are reported; a brand name that matches none of the ID's tracker brands is reported too.
    brand_mismatch = []
    def assign(sheet_rows, sheet_label):
        out, used = defaultdict(list), set()
        for ci, c in enumerate(sheet_rows):
            if c["id"] in tracker_ids:
                out[c["id"]].append((ci, c))
                used.add(ci)
                cb = c.get("brand") or c.get("compBrand")
                if cb and not any(same_brand_score(cb, b) for b in brand_names[c["id"]]):
                    brand_mismatch.append({"key": c["id"], "id": c["id"], "brand": cb,
                                           "detail": f'{sheet_label}: "{cb}" | Tracker: {", ".join(brand_names[c["id"]]) or "no brand"}'})
        return out, used

    cal_for, cal_used = assign(wb["calendar"], "Calendar")
    mst_for, mst_used = assign(wb["master"], "Sheet8")
    merged_calendar = []

    rows, pii = [], {}
    earlier_interested = []
    conflicts = defaultdict(list)
    for t in tracker:
        brand = t.get("brand")
        shared = id_counts[t["id"]] > 1
        cal_rows = cal_for.get(t["key"], [])
        cal = merge_calendar_rows(cal_rows, unmapped) if cal_rows else None
        if len(cal_rows) > 1:
            merged_calendar.append({"key": t["key"], "id": t["id"], "brand": brand,
                                    "detail": f'{len(cal_rows)} calendar rows merged (SCP: {cal.get("scp") or "blank"}, meeting: {cal.get("meetingDate") or "none"})'})
        mst_rows = mst_for.get(t["key"], [])
        mst = merge_calendar_rows(mst_rows, Counter()) if mst_rows else None  # Sheet8: latest non-blank per field

        o = {"id": t["id"], "key": t["key"], "brand": brand}
        for f in ("sellerName", "agent", "callDate", "attempts", "agentRemark", "leadType", "commission", "attempts"):
            o[f] = t.get(f)
        o["mode"] = _canon(MODE, t.get("mode"), unmapped, "Mode of calling")
        o["connectivity"] = _canon(CONNECTIVITY, t.get("connectivity"), unmapped, "Connectivity Status")
        logged = _canon(DISPOSITION, t.get("disposition"), unmapped, "Call Disposition")
        o["dispositionLogged"] = logged
        o["level"] = _canon(LEVEL, t.get("level"), unmapped, "Interested Level")
        o["niReason"] = _canon(NI_REASON, t.get("niReason"), unmapped, "Not Interested Reasons")
        o["existing"] = _canon(EXISTING, t.get("existing"), unmapped, "Existing on Myntra")
        o["priority"] = _canon(PRIORITY, t.get("priority"), unmapped, "Priority")

        def merged(field, canon=None):
            """tracker value, else Sheet8 value; report disagreement."""
            tv = t.get(field)
            mv = mst.get(field) if mst else None
            if canon:
                tv = _canon(canon, tv, unmapped, field)
                mv = _canon(canon, mv, unmapped, field)
            if tv is not None and mv is not None and tv != mv:
                conflicts[field].append({"key": t["key"], "id": t["id"], "brand": brand, "detail": f"Tracker: {tv} | Sheet8: {mv}"})
            return tv if tv is not None else mv

        o["category"] = merged("category", CATEGORY)
        o["competitor"] = (lambda v: v.title() if v else None)(merged("competitor"))
        for f in ("compLink", "compCatalog", "compInventory", "myntraInventory", "margin", "liveOptions"):
            o[f] = merged(f)
        o["compBrand"] = merged("compBrand")
        o["priceBracket"] = mst.get("priceBracket") if mst else None
        for f in ("interestedDate", "regDate", "activationDate", "uploadDate", "goLiveDate"):
            if f == "regDate":
                tv = t.get(f)
                cv = cal.get("regDate") if cal else None
                mv = mst.get(f) if mst else None
                if tv and cv and tv != cv:
                    conflicts["regDate"].append({"key": t["key"], "id": t["id"], "brand": brand, "detail": f"Tracker: {tv} | Calendar: {cv}"})
                o[f] = tv or cv or mv
            else:
                o[f] = merged(f)
        remarks = [x for x in (t.get("remarks"), t.get("buComment"), mst.get("buComment") if mst else None) if x]
        o["remarks"] = " | ".join(dict.fromkeys(remarks)) or None
        o["meetingDate"] = cal.get("meetingDate") if cal else None
        o["meetingTime"] = cal.get("meetingTime") if cal else None
        o["meetLink"] = cal.get("meetLink") if cal else None
        o["calConnectivity"] = _canon(CONNECTIVITY, cal.get("calConnectivity"), unmapped, "Calendar connectivity") if cal else None
        o["scp"] = cal.get("scp") if cal else None  # already canonical (merge_calendar_rows)
        o["calRemark"] = cal.get("calRemark") if cal else None
        o["calStatus"] = cal.get("calStatus") if cal else None
        o["calRows"] = len(cal_rows) or None
        o["mergedRows"] = t.get("mergedRows")
        # ---- tracker meeting / post-meeting columns (newer workbooks)
        o["meetingStatus"] = _canon(YES_NO, t.get("meetingStatus"), unmapped, "Meeting Schedule Status")
        o["trackerMeetingDate"] = t.get("trackerMeetingDate")
        o["phase2"] = _canon(PHASE2, t.get("phase2"), unmapped, "Seller Status - After Schedule Meet (Phase 2)")
        o["finalStatus"] = _canon(FINAL, t.get("finalStatus"), unmapped, "Final Phase Status")

        # ---- reconciliation: ONE definition of "interested" used by every tab
        # Interested = the LATEST call says so (Interested for Onboarding / Onboarding Process WIP / Seller
        # Registration Submitted), or the seller has an Interested Date. The latest disposition is shown as logged,
        # so the disposition split matches the Sort tab; only a dated seller whose latest call says otherwise is
        # shown as Interested for Onboarding (the dated milestone wins).
        interested = bool(o["interestedDate"]) or logged in INTERESTED_DISPOSITIONS
        o["interested"] = interested
        o["disposition"] = logged if (logged in INTERESTED_DISPOSITIONS or not interested) else "Interested for Onboarding"

        # ---- stage
        stage_logged = _canon(STAGE, t.get("stage") if t.get("stage") else (mst.get("stage") if mst else None), unmapped, "Current Stage")
        if o["goLiveDate"] and stage_logged != "Catalogue Go-Live":
            stage, src = "Catalogue Go-Live", "derived"
        elif stage_logged:
            stage, src = stage_logged, "logged"
        elif interested:
            stage, src = "Onboarding WIP", "derived"
        elif o["disposition"] in OPEN_OUTCOMES:
            stage, src = "Outreach WIP", "derived"
        else:
            stage, src = None, None
        o["stage"], o["stageSource"] = stage, src

        flags = []
        if shared:
            flags.append("dupId")
        if interested and logged not in INTERESTED_DISPOSITIONS:
            flags.append("dispConflict")
        o["flags"] = flags or None
        rows.append({k: o.get(k) for k in ROW_FIELDS})
        if t.get("earlierInterested") and not interested:
            earlier_interested.append({"key": t["key"], "id": t["id"], "brand": brand,
                                       "detail": f'Interested on {t["earlierInterested"] or "an undated call"}; latest call {o.get("callDate") or "undated"}: {logged or "blank"}'})

        contact = {"email": t.get("email") or (mst.get("email") if mst else None),
                   "phone": t.get("phone") or (mst.get("phone") if mst else None),
                   "altPhone": t.get("altPhone")}
        contact = {k: v for k, v in contact.items() if v}
        if contact:
            pii[t["key"]] = contact

    # ---- compact: drop None values
    rows = [{k: v for k, v in r.items() if v is not None} for r in rows]

    # ---- data-quality report
    def items(sel, detail=lambda r: ""):
        return [{"key": r["key"], "id": r["id"], "brand": r.get("brand"), "detail": detail(r)} for r in sel]

    shared_ids = [i for i, n in id_counts.items() if n > 1]
    add("dup_id", "warn", "Seller ID logged with more than one brand name",
        "Counted once per Seller ID; the brand on the latest call is shown. If these are different sellers, ask the team to give each its own Netscribes Seller ID.",
        items([r for r in rows if r["id"] in shared_ids], lambda r: " / ".join(brand_names[r["key"]])))
    add("merged_tracker", "info", "Seller called more than once (tracker rows merged)",
        "One seller record per Seller ID: the latest Date of calling wins (top-most row on the same date, as on the Sort tab), "
        "blanks are filled from earlier rows, attempts = highest, earliest Interested Date kept.", merged_tracker)
    add("earlier_interested", "warn", "Interested on an earlier call, but not on the latest one",
        "Not counted as Interested: the latest call decides. Check whether the latest call was logged on the right seller.", earlier_interested)
    add("brand_mismatch", "info", "Calendar / Sheet8 brand differs from the tracker's brand for the same Seller ID",
        "The row is still used (matched by Seller ID). Check the ID was typed correctly.", brand_mismatch)
    add("merged_calendar", "info", "Seller listed on more than one Interested Calendar row (merged)",
        "SCP takes the most advanced value (Done > WIP > Pending > No), earliest Registration Done Date, latest Meeting Schedule Date; "
        "other fields from the latest non-blank row.", merged_calendar)
    add("disp_conflict", "warn", "Counted as Interested but the latest logged disposition is different",
        "Counted as Interested because the seller has an Interested Date. The latest logged disposition is kept on the seller record.",
        items([r for r in rows if "dispConflict" in (r.get("flags") or [])],
              lambda r: f'Logged: {r.get("dispositionLogged")} | Interested Date: {r.get("interestedDate") or "blank"}'))
    add("interested_no_date", "info", "Disposition is Interested but Interested Date is blank",
        "Counted as Interested; the call date is used as the interest date in date-wise views.",
        items([r for r in rows if r.get("interested") and not r.get("interestedDate")], lambda r: f'Called {r.get("callDate")}'))
    add("sam", "info", "Interested for SAM service",
        "Shown as its own disposition and not counted as onboarding interest.",
        items([r for r in rows if r.get("disposition") == "Interested (SAM service)"], lambda r: r.get("agentRemark") or ""))
    cal_orphans = [r for i, r in enumerate(wb["calendar"]) if i not in cal_used]
    add("calendar_unmatched", "warn", "Interested Calendar rows that do not match a tracker seller",
        "Not shown in any seller view. Check the Seller ID on the calendar sheet.",
        [{"key": r["id"], "id": r["id"], "brand": r.get("brand"), "detail": "No tracker row with this Seller ID"} for r in cal_orphans])
    mst_orphans = [r for i, r in enumerate(wb["master"]) if i not in mst_used]
    add("master_unmatched", "warn", "Sheet8 rows that do not match a tracker seller",
        "Not shown in any seller view. Check the Seller ID on Sheet8.",
        [{"key": r["id"], "id": r["id"], "brand": r.get("brand") or r.get("compBrand"), "detail": "No tracker row with this Seller ID"} for r in mst_orphans])
    add("interested_not_in_calendar", "info", "Interested sellers missing from the Interested Calendar",
        "Counted as meeting pending and SCP pending (unless the tracker's own meeting columns say otherwise).",
        items([r for r in rows if r.get("interested") and not r.get("calRows")]))
    for f, label in (("category", "Category"), ("competitor", "Competitor platform"), ("compCatalog", "Competitor catalogue size"),
                     ("compInventory", "Competitor inventory"), ("stage", "Current stage"), ("interestedDate", "Interested date"), ("regDate", "Registration date")):
        add(f"conflict_{f}", "info", f"{label}: Tracker and other sheets disagree",
            "Tracker value is used.", conflicts.get(f, []))
    out_of_order = []
    for r in rows:
        if r.get("interestedDate") and r.get("callDate") and r["interestedDate"] < r["callDate"]:
            out_of_order.append({"key": r["key"], "id": r["id"], "brand": r.get("brand"),
                                 "detail": f'Interested {r["interestedDate"]} is before Date of calling {r["callDate"]}'})
        chain = [("interestedDate", "Interested"), ("regDate", "Registration"), ("activationDate", "Activation"), ("uploadDate", "Catalogue upload"), ("goLiveDate", "Go-live")]
        present = [(r[f], n) for f, n in chain if r.get(f)]
        for (d1, n1), (d2, n2) in zip(present, present[1:]):
            if d2 < d1:
                out_of_order.append({"key": r["key"], "id": r["id"], "brand": r.get("brand"), "detail": f"{n2} {d2} is before {n1} {d1}"})
    add("dates_out_of_order", "info", "Milestone dates out of sequence", "Shown as entered.", out_of_order)
    add("stage_gap", "warn", "Milestone dates beyond the logged stage",
        "Example: a registration date but the stage still says Onboarding WIP.",
        [{"key": r["key"], "id": r["id"], "brand": r.get("brand"), "detail": f'Stage {r.get("stage")} but {n} date present'}
         for r in rows for f, n, ok in (("activationDate", "activation", ("Cataloguing", "Inventory Upload", "Catalogue Go-Live")),
                                         ("uploadDate", "catalogue upload", ("Inventory Upload", "Catalogue Go-Live")))
         if r.get(f) and r.get("stage") not in ok])
    add("attempts_outlier", "info", "Unusually high calling attempts (more than 5)", "Check for a typing error.",
        items([r for r in rows if (r.get("attempts") or 0) > 5], lambda r: f'{r.get("attempts")} attempts'))
    add("missing_call_fields", "warn", "Tracker rows missing agent or call date", "Excluded from agent and date-wise views where blank.",
        items([r for r in rows if not r.get("agent") or not r.get("callDate")]))
    dup_brand = Counter(slug(r.get("brand") or "") for r in rows)
    add("dup_brand", "info", "Same brand name appears under more than one Seller ID", "Check these are different sellers.",
        items([r for r in rows if dup_brand[slug(r.get("brand") or "")] > 1]))
    add("bad_values", "warn", "Cells that could not be read as a date or number", "Treated as blank.",
        [{"key": c, "id": c, "brand": None, "detail": f"{f}: '{v}'"} for c, f, v in wb["bad_values"]])
    add("unmapped", "info", "Values not recognised by the standard lists", "Shown as typed. Add to the mapping if they should be grouped.",
        [{"key": f, "id": f, "brand": None, "detail": f"'{v}' x{n}"} for (f, v), n in sorted(unmapped.items())])

    # ---- pool
    pool_group = {}
    for r in wb["pool"]:
        pool_group.setdefault(r["id"], r.get("group") or "No group")
    pool_ids = set(pool_group) | tracker_ids
    pool_total = len(pool_ids) if wb["pool"] else len(tracker_ids)
    pool_gap = [i for i in tracker_ids if wb["pool"] and i not in pool_group]
    add("not_in_pool", "info", f'Tracker sellers not listed on the pool sheet ({wb["sheets"].get("pool") or "pool"})',
        "Added to the total pool count.", [{"key": i, "id": i, "brand": None, "detail": ""} for i in sorted(pool_gap)])
    # pool coverage per lead group (unique Seller IDs): how much of each bucket has been dialled at least once
    pool_groups = []
    if wb["pool"]:
        cov = defaultdict(lambda: [0, 0])
        for i in pool_ids:
            g = pool_group.get(i, "Not on pool sheet")
            cov[g][0] += 1
            cov[g][1] += i in tracker_ids
        order = lambda g: (g.lower().startswith(("left", "no ", "not ")), [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", g.lower())])
        pool_groups = [{"group": g, "pool": p, "called": c} for g, (p, c) in sorted(cov.items(), key=lambda x: order(x[0]))]

    dates = [d for r in rows for d in (r.get(f) for f in ("callDate", "interestedDate", "regDate", "activationDate", "uploadDate", "goLiveDate")) if d]
    meta = {
        "dataAsOf": max(dates) if dates else None,
        "callDateRange": [min(r["callDate"] for r in rows if r.get("callDate")), max(r["callDate"] for r in rows if r.get("callDate"))] if any(r.get("callDate") for r in rows) else None,
        "poolTotal": pool_total,
        "poolSheet": bool(wb["pool"]),
        "poolGroups": pool_groups,
        "counts": {"sellers": len(rows), "trackerRows": len(wb["tracker"]), "mergedSellers": len(merged_tracker), "uniqueIds": len(tracker_ids), "calendarRows": len(wb["calendar"]), "masterRows": len(wb["master"]),
                   "interested": sum(1 for r in rows if r.get("interested"))},
        "sheets": wb["sheets"],
    }
    order = {"warn": 0, "info": 1}
    dq.sort(key=lambda d: (order[d["severity"]], -d["count"]))
    return {"rows": rows, "pii": pii, "meta": meta, "dq": dq}


if __name__ == "__main__":
    import sys
    res = build(sys.argv[1])
    print(json.dumps(res["meta"], indent=2))
    for d in res["dq"]:
        print(f'[{d["severity"]}] {d["title"]}: {d["count"]}')
