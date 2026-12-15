import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { LanguageProvider } from "./contexts/LanguageContext.tsx";
import "./index.css";

try {
  const hadController =
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    Boolean(navigator.serviceWorker.controller);

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      window.dispatchEvent(new CustomEvent("sm:sw-update"));
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      window.setInterval(() => {
        registration.update().catch(() => undefined);
      }, 60_000);
    },
  });

  window.__smApplySwUpdate = async () => {
    await updateSW(true);
  };

  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) {
        window.dispatchEvent(new CustomEvent("sm:sw-update"));
      }
    });
  }
} catch {
  // Ignore SW registration errors in restricted contexts
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </ErrorBoundary>
);
