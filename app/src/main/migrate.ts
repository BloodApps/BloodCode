// The app was called BloodRunner. This picks up what an installation under that name left behind.
// Every move is one rename of a folder, so an interrupted move leaves it either here or there, and
// until it happened the old folder is simply used. Nothing is ever deleted or overwritten.
// Node built-ins only, so that the app and `bloodcode` use the same code.
import { execFileSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export const NAME = 'BloodCode';
export const OLD_NAME = 'BloodRunner';

/** What tells a folder with settings or chats from one that only holds what Electron puts there by itself. */
const DATA = ['settings.json', 'chats.json', 'chats.json.bak', 'vault.bin', 'lock.json', 'catalog.json', 'downloader', 'attachments', 'skills', 'models', 'Local Storage'];

function appData(): string {
  if (process.platform === 'win32') return process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support');
  return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
}

/** The folder that holds the folder with the default models, apart from macOS, where the models are part of the data. */
function modelsBase(): string {
  if (process.platform === 'win32') return process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
}

const hasData = (dir: string): boolean => DATA.some((n) => fs.existsSync(path.join(dir, n)));
const hasFiles = (dir: string): boolean => {
  try {
    return fs.readdirSync(dir).length > 0;
  } catch {
    return false;
  }
};

/** The new folder if it is in use or there is no old one, else the old one. */
function pick(now: string, old: string, used: (dir: string) => boolean): string {
  return used(now) || !fs.existsSync(old) ? now : old;
}

const dataPair = (): [string, string] => [path.join(appData(), OLD_NAME), path.join(appData(), NAME)];
const modelsPair = (): [string, string] => [path.join(modelsBase(), OLD_NAME, 'models'), path.join(modelsBase(), NAME, 'models')];
const pairs = (): [string, string][] => (process.platform === 'darwin' ? [dataPair()] : [dataPair(), modelsPair()]);

export function dataFolder(): string {
  const [old, now] = dataPair();
  return pick(now, old, hasData);
}

export function modelsFolder(): string {
  if (process.platform === 'darwin') return path.join(dataFolder(), 'models');
  const [old, now] = modelsPair();
  return pick(now, old, hasFiles);
}

/** The app's folder in `base`, such as Documents. What is there stays where it is, because chats point to it. */
export function namedFolder(base: string): string {
  return pick(path.join(base, NAME), path.join(base, OLD_NAME), hasFiles);
}

/** What "Bleed out" also erases: folders under the old name that are still there, and what stays inside them. */
export function leftovers(packaged: boolean): { trees: string[]; keep: string[] } {
  // A run with its own profile must not reach into the real folders.
  if (process.env.BLOOD_PROFILE) return { trees: [], keep: [] };
  const [oldData] = dataPair();
  const trees = [oldData, ...(packaged && process.platform !== 'darwin' ? [modelsPair()[0]] : [])].filter((d) => fs.existsSync(d));
  // On macOS the models are inside the data, and may hold files of the user's own.
  const keep = process.platform === 'darwin' ? [path.join(oldData, 'models')].filter((d) => fs.existsSync(d)) : [];
  return { trees, keep };
}

/** The note of the moves in a data folder: the old folders whose content is now under the new name. */
const NOTE = 'moved.json';

function noted(dir: string): string[] {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(dir, NOTE), 'utf8')) as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function record(dir: string, ...old: string[]): void {
  const had = noted(dir);
  const list = [...new Set([...had, ...old])];
  if (list.length === had.length) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, NOTE), JSON.stringify(list));
  } catch (e) {
    console.warn(`A move could not be noted in ${dir}. ${(e as Error).message}`);
  }
}

/** The moves that have happened, as [old, new]. A noted one stays, also if the old folder appears again. */
export function oldMoves(): [string, string][] {
  const note = noted(dataPair()[1]);
  return pairs().filter(([old, now], i) => fs.existsSync(now) && (!fs.existsSync(old) || (note.includes(old) && (i === 0 || hasFiles(now)))));
}

/** A stored path into a folder that has moved, at its new place. */
export function moved(file: string): string {
  const fold = (p: string) => (process.platform === 'win32' ? p.toLowerCase() : p);
  for (const [old, now] of oldMoves()) {
    if (fold(file) === fold(old)) return now;
    if (fold(file).startsWith(fold(old + path.sep))) return now + file.slice(old.length);
  }
  return file;
}

/** True if `pid` runs a program whose command line matches. On Windows a running program blocks the rename itself. */
function runs(pid: unknown, what: RegExp): boolean {
  if (process.platform === 'win32' || typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 1) return false;
  try {
    const line = process.platform === 'linux' ? fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8') : execFileSync('/bin/ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' });
    return what.test(line);
  } catch {
    return false;
  }
}

const json = (file: string): Record<string, unknown> => {
  try {
    return (JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>) ?? {};
  } catch {
    return {};
  }
};

const alive = (pid: number): boolean => {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/**
 * Where the owner of the files in `dir` listens. The names here and the greeting keep the old
 * name of the app, so that `bloodcode` still finds a running BloodRunner and never writes beside it.
 */
export function controlPath(dir: string): string {
  const at = path.resolve(dir);
  const name = crypto.createHash('sha256').update(process.platform === 'win32' ? `${os.userInfo().username}\n${at.toLowerCase()}` : at).digest('hex').slice(0, 24);
  if (process.platform === 'win32') return `\\\\.\\pipe\\bloodrunner-${name}`;
  const file = path.join(at, 'control.sock');
  return Buffer.byteLength(file) <= 100 ? file : path.join(os.tmpdir(), `bloodrunner-${process.getuid?.() ?? 0}`, `${name}.sock`);
}

/** Whether somebody listens on the control socket. Asked in a process of its own, because the answer is needed at once. */
function listened(sock: string): boolean {
  if (process.platform !== 'win32' && !fs.existsSync(sock)) return false;
  const ask = "const s=require('net').connect(process.argv[1]);s.on('connect',()=>process.exit(0));s.on('error',()=>process.exit(1));setTimeout(()=>process.exit(0),3000)";
  try {
    execFileSync(process.execPath, ['-e', ask, sock], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'ignore', timeout: 10_000, windowsHide: true });
    return true;
  } catch (e) {
    // Only a refused connection says that nobody is there.
    return (e as { status?: number }).status !== 1;
  }
}

/** Whether the app, a command, an API server or a download still works in the data folder. */
function busy(dir: string): boolean {
  try {
    // The app holds this, under whatever program name it runs.
    if (alive(Number(fs.readlinkSync(path.join(dir, 'SingletonLock')).split('-').pop()))) return true;
  } catch {
  }
  if (listened(controlPath(dir))) return true;
  if (runs(json(path.join(dir, 'api.json')).pid, /blood-engine/)) return true;
  let jobs: string[] = [];
  try {
    jobs = fs.readdirSync(path.join(dir, 'downloader')).filter((n) => n.endsWith('.status'));
  } catch {
  }
  return jobs.some((n) => {
    const r = json(path.join(dir, 'downloader', n));
    return ['downloading', 'checking', 'verifying', 'preparing'].includes(r.status as string) && Date.now() - Number(r.beat) < 90_000 && runs(r.pid, /blood/i);
  });
}

/** `note` is the data folder that keeps the note of this move. It is written first, so no interruption loses it. */
function move(old: string, now: string, used: (dir: string) => boolean, note: string): void {
  if (!fs.existsSync(old) || used(now)) return;
  let aside = '';
  let removed = false;
  try {
    if (fs.existsSync(now)) {
      // Nothing of the user's is in it, but it is kept all the same.
      if (hasFiles(now)) {
        const to = `${now}.before-move-${Date.now()}`;
        fs.renameSync(now, to);
        aside = to;
      } else {
        fs.rmdirSync(now);
        removed = true;
      }
    }
    // A data folder carries its own note along, so no interruption separates the two.
    if (note === old) record(note, old);
    fs.mkdirSync(path.dirname(now), { recursive: true });
    fs.renameSync(old, now);
    // For the models: if this is interrupted, the next start sees that the old folder is gone.
    if (note !== old) record(note, old);
  } catch (e) {
    console.warn(`${old} could not be moved to ${now}, so it is used where it is. ${(e as Error).message}`);
    try {
      if (aside && !fs.existsSync(now)) fs.renameSync(aside, now);
      else if (removed) fs.mkdirSync(now, { recursive: true });
    } catch {
    }
  }
}

/** Runs `work` while no other process moves folders. Gives up after `waitMs`, and the old folders are used. */
function alone(waitMs: number, work: () => void): void {
  const lock = path.join(appData(), 'bloodcode-move.lock');
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') {
        // There is no folder to lock in when only models are left to move.
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return;
        fs.mkdirSync(path.dirname(lock), { recursive: true });
        continue;
      }
      try {
        const pid = Number(fs.readFileSync(lock, 'utf8'));
        // An empty file is one that is being written, unless it is old.
        if (pid ? !alive(pid) : Date.now() - fs.statSync(lock).mtimeMs > 10_000) {
          fs.rmSync(lock, { force: true });
          continue;
        }
      } catch {
      }
      if (Date.now() > until) return;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try {
    work();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

/** Where a pending "Bleed out" is noted. It keeps its old name, so that one from before is still carried out. */
export function wipeMarker(): string {
  return path.join(process.platform === 'darwin' || process.platform === 'linux' ? appData() : os.tmpdir(), 'bloodrunner-panic.json');
}

/** Moves the folders of BloodRunner to the new name. Call it before anything reads them. `packaged` also moves the models. */
export function moveOldFolders(packaged: boolean, waitMs = 15_000): void {
  // A wipe that is still pending names the old folders, so they have to stay until it is done.
  if (process.env.BLOOD_PROFILE || fs.existsSync(wipeMarker())) return;
  const [oldData, data] = dataPair();
  const [oldModels, models] = modelsPair();
  const withModels = packaged && process.platform !== 'darwin';
  // Notes a move that an interruption left without one.
  const note = () => {
    if (hasData(data)) record(data, ...oldMoves().map(([old]) => old));
  };
  note();
  if (!fs.existsSync(oldData) && !(withModels && fs.existsSync(oldModels))) return;
  alone(waitMs, () => {
    if (busy(dataFolder())) return;
    move(oldData, data, hasData, oldData);
    if (dataFolder() === oldData && fs.existsSync(oldData)) return;
    if (!withModels) return;
    move(oldModels, models, hasFiles, data);
    try {
      fs.rmdirSync(path.dirname(oldModels));
    } catch {
    }
  });
}
