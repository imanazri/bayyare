/**
 * Keeps bottom sheets and dialogs above the on-screen keyboard on phones.
 *
 * iOS Safari doesn't resize the page when the keyboard opens: only the visual viewport shrinks,
 * so anything fixed to the bottom (our bottom sheets) ends up under the keyboard, with the focused
 * field behind its toolbar. This publishes, on <html>:
 * - `--keyboard-inset`: how much of the layout viewport's bottom the keyboard covers (px);
 * - `--visual-height`: the visible height (px);
 * - `data-keyboard` while the keyboard is up.
 * `.keyboard-aware` panels (styles.css) use them to sit on top of the keyboard and fit above it.
 * Android Chrome resizes the page itself (`interactive-widget=resizes-content` in index.html), so
 * the inset stays 0 there. Desktop browsers never set it.
 */
export function installKeyboardInset(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  let frame = 0;

  const update = () => {
    frame = 0;
    const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    // Small differences are browser chrome (the URL bar collapsing), not a keyboard.
    const open = inset > 80;
    root.style.setProperty("--keyboard-inset", `${open ? Math.round(inset) : 0}px`);
    root.style.setProperty("--visual-height", `${Math.round(vv.height)}px`);
    if (open !== root.hasAttribute("data-keyboard")) {
      root.toggleAttribute("data-keyboard", open);
      // Once the panel has moved, bring the focused field back into view inside it.
      if (open) {
        requestAnimationFrame(() => {
          const el = document.activeElement;
          if (el instanceof HTMLElement && el !== document.body) {
            el.scrollIntoView({ block: "nearest" });
          }
        });
      }
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };

  vv.addEventListener("resize", schedule);
  vv.addEventListener("scroll", schedule);
  update();
}
