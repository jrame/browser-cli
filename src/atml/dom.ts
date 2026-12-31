// Runs inside Playwright's isolated utility world. Do not import Node modules here.
export type DomOptions = {
  keep_attrs: string[]; keep_tags: string[]; remove_selectors: string[]; class_regex?: string;
  testIdAttribute: string; boxes?: boolean;
};
export type AtmlNode = {
  tag?: string; text?: string; attrs?: Record<string, string>; classes?: string[];
  kept?: boolean; actionable?: boolean; nativeRef?: string; documentId?: string; key?: number;
  children?: AtmlNode[]; box?: number[]; block?: boolean; tooltip?: boolean; showTag?: boolean; noPointerBox?: boolean;
};
export type NativeRegistration = { ref: string; documentId: string; key: number };
export type DomHost = {
  register(element: Element): NativeRegistration;
  accessibleName(element: Element, isIgnored: (element: Element) => boolean): string;
};

export function extractAtmlDom(root: Element, options: DomOptions, host: DomHost): AtmlNode {
  root.dispatchEvent(new Event('__browser_atml_refresh__', { bubbles: true, composed: true }));
  const alwaysKeep = new Set('button a input select textarea form img label table tr td th thead tbody video audio iframe frame dialog details summary option optgroup header footer'.split(' '));
  const stateClasses = new Set('active disabled hidden open closed selected checked error warning success focused collapsed expanded current loading highlighted'.split(' '));
  const componentClasses = new Set('nav menu sidebar header footer breadcrumb submit close toggle form input field img'.split(' '));
  const omitted = new Set('meta link style script noscript svg path g circle rect'.split(' '));
  // Filter the original names before shortening aria-* (as the historical
  // HTML extractor did), so bare label/expanded/etc. are not implicitly kept.
  const allowedAttrs = new Set('id name alt role type value data-testid placeholder for disabled checked onclick aria-label aria-labelledby aria-describedby aria-expanded aria-controls aria-haspopup aria-selected aria-current aria-orientation class'.split(' '));
  const rangeRoles = new Set('progressbar meter slider spinbutton'.split(' '));
  const rangeAttrs = new Set('aria-valuenow aria-valuemin aria-valuemax aria-valuetext'.split(' '));
  const usefulRoles = new Set('button link navigation nav dialog alert tab tabpanel tablist menu menuitem menubar checkbox radio switch slider spinbutton textbox combobox searchbox option progressbar meter tree treeitem grid row cell columnheader rowheader toolbar tooltip banner main complementary contentinfo form search region status log marquee timer alertdialog figure img heading separator'.split(' '));
  // Keep an explicit progressbar role: the progress tag itself is flattened.
  const redundantRoles: Record<string, string> = {
    button: 'button', a: 'link', nav: 'navigation', input: 'textbox', select: 'combobox', option: 'option',
    textarea: 'textbox', table: 'grid', tr: 'row', td: 'cell', th: 'columnheader', form: 'form',
    main: 'main', header: 'banner', footer: 'contentinfo', aside: 'complementary', dialog: 'dialog',
    img: 'img', figure: 'figure', h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading',
    h5: 'heading', h6: 'heading', hr: 'separator',
  };
  const interactiveListeners = new Set('click dblclick mousedown mouseup pointerdown pointerup touchstart touchend keydown keyup keypress input change submit focus blur'.split(' '));
  const interactiveRoles = new Set('button link tab menuitem menuitemcheckbox menuitemradio checkbox radio switch slider spinbutton textbox combobox searchbox option treeitem'.split(' '));
  for (const attr of options.keep_attrs) allowedAttrs.add(attr);
  allowedAttrs.add(options.testIdAttribute);
  const classPattern = options.class_regex ? new RegExp(options.class_regex) : undefined;
  const hasContent = (node: AtmlNode): boolean => !!node.text?.trim() || !!node.attrs?.alt?.trim() || !!node.attrs?.label || !!node.children?.some(hasContent);
  // Validate once so a typo never silently hides a site-specific rule.
  for (const selector of options.remove_selectors) root.ownerDocument.querySelector(selector);
  // Python str.split() includes Unicode whitespace and preserves duplicate
  // classes, unlike DOMTokenList. FEFF is not whitespace in Python.
  const relevantClasses = (element: Element, tag: string): string[] => (element.getAttribute('class') || '')
    .split(/[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/u).filter(Boolean).filter(value => {
    if (classPattern?.test(value)) return true;
    const parts = value.toLowerCase().split(/[-_]/);
    return parts.some(part => stateClasses.has(part) || (!['button', 'a'].includes(tag) && componentClasses.has(part)));
  });
  // A name can come from elsewhere in the document (aria-labelledby), so the
  // ancestors count too, up to the ones that also contain the named element.
  const isRemovedFrom = (named: Element) => (element: Element) => options.remove_selectors.some(selector => {
    const removed = element.closest(selector);
    return !!removed && !removed.contains(named);
  });
  const visit = (node: Node): AtmlNode | undefined => {
    if (node.nodeType === Node.TEXT_NODE) {
      // These are the actual characters removed by the Python-embedded JS.
      // Keep NBSP intact until the renderer's final normalization step.
      const text = (node.nodeValue || '').replace(/[\u202a\u202c]/g, '');
      if (!text) return;
      // Line breaks and indentation are content in preformatted text.
      if (node.parentElement && /^(?:pre|break-spaces)/.test(getComputedStyle(node.parentElement).whiteSpace)) {
        const children: AtmlNode[] = [];
        text.split('\n').forEach((line, index) => {
          if (index) children.push({ tag: 'br', block: true, children: [] });
          if (line) children.push({ text: line.replace(/\t/g, '  ').replace(/ /g, '\u00a0') });
        });
        return children.length === 1 && children[0].text ? children[0] : { tag: 'span', block: false, children };
      }
      return { text };
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    if (omitted.has(tag) || options.remove_selectors.some(selector => element.matches(selector))) return;
    const style = getComputedStyle(element);
    if (style.display === 'none') return;
    // The outer display controls text boundaries; inline-block/flex/grid do not
    // introduce spaces, while BR remains a line break even with inline display.
    // Items side by side in a flex row read as one line, stacked ones do not.
    const parentStyle = element.parentElement ? getComputedStyle(element.parentElement) : undefined;
    const inRow = !!parentStyle && /flex/.test(parentStyle.display) && parentStyle.flexDirection.startsWith('row');
    const block = tag === 'br' || (!inRow && !/^(inline($|[- ])|contents$)/.test(style.display));
    const assigned = element.tagName === 'SLOT' ? (element as HTMLSlotElement).assignedNodes({ flatten: true }) : [];
    const childNodes = element instanceof HTMLTextAreaElement ? [] : assigned.length ? assigned : element.shadowRoot ? Array.from(element.shadowRoot.childNodes) : Array.from(element.childNodes);
    // A descendant can opt back into visibility: drop only the hidden element
    // and its own text.
    if (style.visibility !== 'visible') {
      const children = childNodes.filter(child => child.nodeType === Node.ELEMENT_NODE).map(visit).filter(child => !!child);
      return children.length ? { tag, block, children } : undefined;
    }
    const attrs: Record<string, string> = {};
    const rangeControl = rangeRoles.has(element.getAttribute('role') || '');
    let tooltip = false;
    for (const attr of Array.from(element.attributes)) {
      // Python ATML represents tooltip presence, including empty attributes.
      if (attr.name === 'title' || attr.name.startsWith('data-tooltip')) {
        tooltip = true;
        continue;
      }
      if (attr.name === 'data-has-listener' || attr.name === 'data-browser-atml-listeners') continue;
      // Read the current DOM strings, including invalid values. Do not infer
      // percentages, default bounds or a value for indeterminate progress.
      if (allowedAttrs.has(attr.name) || (rangeControl && rangeAttrs.has(attr.name)))
        attrs[attr.name] = attr.name === 'onclick' ? '' : attr.value;
    }
    // Shortening happens after all raw attributes have been collected: an
    // aria-label overrides a configured bare label regardless of DOM order.
    for (const name of Object.keys(attrs)) {
      if (!name.startsWith('aria-')) continue;
      attrs[name.slice(5)] = attrs[name];
      delete attrs[name];
    }
    if ('role' in attrs && (!usefulRoles.has(attrs.role) || redundantRoles[tag] === attrs.role)) delete attrs.role;
    // Show a type only when it changes behaviour. A button without a type
    // submits its form, so that default is made explicit; outside a form
    // every button type behaves alike. A missing or invalid input type is text.
    if (element instanceof HTMLButtonElement) {
      if (element.form && element.type !== 'button') attrs.type = element.type;
      else delete attrs.type;
    } else if (element instanceof HTMLInputElement && element.type === 'text') {
      delete attrs.type;
    }
    // A textarea has no value attribute in HTML: its current value is rendered
    // as its text content instead (see children below), never duplicated.
    if (element instanceof HTMLTextAreaElement) delete attrs.value;
    else if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement) {
      // An empty control has no value worth showing.
      if (!element.value) delete attrs.value;
      else attrs.value = element instanceof HTMLInputElement && (element.type === 'password' || /\b(?:current|new)-password\b/i.test(element.getAttribute('autocomplete') || '')) ? '****' : element.value;
      if ('checked' in element) {
        if (element.checked) attrs.checked = 'true';
        else delete attrs.checked;
      }
    }
    if (element instanceof HTMLOptionElement) {
      if (element.selected) attrs.selected = 'true';
      else delete attrs.selected;
    }
    const classes = relevantClasses(element, tag);
    const listeners = [element.getAttribute('data-has-listener'), element.getAttribute('data-browser-atml-listeners')]
      .filter(Boolean).join(',').split(',').filter(value => interactiveListeners.has(value));
    for (const event of interactiveListeners) {
      if (event !== 'click' && element.hasAttribute(`on${event}`)) listeners.push(event);
    }
    // Keep onclick distinct from addEventListener metadata, including on
    // semantic tags; only the renderer suppresses redundant event markers.
    if (listeners.length) attrs.on = [...new Set(listeners)].join(',');
    // Native controls and semantic targets also work with delegated listeners.
    // Do not treat every descendant of a listener as interactive: frameworks
    // commonly delegate at the document or application root.
    const actionable = element.matches('button,input:not([type="hidden"]),select,textarea,summary,option,a[href],area[href],label[for],audio[controls],video[controls]') ||
      interactiveRoles.has(element.getAttribute('role') || '') || 'onclick' in attrs || !!attrs.on ||
      (element instanceof HTMLElement && ((element.isContentEditable && !element.parentElement?.isContentEditable) ||
        (element.hasAttribute('tabindex') && element.tabIndex >= 0)));
    // An ID is shown only as a reference: on actionable elements, and on forms.
    const referenced = actionable || (tag === 'form' && !!attrs.id);
    if (!referenced && !options.keep_attrs.includes('id')) delete attrs.id;
    const kept = alwaysKeep.has(tag) || options.keep_tags.includes(tag) || 'id' in attrs || 'role' in attrs ||
      options.testIdAttribute in attrs || 'onclick' in attrs || !!attrs.on || tooltip || !!classes.length ||
      actionable || options.keep_attrs.some(attr => attr in attrs);
    const showTag = alwaysKeep.has(tag) || options.keep_tags.includes(tag);
    const result: AtmlNode = { tag, attrs, classes, kept, actionable: referenced, tooltip, block, showTag, children: [] };
    // A reference identifies a target, not a promise of pointer actionability.
    // Preserve zero-size keyboard inputs and report geometry separately from
    // CSS visibility, focusability, hit testing and Playwright's live checks.
    const keyboardInput = element.matches('input:not([type="hidden"]),textarea,[role="textbox"],[role="searchbox"]') ||
      (element instanceof HTMLElement && element.isContentEditable);
    if (keyboardInput && !Array.from(element.getClientRects()).some(rect => rect.width > 0 && rect.height > 0))
      result.noPointerBox = true;
    if (kept) {
      const identity = host.register(element);
      result.nativeRef = identity.ref;
      result.documentId = identity.documentId;
      result.key = identity.key;
      if (options.boxes) {
        const rect = element.getBoundingClientRect();
        result.box = [rect.x, rect.y, rect.width, rect.height].map(Math.round);
      }
    }
    // Its child text is only the default value; show what the user typed.
    if (element instanceof HTMLTextAreaElement && element.value) result.children!.push({ text: element.value });
    for (const child of childNodes) {
      const extracted = visit(child);
      if (extracted) result.children!.push(extracted);
    }
    // Drop source indentation at boundaries, but retain explicit NBSP spacers,
    // including a span whose only content is &nbsp;.
    const indentation = (node: AtmlNode) => node.text !== undefined && !node.text.trim() && !node.text.includes('\u00a0');
    while (result.children!.length && indentation(result.children![0])) result.children!.shift();
    while (result.children!.length && indentation(result.children![result.children!.length - 1])) result.children!.pop();
    // Icon-only controls are named by an SVG title, a tooltip or another element.
    // Show that name when nothing visible in the snapshot identifies the target.
    if (actionable && !attrs.label) {
      const control = element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement;
      const named = control ? !!element.labels?.length || !!attrs.placeholder || !!attrs.alt || (element instanceof HTMLInputElement && ['submit', 'button', 'reset'].includes(element.type) && !!attrs.value) : hasContent(result);
      const name = named ? '' : host.accessibleName(element, isRemovedFrom(element)).trim();
      if (name) attrs.label = name;
    }
    return result;
  };
  return visit(root) || { children: [] };
}
