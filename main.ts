// Bulk IBAN checksum validator (ISO 13616 mod-97).
//
// Each input line answers "<CC> VALID" or "<CC> INVALID" ("XX" when the
// first two non-space characters are not both ASCII letters). Spaces are
// stripped, a-z is upper-cased, and an IBAN is valid iff its stripped
// length is 15..34, it matches /^[A-Z]{2}\d{2}[A-Z0-9]+$/, and the
// rearranged number (first four characters moved to the end, letters
// expanded A=10..Z=35) is 1 mod 97.
//
// Speed notes:
// - The rearrangement is folded into the arithmetic: the body (from
//   character 4 on) accumulates left to right, the head (first four
//   characters, six expanded digits) is kept apart, and the final check
//   is (body mod 97) * 27 + head == 1 (mod 97), since the full number is
//   body * 10^6 + head and 10^6 mod 97 = 27.
// - The body is consumed in digit runs and letter runs. A run chunk is
//   at most 8 expanded digits and the accumulator is reduced to at most
//   1e7 after every chunk, so it never passes ~1e15 — safely inside
//   float64's exact integers — and the modulo runs per chunk, not per
//   character. (A longer chunk on a large accumulator would overflow
//   exact integer range and silently corrupt the remainder.)
// - A line that is already decided — bad head, junk character, or more
//   than 34 stripped characters — skips to its newline with the native
//   indexOf instead of scanning the rest byte by byte.
// - The common head shape (two letters, two check digits, no leading
//   spaces) is taken in one lookahead instead of four loop turns.
// - Output goes into a preallocated buffer, one write per file.

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

function main() {
  // Byte classification: -1 = can never appear in a valid IBAN,
  // 0..9 digit value, 10..35 letter value (either case).
  const LUT = new Int16Array(256).fill(-1);
  for (let i = 0; i < 10; i++) LUT[48 + i] = i;
  for (let i = 0; i < 26; i++) {
    LUT[65 + i] = 10 + i;
    LUT[97 + i] = 10 + i;
  }

  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const NL = Buffer.from([10]);

  for (const name of readdirSync(inDir)) {
    if (!name.endsWith('.in')) continue;
    const outPath = outDir + '/' + name.slice(0, -3) + '.out';
    let buf = readFileSync(inDir + '/' + name);
    if (buf.length === 0) {
      try {
        writeFileSync(outPath, buf);
      } catch {
        mkdirSync(outDir, { recursive: true });
        writeFileSync(outPath, buf);
      }
      continue;
    }
    // Guarantee a trailing newline so the inner loops can read one byte
    // past the last character of a line without a bounds check.
    if (buf[buf.length - 1] !== 10) buf = Buffer.concat([buf, NL]);
    const n = buf.length;
    let out = Buffer.allocUnsafe(Math.max(65536, n >> 1));
    let o = 0;
    let i = 0;

    while (i < n) {
      let pos = 0; // non-space characters on this line
      let bad = 0;
      let ccBad = 0;
      let c0 = 88; // 'X'
      let c1 = 88;
      let head = 0;
      let r = 0;

      line: {
        // Head fast path: two letters and two check digits with no
        // leading spaces, which is how most lines start. Anything else
        // falls through to the general head loop below.
        if (i + 4 <= n) {
          const v0 = LUT[buf[i]];
          const v1 = LUT[buf[i + 1]];
          const v2 = LUT[buf[i + 2]];
          const v3 = LUT[buf[i + 3]];
          if (
            v0 >= 10 &&
            v1 >= 10 &&
            v2 >= 0 &&
            v2 <= 9 &&
            v3 >= 0 &&
            v3 <= 9
          ) {
            c0 = buf[i] & 223;
            c1 = buf[i + 1] & 223;
            head = (v0 * 100 + v1) * 100 + v2 * 10 + v3;
            pos = 4;
            i += 4;
          }
        }
        // Head: the first four non-space characters.
        while (pos < 4) {
          const b = buf[i++];
          if (b === 10) break line;
          if (b === 32) continue;
          pos++;
          const v = LUT[b];
          if (pos <= 2) {
            if (v < 10) {
              ccBad = 1;
              bad = 1;
              i = buf.indexOf(10, i) + 1;
              break line;
            }
            if (pos === 1) c0 = b & 223;
            else c1 = b & 223;
            head = head * 100 + v;
          } else if (v >= 0 && v <= 9) {
            head = head * 10 + v;
          } else {
            bad = 1;
            i = buf.indexOf(10, i) + 1;
            break line;
          }
        }
        // Body: digit runs and letter runs, reduced in chunks.
        for (;;) {
          const b = buf[i];
          const d = b - 48;
          if ((d >>> 0) < 10) {
            // Digit run, two digits per step when the next byte is also
            // a digit (the common case: digits are ~2/3 of all bytes).
            // The chunk still caps at 8 digits for the float64 bound.
            let k = 0;
            let dd = d;
            for (;;) {
              const d2 = buf[i + 1] - 48;
              if ((d2 >>> 0) < 10 && k < 7) {
                r = r * 100 + dd * 10 + d2;
                i += 2;
                k += 2;
                dd = buf[i] - 48;
                if ((dd >>> 0) >= 10 || k >= 8) {
                  // Grouped layout ("XXXX XXXX"): a space between
                  // digit groups does not end the chunk — skip it and
                  // keep accumulating while the 8-digit cap allows.
                  if (k < 8 && buf[i] === 32) {
                    let j = i + 1;
                    while (buf[j] === 32) j++;
                    const nd = buf[j] - 48;
                    if ((nd >>> 0) < 10) {
                      i = j;
                      dd = nd;
                      continue;
                    }
                  }
                  break;
                }
                continue;
              }
              r = r * 10 + dd;
              i++;
              k++;
              dd = buf[i] - 48;
              if ((dd >>> 0) >= 10 || k >= 8) {
                if (k < 8 && buf[i] === 32) {
                  let j = i + 1;
                  while (buf[j] === 32) j++;
                  const nd = buf[j] - 48;
                  if ((nd >>> 0) < 10) {
                    i = j;
                    dd = nd;
                    continue;
                  }
                }
                break;
              }
            }
            pos += k;
            if (r > 1e7) r %= 97;
            if (pos > 34) {
              bad = 1;
              i = buf.indexOf(10, i) + 1;
              break;
            }
            continue;
          }
          if (b === 32) {
            // Skip a whole run of spaces (doubled/leading/trailing
            // spaces are part of the test mixes) in one go.
            do i++;
            while (buf[i] === 32);
            continue;
          }
          if (b === 10) {
            i++;
            break;
          }
          const v = LUT[b];
          if (v >= 10) {
            // Letter run, two letters (four expanded digits) per step
            // when possible; chunk caps at 4 letters = 8 digits.
            let k = 0;
            let vv = v;
            for (;;) {
              const v2 = LUT[buf[i + 1]];
              if (v2 >= 10 && k < 3) {
                r = r * 10000 + vv * 100 + v2;
                i += 2;
                k += 2;
                vv = LUT[buf[i]];
                if (vv < 10 || k >= 4) {
                  // Same group-space continuation as digit chunks.
                  if (k < 4 && buf[i] === 32) {
                    let j = i + 1;
                    while (buf[j] === 32) j++;
                    const nv = LUT[buf[j]];
                    if (nv >= 10) {
                      i = j;
                      vv = nv;
                      continue;
                    }
                  }
                  break;
                }
                continue;
              }
              r = r * 100 + vv;
              i++;
              k++;
              vv = LUT[buf[i]];
              if (vv < 10 || k >= 4) {
                if (k < 4 && buf[i] === 32) {
                  let j = i + 1;
                  while (buf[j] === 32) j++;
                  const nv = LUT[buf[j]];
                  if (nv >= 10) {
                    i = j;
                    vv = nv;
                    continue;
                  }
                }
                break;
              }
            }
            pos += k;
            if (r > 1e7) r %= 97;
            if (pos > 34) {
              bad = 1;
              i = buf.indexOf(10, i) + 1;
              break;
            }
            continue;
          }
          bad = 1;
          i = buf.indexOf(10, i) + 1;
          break;
        }
      }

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
      if (!bad && pos >= 15 && pos <= 34 && ((r % 97) * 27 + head) % 97 === 1) {
        out[o++] = 86; // VALID
        out[o++] = 65;
        out[o++] = 76;
        out[o++] = 73;
        out[o++] = 68;
      } else {
        out[o++] = 73; // INVALID
        out[o++] = 78;
        out[o++] = 86;
        out[o++] = 65;
        out[o++] = 76;
        out[o++] = 73;
        out[o++] = 68;
      }
      out[o++] = 10;
    }

    try {
      writeFileSync(outPath, out.subarray(0, o));
    } catch {
      mkdirSync(outDir, { recursive: true });
      writeFileSync(outPath, out.subarray(0, o));
    }
  }
}

main();
