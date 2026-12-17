'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowLeftIcon, FilePlus2Icon, MailIcon, RotateCwIcon, SendIcon } from 'lucide-react'
import { CHANGE_WORDS, changeOrderMoves, type ModelState } from '@permitzip/bim-kernel'
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '../../ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Skeleton } from '../../ui/skeleton'
import { Spinner } from '../../ui/spinner'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { fetchChangeOrderFrom, fetchChangeOrdersFrom, inviteAddresseeFrom, setChangeOrderStatusFrom } from '../../contracts/bim/change-orders/client'
import { statusWords, type ChangeOrderDetailResponse, type ChangeOrderView, type ChangeOrdersResponse } from '../../contracts/bim/change-orders/model'
import type { VersionEntry } from '../../contracts/building-model/branch-versions'
import type { BranchChannel } from '../branches/useBranches'
import { AnswerChangeOrderDialog, type Answer } from './AnswerChangeOrderDialog'
import { SignoffSignatureLine } from '../signing/SignoffSignatureLine'
import { SignoffCheckedAgainst } from '../code-change/SignoffCheckedAgainst'
import { useAssuranceOffer } from '../signing/useAssuranceOffer'
import { secureLatestEntryFrom } from '../../contracts/bim/signing/client'
import { NewChangeOrderDialog } from './NewChangeOrderDialog'
import { PriceDeltaWith } from './PriceDeltaWith'
import { QuantityDeltaList } from './QuantityDeltaList'
import { useQuantityDelta } from './useQuantityDelta'

type Load<T> = { readonly state: 'loading' } | { readonly state: 'error'; readonly message: string } | { readonly state: 'ready'; readonly data: T }

function useLoad<T>(fetcher: ((signal: AbortSignal) => Promise<T>) | null, label: string) {
  const [attempt, setAttempt] = useState(0)
  const [answer, setAnswer] = useState<{ readonly attempt: number; readonly fetcher: unknown; readonly load: Load<T> } | null>(null)
  useEffect(() => {
    if (!fetcher) return
    const controller = new AbortController()
    fetcher(controller.signal)
      .then((data) => setAnswer({ attempt, fetcher, load: { state: 'ready', data } }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        console.error(`[ChangeOrders] ${label} failed`, err)
        setAnswer({ attempt, fetcher, load: { state: 'error', message: err instanceof Error ? err.message : `${label} 未能加载。` } })
      })
    return () => controller.abort()
  }, [fetcher, attempt, label])
  const load: Load<T> = answer && answer.attempt === attempt && answer.fetcher === fetcher ? answer.load : { state: 'loading' }
  return { load, reload: useCallback(() => setAttempt((n) => n + 1), []) }
}

export interface ChangeOrdersDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly projectId: string
  readonly model: ModelState | null
  readonly channel: BranchChannel | null
  /** The Versions list (lane B), for "since version…"; null while it loads. */
  readonly versions: readonly VersionEntry[] | null
  readonly onSelectQuantitySource?: (id: string) => boolean
}

/**
 * Building Model › Manage › Change orders. Every change order here was
 * opened by a person; nothing opens one by itself. Each is addressed to one
 * contact or company, and only they accept, refuse or mark it no cost, with
 * a reason. A change order carries no price; anyone may price its quantity
 * change with their own book, privately.
 */
export function ChangeOrdersDialog({ open, onOpenChange, projectId, model, channel, versions, onSelectQuantitySource }: ChangeOrdersDialogProps) {
  const changeOrders = useEditorHost().data.changeOrders
  const listFetcher = useCallback((signal: AbortSignal) => fetchChangeOrdersFrom(changeOrders, projectId, signal), [changeOrders, projectId])
  const { load, reload } = useLoad<ChangeOrdersResponse>(open ? listFetcher : null, 'Change orders')
  const [selected, setSelected] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const modelId = load.state === 'ready' ? load.data.modelId : null
  const powers = load.state === 'ready' ? load.data.powers : null
  const openWhy = powers === null ? '加载中…' : !powers.onProject ? '只有本项目成员才能发起变更单。' : !powers.canOpen ? '你可以在此查看变更单，但无法发起。请向项目负责人申请变更单权限。' : !modelId ? '该项目尚无建筑模型。' : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>变更单</DialogTitle>
          <DialogDescription>{CHANGE_WORDS.notAChangeOrder} 变更单只有在有人发起并指定收件人后才会存在。</DialogDescription>
        </DialogHeader>

        {notice ? (
          <Alert>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}

        {selected ? (
          <ChangeOrderDetail
            projectId={projectId}
            id={selected}
            model={model}
            channel={channel}
            versions={versions}
            onSelectQuantitySource={onSelectQuantitySource}
            canInvite={powers?.canInvite ?? false}
            onBack={() => setSelected(null)}
            onChanged={reload}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">{load.state === 'ready' ? `${load.data.orders.length} 份变更单` : ' '}</p>
              <Button size="sm" disabled={openWhy !== null} title={openWhy ?? undefined} onClick={() => setCreating(true)}>
                <FilePlus2Icon aria-hidden /> 新建变更单
              </Button>
            </div>
            {openWhy && powers !== null ? <p className="text-xs text-muted-foreground">{openWhy}</p> : null}
            {load.state === 'loading' ? (
              <div role="status" aria-label="加载变更单" className="flex flex-col gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : load.state === 'error' ? (
              <Alert variant="destructive">
                <AlertTitle>变更单加载失败</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center gap-2">
                  {load.message}
                  <Button size="sm" variant="outline" onClick={reload}>
                    <RotateCwIcon aria-hidden /> 重试
                  </Button>
                </AlertDescription>
              </Alert>
            ) : load.data.orders.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>暂无变更单</EmptyTitle>
                  <EmptyDescription>设计变更、合并和已答复的问题都不会自动发起变更单。当某项变更需要变更单时，请点击“新建变更单”。</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ItemGroup aria-label="变更单" className="max-h-[50vh] overflow-y-auto">
                {load.data.orders.map((o) => (
                  <ChangeOrderRow key={o.id} order={o} onOpen={() => setSelected(o.id)} />
                ))}
              </ItemGroup>
            )}
          </div>
        )}

        {creating && modelId ? (
          <NewChangeOrderDialog
            open={creating}
            onOpenChange={setCreating}
            projectId={projectId}
            modelId={modelId}
            model={model}
            channel={channel}
            versions={versions}
            onSelectQuantitySource={onSelectQuantitySource}
            onOpened={(id, why) => {
              setNotice(why ?? null)
              reload()
              setSelected(id)
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ChangeOrderRow({ order, onOpen }: { readonly order: ChangeOrderView; readonly onOpen: () => void }) {
  return (
    <Item variant="outline" size="sm">
      <ItemContent>
        <ItemTitle>
          {order.title}
          <Badge variant={order.status === 'refused' ? 'destructive' : 'secondary'}>{order.statusWords}</Badge>
          {order.iAmAddressee && order.status === 'sent' ? <Badge>发给你的</Badge> : null}
        </ItemTitle>
        <ItemDescription>
          收件人：{order.addressee.label} · {order.targetWords} · 发起人：{order.openedByLabel}
          {order.waitingWords ? ` · ${order.waitingWords}` : ''}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button size="sm" variant="outline" onClick={onOpen}>
          打开
        </Button>
      </ItemActions>
    </Item>
  )
}

function ChangeOrderDetail({ projectId, id, model, channel, canInvite, onBack, onChanged, versions, onSelectQuantitySource }: {
  readonly projectId: string; readonly id: string; readonly model: ModelState | null; readonly channel: BranchChannel | null
  readonly canInvite: boolean; readonly onBack: () => void; readonly onChanged: () => void
  readonly versions: readonly VersionEntry[] | null
  readonly onSelectQuantitySource?: (id: string) => boolean
}) {
  const host = useEditorHost().data
  const fetcher = useCallback((signal: AbortSignal) => fetchChangeOrderFrom(host.changeOrders, projectId, id, signal), [host.changeOrders, projectId, id])
  const { load, reload } = useLoad<ChangeOrderDetailResponse>(fetcher, 'The change order')
  const order = load.state === 'ready' ? load.data.order : null
  const { state: delta, retry } = useQuantityDelta(channel, model, order ? order.target : null)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [busy, setBusy] = useState<'send' | 'invite' | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const signing = useAssuranceOffer(true)
  const [invited, setInvited] = useState(false)

  if (load.state === 'loading') {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner aria-hidden /> 正在加载变更单…
      </p>
    )
  }
  if (load.state === 'error' || !order) {
    return (
      <Alert variant="destructive">
        <AlertTitle>该变更单加载失败</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center gap-2">
          {load.state === 'error' ? load.message : ''}
          <Button size="sm" variant="outline" onClick={reload}>
            <RotateCwIcon aria-hidden /> 重试
          </Button>
          <Button size="sm" variant="ghost" onClick={onBack}>
            返回列表
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  const canSend = order.iOpenedIt && changeOrderMoves(order.statusKnown, 'opener').includes('sent')
  const answers = order.iAmAddressee ? changeOrderMoves(order.statusKnown, 'addressee') : []
  const digest = delta.status === 'ready' ? delta.read.digest : undefined
  const done = () => {
    reload()
    onChanged()
  }

  async function send() {
    setBusy('send')
    setActionError(null)
    try {
      await setChangeOrderStatusFrom(host.changeOrders, projectId, id, { status: 'sent', ...(digest ? { deltaDigest: digest } : {}) })
      done()
    } catch (err) {
      console.error('[ChangeOrderDetail] sending failed', err)
      setActionError(err instanceof Error ? err.message : '发送失败，请重试。')
    } finally {
      setBusy(null)
    }
  }

  async function invite(email: string, contactId: string | null) {
    setBusy('invite')
    setActionError(null)
    try {
      await inviteAddresseeFrom(host.changeOrders, projectId, email, contactId)
      setInvited(true)
      done()
    } catch (err) {
      console.error('[ChangeOrderDetail] inviting the addressee failed', err)
      setActionError(err instanceof Error ? err.message : '邀请发送失败，请重试。')
    } finally {
      setBusy(null)
    }
  }

  const needsLogin = order.addressee.kind === 'contact' && !order.addresseeHasLogin
  const inviteWhy = !canInvite ? '邀请人员加入项目需要客户端访问权限，请联系项目管理员。' : !order.addresseeEmail ? '该联系人在通讯录中没有邮箱，请先在“联系人”页面添加。' : null

  return (
    <div className="flex flex-col gap-3">
      <Button size="sm" variant="ghost" className="self-start" onClick={onBack}>
        <ArrowLeftIcon aria-hidden /> 全部变更单
      </Button>
      <div>
        <h3 className="flex flex-wrap items-center gap-2 font-medium">
          {order.title} <Badge variant={order.status === 'refused' ? 'destructive' : 'secondary'}>{order.statusWords}</Badge>
        </h3>
        <p className="text-sm text-muted-foreground">
          收件人：{order.addressee.label} · {order.targetWords} · 发起人：{order.openedByLabel}
        </p>
        {order.description ? <p className="mt-1 whitespace-pre-wrap text-sm">{order.description}</p> : null}
        {order.reason ? (
          <p className="mt-1 text-sm">
            {statusWords(order.status)}: {order.reason}
            {order.citation ? `（引用 ${order.citation}）` : ''}
          </p>
        ) : null}
        {order.status === 'accepted' || order.status === 'refused' || order.status === 'no_cost' ? <SignoffSignatureLine projectId={projectId} subjectId={id} /> : null}
        {order.status === 'accepted' || order.status === 'no_cost' ? <SignoffCheckedAgainst projectId={projectId} subjectId={id} model={model} /> : null}
        {order.waitingWords ? <p className="mt-1 text-sm text-muted-foreground">{order.waitingWords}</p> : null}
      </div>

      <QuantityDeltaList state={delta} onRetry={retry} onSelect={onSelectQuantitySource} projectId={projectId} versions={versions} />
      {delta.status === 'ready' && delta.read.deltas.length > 0 ? <PriceDeltaWith projectId={projectId} deltas={delta.read.deltas} /> : null}

      {needsLogin && order.status !== 'draft' ? (
        invited || order.invitePending ? (
          <p className="text-sm text-muted-foreground">邀请已发送。他们登录后即可答复。</p>
        ) : (
          <Button size="sm" variant="outline" className="self-start" disabled={inviteWhy !== null || busy !== null} title={inviteWhy ?? undefined} onClick={() => order.addresseeEmail && void invite(order.addresseeEmail, order.addressee.kind === 'contact' ? order.addressee.id : null)}>
            {busy === 'invite' ? <Spinner aria-hidden /> : <MailIcon aria-hidden />}
            邀请 {order.addressee.label}
          </Button>
        )
      ) : null}
      {needsLogin && inviteWhy ? <p className="text-xs text-muted-foreground">{inviteWhy}</p> : null}

      {canSend || answers.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {canSend ? (
            <Button size="sm" disabled={busy !== null} onClick={() => void send()}>
              {busy === 'send' ? <Spinner aria-hidden /> : <SendIcon aria-hidden />}
              发送给 {order.addressee.label}
            </Button>
          ) : null}
          {answers.includes('accepted') ? (
            <Button size="sm" onClick={() => setAnswer('accepted')}>
              接受
            </Button>
          ) : null}
          {answers.includes('refused') ? (
            <Button size="sm" variant="outline" onClick={() => setAnswer('refused')}>
              拒绝
            </Button>
          ) : null}
          {answers.includes('no_cost') ? (
            <Button size="sm" variant="outline" onClick={() => setAnswer('no_cost')}>
              无费用
            </Button>
          ) : null}
        </div>
      ) : order.status === 'sent' && !order.iAmAddressee ? (
        <p className="text-xs text-muted-foreground">{CHANGE_WORDS.onlyAddressee}</p>
      ) : null}
      {actionError ? <p className="text-sm text-destructive">{actionError}</p> : null}

      {load.data.events.length > 0 ? (
        <ol aria-label="历史记录" className="flex flex-col gap-0.5 border-t pt-2 text-xs text-muted-foreground">
          {load.data.events.map((e, i) => (
            <li key={`${e.at}|${i}`}>
              {new Date(e.at).toLocaleString()}: {statusWords(e.to)}
              {e.reason ? `: ${e.reason}` : ''}
              {e.citation ? `（引用 ${e.citation}）` : ''}
            </li>
          ))}
        </ol>
      ) : null}

      <AnswerChangeOrderDialog
        answer={answer}
        title={order.title}
        onClose={() => setAnswer(null)}
        signing={signing}
        onAnswer={async ({ assurance, ...input }) => {
          await setChangeOrderStatusFrom(host.changeOrders, projectId, id, { ...input, ...(digest ? { deltaDigest: digest } : {}) })
          if (assurance) {
            const secured = await secureLatestEntryFrom(host.signing, projectId, id, assurance)
            if (secured.level === 'recorded') setActionError(secured.words)
          }
          done()
        }}
      />
    </div>
  )
}
