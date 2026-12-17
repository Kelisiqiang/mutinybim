'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { fittingFamilies, familyMismatch, type Command, type FittingFamily, type ModelState, type RunSegment } from '@permitzip/bim-kernel'
import { Button } from '../../../ui/button'
import { Field, FieldDescription, FieldLabel } from '../../../ui/field'
import { Input } from '../../../ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../../../ui/select'

const NOT_LIVE = '实时编辑未连接，因此更改无法保存'
const MM_PER_FT = 304.8

type AccessoryKind = NonNullable<NonNullable<FittingFamily['pipe']>['accessory']>

/** How a plumber looks for an inline item (review video V1 3:12: "a menu of these kind of fittings"). */
const GROUPS: readonly { readonly label: string; readonly kinds: readonly AccessoryKind[] }[] = [
  { label: '管件', kinds: ['coupling', 'union'] },
  { label: '检查口', kinds: ['cleanout', 'test_tee'] },
  { label: '阀门', kinds: ['valve', 'prv'] },
  { label: '存水弯', kinds: ['trap'] },
  { label: '燃气', kinds: ['gas_cock', 'drip_leg'] },
]

/** The inline items this pipe takes, by group; empty groups are left out. */
export function inlineChoices(segment: RunSegment, model: ModelState): { label: string; families: FittingFamily[] }[] {
  const system = model.elements[segment.systemId]
  if (system?.kind !== 'mep_system') return []
  const fits = fittingFamilies().filter((f) => f.fittingTypes.includes('accessory') && familyMismatch(f, { fittingType: 'accessory', domain: 'pipe', sizes: [segment.size], systemKind: system.systemKind }) === null)
  const grouped = GROUPS.map((g) => ({ label: g.label, families: fits.filter((f) => f.pipe?.accessory !== undefined && g.kinds.includes(f.pipe.accessory)) }))
  const rest = fits.filter((f) => !GROUPS.some((g) => f.pipe?.accessory !== undefined && g.kinds.includes(f.pipe.accessory)))
  return [...grouped, ...(rest.length > 0 ? [{ label: '其他', families: rest }] : [])].filter((g) => g.families.length > 0)
}

/**
 * Add inline on the selected pipe: cleanouts, test tees, traps, valves,
 * couplings and gas items, grouped, at the top of the pipe's properties.
 * Placed at the given distance from the pipe's start (the middle by default);
 * drag it in the view to slide it along the pipe.
 */
export function PipeInlineForm({ segment, model, canEdit, onCommand }: { segment: RunSegment; model: ModelState; canEdit: boolean; onCommand: (command: Command) => string | null }) {
  const length = Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y, segment.end.z - segment.start.z)
  const [family, setFamily] = useState<string | undefined>(undefined)
  const [at, setAt] = useState(String(Math.round((length / 2 / MM_PER_FT) * 100) / 100))
  const [error, setError] = useState<string | null>(null)
  const groups = inlineChoices(segment, model)
  if (groups.length === 0) return null
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const ft = Number(at)
    if (!family) {
      setError('选择要添加的内容。')
      return
    }
    if (!(ft > 0)) {
      setError('输入沿管距离，以英尺计，从起点算起。')
      return
    }
    setError(onCommand({ type: 'place_run_accessory', accessoryId: `acc-${segment.id}-${Date.now().toString(36)}`, segmentId: segment.id, atMm: Math.round(ft * MM_PER_FT * 1000) / 1000, family }))
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2" data-testid="pipe-accessory">
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <Field>
          <FieldLabel htmlFor="bm-pipe-accessory">添加内嵌件</FieldLabel>
          <Select value={family} onValueChange={setFamily} disabled={!canEdit}>
            <SelectTrigger id="bm-pipe-accessory" size="sm" title={canEdit ? undefined : NOT_LIVE}>
              <SelectValue placeholder="检查口、存水弯、阀门…" />
            </SelectTrigger>
            <SelectContent>
              {groups.map((g) => (
                <SelectGroup key={g.label}>
                  <SelectLabel>{g.label}</SelectLabel>
                  {g.families.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="bm-pipe-accessory-at">距起点（英尺）</FieldLabel>
          <Input id="bm-pipe-accessory-at" inputMode="decimal" value={at} onChange={(e) => setAt(e.target.value)} disabled={!canEdit} />
        </Field>
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={!canEdit} title={canEdit ? undefined : NOT_LIVE}>
        <Plus data-icon="inline-start" />
        添加到本管
      </Button>
      {error ? (
        <FieldDescription className="text-danger-600" role="alert">
          {error}
        </FieldDescription>
      ) : (
        <FieldDescription>稍后在视图中拖动它沿管滑动。</FieldDescription>
      )}
    </form>
  )
}
