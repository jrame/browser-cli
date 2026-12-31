import { test, expect } from '@playwright/test';
import { diffAtml } from '../src/atml/diff';

const page = (...lines: string[]) => lines.join('\n');

test('reports nothing for identical snapshots', () => {
  expect(diffAtml('id=a : Text', 'id=a : Text')).toEqual([]);
});

test('shows additions, removals and replacements under their unchanged ancestors', () => {
  const before = page('form id=todo', '  :task input value=Milk', '  :add button : Add', 'id=list', '  :3 li : Bread', '  :4 li : Eggs', 'footer : 2 items');
  const after = page('form id=todo', '  :task input', '  :add button : Add', 'id=list', '  :3 li : Bread', '  :7 li : Milk', 'footer : 2 items');
  expect(diffAtml(before, after)).toEqual([
    '  form id=todo',
    '-   :task input value=Milk',
    '+   :task input',
    '  id=list',
    '-   :4 li : Eggs',
    '+   :7 li : Milk',
  ]);
});

test('counts the descendants of a removed element instead of listing them', () => {
  const before = page('id=main', '  role=dialog', '    : Delete?', '    :yes button : Yes', '    :no button : No', '  : Body');
  expect(diffAtml(before, page('id=main', '  : Body'))).toEqual(['  id=main', '-   role=dialog [+3 lines]']);
  expect(diffAtml(page('id=main', '  : Body'), before)).toEqual(['  id=main', '+   role=dialog', '+     : Delete?', '+     :yes button : Yes', '+     :no button : No']);
});

test('prints a shared ancestor once and drops unrelated branches', () => {
  const before = page('id=root', '  id=a', '    : 1', '  id=b', '    : same', '  id=c', '    : 1');
  const after = page('id=root', '  id=a', '    : 2', '  id=b', '    : same', '  id=c', '    : 2');
  expect(diffAtml(before, after)).toEqual(['  id=root', '    id=a', '-     : 1', '+     : 2', '    id=c', '-     : 1', '+     : 2']);
});

test('a wrapper that appears or disappears does not change the lines it contains', () => {
  const before = page(':1 header : Top', 'ul', '  :2 li : Bread', '  :3 li : Milk', ':open button : Open');
  const after = page('div', '  :1 header : Top', '  ul', '    :2 li : Bread', '    :3 li : Tea', '  :open button : Open', 'role=dialog', '  : Sure?', '  :yes button : Yes');
  expect(diffAtml(before, after)).toEqual(['+ div', '    ul', '-     :3 li : Milk', '+     :3 li : Tea', '+ role=dialog', '+   : Sure?', '+   :yes button : Yes']);
  expect(diffAtml(after, before)).toEqual(['- div', '  ul', '-   :3 li : Tea', '+   :3 li : Milk', '- role=dialog [+2 lines]']);
  // The wrapper of a list that keeps one item, next to other content.
  expect(diffAtml(page(': Title', 'ul', '  : Milk', '  : Eggs'), page(': Title', ': Milk'))).toEqual(['- ul', '-   : Eggs']);
});

test('a line that moves to another parent is a change', () => {
  expect(diffAtml(page('ul', '  : a', '  : b'), page('ul', '  : a', ': b'))).toEqual(['  ul', '-   : b', '+ : b']);
  expect(diffAtml(page(':a tr', ':b tr', '  : x'), page(':a tr', '  :b tr', '    : x'))).toEqual(['- :b tr', '  :a tr', '+   :b tr']);
  // A named element is content, unlike a bare tag.
  expect(diffAtml(page(': a', ': b'), page('role=dialog', '  : a', '  : b'))).toEqual(['+ role=dialog', '- : a', '+   : a', '- : b', '+   : b']);
});

test('different trees never compare as unchanged, and every line is accounted for', () => {
  let seed = 11;
  const random = (limit: number) => (seed = seed * 48271 % 2147483647) % limit;
  const tree = (indent = 0): string[] => Array.from({ length: 1 + random(3) }, () => {
    const prefix = '  '.repeat(indent);
    return indent < 3 && random(2) ? [prefix + ['div', 'ul', 'role=dialog', ':1 form'][random(4)], ...tree(indent + 1)] : [prefix + ': ' + random(4)];
  }).flat();
  const count = (lines: string[], sign: string) => lines.filter(line => line.startsWith(sign)).length;
  const failures: string[] = [];
  for (let round = 0; round < 2000; round++) {
    const before = tree(), after = tree(), diff = diffAtml(before.join('\n'), after.join('\n'))!;
    const hidden = diff.reduce((total, line) => total + Number(line.match(/ \[\+(\d+) lines?\]$/)?.[1] || 0), 0);
    if ((diff.length === 0) !== (before.join('\n') === after.join('\n')) ||
        count(diff, '+ ') - count(diff, '- ') - hidden !== after.length - before.length ||
        diff.some(line => line.startsWith('+ ') && !after.includes(line.slice(2))))
      failures.push(JSON.stringify({ before, after, diff }));
  }
  expect(failures).toEqual([]);
});

test('added and unchanged lines always rebuild the new snapshot', () => {
  // Deterministic pseudo-random edits, without removed descendants to fold.
  let seed = 7;
  const random = (limit: number) => (seed = seed * 48271 % 2147483647) % limit;
  for (let round = 0; round < 200; round++) {
    const before = Array.from({ length: random(12) }, () => ': ' + random(5));
    const after = Array.from({ length: random(12) }, () => ': ' + random(5));
    const diff = diffAtml(before.join('\n'), after.join('\n'))!;
    const added = diff.filter(line => line.startsWith('+ ')).map(line => line.slice(2));
    const removed = diff.filter(line => line.startsWith('- ')).map(line => line.slice(2));
    const balance = (lines: string[]) => [...lines].sort();
    const lines = (value: string[]) => value.length ? value : [''];
    expect(balance([...lines(before), ...added]), JSON.stringify({ before, after })).toEqual(balance([...lines(after), ...removed]));
  }
});

test('gives up on extensive changes and stays fast on large pages', () => {
  const rows = (prefix: string) => Array.from({ length: 5000 }, (_, i) => `:${prefix}${i} button : ${prefix} ${i}`);
  expect(diffAtml(rows('a').join('\n'), rows('b').join('\n'))).toBeUndefined();
  const large = rows('a');
  const changed = [...large];
  changed.splice(2500, 1, ':new button : New');
  expect(diffAtml(large.join('\n'), changed.join('\n'))).toEqual(['- :a2500 button : a 2500', '+ :new button : New']);
  const start = Date.now();
  diffAtml(rows('a').join('\n'), rows('b').join('\n'));
  expect(Date.now() - start).toBeLessThan(5000);
});
