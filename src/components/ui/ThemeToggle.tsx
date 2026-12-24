"use client";

import React from "react";
import { Sun, Moon, Monitor } from "lucide-react";
import { useTheme } from "@/components/providers/ThemeProvider";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, resolvedTheme, setTheme, cycleTheme } = useTheme();

  if (compact) {
    return (
      <button
        type="button"
        onClick={cycleTheme}
        className="glass-panel inline-flex h-10 w-10 items-center justify-center rounded-xl transition-transform active:scale-95 hover:opacity-90"
        style={{ color: "var(--text)" }}
        title={`Theme: ${theme} (click to switch)`}
        aria-label={`Switch theme (current: ${theme})`}
      >
        {resolvedTheme === "dark" ? (
          <Moon className="h-4 w-4 text-emerald-400" />
        ) : (
          <Sun className="h-4 w-4 text-amber-500" />
        )}
      </button>
    );
  }

  return (
    <div
      className="inline-flex items-center gap-1 rounded-xl p-1"
      style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}
      role="group"
      aria-label="Theme preference"
    >
      {(
        [
          { id: "light", label: "Light", Icon: Sun },
          { id: "dark", label: "Dark", Icon: Moon },
          { id: "system", label: "Auto", Icon: Monitor },
        ] as const
      ).map(({ id, label, Icon }) => {
        const active = theme === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setTheme(id)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all min-h-[34px]"
            style={{
              background: active ? "var(--surface-solid)" : "transparent",
              color: active ? "var(--accent)" : "var(--text-muted)",
              boxShadow: active ? "var(--shadow-sm)" : "none",
            }}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
