import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'

// iPhone only. Android leaves everything out through
// android/app/src/main/res/xml/data_extraction_rules.xml and backup_rules.xml.
const BackupExclusion = requireOptionalNativeModule<{
  exclude(path: string): Promise<boolean>
}>('BackupExclusion')

// Mark a file or folder as left out of iCloud Backup. Never throws: the app must
// start without it. False off iOS or when the path does not exist yet.
export async function excludeFromBackup (path: string): Promise<boolean> {
  if (Platform.OS !== 'ios' || !BackupExclusion) return false
  try {
    return await BackupExclusion.exclude(path.replace(/^file:\/\//, ''))
  } catch {
    return false
  }
}
