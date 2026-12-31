// Group settings modal — name, emoji, color, member list (read-only),
// ownership transfer and claim, leave, delete. Mobile's GroupSettingsModal
// also covers member kick/admin promotion, rejoin approvals and history
// sweeps — those live behind D7.2.
//
// Save semantics: edits stay local until "Save"; Leave/Delete are
// confirmed via window.confirm. Owners cannot leave (must delete);
// non-owners cannot delete (must leave).

import { useEffect, useRef, useState } from 'react'
import { compressImage } from '../lib/imagePicker.js'
import { MemberAvatar } from './MemberAvatar.jsx'
import { QRCodeCanvas } from './QRCode.jsx'
import { GroupNotices, COLOR_NAMES, useWindowKeys, windowProps, ask, tell } from '../../ui-shared/index.js'
import { claimOwnershipOffer, claimErrorMessage } from '../../lib/claimOffer.js'

const GROUP_COLORS = ['#6C9BF5','#5DBF8A','#E5864A','#D45F7A','#A97FD4','#4BBDCC','#F5C842','#E07B54']
const GROUP_EMOJIS = ['👨‍👩‍👧‍👦','⚽','📚','🎮','🏋️','🎵','🌿','🐾','✈️','🍕','💼','🎨']

export function GroupSettingsModal ({ tokens, group, profile, db, pendingApproval, onUpdate, onLeave, onDelete, onClose }) {
  const [name,    setName]    = useState(group?.name  ?? '')
  const [emoji,   setEmoji]   = useState(group?.emoji ?? '')
  const [color,   setColor]   = useState(group?.color ?? GROUP_COLORS[0])
  const [icon,    setIcon]    = useState(group?.icon  ?? null)
  const [iconBusy, setIconBusy] = useState(false)
  const [iconErr,  setIconErr]  = useState('')
  const [saving,  setSaving]  = useState(false)
  const [saved,   setSaved]   = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  // #176: "Make a copy you own" for a calendar nobody else can let you back
  // into. The copy arrives through restoreChanged; this one closes.
  const [recovering, setRecovering] = useState(false)
  const [recoverErr, setRecoverErr] = useState('')
  async function recoverCopy () {
    setRecovering(true); setRecoverErr('')
    try { await db.recoverCopy(group.id); onClose() } catch (e) { setRecoverErr(e?.message || 'Could not copy it'); setRecovering(false) }
  }
  // #156: in-place repair actions (retry sync, rebuild local copy, owner reset).
  const [retrying, setRetrying] = useState(false)
  const [retryMsg, setRetryMsg] = useState('')
  async function retrySync () {
    setRetrying(true); setRetryMsg('')
    try {
      await db.resyncGroup(group.id)
      const h = await db.getGroupHealth?.(group.id).catch(() => null)
      setRetryMsg(h?.state === 'healthy' ? 'Synced just now.' : 'Tried syncing - still waiting for other members.')
    } catch (e) {
      setRetryMsg(e?.message || 'Could not sync right now.')
    }
    setRetrying(false)
  }
  const [rebuilding, setRebuilding] = useState(false)
  const [rebuildErr, setRebuildErr] = useState('')
  async function rebuildLocal () {
    setRebuilding(true); setRebuildErr('')
    try { await db.rebuildLocalGroup(group.id); onClose() } catch (e) { setRebuildErr(e?.message || 'Could not rebuild local copy'); setRebuilding(false) }
  }
  const [resetting, setResetting] = useState(false)
  const [resetErr, setResetErr] = useState('')
  async function resetCalendar () {
    if (!await ask({ title: `Reset "${group.name}"?`, text: 'Events and members move to a fresh calendar copy automatically.', confirmLabel: 'Reset calendar' })) return
    setResetting(true); setResetErr('')
    try { await db.resetBrokenGroup(group.id); onClose() } catch (e) { setResetErr(e?.message || 'Could not reset calendar'); setResetting(false) }
  }
  const myMember = (group?.members ?? []).find(m => m.id === profile?.id)
  const [nickname, setNickname] = useState(myMember?.nickname ?? '')
  const [nickSaving, setNickSaving] = useState(false)
  const [nickSaved, setNickSaved] = useState(false)
  const nameRef = useRef(null)
  const fileRef = useRef(null)

  const isOwner   = group?.ownerId === profile?.id
  const isMember  = (group?.members ?? []).some(m => m.id === profile?.id)
  // GitHub #399: no claim offer for a join that never reached the owner.
  const { canClaim: canClaimOwnership, inactiveDays: ownerInactiveDays } =
    claimOwnershipOffer({ group, selfId: profile?.id, now: Date.now() })
  const nonOwnerMembers = (group?.members ?? []).filter(m => m.id !== group?.ownerId)
  const [transferPicker, setTransferPicker] = useState(false)
  const [ownershipBusy, setOwnershipBusy] = useState(false)
  const [ownershipErr, setOwnershipErr] = useState('')
  const dirty = (name.trim() !== (group?.name ?? '').trim())
             || (emoji !== (group?.emoji ?? ''))
             || (color !== (group?.color ?? GROUP_COLORS[0]))
             || ((icon ?? null) !== (group?.icon ?? null))

  async function handleFile (e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setIconErr('That file is not an image.')
      return
    }
    setIconBusy(true); setIconErr('')
    try {
      const compressed = await compressImage(file)
      setIcon(compressed)
    } catch (err) {
      setIconErr('Could not load image: ' + (err?.message ?? 'unknown error'))
    }
    setIconBusy(false)
  }
  function clearIcon () { setIcon(null); setIconErr('') }

  useEffect(() => { nameRef.current?.focus() }, [])
  const box = useRef(null)
  useWindowKeys(box, onClose)

  async function handleSave () {
    const trimmed = name.trim()
    if (!trimmed) return
    setSaving(true)
    try {
      await onUpdate({ ...group, name: trimmed, emoji, color, icon, updatedAt: Date.now() })
      setSaved(true)
      setTimeout(() => setSaved(false), 1500)
    } catch (e) {
      tell({ title: 'Could not save', text: e?.message })
    }
    setSaving(false)
  }

  async function handleLeave () {
    const devices = await db.listLinkedDevices().catch(() => [])
    const linked = devices.some(d => !d.isThisDevice)
    if (!await ask({ title: 'Leave "' + (group?.name ?? 'this group') + '"?', text: 'Your local copy of its events will be removed from this device' + (linked ? ' and your other linked devices.' : '.'), confirmLabel: 'Leave', danger: true })) return
    await onLeave(group.id)
    onClose()
  }

  // The new owner shows up when the op syncs back through the group record,
  // so there is nothing to update here on success.
  async function handleTransfer (m) {
    const who = m.nickname?.trim() || m.name || 'this member'
    if (!await ask({ title: 'Transfer ownership to ' + who + '?', text: 'They will gain the ability to remove members and approve rejoins in "' + (group?.name ?? 'this group') + '". You will lose these privileges.', confirmLabel: 'Transfer', danger: true })) return
    setTransferPicker(false); setOwnershipBusy(true); setOwnershipErr('')
    try { await db.transferOwnership(group.id, m.id) } catch (e) { setOwnershipErr('Transfer failed: ' + (e?.message ?? e)) }
    setOwnershipBusy(false)
  }

  async function handleClaim () {
    if (!await ask({ title: 'Claim ownership of "' + (group?.name ?? 'this group') + '"?', text: 'The current owner has been inactive for ' + ownerInactiveDays + ' day' + (ownerInactiveDays === 1 ? '' : 's') + '. You will be able to remove members and approve rejoins. If the owner returns and writes again before other members accept your claim, it may be rejected.', confirmLabel: 'Claim' })) return
    setOwnershipBusy(true); setOwnershipErr('')
    try { await db.claimOwnership(group.id) } catch (e) { setOwnershipErr(claimErrorMessage(e)) }
    setOwnershipBusy(false)
  }

  async function handleDelete () {
    if (!await ask({ title: 'Delete "' + (group?.name ?? 'this group') + '" for everyone?', text: 'This removes the group from all members\' devices.', confirmLabel: 'Delete', danger: true })) return
    await onDelete(group.id)
    onClose()
  }

  // Keep the nickname draft in sync if another device updates the
  // group's member record while this modal is open. Skip while a save
  // is in flight so we don't blow away the user's in-progress edit.
  useEffect(() => {
    if (nickSaving) return
    setNickname(myMember?.nickname ?? '')
  }, [myMember?.nickname, nickSaving])

  async function saveNickname () {
    if (!db) return
    setNickSaving(true)
    try {
      await db.setMemberNickname(group.id, nickname.trim())
      setNickSaved(true)
      setTimeout(() => setNickSaved(false), 1500)
    } catch (e) {
      tell({ title: 'Could not save the nickname', text: e?.message })
    }
    setNickSaving(false)
  }

  async function copyInviteLink () {
    if (!inviteLink) return
    try { await navigator.clipboard?.writeText?.(inviteLink) } catch {}
    setLinkCopied(true)
    setTimeout(() => setLinkCopied(false), 1500)
  }

  // #164 - minted by the WORKLET from the authoritative group record, never
  // rebuilt from this component's copy. That copy can be missing the local-only
  // encryptionKey, and a link without `enc=` produces a member who can never
  // sync. Stays empty if the worklet refuses, so a broken link is never shown.
  const [inviteLink, setInviteLink] = useState('')
  useEffect(() => {
    if (!group?.id || !db?.buildInvite) return
    let alive = true
    db.buildInvite(group.id)
      .then(l => { if (alive && typeof l === 'string') setInviteLink(l) })
      .catch(() => { if (alive) setInviteLink('') })
    return () => { alive = false }
  }, [group?.id, db])

  const inputBase = {
    width: '100%', padding: '7px 10px', borderRadius: 5,
    fontSize: 13, fontWeight: 400,
    border: `1px solid ${tokens.edge}`, background: tokens.bg, color: tokens.text,
    fontFamily: tokens.font, boxSizing: 'border-box', outline: 'none',
  }
  const label = {
    fontSize: 12, fontWeight: 600, color: tokens.muted,
    textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 7,
  }
  const btnBase = {
    padding: '7px 14px', fontSize: 13, fontWeight: 500,
    borderRadius: 5, cursor: 'pointer',
    fontFamily: tokens.font, border: `1px solid ${tokens.border}`,
    background: tokens.bg, color: tokens.text,
  }

  const members = group?.members ?? []

  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
    }}>
      <div ref={box} {...windowProps('Group settings')} onClick={e => e.stopPropagation()} style={{
        outline: 'none',
        background: tokens.surface, border: `1px solid ${tokens.border}`,
        borderRadius: 10, padding: 20, width: 460, maxWidth: '90vw',
        maxHeight: '85vh', overflowY: 'auto',
        boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
        fontFamily: tokens.font,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 600, flex: 1 }}>Group Settings</div>
          {saved && <div style={{ fontSize: 12, color: tokens.success, marginRight: 10 }}>✓ Saved</div>}
          <button aria-label="Close" onClick={onClose} style={{
            ...btnBase, padding: '4px 10px', fontSize: 14,
            background: 'transparent', border: 'none',
          }}>✕</button>
        </div>

        {/* #163 - the three trouble notices, shared with mobile
            (src/ui-shared/components/GroupNotices.jsx). They existed on mobile
            only, so the shipped desktop build said nothing at all when a
            calendar broke. Each renders null when it has nothing to say. No
            icons passed: desktop has no icon library and the wording stands on
            its own. */}
        <GroupNotices
          group={group}
          isOwner={isOwner}
          pendingApproval={pendingApproval}
          theme={{ text: tokens.text, error: tokens.error, warn: tokens.warn, ink: tokens.bg }}
          onRecoverCopy={recoverCopy}
          recoverBusy={recovering}
          recoverError={recoverErr}
          onRetrySync={retrySync}
          retryBusy={retrying}
          retryMessage={retryMsg}
          onRebuild={rebuildLocal}
          rebuildBusy={rebuilding}
          rebuildError={rebuildErr}
          onReset={resetCalendar}
          resetBusy={resetting}
          resetError={resetErr} />

        {!isOwner && (
          <div style={{
            fontSize: 12, color: tokens.muted, marginBottom: 12,
            padding: '7px 10px', borderRadius: 5,
            background: tokens.bg, border: `1px solid ${tokens.border}`,
          }}>
            You're a member of this group. Only the owner can change name, emoji, or color.
          </div>
        )}

        <div style={{ marginBottom: 14 }}>
          <div style={label}>Name</div>
          <input ref={nameRef} value={name} onChange={e => setName(e.target.value)}
                 disabled={!isOwner} placeholder="Group name" style={inputBase} />
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={label}>Group icon</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
            <div style={{
              width: 44, height: 44, borderRadius: 8,
              background: icon ? 'transparent' : color + '22',
              border: `2px solid ${color}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 22, overflow: 'hidden', flexShrink: 0,
            }}>
              {icon
                ? <img src={icon} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : (emoji || '👥')}
            </div>
            {isOwner && (
              <div style={{ display: 'flex', gap: 6, flex: 1 }}>
                <button onClick={() => fileRef.current?.click()} disabled={iconBusy}
                        style={{ ...btnBase, flex: 1, opacity: iconBusy ? 0.5 : 1 }}>
                  {iconBusy ? 'Loading…' : (icon ? 'Change Photo' : 'Choose Photo')}
                </button>
                <button onClick={clearIcon} disabled={!icon}
                        style={{ ...btnBase, flex: 1, opacity: icon ? 1 : 0.4, cursor: icon ? 'pointer' : 'default' }}>
                  Remove Photo
                </button>
              </div>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
                 onChange={handleFile} />
          {iconErr && (
            <div style={{ fontSize: 12, color: tokens.error, marginBottom: 6 }}>{iconErr}</div>
          )}
          {isOwner && (
            <>
              <div style={{ fontSize: 12, color: tokens.muted, marginBottom: 6 }}>
                Or pick an emoji:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {GROUP_EMOJIS.map(em => (
                  <button key={em} onClick={() => { setEmoji(em); setIcon(null) }}
                    style={{
                      width: 30, height: 30, borderRadius: 6, fontSize: 16,
                      background: !icon && emoji === em ? color + '22' : tokens.bg,
                      border: `2px solid ${!icon && emoji === em ? color : tokens.border}`,
                      cursor: 'pointer', fontFamily: tokens.font,
                    }}>
                    {em}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={label}>Color</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {GROUP_COLORS.map(c => (
              <button key={c} disabled={!isOwner}
                onClick={() => setColor(c)} aria-label={COLOR_NAMES[c]} aria-pressed={color === c}
                style={{
                  width: 28, height: 28, borderRadius: '50%',
                  background: c, border: 'none',
                  outline: color === c ? `2px solid ${tokens.text}` : 'none',
                  outlineOffset: 2,
                  cursor: isOwner ? 'pointer' : 'default',
                  opacity: isOwner ? 1 : 0.6,
                }} />
            ))}
          </div>
        </div>

        {db && myMember && (
          <div style={{ marginBottom: 14 }}>
            <div style={label}>Your nickname in this group</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input value={nickname}
                     onChange={e => { setNickname(e.target.value); setNickSaved(false) }}
                     placeholder={profile?.name ?? 'Your name'}
                     style={{ ...inputBase, flex: 1 }} />
              <button onClick={saveNickname} disabled={nickSaving || nickname.trim() === (myMember.nickname ?? '').trim()}
                      style={{
                        ...btnBase, minWidth: 80,
                        opacity: (nickSaving || nickname.trim() === (myMember.nickname ?? '').trim()) ? 0.5 : 1,
                      }}>
                {nickSaved ? '✓ Saved' : (nickSaving ? 'Saving…' : 'Save')}
              </button>
            </div>
            <div style={{ fontSize: 12, color: tokens.muted, marginTop: 5 }}>
              Only changes how others in this group see you. Your profile name stays unchanged.
            </div>
          </div>
        )}

        <div style={{ marginBottom: 14 }}>
          <div style={label}>Members ({members.length})</div>
          <div style={{
            border: `1px solid ${tokens.border}`, borderRadius: 6,
            background: tokens.bg, maxHeight: 180, overflowY: 'auto',
          }}>
            {members.length === 0 && (
              <div style={{ padding: '8px 10px', fontSize: 12, color: tokens.muted }}>No members yet.</div>
            )}
            {members.map(m => {
              const isMe          = m.id === profile?.id
              const isOwnerMember = m.id === group?.ownerId
              const display       = m.nickname?.trim() || m.name || 'Unnamed'
              return (
                <div key={m.id} style={{
                  display: 'flex', alignItems: 'center', gap: 9,
                  padding: '7px 10px',
                  borderBottom: `1px solid ${tokens.border}`,
                  fontSize: 13,
                }}>
                  <MemberAvatar avatar={m.avatar} avatarHash={m.avatarHash}
                                name={display} color={m.color ?? tokens.muted}
                                size={26} fontSize={12} />
                  <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {display}{isMe ? ' (you)' : ''}
                  </div>
                  {isOwnerMember && (
                    <div style={{ fontSize: 12, color: tokens.muted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Owner
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {((isOwner && nonOwnerMembers.length > 0) || canClaimOwnership || ownershipErr) && (
          <div style={{ marginBottom: 14 }}>
            <div style={label}>Ownership</div>
            {isOwner && nonOwnerMembers.length > 0 && !transferPicker && (
              <button onClick={() => setTransferPicker(true)} disabled={ownershipBusy}
                      style={{ ...btnBase, width: '100%', opacity: ownershipBusy ? 0.5 : 1 }}>
                {ownershipBusy ? 'Transferring…' : 'Transfer ownership to…'}
              </button>
            )}
            {isOwner && transferPicker && (
              <div style={{ border: `1px solid ${tokens.border}`, borderRadius: 6, background: tokens.bg }}>
                <div style={{ padding: '7px 10px', fontSize: 12, color: tokens.muted, borderBottom: `1px solid ${tokens.border}` }}>
                  Pick a member to promote. They'll gain owner privileges; you'll lose them.
                </div>
                {nonOwnerMembers.map(m => {
                  const display = m.nickname?.trim() || m.name || 'Unnamed'
                  return (
                    <button key={m.id} onClick={() => handleTransfer(m)} style={{
                      display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: '7px 10px',
                      background: 'transparent', border: 'none', borderBottom: `1px solid ${tokens.border}`,
                      color: tokens.text, fontSize: 13, fontFamily: tokens.font, cursor: 'pointer', textAlign: 'left',
                    }}>
                      <MemberAvatar avatar={m.avatar} avatarHash={m.avatarHash}
                                    name={display} color={m.color ?? tokens.muted}
                                    size={26} fontSize={12} />
                      {display}
                    </button>
                  )
                })}
                <button onClick={() => setTransferPicker(false)} style={{
                  width: '100%', padding: '7px 10px', background: 'transparent', border: 'none',
                  color: tokens.muted, fontSize: 12, fontFamily: tokens.font, cursor: 'pointer',
                }}>Cancel</button>
              </div>
            )}
            {canClaimOwnership && (
              <div style={{ border: `1px solid ${tokens.warn}`, background: tokens.bg, borderRadius: 6, padding: '10px 12px' }}>
                <div style={{ fontSize: 12, color: tokens.text, lineHeight: 1.45, marginBottom: 8 }}>
                  The owner has been inactive for {ownerInactiveDays} day{ownerInactiveDays === 1 ? '' : 's'}.
                  If you can't reach them, you can claim ownership of this group.
                </div>
                <button onClick={handleClaim} disabled={ownershipBusy}
                        style={{ ...btnBase, color: tokens.warn, borderColor: tokens.warn, opacity: ownershipBusy ? 0.5 : 1 }}>
                  {ownershipBusy ? 'Claiming…' : 'Claim ownership'}
                </button>
              </div>
            )}
            {ownershipErr && <div style={{ fontSize: 12, color: tokens.error, marginTop: 6 }}>{ownershipErr}</div>}
          </div>
        )}

        <div style={{ marginBottom: 14 }}>
          <div style={label}>Invite</div>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
            <QRCodeCanvas value={inviteLink} size={220} tokens={tokens} />
          </div>
          <textarea readOnly aria-label="Invite link" value={inviteLink} rows={3}
                    onClick={e => e.target.select()}
                    style={{ ...inputBase, fontFamily: 'ui-monospace, monospace', fontSize: 12, resize: 'none' }} />
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <button onClick={copyInviteLink} style={{ ...btnBase, flex: 1 }}>
              {linkCopied ? '✓ Copied' : 'Copy invite link'}
            </button>
          </div>
          <div style={{ fontSize: 12, color: tokens.muted, marginTop: 6, lineHeight: 1.5 }}>
            Anyone with this link can scan the QR or paste the link into PearCal to join.
          </div>
        </div>

        {/* Destructive actions get their own section above the modal's
            primary action row so users can't fat-finger Delete while
            reaching for Save. Pattern: GitHub / Linear / Notion. */}
        <div style={{
          marginTop: 14, paddingTop: 14,
          borderTop: `1px solid ${tokens.border}`,
          display: 'flex', flexDirection: 'column', alignItems: 'center',
        }}>
          <div style={{ ...label, color: tokens.error, textAlign: 'center', marginBottom: 8 }}>Danger zone</div>
          {isOwner ? (
            <button onClick={handleDelete} style={{
              ...btnBase, minWidth: 140, color: tokens.error, borderColor: tokens.error,
            }}>Delete group</button>
          ) : (
            <button onClick={handleLeave} style={{
              ...btnBase, minWidth: 140, color: tokens.error, borderColor: tokens.error,
            }}>Leave group</button>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 18 }}>
          <button onClick={onClose} style={{ ...btnBase, minWidth: 140 }}>Close</button>
          {isOwner && (
            <button onClick={handleSave} disabled={!dirty || !name.trim() || saving} style={{
              ...btnBase, minWidth: 140,
              background: tokens.accent, color: tokens.bg, borderColor: tokens.accent,
              opacity: (!dirty || !name.trim() || saving) ? 0.5 : 1,
              cursor:  (!dirty || !name.trim() || saving) ? 'default' : 'pointer',
            }}>{saving ? 'Saving…' : 'Save'}</button>
          )}
        </div>
      </div>
    </div>
  )
}
