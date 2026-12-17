'use client'

import { useState } from 'react'
import { Checkbox } from '../../ui/checkbox'
import { Input } from '../../ui/input'
import { Alert, AlertDescription } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldContent, FieldDescription, FieldLabel, FieldSet, FieldLegend } from '../../ui/field'
import { RadioGroup, RadioGroupItem } from '../../ui/radio-group'
import { Textarea } from '../../ui/textarea'
import type { QuestionCommand } from '../../contracts/bim/questions/kernel'
import type { QuestionRow } from './question-rows'
import { ANSWER_CHOICES, type AnswerChoice } from './thread-rows'

interface Props {
  /** The question being answered; null keeps the dialog closed. */
  readonly row: QuestionRow | null
  readonly submit: (command: QuestionCommand, undoLabel: string) => string | null
  readonly onClose: () => void
  /** Saved: tell the asker (the bell) what happened. */
  readonly onSaved?: (choice: AnswerChoice | 'assumed' | 'kept_closed', text: string) => void
  /** "Revise the design": open a branch to change it (Main is not changed). Absent: the answer records the outcome without a branch. */
  readonly revise?: { readonly create: (name: string) => Promise<string>; readonly open: (branchId: string) => void } | null
}

const LABEL: Readonly<Record<AnswerChoice, string>> = { clarification: '回答问题', judgment_recorded: '记录决定', design_revision: '修改设计', not_in_scope: '不在范围内', decline: '拒绝问题' }

function commandFor(row: QuestionRow, choice: AnswerChoice, text: string, keep: string | null, branchId: string | null): QuestionCommand {
  const kept = keep ? { keep_closed: keep } : {}
  if (choice === 'decline') return { type: 'decline_question', questionId: row.id, ...(text ? { note: text } : {}), ...kept }
  if (choice === 'not_in_scope') return { type: 'decline_question', questionId: row.id, not_in_scope: true, ...(text ? { note: text } : {}), ...kept }
  // A clarification sends the round 8 shape, so a model server that doesn't store outcomes still saves it.
  if (choice === 'clarification') return { type: 'answer_question', questionId: row.id, answer: text, status: 'answered' }
  return { type: 'answer_question', questionId: row.id, answer: text, outcome: choice, ...(branchId ? { links: [{ kind: 'branch', ref: branchId }] } : {}) }
}

/**
 * The person asked answers (Clarify, Record a decision, Revise the design),
 * says it is not in scope, or declines; or the design goes ahead on a stated
 * assumption. Nobody has to answer: there is no date and nothing is late.
 * Esc or Cancel closes with nothing changed.
 */
export function AnswerQuestionDialog({ row, submit, onClose, onSaved, revise }: Props) {
  const [answer, setAnswer] = useState('')
  const [keepClosed, setKeepClosed] = useState(false)
  const [keepReason, setKeepReason] = useState('')
  const [branchName, setBranchName] = useState('')
  const [saving, setSaving] = useState(false)
  const [choice, setChoice] = useState<AnswerChoice>('clarification')
  const [refusal, setRefusal] = useState<string | null>(null)
  const close = () => {
    setAnswer('')
    setChoice('clarification')
    setKeepClosed(false)
    setKeepReason('')
    setBranchName('')
    setRefusal(null)
    onClose()
  }
  const noteOnly = choice === 'decline' || choice === 'not_in_scope'
  const branching = choice === 'design_revision' && revise
  const missing = !noteOnly && answer.trim() === ''
    ? '请先输入对方的答复内容。'
    : noteOnly && keepClosed && keepReason.trim() === ''
      ? '请说明保持关闭的原因。'
      : branching && branchName.trim() === ''
        ? '请为本次修改命名所使用的分支。'
        : null

  const save = async (as: AnswerChoice | 'assumed') => {
    if (!row || saving || (as !== 'decline' && as !== 'not_in_scope' && answer.trim() === '')) return
    const text = answer.trim()
    let branchId: string | null = null
    if (as === 'design_revision' && revise) {
      setSaving(true)
      try {
        branchId = await revise.create(branchName.trim())
      } catch (err) {
        console.error('[AnswerQuestionDialog] opening the revision branch failed', err)
        setRefusal(err instanceof Error ? err.message : '无法打开分支。')
        setSaving(false)
        return
      }
      setSaving(false)
    }
    const keep = noteOnly && keepClosed ? keepReason.trim() : null
    const command: QuestionCommand = as === 'assumed' ? { type: 'answer_question', questionId: row.id, answer: text, status: 'assumed' } : commandFor(row, as, text, keep, branchId)
    const refused = submit(command, as === 'assumed' ? 'Go ahead on assumption' : LABEL[as])
    if (refused) {
      setRefusal(branchId ? `${refused} The branch was opened; it stays open.` : refused)
      return
    }
    onSaved?.(keep ? 'kept_closed' : as, keep ?? text)
    close()
    if (branchId && revise) revise.open(branchId)
  }

  const picked = ANSWER_CHOICES.find((c) => c.id === choice)
  return (
    <Dialog open={row !== null} onOpenChange={(next) => !next && close()}>
      <DialogContent data-testid="questions-answer-dialog">
        <DialogHeader>
          <DialogTitle>答复 {row?.number}</DialogTitle>
          <DialogDescription>{row?.text}</DialogDescription>
        </DialogHeader>
        <FieldSet>
          <FieldLegend variant="label">如何处理</FieldLegend>
          <RadioGroup value={choice} onValueChange={(v) => { const c = ANSWER_CHOICES.find((x) => x.id === v); if (c) setChoice(c.id) }} data-testid="questions-answer-choice">
            {ANSWER_CHOICES.map((c) => (
              <Field key={c.id} orientation="horizontal">
                <RadioGroupItem value={c.id} id={`answer-choice-${c.id}`} data-testid={`questions-answer-choice-${c.id}`} />
                <FieldContent>
                  <FieldLabel htmlFor={`answer-choice-${c.id}`}>{c.label}</FieldLabel>
                </FieldContent>
              </Field>
            ))}
          </RadioGroup>
          {picked ? <FieldDescription>{picked.hint}</FieldDescription> : null}
        </FieldSet>
        <Field>
          <FieldLabel htmlFor="question-answer">{noteOnly ? '给提问者的备注（可选）' : '对方的答复'}</FieldLabel>
          <Textarea id="question-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={noteOnly ? '不属于我方；请询问建筑师。' : '此处无梁；采用 16 in. 等距搁栅。'} maxLength={2000} data-testid="questions-answer-text" />
          <FieldDescription>{noteOnly ? '问题仍保留在列表中，只有携带该问题的人可以再次提问。' : '已答复的问题会在下一版出图时移除，并从客户邮件中移除。答复会记录所依据的前提，并在前提变化时予以说明。'}</FieldDescription>
        </Field>
        {noteOnly ? (
          <Field orientation="horizontal">
            <Checkbox id="question-keep-closed" checked={keepClosed} onCheckedChange={(v) => setKeepClosed(v === true)} data-testid="questions-keep-closed" />
            <FieldLabel htmlFor="question-keep-closed">保持关闭（再次提问将被拒绝；新问题可以关联回来）</FieldLabel>
          </Field>
        ) : null}
        {noteOnly && keepClosed ? (
          <Field>
            <FieldLabel htmlFor="question-keep-reason">保持关闭的原因</FieldLabel>
            <Input id="question-keep-reason" value={keepReason} onChange={(e) => setKeepReason(e.target.value)} maxLength={500} placeholder="已在 12/10 协调会上确定" data-testid="questions-keep-reason" />
          </Field>
        ) : null}
        {branching ? (
          <Field>
            <FieldLabel htmlFor="question-branch-name">修改所使用的分支</FieldLabel>
            <Input id="question-branch-name" value={branchName} onChange={(e) => setBranchName(e.target.value)} maxLength={80} placeholder={`为 ${row?.number ?? '该问题'} 的修改`} data-testid="questions-branch-name" />
            <FieldDescription>现在从 Main 创建分支并关联到本答复。分支合并前 Main 不会变更。</FieldDescription>
          </Field>
        ) : null}
        {refusal ? (
          <Alert variant="destructive" data-testid="questions-answer-refusal">
            <AlertDescription>{refusal}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            取消
          </Button>
          {!noteOnly ? (
            <Button variant="secondary" onClick={() => void save('assumed')} disabled={missing !== null} title={missing ?? '暂无答复：按你输入的内容先行推进设计，并要求客户确认'} data-testid="questions-answer-assume">
              按此方案推进
            </Button>
          ) : null}
          <Button onClick={() => void save(choice)} disabled={missing !== null || saving} title={missing ?? undefined} data-testid="questions-answer-save">
            {noteOnly ? picked?.label : '保存答复'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
