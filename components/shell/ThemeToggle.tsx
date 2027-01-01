"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { IconButton } from "@/components/glass/Button";
import { setPrefs, useHydrated, usePrefs } from "@/lib/state/prefs";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribe(listener: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

export function ThemeToggle() {
  const { theme } = usePrefs();
  const hydrated = useHydrated();
  const systemDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false,
  );
  const resolved = theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    if (hydrated) document.documentElement.dataset.theme = resolved;
  }, [hydrated, resolved]);

  const toggle = () => {
    const next = resolved === "dark" ? "light" : "dark";
    // Choosing what the system already uses means following the system again.
    setPrefs({ theme: next === (systemDark ? "dark" : "light") ? "system" : next });
  };

  return (
    <IconButton
      label={resolved === "dark" ? "เปลี่ยนเป็นโหมดสว่าง" : "เปลี่ยนเป็นโหมดมืด"}
      onClick={toggle}
    >
      {resolved === "dark" ? (
        <Sun className="size-5" strokeWidth={1.5} />
      ) : (
        <Moon className="size-5" strokeWidth={1.5} />
      )}
    </IconButton>
  );
}
