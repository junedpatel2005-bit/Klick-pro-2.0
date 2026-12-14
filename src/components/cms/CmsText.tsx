"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Check, Copy, FileText, Plus, Trash2 } from "lucide-react";

export type PageTextsMap = Record<string, string>;

type CmsPageContextValue = {
  cmsMode: boolean;
  pageTexts?: PageTextsMap;
  onTextChange?: (id: string, value: string) => void;
  activeBoxId: string | null;
  setActiveBoxId: (id: string | null) => void;
};

const CmsPageContext = createContext<CmsPageContextValue>({
  cmsMode: false,
  activeBoxId: null,
  setActiveBoxId: () => {},
});

type CmsScopeContextValue = {
  scopePrefix: string;
  legacyPrefix?: string;
  allowLegacy?: boolean;
};

const CmsScopeContext = createContext<CmsScopeContextValue | null>(null);

export function CmsPageProvider({
  cmsMode = false,
  pageTexts,
  onTextChange,
  children,
}: {
  cmsMode?: boolean;
  pageTexts?: PageTextsMap;
  onTextChange?: (id: string, value: string) => void;
  children: ReactNode;
}) {
  const [activeBoxId, setActiveBoxId] = useState<string | null>(null);

  useEffect(() => {
    if (!cmsMode) setActiveBoxId(null);
  }, [cmsMode]);

  const value = useMemo(
    () => ({ cmsMode, pageTexts, onTextChange, activeBoxId, setActiveBoxId }),
    [cmsMode, pageTexts, onTextChange, activeBoxId],
  );
  return <CmsPageContext.Provider value={value}>{children}</CmsPageContext.Provider>;
}

export function CmsScope({
  scopePrefix,
  legacyPrefix,
  allowLegacy = false,
  children,
}: {
  scopePrefix: string;
  legacyPrefix?: string;
  allowLegacy?: boolean;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ scopePrefix, legacyPrefix, allowLegacy }),
    [scopePrefix, legacyPrefix, allowLegacy],
  );
  return <CmsScopeContext.Provider value={value}>{children}</CmsScopeContext.Provider>;
}

export function useCmsTextValue(id: string, defaultText: string): string {
  const { pageTexts } = useContext(CmsPageContext);
  const scope = useContext(CmsScopeContext);
  if (scope) {
    const scopedKey = `${scope.scopePrefix}.${id}`;
    if (pageTexts && scopedKey in pageTexts) {
      return pageTexts[scopedKey] ?? defaultText;
    }
    if (scope.allowLegacy && scope.legacyPrefix) {
      const legacyKey = `${scope.legacyPrefix}.${id}`;
      if (pageTexts && legacyKey in pageTexts) {
        return pageTexts[legacyKey] ?? defaultText;
      }
    }
  }
  return pageTexts?.[id] ?? defaultText;
}

export function useCmsField(
  id: string,
  defaultValue: string,
): [string, (nextValue: string) => void] {
  const { onTextChange } = useContext(CmsPageContext);
  const scope = useContext(CmsScopeContext);
  const value = useCmsTextValue(id, defaultValue);
  const targetKey = scope ? `${scope.scopePrefix}.${id}` : id;
  const setValue = useCallback(
    (nextValue: string) => {
      onTextChange?.(targetKey, nextValue);
    },
    [onTextChange, targetKey],
  );
  return [value, setValue];
}

export type CmsTextProps = {
  id: string;
  defaultText: string;
  cmsMode?: boolean;
  pageTexts?: PageTextsMap;
  onTextChange?: (id: string, value: string) => void;
  className?: string;
  multiline?: boolean;
};

/**
 * Renders editable text inline when cmsMode is active without cursor jumps,
 * and plain text (or minimal styled span) on the live public page.
 */
export function CmsText({
  id,
  defaultText,
  cmsMode: propCmsMode,
  pageTexts: propPageTexts,
  onTextChange: propOnTextChange,
  className,
  multiline = false,
}: CmsTextProps) {
  const ctx = useContext(CmsPageContext);
  const scope = useContext(CmsScopeContext);
  const cmsMode = propCmsMode ?? ctx.cmsMode;
  const pageTexts = propPageTexts ?? ctx.pageTexts;
  const onTextChange = propOnTextChange ?? ctx.onTextChange;

  const targetKey = scope ? `${scope.scopePrefix}.${id}` : id;

  let value = defaultText;
  if (pageTexts) {
    if (targetKey in pageTexts) {
      value = pageTexts[targetKey] ?? defaultText;
    } else if (scope?.allowLegacy && scope.legacyPrefix) {
      const legacyKey = `${scope.legacyPrefix}.${id}`;
      value = pageTexts[legacyKey] ?? defaultText;
    }
  }

  const ref = useRef<HTMLSpanElement | null>(null);
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!cmsMode || !ref.current || focusedRef.current) return;
    if (multiline) {
      if (ref.current.innerText !== value) {
        ref.current.innerText = value;
      }
    } else if (ref.current.textContent !== value) {
      ref.current.textContent = value;
    }
  }, [cmsMode, multiline, value]);

  if (!cmsMode) {
    const resolvedClass = multiline
      ? `whitespace-pre-line ${className ?? ""}`.trim()
      : className;
    return resolvedClass ? <span className={resolvedClass}>{value}</span> : <>{value}</>;
  }

  return (
    <span
      ref={(node) => {
        ref.current = node;
        if (node && !focusedRef.current) {
          if (multiline) {
            if (node.innerText !== value) node.innerText = value;
          } else if (node.textContent !== value) {
            node.textContent = value;
          }
        }
      }}
      contentEditable={true}
      suppressContentEditableWarning={true}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={(e) => {
        focusedRef.current = false;
        const nextVal = multiline
          ? e.currentTarget.innerText
          : (e.currentTarget.textContent ?? "");
        onTextChange?.(targetKey, nextVal);
      }}
      onInput={(e) => {
        const nextVal = multiline
          ? e.currentTarget.innerText
          : (e.currentTarget.textContent ?? "");
        onTextChange?.(targetKey, nextVal);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className={`outline-none focus:ring-2 focus:ring-blue-400/70 focus:rounded px-0.5 cursor-text ${
        multiline ? "block whitespace-pre-line" : ""
      } ${className ?? ""}`}
    />
  );
}

export type CmsBoxTemplate = {
  id?: string;
  defaults?: Record<string, string | undefined>;
  legacyPrefix?: string;
  spanClassName?: string;
  optional?: boolean;
};

type GroupInstance = {
  id: string;
  tplIdx: number;
  column?: "left" | "right";
};

const GENERIC_CUSTOM_DEFAULTS = {
  title: "Custom Information Box",
  subtitle: "Reference / Highlight",
  desc: "Click here to edit details or add a multi-line notice.",
  note: "Additional Information",
} as const;

function DefaultCustomCmsBox({ cmsMode }: { cmsMode: boolean }) {
  const [copied, setCopied] = useState(false);
  const subtitleVal = useCmsTextValue("subtitle", GENERIC_CUSTOM_DEFAULTS.subtitle);
  const noteVal = useCmsTextValue("note", GENERIC_CUSTOM_DEFAULTS.note);
  const showSubtitle = cmsMode || subtitleVal.trim().length > 0;
  const showNote = cmsMode || noteVal.trim().length > 0;

  const handleCopy = () => {
    const raw = subtitleVal.trim();
    if (!raw || typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(raw).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="group flex h-full w-full flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-brand/45 hover:shadow-lg">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand transition duration-200 group-hover:scale-105 group-hover:bg-brand group-hover:text-white">
              <FileText className="h-5 w-5" />
            </div>
            <h3 className="font-display text-lg font-semibold text-[#0b1f4d] transition-colors group-hover:text-brand">
              <CmsText id="title" defaultText={GENERIC_CUSTOM_DEFAULTS.title} />
            </h3>
          </div>

          {showSubtitle && (
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
              <span className="font-mono text-xs font-medium tabular-nums text-[#0b1f4d]">
                <CmsText id="subtitle" defaultText={GENERIC_CUSTOM_DEFAULTS.subtitle} />
              </span>
              {!cmsMode && (
                <button
                  type="button"
                  onClick={handleCopy}
                  title="Copy"
                  className="inline-flex items-center text-slate-400 transition-colors hover:text-brand cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 rounded-xl border border-slate-200/70 bg-slate-50/80 p-4 text-sm font-medium leading-6 text-slate-700">
          <CmsText id="desc" multiline defaultText={GENERIC_CUSTOM_DEFAULTS.desc} />
        </div>
      </div>

      {showNote && (
        <div className="mt-4 flex items-center gap-1.5 text-xs text-slate-500">
          <span className="h-1.5 w-1.5 rounded-full bg-brand" />
          <CmsText id="note" defaultText={GENERIC_CUSTOM_DEFAULTS.note} />
        </div>
      )}
    </div>
  );
}

function parseGroupInstances(
  raw: string | undefined,
  templates: readonly CmsBoxTemplate[],
): GroupInstance[] {
  const fallback: GroupInstance[] = templates
    .map((tpl, i) => (tpl.optional ? null : { id: String(i), tplIdx: i }))
    .filter((item): item is GroupInstance => item !== null);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    const valid = parsed.filter(
      (item): item is GroupInstance =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof item.id === "string" &&
        typeof item.tplIdx === "number" &&
        (item.tplIdx === -1 || (item.tplIdx >= 0 && item.tplIdx < templates.length)) &&
        (item.column === undefined || item.column === "left" || item.column === "right"),
    );
    return valid.length > 0 ? valid : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Wraps any grid or list of marketing cards/boxes so admins can Move, Delete,
 * and Duplicate any box inline in CMS mode, with changes rendered identically live.
 */
export function CmsBoxGroup<T extends CmsBoxTemplate>({
  groupId,
  templates,
  gridClassName,
  singleItemGridClassName,
  itemTag = "div",
  supportsColumnPlacement = false,
  columnFilter,
  emptyCmsPlaceholder,
  allowAddTemplateIdx,
  allowCustomBox = true,
  addBoxLabel = "Add Custom Box Here",
  renderItem,
}: {
  groupId: string;
  templates: T[];
  gridClassName?: string;
  singleItemGridClassName?: string;
  itemTag?: "div" | "li";
  supportsColumnPlacement?: boolean;
  columnFilter?: "left" | "right";
  emptyCmsPlaceholder?: string;
  allowAddTemplateIdx?: number;
  allowCustomBox?: boolean;
  addBoxLabel?: string;
  renderItem: (
    template: T,
    meta: { index: number; instanceId: string; isOriginal: boolean },
  ) => ReactNode;
}) {
  const { cmsMode, pageTexts, onTextChange, activeBoxId, setActiveBoxId } =
    useContext(CmsPageContext);

  const groupStorageKey = `__group.${groupId}`;
  const instances = useMemo(
    () => parseGroupInstances(pageTexts?.[groupStorageKey], templates),
    [pageTexts, groupStorageKey, templates],
  );

  const visibleEntries = useMemo(() => {
    const all = instances.map((inst, globalIdx) => ({ inst, globalIdx }));
    if (!columnFilter) return all;
    return all.filter(({ inst }) => (inst.column ?? "left") === columnFilter);
  }, [instances, columnFilter]);

  const saveInstances = useCallback(
    (next: GroupInstance[]) => {
      onTextChange?.(groupStorageKey, JSON.stringify(next));
    },
    [groupStorageKey, onTextChange],
  );

  const handleMove = (fromGlobalIdx: number, toGlobalIdx: number) => {
    if (
      toGlobalIdx < 0 ||
      toGlobalIdx >= instances.length ||
      fromGlobalIdx < 0 ||
      fromGlobalIdx >= instances.length ||
      fromGlobalIdx === toGlobalIdx
    ) {
      return;
    }
    const copy = [...instances];
    const [removed] = copy.splice(fromGlobalIdx, 1);
    if (!removed) return;
    copy.splice(toGlobalIdx, 0, removed);
    saveInstances(copy);
  };

  const handleMoveColumn = (globalIdx: number, targetColumn: "left" | "right") => {
    const source = instances[globalIdx];
    if (!source) return;
    const updated = instances.map((item, i) =>
      i === globalIdx ? { ...item, column: targetColumn } : item,
    );
    saveInstances(updated);
    setActiveBoxId(`${groupId}:${source.id}`);
  };

  const handleDelete = (globalIdx: number) => {
    if (instances.length <= 1) return;
    const copy = instances.filter((_, i) => i !== globalIdx);
    setActiveBoxId(null);
    saveInstances(copy);
  };

  const handleDuplicate = (globalIdx: number) => {
    const source = instances[globalIdx];
    if (!source) return;
    const isCustomSource = source.tplIdx === -1;
    const tpl: CmsBoxTemplate | undefined = isCustomSource
      ? { defaults: GENERIC_CUSTOM_DEFAULTS }
      : templates[source.tplIdx];
    if (!tpl) return;

    const idPrefix = isCustomSource ? "custom" : String(source.tplIdx);
    const newId = `${idPrefix}_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 5)}`;
    const sourceScope = `${groupId}.item_${source.id}`;
    const newScope = `${groupId}.item_${newId}`;
    const isSourceOriginal = !isCustomSource && source.id === String(source.tplIdx);

    // Clone known default fields (resolving any prior edits or legacy keys)
    if (tpl.defaults && onTextChange) {
      for (const [field, defVal] of Object.entries(tpl.defaults)) {
        if (typeof defVal !== "string") continue;
        const currentVal =
          pageTexts?.[`${sourceScope}.${field}`] ??
          (isSourceOriginal && tpl.legacyPrefix
            ? pageTexts?.[`${tpl.legacyPrefix}.${field}`]
            : undefined) ??
          defVal;
        const clonedVal =
          field === "title" && !currentVal.endsWith("(Copy)")
            ? `${currentVal} (Copy)`
            : currentVal;
        onTextChange(`${newScope}.${field}`, clonedVal);
      }
    }

    // Clone any additional edited keys scoped to the source instance
    if (pageTexts && onTextChange) {
      const prefix = `${sourceScope}.`;
      for (const [k, v] of Object.entries(pageTexts)) {
        if (k.startsWith(prefix)) {
          const field = k.slice(prefix.length);
          if (!(tpl.defaults && field in tpl.defaults)) {
            onTextChange(`${newScope}.${field}`, v);
          }
        }
      }
    }

    const next = [...instances];
    next.splice(globalIdx + 1, 0, {
      id: newId,
      tplIdx: source.tplIdx,
      ...(source.column ? { column: source.column } : {}),
    });
    saveInstances(next);
    setActiveBoxId(`${groupId}:${newId}`);
  };

  const hasTemplateAdd =
    allowAddTemplateIdx !== undefined &&
    allowAddTemplateIdx >= 0 &&
    allowAddTemplateIdx < templates.length;
  const canAddBox = hasTemplateAdd || allowCustomBox;

  const handleAddBox = () => {
    if (!canAddBox) return;
    const targetTplIdx = hasTemplateAdd ? allowAddTemplateIdx : -1;
    const defaults =
      hasTemplateAdd && targetTplIdx >= 0
        ? templates[targetTplIdx]?.defaults
        : GENERIC_CUSTOM_DEFAULTS;
    const idPrefix = targetTplIdx === -1 ? "custom" : String(targetTplIdx);
    const newId = `${idPrefix}_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 5)}`;
    const newScope = `${groupId}.item_${newId}`;
    if (defaults && onTextChange) {
      for (const [field, defVal] of Object.entries(defaults)) {
        if (typeof defVal === "string") {
          onTextChange(`${newScope}.${field}`, defVal);
        }
      }
    }
    const next: GroupInstance[] = [
      ...instances,
      {
        id: newId,
        tplIdx: targetTplIdx,
        ...(supportsColumnPlacement ? { column: columnFilter ?? "left" } : {}),
      },
    ];
    saveInstances(next);
    setActiveBoxId(`${groupId}:${newId}`);
  };

  const addButton =
    cmsMode && canAddBox ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleAddBox();
        }}
        className="col-span-full mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/40 px-4 py-3 text-xs font-bold text-blue-700 transition hover:border-blue-500 hover:bg-blue-50 cursor-pointer"
      >
        <Plus className="h-4 w-4" />
        {addBoxLabel}
      </button>
    ) : null;

  const ItemWrapper = itemTag;

  if (visibleEntries.length === 0) {
    if (cmsMode && (emptyCmsPlaceholder || addButton)) {
      return (
        <div className="space-y-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center text-xs font-medium text-slate-500">
          {emptyCmsPlaceholder ? <p>{emptyCmsPlaceholder}</p> : null}
          {addButton}
        </div>
      );
    }
    return null;
  }

  const content = visibleEntries.map(({ inst, globalIdx }, visibleIdx) => {
    const isGenericCustom = inst.tplIdx === -1;
    const tpl = isGenericCustom ? undefined : templates[inst.tplIdx];
    if (!isGenericCustom && !tpl) return null;
    const isOriginal = !isGenericCustom && inst.id === String(inst.tplIdx);
    const fullBoxId = `${groupId}:${inst.id}`;
    const isSelected = cmsMode && activeBoxId === fullBoxId;
    const prevGlobalIdx = visibleIdx > 0 ? visibleEntries[visibleIdx - 1]?.globalIdx : undefined;
    const nextGlobalIdx =
      visibleIdx < visibleEntries.length - 1 ? visibleEntries[visibleIdx + 1]?.globalIdx : undefined;
    const currentCol = inst.column ?? "left";

    return (
      <CmsScope
        key={inst.id}
        scopePrefix={`${groupId}.item_${inst.id}`}
        legacyPrefix={tpl?.legacyPrefix}
        allowLegacy={isOriginal}
      >
        <ItemWrapper
          onClick={
            cmsMode
              ? (e) => {
                  e.stopPropagation();
                  setActiveBoxId(fullBoxId);
                }
              : undefined
          }
          className={`relative flex [&>*:not([data-cms-toolbar])]:w-full ${
            tpl?.spanClassName ?? ""
          } ${
            cmsMode
              ? `rounded-2xl cursor-pointer transition ${
                  isSelected
                    ? "ring-2 ring-blue-600 ring-offset-2 ring-offset-white"
                    : "hover:ring-2 hover:ring-blue-300/80"
                }`
              : ""
          }`}
        >
          {isGenericCustom ? (
            <DefaultCustomCmsBox cmsMode={cmsMode} />
          ) : (
            renderItem(tpl!, { index: visibleIdx, instanceId: inst.id, isOriginal })
          )}

          {isSelected && (
            <div
              data-cms-toolbar="true"
              className="absolute -top-3 right-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs shadow-lg z-30"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              {prevGlobalIdx !== undefined && (
                <button
                  type="button"
                  onClick={() => handleMove(globalIdx, prevGlobalIdx)}
                  className="text-blue-600 font-bold hover:underline cursor-pointer"
                  title={supportsColumnPlacement ? "Move box up" : "Move box earlier"}
                >
                  {supportsColumnPlacement ? "↑ Up" : "← Move"}
                </button>
              )}
              {nextGlobalIdx !== undefined && (
                <button
                  type="button"
                  onClick={() => handleMove(globalIdx, nextGlobalIdx)}
                  className="text-blue-600 font-bold hover:underline cursor-pointer"
                  title={supportsColumnPlacement ? "Move box down" : "Move box later"}
                >
                  {supportsColumnPlacement ? "↓ Down" : "Move →"}
                </button>
              )}
              {supportsColumnPlacement && currentCol === "left" && (
                <button
                  type="button"
                  onClick={() => handleMoveColumn(globalIdx, "right")}
                  className="text-indigo-600 font-bold hover:underline cursor-pointer"
                  title="Move box to the right column"
                >
                  Move Right &rarr;
                </button>
              )}
              {supportsColumnPlacement && currentCol === "right" && (
                <button
                  type="button"
                  onClick={() => handleMoveColumn(globalIdx, "left")}
                  className="text-indigo-600 font-bold hover:underline cursor-pointer"
                  title="Move box back to the left column"
                >
                  &larr; Move Left
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDuplicate(globalIdx)}
                className="inline-flex items-center gap-1 text-blue-600 font-bold hover:underline cursor-pointer"
                title="Duplicate box"
              >
                <Copy className="h-3 w-3" /> Duplicate
              </button>
              {instances.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleDelete(globalIdx)}
                  className="inline-flex items-center gap-1 text-red-600 font-bold hover:underline cursor-pointer"
                  title="Delete box"
                >
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              )}
            </div>
          )}
        </ItemWrapper>
      </CmsScope>
    );
  });

  const resolvedGridClassName =
    visibleEntries.length === 1 && singleItemGridClassName
      ? singleItemGridClassName
      : gridClassName;

  if (resolvedGridClassName) {
    return itemTag === "li" ? (
      <ol className={resolvedGridClassName}>
        {content}
        {addButton ? <li className="list-none pt-2">{addButton}</li> : null}
      </ol>
    ) : (
      <div className={resolvedGridClassName}>
        {content}
        {addButton}
      </div>
    );
  }

  return (
    <>
      {content}
      {addButton}
    </>
  );
}
