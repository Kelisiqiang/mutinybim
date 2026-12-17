"use client";

import { Button, Spinner } from "@permitzip/bim-ui";
import { Input, NativeSelect, NativeSelectOption, Checkbox } from "./components/ui/fields";
import { useCallback, useEffect, useId, useState } from "react";
import type { LibraryItemSummary, LibraryItemType, LibraryProviderPort, LibraryScope, ScopeCapabilities } from "./ports";
import { NewFieldForm } from "./NewFieldForm";

const TYPE_LABELS: Readonly<Record<LibraryItemType, { one: string; many: string }>> = {
  formula: { one: "计算", many: "计算" },
  field: { one: "共享字段", many: "共享字段" },
  schedule_template: { one: "明细表模板", many: "明细表模板" },
  unit_profile: { one: "显示配置", many: "显示配置" },
  class: { one: "对象类别", many: "对象类别" },
  relationship: { one: "关系", many: "关系" },
  tag_type: { one: "标记类型", many: "标记类型" },
  discipline: { one: "专业", many: "专业" },
  element_type: { one: "类型", many: "类型" },
  performance_curve: { one: "性能曲线", many: "性能曲线" },
  operating_schedule: { one: "运行时间表", many: "运行时间表" },
};

export interface LibraryBrowserProps {
  readonly provider: LibraryProviderPort;
  /** Types offered in the "Show" picker, first is the default. */
  readonly types?: readonly LibraryItemType[];
  /** "Use" on an item (insert a calculation, start from a template). Absent: browse only. */
  readonly onUse?: (item: LibraryItemSummary) => void;
  readonly useLabel?: string;
}

type Load = { readonly kind: "loading" } | { readonly kind: "error"; readonly message: string } | { readonly kind: "ready"; readonly items: readonly LibraryItemSummary[] };

/**
 * Browses library items by scope (built-in, firm, project) and type, with
 * search. Shows loading, empty, error and read-only states in plain words.
 */
export function LibraryBrowser({ provider, types = ["formula", "schedule_template", "field"], onUse, useLabel = "使用" }: LibraryBrowserProps) {
  const ids = useId();
  const [scopes, setScopes] = useState<readonly LibraryScope[] | null>(null);
  const [scopeError, setScopeError] = useState<string | null>(null);
  const [scope, setScope] = useState("");
  const [type, setType] = useState<LibraryItemType>(types[0] ?? "formula");
  const [text, setText] = useState("");
  const [showDeprecated, setShowDeprecated] = useState(false);
  const [loaded, setLoaded] = useState<{ readonly key: string; readonly load: Load } | null>(null);
  const [caps, setCaps] = useState<ScopeCapabilities | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let live = true;
    provider
      .scopes()
      .then((list) => {
        if (!live) return;
        setScopes(list);
        setScope((s) => s || (list.find((x) => x.kind === "firm") ?? list[0])?.id || "");
      })
      .catch((err: unknown) => {
        console.error("[LibraryBrowser] scopes failed", err);
        if (live) setScopeError("无法加载你的库。请检查网络连接后重试。");
      });
    return () => {
      live = false;
    };
  }, [provider, attempt]);

  // Results belong to the query that asked for them; anything else is still loading.
  const queryKey = JSON.stringify([scope, type, text.trim(), showDeprecated, attempt]);
  const load: Load = loaded && loaded.key === queryKey ? loaded.load : { kind: "loading" };

  useEffect(() => {
    if (!scope) return;
    let live = true;
    Promise.all([provider.list(scope, { type, ...(text.trim() ? { text: text.trim() } : {}), includeDeprecated: showDeprecated }), provider.capabilities(scope)])
      .then(([items, c]) => {
        if (!live) return;
        setLoaded({ key: queryKey, load: { kind: "ready", items } });
        setCaps(c);
      })
      .catch((err: unknown) => {
        console.error("[LibraryBrowser] list failed", err);
        if (live) setLoaded({ key: queryKey, load: { kind: "error", message: "Couldn't load this library. Try again." } });
      });
    return () => {
      live = false;
    };
  }, [provider, scope, type, text, showDeprecated, attempt, queryKey]);

  const retry = useCallback(() => {
    setScopeError(null);
    setAttempt((n) => n + 1);
  }, []);

  const scopeName = scopes?.find((s) => s.id === scope)?.name ?? "本库";
  const label = TYPE_LABELS[type];

  if (scopeError) {
    return (
      <div className="mutiny-sched-section" role="region" aria-label="库">
        <p className="mutiny-sched-error">{scopeError}</p>
        <Button variant="outline" size="sm" onClick={retry}>
          重试
        </Button>
      </div>
    );
  }

  return (
    <div className="mutiny-sched-section" role="region" aria-label="库">
      <div className="mutiny-sched-row">
        <div className="mutiny-sched-field">
          <label htmlFor={`${ids}-scope`}>库</label>
          <NativeSelect id={`${ids}-scope`} value={scope} disabled={!scopes} onChange={(e) => setScope(e.target.value)}>
            {(scopes ?? []).map((s) => (
              <NativeSelectOption key={s.id} value={s.id}>
                {s.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {types.length > 1 ? (
          <div className="mutiny-sched-field">
            <label htmlFor={`${ids}-type`}>类型</label>
            <NativeSelect id={`${ids}-type`} value={type} onChange={(e) => {
                const next = types.find((t) => t === e.target.value);
                if (next) setType(next);
              }}
            >
              {types.map((t) => (
                <NativeSelectOption key={t} value={t}>
                  {TYPE_LABELS[t].many}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <div className="mutiny-sched-field">
          <label htmlFor={`${ids}-q`}>搜索</label>
          <Input id={`${ids}-q`} type="search" placeholder="名称或公式名称" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      </div>
      <label className="mutiny-sched-row">
        <Checkbox checked={showDeprecated} onChange={(e) => setShowDeprecated(e.target.checked)} /> 包含已停用项
      </label>
      {caps && !caps.publish ? <p className="mutiny-sched-help">{caps.reason ?? `在此库中为只读。`}</p> : null}
      {type === "field" && provider.publish ? (
        adding && caps?.publish ? (
          <NewFieldForm
            provider={provider}
            scope={scope}
            scopeName={scopeName}
            onCancel={() => setAdding(false)}
            onPublished={() => {
              setAdding(false);
              retry();
            }}
          />
        ) : (
          <div className="mutiny-sched-row">
            <Button size="sm" variant="outline" disabled={!caps?.publish} title={caps?.publish ? undefined : (caps?.reason ?? `在此库中为只读。`)} onClick={() => setAdding(true)} data-testid="library-add-field">
              新建字段
            </Button>
          </div>
        )
      ) : null}
      {load.kind === "loading" ? (
        <p className="mutiny-sched-muted" role="status">
          <Spinner /> 正在加载{label.many.toLowerCase()}…
        </p>
      ) : load.kind === "error" ? (
        <div>
          <p className="mutiny-sched-error">{load.message}</p>
          <Button variant="outline" size="sm" onClick={retry}>
            重试
          </Button>
        </div>
      ) : load.items.length === 0 ? (
        <p className="mutiny-sched-muted">{text.trim() ? `${scopeName} 中没有与“${text.trim()}”匹配的${label.many.toLowerCase()}。` : `${scopeName} 还没有${label.many.toLowerCase()}。`}</p>
      ) : (
        <ul className="mutiny-sched-list" aria-label={`${scopeName}中的${label.many}`}>
          {load.items.map((item) => (
            <li key={item.id} className="mutiny-sched-list-item">
              <div className="mutiny-sched-grow">
                <div>{item.name}</div>
                <div className="mutiny-sched-muted">
                  <code>{item.key}</code> · 版本 {item.revision}
                </div>
              </div>
              {item.deprecated ? <span className="mutiny-sched-badge">已停用</span> : null}
              {onUse ? (
                <Button variant="outline" size="sm" aria-label={`${useLabel} ${item.name}`} onClick={() => onUse(item)}>
                  {useLabel}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
