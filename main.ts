// Bulk IBAN checksum validator (ISO 13616 mod-97), one pass over the bytes.
//
// For each input line: spaces are skipped, a-z is upper-cased, and the
// answer is "<CC> VALID" or "<CC> INVALID" ("XX" when the first two
// non-space characters are not both ASCII letters). An IBAN is valid iff
// its stripped length is 15..34, it matches /^[A-Z]{2}\d{2}[A-Z0-9]+$/,
// and the rearranged number (first four characters moved to the end,
// letters expanded A=10..Z=35) is congruent to 1 mod 97.
//
// The rearrangement is folded into the arithmetic instead of building a
// rearranged string: the body (characters from position 4 on) is
// accumulated left to right, and the head (the first four characters,
// always six expanded digits in a well-formed line) is kept apart. The
// full number is body * 10^6 + head, and 10^6 mod 97 = 27, so the final
// check is (body mod 97) * 27 + head == 1 (mod 97). The body accumulator
// is only reduced once it passes 1e13, far inside float64's exact-integer
// range, so the modulo runs a couple of times per line instead of once
// per character.

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

// Byte classification: -3 newline, -2 space, -1 anything else that can
// never appear in a valid IBAN, 0..9 digit value, 10..35 letter value.
const LUT = new Int16Array(256).fill(-1);
for (let i = 0; i < 10; i++) LUT[48 + i] = i;
for (let i = 0; i < 26; i++) {
  LUT[65 + i] = 10 + i;
  LUT[97 + i] = 10 + i;
}
LUT[32] = -2;
LUT[10] = -3;

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

for (const name of readdirSync(inDir)) {
  if (!name.endsWith('.in')) continue;
  const buf = readFileSync(inDir + '/' + name);
  const n = buf.length;

  let out = Buffer.allocUnsafe(Math.max(65536, n >> 1));
  let o = 0;

  // Per-line state, reset at every newline.
  let pos = 0; // non-space characters seen on this line
  let bad = 0; // pattern or character violation
  let ccBad = 0; // first two non-space chars are not both letters
  let c0 = 88; // 'X'
  let c1 = 88;
  let head = 0; // first four characters, expanded
  let r = 0; // body accumulator, reduced lazily

  const emit = () => {
    if (o + 11 > out.length) {
      const bigger = Buffer.allocUnsafe(out.length * 2);
      out.copy(bigger);
      out = bigger;
    }
    if (ccBad || pos < 2) {
      out[o++] = 88;
      out[o++] = 88;
    } else {
      out[o++] = c0;
      out[o++] = c1;
    }
    out[o++] = 32;
    const valid =
      !bad && pos >= 15 && pos <= 34 && ((r % 97) * 27 + head) % 97 === 1;
    if (valid) {
      out[o++] = 86; // V
      out[o++] = 65; // A
      out[o++] = 76; // L
      out[o++] = 73; // I
      out[o++] = 68; // D
    } else {
      out[o++] = 73; // I
      out[o++] = 78; // N
      out[o++] = 86; // V
      out[o++] = 65; // A
      out[o++] = 76; // L
      out[o++] = 73; // I
      out[o++] = 68; // D
    }
    out[o++] = 10;
    pos = 0;
    bad = 0;
    ccBad = 0;
    head = 0;
    r = 0;
  };

  for (let i = 0; i < n; i++) {
    const b = buf[i];
    const v = LUT[b];
    // Alphanumerics are the overwhelming majority of bytes, so they take
    // the first branch; spaces, newlines and junk fall through below.
    if (v >= 0) {
      pos++;
      if (pos > 4) {
        r = v < 10 ? r * 10 + v : r * 100 + v;
        if (r > 1e13) r %= 97;
      } else if (pos <= 2) {
        if (v >= 10) {
          if (pos === 1) c0 = b & 223;
          else c1 = b & 223;
          head = head * 100 + v;
        } else {
          ccBad = 1;
          bad = 1;
        }
      } else if (v <= 9) {
        head = head * 10 + v;
      } else {
        bad = 1;
      }
    } else if (v === -2) {
      continue;
    } else if (v === -3) {
      emit();
    } else {
      pos++;
      if (pos <= 2) ccBad = 1;
      bad = 1;
    }
  }
  if (n > 0 && buf[n - 1] !== 10) emit();

  const outPath = outDir + '/' + name.slice(0, -3) + '.out';
  try {
    writeFileSync(outPath, out.subarray(0, o));
  } catch {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outPath, out.subarray(0, o));
  }
}
