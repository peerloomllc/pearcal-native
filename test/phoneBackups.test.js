// Nothing PearCal stores goes into a phone backup or along in a move to a new phone.

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8')
const res = (name) => read('android/app/src/main/res/xml/' + name)

test('Android: every kind of data is left out of cloud backup and of a direct move', () => {
  const part = (name) => res('data_extraction_rules.xml').split(`<${name}>`)[1].split(`</${name}>`)[0]
  for (const rules of [part('cloud-backup'), part('device-transfer'), res('backup_rules.xml')]) {
    for (const d of ['root', 'file', 'database', 'sharedpref', 'external', 'device_root', 'device_file', 'device_database', 'device_sharedpref']) {
      assert.ok(rules.includes(`<exclude domain="${d}" path="." />`), d)
    }
    assert.doesNotMatch(rules, /<include/)
  }
  const manifest = read('android/app/src/main/AndroidManifest.xml')
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/)
  assert.match(manifest, /android:fullBackupContent="@xml\/backup_rules"/)
})

test('iPhone: the data folder is marked before the worklet opens it', () => {
  const shell = read('app/index.tsx')
  const marked = shell.indexOf('await excludeFromBackup(dataDir)')
  assert.ok(marked > 0 && marked < shell.indexOf("sendToWorklet({ method: 'init', dataDir"))
})

test('iPhone: files that are rewritten get the mark again', () => {
  assert.match(read('app/index.tsx'), /writeAsStringAsync\(AUTO_EXPORT_CFG_FILE[^\n]*\n\s*await excludeFromBackup\(AUTO_EXPORT_CFG_FILE\)/)
  const widget = read('ios/PearCal/WidgetCacheModule.swift')
  assert.ok(widget.indexOf('isExcludedFromBackup = true') > widget.indexOf('.write(to: fileURL'))
})
