import fs from 'node:fs';
import zlib from 'node:zlib';

const [, , inApk, dexPath, outApk] = process.argv;
if (!inApk || !dexPath || !outApk) {
  console.error('Usage: node pack-apk.mjs <aapt2-unsigned.apk> <classes.dex> <out-unaligned.apk>');
  process.exit(1);
}

// Standard IEEE 802.3 CRC-32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Read all entries from aapt2-generated unsigned APK cleanly (no jar uf, no Data Descriptors!)
function readZipEntries(filePath) {
  const b = fs.readFileSync(filePath);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Invalid input APK: EOCD not found');
  const count = b.readUInt16LE(eocd + 10);
  let cdOff = b.readUInt32LE(eocd + 16);
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (b.readUInt32LE(cdOff) !== 0x02014b50) throw new Error('Corrupt Central Directory');
    const method = b.readUInt16LE(cdOff + 10);
    const compSize = b.readUInt32LE(cdOff + 20);
    const nameLen = b.readUInt16LE(cdOff + 28);
    const extraLen = b.readUInt16LE(cdOff + 30);
    const commentLen = b.readUInt16LE(cdOff + 32);
    const lfhOff = b.readUInt32LE(cdOff + 42);
    const name = b.subarray(cdOff + 46, cdOff + 46 + nameLen).toString('utf8');
    cdOff += 46 + nameLen + extraLen + commentLen;

    if (name.startsWith('META-INF/') || name === 'classes.dex') continue;

    const lfhNameLen = b.readUInt16LE(lfhOff + 26);
    const lfhExtraLen = b.readUInt16LE(lfhOff + 28);
    const dataStart = lfhOff + 30 + lfhNameLen + lfhExtraLen;
    const rawSlice = b.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? Buffer.from(rawSlice)
      : method === 8 ? zlib.inflateRawSync(rawSlice)
      : (() => { throw new Error(`Unsupported compression method ${method} for ${name}`); })();
    entries.push({ name, data });
  }
  return entries;
}

// Store uncompressed: resources.arsc, classes.dex, and already-compressed media (.png/.jpg/.webp)
function shouldStoreUncompressed(name) {
  return name === 'resources.arsc'
    || /^classes\d*\.dex$/.test(name)
    || /\.(png|jpg|jpeg|webp|arsc|so)$/i.test(name);
}

// Write a 100% pure, Gradle-identical ZIP with ZERO Data Descriptors (flags = 0)
function writeCleanApk(entries, targetPath) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;
  // Deterministic DOS date/time (2026-01-01 00:00:00)
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const uncomp = entry.data;
    const store = shouldStoreUncompressed(entry.name);
    const method = store ? 0 : 8;
    const payload = store ? uncomp : zlib.deflateRawSync(uncomp, { level: 9 });
    const crc = crc32(uncomp);
    const verNeed = store ? 10 : 20;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(verNeed, 4);
    lfh.writeUInt16LE(0, 6); // flags = 0 (NO Data Descriptor!)
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(uncomp.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(verNeed, 6);
    cd.writeUInt16LE(0, 8); // flags = 0 (NO Data Descriptor!)
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(dosTime, 12);
    cd.writeUInt16LE(dosDate, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(payload.length, 20);
    cd.writeUInt32LE(uncomp.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);

    localParts.push(lfh, nameBuf, payload);
    cdParts.push(cd, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.writeFileSync(targetPath, Buffer.concat([...localParts, cdBuf, eocd]));
}

const entries = readZipEntries(inApk);
entries.push({ name: 'classes.dex', data: fs.readFileSync(dexPath) });
writeCleanApk(entries, outApk);
console.log(`Packed clean Gradle-standard APK (${entries.length} entries, zero Data Descriptors, uncompressed resources.arsc + classes.dex)`);
