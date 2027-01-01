import { Store } from "@/lib/utils/store";

interface DocumentPictureInPicture {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
  readonly window: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPicture;
  }
}

export const isPipSupported = (): boolean =>
  typeof window !== "undefined" && "documentPictureInPicture" in window;

/** The open floating window, or null. */
export const pipWindow = new Store<Window | null>(null);

function copyStyles(target: Document): void {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = target.createElement("style");
      style.textContent = Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n");
      target.head.append(style);
    } catch {
      // Cross-origin sheet: link to it instead of copying the rules.
      if (!sheet.href) continue;
      const link = target.createElement("link");
      link.rel = "stylesheet";
      link.href = sheet.href;
      target.head.append(link);
    }
  }
}

/** Must be called from a click. Resolves false when unsupported or refused. */
export async function openPip(): Promise<boolean> {
  if (!window.documentPictureInPicture) return false;
  if (pipWindow.get()) return true;
  try {
    const opened = await window.documentPictureInPicture.requestWindow({ width: 288, height: 96 });
    copyStyles(opened.document);
    const root = opened.document.documentElement;
    root.lang = "th";
    root.className = document.documentElement.className;
    root.dataset.theme = document.documentElement.dataset.theme ?? "light";
    opened.document.title = "Unknot";
    opened.addEventListener("pagehide", () => pipWindow.set(null), { once: true });
    pipWindow.set(opened);
    return true;
  } catch {
    return false;
  }
}

export const closePip = (): void => pipWindow.get()?.close();
