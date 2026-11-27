// Fast drop-in for makefun-diff 1.0.0: run(input) returns make.fun's own patch of
// { old, new }, byte for byte, as one JSON string. Written from the rule in the
// kit's competition.yaml, not from the reference's code: lines cut after every
// "\n", common prefix then suffix kept, Myers greedy search between them with
// the deletion winning ties, hunks with 3 kept lines of context.
//
// Speed comes from three changes over the reference's linked-list search:
// lines are interned to small integers once, so every comparison in the search
// is one integer compare; the search keeps its furthest points in flat
// Int32Array rows instead of one heap object per path step; and the patch is
// rebuilt by walking those rows backwards instead of following a chain of
// path objects. The search visits the same (d, k) cells in the same order and
// makes the same choice at each, so the edit script it finds is the same.

const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function tokenize(text) {
  const parts = text.split('\n');
  const lines = new Array(parts.length);
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines[i] = parts[i] + '\n';
  if (parts[last] !== '') lines[last] = parts[last];
  else lines.length = last;
  return lines;
}

/** The runs of the edit script of a into b: [{ k, c }] in order, same-kind runs merged. */
function editRuns(a, b) {
  const n = a.length;
  const m = b.length;
  // Furthest x reached on each diagonal, one row per d. Row d holds diagonal
  // k at index k + d and stores x + 1, so 0 means that diagonal was never
  // reached at that d and no fill pass is needed (a fresh row reads as all 0).
  const rows = [];
  let row = new Int32Array(1);
  let x = 0;
  while (x < n && x < m && a[x] === b[x]) x++;
  row[0] = x + 1;
  rows.push(row);
  if (x === n && x === m) return [];
  let doneD = -1;
  let doneK = 0;
  outer: for (let d = 1; d <= n + m; d++) {
    const prev = rows[d - 1];
    const plen = prev.length;
    const cur = new Int32Array(2 * d + 1);
    rows.push(cur);
    for (let j = 0, k = -d; j <= 2 * d; j += 2, k += 2) {
      // Deletion: one old line past the furthest point on diagonal k - 1.
      // Insertion: one new line past the furthest point on diagonal k + 1.
      // A move past either text's end is no candidate; the deletion wins ties.
      let xd = -1;
      let xi = -1;
      if (j - 2 >= 0) {
        const pv = prev[j - 2];
        if (pv !== 0 && pv - 1 < n) xd = pv;
      }
      if (j < plen) {
        const pv = prev[j];
        if (pv !== 0 && pv - k - 2 < m) xi = pv - 1;
      }
      if (xd === -1 && xi === -1) continue;
      x = xd >= xi ? xd : xi;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      cur[j] = x + 1;
      if (x === n && y === m) {
        doneD = d;
        doneK = k;
        break outer;
      }
    }
  }
  if (doneD === -1) throw new Error('makefun-diff: the search ended without reaching both ends');
  // Walk the rows backwards: at (d, k) the step in was a deletion from k - 1
  // or an insertion from k + 1, by the same comparison the forward search made.
  const rev = [];
  let k = doneK;
  for (let d = doneD; d >= 1; d--) {
    const cur = rows[d];
    const prev = rows[d - 1];
    const j = k + d;
    const xc = cur[j] - 1;
    let xd = -1;
    let xi = -1;
    let postDel = -1;
    let postIns = -1;
    if (j - 2 >= 0) {
      const pv = prev[j - 2];
      if (pv !== 0 && pv - 1 < n) {
        xd = pv;
        postDel = pv;
      }
    }
    if (j < prev.length) {
      const pv = prev[j];
      if (pv !== 0 && pv - k - 2 < m) {
        xi = pv - 1;
        postIns = pv - 1;
      }
    }
    let post;
    let op;
    if (xd >= xi) {
      op = DELETE;
      post = postDel;
      k = k - 1;
    } else {
      op = INSERT;
      post = postIns;
      k = k + 1;
    }
    const snake = xc - post;
    if (snake > 0) rev.push({ k: KEEP, c: snake });
    rev.push({ k: op, c: 1 });
  }
  const s0 = rows[0][0] - 1;
  if (s0 > 0) rev.push({ k: KEEP, c: s0 });
  rev.reverse();
  const runs = [];
  for (const r of rev) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.k === r.k) last.c += r.c;
    else runs.push({ k: r.k, c: r.c });
  }
  return runs;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.charCodeAt(line.length - 1) === 10 ? op + line : op + line + '\n%\n';
}

/** make.fun's own patch of input.old into input.new. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const a = tokenize(input.old);
  const b = tokenize(input.new);
  const n = a.length;
  const m = b.length;
  // Intern every distinct line once, so the search compares integers.
  const ids = new Map();
  const ai = new Int32Array(n);
  const bi = new Int32Array(m);
  let next = 0;
  for (let i = 0; i < n; i++) {
    let id = ids.get(a[i]);
    if (id === undefined) {
      id = next++;
      ids.set(a[i], id);
    }
    ai[i] = id;
  }
  for (let i = 0; i < m; i++) {
    let id = ids.get(b[i]);
    if (id === undefined) {
      id = next++;
      ids.set(b[i], id);
    }
    bi[i] = id;
  }
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && ai[prefix] === bi[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && ai[n - 1 - suffix] === bi[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push({ k: KEEP, c: prefix });
  runs.push(...editRuns(ai.subarray(prefix, n - suffix), bi.subarray(prefix, m - suffix)));
  if (suffix > 0) runs.push({ k: KEEP, c: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.k === KEEP) {
      o += r.c;
      p += r.c;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.k === DELETE) {
      c.dels += r.c;
      o += r.c;
      deleted += r.c;
    } else {
      c.ins += r.c;
      p += r.c;
      inserted += r.c;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', a[at]));
  }
  return out.join('');
}
