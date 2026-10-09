import { useCallback, useEffect, useState } from "react";
import { DAY_NAMES, MONTH_NAMES, type TrashEntry } from "@aleph/shared";
import { localDataService } from "../services/local-data-service.js";
import { useDataVersion } from "../contexts/DataVersion.js";
import {
  seenPathFrom,
  useNavigationContext,
} from "../contexts/NavigationContext.js";
import { listingRow } from "../lib/decoration.js";
import { renderLinksHTML } from "../lib/render-links.js";
import { EntryPath } from "./Crumbs.js";
import { OutlineItem } from "./OutlineItem.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { OutlinerShell } from "./outliner/OutlinerShell.js";
import { ExpansionDepthBoundary } from "../contexts/ExpansionDepthContext.js";

// The Trash (TV1, docs/plans/trash-view.md): every trashed block, newest
// first, read back from history when the index no longer holds it. Each is
// a row as any row is (`OutlineItem`, rule §10), read-only, with where it
// was above it and when it went beside it: Restore puts it back where it
// was, one undo step; Delete for good, and Empty trash, ask first.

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
      {entries !== null && entries.length === 0 && (
        <div className="trash-empty">The trash is empty.</div>
      )}
      {/* The rows need an outline's providers; children start folded. */}
      <OutlinerShell
        collapseStorageKey={null}
        defaultCollapsed
        className="outliner trash-outline"
      >
        <ExpansionDepthBoundary>
          {entries?.map((t) => (
            <div key={t.ids[0]} className="references-entry trash-entry">
              {t.entry !== null && (
                <EntryPath
                  ancestors={t.entry.ancestors}
                  onNavigate={(index) => {
                    const target = t.entry!.ancestors[index];
                    if (!target) return;
                    const path = t
                      .entry!.ancestors.slice(0, index)
                      .map((a) => a.blockId);
                    navigateToBlock(
                      target.blockId,
                      path,
                      seenPathFrom(path),
                      "reference",
                    );
                  }}
                />
              )}
              <div className="references-entry-row">
                {t.entry !== null ? (
                  <OutlineItem
                    item={t.entry}
                    parentBlockId={t.entry.placement.parentId ?? ""}
                    grandparentBlockId={null}
                    siblings={[]}
                    selfIndex={0}
                    ancestorIds={t.entry.ancestors.map((a) => a.blockId)}
                    onHoist={() => {}}
                    calendarMeta={null}
                    disableMorph
                    decorationOverrides={{
                      ...listingRow({ editors: false }),
                      hoistable: false,
                      belowSlots: [],
                      // Read-only: the trash's, as a version's page is.
                      contentCell: (
                        <span
                          className="trash-entry-text"
                          dangerouslySetInnerHTML={{
                            __html:
                              renderLinksHTML(t.entry.block.content) ||
                              "&nbsp;",
                          }}
                        />
                      ),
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
                    rowExtrasAppend={
                      <span className="trash-entry-extras">
                        <span className="trash-entry-when">
                          {t.ids.length > 1 ? `${t.ids.length} copies, ` : ""}
                          {t.children > 0
                            ? `${t.children} ${t.children === 1 ? "row" : "rows"} under it, `
                            : ""}
                          {whenTrashed(t.trashedAt)}
                        </span>
                        <button
                          type="button"
                          className="references-entry-link-button"
                          onClick={() => void restore(t.ids[0]!)}
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          className="references-entry-link-button"
                          onClick={() => setAsking({ ids: t.ids, all: false })}
                        >
                          Delete for good
                        </button>
                      </span>
                    }
                  />
                ) : (
                  <div className="trash-entry-lost">
                    A block no version of the file holds any more, trashed{" "}
                    {whenTrashed(t.trashedAt)}.
                    <button
                      type="button"
                      className="references-entry-link-button"
                      onClick={() => setAsking({ ids: t.ids, all: false })}
                    >
                      Delete for good
                    </button>
                  </div>
                )}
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
