import { existsSync, mkdirSync, accessSync, constants } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const _here = typeof __dirname === 'string' ? __dirname : dirname(fileURLToPath(import.meta.url));
export const APP_DIR = (
  existsSync(join(_here, 'knit-engine.kbc'))
  || existsSync(join(_here, 'public'))
  || existsSync(join(_here, 'native', 'WinBridge.exe'))
) ? _here : join(_here, '..');

function isDirWritable(dir) {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveDataDir() {
  const customDir = process.env.KNIT_DATA_DIR || process.env.NEXUS_DATA_DIR;
  if (customDir) {
    mkdirSync(customDir, { recursive: true });
    return customDir;
  }
  const lower = APP_DIR.toLowerCase();
  const inProgramFiles = lower.includes('\\program files') || !isDirWritable(APP_DIR);
  if (inProgramFiles) {
    const appData = process.env.APPDATA || process.env.LOCALAPPDATA || APP_DIR;
    const d = join(appData, 'Knit');
    mkdirSync(d, { recursive: true });
    return d;
  }
  return APP_DIR;
}

export const DATA_DIR = resolveDataDir();

export function findBundledTool(...relCandidates) {
  for (const rel of relCandidates) {
    const full = join(APP_DIR, 'tools', rel);
    if (existsSync(full)) return full;
  }
  return null;
}
