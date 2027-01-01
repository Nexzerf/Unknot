import { useSyncExternalStore } from "react";

export type ThemeChoice = "system" | "light" | "dark";
export type ScreeningStatus = "clear" | "flagged";

/** Small device-local settings. Kept in localStorage so they are available synchronously. */
export interface Prefs {
  theme: ThemeChoice;
  muted: boolean;
  alertDelayMinutes: number;
  screening: { status: ScreeningStatus; at: number } | null;
}

const KEY = "unknot-prefs";
const DEFAULTS: Prefs = { theme: "system", muted: false, alertDelayMinutes: 3, screening: null };
/** Symptoms change, so a clear screening result is only trusted for a week. */
const SCREENING_VALID_MS = 7 * 86_400_000;

let cached: Prefs | null = null;
const listeners = new Set<() => void>();

function parse(raw: string | null): Prefs {
  if (!raw) return DEFAULTS;
  try {
    const value = JSON.parse(raw) as Partial<Prefs> | null;
    if (!value || typeof value !== "object") return DEFAULTS;
    const { theme, muted, alertDelayMinutes, screening } = value;
    return {
      theme: theme === "light" || theme === "dark" ? theme : "system",
      muted: muted === true,
      alertDelayMinutes:
        typeof alertDelayMinutes === "number" && alertDelayMinutes >= 1 && alertDelayMinutes <= 60
          ? alertDelayMinutes
          : DEFAULTS.alertDelayMinutes,
      screening:
        screening &&
        (screening.status === "clear" || screening.status === "flagged") &&
        typeof screening.at === "number"
          ? { status: screening.status, at: screening.at }
          : null,
    };
  } catch {
    return DEFAULTS;
  }
}

export function getPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULTS;
  if (!cached) {
    try {
      cached = parse(window.localStorage.getItem(KEY));
    } catch {
      cached = DEFAULTS;
    }
  }
  return cached;
}

export function setPrefs(patch: Partial<Prefs>): void {
  cached = { ...getPrefs(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    // Storage may be full or disabled; the setting still applies to this visit.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    cached = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const usePrefs = (): Prefs => useSyncExternalStore(subscribe, getPrefs, () => DEFAULTS);

const noopSubscribe = () => () => undefined;
/** False during server rendering and hydration, true afterwards. */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

export type ScreeningState = "needed" | ScreeningStatus;

export function screeningState(prefs: Prefs, now: number = Date.now()): ScreeningState {
  if (!prefs.screening) return "needed";
  // A red flag stays in force until the user answers the questions again.
  if (prefs.screening.status === "flagged") return "flagged";
  return now - prefs.screening.at < SCREENING_VALID_MS ? "clear" : "needed";
}

/** Runs before first paint so the page never flashes in the wrong theme. */
export const THEME_SCRIPT = `try{var t=(JSON.parse(localStorage.getItem("${KEY}"))||{}).theme;if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){}`;
