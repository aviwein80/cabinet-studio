#!/usr/bin/env bash
# Audit Area 6: runs every UI eval against the built app. Needs `npm run build` done and `npm run preview` running
# (http://127.0.0.1:41732). Fixtures: npx tsx audit-scratch/ui/make-fixtures.ts. Output: audit-scratch/ui/results.txt
cd "$(dirname "$0")"
: > results.txt
for f in e6-01-export e6-02-room e6-03-elevation e6-04-openings-quote e6-05-notes-latency e6-06-mm-sweep e6-07-editor e6-08-materials-library e6-09-blocked-export e6-10-part-designer e6-11-batch e6-12-settings-keys e6-13-labels e6-13b-labels-long e6-14-doors e6-15-fill-layout e6-16-tiny-filler e6-17-reflow-names e6-18-dialogs; do
  echo "### $f.mjs" >> results.txt
  node "$f.mjs" >> results.txt 2>&1 || echo "$f ERROR exit $?" >> results.txt
done
grep -cE "^E6\S* PASS" results.txt; grep -cE "^E6\S* FAIL" results.txt; grep -c "ERROR exit" results.txt
