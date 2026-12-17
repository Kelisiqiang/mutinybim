'use client'

import { useState } from 'react'
import { CHANGE_WORDS } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Spinner } from '../../ui/spinner'
import { Textarea } from '../../ui/textarea'
import { AssuranceButton } from '../signing/AssuranceButton'
import type { AssuranceOffer } from '../signing/useAssuranceOffer'
import type { Assurance } from '../../contracts/bim/signing/client'

export type Answer = 'accepted' | 'refused' | 'no_cost'

const WORDS: Readonly<Record<Answer, { readonly title: string; readonly action: string; readonly reasonLabel: string }>> = {
  accepted: { title: '接受这份变更单？', action: '接受', reasonLabel: '接受的原因' },
  refused: { title: '拒绝这份变更单？', action: '拒绝', reasonLabel: '拒绝的原因' },
  no_cost: { title: '将这份变更单标记为无费用？', action: '标记无费用', reasonLabel: '为何无费用' },
}

/**
 * The addressed party's answer: accept, refuse or no cost, each with a
 * reason, and optionally the requirement it cites. The answer is final and
 * is recorded in the model's sign-off log. Esc and Cancel close it without
 * answering. With `signing`, the answer can also be signed with Touch ID or
 * verified with a one-time code (offered, never required: the plain button
 * records it).
 */
export function AnswerChangeOrderDialog({
  answer,
  title,
  onClose,
  onAnswer,
  signing,
}: {
  readonly answer: Answer | null
  readonly title: string
  readonly onClose: () => void
  readonly onAnswer: (input: { status: Answer; reason: string; citation?: string; assurance: Assurance | null }) => Promise<void>
  readonly signing?: AssuranceOffer
}) {
  const [reason, setReason] = useState('')
  const [citation, setCitation] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const words = answer ? WORDS[answer] : null
  const blocked = reason.trim().length === 0 ? CHANGE_WORDS.reasonRequired : null

  async function confirm(assurance: Assurance | null) {
    if (!answer || blocked) return
    setSaving(true)
    setError(null)
    try {
      await onAnswer({ status: answer, reason: reason.trim(), ...(citation.trim() ? { citation: citation.trim() } : {}), assurance })
      setReason('')
      setCitation('')
      onClose()
    } catch (err) {
      console.error('[AnswerChangeOrderDialog] answering failed', err)
      setError(err instanceof Error ? err.message : '无法记录你的答复，请重试。')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={answer !== null} onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{words?.title}</DialogTitle>
          <DialogDescription>
            “{title}”。你的答复具有最终性，并将连同你的姓名记录在本模型的签署日志中。
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="co-answer-reason">{words?.reasonLabel}</FieldLabel>
            <Textarea id="co-answer-reason" value={reason} maxLength={2000} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="co-answer-citation">协调要求或规范章节（可选）</FieldLabel>
            <Input id="co-answer-citation" value={citation} maxLength={500} onChange={(e) => setCitation(e.target.value)} placeholder="例如 Spec 01 31 00, 1.4.B" />
          </Field>
          {error ? <FieldError>{error}</FieldError> : null}
        </FieldGroup>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">取消</Button>
          </DialogClose>
          {signing && words ? <AssuranceButton offer={signing} busy={saving} blockedReason={blocked} onSecure={(a) => void confirm(a)} action={words.action} testId="change-order-answer-signed" /> : null}
          <Button variant={answer === 'refused' ? 'destructive' : 'default'} disabled={blocked !== null || saving} title={blocked ?? undefined} onClick={() => void confirm(null)}>
            {saving ? <Spinner aria-hidden /> : null}
            {words?.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
