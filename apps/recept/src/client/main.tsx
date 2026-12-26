import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { initTheme } from "@homelab/ui";
import { App } from "./App";
import "./index.css";

// A new version takes over by itself: the page loads once more when it is there.
registerSW({ immediate: true });
initTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
