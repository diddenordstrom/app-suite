import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { routes } from "./App";
import { initTheme } from "@homelab/ui";
import { keepTapsDuringTransitions } from "./transitions";
import "./index.css";

registerSW({ immediate: true });
initTheme();
keepTapsDuringTransitions();

const router = createBrowserRouter(routes);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
