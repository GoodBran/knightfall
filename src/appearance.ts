import { useLayoutEffect, useState } from 'react'

export type Appearance = 'system' | 'light' | 'dark'
const key = 'knightfall.v1.appearance'
const system = window.matchMedia('(prefers-color-scheme: dark)')

function preference(): Appearance {
  try {
    const saved = localStorage.getItem(key)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    /* Storage can be disabled. */
  }
  return 'system'
}

function apply(mode: Appearance) {
  const dark = mode === 'system' ? system.matches : mode === 'dark'
  document.documentElement.dataset.appearance = dark ? 'dark' : 'light'
  document
    .querySelector('meta[name=color-scheme]')
    ?.setAttribute('content', mode === 'system' ? 'light dark' : mode)
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#08090c' : '#f9fafc')
}

// Paint the loading view in the chosen appearance while the deck loads.
apply(preference())

export function useAppearance() {
  const [mode, setMode] = useState(preference)
  useLayoutEffect(() => {
    const sync = () => apply(mode)
    const update = (e: StorageEvent) => {
      if (e.key === key || e.key === null) setMode(preference())
    }
    sync()
    system.addEventListener('change', sync)
    window.addEventListener('storage', update)
    return () => {
      system.removeEventListener('change', sync)
      window.removeEventListener('storage', update)
    }
  }, [mode])
  function change(next: Appearance) {
    setMode(next)
    try {
      if (next === 'system') localStorage.removeItem(key)
      else localStorage.setItem(key, next)
    } catch {
      /* Keep the choice for this session. */
    }
  }
  return { mode, change }
}
