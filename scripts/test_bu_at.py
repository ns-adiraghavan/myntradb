"""Checks src/lib/bu_at.json against the 16 Dec client deck (slides 3-4) and the AT status file it was built from.
    python scripts/test_bu_at.py at_file.xlsx
Deck "Sellers" = attempted sellers summed over the category's ATs (a seller with two of them counts twice).
Deck "AT Count" = the true total with trailing digits cut off (34,761 -> 3476), so it is compared as a prefix."""
import json, sys, warnings
from pathlib import Path
import pandas as pd
warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parent.parent
CATS = json.loads((ROOT / "src/lib/bu_at.json").read_text(encoding="utf-8"))["categories"]
W, E, M, K = "Women's Western Wear", "Women's Ethnic", "Men's Casual Wear", "Kids"
DECK = {(W, "Dresses"): (566, 3476), (W, "Tops"): (526, 4305), (M, "Tshirts"): (434, 6167), (E, "Kurti"): (363, 9406), (E, "Kurta Sets"): (348, 1096),
        (K, "Dresses"): (339, 1640), (W, "Trousers"): (289, 1379), (K, "Tshirts"): (220, 1332), (M, "Track Pants"): (202, 1634), (K, "Others"): (155, 226),
        (W, "Tshirts"): (148, 963), (K, "Kurta Sets"): (105, 313), (W, "Jeans"): (90, 912), (K, "Clothing Set"): (84, 127), (K, "Lehenga Choli"): (72, 188),
        (K, "Track Pants"): (65, 331), (W, "Co-Ords"): (58, 152), (K, "Shorts"): (56, 295), (M, "Trousers"): (55, 220), (K, "Jeans"): (33, 164),
        (E, "Kurta"): (30, 113), (W, "Others"): (28, 114), (M, "Jeans"): (15, 567), (E, "Others"): (12, 108),
        ("Jewellery", "Jewellery"): (996, 7004), ("Footwear", "Footwear"): (474, 351), ("Men's Ethnic", "Kurta Sets"): (12, 330)}
a = pd.read_excel(sys.argv[1], sheet_name="Sheet1", dtype=str)
a.columns = [c.strip() for c in a.columns]
rows = []
for sid, st, x in zip(a["Internal Seller ID"], a["Status"], a["Targeted AT Details"]):
    for p in str(x).split("|"):
        k, _, v = p.rpartition(":")
        if k.strip() and v.strip().isdigit(): rows.append((sid, st.strip().lower() == "attempted", k.strip(), int(v)))
t = pd.DataFrame(rows, columns=["id", "att", "at", "n"])
fails = 0
def check(name, ok, info=""):
    global fails
    fails += not ok
    print("PASS" if ok else "FAIL", name, info)
mapped = [x for c in CATS for x in c["ats"]]
check("each AT is in one category", len(mapped) == len(set(mapped)), len(mapped))
check("every targeted AT in the file is mapped", set(t["at"]) == set(mapped), sorted(set(t["at"]) ^ set(mapped)))
check("same categories as the deck", {(c["bu"], c["name"]) for c in CATS} == set(DECK), len(CATS))
p = t[t["att"] & (t["n"] > 0)]
for c in CATS:
    q = p[p["at"].isin(c["ats"])]
    s, n = DECK[(c["bu"], c["name"])]
    check(f'{c["bu"]} - {c["name"]}', len(q) == s and str(q["n"].sum()).startswith(str(n)), f'sellers {len(q)} (deck {s}, unique {q["id"].nunique()}) | AT {q["n"].sum()} (deck {n})')
print("\nALL PASS" if not fails else f"\n{fails} FAILED")
sys.exit(1 if fails else 0)
