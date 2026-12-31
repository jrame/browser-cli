// Compares two ATML renderings of the same document. References are stable for
// an element's lifetime, so a line comparison follows elements, not positions.

const maxEdits = 1500;
const indentOf = (line: string) => line.length - line.trimStart().length;

type Edit = { type: 'same' | 'add' | 'remove'; line: string; before: number; after: number };

// Myers' O(ND) algorithm on the lines between the common prefix and suffix.
// Indentation is ignored: see markMoves().
function editScript(beforeLines: string[], afterLines: string[]): Edit[] | undefined {
  const before = beforeLines.map(line => line.trimStart()), after = afterLines.map(line => line.trimStart());
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let endA = before.length, endB = after.length;
  while (endA > start && endB > start && before[endA - 1] === after[endB - 1]) { endA--; endB--; }
  const n = endA - start, m = endB - start;
  const same = (a: number, b: number): Edit => ({ type: 'same', line: afterLines[b], before: a, after: b });
  const prefix = after.slice(0, start).map((_, i) => same(i, i));
  const suffix = after.slice(endB).map((_, i) => same(endA + i, endB + i));

  const furthest = new Map<number, number>([[1, 0]]);
  const trace: Map<number, number>[] = [];
  let found = false;
  for (let d = 0; d <= Math.min(n + m, maxEdits) && !found; d++) {
    trace.push(new Map([...furthest].filter(([k]) => Math.abs(k) <= d + 1)));
    for (let k = -d; k <= d; k += 2) {
      if (k > n || k < -m) continue;
      const down = furthest.get(k + 1) ?? -1, right = furthest.get(k - 1) ?? -1;
      let x = k === -d || (k !== d && right < down) ? down : right + 1;
      if (x < 0) continue;
      while (x < n && x - k < m && before[start + x] === after[start + x - k]) x++;
      furthest.set(k, x);
      if (x >= n && x - k >= m) { found = true; break; }
    }
  }
  if (!found) return;

  const middle: Edit[] = [];
  let x = n, y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d], k = x - y;
    const down = v.get(k + 1) ?? -1, right = v.get(k - 1) ?? -1;
    const previousK = d === 0 ? k : k === -d || (k !== d && right < down) ? k + 1 : k - 1;
    const previousX = d === 0 ? 0 : v.get(previousK)!;
    const previousY = d === 0 ? 0 : previousX - previousK;
    while (x > previousX && y > previousY) { x--; y--; middle.push(same(start + x, start + y)); }
    if (d === 0) break;
    if (previousK === k + 1) { y--; middle.push({ type: 'add', line: afterLines[start + y], before: start + x, after: start + y }); }
    else { x--; middle.push({ type: 'remove', line: beforeLines[start + x], before: start + x, after: start + y }); }
  }
  return [...prefix, ...middle.reverse(), ...suffix];
}

type Level = { indent: number; edit: Edit };

/**
 * A wrapper is shown only when it groups several items, so opening a dialog next
 * to the root of an application shifts the whole page under a new `div`. Such
 * lines are unchanged. A line with another parent element has moved instead.
 */
function markMoves(edits: Edit[], before: string[]): { moved: Set<Edit>; unwrapped: Set<Edit> } {
  const moved = new Set<Edit>(), unwrapped = new Set<Edit>();
  const parentOf = (stack: Level[]) => {
    let elements = 0;
    for (let i = stack.length - 1; i >= 0; i--) {
      const edit = stack[i].edit;
      if (edit.type === 'same') return { edit, elements };
      if (!/^[a-z][a-z0-9-]*$/.test(edit.line.trimStart())) elements++;
    }
    return { edit: undefined, elements };
  };
  const inBefore: Level[] = [], inAfter: Level[] = [];
  const enter = (stack: Level[], indent: number, edit: Edit) => {
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = parentOf(stack);
    stack.push({ indent, edit });
    return parent;
  };
  for (const edit of edits) {
    if (edit.type === 'add') {
      enter(inAfter, indentOf(edit.line), edit);
    } else if (edit.type === 'remove') {
      enter(inBefore, indentOf(edit.line), edit);
    } else {
      const from = enter(inBefore, indentOf(before[edit.before]), edit), to = enter(inAfter, indentOf(edit.line), edit);
      if (from.edit !== to.edit || from.elements !== to.elements) moved.add(edit);
      for (const { edit: ancestor } of inBefore) {
        if (ancestor.type === 'remove') unwrapped.add(ancestor);
      }
    }
  }
  return { moved, unwrapped };
}

/**
 * Lines added (`+ `) and removed (`- `), under their unchanged ancestors.
 * Returns an empty list without changes, and undefined when the renderings
 * differ so much that the full snapshot is the better answer.
 */
export function diffAtml(before: string, after: string): string[] | undefined {
  if (before === after) return [];
  const beforeLines = before.split('\n');
  const edits = editScript(beforeLines, after.split('\n'));
  if (!edits) return;
  const { moved, unwrapped } = markMoves(edits, beforeLines);
  const output: string[] = [];
  // Unchanged ancestors of the current line in each rendering, outermost first.
  type Ancestor = { before: number; after: number; line: string; shown: boolean };
  const open: Record<'before' | 'after', Ancestor[]> = { before: [], after: [] };
  const leave = (side: 'before' | 'after', indent: number) => {
    const stack = open[side];
    while (stack.length && stack[stack.length - 1][side] >= indent) stack.pop();
  };
  const write = (sign: '+' | '-', line: string) => {
    const side = sign === '+' ? 'after' : 'before', indent = indentOf(line);
    leave(side, indent);
    for (const ancestor of open[side]) {
      if (!ancestor.shown) output.push('  ' + ancestor.line);
      ancestor.shown = true;
    }
    // Ancestors are indented as in the new rendering.
    const parent = open[side][open[side].length - 1];
    const shift = parent ? parent.after - parent[side] : 0;
    output.push(sign + ' ' + ' '.repeat(Math.max(0, indent + shift)) + line.trimStart());
  };
  // Descendants of a removed element are only counted.
  let removed: { indent: number; index: number; hidden: number } | undefined;
  const closeRemoved = () => {
    if (removed?.hidden) output[removed.index] += ` [+${removed.hidden} line${removed.hidden === 1 ? '' : 's'}]`;
    removed = undefined;
  };
  for (const edit of edits) {
    const indent = indentOf(edit.line);
    if (edit.type === 'add') {
      write('+', edit.line);
    } else if (edit.type === 'remove') {
      if (removed && indent > removed.indent) {
        removed.hidden++;
        continue;
      }
      closeRemoved();
      write('-', edit.line);
      if (!unwrapped.has(edit)) removed = { indent, index: output.length - 1, hidden: 0 };
    } else {
      closeRemoved();
      const previous = beforeLines[edit.before];
      if (moved.has(edit)) {
        write('-', previous);
        write('+', edit.line);
      }
      const level = { before: indentOf(previous), after: indent, line: edit.line, shown: moved.has(edit) };
      leave('before', level.before);
      leave('after', level.after);
      open.before.push(level);
      open.after.push(level);
    }
  }
  closeRemoved();
  const size = output.reduce((total, line) => total + line.length + 1, 0);
  // Small pages can change entirely and still be worth reading as a diff.
  return size > 1000 && size > after.length * 0.7 ? undefined : output;
}
