'use client';

import React from 'react';
import { en1 } from './en1';
import { en2 } from './en2';
import { te1 } from './te1';
import { te2 } from './te2';
import { hi1 } from './hi1';
import { hi2 } from './hi2';

export type UiLang = 'en' | 'te' | 'hi';
export type ApiLang = 'en-IN' | 'te-IN' | 'hi-IN';
export type TKey = keyof typeof en1 | keyof typeof en2;

const dicts: Record<UiLang, Record<string, string>> = {
  en: { ...en1, ...en2 },
  te: { ...te1, ...te2 },
  hi: { ...hi1, ...hi2 },
};

export const STORAGE_KEY = 'checkout_ui_lang';

export function uiToApiLang(l: UiLang): ApiLang {
  return l === 'te' ? 'te-IN' : l === 'hi' ? 'hi-IN' : 'en-IN';
}

export function apiToUiLang(l: string | null | undefined): UiLang {
  if (l === 'te-IN' || l === 'te') return 'te';
  if (l === 'hi-IN' || l === 'hi') return 'hi';
  return 'en';
}

export function uiLangName(l: UiLang): string {
  return l === 'te' ? 'Telugu' : l === 'hi' ? 'Hindi' : 'English';
}

export function translate(lang: UiLang, key: TKey, vars?: Record<string, string | number>): string {
  let s = dicts[lang][key] ?? dicts.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.split(`{${k}}`).join(String(v));
    }
  }
  return s;
}

export function tFor(lang: UiLang) {
  return (key: TKey, vars?: Record<string, string | number>) => translate(lang, key, vars);
}

interface I18nValue {
  lang: UiLang;
  setLang: (l: UiLang) => void;
  t: (key: TKey, vars?: Record<string, string | number>) => string;
  apiLang: ApiLang;
}

const defaultCtx: I18nValue = {
  lang: 'en',
  setLang: () => undefined,
  t: (key, vars) => translate('en', key, vars),
  apiLang: 'en-IN',
};

const I18nContext = React.createContext<I18nValue>(defaultCtx);

export function I18nProvider({ children, lang: forcedLang }: { children: React.ReactNode; lang?: UiLang }) {
  const [stored, setStored] = React.useState<UiLang>('en');

  React.useEffect(() => {
    try {
      const s = window.localStorage.getItem(STORAGE_KEY);
      if (s === 'te' || s === 'hi' || s === 'en') setStored(s);
    } catch {
      // ignore
    }
  }, []);

  const setLang = React.useCallback((l: UiLang) => {
    setStored(l);
    try {
      window.localStorage.setItem(STORAGE_KEY, l);
    } catch {
      // ignore
    }
  }, []);

  const lang = forcedLang ?? stored;
  const value = React.useMemo<I18nValue>(
    () => ({
      lang,
      setLang,
      t: (key, vars) => translate(lang, key, vars),
      apiLang: uiToApiLang(lang),
    }),
    [lang, setLang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return React.useContext(I18nContext);
}
