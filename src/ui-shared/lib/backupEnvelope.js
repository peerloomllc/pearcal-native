// Pure UI-safe check for an encrypted PearCal backup file (TODO #197).
// Actual encryption and decryption run in the worklet / Electron main via
// src/lib/backupCrypto.js (sodium-native).

export function isEncryptedBackup (rawText) {
  if (typeof rawText !== 'string') return false
  const trimmed = rawText.trim()
  if (!trimmed.startsWith('{')) return false
  try {
    const obj = JSON.parse(trimmed)
    return obj?.app === 'pearcal' && !!obj?.enc && typeof obj.enc.ct === 'string'
  } catch {
    return false
  }
}
