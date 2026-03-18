(() => {
  "use strict";

  function lcsTable(a, b) {
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] =
          a[i - 1] === b[j - 1]
            ? dp[i - 1][j - 1] + 1
            : Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
    return dp;
  }

  function diffLines(oldText, newText) {
    const a = oldText.split("\n");
    const b = newText.split("\n");
    const dp = lcsTable(a, b);
    const ops = [];
    let i = a.length, j = b.length;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
        ops.push({ op: "equal", line: a[i - 1], oldLineNo: i, newLineNo: j });
        i--; j--;
      } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
        ops.push({ op: "add", line: b[j - 1], newLineNo: j });
        j--;
      } else {
        ops.push({ op: "remove", line: a[i - 1], oldLineNo: i });
        i--;
      }
    }
    ops.reverse();
    return ops;
  }

  function makeHunks(ops, contextLines = 3) {
    const changed = [];
    ops.forEach((op, idx) => { if (op.op !== "equal") changed.push(idx); });
    if (changed.length === 0) return [];
    const hunks = [];
    let hStart = null, hEnd = null;
    for (const idx of changed) {
      const s = Math.max(0, idx - contextLines);
      const e = Math.min(ops.length - 1, idx + contextLines);
      if (hStart === null) { hStart = s; hEnd = e; }
      else if (s <= hEnd + 1) { hEnd = e; }
      else { hunks.push(ops.slice(hStart, hEnd + 1)); hStart = s; hEnd = e; }
    }
    if (hStart !== null) hunks.push(ops.slice(hStart, hEnd + 1));
    return hunks;
  }

  function diffStats(ops) {
    let added = 0, removed = 0;
    for (const op of ops) {
      if (op.op === "add") added++;
      if (op.op === "remove") removed++;
    }
    return { added, removed };
  }

  window.__artifactDiff = { diffLines, makeHunks, diffStats };
})();
