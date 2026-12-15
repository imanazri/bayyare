import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installKeyboardInset } from "./lib/keyboard-inset";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

installKeyboardInset();

// A tab opened before a deploy asks for chunks that no longer exist (now a 404). Reload once to pick
// up the new build, at most every 10 s so a real outage can't loop.
window.addEventListener("vite:preloadError", (event) => {
  const key = "chunk-reload-at";
  const last = Number(sessionStorage.getItem(key) ?? 0);
  if (Date.now() - last < 10_000) return;
  sessionStorage.setItem(key, String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
