// The packages and the font inside the app with their license texts, for About >
// Open source licenses. Every `npm run bundle:ui` writes licenses.json again, so the list
// follows package-lock.json. Commit it when it changes.

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'

// Tools that only build the app. Everything else counts as inside it.
const BUILD_ONLY = /^(@babel\/|babel-|metro|@expo\/(cli|config|metro|prebuild|devcert|env|fingerprint|image-utils|json-file|mcp|osascript|package-manager|plist|schema-utils|sdk|spawn|sudo|ws-tunnel|xcpretty|code-signing)|@react-native\/(codegen|community-cli-plugin|dev-middleware|debugger-frontend|gradle-plugin|babel)|expo-build-properties|expo-modules-autolinking)/

// The folders of every package the app needs, found the way Node looks them up.
function shipped (lock) {
  const found = new Set()
  const folder = (from, name) => {
    for (let dir = from; ; dir = dir.slice(0, Math.max(0, dir.lastIndexOf('/node_modules/')))) {
      const path = `${dir ? dir + '/' : ''}node_modules/${name}`
      if (lock[path]) return path
      if (!dir) return null
    }
  }
  const walk = (from) => {
    for (const name of Object.keys({ ...lock[from].dependencies, ...lock[from].optionalDependencies })) {
      const path = BUILD_ONLY.test(name) ? null : folder(from, name)
      if (!path || found.has(path) || !existsSync(path)) continue
      found.add(path)
      walk(path)
    }
  }
  walk('')
  return [...found]
}

const COPYRIGHT = /^\W*(copyright\s*(\(c\)|©|\d{4})|\(c\)\s*\d{4}).*$/gim

// -> [{ license, texts: [{ packages: ['name version, Copyright ...'], text }] }]
function licenses () {
  const texts = new Map() // packages with the same words share one text
  const add = (license, name, file) => {
    // A file with many names in it stays whole: there the order says who wrote what.
    const names = file.match(COPYRIGHT) || []
    const split = names.length < 4
    // Lines cut at 80 characters flow again, except before a new point.
    const text = (split ? file.replace(COPYRIGHT, '') : file).replace(/\r/g, '').replace(/(\S)[ \t]*\n[ \t]*(?=[a-z("])/gi, '$1 ').replace(/\n\s*\n/g, '\n\n').trim()
    const key = license + text.toLowerCase().replace(/^[^a-z]*(the )?mit license\W*(\(mit\))?/, '').replace(/[^a-z0-9]/g, '')
    if (!texts.has(key)) texts.set(key, { license, packages: [], text })
    texts.get(key).packages.push([name, ...(split ? names.map((n) => n.trim()) : [])].join(', '))
  }

  const without = []
  for (const path of shipped(JSON.parse(readFileSync('package-lock.json', 'utf8')).packages)) {
    const pkg = JSON.parse(readFileSync(`${path}/package.json`, 'utf8'))
    const license = [].concat(pkg.license || pkg.licenses || 'Unknown').map((l) => l.type || l).join(' or ')
    const files = readdirSync(path).filter((f) => /^(licen[sc]e|copying|notice)/i.test(f)).map((f) => `${path}/${f}`)
    if (pkg.name.startsWith('@peerloom/')) files.push('LICENSE') // ours, the same as the app's
    if (files.length) add(license, `${pkg.name} ${pkg.version}`, files.map((f) => readFileSync(f, 'utf8')).join('\n\n'))
    else without.push({ license, pkg })
  }
  // Some packages name their license but leave the text out: they get the usual text.
  for (const { license, pkg } of without) {
    const usual = [...texts.values()].filter((t) => t.license === license).sort((a, b) => b.packages.length - a.packages.length)[0]
    if (!usual) throw new Error(`No license text for ${pkg.name} (${license})`)
    const author = pkg.author?.name || String(pkg.author || '').replace(/\s*[<(].*/, '')
    usual.packages.push(`${pkg.name} ${pkg.version}${author ? `, Copyright (c) ${author}` : ''}`)
  }

  const byLicense = new Map()
  for (const { license, packages, text } of texts.values()) {
    if (!byLicense.has(license)) byLicense.set(license, [])
    byLicense.get(license).push({ packages: [...new Set(packages)].sort(), text })
  }
  const size = (group) => group.texts.reduce((n, t) => n + t.packages.length, 0)
  return [...byLicense].map(([license, texts]) => ({ license, texts })).sort((a, b) => size(b) - size(a))
}

writeFileSync('licenses.json', JSON.stringify(licenses(), null, 1) + '\n')
