'use client'

import { useState } from 'react'
import type { DesignLimit, DesignLimitSeverity } from '@permitzip/bim-kernel/policy'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Textarea } from '../../ui/textarea'

const SEVERITY_WORDS: Readonly<Record<DesignLimitSeverity, string>> = { error: '问题在修正前挂起', warning: '警告', info: '仅提示' }

interface Draft {
  label: string
  quantity: string
  unit: string
  min: string
  max: string
  target: string
  severity: DesignLimitSeverity
  source: string
  note: string
  discipline: string
  systems: string
}

function draftOf(limit: DesignLimit | null): Draft {
  return {
    label: limit?.label ?? '',
    quantity: limit?.quantity ?? 'velocity',
    unit: limit?.unit ?? 'ft/s',
    min: limit?.band.min?.toString() ?? '',
    max: limit?.band.max?.toString() ?? '',
    target: limit?.band.target?.toString() ?? '',
    severity: limit?.severity ?? 'warning',
    source: limit?.citation.source ?? '',
    note: limit?.citation.note ?? '',
    discipline: limit?.appliesTo.discipline ?? '',
    systems: (limit?.appliesTo.systems ?? []).join(', '),
  }
}

const num = (s: string): number | undefined => (s.trim() === '' ? undefined : Number(s))
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80) || 'limit'

/** The limit a draft describes, keeping the id (and what it applies to beyond discipline and systems) of the row being changed. */
function limitOf(draft: Draft, initial: DesignLimit | null): DesignLimit {
  const systems = draft.systems.split(',').map((s) => s.trim()).filter((s) => s.length > 0)
  const min = num(draft.min)
  const max = num(draft.max)
  const target = num(draft.target)
  return {
    id: initial?.id ?? `firm:${slug(draft.label)}`,
    label: draft.label.trim(),
    quantity: draft.quantity.trim(),
    unit: draft.unit.trim(),
    appliesTo: {
      ...(initial?.appliesTo ?? {}),
      ...(draft.discipline.trim() ? { discipline: draft.discipline.trim() } : { discipline: undefined }),
      ...(systems.length > 0 ? { systems } : { systems: undefined }),
    },
    band: { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}), ...(target !== undefined ? { target } : {}) },
    severity: draft.severity,
    citation: { source: draft.source.trim(), ...(draft.note.trim() ? { note: draft.note.trim() } : {}) },
    ...(initial?.stages ? { stages: initial.stages } : {}),
  }
}

function withoutUndefined(limit: DesignLimit): DesignLimit {
  const a = Object.fromEntries(Object.entries(limit.appliesTo).filter(([, v]) => v !== undefined))
  return { ...limit, appliesTo: a }
}

/**
 * Add or change one design limit. Esc and Cancel close without saving; Save
 * checks the limit in words first ("the minimum is above the maximum") and
 * stays open with the problem shown until it is fixed or cancelled.
 */
export function DesignLimitEditor({ initial, fallback, onCancel, onSave }: { readonly initial: DesignLimit | null; readonly fallback: DesignLimit | null; readonly onCancel: () => void; readonly onSave: (limit: DesignLimit) => Promise<boolean> }) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(initial))
  const [problems, setProblems] = useState<readonly string[]>([])
  const [saving, setSaving] = useState(false)
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }))

  const submit = async () => {
    const limit = withoutUndefined(limitOf(draft, initial))
    const bad = [limit.band.min, limit.band.max, limit.band.target].some((v) => v !== undefined && !Number.isFinite(v))
    const { designLimitSchema } = await import('@permitzip/bim-kernel/policy')
    const parsed = designLimitSchema.safeParse(limit)
    const found = [...(bad ? ['最小值、最大值和目标必须为数字。'] : []), ...(parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(' ') || '限制'}: ${i.message}`))]
    setProblems(found)
    if (found.length > 0) return
    setSaving(true)
    const ok = await onSave(limit)
    setSaving(false)
    if (!ok) setProblems(['\u672a\u80fd\u4fdd\u5b58\uff0c\u539f\u56e0\u663e\u793a\u5728\u4e0a\u65b9\u5217\u8868\u4e2d\u3002'])
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? `修改 ${initial.label}` : '添加设计限制'}</DialogTitle>
          <DialogDescription>{fallback ? `默认值是 ${fallback.band.max ?? fallback.band.min ?? fallback.band.target} ${fallback.unit}（${fallback.citation.source}）。` : '说明它测量什么、允许的区间以及数值来源。'}</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="dl-label">名称</FieldLabel>
            <Input id="dl-label" value={draft.label} onChange={set('label')} placeholder="住宅冷水流速" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="dl-quantity">测量对象</FieldLabel>
              <Input id="dl-quantity" value={draft.quantity} onChange={set('quantity')} placeholder="流速" disabled={initial !== null} />
            </Field>
            <Field>
              <FieldLabel htmlFor="dl-unit">单位</FieldLabel>
              <Input id="dl-unit" value={draft.unit} onChange={set('unit')} placeholder="ft/s" />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field>
              <FieldLabel htmlFor="dl-min">最小值</FieldLabel>
              <Input id="dl-min" inputMode="decimal" value={draft.min} onChange={set('min')} />
            </Field>
            <Field>
              <FieldLabel htmlFor="dl-max">最大值</FieldLabel>
              <Input id="dl-max" inputMode="decimal" value={draft.max} onChange={set('max')} data-testid="design-limit-max" />
            </Field>
            <Field>
              <FieldLabel htmlFor="dl-target">目标值</FieldLabel>
              <Input id="dl-target" inputMode="decimal" value={draft.target} onChange={set('target')} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="dl-discipline">专业</FieldLabel>
              <Input id="dl-discipline" value={draft.discipline} onChange={set('discipline')} placeholder="任意" />
            </Field>
            <Field>
              <FieldLabel htmlFor="dl-systems">系统</FieldLabel>
              <Input id="dl-systems" value={draft.systems} onChange={set('systems')} placeholder="任意" />
              <FieldDescription>用逗号分隔。</FieldDescription>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="dl-severity">违反时的级别</FieldLabel>
            <Select value={draft.severity} onValueChange={(v) => setDraft((d) => ({ ...d, severity: v === 'error' || v === 'info' ? v : 'warning' }))}>
              <SelectTrigger id="dl-severity">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SEVERITY_WORDS) as DesignLimitSeverity[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {SEVERITY_WORDS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="dl-source">来源</FieldLabel>
            <Input id="dl-source" value={draft.source} onChange={set('source')} placeholder="PermitZIP 实践，2026 年 11 月设计审查" />
          </Field>
          <Field>
            <FieldLabel htmlFor="dl-note">备注</FieldLabel>
            <Textarea id="dl-note" value={draft.note} onChange={set('note')} rows={2} />
          </Field>
          {problems.length > 0 && <FieldError errors={problems.map((message) => ({ message }))} />}
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            取消
          </Button>
          <Button onClick={() => void submit()} disabled={saving} data-testid="design-limit-save">
            {saving ? '保存中…' : '保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
