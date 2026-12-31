// The three notices that tell a user their calendar is in trouble, built once
// and rendered by both hosts.
//
// #163 audit (proposals/2026-08-08-desktop-ui-parity.md): all three existed on
// mobile only. Checked against the shipped v1.0.43 desktop build, none of
// "This group can't sync on this device", "hasn't synced in" or "Waiting for
// owner approval" appeared anywhere in it — so on desktop a broken calendar
// simply went quiet. That is the failure #155 was written to end, reintroduced
// on the other host by omission.
//
// They are SHARED rather than ported because they are pure presentation over
// data both UIs already receive: `group.keyless` and `group.syncHealth` come
// from listGroups/getGroup, and pendingApproval arrives as an event both hosts
// already bridge. Porting them twice would repeat the mistake that created the
// gap.
//
// Host-neutral by construction:
//   - colours arrive as a `theme` object, since mobile has `colors.text.primary`
//     and desktop has `tokens.text`. Neither vocabulary wins.
//   - NO icon import. Mobile has @phosphor-icons and desktop has no icon
//     library at all, so an icon is an optional node the host passes in. The
//     notice must read correctly with none, and it does.
//   - no BottomSheet, no modal, no host layout primitive. Each returns a plain
//     block the caller drops into its own list.

// `fg` names a color of the theme.
const RED    = { fg: 'error', bg: '#E5484D1A', border: '#E5484D55' }
const AMBER  = { fg: 'warn', bg: '#F5A62333', border: '#F5A62366' }
const NEUTRAL = { fg: 'warn', bg: '#F5C47422', border: '#F5C47466' }

// Coarse on purpose (#155). The judgement is "has this been quiet for days", so
// minutes and seconds would imply a precision the 48h threshold does not have.
export function fmtSyncAge (ms) {
  if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return 'a while'
  const days = Math.floor(ms / 86400000)
  if (days >= 14) return Math.floor(days / 7) + ' weeks'
  if (days >= 2) return days + ' days'
  const hours = Math.floor(ms / 3600000)
  return hours >= 1 ? hours + ' hours' : 'a while'
}

function Notice ({ tone, theme, icon, title, children, footer }) {
  return (
    <div style={{
      background: tone.bg, border: `1px solid ${tone.border}`, borderRadius: 10,
      padding: '10px 12px', marginBottom: 12,
      display: 'flex', gap: 10, alignItems: 'flex-start',
    }}>
      {icon ? <span style={{ flexShrink: 0, marginTop: 1, lineHeight: 1, color: theme[tone.fg] }}>{icon}</span> : null}
      <div style={{ flex: 1, fontSize: 12, color: theme.text, lineHeight: 1.4 }}>
        <div style={{ fontWeight: 600, marginBottom: 2 }}>{title}</div>
        <div>{children}</div>
        {footer ? <div style={{ marginTop: 4, fontSize: 12 }}>{footer}</div> : null}
      </div>
    </div>
  )
}

/**
 * TODO #124 — this device holds no block-encryption key for an encrypted group,
 * so it sits on the raw-groupKey swarm topic while every keyed peer is on the
 * domain-separated one. It will never sync, and every invite it mints omits
 * `enc=`, quietly breaking whoever accepts it. A fresh invite from a current
 * member is the only cure and nothing used to say so.
 *
 * Renders nothing unless the group is actually flagged, so callers can drop it
 * in unconditionally.
 */
export function KeylessNotice ({ group, theme, icon = null }) {
  if (!group?.keyless) return null
  const certain = group.keyless.certainty === 'certain'
  return (
    <Notice tone={RED} theme={theme} icon={icon} footer={'Group ID: ' + group.id}
      title={certain ? "This group can't sync on this device" : "This group hasn't synced since you joined"}>
      {certain
        ? 'It is encrypted and this device is missing the key, so it cannot reach the other members.'
        : 'It may be encrypted with a key this device is missing, or the others may simply be offline.'}
      {' '}Ask a member to send you a fresh invite link, then paste it into Join Group to repair it.
    </Notice>
  )
}

/**
 * #155 — a shared calendar going quiet used to be completely invisible.
 * Reported from the field: a five-member group stopped syncing, the app said
 * nothing, and the user repaired it by creating a NEW group and moving every
 * event across, which meant re-inviting everyone.
 *
 * Suppressed when KeylessNotice is already saying it, so the two cannot stack.
 */
export function SyncHealthNotice ({
  group, theme, icon = null,
  onRetrySync = null, retryBusy = false, retryMessage = '',
}) {
  if (!group || group.keyless) return null
  if (group.calendarHealth?.state === 'quorum-stalled' || group.calendarHealth?.state === 'broken-local') return null
  if (group.syncHealth?.state !== 'stale') return null
  const never = group.syncHealth.reason === 'never-synced'
  return (
    <Notice tone={AMBER} theme={theme} icon={icon}
      title={never
        ? "This calendar hasn't synced yet"
        : "This calendar hasn't synced in " + fmtSyncAge(group.syncHealth.sinceMs)}
      footer={retryMessage || null}>
      {never
        ? 'Nothing has arrived from the other members since you joined.'
        : 'Nothing has arrived from the other members for a while.'}
      {' '}They may simply be offline. If they are using it and you still see this,
      try syncing again or ask one of them for a fresh invite link.
      {onRetrySync ? (
        <div style={{ marginTop: 8 }}>
          <button onClick={e => { e.stopPropagation(); onRetrySync() }} disabled={retryBusy}
            style={{
              background: theme.warn, color: theme.ink, border: 'none', borderRadius: 8,
              padding: '6px 14px', fontSize: 13, cursor: retryBusy ? 'default' : 'pointer',
              opacity: retryBusy ? 0.6 : 1, fontFamily: 'inherit',
            }}>
            {retryBusy ? 'Syncing…' : 'Try syncing now'}
          </button>
        </div>
      ) : null}
    </Notice>
  )
}

/**
 * #156 - a shared calendar whose signing quorum is stalled (too many signers
 * lost or unreachable). The owner can reset it in place: events and members
 * carry over to a fresh calendar log automatically.
 */
export function QuorumStalledNotice ({
  group, isOwner = false, theme, icon = null,
  onReset = null, resetBusy = false, resetError = '',
}) {
  if (!group || group.keyless || group.brokenAt != null) return null
  if (group.calendarHealth?.state !== 'quorum-stalled') return null
  return (
    <Notice tone={RED} theme={theme} icon={icon}
      title="This calendar is stuck and can't save changes"
      footer={resetError || null}>
      {isOwner
        ? 'Too many signing devices are unreachable. Resetting this calendar moves your events and members to a fresh copy automatically.'
        : 'Too many signing devices are unreachable. Ask the calendar owner to reset it in Group Settings.'}
      {isOwner && onReset ? (
        <div style={{ marginTop: 8 }}>
          <button onClick={e => { e.stopPropagation(); onReset() }} disabled={resetBusy}
            style={{
              background: theme.error, color: theme.ink, border: 'none', borderRadius: 8,
              padding: '6px 14px', fontSize: 13, cursor: resetBusy ? 'default' : 'pointer',
              opacity: resetBusy ? 0.6 : 1, fontFamily: 'inherit',
            }}>
            {resetBusy ? 'Resetting…' : 'Reset calendar'}
          </button>
        </div>
      ) : null}
    </Notice>
  )
}

/**
 * #156 - local Autobase failed to open on this device. Offers one-tap rebuild
 * from online peers while keeping local mirrored events visible.
 */
export function BrokenLocalNotice ({
  group, theme, icon = null,
  onRebuild = null, rebuildBusy = false, rebuildError = '',
}) {
  if (!group || group.brokenAt == null) return null
  return (
    <Notice tone={RED} theme={theme} icon={icon}
      title="This device's copy of the calendar couldn't load"
      footer={rebuildError || group.brokenError || null}>
      You can rebuild this device's copy from the other members without recreating the group.
      {onRebuild ? (
        <div style={{ marginTop: 8 }}>
          <button onClick={e => { e.stopPropagation(); onRebuild() }} disabled={rebuildBusy}
            style={{
              background: theme.error, color: theme.ink, border: 'none', borderRadius: 8,
              padding: '6px 14px', fontSize: 13, cursor: rebuildBusy ? 'default' : 'pointer',
              opacity: rebuildBusy ? 0.6 : 1, fontFamily: 'inherit',
            }}>
            {rebuildBusy ? 'Rebuilding…' : 'Rebuild from peers'}
          </button>
        </div>
      ) : null}
    </Notice>
  )
}

/**
 * #176 - a calendar the recovery phrase brought back, before another member's
 * device has let this one write to it again (`group.recovery` from
 * listGroups/getGroup). 'copy' when nobody else is in it, so nobody ever can:
 * the way out is a copy this person owns. `onCopy` returns a promise.
 */
export function RecoveryNotice ({ group, theme, icon = null, onCopy = null, busy = false, error = '' }) {
  if (group?.recovery === 'waiting' && group?.recoveryVia === 'keyring') {
    // proposals/2026-12-04-new-calendars-via-seeder.md: another of this
    // person's devices made or joined it while this one was not online.
    return (
      <Notice tone={NEUTRAL} theme={theme} icon={icon} title="Waiting for your other device">
        Another of your devices added this calendar. You can see it, and once a device already in
        it opens PearCal you can change it here too.
      </Notice>
    )
  }
  if (group?.recovery === 'waiting') {
    return (
      <Notice tone={NEUTRAL} theme={theme} icon={icon} title="Waiting for another member to come online">
        This calendar came back with your recovery phrase. You can see it, and once another member
        opens PearCal you can change it again.
      </Notice>
    )
  }
  if (group?.recovery !== 'copy') return null
  return (
    <Notice tone={AMBER} theme={theme} icon={icon} title="Nobody else can let you back in"
      footer={error || null}>
      Only you were in this calendar, and the device that could change it is gone. A copy you own
      has the same events and new keys. Anyone else you want in it will need a new invite.
      {onCopy ? (
        <div style={{ marginTop: 8 }}>
          <button onClick={onCopy} disabled={busy}
            style={{
              background: theme.warn, color: theme.ink, border: 'none', borderRadius: 8,
              padding: '6px 14px', fontSize: 13, cursor: busy ? 'default' : 'pointer',
              opacity: busy ? 0.6 : 1, fontFamily: 'inherit',
            }}>
            {busy ? 'Copying…' : 'Make a copy you own'}
          </button>
        </div>
      ) : null}
    </Notice>
  )
}

/** Joiner is waiting on the owner to approve a return (rejoin gating). */
export function PendingApprovalNotice ({ pending, theme, icon = null }) {
  if (!pending) return null
  return (
    <Notice tone={NEUTRAL} theme={theme} icon={icon} title="Waiting for owner approval">
      The owner must approve your return before you'll see the group's members and events.
    </Notice>
  )
}

/**
 * All three in the order they should appear, for a host with nothing special to
 * say. `icons` is optional: { keyless, stale, pending }.
 */
export function GroupNotices ({
  group, isOwner = false, pendingApproval, theme, icons = {},
  onRecoverCopy = null, recoverBusy = false, recoverError = '',
  onRetrySync = null, retryBusy = false, retryMessage = '',
  onRebuild = null, rebuildBusy = false, rebuildError = '',
  onReset = null, resetBusy = false, resetError = '',
}) {
  return (
    <>
      <RecoveryNotice group={group} theme={theme} icon={icons.recovery} onCopy={onRecoverCopy} busy={recoverBusy} error={recoverError} />
      <PendingApprovalNotice pending={pendingApproval} theme={theme} icon={icons.pending} />
      <KeylessNotice group={group} theme={theme} icon={icons.keyless} />
      <BrokenLocalNotice group={group} theme={theme} icon={icons.broken} onRebuild={onRebuild} rebuildBusy={rebuildBusy} rebuildError={rebuildError} />
      <QuorumStalledNotice group={group} isOwner={isOwner} theme={theme} icon={icons.stalled} onReset={onReset} resetBusy={resetBusy} resetError={resetError} />
      <SyncHealthNotice group={group} theme={theme} icon={icons.stale} onRetrySync={onRetrySync} retryBusy={retryBusy} retryMessage={retryMessage} />
    </>
  )
}
