import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const FORBIDDEN_EXTS = new Set(['.keystore', '.jks', '.pem', '.key', '.kbc', '.exe', '.apk', '.aab', '.pdb', '.log']);
const FORBIDDEN_FILES = new Set(['config.json', 'r8-mapping.txt', 'obfuscate-dotnet.ps1', 'pack-closed-source.mjs']);
const ALLOWED_DLLS = new Set(['knitcamerasource.dll', 'unitycapturefilter32.dll', 'unitycapturefilter64.dll']);
const TEXT_EXTS = new Set(['.mjs', '.js', '.cs', '.java', '.ps1', '.iss', '.xml', '.json', '.pro', '.cmd', '.bat']);
const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'stage', 'apk-work', 'scratch', 'github-ready']);

const PERSONAL_PATH_RE = /C:\\Users\\[^\\/\s'"]+/i;
const PRIVATE_KEY_RE = /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----\r?\n[A-Za-z0-9+/=]{20,}/;

const hits = [];
let checkedFiles = 0;
let syntaxChecked = 0;

function walk(dir) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(ent.name)) continue;
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      walk(full);
      continue;
    }
    checkedFiles++;
    const lower = ent.name.toLowerCase();
    const ext = extname(lower);
    if (FORBIDDEN_EXTS.has(ext) || FORBIDDEN_FILES.has(lower)) {
      hits.push(`Forbidden artifact committed: ${full}`);
      continue;
    }
    if (ext === '.dll' && !ALLOWED_DLLS.has(lower)) {
      hits.push(`Unexpected DLL committed: ${full}`);
      continue;
    }
    if (TEXT_EXTS.has(ext)) {
      const txt = readFileSync(full, 'utf8');
      if (PERSONAL_PATH_RE.test(txt)) hits.push(`Hardcoded Windows user path in ${full}`);
      if (PRIVATE_KEY_RE.test(txt)) hits.push(`Private key material in ${full}`);
    }
    if (ext === '.mjs' || ext === '.js') {
      execFileSync(process.execPath, ['--check', full], { stdio: 'inherit' });
      syntaxChecked++;
    }
  }
}

walk(ROOT);

if (hits.length > 0) {
  console.error('LEAK & INTEGRITY GUARD FAILED:\n' + hits.map((h) => '  - ' + h).join('\n'));
  process.exit(1);
}

console.log(`Leak & syntax guard PASSED: ${checkedFiles} files scanned, ${syntaxChecked} JS/MJS syntax-checked, 0 leaks.`);
