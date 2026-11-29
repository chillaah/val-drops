// Light/dark theme. Loaded in <head> without defer so the theme is set before
// the page paints (no flash). Follows the system setting until the visitor picks
// one with the toggle; that choice is remembered in localStorage.
(() => {
  const KEY = "theme";
  const COLORS = { light: "#f8f7fc", dark: "#0e0b16" };
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");

  // Storage can throw (private mode, blocked site data); the theme still works for this visit.
  const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const save = (t) => { try { localStorage.setItem(KEY, t); } catch {} };

  function apply(theme) {
    root.dataset.theme = theme;
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = COLORS[theme];
    const b = document.getElementById("theme");
    const label = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
    if (b) { b.setAttribute("aria-label", label); b.title = label; }
  }

  // Switch like iOS does: the whole page cross-fades from one theme to the other, so every
  // colour changes together. Browsers without View Transitions, and visitors who ask for
  // reduced motion, get an instant switch.
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  function switchTo(theme) {
    if (!document.startViewTransition || still.matches || document.visibilityState !== "visible") return apply(theme);
    document.startViewTransition(() => apply(theme));
  }

  const pick = saved();
  apply(pick === "light" || pick === "dark" ? pick : system.matches ? "dark" : "light");
  // Keep following the system until the visitor chooses.
  system.addEventListener("change", (e) => { if (!saved()) switchTo(e.matches ? "dark" : "light"); });

  document.addEventListener("DOMContentLoaded", () => {
    apply(root.dataset.theme); // the toggle didn't exist yet on the first apply
    document.getElementById("theme")?.addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      save(next);
      switchTo(next);
    });
  });
})();
