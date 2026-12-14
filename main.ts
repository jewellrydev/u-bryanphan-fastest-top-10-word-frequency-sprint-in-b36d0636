// Fastest Top-10 Word Frequency Sprint in Node.
//
// One pass over the raw input bytes. Words are runs of a-z (the brief
// guarantees lowercase ASCII words separated by whitespace), hashed as
// they are scanned and counted in a custom open-addressing table keyed
// by (length, hash) with a full byte comparison on a match, so hash
// collisions can never merge two different words. No string is created
// for any occurrence: the table stores the offset of each distinct
// word's first occurrence in the input buffer, and only the final ten
// words are ever materialised. The top ten are kept by bounded
// insertion (count descending, then lexicographic ascending on the raw
// bytes), never by sorting every distinct word.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

// Table sized from the input: distinct words are at most one per two
// bytes, and in practice far fewer; grow (rehash) if load passes 0.7.
let cap = 1024;
while (cap < n / 8) cap <<= 1;
let mask = cap - 1;
let starts = new Int32Array(cap); // offset of first occurrence
let lens = new Int32Array(cap);
let counts = new Uint32Array(cap); // 0 marks an empty slot
let hashes = new Int32Array(cap);
let used = new Int32Array(cap); // slot indices, in insertion order
let distinct = 0;
let growAt = (cap * 7) / 10; // rehash once load would pass 0.7

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; } // whitespace between words
  const st = i;
  let h = 0;
  while (i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    h = Math.imul(h ^ c, 16777619); // FNV-style mix, zero basis
    i++;
  }
  const len = i - st;
  if (distinct > growAt) {
    cap <<= 1;
    mask = cap - 1;
    growAt = (cap * 7) / 10;
    const ns = new Int32Array(cap), nl = new Int32Array(cap);
    const nc = new Uint32Array(cap), nh = new Int32Array(cap);
    const nu = new Int32Array(cap);
    for (let k = 0; k < distinct; k++) {
      const o = used[k], hh = hashes[o];
      let idx = (hh ^ (hh >>> 16)) & mask;
      while (nc[idx]) idx = (idx + 1) & mask;
      ns[idx] = starts[o]; nl[idx] = lens[o];
      nc[idx] = counts[o]; nh[idx] = hh; nu[k] = idx;
    }
    starts = ns; lens = nl; counts = nc; hashes = nh; used = nu;
  }
  let idx = (h ^ (h >>> 16)) & mask;
  for (;;) {
    if (!counts[idx]) {
      starts[idx] = st; lens[idx] = len; counts[idx] = 1;
      hashes[idx] = h; used[distinct++] = idx;
      break;
    }
    if (lens[idx] === len && hashes[idx] === h) {
      const s0 = starts[idx];
      let eq = true;
      if (len > 32) {
        // Long words: native memcmp beats a byte loop in JS.
        eq = buf.compare(buf, st, i, s0, s0 + len) === 0;
      } else {
        for (let j = 0; j < len; j++) {
          if (buf[s0 + j] !== buf[st + j]) { eq = false; break; }
        }
      }
      if (eq) { counts[idx]++; break; }
    }
    idx = (idx + 1) & mask;
  }
}

// Lexicographic order on raw bytes; a word that begins another is first.
function lexLess(s1, l1, s2, l2) {
  const m = l1 < l2 ? l1 : l2;
  for (let j = 0; j < m; j++) {
    const d = buf[s1 + j] - buf[s2 + j];
    if (d) return d < 0;
  }
  return l1 < l2;
}

const topC = new Int32Array(10), topS = new Int32Array(10), topL = new Int32Array(10);
let tn = 0;
for (let k = 0; k < distinct; k++) {
  const idx = used[k], cnt = counts[idx];
  if (tn === 10) {
    if (cnt < topC[9]) continue;
    if (cnt === topC[9] && !lexLess(starts[idx], lens[idx], topS[9], topL[9])) continue;
  }
  let pos = tn < 10 ? tn : 9;
  while (pos > 0) {
    const p = pos - 1;
    if (cnt > topC[p] || (cnt === topC[p] && lexLess(starts[idx], lens[idx], topS[p], topL[p]))) {
      if (pos < 10) { topC[pos] = topC[p]; topS[pos] = topS[p]; topL[pos] = topL[p]; }
      pos--;
    } else break;
  }
  topC[pos] = cnt; topS[pos] = starts[idx]; topL[pos] = lens[idx];
  if (tn < 10) tn++;
}

let out = '';
for (let k = 0; k < tn; k++) {
  out += buf.toString('latin1', topS[k], topS[k] + topL[k]) + ' ' + topC[k] + '\n';
}
writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out);
