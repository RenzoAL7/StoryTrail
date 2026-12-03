import { useEffect, useState } from 'react';

export type ThemePreference = 'auto' | 'day' | 'sunset' | 'night';
export type Theme = 'day' | 'sunset' | 'night';

/** Local hours at which each automatic theme starts: light, then sunset, then dark. */
export const DAY_STARTS = 8;
export const SUNSET_STARTS = 17;
export const NIGHT_STARTS = 20;

export const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'day', label: 'Claro' },
  { value: 'sunset', label: 'Atardecer' },
  { value: 'night', label: 'Oscuro' },
  { value: 'auto', label: 'Según la hora' },
];

function themeAt(date: Date): Theme {
  const hour = date.getHours();
  if (hour < DAY_STARTS || hour >= NIGHT_STARTS) return 'night';
  return hour >= SUNSET_STARTS ? 'sunset' : 'day';
}

/** Applies the theme to <html>; in automatic mode it follows the device clock while the app is open. */
const BAR_COLOR: Record<Theme, string> = { day: '#FAF6EE', sunset: '#F6D9BD', night: '#14191C' };

export function useTheme(preference: ThemePreference): void {
  const [byClock, setByClock] = useState<Theme>(() => themeAt(new Date()));

  useEffect(() => {
    const update = () => setByClock(themeAt(new Date()));
    update();
    const timer = window.setInterval(update, 60_000);
    // Timers are throttled in background tabs, so check again on return.
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  const theme = preference === 'auto' ? byClock : preference;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[theme]);
  }, [theme]);
}
