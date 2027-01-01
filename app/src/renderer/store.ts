import { relocate } from './moved.js';

const SECURE = new Set(['chats', 'jobs', 'lastFolder', 'tasksCleared']);
const SHARED = new Set(['model', 'context', 'idleMins', 'adrenaline', 'effort', 'thinking', 'researchLimit', 'thinkLimit', 'voice', 'voiceLang', 'theme', 'videoFormat', 'videoLength', 'videoVoice', 'videoSound']);
const shared = (key: string): boolean => SHARED.has(key) || key.startsWith('variant.');
let vault: Record<string, unknown> | null = null;
let pin = false;
let dirty = false;
let failed: (() => void) | null = null;
let flushTimer: number | undefined;
let moves: [string, string][] | null = null;

const here = (json: string): string => relocate(json, (moves ??= window.blood.moves?.() ?? []));

async function write(): Promise<void> {
  if (!vault) return;
  dirty = false;
  const ok = pin ? await window.blood.vaultSave(JSON.parse(JSON.stringify(vault))) : await window.blood.bookSave(JSON.stringify(vault));
  if (!ok) {
    dirty = true;
    failed?.();
  }
}

function flush(): void {
  dirty = true;
  window.clearTimeout(flushTimer);
  flushTimer = window.setTimeout(() => void write(), 400);
}

export function onSaveFailed(cb: () => void): void {
  failed = cb;
}

export async function openBook(): Promise<void> {
  const text = await window.blood.bookLoad();
  if (text) {
    vault = JSON.parse(here(text)) as Record<string, unknown>;
    return;
  }
  const old: Record<string, unknown> = {};
  for (const k of SECURE) {
    const raw = localStorage.getItem(`blood.${k}`);
    if (raw !== null) old[k] = JSON.parse(raw);
  }
  const next = JSON.stringify(old);
  if (!(await window.blood.bookSave(next)) || (await window.blood.bookLoad()) !== next) return;
  vault = old;
  for (const k of SECURE) {
    const raw = localStorage.getItem(`blood.${k}`);
    if (raw === null) continue;
    localStorage.removeItem(`blood.${k}`);
    try {
      localStorage.setItem(`blood-before-0.3.${k}`, raw);
    } catch {
    }
  }
}

window.addEventListener('pagehide', () => {
  if (vault && dirty && !pin) window.blood.bookSaveNow(JSON.stringify(vault));
});

export function load<T>(key: string, fallback: T): T {
  if (vault && SECURE.has(key)) return key in vault ? (vault[key] as T) : fallback;
  try {
    const raw = localStorage.getItem(`blood.${key}`);
    return raw === null ? fallback : (JSON.parse(here(raw)) as T);
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown): void {
  if (vault && SECURE.has(key)) {
    vault[key] = value;
    flush();
    return;
  }
  keep(key, value);
  if (shared(key)) void window.blood.prefSet(key, value).catch(() => {});
}

function keep(key: string, value: unknown): void {
  try {
    localStorage.setItem(`blood.${key}`, JSON.stringify(value));
  } catch {
  }
}

/** Takes preferences that were changed outside this window. */
export function follow(values: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(values)) if (shared(k)) keep(k, v);
}

/** The settings file decides. It gets what it does not have yet from this window. */
export async function openPrefs(): Promise<void> {
  const mine: Record<string, unknown> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)?.replace(/^blood\./, '') ?? '';
    if (shared(k) && localStorage.getItem(`blood.${k}`) !== null) mine[k] = load<unknown>(k, null);
  }
  const all = await window.blood.prefsOpen(mine).catch(() => null);
  if (!all) return;
  follow(all);
  if (['videoLength', 'videoVoice'].some((k) => k in all && all[k] !== mine[k])) keep('videoDefaults2', true);
}

export function remove(key: string): void {
  if (vault && SECURE.has(key)) {
    delete vault[key];
    flush();
    return;
  }
  try {
    localStorage.removeItem(`blood.${key}`);
  } catch {
  }
}

export function secureData(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of SECURE) {
    const v = load<unknown>(k, undefined);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function useVault(data: Record<string, unknown>): void {
  vault = JSON.parse(here(JSON.stringify(data))) as Record<string, unknown>;
  pin = true;
  for (const k of SECURE) {
    try {
      localStorage.removeItem(`blood.${k}`);
      localStorage.removeItem(`blood-before-0.3.${k}`);
    } catch {
    }
  }
}

export function leaveVault(data: Record<string, unknown>): void {
  vault = { ...data };
  pin = false;
  flushNow();
}

export function vaultOn(): boolean {
  return vault !== null && pin;
}

export function flushNow(): void {
  window.clearTimeout(flushTimer);
  void write();
}

export function plainSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith('blood.') || SECURE.has(k.slice(6))) continue;
    const v = localStorage.getItem(k);
    if (v !== null) out[k] = v;
  }
  return out;
}

export function restorePlain(map: Record<string, string>): void {
  for (const [k, v] of Object.entries(map)) {
    if (typeof v === 'string' && k.startsWith('blood.') && !SECURE.has(k.slice(6))) localStorage.setItem(k, v);
  }
}