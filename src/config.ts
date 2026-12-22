// ------------------------------------------------------------------
// Central config. Edit GITHUB.owner / GITHUB.repo once for your repo.
// No token is stored here: the admin pastes a fine-grained PAT in the
// Admin panel (kept in that browser's localStorage only).
// ------------------------------------------------------------------
export const GITHUB = {
  owner: "ns-adiraghavan",
  repo: "myntradb",
  branch: "main",
  excelPath: "data/incoming/latest.xlsx",
  atPath: "data/incoming/at.xlsx",
  metaPath: "data/incoming/meta.json",
  restorePath: "data/incoming/restore.json",
  usersPath: "public/data/users.json",
  visibilityPath: "public/data/visibility.json",
  workflowFile: "refresh.yml",
};

export const APP = {
  title: "Myntra Seller Pool Dashboard",
  retentionDays: 90,
};

/** Runtime JSON is served from here (nginx /data, or Vite public/data locally). */
export const DATA_BASE = "/data";

export const TABS = [
  { key: "overview", label: "Overview" },
  { key: "reports", label: "Day / Week / Month" },
  { key: "outreach", label: "Outreach & Calling" },
  { key: "interested", label: "Interested Sellers" },
  { key: "onboarding", label: "Onboarding Tracker" },
  { key: "competitor", label: "Competitor Insights" },
  { key: "master", label: "Master Seller Database" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];
