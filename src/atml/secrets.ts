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
