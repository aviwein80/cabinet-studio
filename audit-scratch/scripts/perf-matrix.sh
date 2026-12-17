#!/usr/bin/env bash
# Audit Area 8: run perf-job.ts for each size 3x in fresh processes; raw JSON lines go to audit-scratch/findings/perf-raw.jsonl
cd "$(dirname "$0")/../.."
out=audit-scratch/findings/perf-raw.jsonl
: > "$out"
for kind in kitchen bookcase; do
  for n in 10 50 100 200; do
    for rep in 1 2 3; do
      ex=""; [ "$n" = "100" ] && ex="exports"
      timeout 1500 npx tsx audit-scratch/scripts/perf-job.ts $kind $n $ex >> "$out" 2>>/tmp/claude-0/s/474220892681/scratchpad/perf-matrix.err || echo "{\"kind\":\"$kind\",\"cabinets\":$n,\"failed\":\"exit $?\"}" >> "$out"
    done
  done
done
echo '{"done":true}' >> "$out"
