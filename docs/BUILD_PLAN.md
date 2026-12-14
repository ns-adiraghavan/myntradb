# Build plan
Raw workbook -> `scripts/myntra_build.py` (normalise, join Sheet8/calendar, reconcile) -> `public/data/*.json` (row-level `sellers.json`, split `pii.json`, `meta`, `dq`, `versions`, `diffs/`) -> React dashboard recomputes every KPI in `src/data/metrics.ts`.
Versioning: every upload is stored in `data/versions/`, diffed cell-by-cell against the previous one, 90-day retention.
Key rules: interested = Interested Date present OR disposition "Interested for Onboarding" (105); pool total from Sheet7 (2,546); weeks Mon-Sun; events dated by their own date columns.
Tests: `python scripts/test_pipeline.py`, `npx tsx scripts/test_metrics.ts`.
