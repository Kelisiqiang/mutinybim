"use client";

import { Button } from "@permitzip/bim-ui";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Checkbox, Input, NativeSelect, NativeSelectOption } from "./components/ui/fields";
import type { ScheduleColumnDef, ScheduleColumnStep, ScheduleDefinitionV2 } from "./contracts";
import type { CatalogField } from "./ports";
import { Sheet } from "./ui/overlays";

export interface ScheduleColumnsSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly definition: ScheduleDefinitionV2;
  /** The fields the schedule's rows have (the host's catalog for its classes). */
  readonly fields: readonly CatalogField[];
  /** Sends one change as one undo step; returns why it was refused, or null. */
  readonly onStep: (step: ScheduleColumnStep, label: string) => string | null;
  /** What it lists, formulas and paper: the full builder. */
  readonly onMore?: () => void;
  /** Why changes are off (read only), or null. */
  readonly blocked?: string | null;
}

type Feedback = { readonly kind: "done" | "refused"; readonly text: string } | null;

function pathOf(c: ScheduleColumnDef): string | null {
  return c.kind === "field" || c.kind === "parameter" ? c.path : null;
}

function columnId(path: string, taken: readonly ScheduleColumnDef[]): string {
  const base = path.replace(/[^\w]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 70) || "column";
  const ids = new Set(taken.map((c) => c.id));
  if (!ids.has(base)) return base;
  for (let n = 2; n < 100; n++) if (!ids.has(`${base}_${n}`)) return `${base}_${n}`;
  return `${base}_${Date.now()}`;
}

/**
 * Change a schedule one column at a time: add, remove, move, rename, sort,
 * group, total and show only some rows. Every control sends one step, saved
 * at once as its own undo step (Ctrl+Z puts it back), the same step an agent
 * or a script sends. List schedules of every kind, old and new, open here.
 */
export function ScheduleColumnsSheet({ open, onOpenChange, definition, fields, onStep, onMore, blocked = null }: ScheduleColumnsSheetProps) {
  const ids = useId();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [adding, setAdding] = useState("");
  const [filterPath, setFilterPath] = useState("");
  const [filterValue, setFilterValue] = useState("");
  const columns = definition.columns;
  const fieldLabel = (path: string | null) => (path ? (fields.find((f) => f.path === path)?.label ?? path) : null);
  const label = (c: ScheduleColumnDef) => c.heading ?? fieldLabel(pathOf(c)) ?? c.id;
  const shown = new Set(columns.map(pathOf).filter((p): p is string => p !== null));
  const addable = fields.filter((f) => !shown.has(f.path));
  const sortPath = definition.sort[0]?.path ?? null;
  const groupPath = definition.groups[0]?.path ?? null;

  const send = (step: ScheduleColumnStep, words: string) => {
    if (blocked) {
      setFeedback({ kind: "refused", text: blocked });
      return false;
    }
    const refused = onStep(step, words);
    setFeedback(refused ? { kind: "refused", text: `未更改：${refused}` } : { kind: "done", text: `${words}。按 Ctrl+Z 可撤销。` });
    return refused === null;
  };

  const totalWhy = (c: ScheduleColumnDef): string | null => {
    if (c.kind === "expand" || (c.kind === "aggregate" && c.fn === "list")) return "此列列出构件，因此没有合计值。";
    const field = fields.find((f) => f.path === pathOf(c));
    if (field?.totalRefusedReason) return field.totalRefusedReason;
    if (field && (field.valueType !== "quantity" || field.aggregation === "none")) return "只有数字才能求和。";
    return null;
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`列 · ${definition.name}`}
      description="每次更改都会立即保存，撤销即可还原。"
      footer={
        onMore ? (
          <Button variant="outline" size="sm" onClick={onMore}>
            列出内容、公式与图纸…
          </Button>
        ) : undefined
      }
    >
      <div className="mutiny-sched-columns" data-testid="schedule-columns-panel">
        {blocked && (
          <p className="mutiny-sched-muted" role="note">
            只读：{blocked}
          </p>
        )}
        <ol className="mutiny-sched-columns-list" aria-label="从左到右的列">
          {columns.map((c, i) => {
            const path = pathOf(c);
            const why = totalWhy(c);
            return (
              <li key={c.id} className="mutiny-sched-columns-row" data-testid={`schedule-column-${c.id}`}>
                <Input
                  key={c.heading ?? ""}
                  aria-label={`第 ${i + 1} 列的标题`}
                  defaultValue={c.heading ?? ""}
                  placeholder={fieldLabel(path) ?? c.id}
                  maxLength={60}
                  disabled={blocked !== null}
                  onBlur={(e) => {
                    const heading = e.currentTarget.value.trim();
                    if (heading === (c.heading ?? "")) return;
                    send({ op: "rename_column", columnId: c.id, heading: heading === "" ? null : heading }, heading === "" ? `${label(c)} 恢复使用字段名` : `已重命名为 ${heading}`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
                <Button variant="ghost" size="icon-sm" aria-label={`向左移动 ${label(c)}`} disabled={i === 0 || blocked !== null} onClick={() => send({ op: "move_column", columnId: c.id, to: i - 1 }, `向左移动了 ${label(c)}`)}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`向右移动 ${label(c)}`} disabled={i === columns.length - 1 || blocked !== null} onClick={() => send({ op: "move_column", columnId: c.id, to: i + 1 }, `向右移动了 ${label(c)}`)}>
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  variant={sortPath === path && path ? "outline" : "ghost"}
                  aria-pressed={Boolean(path) && sortPath === path}
                  size="sm"
                  disabled={!path || blocked !== null}
                  title={path ? "按此列对行排序；再次点击反转" : `请从「列出内容、公式与图纸」中按公式排序`}
                  onClick={() => {
                    if (!path) return;
                    const desc = sortPath === path && definition.sort[0]?.direction === "asc";
                    send({ op: "sort", sort: [{ path, direction: desc ? "desc" : "asc" }] }, `按 ${label(c)} 排序，${desc ? "Z 到 A" : "A 到 Z"}`);
                  }}
                >
                  排序
                </Button>
                <Button
                  variant={groupPath === path && path ? "outline" : "ghost"}
                  aria-pressed={Boolean(path) && groupPath === path}
                  size="sm"
                  disabled={!path || blocked !== null}
                  title={path ? "按此列对行分组；再次点击停止分组" : "只有字段列可以分组"}
                  onClick={() => {
                    if (!path) return;
                    const off = groupPath === path;
                    send({ op: "group", groups: off ? [] : [{ path, header: true, footer: true, totals: true }] }, off ? "已取消分组" : `按 ${label(c)} 分组`);
                  }}
                >
                  分组
                </Button>
                <label className="mutiny-sched-columns-check" title={why ?? "在每个分组和底部对此列求和"}>
                  <Checkbox checked={Boolean(c.total)} disabled={(why !== null && !c.total) || blocked !== null} onChange={(e) => send({ op: "totals", columnId: c.id, show: e.target.checked }, e.target.checked ? `已汇总 ${label(c)}` : `不再汇总 ${label(c)}`)} /> 合计
                </label>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`移除 ${label(c)}`}
                  disabled={columns.length === 1 || blocked !== null}
                  title={columns.length === 1 ? "明细表至少保留一列" : "移除此列（撤销可还原）"}
                  onClick={() => send({ op: "remove_column", columnId: c.id }, `已移除 ${label(c)}`)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            );
          })}
        </ol>
        <div className="mutiny-sched-columns-add">
          <label htmlFor={`${ids}-add`}>添加列</label>
          <NativeSelect id={`${ids}-add`} value={adding} onChange={(e) => setAdding(e.target.value)} disabled={blocked !== null || addable.length === 0}>
            <NativeSelectOption value="">{addable.length === 0 ? "所有字段都已显示" : "选择字段…"}</NativeSelectOption>
            {addable.map((f) => (
              <NativeSelectOption key={f.path} value={f.path}>
                {f.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button
            size="sm"
            disabled={!adding || blocked !== null}
            title={adding ? undefined : "请先选择字段"}
            onClick={() => {
              const field = fields.find((f) => f.path === adding);
              if (!field) return;
              if (send({ op: "add_column", column: { id: columnId(field.path, columns), kind: "field", path: field.path } }, `已添加 ${field.label}`)) setAdding("");
            }}
          >
            添加
          </Button>
        </div>
        <div className="mutiny-sched-columns-filter">
          <label htmlFor={`${ids}-filter`}>仅显示满足以下条件的行</label>
          <NativeSelect id={`${ids}-filter`} value={filterPath} onChange={(e) => setFilterPath(e.target.value)} disabled={blocked !== null}>
            <NativeSelectOption value="">选择字段…</NativeSelectOption>
            {fields.map((f) => (
              <NativeSelectOption key={f.path} value={f.path}>
                {f.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Input aria-label="等于" placeholder="等于…" value={filterValue} maxLength={120} onChange={(e) => setFilterValue(e.target.value)} disabled={blocked !== null} />
          <Button
            size="sm"
            disabled={!filterPath || !filterValue.trim() || blocked !== null}
            title={filterPath && filterValue.trim() ? undefined : "请选择字段并输入值"}
            onClick={() => {
              const words = `仅显示 ${fieldLabel(filterPath)} 等于 ${filterValue.trim()}`;
              if (send({ op: "filter", filters: [...definition.filters, { path: filterPath, op: "equals", value: filterValue.trim() }] }, words)) setFilterValue("");
            }}
          >
            应用
          </Button>
          {definition.filters.length > 0 && (
            <ul aria-label="仅显示满足以下条件的行">
              {definition.filters.map((f, i) => (
                <li key={`${f.path}-${i}`}>
                  {fieldLabel(f.path)} {f.op === "equals" ? "等于" : f.op.replace(/_/g, " ")} {f.value ?? ""}
                  <Button variant="ghost" size="icon-sm" aria-label={`不再仅显示 ${fieldLabel(f.path)} 为 ${f.value ?? ""}`} disabled={blocked !== null} onClick={() => send({ op: "filter", filters: definition.filters.filter((_, k) => k !== i) }, `恢复显示所有 ${fieldLabel(f.path)}`)}>
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <label className="mutiny-sched-columns-check">
          <Checkbox checked={definition.grandTotals} disabled={blocked !== null} onChange={(e) => send({ op: "totals", show: e.target.checked }, e.target.checked ? "已显示总计" : "已隐藏总计")} /> 底部总计
        </label>
        {feedback && (
          <p className={feedback.kind === "refused" ? "mutiny-sched-error" : "mutiny-sched-muted"} role={feedback.kind === "refused" ? "alert" : "status"} data-testid="schedule-columns-feedback">
            {feedback.text}
          </p>
        )}
      </div>
    </Sheet>
  );
}
