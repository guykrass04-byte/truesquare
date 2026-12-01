// Injected only when the user clicks the toolbar icon (activeTab). Clicking again closes the panel.
import { mountOverlay, type Overlay } from "./ui/overlay";

declare global {
  interface Window {
    __trueSquare?: Overlay;
  }
}

const existing = window.__trueSquare;
if (existing && existing.host.isConnected) {
  existing.destroy();
  window.__trueSquare = undefined;
} else {
  window.__trueSquare = mountOverlay();
}
