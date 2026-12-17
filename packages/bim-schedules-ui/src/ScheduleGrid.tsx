"use client";

import { DataGrid, type DataGridHandle, type GridEditIntent } from "@permitzip/bim-grid";
import { Alert, AlertDescription, AlertTitle, Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle, Spinner } from "@permitzip/bim-ui";
import { Columns3, Crosshair, ListOrdered } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { applyRowPatch } from "./apply-patch";
import {
  EDITING_CELL_MAX_TTL_MS,
  type CellEditBatch,
  type CellRef,
  type EditingPresence,
  type GroupedRowImpact,
  type RowSet,
  type RowSetColumn,
  type ScheduleClosedReason,
  type ScheduleConnection,
  type ScheduleSubscription,
  type ScheduleTarget,
  type TypeScopeImpact,
} from "./contracts";
import { buildGridModel, cellKey, intentToEdits, rowSetToCsv, type CellOverlay } from "./rowset-grid";
import { ConfirmDialog, OverflowMenu, type MenuItem } from "./ui/overlays";
import { createScheduleUnits, type ScheduleUnits } from "./units";

export type BuilderSection = "fields" | "arrange";

export interface ScheduleGridProps {
  readonly connection: ScheduleConnection;
  readonly target: ScheduleTarget;
  /** As the person knows it: "Water heater schedule". */
  readonly title: string;
  readonly units?: ScheduleUnits;
  readonly height?: number;
  /** Fields / Arrange open the builder at that section. */
  readonly onOpenBuilder?: (section: BuilderSection) => void;
  /** Columns: change the schedule one column at a time (each change one undo step). Shown instead of Fields when given. */
  readonly onOpenColumns?: () => void;
  /** Select these elements in plan and 3D. */
  readonly onShowInModel?: (elementIds: readonly string[]) => void;
  /** Jump to where a locked value comes from (formula, related item, type). */
  readonly onGoToSource?: (column: RowSetColumn, cell: CellRef, elementId: string | null) => void;
  readonly onPlaceOnSheet?: () => void;
  readonly onDuplicate?: () => void;
  readonly onSaveAsTemplate?: () => void;
  readonly onPrintPreview?: () => void;
  /** Absent: Export CSV downloads a file. */
  readonly onExportCsv?: (csv: string, filename: string) => void;
  /** Column widths the person set before (host-stored per-person prefs). */
  readonly columnWidths?: Readonly<Record<string, number>>;
  readonly onColumnWidthsChange?: (widths: Readonly<Record<string, number>>) => void;
  readonly frozenColumns?: number;
}

type Status =
  | { readonly kind: "loading" }
  | { readonly kind: "ready" }
  | { readonly kind: "closed"; readonly reason: ScheduleClosedReason; readonly message: string };

interface HeldBatch {
  readonly batch: CellEditBatch;
  readonly texts: ReadonlyMap<string, string>;
  readonly keys: readonly string[];
  readonly heldSince: number;
}

const SAVED_FLASH_MS = 1500;

function downloadCsv(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function plural(n: number, one: string, many = `${one}`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/** A model schedule as a live spreadsheet. See SCHEDULES-PLAN §6–§7. */
export function ScheduleGrid(props: ScheduleGridProps) {
  const { connection, target, title, height = 520, onOpenBuilder, onShowInModel, onGoToSource } = props;
  const units = useMemo(() => props.units ?? createScheduleUnits(), [props.units]);
  const me = connection.actor;

  const [status, setStatus] = useState<Status>({ kind: "loading" });
  const [reconnecting, setReconnecting] = useState(false);
  const [rowSet, setRowSet] = useState<RowSet | null>(null);
  const [presence, setPresence] = useState<readonly EditingPresence[]>([]);
  /** "Now" for presence TTLs; ticks at the next expiry and on every presence event. */
  const [presenceClock, setPresenceClock] = useState(() => Date.now());
  const [overlays, setOverlays] = useState<ReadonlyMap<string, CellOverlay>>(new Map());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [explanations, setExplanations] = useState<ReadonlyMap<string, string>>(new Map());
  const [widths, setWidths] = useState<ReadonlyMap<string, number>>(() => new Map(Object.entries(props.columnWidths ?? {})));
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState<{
    batch: CellEditBatch;
    texts: ReadonlyMap<string, string>;
    impacts: readonly TypeScopeImpact[];
    groupedImpacts: readonly GroupedRowImpact[];
  } | null>(null);
  const [activeRow, setActiveRow] = useState<{ elementIds: readonly string[] } | null>(null);

  const subRef = useRef<ScheduleSubscription | null>(null);
  const heldRef = useRef<HeldBatch[]>([]);
  /** Bumped when an edit is held, so the release timer re-arms even if nobody's presence changes. */
  const [heldTick, setHeldTick] = useState(0);
  const gridRef = useRef<DataGridHandle>(null);
  const presenceRef = useRef<readonly EditingPresence[]>([]);

  const viewKey = "viewId" in target ? target.viewId : target.definition.name;
  // Re-open only when the schedule changes, not when a parent re-creates the target object.
  const targetRef = useRef(target);
  const widthsChangeRef = useRef(props.onColumnWidthsChange);
  useLayoutEffect(() => {
    targetRef.current = target;
    widthsChangeRef.current = props.onColumnWidthsChange;
  });

  // A different schedule starts from "loading" (reset during render, not in an effect).
  const [openedKey, setOpenedKey] = useState(viewKey);
  if (openedKey !== viewKey) {
    setOpenedKey(viewKey);
    setStatus({ kind: "loading" });
    setRowSet(null);
  }

  useEffect(() => {
    const sub = connection.open(targetRef.current, (event) => {
      switch (event.type) {
        case "rows":
          setRowSet(event.rows);
          setStatus({ kind: "ready" });
          return;
        case "patch":
          setRowSet((rs) => (rs ? applyRowPatch(rs, event.patch) : rs));
          return;
        case "closed":
          setStatus({ kind: "closed", reason: event.reason, message: event.message });
          return;
        case "presence": {
          const others = event.editing.filter((p) => p.actor.id !== me.id);
          presenceRef.current = others;
          setPresence(others);
          setPresenceClock(Date.now());
          return;
        }
        case "connection":
          setReconnecting(event.state === "reconnecting");
          return;
      }
    });
    subRef.current = sub;
    return () => {
      sub.setEditingCell(null);
      sub.close();
      subRef.current = null;
    };
  }, [connection, viewKey, me.id]);

  const setOverlay = useCallback((updates: readonly (readonly [string, CellOverlay | null])[]) => {
    setOverlays((prev) => {
      const next = new Map(prev);
      for (const [k, v] of updates) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      return next;
    });
  }, []);

  const send = useCallback(
    async (batch: CellEditBatch, texts: ReadonlyMap<string, string>) => {
      const sub = subRef.current;
      if (!sub) return;
      const keys = batch.edits.map((e) => cellKey(e));
      setOverlay(keys.map((k) => [k, { state: "pending", text: texts.get(k) ?? "" }] as const));
      setMessage(`正在保存 ${plural(batch.edits.length, "项更改")}…`);
      try {
        const outcome = await sub.edit(batch);
        if (!outcome.ok) {
          setOverlay(keys.map((k) => [k, { state: "refused", reason: outcome.message, text: texts.get(k) ?? "" }] as const));
          setMessage(`未保存：${outcome.message}`);
          return;
        }
        const refusedKeys = new Map(outcome.refusals.map((r) => [cellKey(r), r.reason] as const));
        setOverlay(keys.map((k) => [k, refusedKeys.has(k) ? { state: "refused", reason: refusedKeys.get(k) ?? "", text: texts.get(k) ?? "" } : { state: "saved" }] as const));
        const savedCount = keys.length - refusedKeys.size;
        if (refusedKeys.size === 0) setMessage(savedCount === 1 ? "已保存。" : `已保存 ${plural(savedCount, "项更改")}。`);
        else setMessage(`已保存 ${savedCount} 项，共 ${keys.length} 项。${plural(refusedKeys.size, "个单元格")}未更改：${[...refusedKeys.values()][0] ?? ""}`);
        setTimeout(() => {
          setOverlays((prev) => {
            const next = new Map(prev);
            for (const k of keys) if (next.get(k)?.state === "saved") next.delete(k);
            return next;
          });
        }, SAVED_FLASH_MS);
      } catch (err) {
        console.error("[ScheduleGrid] edit failed", err);
        const reason = err instanceof Error ? err.message : "保存前连接中断。";
        setOverlay(keys.map((k) => [k, { state: "refused", reason, text: texts.get(k) ?? "" }] as const));
        setMessage(`未保存：${reason} 请重试。`);
      }
    },
    [setOverlay],
  );

  /** Type-scope and grouped-row edits ask first (D2): preview the blast radius, Cancel is the default. */
  const previewAndSend = useCallback(
    async (batch: CellEditBatch, texts: ReadonlyMap<string, string>) => {
      const sub = subRef.current;
      if (!sub) return;
      try {
        const preview = await sub.preview(batch);
        const groupedImpacts = preview.groupedRows ?? [];
        if (preview.typeScope.length > 0 || groupedImpacts.length > 0) {
          setConfirm({ batch, texts, impacts: preview.typeScope, groupedImpacts });
          return;
        }
      } catch (err) {
        console.error("[ScheduleGrid] preview failed", err);
        setMessage("无法检查此更改的影响。未做任何更改，请重试。");
        return;
      }
      await send(batch, texts);
    },
    [send],
  );

  const othersInCell = useCallback((key: string) => presenceRef.current.find((p) => cellKey(p) === key && p.expiresAt > Date.now()), []);

  /** Releases held edits whose cells are free (other person done, or TTL over). */
  const releaseHeld = useCallback(() => {
    const now = Date.now();
    const still: HeldBatch[] = [];
    for (const h of heldRef.current) {
      const blocked = h.keys.some((k) => othersInCell(k)) && now - h.heldSince < EDITING_CELL_MAX_TTL_MS;
      if (blocked) still.push(h);
      else void previewAndSend(h.batch, h.texts);
    }
    heldRef.current = still;
  }, [othersInCell, previewAndSend]);

  useEffect(() => {
    releaseHeld();
    if (heldRef.current.length === 0) return;
    const nextExpiry = Math.min(
      ...heldRef.current.map((h) => h.heldSince + EDITING_CELL_MAX_TTL_MS),
      ...presence.map((p) => p.expiresAt),
    );
    const t = setTimeout(() => {
      releaseHeld();
      setHeldTick((n) => n + 1);
    }, Math.max(0, nextExpiry - Date.now()) + 10);
    return () => clearTimeout(t);
  }, [presence, releaseHeld, heldTick]);

  // Presence past its TTL stops drawing even if the other client never sends a release.
  const livePresence = useMemo(() => presence.filter((p) => p.expiresAt > presenceClock), [presence, presenceClock]);
  useEffect(() => {
    if (livePresence.length === 0) return;
    const next = Math.min(...livePresence.map((p) => p.expiresAt));
    const t = setTimeout(() => setPresenceClock(Date.now()), Math.max(0, next - Date.now()) + 10);
    return () => clearTimeout(t);
  }, [livePresence]);

  const { model, renderError } = useMemo(() => {
    if (!rowSet) return { model: null, renderError: null };
    try {
      return {
        model: buildGridModel({
          rowSet,
          units,
          expanded,
          overlays,
          presence: livePresence,
          explanations,
          widths,
          onGoToSource: (column, cell) => {
            const el = cell.parent ? null : (rowSet.elementIds[rowSet.rowKeys.indexOf(cell.rowKey)] ?? null);
            onGoToSource?.(column, cell, el);
          },
        }),
        renderError: null,
      };
    } catch (err) {
      console.error("[ScheduleGrid] buildGridModel failed", err);
      return {
        model: null,
        renderError: err instanceof Error ? err.message : "无法显示此明细表。",
      };
    }
  }, [rowSet, units, expanded, overlays, livePresence, explanations, widths, onGoToSource]);

  const onEdit = useCallback(
    (intent: GridEditIntent) => {
      if (!model) return;
      const { edits, refused, texts } = intentToEdits(intent, model, units);
      if (refused.length) {
        setOverlay(refused.filter((r) => r.text !== "").map((r) => [cellKey(r.ref), { state: "refused", reason: r.reason, text: r.text }] as const));
        const first = refused[0];
        if (first) setMessage(edits.length ? `${plural(refused.length, "个单元格")}已跳过：${first.reason}` : `未更改：${first.reason}`);
      }
      if (edits.length === 0) return;
      const batch: CellEditBatch = { source: intent.source, edits };
      const keys = edits.map((e) => cellKey(e));
      const holder = keys.map((k) => othersInCell(k)).find(Boolean);
      if (holder) {
        heldRef.current = [...heldRef.current, { batch, texts, keys, heldSince: Date.now() }];
        setHeldTick((n) => n + 1);
        setOverlay(keys.map((k) => [k, { state: "held", heldBy: holder.actor.name, text: texts.get(k) ?? "" }] as const));
        setMessage(`${holder.actor.name} 正在编辑此单元格。待其完成后将发送你的更改。`);
        return;
      }
      void previewAndSend(batch, texts);
    },
    [model, units, setOverlay, othersInCell, previewAndSend],
  );

  const onActiveCellChange = useCallback(
    (cell: { rowKey: string; columnId: string } | null) => {
      if (!model || !cell) {
        setActiveRow(null);
        return;
      }
      const resolved = model.resolve(cell.rowKey, cell.columnId);
      setActiveRow({ elementIds: resolved.elementIds });
      const key = cellKey(resolved.ref);
      if (resolved.column && !resolved.column.writer && resolved.column.source && !explanations.has(key)) {
        subRef.current
          ?.explain(resolved.ref)
          .then((text) => {
            if (text) setExplanations((prev) => new Map(prev).set(key, text));
          })
          .catch((err: unknown) => console.error("[ScheduleGrid] explain failed (non-blocking)", err));
      }
    },
    [model, explanations],
  );

  const onEditingChange = useCallback(
    (cell: { rowKey: string; columnId: string } | null) => {
      if (!model) return;
      subRef.current?.setEditingCell(cell ? model.resolve(cell.rowKey, cell.columnId).ref : null);
    },
    [model],
  );

  const onToggleExpand = useCallback((rowKey: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  }, []);

  const onColumnResize = useCallback((columnId: string, width: number) => {
    setWidths((prev) => {
      const next = new Map(prev).set(columnId, width);
      widthsChangeRef.current?.(Object.fromEntries(next));
      return next;
    });
  }, []);

  const exportCsv = () => {
    if (!rowSet) return;
    const csv = rowSetToCsv(rowSet, units);
    const filename = `${title.replace(/[^\w-]+/g, "-").toLowerCase()}.csv`;
    if (props.onExportCsv) props.onExportCsv(csv, filename);
    else downloadCsv(csv, filename);
    setMessage(`已导出 ${plural(rowSet.rowCount, "行")}到 ${filename}。`);
  };

  const notHere = "在当前视图中不可用。";
  const menuItems: MenuItem[] = [
    { label: "放置到图纸", ...(props.onPlaceOnSheet ? { onSelect: props.onPlaceOnSheet } : { disabledReason: notHere }) },
    { label: "创建副本", ...(props.onDuplicate ? { onSelect: props.onDuplicate } : { disabledReason: notHere }) },
    { label: "另存为模板", ...(props.onSaveAsTemplate ? { onSelect: props.onSaveAsTemplate } : { disabledReason: notHere }) },
    { label: "导出 CSV", ...(rowSet ? { onSelect: exportCsv } : { disabledReason: "请等待行数据加载完成。" }) },
    { label: "打印预览", ...(props.onPrintPreview ? { onSelect: props.onPrintPreview } : { disabledReason: notHere }) },
  ];

  const showInModelReason = !onShowInModel ? "在当前视图中不可用。" : !activeRow?.elementIds.length ? "请先选择一行。" : null;
  const confirmCount = confirm
    ? confirm.impacts.reduce((n, i) => n + i.instanceCount, 0) + confirm.groupedImpacts.reduce((n, g) => n + g.itemCount, 0)
    : 0;
  const confirmTitle = confirm && confirm.impacts.length === 0 && confirm.groupedImpacts.length > 0
    ? "更改此行的所有构件？"
    : "更改此类型的所有构件？"

  return (
    <section className="mutiny-sched" aria-label={title}>
      <div className="mutiny-sched-toolbar" role="toolbar" aria-label={`${title} 工具`}>
        <h2 className="mutiny-sched-title">{title}</h2>
        <div className="mutiny-sched-toolbar-actions">
          {props.onOpenColumns ? (
            <Button variant="outline" size="sm" onClick={props.onOpenColumns} title="添加、移除、移动、重命名、排序、分组和合计列；每次更改都可单独撤销" data-testid="schedule-columns-open">
              <Columns3 aria-hidden /> 列
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => onOpenBuilder?.("fields")} disabled={!onOpenBuilder} title={onOpenBuilder ? "选择此明细表列出的内容和显示的列" : notHere}>
              <Columns3 aria-hidden /> 字段
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => onOpenBuilder?.("arrange")} disabled={!onOpenBuilder} title={onOpenBuilder ? "排序、分组与合计" : notHere}>
            <ListOrdered aria-hidden /> 排列
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={showInModelReason !== null}
            title={showInModelReason ?? "在平面图和 3D 中选择此行的构件"}
            onClick={() => activeRow?.elementIds.length && onShowInModel?.(activeRow.elementIds)}
          >
            <Crosshair aria-hidden /> 在模型中显示
          </Button>
          <OverflowMenu label="更多明细表操作" items={menuItems} />
        </div>
      </div>
      <p className="mutiny-sched-status" role="status" aria-live="polite">
        {reconnecting ? "连接中断。正在重连……未保存的更改已保留。" : message}
      </p>
      {status.kind === "loading" ? (
        <div className="mutiny-sched-loading" style={{ height }}>
          <Spinner /> 正在加载{title}…
        </div>
      ) : status.kind === "closed" ? (
        <Alert variant={status.reason === "denied" ? "destructive" : "default"}>
          <AlertTitle>{status.reason === "denied" ? "你已无法查看此明细表" : status.reason === "deleted" ? "此明细表已被删除" : "此明细表已关闭"}</AlertTitle>
          <AlertDescription>
            {status.message} {status.reason === "denied" ? "请向项目负责人申请访问权限，然后重新打开。" : `请从「视图与图纸」中打开其他明细表。`}
          </AlertDescription>
        </Alert>
      ) : renderError ? (
        <Alert variant="destructive">
          <AlertTitle>无法显示此明细表</AlertTitle>
          <AlertDescription>{renderError}</AlertDescription>
        </Alert>
      ) : model ? (
        <DataGrid
          ref={gridRef}
          ariaLabel={title}
          rows={model.rows}
          columns={model.columns}
          hierarchical={model.hierarchical}
          frozenColumns={props.frozenColumns ?? 1}
          height={height}
          onEdit={onEdit}
          onToggleExpand={onToggleExpand}
          onUndo={() => subRef.current?.undo()}
          onRedo={() => subRef.current?.redo()}
          onActiveCellChange={onActiveCellChange}
          onEditingChange={onEditingChange}
          onColumnResize={onColumnResize}
          emptyState={
            <Empty>
              <EmptyHeader>
                <EmptyTitle>暂无可列出的内容</EmptyTitle>
                <EmptyDescription>模型中没有与明细表匹配的构件。请通过{props.onOpenColumns ? "列 › 列出内容、公式与图纸" : "字段"}更改其列出内容。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          }
        />
      ) : (
        <Alert>
          <AlertTitle>此明细表不可用</AlertTitle>
          <AlertDescription>未从模型服务器收到明细表行数据。请从"视图与图纸"中重新打开。</AlertDescription>
        </Alert>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={confirmTitle}
        confirmLabel={confirm ? `更改全部 ${confirmCount.toLocaleString("en-US")} 项` : "更改全部"}
        onCancel={() => {
          if (confirm) {
            setOverlay(confirm.batch.edits.map((e) => [cellKey(e), null] as const));
            setMessage("未更改。");
          }
          setConfirm(null);
          gridRef.current?.focus();
        }}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          gridRef.current?.focus();
          if (c) void send(c.batch, c.texts);
        }}
      >
        <ul className="mutiny-sched-impacts">
          {(confirm?.impacts ?? []).map((i) => (
            <li key={`type|${i.typeLabel}|${i.columnHeading}`}>
              将更改类型为 {i.typeLabel} 的全部 {plural(i.instanceCount, "个构件")}（{i.columnHeading}），包括不在本明细表中的部分。
            </li>
          ))}
          {(confirm?.groupedImpacts ?? []).map((g) => (
            <li key={`group|${g.rowKey}|${g.columnHeading}`}>
              {g.message} ({g.columnHeading}).
            </li>
          ))}
        </ul>
      </ConfirmDialog>
    </section>
  );
}
