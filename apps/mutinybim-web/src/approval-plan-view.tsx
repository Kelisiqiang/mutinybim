import { Button, CardDescription, Field, Input, Label, NativeSelect, Textarea } from "@permitzip/bim-ui";
import { REVIEW_NOTE_LIMIT } from "./approval-feedback";
import { PLAN_VIEW_HEIGHT, PLAN_VIEW_WIDTH, type ApprovalPlanEvidence } from "./approval-plan";

const MODES = { overlay: "叠加", before: "修改前", after: "修改后" } as const;
export type ApprovalPlanMode = keyof typeof MODES;

export function approvalPlanMode(value: string | null): ApprovalPlanMode {
  return value === "before" || value === "after" ? value : "overlay";
}

export function ApprovalPlanView({ id, review, mode, canReturn }: { readonly id: string; readonly review: ApprovalPlanEvidence; readonly mode: ApprovalPlanMode; readonly canReturn: boolean }) {
  const { baseRevision, plan } = review;
  return <section aria-label="方案审阅" className="space-y-3" data-testid="approval-plan">
    <h2 className="text-base font-semibold">修改前后审阅</h2>
    <CardDescription>已保存的修订 {baseRevision} 与本次审阅的方案。此方案只提示受影响的轮廓，不显示 3D、剖面立面的图或全部属性变化。</CardDescription>
    <nav aria-label="方案审阅视图" className="flex flex-wrap gap-2">
      {(Object.keys(MODES) as ApprovalPlanMode[]).map((view) => <Button key={view} asChild size="sm" variant={mode === view ? "default" : "outline"}>
        <a href={`/approvals/${id}?view=${view}`} aria-current={mode === view ? "true" : undefined}>{MODES[view]}</a>
      </Button>)}
    </nav>
    {plan.panels.map((panel, i) => <figure key={i} className="space-y-1">
      <figcaption className="text-sm font-medium">{panel.level}</figcaption>
      <svg viewBox={`0 0 ${PLAN_VIEW_WIDTH} ${PLAN_VIEW_HEIGHT}`} role="img" aria-label={`${MODES[mode]}${panel.level}平面方案`} className={`max-h-80 w-full rounded-(--mutiny-radius) border border-(--mutiny-border) bg-(--mutiny-canvas)${canReturn ? " cursor-crosshair" : ""}`} data-view={mode} data-feedback-panel={canReturn ? i : undefined}>
        <g fill="none" strokeWidth="2.5" strokeLinecap="round">
          {panel.unchanged && <path d={panel.unchanged} stroke="var(--mutiny-muted)" opacity="0.65" vectorEffect="non-scaling-stroke" data-layer="same-outline" />}
          {mode !== "after" && panel.before && <path d={panel.before} stroke={mode === "overlay" ? "var(--mutiny-danger)" : "var(--mutiny-text)"} strokeDasharray={mode === "overlay" ? "5 4" : undefined} vectorEffect="non-scaling-stroke" data-layer="before" />}
          {mode !== "before" && panel.after && <path d={panel.after} stroke="var(--mutiny-selection)" vectorEffect="non-scaling-stroke" data-layer="after" />}
        </g>
        {canReturn ? <g data-feedback-pin="" visibility="hidden" aria-hidden="true" pointerEvents="none">
          <circle r="10" fill="var(--mutiny-panel)" stroke="var(--mutiny-text)" strokeWidth="1.5" />
          <path d="M-5 0L5 0M0 -5L0 5" fill="none" stroke="var(--mutiny-text)" strokeWidth="1.5" />
        </g> : null}
      </svg>
      {mode === "before" && !panel.before && !panel.unchanged ? <CardDescription>该楼层在修改前没有显示的轮廓。</CardDescription> : null}
      {mode === "after" && !panel.after && !panel.unchanged ? <CardDescription>该楼层在修改后没有显示的轮廓。</CardDescription> : null}
    </figure>)}
    <CardDescription>{mode === "overlay" ? "虚线表示移动或消失的旧轮廓强调线表示新轮廓。" : mode === "before" ? "实线表示已保存的轮廓。" : "强调线表示拟议的轮廓。"} 淡化的轮廓线平面轮廓相同，即使其他属性有变化。</CardDescription>
    {plan.omitted > 0 ? <CardDescription>{plan.omitted} {plan.omitted === 1 ? "条记录因" : "条记录因"}审阅规模或支持的平面形状限制未被图示。也请查看变更摘要。</CardDescription> : null}
    {canReturn ? <form action={`/approvals/${id}`} method="post" data-review-feedback="" className="space-y-3 border-t border-(--mutiny-border) pt-3">
      <h3 className="text-base font-semibold">请助手修改</h3>
      <CardDescription>这会关闭方案而不应用它或保存任何文件。只有发起本次审阅的助手连接能读到这条备注。加图钉前请先切换视图。</CardDescription>
      <Field>
        <Label htmlFor="review-note">应怎么改？</Label>
        <Textarea id="review-note" name="note" rows={3} maxLength={REVIEW_NOTE_LIMIT} required />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">方案图钉（可选）</legend>
        <CardDescription>点击平面放置图钉，或选择楼层并输入平面坐标。</CardDescription>
        <div className="flex flex-wrap items-end gap-2">
          <Field>
            <Label htmlFor="review-level">楼层</Label>
            <NativeSelect id="review-level" name="panel" defaultValue=""><option value="">无图钉</option>{plan.panels.map((panel, i) => <option key={i} value={i}>{panel.level}</option>)}</NativeSelect>
          </Field>
          <Field>
            <Label htmlFor="review-x">X 坐标</Label>
            <Input id="review-x" type="number" name="pin_x" min={0} max={PLAN_VIEW_WIDTH} step={1} className="w-28" />
          </Field>
          <Field>
            <Label htmlFor="review-y">Y 坐标</Label>
            <Input id="review-y" type="number" name="pin_y" min={0} max={PLAN_VIEW_HEIGHT} step={1} className="w-28" />
          </Field>
          <Button type="button" size="sm" variant="ghost" data-clear-pin="">清除图钉</Button>
        </div>
      </fieldset>
      <Button type="submit" name="decision" value="return" variant="outline">退回修改</Button>
    </form> : null}
  </section>;
}
