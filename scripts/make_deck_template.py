"""Turn the client deck into the blank template the dashboard fills (public/deck/client-deck-template.pptx).
    python scripts/make_deck_template.py "deck.pptx"      (needs: pip install python-pptx)
Only needed when the deck's DESIGN changes. It names the shapes the generator (src/lib/pptx.ts) fills and removes
every figure and seller name, because the template is a public static file. Shape ids below are those of the
"16 DEC_redesigned" deck; update them if a new design is used."""
import copy, sys
from pathlib import Path
from pptx import Presentation

OUT = Path(__file__).resolve().parent.parent / "public/deck/client-deck-template.pptx"
p = Presentation(sys.argv[1])
S = p.slides
by_id = lambda n: {s.shape_id: s for s in S[n - 1].shapes}

def name(slide, sid, nm, *texts):
    s = by_id(slide)[sid]
    s.name = nm
    runs = [r for para in s.text_frame.paragraphs for r in para.runs] if s.has_text_frame else []
    for r, t in zip(runs, texts):
        r.text = t

name(2, 6, "f_base", "0"); name(2, 10, "f_attempted", "0")
name(2, 13, "f_start", "PROJECT START DATE", "-"); name(2, 15, "f_days", "BUSINESS DAYS", "-")
for i, (card, text) in enumerate(((18, 19), (20, 21), (22, 23)), 1):
    name(2, card, f"team{i}_card"); name(2, text, f"team{i}_text", "-", "-")
name(3, 4, "t_left"); name(3, 5, "t_right"); name(3, 6, "f_note", "-")
name(4, 4, "t_main")
name(5, 3, "f_title", "-"); name(5, 6, "f_interested", "0"); name(5, 10, "f_iris", "0"); name(5, 48, "f_ni", "0")
name(7, 4, "t_main"); name(8, 4, "t_main")

# slide 5: keep one bar row per panel (label, track, fill, value); the generator repeats it
for panel, first in (("disp", 14), ("ni", 49)):
    ids = by_id(5)
    for k in range(8):
        for off, part in enumerate(("label", "track", "fill", "value")):
            s = ids[first + 4 * k + off]
            if k == 0:
                name(5, first + off, f"{panel}_{part}", "-" if part == "label" else "0")
            else:
                s._element.getparent().remove(s._element)

# tables: header + two sample rows (plain / shaded), blanked
for n in (3, 4, 7, 8):
    for s in S[n - 1].shapes:
        if not s.has_table:
            continue
        tbl = s.table._tbl
        for tr in list(tbl.tr_lst)[3:]:
            tbl.remove(tr)
        for r in list(s.table.rows)[1:]:
            for c in r.cells:
                for i, run in enumerate(x for para in c.text_frame.paragraphs for x in para.runs):
                    run.text = "-" if i == 0 else ""

p.core_properties.title = "Seller Outreach for MYNTRA"
p.core_properties.author = p.core_properties.last_modified_by = "Netscribes"
OUT.parent.mkdir(parents=True, exist_ok=True)
p.save(OUT)
print("wrote", OUT, OUT.stat().st_size)
