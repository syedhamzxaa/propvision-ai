import { useEffect, useState } from 'react'

export type Theme = 'dark' | 'light'

const KEY = 'pv-theme'

function current(): Theme {
  return document.documentElement.classList.contains('light') ? 'light' : 'dark'
}

/** Dark is the default look; the choice is remembered on this device. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(current)
  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light')
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f6f3ec' : '#0b0b0c')
    try { localStorage.setItem(KEY, theme) } catch { /* private mode */ }
  }, [theme])
  return { theme, toggle: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')) }
}
