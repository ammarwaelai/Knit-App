import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let raw = '1.0.1-beta';
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) {
    raw = pkg.version.trim();
  }
} catch {}

export const RAW_VERSION = raw;
const m = raw.match(/^(\d+\.\d+\.\d+)(?:-(.+))?$/);
const base = m ? m[1] : raw;
const preRaw = m && m[2] ? m[2] : '';
const preTitle = preRaw
  ? preRaw
      .split(/[-.]+/)
      .filter(Boolean)
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
      .join(' ')
  : '';

export const APP_VERSION = preTitle ? `Knit v${base} ${preTitle}` : `Knit v${base}`;
export const APP_VERSION_UPPER = preRaw ? `KNIT v${base} ${preRaw.toUpperCase()}` : `KNIT v${base}`;
export const APP_FILE_TAG = preTitle ? `v${base}-${preTitle.replace(/\s+/g, '-')}` : `v${base}`;
