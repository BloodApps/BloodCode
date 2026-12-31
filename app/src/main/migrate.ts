// The app was called BloodRunner. This picks up what an installation under that name left behind.
// Every move is one rename of a folder, so an interrupted move leaves it either here or there, and
// until it happened the old folder is simply used. Nothing is ever deleted or overwritten.
// Node built-ins only, so that the app and `bloodcode` use the same code.
import { execFileSync } from 'node:child_process';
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

/** Folders under the old name that are still there, for "Bleed out". */
export function leftovers(): string[] {
  return pairs().map(([old]) => old).filter((d) => fs.existsSync(d));
}

/** The moves that have happened, as [old, new]. */
export function oldMoves(): [string, string][] {
  return pairs().filter(([old, now]) => !fs.existsSync(old) && fs.existsSync(now));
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

/** Whether the old app, an API server or a download still works in the data folder. */
function busy(dir: string): boolean {
  try {
    if (runs(Number(fs.readlinkSync(path.join(dir, 'SingletonLock')).split('-').pop()), /bloodrunner|electron/i)) return true;
  } catch {
  }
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

function move(old: string, now: string, used: (dir: string) => boolean): void {
  if (!fs.existsSync(old) || used(now)) return;
  try {
    if (fs.existsSync(now)) {
      // Nothing of the user's is in it, but it is kept all the same.
      if (hasFiles(now)) fs.renameSync(now, `${now}.before-move-${Date.now()}`);
      else fs.rmdirSync(now);
    }
    fs.mkdirSync(path.dirname(now), { recursive: true });
    fs.renameSync(old, now);
  } catch (e) {
    console.warn(`${old} could not be moved to ${now}, so it is used where it is. ${(e as Error).message}`);
  }
}

/** Where a pending "Bleed out" is noted. It keeps its old name, so that one from before is still carried out. */
export function wipeMarker(): string {
  return path.join(process.platform === 'darwin' || process.platform === 'linux' ? appData() : os.tmpdir(), 'bloodrunner-panic.json');
}

/** Moves the folders of BloodRunner to the new name. Call it before anything reads them. `packaged` also moves the models. */
export function moveOldFolders(packaged: boolean): void {
  // A wipe that is still pending names the old folders, so they have to stay until it is done.
  if (process.env.BLOOD_PROFILE || fs.existsSync(wipeMarker())) return;
  const [oldData, data] = dataPair();
  if (busy(dataFolder())) return;
  move(oldData, data, hasData);
  if (dataFolder() === oldData && fs.existsSync(oldData)) return;
  if (!packaged || process.platform === 'darwin') return;
  const [oldModels, models] = modelsPair();
  move(oldModels, models, hasFiles);
  try {
    fs.rmdirSync(path.dirname(oldModels));
  } catch {
  }
}
