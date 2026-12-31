// Shared UI utilities consumed by both the mobile renderer (src/ui/)
// and the desktop renderer (src/ui-desktop/). Pure functions only —
// no React, no DOM. React hooks live alongside in ./hooks/ once D1
// extracts them.

export { parseIcs, icsCalendarName, generateIcs, icsFileGroups, routeIcsImport, fitEvents, MAX_CALENDAR_EVENTS, autoExportFiles, icsFingerprint, planAutoExport } from './lib/ics.js'
export { isEncryptedBackup } from './lib/backupEnvelope.js'
export {
  MAX_COLOR_SEGMENTS,
  MEMBER_PALETTE,
  eventColors,
  memberColorFor,
  memberColorIndexed,
  derivedEventColors,
  stripeBackground,
  leftStripeStyle,
  dotBackground,
  inkOn,
  COLOR_NAMES,
  nameBarStyle,
} from './lib/colors.js'
export {
  expandRecurring,
  stepRecurrenceDate,
  fmtDate,
  parseDate,
  FOREVER_INITIAL_WINDOW_MONTHS,
  planForeverExtensions,
  planDeleteFuture,
  repeatDays,
  withRepeatDays,
  moveRepeatDay,
  sameRepeatDays,
  firstRepeatDate,
} from './lib/recurring.js'
export { formatTime, formatRelativeTime, todayStr, dateStr } from './lib/time.js'
export { birthdayTitle, withBirthdayTitle, parseBirthday, birthdayEvent, listBirthdays } from './lib/birthdays.js'
export { formatBytes } from './lib/bytes.js'
export { eventAddedByName } from './lib/addedBy.js'
export {
  computeEaster,
  getUSFederalHolidays,
  getCanadaHolidays,
  getBitcoinHolidays,
  getUKHolidays,
  getMexicoHolidays,
  getAustraliaHolidays,
  getAustriaHolidays,
  getBrazilHolidays,
  getFranceHolidays,
  getGermanyHolidays,
  getIrelandHolidays,
  getItalyHolidays,
  getJapanHolidays,
  getNetherlandsHolidays,
  getNewZealandHolidays,
  getPakistanHolidays,
  getPolandHolidays,
  getPortugalHolidays,
  getSpainHolidays,
  getSwedenHolidays,
  getSwitzerlandHolidays,
  HOLIDAY_COUNTRIES,
  filterHolidayCountries,
  holidayEventId,
  holidayEvent,
  holidayCalendarIds,
  strayHolidayEvents,
  planHolidayRepair,
} from './lib/holidays.js'

export { useProfile } from './hooks/useProfile.js'
export { useRsvps } from './hooks/useRsvps.js'
export { useGroups } from './hooks/useGroups.js'
export { useEvents } from './hooks/useEvents.js'
export { useHolidayRepair } from './hooks/useHolidayRepair.js'
export { useCalendars } from './hooks/useCalendars.js'
export { useWebCalendars, feedEvents } from './hooks/useWebCalendars.js'
export { useForeverTopUp } from './hooks/useForeverTopUp.js'
export { useWindowKeys, windowProps } from './hooks/useWindowKeys.js'

export { emitter } from './emitter.js'

export { Tour } from './components/Tour.jsx'
export { WhatsNew, readWhatsNew } from './components/WhatsNew.jsx'
export { Popup, PopupHost, ask, tell } from './components/Popup.jsx'
// The three "your calendar is in trouble" notices, shared so a host cannot ship
// without them (#163). Mobile had all three; the shipped v1.0.43 desktop had none.
export {
  GroupNotices, KeylessNotice, SyncHealthNotice, QuorumStalledNotice, BrokenLocalNotice,
  PendingApprovalNotice, RecoveryNotice, fmtSyncAge,
} from './components/GroupNotices.jsx'
