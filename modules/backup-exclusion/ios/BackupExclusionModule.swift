import ExpoModulesCore

// Keeps the calendars out of iCloud Backup and out of a copy made with a computer.
//
// iOS backs up the app's Documents folder by default. The flag on a folder covers
// everything in it. It is part of the file system and starts out unset on another
// phone, so app/index.tsx sets it on every start.
public class BackupExclusionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackupExclusion")

    // `path` is a plain path without file://. False when it does not exist yet or
    // the flag cannot be set.
    AsyncFunction("exclude") { (path: String) -> Bool in
      var url = URL(fileURLWithPath: path)
      guard FileManager.default.fileExists(atPath: url.path) else { return false }
      do {
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
        return true
      } catch {
        return false
      }
    }
  }
}
