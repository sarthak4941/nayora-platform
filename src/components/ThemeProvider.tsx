"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { Moon, Sun, Sparkles } from "lucide-react";
import {
  DEFAULT_THEME,
  THEME_COOKIE_NAME,
  THEME_OPTIONS,
  THEME_STORAGE_KEY,
  ThemeId,
  parseThemeId,
} from "@/lib/theme";

interface ThemeContextValue {
  theme: ThemeId;
  setTheme: (next: ThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: DEFAULT_THEME,
  setTheme: () => {},
});

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

function applyThemeToDom(next: ThemeId) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = next;
  document.documentElement.style.colorScheme = next === "dark" ? "dark" : "light";
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore storage quota errors
  }
  try {
    document.cookie = `${THEME_COOKIE_NAME}=${next}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
  } catch {
    // Ignore cookie write errors
  }
}

export function ThemeProvider({
  initialTheme,
  isAuthenticated,
  children,
}: {
  initialTheme: ThemeId;
  isAuthenticated: boolean;
  children: React.ReactNode;
}) {
  const [theme, setThemeState] = useState<ThemeId>(initialTheme);

  // Synchronize with client storage / server saved preference on mount
  useEffect(() => {
    try {
      const savedLocal = localStorage.getItem(THEME_STORAGE_KEY);
      if (savedLocal) {
        const parsed = parseThemeId(savedLocal);
        if (parsed !== theme) {
          setThemeState(parsed);
          applyThemeToDom(parsed);
        }
      } else {
        applyThemeToDom(theme);
      }
    } catch {
      applyThemeToDom(theme);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setTheme = useCallback(
    (next: ThemeId) => {
      const parsed = parseThemeId(next);
      setThemeState(parsed);
      applyThemeToDom(parsed);

      if (isAuthenticated) {
        fetch("/api/preferences", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ theme: parsed }),
        }).catch(() => {
          // Theme remains applied client-side even if request is interrupted
        });
      }
    },
    [isAuthenticated]
  );

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function ThemeQuickSwitcher({
  compact = false,
  testIdPrefix = "theme-switch",
}: {
  compact?: boolean;
  testIdPrefix?: string;
}) {
  const { theme, setTheme } = useTheme();

  const iconFor = (id: ThemeId) => {
    if (id === "dark") return <Moon className="h-3.5 w-3.5" />;
    if (id === "light") return <Sun className="h-3.5 w-3.5" />;
    return <Sparkles className="h-3.5 w-3.5" />;
  };

  return (
    <div
      role="group"
      aria-label="Global theme selector"
      className="inline-flex items-center rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] p-0.5 shadow-sm"
    >
      {THEME_OPTIONS.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setTheme(opt.id)}
            title={`Switch to ${opt.name} theme`}
            aria-pressed={active}
            data-testid={`${testIdPrefix}-${opt.id}`}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-all ${
              active
                ? "bg-[var(--ny-accent)] text-[var(--ny-accent-ink)] shadow-sm"
                : "text-[var(--ny-text-muted)] hover:text-[var(--ny-text)]"
            }`}
          >
            {iconFor(opt.id)}
            {!compact && <span>{opt.shortLabel}</span>}
          </button>
        );
      })}
    </div>
  );
}
