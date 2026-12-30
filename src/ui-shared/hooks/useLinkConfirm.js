import { useEffect, useState } from 'react'
import { emitter } from '../emitter.js'

const LATE = { title: 'Could not link', text: 'The other device is no longer waiting. Try again.', closeLabel: 'OK' }

// Linking a device (TODO #304). The first device asks, both show the same number.
// Returns the pop-up to show, or null: { title, text, number, confirmLabel,
// onConfirm, closeLabel, onClose }. Rendered once at the root, since the page may
// have been loaded again while the question was open (getPairingStatus).
export function useLinkConfirm (db) {
  const [ask, setAsk] = useState(null)       // the first device: { id, name, platform, number }
  const [number, setNumber] = useState(null) // the new device
  const [late, setLate] = useState(false)

  useEffect(() => {
    if (!db) return
    db.getPairingStatus().then(s => {
      if (s?.confirm) setAsk(s.confirm)
      if (s?.number) setNumber(s.number)
    }).catch(() => {})
    const onConfirm = q => { setLate(false); setAsk(q) }
    const onGone = d => setAsk(a => a?.id === d?.id ? null : a)
    const onNumber = d => setNumber(d?.number ?? null)
    emitter.on('pairingConfirm', onConfirm)
    emitter.on('pairingConfirmGone', onGone)
    emitter.on('pairingNumber', onNumber)
    return () => {
      emitter.off('pairingConfirm', onConfirm)
      emitter.off('pairingConfirmGone', onGone)
      emitter.off('pairingNumber', onNumber)
    }
  }, [db])

  async function answer (yes) {
    setAsk(null)
    const res = await db.answerPairing(ask.id, yes).catch(() => null)
    if (yes && !res?.ok) setLate(true)
  }

  if (ask) {
    return {
      title: 'Link this device?',
      text: `${ask.name || 'Another device'} wants to join your PearCal. Only tap Link if it shows the same number:`,
      number: ask.number,
      confirmLabel: 'Link', onConfirm: () => answer(true),
      closeLabel: 'Cancel', onClose: () => answer(false),
    }
  }
  if (number) {
    return {
      title: 'Almost done',
      text: 'Check that your other device shows the same number, then tap Link there.',
      number,
      closeLabel: 'Cancel', onClose: () => { setNumber(null); db.cancelPairing().catch(() => {}) },
    }
  }
  return late ? { ...LATE, onClose: () => setLate(false) } : null
}

// '482915' as '482 915'.
export const spacedNumber = n => n.slice(0, 3) + ' ' + n.slice(3)
