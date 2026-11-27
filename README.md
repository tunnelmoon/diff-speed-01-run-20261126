[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/tunnelmoon/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/tunnelmoon/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

# Diff two texts faster

A faster drop-in for makefun-diff 1.0.0: `solve.js` returns make.fun's own patch
of `{ old, new }` exactly, as one JSON string, and `main.ts` answers every case
in `/input/cases.json` with it.

Speed comes from interning lines to small integers once, keeping the Myers
search's furthest points in flat Int32Array rows instead of one heap object
per path step, and rebuilding the patch by walking those rows backwards. The
search visits the same cells in the same order and makes the same choice at
each, so the edit script it finds is the same as the reference's.

Run it with `node main.ts` (Node 22); `MAKEFUN_INPUT_DIR` and
`MAKEFUN_OUTPUT_DIR` stand in for `/input` and `/output` outside a container.
