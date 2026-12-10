// Compact, zero-dependency QR Code Version 1-10 (Byte mode, ECC-L) SVG generator
// Produces crisp scannable SVG QR codes completely offline.
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGenerator(deg) {
  let poly = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const res = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecLen - 1] = 0;
    for (let j = 0; j < ecLen; j++) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

// [version, totalCodewords, ecPerBlock, numBlocksGroup1, dataPerBlockG1, numBlocksG2, dataPerBlockG2, alignCenters]
const VERSIONS = [
  null,
  [1, 26, 7, 1, 19, 0, 0, []],
  [2, 44, 10, 1, 34, 0, 0, [6, 18]],
  [3, 70, 15, 1, 55, 0, 0, [6, 22]],
  [4, 100, 20, 1, 80, 0, 0, [6, 26]],
  [5, 134, 26, 1, 108, 0, 0, [6, 30]],
  [6, 172, 18, 2, 68, 0, 0, [6, 34]],
  [7, 196, 20, 2, 78, 0, 0, [6, 22, 38]],
  [8, 242, 24, 2, 97, 0, 0, [6, 24, 42]],
  [9, 292, 30, 2, 116, 0, 0, [6, 26, 46]],
  [10, 346, 18, 2, 68, 2, 69, [6, 28, 50]],
];

function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  let ver = 1;
  while (ver <= 10) {
    const v = VERSIONS[ver];
    const dataCap = v[3] * v[4] + v[5] * v[6];
    const headerBytes = ver < 10 ? 2 : 3;
    if (bytes.length + headerBytes <= dataCap) break;
    ver++;
  }
  if (ver > 10) ver = 10;

  const v = VERSIONS[ver];
  const [, , ecLen, nb1, d1, nb2, d2, align] = v;
  const totalData = nb1 * d1 + nb2 * d2;

  // Build bitstream (Byte mode 0100)
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, ver < 10 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataBytes.push(val);
  }
  let padIdx = 0;
  const pads = [0xec, 0x11];
  while (dataBytes.length < totalData) dataBytes.push(pads[padIdx++ & 1]);

  // Split blocks & compute RS EC
  const blocks = [];
  const ecs = [];
  let off = 0;
  for (let i = 0; i < nb1; i++) {
    const blk = dataBytes.slice(off, off + d1);
    off += d1;
    blocks.push(blk);
    ecs.push(rsRemainder(blk, ecLen));
  }
  for (let i = 0; i < nb2; i++) {
    const blk = dataBytes.slice(off, off + d2);
    off += d2;
    blocks.push(blk);
    ecs.push(rsRemainder(blk, ecLen));
  }

  const finalBytes = [];
  const maxD = Math.max(d1, d2);
  for (let i = 0; i < maxD; i++) {
    for (const blk of blocks) if (i < blk.length) finalBytes.push(blk[i]);
  }
  for (let i = 0; i < ecLen; i++) {
    for (const ec of ecs) finalBytes.push(ec[i]);
  }

  // Matrix init
  const size = ver * 4 + 17;
  const mat = Array.from({ length: size }, () => new Int8Array(size)); // 0 empty, 1 black, -1 white
  const isFn = Array.from({ length: size }, () => new Uint8Array(size));
  const setFn = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mat[r][c] = dark ? 1 : -1;
    isFn[r][c] = 1;
  };

  // Finders + separators
  const drawFinder = (tr, tc) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setFn(tr + r, tc + c, inOuter && (border || core));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const r of align) {
    for (const c of align) {
      if (isFn[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i < 9; i++) {
    if (!isFn[8][i]) setFn(8, i, false);
    if (!isFn[i][8]) setFn(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    setFn(8, size - 1 - i, false);
    setFn(size - 1 - i, 8, false);
  }
  setFn(size - 8, 8, true);

  // Version info (ver >= 7)
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const vBits = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  // Place data bits with mask 0 ((r + c) % 2 === 0)
  let bitIdx = 0;
  const totalBits = finalBytes.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFn[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((finalBytes[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
        }
        bitIdx++;
        if ((r + c) % 2 === 0) dark = !dark;
        mat[r][c] = dark ? 1 : -1;
      }
    }
    upward = !upward;
  }

  // Format bits for ECC-L (01) + Mask 0 (000) => data = 0b01000 = 8
  const fmtData = (0b01 << 3) | 0b000;
  let rem = fmtData;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  const fmt = ((fmtData << 10) | rem) ^ 0x5412;
  for (let i = 0; i <= 5; i++) setFn(8, i, ((fmt >> i) & 1) === 1);
  setFn(8, 7, ((fmt >> 6) & 1) === 1);
  setFn(8, 8, ((fmt >> 7) & 1) === 1);
  setFn(7, 8, ((fmt >> 8) & 1) === 1);
  for (let i = 9; i < 15; i++) setFn(14 - i, 8, ((fmt >> i) & 1) === 1);
  for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, ((fmt >> i) & 1) === 1);
  for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, ((fmt >> i) & 1) === 1);

  return mat;
}

export function renderQrSvg(text, sizePx = 180) {
  const mat = encodeQrMatrix(text);
  const n = mat.length;
  const pad = 2;
  const view = n + pad * 2;
  let path = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c] === 1) {
        path += `M${c + pad},${r + pad}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${view} ${view}" shape-rendering="crispEdges"><rect width="${view}" height="${view}" rx="2" fill="#ffffff"/><path d="${path}" fill="#070910"/></svg>`;
}
