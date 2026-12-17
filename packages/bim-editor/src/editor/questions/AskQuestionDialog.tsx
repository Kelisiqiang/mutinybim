'use client'

import { useState } from 'react'
import type { ElementId } from '@permitzip/bim-kernel'
import { Alert, AlertDescription } from '../../ui/alert'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Textarea } from '../../ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import { NAMED_AUDIENCES, QUESTION_TYPES, type QuestionCommand, type KnownQuestionType as QuestionType } from '../../contracts/bim/questions/kernel'
import { newElementId } from '../placement'
import { AUDIENCE_LABEL, TYPE_LABEL } from './question-rows'

const TYPE_HINT: Readonly<Record<QuestionType, string>> = {
  question: '需要对方告知。答复前保持打开。',
  assumption: '我们先行按此推进，并请对方确认。',
  field_verify: '由现场人员核验。核验前保持打开。',
}

function isQuestionType(v: string): v is QuestionType {
  return (QUESTION_TYPES as readonly string[]).includes(v)
}

interface Props {
  readonly open: boolean
  /** What the question is about: the elements selected on the plan. */
  readonly elementIds: readonly ElementId[]
  /** "SD-1, SD-2": what the person sees selected. */
  readonly aboutLabel: string
  readonly submit: (command: QuestionCommand, undoLabel: string) => string | null
  readonly onClose: () => void
  /** Asking a closed question anew: the new question links back ("Asked before: Q-12, closed: not in scope"). */
  readonly askedBefore?: { readonly id: ElementId; readonly words: string } | null
}

/** Ask about what is selected: the question, who it is for, and whether it holds the issue. Esc or Cancel closes with nothing added. */
export function AskQuestionDialog({ open, elementIds, aboutLabel, submit, onClose, askedBefore }: Props) {
  const [text, setText] = useState('')
  const [type, setType] = useState<QuestionType>('question')
  const [askOf, setAskOf] = useState<string>('client')
  const [holds, setHolds] = useState(false)
  const [closeBy, setCloseBy] = useState('')
  const [refusal, setRefusal] = useState<string | null>(null)

  const missing = text.trim() === '' ? '请先输入问题。' : elementIds.length === 0 ? '请先在图纸上选中问题所涉及的内容。' : null

  const reset = () => {
    setText('')
    setType('question')
    setHolds(false)
    setCloseBy('')
    setRefusal(null)
  }

  const save = () => {
    if (missing) return
    const refused = submit(
      {
        type: 'add_question',
        questions: [
          {
            questionId: newElementId('question'),
            type,
            text: text.trim(),
            askOf,
            anchor: { elementIds: [...elementIds] },
            ...(holds && type !== 'assumption' ? { blocksIssue: true } : {}),
            ...(closeBy.trim() ? { closeBy: closeBy.trim() } : {}),
            ...(askedBefore ? { askedBefore: askedBefore.id } : {}),
          },
        ],
      },
      type === 'assumption' ? '添加假设' : '添加问题',
    )
    if (refused) {
      setRefusal(refused)
      return
    }
    reset()
    onClose()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset()
          onClose()
        }
      }}
    >
      <DialogContent data-testid="questions-ask-dialog">
        <DialogHeader>
          <DialogTitle>关于 {aboutLabel || '当前选择'} 提问</DialogTitle>
          <DialogDescription>{askedBefore ? `新建一个关联回 ${askedBefore.words} 的问题。固定到相同内容。` : '固定到当前选中的内容，并显示在「协调 › 问题」中。'}</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="question-text">问题</FieldLabel>
            <Textarea id="question-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="此处置梁吗？请确认。" maxLength={1000} data-testid="questions-ask-text" />
          </Field>
          <Field>
            <FieldLabel>类型</FieldLabel>
            <ToggleGroup type="single" variant="outline" value={type} onValueChange={(v) => isQuestionType(v) && setType(v)} aria-label="类型">
              {QUESTION_TYPES.map((t) => (
                <ToggleGroupItem key={t} value={t} data-testid={`questions-ask-type-${t}`}>
                  {TYPE_LABEL[t]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <FieldDescription>{TYPE_HINT[type]}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="question-ask-of">提问对象</FieldLabel>
            <Select value={askOf} onValueChange={setAskOf}>
              <SelectTrigger id="question-ask-of" data-testid="questions-ask-of">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {NAMED_AUDIENCES.map((a) => (
                    <SelectItem key={a} value={a}>
                      {AUDIENCE_LABEL[a]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field orientation="horizontal">
            <Checkbox id="question-holds" checked={holds} onCheckedChange={(v) => setHolds(v === true)} disabled={type === 'assumption'} aria-label="阻塞出图" data-testid="questions-ask-holds" />
            <FieldLabel htmlFor="question-holds">阻塞出图</FieldLabel>
            <FieldDescription>{type === 'assumption' ? '假设不会阻塞出图：设计按此先行推进。' : '问题打开期间，展示该内容的图纸无法出图。'}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="question-close-by">需在此日期前解决（可选）</FieldLabel>
            <Input id="question-close-by" value={closeBy} onChange={(e) => setCloseBy(e.target.value)} placeholder="DD" maxLength={40} />
          </Field>
        </FieldGroup>
        {refusal ? (
          <Alert variant="destructive" data-testid="questions-ask-refusal">
            <AlertDescription>{refusal}</AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              reset()
              onClose()
            }}
          >
            取消
          </Button>
          <Button onClick={save} disabled={missing !== null} title={missing ?? undefined} data-testid="questions-ask-save">
            {type === 'assumption' ? '添加假设' : '添加问题'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
