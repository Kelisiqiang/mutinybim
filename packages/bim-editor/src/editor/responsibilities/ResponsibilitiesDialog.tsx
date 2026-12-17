'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Hand, RefreshCw, Trash2, UserPlus } from 'lucide-react'
import { checkingContextFor, disciplineLabel, writeCheckingContext, type ModelState } from '@permitzip/bim-kernel'
import { responsibilityElementIds } from '../../contracts/bim/responsibilities/pin-scope'
import { SignoffCheckedAgainst } from '../code-change/SignoffCheckedAgainst'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Checkbox } from '../../ui/checkbox'
import { ConfirmAction } from '../../ui/confirm-action'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '../../ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Skeleton } from '../../ui/skeleton'
import { Spinner } from '../../ui/spinner'
import { Textarea } from '../../ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group'
import type { ResponsibilitiesResponse, ResponsibilityItem } from '../../contracts/bim/responsibilities/api'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { acceptResponsibilityFrom, decideRequestFrom, fetchResponsibilitiesFrom, nameResponsibleFrom, removeResponsibleFrom, takeResponsibilityFrom } from '../../contracts/bim/responsibilities/client'
import type { StoredScope } from '../../contracts/bim/responsibilities/model'
import { SCOPE_KIND_LABELS, SCOPE_KINDS, SHEET_SCOPE_HINT, scopeChoices, type Choice, type ScopeKind, type ScopeChoices } from './scope-choices'
import { recordedWords, takeOutcomeWords } from './signoff-words'
import { AssuranceButton } from '../signing/AssuranceButton'
import { SignoffSignatureLine } from '../signing/SignoffSignatureLine'
import { useAssuranceOffer, type AssuranceOffer } from '../signing/useAssuranceOffer'
import { secureLatestEntryFrom, secureOutcomeWords, type Assurance } from '../../contracts/bim/signing/client'

/**
 * Building Model › Manage › Responsibilities. The project lead names who is
 * responsible for each discipline (and, optionally, which part of it): a
 * person, or a company whose people approve each or any one of them. Each
 * named person accepts here before they count ("Waiting for J. Rao to
 * accept" until they do), and every acceptance is an entry in this model's
 * sign-off log. Anyone may "Take responsibility" for a discipline: at once
 * when they may edit the project and no one is named, otherwise as a request
 * the lead approves or declines here.
 */

export interface ResponsibilitiesDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly projectId: string
  readonly model: ModelState
}

type Load = { readonly state: 'loading' } | { readonly state: 'error'; readonly message: string } | { readonly state: 'ready'; readonly data: ResponsibilitiesResponse }

export function useResponsibilities(projectId: string, active: boolean): { readonly load: Load; readonly reload: () => void } {
  const port = useEditorHost().data.responsibilities
  const [attempt, setAttempt] = useState(0)
  const key = `${projectId}|${attempt}`
  // Answers are kept with the request they belong to; any other request reads as loading.
  const [answer, setAnswer] = useState<{ readonly key: string; readonly load: Load } | null>(null)
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    fetchResponsibilitiesFrom(port, projectId, controller.signal)
      .then((data) => setAnswer({ key, load: { state: 'ready', data } }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        console.error('[Responsibilities] loading failed', err)
        setAnswer({ key, load: { state: 'error', message: err instanceof Error ? err.message : '责任归属加载失败。' } })
      })
    return () => controller.abort()
  }, [port, projectId, active, key])
  const load: Load = answer && answer.key === key ? answer.load : { state: 'loading' }
  return { load, reload: useCallback(() => setAttempt((n) => n + 1), []) }
}

function scopeFor(kind: ScopeKind, values: readonly string[]): StoredScope | undefined {
  if (kind === 'whole' || values.length === 0) return undefined
  return { [kind]: [...values] }
}

type FormMode = 'person' | 'firm' | 'take'

function PickOne({ id, label, placeholder, value, onChange, options }: { id: string; label: string; placeholder: string; value: string; onChange: (v: string) => void; options: readonly Choice[] }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label={label}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

/** Name a person or a company (the lead), or take responsibility yourself: discipline and, optionally, which part. */
function NameForm({ mode, projectId, data, choices, onDone, onCancel }: { mode: FormMode; projectId: string; data: ResponsibilitiesResponse; choices: ScopeChoices; onDone: (notice: string | null) => void; onCancel: () => void }) {
  const port = useEditorHost().data.responsibilities
  const [who, setWho] = useState('')
  const [discipline, setDiscipline] = useState('')
  const [rule, setRule] = useState<'each' | 'any_one'>('each')
  const [kind, setKind] = useState<ScopeKind>('whole')
  const [values, setValues] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const options: readonly Choice[] = kind === 'whole' ? [] : choices[kind]
  const people: readonly Choice[] = data.candidates.map((c) => ({ value: c.id, label: c.label }))
  const firms: readonly Choice[] = data.firms.map((f) => ({ value: f.organizationId, label: f.name }))
  const blocked =
    mode !== 'take' && who === ''
      ? mode === 'firm'
        ? '请选择公司。'
        : '请选择人员。'
      : discipline === ''
        ? '请选择专业。'
        : kind !== 'whole' && values.length === 0
          ? `至少勾选一项${SCOPE_KIND_LABELS[kind].toLowerCase()}，或选择全部。`
          : null

  async function save() {
    if (blocked) return
    setSaving(true)
    setError(null)
    try {
      const scope = scopeFor(kind, values)
      const words = kind === 'whole' ? undefined : options.filter((o) => values.includes(o.value)).map((o) => o.label).join(', ')
      const extra = { ...(scope ? { scope } : {}), ...(words ? { scopeWords: words } : {}) }
      if (mode === 'take') {
        const out = await takeResponsibilityFrom(port, projectId, { discipline, ...extra })
        onDone(takeOutcomeWords(out, choices.disciplines.find((d) => d.value === discipline)?.label ?? discipline))
      } else if (mode === 'firm') {
        await nameResponsibleFrom(port, projectId, { kind: 'firm', organizationId: who, discipline, approvalRule: rule, ...extra })
        onDone(null)
      } else {
        await nameResponsibleFrom(port, projectId, { kind: 'person', personId: who, discipline, ...extra })
        onDone(null)
      }
    } catch (err) {
      console.error('[Responsibilities] saving failed', { mode, err })
      setError(err instanceof Error ? err.message : '保存失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className="rounded-md border p-3"
      data-testid={`responsibility-${mode}-form`}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      <FieldGroup>
        {mode === 'person' ? (
          <Field>
            <FieldLabel htmlFor="resp-person">人员</FieldLabel>
            {people.length === 0 ? <p className="text-sm text-muted-foreground">暂无其他人员可查看本项目。请先向项目添加人员。</p> : <PickOne id="resp-person" label="人员" placeholder="谁负责" value={who} onChange={setWho} options={people} />}
          </Field>
        ) : null}
        {mode === 'firm' ? (
          <>
            <Field>
              <FieldLabel htmlFor="resp-firm">公司</FieldLabel>
              {firms.length === 0 ? (
                <p className="text-sm text-muted-foreground">暂无公司中有可查看本项目的人员。请先为公司人员开通门户访问权限。</p>
              ) : (
                <PickOne id="resp-firm" label="公司" placeholder="选择公司" value={who} onChange={setWho} options={firms} />
              )}
            </Field>
            <Field>
              <FieldLabel>谁负责批准</FieldLabel>
              <ToggleGroup type="single" variant="outline" size="sm" value={rule} onValueChange={(v) => (v === 'each' || v === 'any_one') && setRule(v)} aria-label="谁负责批准">
                <ToggleGroupItem value="each">全员</ToggleGroupItem>
                <ToggleGroupItem value="any_one">任一成员</ToggleGroupItem>
              </ToggleGroup>
            </Field>
          </>
        ) : null}
        <Field>
          <FieldLabel htmlFor={`resp-${mode}-discipline`}>专业</FieldLabel>
          <PickOne id={`resp-${mode}-discipline`} label="专业" placeholder="选择专业" value={discipline} onChange={setDiscipline} options={choices.disciplines} />
        </Field>
        <Field>
          <FieldLabel htmlFor={`resp-${mode}-part`}>范围</FieldLabel>
          <Select
            value={kind}
            onValueChange={(v) => {
              const next = SCOPE_KINDS.find((k) => k === v)
              if (next) {
                setKind(next)
                setValues([])
              }
            }}
          >
            <SelectTrigger id={`resp-${mode}-part`} aria-label="范围">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {SCOPE_KINDS.map((k) => (
                  <SelectItem key={k} value={k} disabled={k !== 'whole' && choices[k].length === 0}>
                    {SCOPE_KIND_LABELS[k]}
                    {k !== 'whole' && choices[k].length === 0 ? '（本模型中无）' : ''}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {kind === 'sheets' ? <FieldDescription>{SHEET_SCOPE_HINT}</FieldDescription> : null}
          {kind !== 'whole' ? (
            <div className="flex max-h-32 flex-col gap-1 overflow-y-auto" role="group" aria-label={SCOPE_KIND_LABELS[kind]}>
              {options.map((o) => (
                <label key={o.value} className="flex items-center gap-2 text-sm">
                  <Checkbox aria-label={o.label} checked={values.includes(o.value)} onCheckedChange={(on) => setValues((v) => (on === true ? [...v, o.value] : v.filter((x) => x !== o.value)))} />
                  {o.label}
                </label>
              ))}
            </div>
          ) : null}
        </Field>
        {error ? <FieldError data-testid="responsibility-form-error">{error}</FieldError> : null}
      </FieldGroup>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          取消
        </Button>
        <Button type="submit" disabled={blocked !== null || saving} title={blocked ?? undefined} data-testid="responsibility-form-save">
          {saving ? <Spinner aria-hidden /> : null}
          {mode === 'take' ? '承担责任' : '指定人员'}
        </Button>
      </div>
    </form>
  )
}

function Row({
  item,
  data,
  busy,
  projectId,
  signing,
  signedTick,
  model,
  onAccept,
  onAcceptSecured,
  onRemove,
  onDecide,
  onNameFromFirm,
}: {
  model: ModelState
  item: ResponsibilityItem
  data: ResponsibilitiesResponse
  busy: boolean
  projectId: string
  signing: AssuranceOffer
  signedTick: number
  onAccept: () => void
  onAcceptSecured: (assurance: Assurance) => void
  onRemove: () => Promise<void>
  onDecide: (grant: boolean, note?: string) => Promise<void>
  onNameFromFirm: (personId: string) => void
}) {
  const [declining, setDeclining] = useState(false)
  const [note, setNote] = useState('')
  const [picking, setPicking] = useState('')
  const canName = data.powers.canName
  const deciders = data.deciders.map((d) => d.label).join('、') || '项目负责人'
  const firmPeople = item.partyKind === 'firm' ? (data.firms.find((f) => f.organizationId === item.organizationId)?.people ?? []) : []
  const status =
    item.partyKind === 'firm' ? (
      <Badge variant="outline">{item.approvalRule === 'any_one' ? '其任一成员批准即可' : '其全员批准'}</Badge>
    ) : item.pendingRequest ? (
      <Badge variant="outline" data-testid="responsibility-requested">
        请求承担责任 · 等待 {deciders} 批准
      </Badge>
    ) : item.acceptedAt ? (
      <Badge variant="secondary">已接受</Badge>
    ) : (
      <Badge variant="outline" data-testid="responsibility-waiting">
        等待 {item.label} 确认
      </Badge>
    )
  return (
    <li className="flex flex-col gap-1.5 py-1.5" data-testid="responsibility-row" data-id={item.id}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium">
            {item.label}
            {item.firmEntryId ? <span className="font-normal text-muted-foreground">（来自 {data.responsibilities.find((r) => r.id === item.firmEntryId)?.label ?? '某公司'}）</span> : null}
          </span>
          <span className="text-xs text-muted-foreground">{item.wholeDiscipline ? '全部范围' : item.scopeWords}</span>
          {item.acceptedAt && item.acceptedSignoffSeq !== null ? (
            <span className="text-xs text-muted-foreground" data-testid="responsibility-recorded">
              {recordedWords(item.acceptedAt, item.acceptedSignoffSeq)}
            </span>
          ) : null}
          {item.acceptedAt && item.acceptedSignoffSeq !== null ? <><SignoffSignatureLine projectId={projectId} subjectId={item.id} seq={item.acceptedSignoffSeq} refreshKey={signedTick} /><SignoffCheckedAgainst projectId={projectId} subjectId={item.id} seq={item.acceptedSignoffSeq} model={model} refreshKey={signedTick} /></> : null}
        </div>
        {status}
        {item.isMine && !item.acceptedAt && item.partyKind === 'person' ? (
          <>
            <Button size="sm" onClick={onAccept} disabled={busy} data-testid="responsibility-accept">
              接受
            </Button>
            <AssuranceButton size="sm" offer={signing} busy={busy} onSecure={onAcceptSecured} action="Accept" testId="responsibility-accept-signed" />
          </>
        ) : null}
        {item.pendingRequest && data.canDecideRequests && !declining ? (
          <>
            <Button size="sm" disabled={busy} onClick={() => void onDecide(true)} data-testid="responsibility-grant">
              批准
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setDeclining(true)} data-testid="responsibility-decline">
              拒绝…
            </Button>
          </>
        ) : null}
        {canName && !item.pendingRequest ? (
          <ConfirmAction title={`移除 ${item.label}？`} description="其将不再批准此部分。已有批准记录保留在签署日志中。" confirmLabel="移除" destructive onConfirm={onRemove}>
            <Button size="icon" variant="ghost" aria-label={`移除 ${item.label}`} disabled={busy} data-testid="responsibility-remove">
              <Trash2 aria-hidden />
            </Button>
          </ConfirmAction>
        ) : null}
      </div>
      {item.pendingRequest && data.canDecideRequests ? (
        <p className="text-xs" data-testid="responsibility-request-words">
          {item.label} 请求对 {disciplineLabel(item.discipline)}
          {item.wholeDiscipline ? '' : `（${item.scopeWords}）`} 承担责任。请批准或拒绝。
        </p>
      ) : null}
      {declining ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (note.trim() !== '') void onDecide(false, note.trim()).then(() => setDeclining(false))
          }}
        >
          <Textarea aria-label={`拒绝 ${item.label} 请求的原因`} placeholder="说明原因，便于对方了解" value={note} maxLength={2000} autoFocus onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" type="submit" variant="destructive" disabled={busy || note.trim() === ''} title={note.trim() === '' ? '请说明拒绝原因，便于对方了解。' : undefined}>
              拒绝
            </Button>
            <Button size="sm" type="button" variant="ghost" onClick={() => setDeclining(false)}>
              取消
            </Button>
          </div>
        </form>
      ) : null}
      {item.partyKind === 'firm' && canName ? (
        <div className="flex flex-wrap items-center gap-2 pl-4">
          {firmPeople.length === 0 ? (
            <span className="text-xs text-muted-foreground">该公司暂无人员可查看本项目，此条目暂不生效。</span>
          ) : (
            <>
              <PickOne id={`firm-person-${item.id}`} label={`${item.label} 的人员`} placeholder={`从 ${item.label} 中选择人员`} value={picking} onChange={setPicking} options={firmPeople.map((p) => ({ value: p.id, label: p.label }))} />
              <Button size="sm" variant="outline" disabled={picking === '' || busy} title={picking === '' ? '请先选择人员。' : undefined} onClick={() => onNameFromFirm(picking)} data-testid="responsibility-name-from-firm">
                指定人员
              </Button>
            </>
          )}
        </div>
      ) : null}
    </li>
  )
}

export function ResponsibilitiesDialog({ open, onOpenChange, projectId, model }: ResponsibilitiesDialogProps) {
  const host = useEditorHost().data
  const { load, reload } = useResponsibilities(projectId, open)
  const [mode, setMode] = useState<FormMode | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ readonly tone: 'ok' | 'error'; readonly text: string } | null>(null)
  const signing = useAssuranceOffer(open)
  const [signedTick, setSignedTick] = useState(0)
  const choices = useMemo<ScopeChoices>(() => (open ? scopeChoices(model) : { disciplines: [], levels: [], systems: [], groups: [], sheets: [] }), [open, model])

  const act = async (fn: () => Promise<string | null>, what: string) => {
    setBusy(true)
    setNotice(null)
    try {
      const done = await fn()
      if (done) setNotice({ tone: 'ok', text: done })
      reload()
    } catch (err) {
      console.error(`[Responsibilities] ${what} failed`, err)
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : `${what}失败，请重试。` })
    } finally {
      setBusy(false)
    }
  }

  const grouped = useMemo(() => {
    if (load.state !== 'ready') return []
    const by = new Map<string, ResponsibilityItem[]>()
    for (const r of load.data.responsibilities) by.set(r.discipline, [...(by.get(r.discipline) ?? []), r])
    const named = new Map(choices.disciplines.map((c) => [c.value, c.label]))
    return [...by.entries()].map(([d, items]) => ({ discipline: d, label: named.get(d) ?? disciplineLabel(d), items }))
  }, [load, choices])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" data-testid="responsibilities-dialog">
        <DialogHeader>
          <DialogTitle>责任归属</DialogTitle>
          <DialogDescription>各专业由谁负责，以及具体负责哪部分。合并到 Main 需要各覆盖人员的批准。</DialogDescription>
        </DialogHeader>
        {load.state === 'loading' ? (
          <div aria-busy="true" className="flex flex-col gap-2">
            <span className="sr-only">正在加载责任归属</span>
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        ) : load.state === 'error' ? (
          <Alert variant="destructive" data-testid="responsibilities-error">
            <AlertTitle>责任归属加载失败</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-2">
              <span>{load.message}</span>
              <Button size="sm" variant="outline" onClick={reload}>
                <RefreshCw data-icon="inline-start" />
                重试
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
            <p className="text-sm text-muted-foreground" data-testid="responsibilities-lead">
              {load.data.leads.length > 0
                ? `项目负责人：${load.data.leads.map((l) => l.label).join('、')}。他们批准未指定人员的部分。`
                : '未指定项目负责人，未指定人员的部分需等待有人承担责任。'}
            </p>
            {notice ? (
              <Alert variant={notice.tone === 'error' ? 'destructive' : 'default'} data-testid="responsibilities-notice">
                <AlertDescription>{notice.text}</AlertDescription>
              </Alert>
            ) : null}
            {grouped.length === 0 ? (
              <Empty data-testid="responsibilities-empty">
                <EmptyHeader>
                  <EmptyTitle>尚未指定任何人</EmptyTitle>
                  <EmptyDescription>{load.data.powers.canName ? '指定各专业负责人。每人接受后方可批准合并。' : '由项目负责人指定各专业负责人，或你可为某一专业承担责任。'}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              grouped.map((g) => (
                <section key={g.discipline} aria-label={g.label}>
                  <h3 className="text-sm font-semibold">{g.label}</h3>
                  <ul className="divide-y">
                    {g.items.map((item) => (
                      <Row
                        key={item.id}
                        item={item}
                        data={load.data}
                        busy={busy}
                        projectId={projectId}
                        signing={signing}
                        signedTick={signedTick}
                        model={model}
                        onAccept={() =>
                          void act(async () => {
                            const out = await acceptResponsibilityFrom(host.responsibilities, projectId, item.id, writeCheckingContext(checkingContextFor(model, { elementIds: responsibilityElementIds(model, item) })))
                            return out.signoffSeq !== null ? `已接受。${recordedWords(out.acceptedAt, out.signoffSeq)}。` : '已接受。'
                          }, 'accept it')
                        }
                        onAcceptSecured={(assurance) =>
                          void act(async () => {
                            const out = await acceptResponsibilityFrom(host.responsibilities, projectId, item.id, writeCheckingContext(checkingContextFor(model, { elementIds: responsibilityElementIds(model, item) })))
                            const secured = await secureLatestEntryFrom(host.signing, projectId, item.id, assurance)
                            setSignedTick((n) => n + 1)
                            return `已接受。${secureOutcomeWords(secured)}${secured.level === 'recorded' && out.signoffSeq !== null ? ` ${recordedWords(out.acceptedAt, out.signoffSeq)}。` : ''}`
                          }, 'accept it')
                        }
                        onRemove={() =>
                          act(async () => {
                            await removeResponsibleFrom(host.responsibilities, projectId, item.id)
                            return `${item.label} 不再在此项目中承担责任。`
                          }, 'remove them')
                        }
                        onDecide={(grant, note) =>
                          act(async () => {
                            await decideRequestFrom(host.responsibilities, projectId, item.id, { grant, ...(note ? { note } : {}) })
                            return grant ? `${item.label} 现为责任人。` : `已拒绝。${item.label} 可查看原因。`
                          }, 'decide the request')
                        }
                        onNameFromFirm={(personId) =>
                          void act(async () => {
                            await nameResponsibleFrom(host.responsibilities, projectId, { kind: 'firm_person', firmEntryId: item.id, personId })
                            return '已指定。他们自行接受后方可批准。'
                          }, 'name them')
                        }
                      />
                    ))}
                  </ul>
                </section>
              ))
            )}
            {mode ? (
              <NameForm
                key={mode}
                mode={mode}
                projectId={projectId}
                data={load.data}
                choices={choices}
                onCancel={() => setMode(null)}
                onDone={(text) => {
                  setMode(null)
                  if (text) setNotice({ tone: 'ok', text })
                  reload()
                }}
              />
            ) : null}
          </div>
        )}
        <DialogFooter>
          {load.state === 'ready' && mode === null ? (
            <>
              <Button variant="outline" onClick={() => setMode('take')} data-testid="responsibility-take">
                <Hand data-icon="inline-start" />
                承担责任…
              </Button>
              <Button
                variant="outline"
                onClick={() => setMode('person')}
                disabled={!load.data.powers.canName}
                title={load.data.powers.canName ? undefined : '仅项目负责人可指定责任人员。'}
                data-testid="responsibility-name"
              >
                <UserPlus data-icon="inline-start" />
                指定人员
              </Button>
              {load.data.powers.canName ? (
                <Button variant="ghost" onClick={() => setMode('firm')} data-testid="responsibility-name-firm">
                  指定公司
                </Button>
              ) : null}
            </>
          ) : null}
          <DialogClose asChild>
            <Button variant="ghost">关闭</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
