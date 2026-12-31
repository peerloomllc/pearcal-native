// Enter and Space press a box that works like a button (role "button" or
// "link" with a tabindex), the way they press a real button.
export function addPressKeys () {
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const el = e.target
    if (!el.matches?.('div[tabindex][role=button], [tabindex][role=link]')) return
    e.preventDefault()
    const r = el.getBoundingClientRect()
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }))
  })
}
