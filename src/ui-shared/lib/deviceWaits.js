// Shown with a linked device that the others wait for while they move to an
// encrypted store (TODO #268). `waitsFor` and `nickname` come from listLinkedDevices.
export function deviceWaitsText ({ waitsFor, nickname }) {
  const name = nickname?.trim()
  return `${waitsFor === 'update' ? 'Update' : 'Open'} PearCal ${name ? 'on ' + name : 'there'} to finish protecting your linked devices.`
}
