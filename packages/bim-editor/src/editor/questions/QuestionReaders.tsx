'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Eye, RefreshCw } from 'lucide-react'
import type { ModelState } from '@permitzip/bim-kernel'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../../ui/alert-dialog'
import { Button } from '../../ui/button'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '../../ui/item'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { deleteThreadReaderFrom, fetchThreadReadersFrom, putSharedThreadCopyFrom } from '../../contracts/bim/questions/readers'
import type { ThreadReader } from '../../contracts/bim/questions/contract'
import { sharedThreadOf } from '../../contracts/bim/questions/shared-thread'

type State = { readonly kind: 'loading' } | { readonly kind: 'error'; readonly message: string } | { readonly kind: 'ready'; readonly readers: readonly ThreadReader[] }

const REASON_WORDS: Readonly<Record<ThreadReader['reason'], string>> = { former_addressee: '此前曾向其问询过', forwarded_outside: '已转发至其公司' }

/**
 * "Read-only for people outside the project": who keeps reading this one
 * conversation, and Stop sharing (confirmed, Nielsen 5). While anyone reads
 * it, the read-only copy they see is brought up to date when the thread is
 * opened and whenever the conversation changes here. Nothing shows when it isn't shared.
 */
export function QuestionReaders({ projectId, modelId, questionId, model, version, canEdit }: { readonly projectId: string; readonly modelId: string; readonly questionId: string; readonly model: ModelState; readonly version: number; readonly canEdit: boolean }) {
  const questions = useEditorHost().data.questions
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [stopping, setStopping] = useState<ThreadReader | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const load = useCallback(() => {
    fetchThreadReadersFrom(questions, projectId, modelId, questionId)
      .then((readers) => setState({ kind: 'ready', readers }))
      .catch((err: unknown) => {
        console.error('[QuestionReaders] loading who the conversation is shared with failed', err)
        setState({ kind: 'error', message: err instanceof Error ? err.message : '未能加载共享对象。' })
      })
  }, [questions, projectId, modelId, questionId])

  useEffect(() => {
    load()
  }, [load, version])

  // Keep the copy outside readers see in step with the conversation here.
  const thread = useMemo(() => sharedThreadOf(model, questionId), [model, questionId])
  const threadKey = thread ? `${thread.status}|${thread.entries.length}|${thread.entries.at(-1)?.at ?? ''}|${thread.askOf}` : ''
  const sentKey = useRef<string | null>(null)
  const shared = state.kind === 'ready' && state.readers.length > 0
  useEffect(() => {
    // Opened while shared (the copy may be behind an agent's act or the share itself), then on every change.
    if (!shared || !thread || !canEdit) return
    if (sentKey.current === threadKey) return
    sentKey.current = threadKey
    putSharedThreadCopyFrom(questions, projectId, { modelId, questionId, thread }).catch((err: unknown) => {
      console.error('[QuestionReaders] bringing the shared copy up to date failed', err)
      setProblem(`本地已保存，但项目外用户读取的副本已落后：${err instanceof Error ? err.message : '请稍后重试'}。`)
    })
  }, [questions, shared, thread, threadKey, canEdit, projectId, modelId, questionId])

  if (state.kind === 'loading') return null
  if (state.kind === 'error')
    return (
      <p className="flex items-center gap-2 text-xs text-danger-600" role="status" data-testid="question-readers-error">
        {state.message}
        <Button size="sm" variant="ghost" onClick={load}>
          <RefreshCw data-icon="inline-start" />
          重试
        </Button>
      </p>
    )
  if (state.readers.length === 0) return null

  return (
    <section className="flex flex-col gap-1" aria-label="项目外人员的只读副本" data-testid="question-readers">
      <p className="text-xs font-medium text-muted-foreground">项目外人员的只读副本</p>
      <ItemGroup className="gap-1">
        {state.readers.map((r) => (
          <Item key={r.id} size="xs" variant="muted" className="p-2" data-testid="question-reader">
            <ItemMedia variant="icon">
              <Eye aria-hidden="true" />
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className="text-xs">{r.name}</ItemTitle>
              <ItemDescription className="text-xs">
                仅此对话 — {REASON_WORDS[r.reason]}。由 {r.sharedBy} 共享。
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button size="sm" variant="ghost" onClick={() => setStopping(r)} disabled={!canEdit} title={canEdit ? `${r.name} 将不再能阅读此对话` : '只有参与本项目问询工作的人才能停止共享。'} data-testid="question-reader-stop">
                停止共享
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
      {problem ? (
        <p role="status" className="text-xs text-danger-600" data-testid="question-readers-problem">
          {problem}
        </p>
      ) : null}
      <AlertDialog open={stopping !== null} onOpenChange={(next) => !next && setStopping(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>与 {stopping?.name} 停止共享？</AlertDialogTitle>
            <AlertDialogDescription>对方将无法再阅读此对话。您可以再次转发给他们以恢复共享。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>继续共享</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const r = stopping
                setStopping(null)
                if (!r) return
                deleteThreadReaderFrom(questions, projectId, r.id)
                  .then(load)
                  .catch((err: unknown) => {
                    console.error('[QuestionReaders] stopping sharing failed', err)
                    setProblem(err instanceof Error ? err.message : '共享未能停止。请重试。')
                  })
              }}
              data-testid="question-reader-stop-confirm"
            >
              停止共享
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
