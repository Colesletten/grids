import { useSyncExternalStore } from 'react';

/* Progress lives in this browser. Three layers:
   - scores: per plate, the highest tier cleared and the best Master score
   - where:  the exact place you left off, restored on the next launch
   - drafts: half-finished rounds, so leaving mid-plate loses nothing */

export const TIERS = ['Study', 'Practice', 'Master'] as const;
export const PASS = 80;

export type Rec = {
  tier: number; // tiers cleared, 0 to 3; 3 is mastered
  best: number; // best score at Master
  last: number;
  n: number;
  t: number;
};
type State = { scores: Record<string, Rec>; grid: boolean };
export type Where = { id: string; practising: boolean; tier: number };

const KEY = 'canon.workbook.v2';
const OLD = 'canon.workbook.v1';
const WHERE = 'canon.where';
const DRAFTS = 'canon.drafts';

const read = <T,>(k: string): T | null => {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
};

function load(): State {
  const cur = read<State>(KEY);
  if (cur) return { ...cur, scores: cur.scores ?? {}, grid: !!cur.grid };
  // Records from the first version had no tiers: a pass there counts as Study cleared.
  const old = read<{ scores: Record<string, { best: number; last: number; n: number; t: number }> }>(OLD);
  const scores: Record<string, Rec> = {};
  for (const [id, r] of Object.entries(old?.scores ?? {})) {
    scores[id] = { tier: r.best >= PASS ? 1 : 0, best: 0, last: r.last, n: r.n, t: r.t };
  }
  return { scores, grid: false };
}

let state = load();
const subs = new Set<() => void>();
const savedSubs = new Set<() => void>();

function set(next: State) {
  state = next;
  if (write(KEY, state)) saved();
  subs.forEach((f) => f());
}

function saved() {
  savedSubs.forEach((f) => f());
}
export function onSaved(f: () => void) {
  savedSubs.add(f);
  return () => {
    savedSubs.delete(f);
  };
}

export function useStore(): State {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  );
}

export const mastered = (r?: Rec) => (r?.tier ?? 0) >= 3;

/* Ask the browser not to evict our storage (Safari clears idle sites otherwise). */
let asked = false;
function persist() {
  if (asked) return;
  asked = true;
  try {
    navigator.storage?.persist?.().catch(() => {});
  } catch {}
}

/* Records one tier attempt. Returns the tier to play next, or 3 when the plate is mastered. */
export function record(id: string, tier: number, score: number): number {
  persist();
  const prev = state.scores[id] ?? { tier: 0, best: 0, last: 0, n: 0, t: 0 };
  const passed = score >= PASS;
  const rec: Rec = {
    tier: passed ? Math.max(prev.tier, tier + 1) : prev.tier,
    best: tier === 2 ? Math.max(prev.best, score) : prev.best,
    last: score,
    n: prev.n + 1,
    t: Date.now(),
  };
  set({ ...state, scores: { ...state.scores, [id]: rec } });
  clearDrafts(id);
  return passed ? tier + 1 : Math.max(0, tier - 1);
}

/* The tier a plate opens at: where you stopped climbing, Master once mastered. */
export const startTier = (id: string) => Math.min(state.scores[id]?.tier ?? 0, 2);

export function toggleGrid() {
  set({ ...state, grid: !state.grid });
}

export function resetAll() {
  set({ scores: {}, grid: state.grid });
  write(WHERE, null);
  write(DRAFTS, {});
}

/* ---------- where you left off ---------- */

export const getWhere = () => read<Where>(WHERE);
export function setWhere(w: Where | null) {
  write(WHERE, w);
}

/* ---------- drafts: mid-plate progress, written quietly ---------- */

let drafts: Record<string, unknown> = read(DRAFTS) ?? {};
export function getDraft<T>(key: string): T | undefined {
  return drafts[key] as T | undefined;
}
export function setDraft(key: string, value: unknown) {
  drafts = { ...drafts, [key]: value };
  if (write(DRAFTS, drafts)) saved();
}
export function clearDrafts(id: string) {
  drafts = Object.fromEntries(Object.entries(drafts).filter(([k]) => !k.startsWith(`${id}:`)));
  write(DRAFTS, drafts);
}

/* ---------- export and import: a code you can carry to another device ---------- */

export function exportCode(): string {
  const body = JSON.stringify({ v: 2, scores: state.scores });
  return 'CANON-' + btoa(unescape(encodeURIComponent(body)));
}

export function importCode(code: string): number {
  const raw = code.trim().replace(/^CANON-/, '');
  const data = JSON.parse(decodeURIComponent(escape(atob(raw))));
  if (data?.v !== 2 || typeof data.scores !== 'object') throw new Error('bad');
  const scores: Record<string, Rec> = {};
  for (const [id, r] of Object.entries(data.scores as Record<string, Rec>)) {
    if (typeof r?.tier !== 'number') continue;
    scores[id] = {
      tier: Math.max(0, Math.min(3, r.tier)),
      best: Number(r.best) || 0,
      last: Number(r.last) || 0,
      n: Number(r.n) || 0,
      t: Number(r.t) || 0,
    };
  }
  set({ ...state, scores });
  return Object.keys(scores).length;
}

/* ---------- review: the furthest from mastery and the longest unseen first ---------- */

let queue: string[] = [];
export function setQueue(ids: string[]) {
  queue = ids;
}
export function getQueue() {
  return queue;
}

export function pickReview(ids: string[], n = 5): string[] {
  const now = Date.now();
  const weight = (id: string) => {
    const r = state.scores[id];
    if (!r) return 40;
    const days = (now - r.t) / 864e5;
    return (3 - r.tier) * 25 + (100 - r.last) / 4 + Math.min(days, 30) * 2;
  };
  const seen = ids.filter((id) => state.scores[id]);
  const pool = seen.length >= n ? seen : ids;
  return [...pool].sort((a, b) => weight(b) - weight(a)).slice(0, n);
}

/* ---------- touch feedback, where the device has it ---------- */

export function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {}
}
