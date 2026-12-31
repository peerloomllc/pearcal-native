import { Popup } from '../../ui-shared/index.js'
import { useLinkConfirm, spacedNumber } from '../../ui-shared/hooks/useLinkConfirm.js'

// Linking a device: the question with the number, or the number alone on the new
// one. Rendered once, over any window.
export function LinkConfirm ({ tokens, db }) {
  const modal = useLinkConfirm(db)
  return modal && (
    <Popup tokens={tokens} {...modal}>
      {modal.number && <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: 2, marginTop: 10, fontVariantNumeric: 'tabular-nums' }}>{spacedNumber(modal.number)}</div>}
    </Popup>
  )
}
