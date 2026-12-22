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
  /** price range and AT bucket as typed in the master (client deck, slides 7-8) */
  asp?: string;
  atBucket?: string;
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
  /** IRIS Done on any call or in the Phase 2 column (a milestone; also counted as interested). */
  iris?: boolean;
  /** "sort" when the disposition comes from the master's Sort tab classification. */
  dispositionSource?: string;
  /** "sort" | "tracker": where the Not Interested reason comes from. */
  niReasonSource?: string;
  /** Seller pool (AT file / Lead Group Info). */
  group?: string;
  /** At least one call on the tracker. False = in the pool, not called yet (no call data). Absent in older versions. */
  attempted?: boolean;
  /** Status as given in the AT file (cross-checked against `attempted`). */
  atStatus?: string;
  clientName?: string;
  meeshoWidth?: number;
  /** Targeted ATs from the AT file: AT name -> count. */
  ats?: Record<string, number>;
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
  counts: { sellers?: number; attempted?: number; notAttempted?: number; trackerRows: number; mergedSellers?: number; uniqueIds: number; calendarRows: number; masterRows: number; interested: number; iris?: number; atRows?: number | null };
  /** Sheet names actually read (tracker / calendar / master / pool / sort), null when absent. */
  sheets?: Record<string, string | null>;
  /** Where the seller pool comes from: the AT file, the master's Lead Group Info sheet, or none. */
  poolSource?: "at" | "sheet" | null;
  /** Latest Date of calling on the Sort tab (its dispositions are as of this date). */
  sortCutoff?: string | null;
  sortClassified?: number | null;
  sourceFile?: string;
  atSourceFile?: string | null;
  uploadedBy?: string | null;
}

export interface DqIssue {
  code: string; severity: "warn" | "info"; title: string; detail: string; count: number;
  rows: { key: string; id: string; brand: string | null; detail: string }[];
}

export interface VersionEntry {
  id: string; type: "upload" | "restore"; restoredFrom?: string; ts: string; uploader?: string | null;
  filename: string; note: string; file: string; sha256: string; size: number;
  /** The AT status file of this version (optional) and which file(s) this upload changed. */
  atFile?: string; atSha256?: string; atFilename?: string; atSize?: number; uploaded?: ("tracker" | "at")[];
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
