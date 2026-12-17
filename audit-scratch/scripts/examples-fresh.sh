#!/usr/bin/env bash
# E0-01: the committed examples/sample-job (J1042) is byte-identical to what the current code writes.
# Writes only to a temp dir; never touches examples/.
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT="$(mktemp -d)"
npx tsx scripts/sample.ts "$OUT" >/dev/null
fail=0
for f in $(cd examples/sample-job && find . -type f | sort); do
  if cmp -s "examples/sample-job/$f" "$OUT/$f"; then echo "same  $f"; else echo "DIFF  $f"; fail=1; fi
done
[ "$fail" = 0 ] && echo "E0-01 PASS examples/sample-job matches current output" || { echo "E0-01 FAIL"; exit 1; }
