'use client'

import { clientOnly as dynamic } from '@permitzip/bim-editor/client-only'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Command, ElementId, ModelState, Vec2 } from '@permitzip/bim-kernel'
import { acceptAll, acceptedSpacesCommand, decide, proposeRooms, type ProposalDecision, type ReviewedProposal } from './propose-rooms'
import type { DrawSpaceMode } from './SpacesPlanLayer'
import type { SeparatorLine } from './separator-tool'
import { traceableUnderlays } from './trace-geometry'
import { acceptedWallRoomsCommand, proposeRoomsFromWalls } from './walls-rooms'
import { linkedPlanHeight, linkedReferenceWords } from '../linked-reference/linked-reference-store'
import { useLinkedReferenceState } from '../linked-reference/use-linked-reference'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { drawingLineworkFrom } from './use-underlays'
import { useFireAreas } from './use-fire-areas'

const AddUnderlayDialog = dynamic(() => import('./AddUnderlayDialog').then((m) => m.AddUnderlayDialog), { ssr: false })
const CalibrateUnderlayDialog = dynamic(() => import('./CalibrateUnderlayDialog').then((m) => m.CalibrateUnderlayDialog), { ssr: false })
const SplitSpaceDialog = dynamic(() => import('./SplitSpaceDialog').then((m) => m.SplitSpaceDialog), { ssr: false })

interface Options {
  readonly projectId: string
  readonly model: ModelState | null
  readonly levelId: ElementId | null
  readonly viewId?: ElementId
  readonly levelName: string | null
  readonly submit: (command: Command, undoLabel: string) => string | null
  /** Where a newly calibrated drawing's first picked point lands (the plan's centre). */
  readonly planCentre: Vec2
  /** The newest model when a proposal is made or accepted; `model` may be a slice that refreshes only for underlays and levels. */
  readonly currentModel?: () => ModelState | null
}

/** "Propose rooms from this drawing", as the panel shows it. Nothing is written until the person accepts. */
export type ProposeState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading'; readonly drawing: string }
  | { readonly kind: 'empty'; readonly message: string }
  | { readonly kind: 'error'; readonly message: string }
  /** `underlayId` null and `seeds` set: found from the walls (Find rooms from walls), accepted as rooms bounded by them. */
  | { readonly kind: 'review'; readonly drawing: string; readonly underlayId: ElementId | null; readonly proposals: readonly ReviewedProposal[]; readonly alreadySpaces: number; readonly seeds?: Readonly<Record<string, Vec2>>; /** Rooms a linked model's wall bounds: made from these outlines. */ readonly linkedOutlines?: Readonly<Record<string, readonly Vec2[]>> }

export interface ProposeControls {
  readonly state: ProposeState
  /** Why the action is off, in words; null when it can run. */
  readonly reason: string | null
  readonly start: () => void
  /** Find rooms from walls: the same review, from the walls on this level. */
  readonly startFromWalls: () => void
  /** Why Find rooms from walls is off, in words; null when it can run. */
  readonly wallsReason: string | null
  /** "Use the linked model's walls" for Find rooms from walls: shown when a model is linked, on by default. */
  readonly linkedWalls: { readonly shown: boolean; readonly on: boolean; readonly toggle: () => void; /** Why they can't be used right now (still loading, failed), in words. */ readonly note: string | null }
  readonly decide: (key: string, decision: ProposalDecision) => void
  readonly acceptAll: () => void
  /** Writes the accepted rooms as spaces in one undoable step; the refusal in words, or null. */
  readonly commit: () => string | null
  /** Leave with nothing written. */
  readonly cancel: () => void
}

/**
 * The Spaces tool's state in one place, so the surface mounts it with one
 * hook: the Draw space mode for the plan layer (or the proposed rooms shown
 * as ghosts), the panel's handlers, and the Add drawing / Set scale dialogs.
 * Esc on the plan ends drawing or reviewing; closing a dialog changes nothing.
 */
export function useSpacesTool({ projectId, model, levelId, viewId, levelName, submit, planCentre, currentModel }: Options) {
  const underlays = useEditorHost().data.underlays
  const [mode, setMode] = useState<DrawSpaceMode | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [calibrating, setCalibrating] = useState<ElementId | null>(null)
  const [proposeRaw, setPropose] = useState<ProposeState>({ kind: 'idle' })
  // Two viewports on the same level can have different view-only drawings.
  // Returning to a plan starts a new review, even if the old read just finished.
  const plan = useMemo(() => ({ levelId, viewId }), [levelId, viewId])
  const [startedOn, setStartedOn] = useState<typeof plan | null>(null)
  const [splitLine, setSplitLine] = useState<SeparatorLine | null>(null)
  const propose = useMemo<ProposeState>(() => (startedOn === plan ? proposeRaw : { kind: 'idle' }), [proposeRaw, startedOn, plan])

  const underlay = calibrating && model ? model.elements[calibrating] : undefined
  const proposeFrom = useMemo(() => (model && levelId ? (traceableUnderlays(model, levelId, viewId)[0] ?? null) : null), [model, levelId, viewId])
  const cancelPropose = useCallback(() => setPropose({ kind: 'idle' }), [])
  const stop = useCallback(() => {
    setMode(null)
    setPropose({ kind: 'idle' })
  }, [])

  // Esc leaves the review with nothing written, wherever the focus is.
  const reviewing = propose.kind === 'review'
  useEffect(() => {
    if (!reviewing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPropose({ kind: 'idle' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [reviewing])

  const proposeReason = !levelId ? '请打开该楼层的平面图纸，在其楼层上提议房间。' : !proposeFrom ? '请先为此平面添加图纸并设置比例。' : mode !== null ? '请先停止绘制。' : null

  const startPropose = useCallback(() => {
    if (!model || !levelId || !proposeFrom) return
    const latest = currentModel ?? (() => model)
    const drawing = `${proposeFrom.source.name}${proposeFrom.source.page ? `, page ${proposeFrom.source.page}` : ''}`
    setStartedOn(plan)
    const loading = { kind: 'loading' as const, drawing }
    setPropose(loading)
    // A cancelled or superseded load must not replace the next plan's review.
    const complete = (result: ProposeState) => setPropose(current => current === loading ? result : current)
    drawingLineworkFrom(underlays, projectId, proposeFrom)
      .then((linework) => {
        if (!linework) {
          complete({ kind: 'error', message: `${drawing} 没有可读取的绘制线条（为扫描图片）。请用「绘制空间」绘制空间。` })
          return
        }
        const now = latest() ?? model
        const outcome = proposeRooms(now, levelId, proposeFrom, linework)
        if (outcome.kind === 'review') complete({ kind: 'review', drawing, underlayId: proposeFrom.id, proposals: outcome.proposals, alreadySpaces: outcome.alreadySpaces })
        else complete(outcome)
      })
      .catch((err: unknown) => {
        console.error('[use-spaces-tool] proposing rooms failed', { projectId, underlayId: proposeFrom.id, err })
        complete({ kind: 'error', message: `图纸线条未能加载：${err instanceof Error ? err.message : String(err)}` })
      })
  }, [underlays, model, levelId, plan, proposeFrom, projectId, currentModel])

  const wallsReason = !levelId ? '请打开该平面图纸，由其墙体围合出房间。' : mode !== null ? '请先停止绘制。' : null
  const linkedReference = useLinkedReferenceState()
  const [useLinkedWalls, setUseLinkedWalls] = useState(true)
  const linkedShown = linkedReference.status !== 'none'
  const linkedNote = linkedReference.status === 'ready' && !linkedReference.index.items.some((i) => i.rule.boundsRooms) ? `${linkedReference.index.sources.map((x) => x.label).join(', ')} 没有可围合房间的墙体。` : linkedReferenceWords(linkedReference)
  const startFromWalls = useCallback(() => {
    const now = currentModel?.() ?? model
    if (!now || !levelId) return
    setStartedOn(plan)
    const zMm = linkedPlanHeight(now, levelId)
    const linked = useLinkedWalls && linkedReference.status === 'ready' && zMm !== null ? { index: linkedReference.index, zMm } : null
    const outcome = proposeRoomsFromWalls(now, levelId, linked)
    const own = `the walls on ${levelName ?? 'this level'}`
    // Say plainly when the linked walls were wanted but couldn't be used.
    const linkedLabel = linked ? linked.index.sources.map((x) => x.label).join(', ') : null
    const drawing = linkedLabel ? `${own} and ${linkedLabel}` : useLinkedWalls && linkedNote ? `${own} only (${linkedNote})` : own
    if (outcome.kind === 'review') setPropose({ kind: 'review', drawing, underlayId: null, proposals: outcome.proposals, alreadySpaces: 0, seeds: outcome.seeds, ...(outcome.linkedOutlines ? { linkedOutlines: outcome.linkedOutlines } : {}) })
    else setPropose({ kind: 'empty', message: useLinkedWalls && linkedNote && !linked ? `${outcome.message} ${linkedNote}` : outcome.message })
  }, [model, levelId, levelName, plan, currentModel, useLinkedWalls, linkedReference, linkedNote])

  const proposeControls = useMemo<ProposeControls>(
    () => ({
      state: propose,
      reason: proposeReason,
      start: startPropose,
      startFromWalls,
      wallsReason,
      linkedWalls: { shown: linkedShown, on: useLinkedWalls, toggle: () => setUseLinkedWalls((v) => !v), note: linkedNote },
      decide: (key, decision) => setPropose((s) => (s.kind === 'review' ? { ...s, proposals: decide(s.proposals, key, decision) } : s)),
      acceptAll: () => setPropose((s) => (s.kind === 'review' ? { ...s, proposals: acceptAll(s.proposals) } : s)),
      commit: () => {
        const now = currentModel?.() ?? model
        if (propose.kind !== 'review' || !now || !levelId) return '没有可添加的内容。'
        if (propose.seeds) {
          const fromWalls = acceptedWallRoomsCommand(now, levelId, propose.proposals, propose.seeds, propose.linkedOutlines)
          if (!fromWalls) return '请至少接受一个房间。'
          const n = propose.proposals.filter((p) => p.decision === 'accepted').length
          const refusedWalls = submit(fromWalls, n === 1 ? '由墙体添加房间' : `由墙体添加 ${n} 个房间`)
          if (refusedWalls === null) setPropose({ kind: 'idle' })
          return refusedWalls
        }
        if (!propose.underlayId) return '图纸已被移除；请重新提议房间。'
        const u = now.elements[propose.underlayId]
        if (u?.kind !== 'drawing_underlay') return '图纸已被移除；请重新提议房间。'
        const command = acceptedSpacesCommand(now, levelId, u, propose.proposals)
        if (!command) return '请至少接受一个房间。'
        const accepted = propose.proposals.filter((p) => p.decision === 'accepted').length
        const refused = submit(command, accepted === 1 ? '添加提议的房间' : `添加 ${accepted} 个提议的房间`)
        if (refused === null) setPropose({ kind: 'idle' })
        return refused
      },
      cancel: cancelPropose,
    }),
    [propose, proposeReason, startPropose, startFromWalls, wallsReason, linkedShown, useLinkedWalls, linkedNote, model, levelId, submit, cancelPropose, currentModel],
  )

  const fireAreas = useFireAreas({ model, levelId, submit, currentModel, busyReason: mode !== null ? '请先停止绘制。' : propose.kind !== 'idle' ? '请先完成下方打开的房间审查。' : null })
  const fireOpen = fireAreas.state.kind !== 'idle'
  const closeFireAreas = fireAreas.close
  useEffect(() => {
    if (fireOpen && (mode !== null || propose.kind !== 'idle')) closeFireAreas()
  }, [fireOpen, mode, propose.kind, closeFireAreas])

  // The plan layer shows the proposals as ghosts while they are being reviewed.
  const fireState = fireAreas.state
  const planMode = useMemo<DrawSpaceMode | null>(() => {
    if (propose.kind === 'review') return { kind: 'review', proposals: propose.proposals }
    if (fireState.kind === 'review')
      return { kind: 'review', label: '防火分区', proposals: fireState.rows.map((r) => ({ room: r.proposal, decision: r.decision === 'added' ? 'accepted' : r.decision === 'dismissed' ? 'rejected' : 'pending' })) }
    return mode
  }, [propose, fireState, mode])

  const panel = useMemo(
    () => ({
      drawing: mode !== null,
      onDrawSpace: () => {
        setPropose({ kind: 'idle' })
        setMode({ kind: 'new', shape: 'polygon' })
      },
      onRedrawSpace: (spaceId: ElementId) => {
        setPropose({ kind: 'idle' })
        setMode({ kind: 'redraw', spaceId, shape: 'polygon' })
      },
      onStopDrawing: stop,
      /** Room from walls: hover a room on the plan, click to make it. */
      onRoomFromWalls: () => {
        setPropose({ kind: 'idle' })
        setMode({ kind: 'from_walls' })
      },
      /** Separation line, then the Split space dialog. */
      onSeparationLine: () => {
        setPropose({ kind: 'idle' })
        setMode({ kind: 'separator' })
      },
      onAddUnderlay: () => setAddOpen(true),
      onCalibrate: (underlayId: ElementId) => setCalibrating(underlayId),
      propose: proposeControls,
      fireAreas,
    }),
    [mode, stop, proposeControls, fireAreas],
  )

  const dialogs = (
    <>
      <AddUnderlayDialog open={addOpen} onOpenChange={setAddOpen} projectId={projectId} model={model} levelId={levelId} levelName={levelName} submit={submit} onPlaced={(id) => setCalibrating(id)} />
      {model ? (
        <SplitSpaceDialog
          line={splitLine}
          model={currentModel?.() ?? model}
          submit={submit}
          onClose={() => setSplitLine(null)}
        />
      ) : null}
      <CalibrateUnderlayDialog
        open={calibrating !== null}
        onOpenChange={(o) => !o && setCalibrating(null)}
        projectId={projectId}
        underlay={underlay?.kind === 'drawing_underlay' ? underlay : null}
        modelAt={planCentre}
        submit={submit}
      />
    </>
  )

  // The separation line is drawn: the plan tool stops and the dialog asks the rest (its own Esc and Cancel close it).
  const onSeparatorLine = useCallback((line: SeparatorLine) => {
    setMode(null)
    setSplitLine(line)
  }, [])

  return { mode: planMode, setMode, stop, panel, dialogs, onDrawn: stop, onSeparatorLine }
}
