"use client";

import { useEffect, useSyncExternalStore } from "react";
import { common } from "../content/common";

const key = "theme";
const changed = "webtest-theme";

function subscribe(notify: () => void) {
  window.addEventListener(changed, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(changed, notify);
    window.removeEventListener("storage", notify);
  };
}

function snapshot() {
  try {
    const value = localStorage.getItem(key);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, snapshot, () => "system");

  useEffect(() => {
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <label className="theme-control">
      <span>{common.theme}</span>
      <select value={theme} onChange={({ target }) => {
        try {
          if (target.value === "system") localStorage.removeItem(key);
          else localStorage.setItem(key, target.value);
          window.dispatchEvent(new Event(changed));
        } catch {
          // System colors remain available when browser storage is disabled.
        }
      }}>
        <option value="system">{common.system}</option>
        <option value="light">{common.light}</option>
        <option value="dark">{common.dark}</option>
      </select>
    </label>
  );
}
