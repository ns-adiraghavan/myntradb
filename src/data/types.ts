export interface Seller {
  id: string;
  key: string;
  brand?: string;
  sellerName?: string;
  agent?: string;
  callDate?: string;
  attempts?: number;
  mode?: string;
  connectivity?: string;
  disposition?: string;
  dispositionLogged?: string;
  interested?: boolean;
  level?: string;
  niReason?: string;
  existing?: string;
  leadType?: string;
  agentRemark?: string;
  category?: string;
  competitor?: string;
  compBrand?: string;
  compLink?: string;
  compCatalog?: number;
  compInventory?: number;
  myntraInventory?: number;
  margin?: string;
  priceBracket?: string;
  commission?: string;
  stage?: string;
  stageSource?: string;
  priority?: string;
  remarks?: string;
  interestedDate?: string;
  regDate?: string;
  activationDate?: string;
  uploadDate?: string;
  goLiveDate?: string;
  liveOptions?: number;
  meetingDate?: string;
  meetingTime?: string;
  meetLink?: string;
  calConnectivity?: string;
  scp?: string;
  calRemark?: string;
  flags?: string[];
  /** Tracker "Meeting Schedule Status" (Yes / No). */
  meetingStatus?: string;
  /** Tracker "Meeting Schedule Date" (meetingDate is the Interested Calendar's). */
  trackerMeetingDate?: string;
  /** Tracker "Seller Status - After Schedule Meet (Phase 2)". */
  phase2?: string;
  /** Tracker "Final Phase Status". */
  finalStatus?: string;
  /** Interested Calendar "Status". */
  calStatus?: string;
  /** Number of Interested Calendar rows matched to this seller (absent = not in the calendar). */
  calRows?: number;
  /** Number of tracker rows merged into this seller (absent = one row). */
  mergedRows?: number;
}

export interface Contact { email?: string; phone?: string; altPhone?: string }

export interface Meta {
  versionId: string;
  generatedAt: string;
  dataAsOf: string | null;
  callDateRange: [string, string] | null;
  poolTotal: number;
  poolSheet: boolean;
  /** Unique Seller IDs per lead group on the pool sheet, and how many of them have been called (absent in older versions). */
  poolGroups?: { group: string; pool: number; called: number }[];
  /** sellers / mergedSellers are absent in versions built before tracker rows were merged per seller. */
  counts: { sellers?: number; trackerRows: number; mergedSellers?: number; uniqueIds: number; calendarRows: number; masterRows: number; interested: number };
  /** Sheet names actually read (tracker / calendar / master / pool), null when absent. */
  sheets?: Record<string, string | null>;
  sourceFile?: string;
  uploadedBy?: string | null;
}

export interface DqIssue {
  code: string; severity: "warn" | "info"; title: string; detail: string; count: number;
  rows: { key: string; id: string; brand: string | null; detail: string }[];
}

export interface VersionEntry {
  id: string; type: "upload" | "restore"; restoredFrom?: string; ts: string; uploader?: string | null;
  filename: string; note: string; file: string; sha256: string; size: number;
  rows: number; interested: number; dateRange: [string, string] | null;
  diff: { added: number; removed: number; changed: number; cells: number };
}
export interface Manifest { activeId: string | null; retentionDays: number; versions: VersionEntry[] }

export interface DiffRow {
  kind: "added" | "removed" | "changed"; key: string; id: string; brand?: string;
  changes?: { f: string; o: unknown; n: unknown }[];
  info?: Record<string, string | null>;
}
export interface Diff {
  id: string; vs: string | null;
  summary: { added: number; removed: number; changed: number; cells: number; unchanged: number; fields: Record<string, number> };
  rows: DiffRow[]; truncated: boolean;
}

export type Role = "admin" | "client";
export interface User {
  id: string; email: string; name: string; role: Role; canViewContacts: boolean; active: boolean;
  salt: string; hash: string; iter: number; createdAt?: string;
}
export interface Visibility { tabs: Record<string, boolean> }
