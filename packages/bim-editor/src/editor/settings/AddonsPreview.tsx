'use client'

import { useState } from 'react'
import { PackageOpen } from 'lucide-react'
import { modelSetupOf, type ModelState } from '@permitzip/bim-kernel'
import type { Pack } from '@permitzip/bim-kernel/packs'
import { Alert, AlertDescription } from '../../ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui/alert-dialog'
import { Badge } from '../../ui/badge'
import { Button } from '../../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../../ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '../../ui/item'
import { Switch } from '../../ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import { FIRST_PARTY_ADDONS } from '@permitzip/bim-first-party'
import { PREVIEW_PACK_IDS, installedPacks, optInPacks } from '../../contracts/building-model/installed-packs'
import type { SubmitCommand } from '../views-sheets/types'
import { PREVIEW_NOTE } from './AddonsPreviewNote'
import { useEditorHost } from '@permitzip/bim-editor/host'
import { DisciplinesSectionFrom, type DisciplineRows } from '../library/DisciplinesSection'


interface Props {
  readonly model: ModelState
  readonly canEdit: boolean
  readonly blockedReason: string
  readonly submit: SubmitCommand
  readonly onClose: () => void
  /** Optional / Preview add-ons this server has beyond built-in first-party trades; the host's list by default. */
  readonly packs?: readonly Pack[]
  /** Opt-in add-ons loaded on this host (`MUTINYBIM_OPT_IN_ADDONS`), off by default until switched on per model. */
  readonly optIn?: readonly Pack[]
  /** Built-in first-party add-ons available on this local server; `FIRST_PARTY_ADDONS` by default. */
  readonly firstPartyPacks?: readonly Pack[]
  readonly previewIds?: ReadonlySet<string>
  /** The firm's disciplines to offer for pinning; the library by default. */
  readonly loadDisciplineRows?: () => Promise<DisciplineRows>
}

/**
 * Building Model › Manage › Model settings › Add-ons: lists every installed
 * first-party add-on available on this server plus any optional / Preview
 * add-ons that can be switched on or off for this model. Switching off asks
 * first: its rows are hidden, nothing is deleted.
 */
export function AddonsPreview({ model, canEdit, blockedReason, submit, onClose, packs = installedPacks(), optIn = optInPacks(), firstPartyPacks = FIRST_PARTY_ADDONS, previewIds = PREVIEW_PACK_IDS, loadDisciplineRows }: Props) {
  const firmLibrary = useEditorHost().data.firmLibrary
  const [error, setError] = useState<string | null>(null)
  const [confirmOff, setConfirmOff] = useState<Pack | null>(null)
  const pins = modelSetupOf(model).pins
  const isOn = (pack: Pack) => pins.some((p) => p.id === pack.manifest.id && p.version === pack.manifest.version)
  const firstPartyIds = new Set(firstPartyPacks.map((p) => p.manifest.id))
  const optionalPacks = packs.filter((p) => !firstPartyIds.has(p.manifest.id))
  const optionalIds = new Set(optionalPacks.map((p) => p.manifest.id))
  const optInList = optIn.filter((p) => !firstPartyIds.has(p.manifest.id) && !optionalIds.has(p.manifest.id))

  const flip = (pack: Pack, on: boolean) => {
    const verb = on ? 'switch on' : 'switch off'
    const refusal = submit({ type: 'set_model_addon', packId: pack.manifest.id, version: pack.manifest.version, on }, `${verb} ${pack.manifest.name}`)
    if (refusal) console.error('[AddonsPreview] the add-on switch was refused', { packId: pack.manifest.id, on, refusal })
    setError(refusal)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl" data-testid="addons-preview-dialog">
        <DialogHeader>
          <DialogTitle>插件</DialogTitle>
          <DialogDescription>列出本服务器上已安装的第一方专业插件及可选插件。内置第一方插件在每个模型中均处于启用状态；可选插件按模型开启（可撤销）。</DialogDescription>
        </DialogHeader>
        {!canEdit && (
          <Alert>
            <AlertDescription>{blockedReason}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive" data-testid="addons-preview-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {firstPartyPacks.length === 0 && optionalPacks.length === 0 && optInList.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <PackageOpen />
              </EmptyMedia>
              <EmptyTitle>本服务器上没有插件</EmptyTitle>
              <EmptyDescription>设置 › MutinyBIM 库 › 插件可查看服务器提供的插件。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-4">
            {firstPartyPacks.length > 0 && (
              <div className="flex flex-col gap-2" data-testid="addons-first-party-section">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">已安装的内置第一方插件（{firstPartyPacks.length}）</span>
                  <span className="text-xs text-muted-foreground">在本服务器上启用</span>
                </div>
                <ItemGroup>
                  {firstPartyPacks.map((pack) => (
                    <Item key={pack.manifest.id} variant="outline" data-testid={`addon-row-${pack.manifest.id}`}>
                      <ItemContent>
                        <ItemTitle>
                          {pack.manifest.name}
                          <Badge variant="secondary">内置</Badge>
                          <span className="text-muted-foreground text-xs tabular-nums">{pack.manifest.version}</span>
                        </ItemTitle>
                        {pack.manifest.description && <ItemDescription>{pack.manifest.description}</ItemDescription>}
                      </ItemContent>
                      <ItemActions>
                        <Badge variant="outline" data-testid={`addon-active-${pack.manifest.id}`}>已启用</Badge>
                      </ItemActions>
                    </Item>
                  ))}
                </ItemGroup>
              </div>
            )}
            {optionalPacks.length > 0 && (
              <div className="flex flex-col gap-2" data-testid="addons-optional-section">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">可选与预览插件（{optionalPacks.length}）</span>
                <ItemGroup>
                  {optionalPacks.map((pack) => {
                    const on = isOn(pack)
                    const preview = previewIds.has(pack.manifest.id)
                    const label = `${pack.manifest.name}${preview ? '（预览）' : ''}`
                    const toggle = (
                      <Switch
                        checked={on}
                        disabled={!canEdit}
                        aria-label={`${label}：${on ? '开' : '关'}（此模型）`}
                        data-testid={`addon-switch-${pack.manifest.id}`}
                        onCheckedChange={(next) => (next ? flip(pack, true) : setConfirmOff(pack))}
                      />
                    )
                    return (
                      <Item key={pack.manifest.id} variant="outline" data-testid={`addon-row-${pack.manifest.id}`}>
                        <ItemContent>
                          <ItemTitle>
                            {pack.manifest.name}
                            {preview && <Badge variant="outline">预览</Badge>}
                            <span className="text-muted-foreground text-xs tabular-nums">{pack.manifest.version}</span>
                          </ItemTitle>
                          {pack.manifest.description && <ItemDescription>{pack.manifest.description}</ItemDescription>}
                          {preview && <ItemDescription className="text-warning-700">{PREVIEW_NOTE}</ItemDescription>}
                        </ItemContent>
                        <ItemActions>
                          {canEdit ? (
                            toggle
                          ) : (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span>{toggle}</span>
                              </TooltipTrigger>
                              <TooltipContent>{blockedReason}</TooltipContent>
                            </Tooltip>
                          )}
                        </ItemActions>
                      </Item>
                    )
                  })}
                </ItemGroup>
              </div>
            )}
            {optInList.length > 0 && (
              <div className="flex flex-col gap-2" data-testid="addons-opt-in-section">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">按需启用插件（{optInList.length}）</span>
                  <span className="text-xs text-muted-foreground">默认关闭 — 按模型开启</span>
                </div>
                <ItemGroup>
                  {optInList.map((pack) => {
                    const on = isOn(pack)
                    const label = `${pack.manifest.name}（按需启用）`
                    const toggle = (
                      <Switch
                        checked={on}
                        disabled={!canEdit}
                        aria-label={`${label}：${on ? '开' : '关'}（此模型）`}
                        data-testid={`addon-switch-${pack.manifest.id}`}
                        onCheckedChange={(next) => (next ? flip(pack, true) : setConfirmOff(pack))}
                      />
                    )
                    return (
                      <Item key={pack.manifest.id} variant="outline" data-testid={`addon-row-${pack.manifest.id}`}>
                        <ItemContent>
                          <ItemTitle>
                            {pack.manifest.name}
                            <Badge variant="outline">按需启用</Badge>
                            <span className="text-muted-foreground text-xs tabular-nums">{pack.manifest.version}</span>
                          </ItemTitle>
                          {pack.manifest.description && <ItemDescription>{pack.manifest.description}</ItemDescription>}
                        </ItemContent>
                        <ItemActions>
                          {canEdit ? (
                            toggle
                          ) : (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span>{toggle}</span>
                              </TooltipTrigger>
                              <TooltipContent>{blockedReason}</TooltipContent>
                            </Tooltip>
                          )}
                        </ItemActions>
                      </Item>
                    )
                  })}
                </ItemGroup>
              </div>
            )}
          </div>
        )}
        <DisciplinesSectionFrom port={firmLibrary} pinTo={{ model, canEdit, blockedReason, submit }} {...(loadDisciplineRows ? { loadRows: loadDisciplineRows } : {})} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
      <AlertDialog open={confirmOff !== null} onOpenChange={(open) => !open && setConfirmOff(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>为此模型关闭 {confirmOff?.manifest.name}？</AlertDialogTitle>
            <AlertDialogDescription>其行将被隐藏；不会删除任何内容。重新开启或撤销即可再次查看。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>保持开启</AlertDialogCancel>
            <AlertDialogAction
              data-testid="addon-switch-off-confirm"
              onClick={() => {
                if (confirmOff) flip(confirmOff, false)
                setConfirmOff(null)
              }}
            >
              关闭
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  )
}
