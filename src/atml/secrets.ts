import type * as playwright from '../../../..';

// Serialized into the page: keep this function self-contained.
export function isPasswordField(element: Element | null): boolean {
  return element instanceof HTMLInputElement &&
    (element.type === 'password' || /\b(?:current|new)-password\b/i.test(element.getAttribute('autocomplete') || ''));
}

/**
 * Whether `fill` writes into a password field, which can be the one of a label.
 * Runs in the utility world, where the engine resolves the field like `fill`.
 */
export function fillsPasswordField(element: Element): boolean {
  return (globalThis as any)[Symbol.for('browser.atml')].fillsPasswordField(element);
}

// Without an answer from the main frame, the text is masked. Firefox can take
// more than two seconds to give it while the page replaces its iframes.
const mainFrameTimeout = 5000;
const childFrameTimeout = 1000;

// Serialized into the utility world, like fillsPasswordField.
function startWatch() {
  const watch = Symbol.for('browser.atml.typing');
  (globalThis as any)[watch]?.();
  const isPassword = (element: Element) => (globalThis as any)[Symbol.for('browser.atml')].fillsPasswordField(element);
  const holdsFrame = () => {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
    return !!element?.matches('iframe, frame, object, embed');
  };
  const fields = new Set<Element>();
  let password = false;
  let enteredFrame = holdsFrame();
  const listener = (event: Event) => {
    const target = event.composedPath()[0];
    if (!event.isTrusted || !(target instanceof Element)) return;
    fields.add(target);
    password ||= isPassword(target);
  };
  // When the focus enters an iframe, Chromium blurs the window and Firefox only
  // the element that had the focus.
  const onFocusChange = (event: Event) => { enteredFrame ||= (event.type === 'blur' && event.target === window) || holdsFrame(); };
  const types = ['keydown', 'beforeinput', 'input'];
  for (const type of types) window.addEventListener(type, listener, true);
  for (const type of ['blur', 'focus']) window.addEventListener(type, onFocusChange, true);
  (globalThis as any)[watch] = () => {
    for (const type of types) window.removeEventListener(type, listener, true);
    for (const type of ['blur', 'focus']) window.removeEventListener(type, onFocusChange, true);
    delete (globalThis as any)[watch];
    // A page can turn a text field into a password field while it is filled.
    return { password: password || [...fields].some(isPassword), enteredFrame: enteredFrame || holdsFrame() };
  };
}

// A document without a watch replaced the one that was watched.
function stopWatch(): { password: boolean, enteredFrame: boolean } | undefined {
  return (globalThis as any)[Symbol.for('browser.atml.typing')]?.();
}

/**
 * Watches which fields receive text, because the page can move the focus at any
 * character. The returned function tells whether one was, or may have been, a
 * password field. Iframes that cannot tell, such as an advertisement that
 * reloads, matter only when the focus entered an iframe.
 */
export async function watchTyping(page: playwright.Page): Promise<() => Promise<boolean>> {
  const frames = page.frames();
  const run = <T>(frame: playwright.Frame, callback: () => T) => {
    const timeout = frame === page.mainFrame() ? mainFrameTimeout : childFrameTimeout;
    return frame.locator(':root').evaluate(callback, undefined, { timeout, world: 'utility' });
  };
  const started = await Promise.all(frames.map(frame => run(frame, startWatch).then(() => true, () => false)));
  return async () => {
    const results = await Promise.all(frames.map((frame, index) => started[index] ? run(frame, stopWatch).catch(() => undefined) : undefined));
    const main = results[frames.indexOf(page.mainFrame())];
    if (!main || results.some(result => result?.password)) return true;
    return main.enteredFrame && (results.includes(undefined) || page.frames().some(frame => !frames.includes(frame)));
  };
}

/** Follows the focus through shadow roots and iframes. */
export async function holdsPasswordFocus(frame: playwright.Frame): Promise<boolean> {
  const handle = await frame.evaluateHandle(() => {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
    return element;
  });
  try {
    const element = handle.asElement();
    if (!element) return false;
    const child = await element.contentFrame();
    return child ? await holdsPasswordFocus(child) : await element.evaluate(isPasswordField);
  } finally {
    await handle.dispose().catch(() => {});
  }
}
