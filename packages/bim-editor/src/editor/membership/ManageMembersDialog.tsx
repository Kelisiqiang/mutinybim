'use client'

import { useEffect, useRef, useState } from 'react'
import type { EditorModelMembersPort } from '@permitzip/bim-editor-host'
import { Alert, AlertDescription, Button, Field, Input, Label, NativeSelect } from '@permitzip/bim-ui'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { readMembers, roleName, roles, saveMember, type Member, type Role, type Roster } from './members'

type ListState = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; roster: Roster }
type Draft = { step: 'edit' | 'review'; member: Member; next: Role }
  | { step: 'conflict'; member: Member; next: Role; previous: Role }
interface Props { port: EditorModelMembersPort; modelId: string; actorId: string; onClose: () => void }
const messageOf = (err: unknown, fallback: string) => err instanceof Error && !(err instanceof TypeError) ? err.message : fallback

export function ManageMembersDialog({ port, modelId, actorId, onClose }: Props) {
  const [list, setList] = useState<ListState>({ kind: 'loading' })
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    readMembers(port, modelId, undefined, controller.signal).then(roster => {
      if (!controller.signal.aborted) setList({ kind: 'ready', roster })
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setList({ kind: 'error', message: messageOf(err, '无法加载成员。请重试。') })
    })
    return () => controller.abort()
  }, [port, modelId, reload])
  useEffect(() => { heading.current?.focus() }, [draft?.step])

  function showRoster(message = '') {
    setDraft(null)
    setNotice(message)
    setError('')
    setQuery('')
    setList({ kind: 'loading' })
    setReload(n => n + 1)
  }
  const ownerId = list.kind === 'ready' ? list.roster.ownerId : null
  const isOwner = ownerId === actorId
  function canChange(member: Member) {
    return ownerId !== null && member.personId !== ownerId && member.personId !== actorId && (isOwner || member.role !== 'manager')
  }
  function edit(member: Member) {
    setNotice('')
    setError('')
    if (!canChange(member)) { setError('无法更改此人的成员资格。'); return }
    setDraft({ step: 'edit', member, next: member.role ?? 'viewer' })
  }
  async function lookup() {
    if (pending.current || !query.trim()) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const id = query.trim().toLowerCase()
      const result = await readMembers(port, modelId, id)
      const member = result.members[0]
      if (result.members.length !== 1 || member?.personId !== id) throw new Error('服务器无法确认该人员。')
      edit(member)
    } catch (err) {
      setError(messageOf(err, '无法加载该人员。请重试。'))
    } finally { pending.current = false; setBusy(false) }
  }
  async function confirm() {
    if (draft?.step !== 'review' || pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const { member, next } = draft
      const answer = await saveMember(port, modelId, member, next)
      if (answer.conflict) {
        setDraft({ step: 'conflict', member: { ...member, role: answer.role }, next, previous: member.role })
      } else {
        const saved = next === null ? `已移除 ${member.displayName} 的模型访问权限。` : `已保存 ${member.displayName} 的${roleName(next)}角色。`
        showRoster(saved + ' 打开的编辑器会在服务器重新检查访问权限后更新。')
      }
    } catch (err) {
      showRoster()
      setError(messageOf(err, '更改未确认。请先查看当前角色再重试。'))
    } finally { pending.current = false; setBusy(false) }
  }

  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>管理成员</DialogTitle>
        <DialogDescription>{modelId} 的模型访问权限</DialogDescription>
      </DialogHeader>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {!draft ? <>
        {notice && <p role="status" className="text-sm">{notice}</p>}
        <Field>
          <Label htmlFor="member-self">你的个人 ID</Label>
          <Input id="member-self" readOnly value={actorId} onFocus={e => e.currentTarget.select()} />
        </Field>
        {list.kind === 'loading' && <p role="status">正在加载成员…</p>}
        {list.kind === 'error' && <>
          <Alert><AlertDescription>{list.message}</AlertDescription></Alert>
          <Button variant="outline" onClick={() => showRoster()}>刷新成员</Button>
        </>}
        {list.kind === 'ready' && <>
          <ul aria-label="模型成员" className="divide-y divide-(--mutiny-border)">
            {list.roster.members.map(member => <li key={member.personId} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0"><div className="break-words text-sm font-medium">{member.displayName}</div>
                <div className="text-sm text-(--mutiny-muted)">{member.personId === ownerId ? '所有者' : roleName(member.role)}</div>
              </div>
              {canChange(member) && <Button variant="outline" size="sm" disabled={busy} aria-label={`更改 ${member.displayName} 的角色`} onClick={() => edit(member)}>更改角色</Button>}
            </li>)}
          </ul>
          <form onSubmit={e => { e.preventDefault(); void lookup() }} className="flex flex-wrap items-end gap-2">
            <Field className="min-w-48 flex-1"><Label htmlFor="member-person">人员 ID</Label>
              <Input id="member-person" value={query} disabled={busy} onChange={e => setQuery(e.target.value)} autoComplete="off" /></Field>
            <Button type="submit" variant="outline" disabled={busy || !query.trim()}>查找人员</Button>
          </form>
        </>}
      </> : <>
        <div><h3 ref={heading} tabIndex={-1} className="text-base font-semibold">
          {draft.step === 'conflict' ? `${draft.member.displayName} 的角色在你确认之前已更改。` : draft.member.displayName}
        </h3><p className="break-all text-xs text-(--mutiny-muted)">{draft.member.personId}</p></div>
        {draft.step === 'conflict' && <Alert><AlertDescription>你请求的更改未生效。</AlertDescription></Alert>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm">
          {draft.step === 'conflict' && <><dt>审阅时的角色</dt><dd>{roleName(draft.previous)}</dd></>}
          <dt>当前角色</dt><dd>{roleName(draft.member.role)}</dd>
          {draft.step !== 'edit' && <><dt>请求的角色</dt><dd>{roleName(draft.next)}</dd></>}
        </dl>
        {draft.step === 'edit' && <Field><Label htmlFor="member-role">新角色</Label>
          <NativeSelect id="member-role" value={draft.next ?? 'none'} onChange={e => {
            const role = roles.find(value => value === e.target.value) ?? null
            setDraft({ ...draft, next: role })
          }}>
            {roles.filter(role => isOwner || role !== 'manager').map(role => <option key={role} value={role}>{roleName(role)}</option>)}
            <option value="none">无访问权限</option>
          </NativeSelect>
        </Field>}
        <DialogFooter>
          {draft.step === 'edit' && <>
            <Button variant="outline" onClick={() => showRoster()}>取消</Button>
            <Button disabled={draft.next === draft.member.role} onClick={() => setDraft({ ...draft, step: 'review' })}>审阅更改</Button>
          </>}
          {draft.step === 'review' && <>
            <Button variant="outline" disabled={busy} onClick={() => setDraft({ ...draft, step: 'edit' })}>返回</Button>
            <Button disabled={busy} onClick={() => void confirm()}>{busy ? '保存中…' : '确认更改'}</Button>
          </>}
          {draft.step === 'conflict' && <>
            <Button variant="outline" onClick={() => showRoster()}>保留当前角色</Button>
            {canChange(draft.member) && draft.member.role !== draft.next && <Button onClick={() => setDraft({ step: 'review', member: draft.member, next: draft.next })}>再次审阅</Button>}
          </>}
        </DialogFooter>
      </>}
    </DialogContent>
  </Dialog>
}
