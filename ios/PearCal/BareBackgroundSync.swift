import BackgroundTasks
import React

@objc(PearCalBGSync)
class BareBackgroundSync: RCTEventEmitter {
  // The running shell, if there is one. iOS used to end the app soon after it
  // was left, so a task always came with a cold start, which asks
  // checkPendingBGSync. Now the app sleeps (src/iosSleep.js) and a task wakes
  // it, so the shell has to be told.
  private static weak var shared: BareBackgroundSync?
  private var hasListeners = false

  override init() {
    super.init()
    BareBackgroundSync.shared = self
  }

  @objc override func supportedEvents() -> [String] { return ["bgSyncTask", "bgSyncLimit"] }
  override func startObserving() { hasListeners = true }
  override func stopObserving() { hasListeners = false }

  // iOS gives a sync about 30 s. The app stays connected for 10 s after the
  // limit (src/iosSleep.js), so the limit leaves room for that.
  private static func tellShell() {
    DispatchQueue.main.async { send("bgSyncTask") }
    DispatchQueue.main.asyncAfter(deadline: .now() + 12) { send("bgSyncLimit") }
  }

  private static func send(_ name: String) {
    guard let shell = shared, shell.hasListeners else { return }
    shell.sendEvent(withName: name, body: nil)
  }

  static let refreshIdentifier = "com.pearcal.bgsync"
  static let processingIdentifier = "com.pearcal.bgprocessing"
  // Lock guards all access to pendingTask and expirationTimer (accessed from BGTask callback + JS thread)
  private static let lock = NSLock()
  private static var pendingTask: BGTask?
  private static var expirationTimer: Timer?

  // --- BGAppRefreshTask (short ~25s sync, fires every ~15 min) ---
  static func handleBGTask(_ task: BGAppRefreshTask) {
    lock.lock()
    pendingTask = task
    lock.unlock()
    // Schedule on main runloop so Timer fires even if no RN JS loop is running yet
    DispatchQueue.main.async {
      let timer = Timer.scheduledTimer(withTimeInterval: 25, repeats: false) { _ in
        lock.lock()
        pendingTask?.setTaskCompleted(success: false)
        pendingTask = nil
        expirationTimer = nil
        lock.unlock()
      }
      lock.lock()
      expirationTimer = timer
      lock.unlock()
    }
    task.expirationHandler = {
      lock.lock()
      expirationTimer?.invalidate()
      expirationTimer = nil
      pendingTask?.setTaskCompleted(success: false)
      pendingTask = nil
      lock.unlock()
    }
    scheduleNextRefresh()
    tellShell()
  }

  // --- BGProcessingTask (long sync, runs when charging + WiFi) ---
  static func handleProcessingTask(_ task: BGProcessingTask) {
    lock.lock()
    pendingTask = task
    lock.unlock()
    // Allow up to 120s for full Hyperswarm reconnect + replication
    DispatchQueue.main.async {
      let timer = Timer.scheduledTimer(withTimeInterval: 120, repeats: false) { _ in
        lock.lock()
        pendingTask?.setTaskCompleted(success: false)
        pendingTask = nil
        expirationTimer = nil
        lock.unlock()
      }
      lock.lock()
      expirationTimer = timer
      lock.unlock()
    }
    task.expirationHandler = {
      lock.lock()
      expirationTimer?.invalidate()
      expirationTimer = nil
      pendingTask?.setTaskCompleted(success: false)
      pendingTask = nil
      lock.unlock()
    }
    scheduleNextProcessing()
    tellShell()
  }

  static func scheduleNextRefresh() {
    let request = BGAppRefreshTaskRequest(identifier: refreshIdentifier)
    request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
    try? BGTaskScheduler.shared.submit(request)
  }

  static func scheduleNextProcessing() {
    let request = BGProcessingTaskRequest(identifier: processingIdentifier)
    request.earliestBeginDate = Date(timeIntervalSinceNow: 60 * 60) // every ~1 hour
    request.requiresNetworkConnectivity = true
    try? BGTaskScheduler.shared.submit(request)
  }

  @objc func checkPendingBGSync(
    _ resolve: RCTPromiseResolveBlock,
    reject: RCTPromiseRejectBlock
  ) {
    BareBackgroundSync.lock.lock()
    let hasPending = BareBackgroundSync.pendingTask != nil
    BareBackgroundSync.lock.unlock()
    resolve(hasPending)
  }

  // Called from JS when sync completes. No-op if no BGTask is pending (e.g. sync triggered by foreground action).
  @objc func completeBGSync(_ success: NSNumber) {
    BareBackgroundSync.lock.lock()
    BareBackgroundSync.expirationTimer?.invalidate()
    BareBackgroundSync.expirationTimer = nil
    BareBackgroundSync.pendingTask?.setTaskCompleted(success: success.boolValue)
    BareBackgroundSync.pendingTask = nil
    BareBackgroundSync.lock.unlock()
  }

  @objc override static func requiresMainQueueSetup() -> Bool { return false }
}
