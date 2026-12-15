import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installKeyboardInset } from "./lib/keyboard-inset";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");

installKeyboardInset();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
