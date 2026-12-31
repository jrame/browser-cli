import type { AtmlNode } from './dom';

const alwaysKeep = new Set('button a input select textarea form img label table tr td th thead tbody video audio iframe frame dialog details summary option optgroup header footer'.split(' '));
// Wrappers of running text. A flex or grid item is a separate block instead.
const inlineTags = new Set('span b i strong em code a abbr mark small var bdo cite dfn kbd q samp sub sup time tt'.split(' '));
const roleSuppressedTags = new Set('button a input select textarea'.split(' '));
const redundantRoles: Record<string, string> = { button: 'button', a: 'link', nav: 'navigation', input: 'textbox', select: 'combobox', textarea: 'textbox', form: 'form', img: 'img', dialog: 'dialog', table: 'grid', tr: 'row', td: 'cell', th: 'columnheader', main: 'main', header: 'banner', footer: 'contentinfo', aside: 'complementary' };
const interactiveListeners = new Set('click dblclick mousedown mouseup pointerdown pointerup touchstart touchend keydown keyup keypress input change submit focus blur'.split(' '));
const renderedAttrs = new Set('id role label type name placeholder for disabled data-testid alt checked expanded selected controls haspopup current orientation describedby labelledby value valuenow valuemin valuemax valuetext'.split(' '));

export type AtmlRenderOptions = {
  testIdAttribute?: string;
  // URL-specific rules can differ for nodes extracted from child frames.
  keepTags?: WeakMap<AtmlNode, readonly string[]>;
  keepAttrs?: WeakMap<AtmlNode, readonly string[]>;
};

const normalizeText = (text: string, trimStartOnly = false): string => {
  let normalized = text.replace(/[ \t\n\r\f\v]+/gu, ' ').replace(/^[ \t\n\r\f\v]+/u, '');
  if (!trimStartOnly) normalized = normalized.replace(/[ \t\n\r\f\v]+$/u, '');
  return normalized.replace(/\u00a0/gu, ' ');
};
// Match Python str.strip(), including NEL and the ASCII information separators.
const hasText = (text: string): boolean => /[^\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u.test(text);

/** Render ATML with CLI action references and limits. */
export function renderAtml(tree: AtmlNode, refs: WeakMap<AtmlNode, string>, depth?: number, options: AtmlRenderOptions = {}): string {
  const lines: string[] = [];
  const testIdAttribute = options.testIdAttribute || 'data-testid';
  const isInline = (node: AtmlNode): boolean => !node.kept && !node.block && inlineTags.has(node.tag || '');
  // Lines that the children need at their own level: runs of text and elements.
  const itemCounts = new WeakMap<AtmlNode[], number>();
  const countItems = (children: AtmlNode[]): number => {
    const known = itemCounts.get(children);
    if (known !== undefined) return known;
    let count = 0, text = '';
    const flush = () => {
      if (hasText(text)) count++;
      text = '';
    };
    const visit = (child: AtmlNode): void => {
      if (child.text !== undefined) {
        text += child.text;
      } else if (isInline(child)) {
        for (const nested of child.children || []) visit(nested);
      } else {
        flush();
        if (child.kept || countItems(child.children || [])) count++;
      }
    };
    for (const child of children) visit(child);
    flush();
    itemCounts.set(children, count);
    return count;
  };
  // onlyLevel: the line above already delimits exactly these children.
  const renderChildren = (children: AtmlNode[], indent: number, keptParent = false, onlyLevel = keptParent): void => {
    if (depth !== undefined && indent > depth) return;
    const prefix = '  '.repeat(indent - 1);
    const alone = onlyLevel && countItems(children) < 2;
    let accumulatedText = '';
    const flush = (beforeKeptNode = false) => {
      const normalized = keptParent
        ? accumulatedText.replace(/[ \t\n\r\f\v]+/gu, ' ').replace(/\u00a0/gu, ' ')
        : normalizeText(accumulatedText, beforeKeptNode);
      if (hasText(normalized)) lines.push(prefix + ': ' + normalized);
      accumulatedText = '';
    };
    const visit = (child: AtmlNode, insideInline = false): void => {
      if (child.text !== undefined) {
        if (!hasText(child.text) && child.text.includes('\u00a0')) {
          // NBSP is explicit content; surrounding ASCII whitespace is source
          // indentation, not additional separators between inline fragments.
          accumulatedText += child.text.replace(/[ \t\n\r\f\v]+/gu, '');
        } else if (keptParent || insideInline || accumulatedText || hasText(child.text)) accumulatedText += child.text;
      } else if (isInline(child)) {
        // Flatten inline wrappers in place, retaining boundaries and references
        // belonging to any kept descendants instead of extracting only text.
        for (const nested of child.children || []) visit(nested, true);
      } else {
        flush(!!child.kept);
        render(child, indent, alone);
      }
    };
    for (const child of children) visit(child);
    flush();
  };
  const render = (node: AtmlNode, indent: number, alone = false): void => {
    if (depth !== undefined && indent > depth) return;
    // Depth remains one-based; displayed indentation starts at column zero.
    const prefix = '  '.repeat(indent - 1);
    if (node.text !== undefined) {
      if (hasText(node.text)) lines.push(prefix + ': ' + node.text.replace(/[ \t\n\r\f\v]+/gu, ' ').replace(/\u00a0/gu, ' '));
      return;
    }
    const children = node.children || [];
    if (!node.kept) {
      // Keep the hierarchy: a paragraph, a list item or a comment stays apart
      // from its siblings. A wrapper around a single item, or around everything
      // its parent contains, delimits nothing and is omitted.
      const group = !alone && !!node.tag && countItems(children) > 1;
      if (group) lines.push(prefix + node.tag);
      renderChildren(children, indent + (group ? 1 : 0), false, group || alone);
      return;
    }

    const tag = node.tag || '';
    const attrs = node.attrs || {};
    const ref = refs.get(node);
    const parts: string[] = [];
    if (ref) parts.push(ref);
    if (node.showTag ?? (alwaysKeep.has(tag) || options.keepTags?.get(node)?.includes(tag))) parts.push(tag);
    // A raw line break would start a new ATML line, which reads as another
    // element; attribute values are single-line, like merged text.
    const attrValue = (value: string) => {
      const line = value.replace(/[\r\n\u000b\u000c\u0085\u2028\u2029]+/g, ' ');
      return line.includes(' ') ? `"${line}"` : line;
    };
    // A usable ID is the reference itself. Any other ID of a referenced element
    // (duplicate, numeric...) is shown only when the configuration asks for it.
    const named = !!ref && ref === `:${attrs.id}` && !/^\d+$/.test(attrs.id);
    if (!ref && 'id' in attrs) parts.push(`id=${attrValue(attrs.id)}`);
    if (!('id' in attrs) || (ref && !named)) parts.push(...(node.classes || []).map(value => `.${value}`));
    if (node.tooltip) parts.push('tooltip');
    if (!roleSuppressedTags.has(tag) && attrs.role !== 'button') {
      if ('onclick' in attrs) parts.push('onclick');
      for (const event of (attrs.on || '').split(',')) {
        if (interactiveListeners.has(event)) parts.push(`on:${event}`);
      }
    }
    for (const attr of Object.keys(attrs).sort()) {
      const value = attrs[attr];
      if (attr === 'class' || attr === 'onclick' || attr === 'on') continue;
      if (attr === 'alt' && !value.trim()) continue;
      // Extraction and rendering have separate whitelists in Python. Keep the
      // configured names verbatim: e.g. aria-custom does not authorize custom.
      if (!renderedAttrs.has(attr) && attr !== testIdAttribute && !options.keepAttrs?.get(node)?.includes(attr)) continue;
      if (attr === 'id' && (!ref || named || !options.keepAttrs?.get(node)?.includes('id'))) continue;
      if (attr === 'role' && (roleSuppressedTags.has(tag) || redundantRoles[tag] === value)) continue;
      // Python quotes only values containing a literal space, without JSON escaping.
      parts.push(value === '' || value === 'true' ? attr : `${attr}=${attrValue(value)}`);
    }
    if (node.noPointerBox) parts.push('[pointer-box=none]');
    if (node.box) parts.push(`[box=${node.box.join(',')}]`);
    // Focusable/editable generic nodes may have no other visible attributes.
    if (!parts.length) parts.push(tag);
    const index = lines.push(prefix + parts.join(' '));
    renderChildren(children, indent + 1, true);
    // An element containing a single run of text fits on one line. Attribute
    // values containing spaces are quoted, so ' : ' unambiguously starts text.
    if (lines.length === index + 1 && lines[index].startsWith(prefix + '  : '))
      lines[index - 1] += ' ' + lines.pop()!.slice(prefix.length + 2);
  };
  // The Python generator omits body even when its attributes would keep it.
  if (tree.tag === 'body') {
    const alone = countItems(tree.children || []) < 2;
    for (const child of tree.children || []) render(child, 1, alone);
  } else {
    render(tree, 1, true);
  }
  return lines.join('\n') || '(empty page)';
}
