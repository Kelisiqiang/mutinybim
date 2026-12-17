'use client'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog'
import type { DeletePlan } from './model-session'

export type DeletePolicy = 'refuse' | 'disconnect' | 'cascade'

/** Building Model › Delete: what else goes with it, before anything is deleted. */
export function DeleteConfirmDialog({ pending, onClose, onConfirm }: { readonly pending: { readonly title: string; readonly plan: DeletePlan } | null; readonly onClose: () => void; readonly onConfirm: (policy: DeletePolicy) => void }) {
  return (
    <AlertDialog open={pending !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent data-testid="delete-confirmation">
        <AlertDialogHeader>
          <AlertDialogTitle>删除 {pending?.title}？</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2">
              {pending?.plan.kind === 'clear' && <p>没有其他内容依赖它。你可以撤销此操作。</p>}
              {pending?.plan.kind === 'refused' && <p>{pending.plan.message}</p>}
              {pending?.plan.kind === 'dependents' && (
                <>
                  {(pending.plan.dependents.length > 0 || pending.plan.connections > 0 || !pending.plan.unlinked?.length) && (
                    <p>
                      {pending.plan.dependents.length > 0
                        ? '以下内容依赖它，也会被一并删除：'
                        : `它有 ${pending.plan.connections} 个连接会被切断。`}
                    </p>
                  )}
                  {pending.plan.dependents.length === 0 && pending.plan.unlinked && pending.plan.unlinked.length > 0 && (
                    <>
                      <p>以下内容会保留，但不再引用它：</p>
                      <ul className="list-disc pl-5" data-testid="delete-unlinked">
                        {pending.plan.unlinked.slice(0, 8).map((d) => (
                          <li key={d.id}>{d.label}</li>
                        ))}
                        {pending.plan.unlinked.length > 8 && <li>等 {pending.plan.unlinked.length - 8} 项</li>}
                      </ul>
                    </>
                  )}
                  {pending.plan.dependents.length > 0 && (
                    <ul className="list-disc pl-5" data-testid="delete-dependents">
                      {pending.plan.dependents.slice(0, 8).map((d) => (
                        <li key={d.id}>{d.label}</li>
                      ))}
                      {pending.plan.dependents.length > 8 && <li>等 {pending.plan.dependents.length - 8} 项</li>}
                    </ul>
                  )}
                  <p>你可以撤销此操作。</p>
                </>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>保留</AlertDialogCancel>
          {pending?.plan.kind === 'clear' && (
            <AlertDialogAction variant="destructive" onClick={() => onConfirm('refuse')}>
              删除
            </AlertDialogAction>
          )}
          {pending?.plan.kind === 'dependents' && (
            <AlertDialogAction variant="destructive" onClick={() => onConfirm(pending.plan.kind === 'dependents' && pending.plan.dependents.length > 0 ? 'cascade' : 'disconnect')}>
              {pending.plan.dependents.length > 0 ? '一并删除这些' : '删除并切断连接'}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
