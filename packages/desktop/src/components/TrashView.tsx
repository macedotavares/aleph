import { RowList } from "../contexts/RowsModelContext.js";
import { RANK } from "../lib/visible-rows.js";
import { useCallback, useEffect, useState } from "react";
import {
  DAY_NAMES,
  MONTH_NAMES,
  type TrashEntry,
  type TrashProgress,
} from "@aleph/shared";
import { localDataService } from "../services/local-data-service.js";
import { useDataVersion } from "../contexts/DataVersion.js";
import {
  seenPathFrom,
  useNavigationContext,
} from "../contexts/NavigationContext.js";
import { listingRow } from "../lib/decoration.js";
import { EntryPath } from "./Crumbs.js";
import { Icon } from "./Icon.js";
import { OutlineItem } from "./OutlineItem.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { OutlinerShell } from "./outliner/OutlinerShell.js";
import { ExpansionDepthBoundary } from "../contexts/ExpansionDepthContext.js";

// The Trash (TV1, docs/plans/trash-view.md): every trashed block, newest
// first, read back from history when the index no longer holds it. Each is
// a row as any row is (`OutlineItem`, rule §10), as wide as an outline's,
// with where it was and when it went on the line above it; its rows open
// under it, read-only as it is
// (the shell's `readOnly`), to see what you are deleting. Restore puts it
// back where it was, one undo step; Delete for good, and Empty trash, ask
// first. While the list is read, a line says so, with how many blocks are
// back from history, so a trash being read never looks empty (your third
// look, 2026-10-09); the empty words wait for the list.

/** "today at 14:32", "yesterday at 9:05", "Friday, 2 October". */
function whenTrashed(at: number): string {
  const d = new Date(at);
  const now = new Date();
  const day = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const time = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days === 0) return `today at ${time}`;
  if (days === 1) return `yesterday at ${time}`;
  const year =
    d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${DAY_NAMES[d.getDay()]}, ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}${year}`;
}

export function TrashView() {
  const [entries, setEntries] = useState<TrashEntry[] | null>(null);
  const [reading, setReading] = useState<TrashProgress | null>(null);
  const [asking, setAsking] = useState<{ ids: string[]; all: boolean } | null>(
    null,
  );
  const { version, bump } = useDataVersion();
  const { navigateToBlock } = useNavigationContext();

  useEffect(() => {
    let cancelled = false;
    void localDataService.listTrashEntries().then((e) => {
      if (!cancelled) setEntries(e);
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  // The read back from history, as it goes: heard while the list is awaited.
  useEffect(() => localDataService.onTrashProgress(setReading), []);

  const restore = useCallback(
    async (id: string) => {
      await localDataService.restoreFromTrash(id);
      bump();
    },
    [bump],
  );

  const gone = useCallback(async () => {
    if (asking === null) return;
    setAsking(null);
    if (asking.all) await localDataService.emptyTrash();
    else await localDataService.deleteForGood(asking.ids);
    bump();
  }, [asking, bump]);

  return (
    <div className="trash-view">
      <div className="trash-header">
        <div className="section-title">Trash</div>
        {entries !== null && entries.length > 0 && (
          <button
            type="button"
            className="btn"
            onClick={() => setAsking({ ids: [], all: true })}
          >
            Empty trash
          </button>
        )}
      </div>
      {entries === null && (
        <div className="trash-reading" aria-live="polite">
          {reading === null || reading.total === 0
            ? "Reading the trash…"
            : `Reading ${reading.done} of ${reading.total} back from history…`}
        </div>
      )}
      {entries !== null && entries.length === 0 && (
        <div className="trash-empty">The trash is empty.</div>
      )}
      {/* The rows need an outline's providers; children start folded. */}
      <OutlinerShell
        collapseStorageKey={null}
        defaultCollapsed
        readOnly
        className="outliner trash-outline"
      >
        <ExpansionDepthBoundary>
          {/* The entries' rows, in order, for the shell's visible-rows model. */}
          <RowList rank={[RANK.children]} keys={(entries ?? []).map((t) => t.entry.placement.id)} />
          {entries?.map((t) => (
            <div key={t.ids[0]} className="references-entry trash-entry">
              {/* Where it was, folding before it reaches when it went; the
                  two actions after, shown while the entry is pointed at or
                  holds focus. The row below keeps an outline row's width. */}
              <div className="trash-entry-line">
                <EntryPath
                  ancestors={t.entry.ancestors}
                  onNavigate={(index) => {
                    const target = t.entry.ancestors[index];
                    if (!target) return;
                    const path = t.entry.ancestors
                      .slice(0, index)
                      .map((a) => a.blockId);
                    navigateToBlock(
                      target.blockId,
                      path,
                      seenPathFrom(path),
                      "reference",
                    );
                  }}
                />
                <span className="trash-entry-when">
                  {t.ids.length > 1 ? `${t.ids.length} copies, ` : ""}
                  {whenTrashed(t.trashedAt)}
                </span>
                <button
                  type="button"
                  className="btn btn--ghost btn--icon trash-entry-action"
                  aria-label="Restore"
                  title="Restore"
                  onClick={() => void restore(t.ids[0]!)}
                >
                  <Icon name="arrow_undo" size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--icon trash-entry-action"
                  aria-label="Delete for good"
                  title="Delete for good…"
                  onClick={() => setAsking({ ids: t.ids, all: false })}
                >
                  <Icon name="delete" size={16} />
                </button>
              </div>
              <div className="references-entry-row">
                <OutlineItem
                  item={t.entry}
                  parentBlockId={t.entry.placement.parentId ?? ""}
                  grandparentBlockId={null}
                  siblings={[]}
                  selfIndex={0}
                  ancestorIds={t.entry.ancestors.map((a) => a.blockId)}
                  onHoist={() => {}}
                  disableMorph
                  decorationOverrides={{
                    ...listingRow({ editors: false }),
                    hoistable: false,
                    // Its rows, and nothing else under it: what you are
                    // deleting, read-only as the entry is.
                    belowSlots: ["children"],
                  }}
                  menuExtras={[
                    {
                      label: "Restore",
                      onSelect: () => void restore(t.ids[0]!),
                    },
                    {
                      label: "Delete for good…",
                      onSelect: () => setAsking({ ids: t.ids, all: false }),
                    },
                  ]}
                />
              </div>
            </div>
          ))}
        </ExpansionDepthBoundary>
      </OutlinerShell>
      {asking !== null && (
        <ConfirmDialog
          title={asking.all ? "Empty the trash?" : "Delete for good?"}
          body={
            <p>
              {asking.all
                ? "Everything in the trash goes, and undo can’t bring it back. The history keeps every version of the file."
                : "It goes from the trash, and undo can’t bring it back. The history keeps every version of the file."}
            </p>
          }
          confirmLabel={asking.all ? "Empty trash" : "Delete for good"}
          destructive
          onConfirm={() => void gone()}
          onCancel={() => setAsking(null)}
        />
      )}
    </div>
  );
}
