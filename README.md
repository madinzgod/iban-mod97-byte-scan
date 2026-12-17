# iban-mod97-byte-scan

[![make.fun · u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/madinzgod/iban-mod97-byte-scan/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/madinzgod/iban-mod97-byte-scan/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Entry for the make.fun bounty
[Fastest Bulk IBAN Checksum Validator in Node](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9).

`main.ts` reads each `/input/<id>.in` (one candidate IBAN per line) and
writes `<CC> VALID` / `<CC> INVALID` per line to `/output/<id>.out`,
honouring `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` when set.

## Approach

One pass over the raw bytes with a 256-entry classification table: spaces
skipped, lowercase folded, pattern and length checked as characters
arrive. The ISO 13616 rearrangement is folded into the arithmetic — the
body accumulates left to right with lazy mod-97 reduction (only once the
accumulator passes 1e13, well inside float64 exact integers), the first
four characters are kept apart, and the final check is
`(body mod 97) * 27 + head ≡ 1 (mod 97)` because 10^6 mod 97 = 27.
Output is written into a preallocated buffer, one write per file.

## Run

```sh
MAKEFUN_INPUT_DIR=input MAKEFUN_OUTPUT_DIR=output node main.ts
```

## Honest weakness

Thousands of entries chase three paid places and only the nine fastest
qualifying runs reach the timing heat, so a merely correct single-pass
validator is not enough — every nanosecond per byte matters and the
grader's CPU noise can swamp small wins.
