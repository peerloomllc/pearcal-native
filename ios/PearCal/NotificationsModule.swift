import UserNotifications

@objc(PearCalNotifications)
class NotificationsModule: NSObject {

  private static var permissionRequested = false

  private static func ensurePermission() {
    guard !permissionRequested else { return }
    permissionRequested = true
    UNUserNotificationCenter.current().requestAuthorization(
      options: [.alert, .sound, .badge]
    ) { _, _ in }
  }

  @objc func schedule(
    _ opts: NSDictionary,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    NotificationsModule.ensurePermission()
    guard
      let id = opts["id"] as? Int,
      let request = NotificationsModule.request("\(id)", opts)
    else {
      reject("INVALID_ARGS", "Missing required fields", nil)
      return
    }

    UNUserNotificationCenter.current().add(request) { error in
      if let error = error {
        reject("SCHEDULE_ERROR", error.localizedDescription, error)
      } else {
        resolve(nil)
      }
    }
  }

  private static func request(_ identifier: String, _ opts: NSDictionary) -> UNNotificationRequest? {
    guard
      let fireAtMs = opts["fireAt"] as? Double,
      let title = opts["title"] as? String
    else { return nil }
    let body = opts["body"] as? String ?? ""
    let tab = opts["tab"] as? String ?? ""
    let eventId = opts["eventId"] as? String ?? ""

    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = .default
    content.userInfo = ["tab": tab, "eventId": eventId]

    let fireDate = Date(timeIntervalSince1970: fireAtMs / 1000.0)
    let components = Calendar.current.dateComponents(
      [.year, .month, .day, .hour, .minute, .second],
      from: fireDate
    )
    let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
    return UNNotificationRequest(identifier: identifier, content: content, trigger: trigger)
  }

  // The whole list of reminders. Those waiting that are not in it are removed and
  // only new ones are added. One already shown stays on the screen.
  @objc func setReminders(
    _ list: NSArray,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    var wanted: [UNNotificationRequest] = []
    let now = Date().timeIntervalSince1970 * 1000
    for case let opts as NSDictionary in list {
      guard let fireAt = opts["fireAt"] as? Double, fireAt > now else { continue }
      let eventId = opts["eventId"] as? String ?? ""
      if let r = NotificationsModule.request("rem|\(eventId)|\(Int64(fireAt))", opts) { wanted.append(r) }
    }
    if !wanted.isEmpty { NotificationsModule.ensurePermission() }
    let center = UNUserNotificationCenter.current()
    center.getPendingNotificationRequests { pending in
      let ids = Set(wanted.map { $0.identifier })
      var before: [String: UNNotificationRequest] = [:]
      var stale: [String] = []
      for p in pending {
        // Not reminders: "now-" ones and the morning summary.
        if p.identifier.hasPrefix("now-") || (900000..<900100).contains(Int(p.identifier) ?? 0) { continue }
        if ids.contains(p.identifier) { before[p.identifier] = p } else { stale.append(p.identifier) }
      }
      center.removePendingNotificationRequests(withIdentifiers: stale)
      let done = DispatchGroup()
      for r in wanted {
        if let b = before[r.identifier]?.content, b.title == r.content.title, b.body == r.content.body { continue }
        done.enter()
        center.add(r) { _ in done.leave() }
      }
      done.notify(queue: .main) { resolve(nil) }
    }
  }

  @objc func cancel(
    _ notifId: NSNumber,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    let idStr = "\(notifId.intValue)"
    UNUserNotificationCenter.current().removePendingNotificationRequests(
      withIdentifiers: [idStr]
    )
    UNUserNotificationCenter.current().removeDeliveredNotifications(
      withIdentifiers: [idStr]
    )
    resolve(nil)
  }

  @objc func postNow(
    _ opts: NSDictionary,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    NotificationsModule.ensurePermission()
    let id = opts["id"] as? Int ?? Int.random(in: 1_000_000...9_999_999)
    let title = opts["title"] as? String ?? "PearCal"
    let body = opts["body"] as? String ?? ""
    let tab = opts["tab"] as? String ?? ""
    let groupSettingsId = opts["groupSettingsId"] as? String ?? ""

    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = .default
    content.userInfo = ["tab": tab, "groupSettingsId": groupSettingsId]

    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)
    let request = UNNotificationRequest(
      identifier: "now-\(id)",
      content: content,
      trigger: trigger
    )
    UNUserNotificationCenter.current().add(request) { _ in resolve(nil) }
  }

  @objc func getPermission(
    _ resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      switch settings.authorizationStatus {
      case .authorized, .provisional, .ephemeral:
        resolve("granted")
      default:
        resolve("denied")
      }
    }
  }

  @objc static func requiresMainQueueSetup() -> Bool { return false }
}
