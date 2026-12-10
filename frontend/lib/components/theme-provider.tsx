'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  mode: ThemeMode;
  error: string;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = 'insureclaim-theme';

interface ThemeState {
  mode: ThemeMode;
  error: string;
}

function readInitialTheme(): ThemeState {
  if (typeof window === 'undefined') {
    return { mode: 'light', error: '' };
  }

  try {
    const savedMode = window.localStorage.getItem(STORAGE_KEY);
    if (savedMode !== null && savedMode !== 'light' && savedMode !== 'dark') {
      throw new Error('Saved appearance preference is invalid.');
    }
    return { mode: savedMode ?? 'light', error: '' };
  } catch (cause) {
    return {
      mode: 'light',
      error: cause instanceof Error ? cause.message : 'Saved appearance could not be loaded.',
    };
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [{ mode, error }, setState] = useState<ThemeState>(readInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
  }, [mode]);

  function setMode(nextMode: ThemeMode) {
    try {
      window.localStorage.setItem(STORAGE_KEY, nextMode);
      document.documentElement.dataset.theme = nextMode;
      setState({ mode: nextMode, error: '' });
    } catch (cause) {
      setState((current) => ({
        ...current,
        error: cause instanceof Error ? cause.message : 'Appearance preference could not be saved.',
      }));
    }
  }

  return (
    <ThemeContext.Provider value={{ mode, error, setMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider.');
  }
  return context;
}
