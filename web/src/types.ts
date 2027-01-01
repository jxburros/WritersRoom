/** The shapes of what the engine answers, as far as the app reads them. */

export type Outcome = 'pass' | 'fail' | 'unknown' | 'not_applicable';
export type Severity = 'block' | 'warning' | 'info';

export interface Range { block: string; start: number; end: number; quote: string }

export interface Link {
  id: string;
  target: string;
  target_name: string;
  item?: string;
  relation: string;
  scene: string;
  frame: string;
  revision: string;
  recorded_in?: string;
  ranges: Range[];
  source: string;
  review: 'automatic' | 'proposed' | 'accepted' | 'rejected' | 'ambiguous';
  validity: 'current' | 'stale' | 'ambiguous' | 'deleted' | 'dangling' | 'pending';
  counts: boolean;
  moved?: string;
  why?: string;
  detail?: Record<string, any>;
  candidates?: Array<{ id: string; name: string }>;
  alias?: string;
  confidence?: number;
  by?: string;
  reviewed_by?: string;
  note?: string;
  rev?: string;
}

export interface Evidence { link?: string; scene?: string; block?: string; quote?: string; note?: string; record?: string }

export interface Finding {
  key: string;
  rule: string;
  version: number;
  scene?: string;
  contract?: string;
  item?: string;
  target?: string;
  outcome: Outcome;
  severity: Severity;
  basis: 'text' | 'structured' | 'editorial';
  message: string;
  expected?: unknown;
  observed?: unknown;
  evidence: Evidence[];
  searched?: string;
  records: string[];
  deps: string;
  waiver?: { id: string; by: string; reason: string; disposition: string; blocking: boolean };
  blocks: boolean;
  actions: string[];
}

export interface ContractItem {
  id: string;
  section?: 'entry' | 'required' | 'exit' | 'prohibited';
  target?: string;
  predicate: string;
  scope?: string;
  min?: number;
  max?: number;
  equals?: string;
  what?: string;
  who?: string;
  phrase?: string;
  relation?: string;
  channel?: string;
  negate?: boolean;
  evidence?: string;
  severity?: Severity;
  owner?: string;
  rationale?: string;
  text?: string;
  when?: { record: string; field?: string; equals: unknown };
}

export interface CoverageItem extends Finding { target_name: string; definition: ContractItem | null }

export interface SceneCoverageAnswer { scene: string; contract: string | null; revision: string | null; items: CoverageItem[]; pass: number; fail: number; unknown: number; not_applicable: number; blocking: number }

export interface Frame { id: string; mode: string; location?: string; label?: string }

export interface Block { id: string; text: string; frame?: string }

export interface DraftRef { id: string; label: string; parent: string | null; by: string; at: number }

export interface SceneAnswer {
  scene: { id: string; title: string | null; book: string | null; chapter: string | null; pov: string | null; location: string | null; frames: Frame[]; state: string; summary: string | null; rev: string };
  revision: { id: string; number: number; label: string; parent: string | null; by: string; at: number; published: boolean } | null;
  blocks: Block[];
  words: number;
  format: 'prose' | 'script';
  /** For a script: its length, and what each line of each paragraph is. */
  pages?: number;
  layout?: Record<string, Array<{ kind: string; start: number }>>;
  links?: Link[];
  contract?: { id: string; revision: number; rev: string; items: ContractItem[]; freedoms: string[]; cast: { expected?: string[]; forbidden?: string[]; closed?: boolean } | null };
  drafts?: DraftRef[];
  revisions?: Array<DraftRef & { published: boolean; earlier: boolean }>;
  snapshot: string;
}

export interface RecordFull { id: string; type: string; rev: string; version: number; by: string; at: number; reason?: string; data: Record<string, any> }
export interface RecordBrief { id: string; type: string; rev: string; kind?: string; name?: string; status?: string; authority?: string; subject?: string; predicate?: string; value?: unknown }

export interface PassageAnswer {
  passage: Range & { scene: string; revision: string; label: string };
  links: Link[];
  /** Connections whose passage used to be at this place and is gone. */
  formerly?: Link[];
  plan: Array<{ id: string; type: string; name: string; kind?: string; status?: string }>;
  contract_items: ContractItem[];
  state_effects: Array<{ kind: string; subject: string; subject_name: string; value: string; value_name: string; from?: string; mode?: string; standing: string; links: string[] }>;
  findings: Finding[];
  notes: RecordFull[];
}

export interface OutlineScene { id: string; title: string | null; book: string | null; chapter: string | null; order: number; state?: string; standing?: string; checks?: number; revision: string | null; words: number; blocking?: number; warnings?: number; has_contract?: boolean }

export interface StoryDone { done: boolean; scenes: { asked: number; written: number; published: number }; checks: number; final_reading: 'later' | 'due' | 'done'; missing: string[] }

export interface AuditionDraft { revision: string; scene: string; by: string; note: string }

export interface Project {
  voice?: { chosen: { kind: 'chosen'; revision: string; scene: string; why: string } | { kind: 'sample'; scenes: string[] } | null; audition: AuditionDraft[] };
  story?: StoryDone | null;
  exists: boolean;
  project: (Record<string, any> & { rev: string }) | null;
  policy: { selfReview: boolean; agentApproval: boolean; delegates: string[]; approvals: number; waiveBlocking: string[] };
  you: { id: string; name: string; kind: string; roles: string[]; clearance: string };
  branch: string;
  snapshot: string;
  branches: Array<{ name: string; from?: string; changes: number }>;
  books: Array<{ id: string; title: string | null; order: number | null }>;
  chapters: Array<{ id: string; title: string | null; order: number | null; book: string | null }>;
  scenes: OutlineScene[];
  objects: Record<string, number>;
  length?: { min: number; max: number; aim: number; from: string; written: number; share: number; says: string } | null;
  counts: { facts: number; events: number; links?: number };
  journal: { sealed: boolean; writers: number; problems: Array<{ file: string; problem: string }> };
}

export interface SceneCoverage { scene: string; title?: string; reading: number; written: boolean; planned: string[]; observed: Record<string, number>; indirect: number; links: string[]; stale: string[]; waiting: number; state: 'supported' | 'missing' | 'unexpected' | 'planned' | 'stale' }
export interface ObjectCoverage { id: string; name: string; kind?: string; policy: string; scenes: SceneCoverage[]; totals?: { planned: number; supported: number; missing: number; unexpected: number; stale: number; mentions: number }; notes: string[] }

export interface Passage extends Link { path: 'direct' | 'indirect'; via?: Array<{ id: string; name: string }>; scene_title: string | null; excerpt: string }

export interface Assignment {
  id: string; title: string; kind: string; scope: string[]; actor: { id: string; name: string; kind: string } | null; status: string; state: string;
  lease: { id: string; until: number; live: boolean } | null; drafts: Record<string, string>; rounds: number; base: string;
  inputs_changed?: Array<{ query: Record<string, any>; now?: unknown }>; assumptions?: Array<Record<string, any> & { holds?: boolean | null; why?: string }>; notes?: string; next?: string;
  budget: { tokens?: number; rounds?: number } | null; spent: Spend; change: string | null; at: number;
}
export interface Spend { estimated: { input: number; output: number }; reported: { input: number; output: number; cost: number }; tokens: number }

export interface QueueItem { kind: 'proposed' | 'name' | 'recheck' | 'editorial'; scene: string; scene_title: string | null; revision?: string; draft?: boolean; links?: Link[]; excerpt?: string | null; finding?: Finding }
export interface QueueChange { id: string; title: string; by: string; at: number; scenes: string[]; impact: { new: number; resolved: number; needs_review: string[] } | null; approvals: Array<{ by: string; verdict: string; note: string | null }> }

export interface CompareAnswer {
  scene: string;
  from: { id: string; label: string; by: string; at: number };
  to: { id: string; label: string; by: string; at: number; published: boolean };
  blocks: Array<{ id: string; state: 'kept' | 'changed' | 'added' | 'removed'; text?: string; before?: string; frame?: string; frame_before?: string; from?: unknown }>;
  links: Array<Link & { fate: string; before?: Range[] }>;
  summary: Record<string, number>;
  to_revisit: Array<{ assignment: string; actor: string; scope: string[] }>;
}
