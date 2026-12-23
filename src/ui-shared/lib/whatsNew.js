// What's new pop-up: which release notes to show after an update
// (../proposals/2026-12-22-whats-new.md in the suite folder). Shared by every
// PeerLoom app: edit it in peerloom-release/whats-new and copy it to the apps
// with whats-new/copy.sh. check-release-pipeline.sh fails on an old copy.
//
// entries: whats-new.json, newest first: [{ version, sections: [{ title, items }] }].

const parts = (v) => String(v || '').split('.').map((n) => parseInt(n, 10) || 0)
export function compareVersions (a, b) {
  const x = parts(a)
  const y = parts(b)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0)
  return 0
}

const isFixes = (title) => /\bfix/i.test(title)
// A release with only bug fixes does not open the window: its notes come with
// the next one that has something new.
const worthShowing = (entry) => entry.sections.some((s) => !isFixes(s.title) && s.items.length)

// The sections of several versions as one list per heading: new features
// first, bug fixes last.
export function mergeSections (entries) {
  const by = new Map()
  for (const e of entries) for (const s of e.sections) by.set(s.title, [...(by.get(s.title) || []), ...s.items])
  const rank = (t) => (/^new/i.test(t) ? 0 : /^improve/i.test(t) ? 1 : isFixes(t) ? 3 : 2)
  return [...by].map(([title, items]) => ({ title, items })).sort((a, b) => rank(a.title) - rank(b.title))
}

// What to do when the app opens. seen: the version kept from last time, or
// null; used: whether this device was in use before now (null seen and not
// used is a new install). Returns { sections, seen }: sections to show, or
// null, and the version to keep. Keep it at once when there is nothing to
// show, and once the window is open when there is.
export function whatsNew (entries, { version, seen = null, used = true }) {
  if (!seen && !used) return { sections: null, seen: version }
  const known = entries.filter((e) => compareVersions(e.version, version) <= 0)
  const fresh = seen
    ? known.filter((e) => compareVersions(e.version, seen) > 0)
    : known.filter((e) => compareVersions(e.version, version) === 0)
  if (!fresh.some(worthShowing)) return { sections: null, seen }
  return { sections: mergeSections(fresh), seen: version }
}

// '**Bold.** Rest' as [{ text, bold }].
export function boldParts (item) {
  return String(item).split('**').map((text, i) => ({ text, bold: i % 2 === 1 })).filter((p) => p.text)
}
