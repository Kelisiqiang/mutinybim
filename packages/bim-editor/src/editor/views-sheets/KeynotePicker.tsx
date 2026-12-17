'use client'

import { useMemo, type ReactNode } from 'react'
import { Field, FieldDescription, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../../ui/select'
import { keynoteChoices } from './keynotes'

type Props = {
  readonly value: string
  readonly onChange: (key: string) => void
}

/**
 * The Keynote tool's bar: pick a keynote from the tables in force (each add-on
 * ships one; a firm's own joins them), or type a key. The words show under it,
 * so a person sees what the key will mean in the sheet's keynote list.
 */
export function KeynotePicker({ value, onChange }: Props): ReactNode {
  const choices = useMemo(() => keynoteChoices(), [])
  const tables = useMemo(() => {
    const out = new Map<string, { name: string; rows: typeof choices }>()
    for (const c of choices) {
      const t = out.get(c.tableId) ?? { name: c.tableName, rows: [] }
      out.set(c.tableId, { name: t.name, rows: [...t.rows, c] })
    }
    return [...out.entries()]
  }, [choices])
  const picked = choices.find((c) => c.key === value.trim())
  return (
    <div className="pointer-events-auto absolute bottom-16 left-1/2 z-20 w-96 -translate-x-1/2 rounded-md border border-border bg-background p-3 shadow-md" data-testid="keynote-picker">
      <Field>
        <FieldLabel htmlFor="keynote-picker-key">索引</FieldLabel>
        <div className="flex items-center gap-2">
          <Select value={picked ? picked.key : ''} onValueChange={onChange}>
            <SelectTrigger className="h-8 flex-1" aria-label="选择索引" data-testid="keynote-picker-select">
              <SelectValue placeholder={choices.length > 0 ? '选择索引' : '暂无索引表'} />
            </SelectTrigger>
            <SelectContent>
              {tables.map(([id, t]) => (
                <SelectGroup key={id}>
                  <SelectLabel>{t.name}</SelectLabel>
                  {t.rows.map((c) => (
                    <SelectItem key={`${id}:${c.key}`} value={c.key}>
                      {c.key} · {c.text}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <Input id="keynote-picker-key" className="h-8 w-24" placeholder="或手动输入" value={value} onChange={(e) => onChange(e.target.value)} data-testid="keynote-picker-input" />
        </div>
        <FieldDescription data-testid="keynote-picker-words">
          {picked ? `${picked.key}：${picked.text}` : value.trim() ? `${value.trim()}：不在索引表中；图纸的列表会注明。` : '选择或输入索引键，然后点击适用的构件。'}
        </FieldDescription>
      </Field>
    </div>
  )
}
