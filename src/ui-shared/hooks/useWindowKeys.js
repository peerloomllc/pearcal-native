import { useEffect, useRef } from 'react'

const REACHABLE = 'button:not(:disabled), input:not(:disabled), textarea, select, a[href], [tabindex="0"]'

// A window over the app (DESIGN-RULES.md, 10): it takes the focus so a screen
// reader announces it, keeps the Tab key inside, closes on Esc and gives the focus
// back. Only the window on top listens. Mark its box with windowProps(name).
export function useWindowKeys (box, onEsc) {
  const before = useRef(document.activeElement)
  const esc = useRef(onEsc); esc.current = onEsc
  useEffect(() => {
    if (box.current && !box.current.contains(document.activeElement)) box.current.focus({ preventScroll: true })
    const onKey = (e) => {
      if (!box.current || [...document.querySelectorAll('[data-popup]')].pop() !== box.current) return
      // Esc first closes a list of suggestions that is open in a field.
      if (e.key === 'Escape' && !e.target.matches?.('[role=combobox][aria-expanded=true]')) { e.preventDefault(); e.stopImmediatePropagation(); esc.current?.() }
      if (e.key !== 'Tab') return
      const all = [...box.current.querySelectorAll(REACHABLE)].filter(el => el.getClientRects().length)
      const at = all.indexOf(document.activeElement)
      if (!all.length || (e.shiftKey ? at <= 0 : at === all.length - 1 || at < 0)) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0])?.focus() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      if (before.current?.isConnected && before.current !== document.body) before.current.focus({ preventScroll: true })
    }
  }, [])
}

export const windowProps = name => ({ 'data-popup': '', tabIndex: -1, role: 'dialog', 'aria-modal': true, 'aria-label': name })
