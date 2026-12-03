# The test audit

The ledger of backlog item `macedotavares/aleph-backlog#77`, planned in [plans/test-audit.md](plans/test-audit.md). It says, for every test area, whether its tests protect behaviour that exists today. Step 1 of the plan, the walk check, wrote this file on 2026-12-03 from main at `5eec71bf`, by reading code: no test, build or app ran. Sections 2 to 8 wait for their steps. A finding fixed later is marked `(fixed <date> <commit>)` and stays in its table.

Words used here:

- **Walk**: a test that makes hundreds of random edits and, after each one, compares what Aleph kept with what a fresh build would give.
- **Channel**: one named call the window makes to the main process.
- **Write path**: any way a change reaches the notes: a channel, a reload of files changed outside Aleph, a change from another device, a capture.
- **The shared walk**: [walk](../packages/desktop/test-support/writer-workspace.ts), which most walks run. It holds 33 random steps (`walkOps`) and 23 fixed cases (`SCENARIOS`).

## At a glance

Step 1 of 10 is done. The other rows of this section are the join's (step 10).

| What step 1 counted | Number |
| --- | --- |
| Channels in [activity-channels.ts](../packages/desktop/electron/main/services/activity-channels.ts) | 199: 97 read, 93 write, 9 upkeep |
| Rows in the walk table (write and upkeep) | 102 |
| Channels with a step in at least one walk | 76 |
| Channels in no walk at all | 23 |
| Channels that write no table of the index | 3 |
| Channels no unit test names by its service | 4 |
| Channels nothing in the window calls | 1 so far (`remove_schema_property`) |
| Write paths outside the channels | 15, of which 4 are in no walk |
| Findings | 26 (W1 to W26) |

What it means in plain words. Three quarters of the ways a change reaches your notes are exercised by at least one walk. The 23 that no walk reaches are mostly undo steps and configuration gestures. A few fixed tests hold most of them today, and four have no unit test that names them. The largest single gap is the call every row gesture makes at the key (Enter, Tab, a drag, a tick): only its own walk and the large-write tests run it, so the saves, the change sets, the kept lists and the document between devices are never checked after one. Step 1 proposes no deletion.

## 1. The walks

### How to read the table

A row is a write path. A column is a walk area of [engine.md](engine.md). A cell says one of three things:

- **yes** with the step's name: the walk runs the write, then makes its own comparison. A step is a random step of the shared walk (`walk …`), one of its cases (`case …`), or a step or fixed case of the test's own that ends in the same comparison (`own …`, with its line).
- **no**: no step of that walk runs the write.
- **does not apply** with its reason: the write cannot change what the walk compares.

A dagger (†) marks a step that reaches the channel's service under another call. The notes under the table say how. A walk option that leaves steps out counts as no for that walk, and the cell says which walk.

Two columns need a word. **Reload**: its walk edits the files' text as an editor outside Aleph would, so a cell names the edit that changes the files as the channel's write does. **A large write**: its tests hold each service written as steps to its call in one go, so it applies only to the twelve channels in `LONG` ([index.ts:179](../packages/desktop/electron/main/ipc/index.ts#L179)).

### The tests behind each column

| Column | Tests | Runs the random steps | Runs the cases |
| --- | --- | --- | --- |
| saves | [org-writer:1295](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L1295) (2,000 steps), [org-writer:625](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L625), [org-writer:596](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L596), [org-writer:1331](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L1331), [save-job:197](../packages/desktop/electron/main/save-job.test.ts#L197) | yes | yes, [org-writer:438](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L438) |
| change sets | [change-sets:628](../packages/desktop/electron/main/change-sets.test.ts#L628) (600 steps, with 12 steps of its own), [row-facts:202](../packages/desktop/electron/main/services/row-facts.test.ts#L202) | yes | yes, [change-sets:439](../packages/desktop/electron/main/change-sets.test.ts#L439), [row-facts:191](../packages/desktop/electron/main/services/row-facts.test.ts#L191) |
| long lists | [list-window:225](../packages/desktop/electron/main/services/list-window.test.ts#L225), [list-kept:297](../packages/desktop/electron/main/services/list-kept.test.ts#L297), [holders-kept:121](../packages/desktop/electron/main/services/holders-kept.test.ts#L121), [unlinked-kept:105](../packages/desktop/electron/main/services/unlinked-kept.test.ts#L105), [list-rows:156](../packages/desktop/electron/main/services/list-rows.test.ts#L156), [days-kept:95](../packages/desktop/electron/main/services/days-kept.test.ts#L95), [file-nodes:83](../packages/desktop/electron/main/services/file-nodes.test.ts#L83) | yes, all seven | [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone |
| filters | [list-filter:273](../packages/desktop/electron/main/services/list-filter.test.ts#L273), [list-filter:346](../packages/desktop/electron/main/services/list-filter.test.ts#L346) | yes | no |
| kept searches | [search-kept:347](../packages/desktop/electron/main/services/search-kept.test.ts#L347), [kept-counts:277](../packages/desktop/electron/main/services/kept-counts.test.ts#L277) | yes | yes, [search-kept:238](../packages/desktop/electron/main/services/search-kept.test.ts#L238), [kept-counts:220](../packages/desktop/electron/main/services/kept-counts.test.ts#L220) |
| the Graph | [graph-kept:308](../packages/desktop/electron/main/services/graph-kept.test.ts#L308) | yes | yes, [graph-kept:271](../packages/desktop/electron/main/services/graph-kept.test.ts#L271) |
| the semantic index | [indexer:416](../packages/desktop/electron/main/semantic/indexer.test.ts#L416), [semantic-documents:212](../packages/desktop/electron/main/services/semantic-documents.test.ts#L212) | yes | yes, [indexer:232](../packages/desktop/electron/main/semantic/indexer.test.ts#L232), [semantic-documents:200](../packages/desktop/electron/main/services/semantic-documents.test.ts#L200) |
| search words | [search-words:117](../packages/desktop/electron/main/db/search-words.test.ts#L117) (60 steps of its own) | no | no |
| row gestures | [outline-edit:627](../packages/desktop/electron/main/services/outline-edit.test.ts#L627) (900 steps), [outline-edit:1188](../packages/desktop/electron/main/services/outline-edit.test.ts#L1188) (500), [outline-edit:1664](../packages/desktop/electron/main/services/outline-edit.test.ts#L1664) | yes, as the moves between gestures; the first two with `tagSettings: false` | no |
| a large write | [write-line:699](../packages/desktop/electron/main/services/write-line.test.ts#L699), [long-write:182](../packages/desktop/electron/main/long-write.test.ts#L182), [tag-deletion:486](../packages/desktop/electron/main/services/tag-deletion.test.ts#L486), [tag-deletion:517](../packages/desktop/electron/main/services/tag-deletion.test.ts#L517) | no | no |
| the document | [document:142](../packages/desktop/electron/main/document/document.test.ts#L142), [document:165](../packages/desktop/electron/main/document/document.test.ts#L165) | yes | yes, [document:195](../packages/desktop/electron/main/document/document.test.ts#L195) |
| devices | [devices:750](../packages/desktop/electron/main/document/devices.test.ts#L750), [devices:775](../packages/desktop/electron/main/document/devices.test.ts#L775), [devices:1003](../packages/desktop/electron/main/document/devices.test.ts#L1003), [devices:1240](../packages/desktop/electron/main/document/devices.test.ts#L1240), [devices:1493](../packages/desktop/electron/main/document/devices.test.ts#L1493) | yes, with `calendar: false`; the last with `trash: false` | no |
| reload | [reload:871](../packages/desktop/electron/main/org-sync/reload.test.ts#L871), [reload:904](../packages/desktop/electron/main/org-sync/reload.test.ts#L904), [reload:1311](../packages/desktop/electron/main/org-sync/reload.test.ts#L1311), [reload:1328](../packages/desktop/electron/main/org-sync/reload.test.ts#L1328), [reload:1759](../packages/desktop/electron/main/org-sync/reload.test.ts#L1759): 27 edits to the files' text, [reload:142](../packages/desktop/electron/main/org-sync/reload.test.ts#L142) | no | no |
| the kept index | [kept-index:192](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L192) (45 fixed cases), [fields-owed:228](../packages/desktop/electron/main/services/fields-owed.test.ts#L228) | no | no |

One more walk stands outside the fourteen areas: [place-pins:259](../packages/desktop/electron/main/services/place-pins.test.ts#L259) holds the Map's pin counts through a walk of writes made straight to the tables.

### The steps of the shared walk

Lines are in [walk](../packages/desktop/test-support/writer-workspace.ts).

| Step | Line | Calls |
| --- | --- | --- |
| walk text | [walk:604](../packages/desktop/test-support/writer-workspace.ts#L604) | `updateBlock` |
| walk link | [walk:605](../packages/desktop/test-support/writer-workspace.ts#L605) | `updateBlock`, a link in the text |
| walk row | [walk:606](../packages/desktop/test-support/writer-workspace.ts#L606) | `createBlock` |
| walk move | [walk:607](../packages/desktop/test-support/writer-workspace.ts#L607) | `movePlacement` |
| walk clone | [walk:608](../packages/desktop/test-support/writer-workspace.ts#L608) | `createPlacement` |
| walk delete | [walk:609](../packages/desktop/test-support/writer-workspace.ts#L609) | `deleteRendering` (left out with `trash: false`) |
| walk restore | [walk:609](../packages/desktop/test-support/writer-workspace.ts#L609) | `restoreBlock` (left out with `trash: false`) |
| walk tag | [walk:610](../packages/desktop/test-support/writer-workspace.ts#L610) | `addTag` |
| walk untag | [walk:611](../packages/desktop/test-support/writer-workspace.ts#L611) | `removeTag` |
| walk note | [walk:612](../packages/desktop/test-support/writer-workspace.ts#L612) | `setBlockNote` |
| walk names | [walk:614](../packages/desktop/test-support/writer-workspace.ts#L614) | `setOtherNames` |
| walk main name | [walk:615](../packages/desktop/test-support/writer-workspace.ts#L615) | `makeMainName` |
| walk task | [walk:620](../packages/desktop/test-support/writer-workspace.ts#L620) | `setTaskState` |
| walk pin | [walk:621](../packages/desktop/test-support/writer-workspace.ts#L621) | `pinBlock` |
| walk day | [walk:622](../packages/desktop/test-support/writer-workspace.ts#L622) | `getOrCreateDate`, `createBlock` |
| walk value | [walk:626](../packages/desktop/test-support/writer-workspace.ts#L626) | `addPropertyValue` |
| walk field name | [walk:632](../packages/desktop/test-support/writer-workspace.ts#L632) | `updatePropertyDefinition` |
| walk colour | [walk:633](../packages/desktop/test-support/writer-workspace.ts#L633) | `setTagColor` |
| walk clippings tag | [walk:634](../packages/desktop/test-support/writer-workspace.ts#L634) | `setClippingsTag` |
| walk child tag | [walk:635](../packages/desktop/test-support/writer-workspace.ts#L635) | `setTagChildTag` |
| walk replace tag | [walk:638](../packages/desktop/test-support/writer-workspace.ts#L638) | `replaceTag` |
| walk hide | [walk:645](../packages/desktop/test-support/writer-workspace.ts#L645) | `hideBlockField` |
| walk show | [walk:646](../packages/desktop/test-support/writer-workspace.ts#L646) | `showBlockField` |
| walk bind | [walk:647](../packages/desktop/test-support/writer-workspace.ts#L647) | `addTagProperty`, `removeTagProperty` |
| walk tag setting | [walk:653](../packages/desktop/test-support/writer-workspace.ts#L653) | `setTagFieldSetting` (left out with `tagSettings: false`) |
| walk code | [walk:663](../packages/desktop/test-support/writer-workspace.ts#L663) | `setBlockKind`, `updateBlock`, `setCodeHeader` |
| walk code back | [walk:669](../packages/desktop/test-support/writer-workspace.ts#L669) | `setBlockKind` |
| walk clip | [walk:678](../packages/desktop/test-support/writer-workspace.ts#L678) | `clipPassage` |
| walk quote back | [walk:683](../packages/desktop/test-support/writer-workspace.ts#L683) | `setBlockKind` |
| walk paste | [walk:691](../packages/desktop/test-support/writer-workspace.ts#L691) | `copyRows`, `pasteRows`, and `deleteRendering` on a cut |
| walk duplicate | [walk:703](../packages/desktop/test-support/writer-workspace.ts#L703) | `duplicateRows` |
| walk undo paste | [walk:712](../packages/desktop/test-support/writer-workspace.ts#L712) | `undoPasteRows`, then `redoPasteRows` |
| walk paste text | [walk:724](../packages/desktop/test-support/writer-workspace.ts#L724) | `pasteRows`, text from outside |

| Case | Line | What it adds to the random steps |
| --- | --- | --- |
| case other names | [walk:157](../packages/desktop/test-support/writer-workspace.ts#L157) | `settleLabels` |
| case clones and pins | [walk:195](../packages/desktop/test-support/writer-workspace.ts#L195) | `unpinBlock` |
| case taken away | [walk:238](../packages/desktop/test-support/writer-workspace.ts#L238) | `convertToClone`, `restoreRemovedRow`, `removePlacement` |
| case tags | [walk:275](../packages/desktop/test-support/writer-workspace.ts#L275) | `renameTag`, `deleteTag`, `setTagExtends` |
| case values | [walk:308](../packages/desktop/test-support/writer-workspace.ts#L308) | `removePropertyValue` |
| case definitions | [walk:327](../packages/desktop/test-support/writer-workspace.ts#L327) | `createPropertyDefinition`, `updateTagPropertyRequired` |
| case search node | [walk:356](../packages/desktop/test-support/writer-workspace.ts#L356) | `setSearchQuery` |
| case view | [walk:366](../packages/desktop/test-support/writer-workspace.ts#L366) | `setBlockView`, `trashBlock`, `deleteForGood` |
| case tag deleted for good | [walk:391](../packages/desktop/test-support/writer-workspace.ts#L391) | `setTagTask` |
| case field takes nodes | [walk:422](../packages/desktop/test-support/writer-workspace.ts#L422) | `createSourceSearch`, `removeValue` |
| case trail | [walk:502](../packages/desktop/test-support/writer-workspace.ts#L502) | `keepTrail`, `restoreLabels`, `replaceTrailPath` |

The other twelve cases run services the random steps run too.

### Table 1.1. The 102 write and upkeep channels against the walks

In the order of [activity-channels.ts](../packages/desktop/electron/main/services/activity-channels.ts). The last column counts the walks that run the channel's service, of the thirteen that run services. The reload's walk edits files, so its column is counted apart.

| # | Channel | Kind | Calls | saves | change sets | long lists | filters | kept searches | the Graph | the semantic index | search words | row gestures | a large write | the document | devices | reload | the kept index | Walks |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `link_unlinked_mention` | write | `linkUnlinkedMention` | no | no | yes: own step, [unlinked-kept:130](../packages/desktop/electron/main/services/unlinked-kept.test.ts#L130) | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 1 |
| 2 | `keep_device_text` | write | `keepOtherDeviceText` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | yes: own case, [devices:297](../packages/desktop/electron/main/document/devices.test.ts#L297) | no | no | 1 |
| 3 | `create_block` | write | `createBlock, then applyChildTags` | yes: walk row | yes: walk row | yes: walk row | yes: walk row | yes: walk row | yes: walk row | yes: walk row | yes: own step, [search-words:125](../packages/desktop/electron/main/db/search-words.test.ts#L125) | yes: walk row | does not apply: outside `LONG` | yes: walk row | yes: walk row | yes: addSibling, addChild | yes: own case, [kept-index:253](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L253) and 6 more | 12 |
| 4 | `update_block` | write | `updateBlock` | yes: walk text | yes: walk text | yes: walk text | yes: walk text | yes: walk text | yes: walk text | yes: walk text | yes: own step, [search-words:127](../packages/desktop/electron/main/db/search-words.test.ts#L127) | yes: walk text | does not apply: outside `LONG` | yes: walk text | yes: walk text | yes: retitle | yes: own case, [kept-index:195](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L195) and 5 more | 12 |
| 5 | `settle_labels` | upkeep | `settleLabels` | yes: case other names | yes: case other names | yes: own steps, [list-kept:337](../packages/desktop/electron/main/services/list-kept.test.ts#L337), [holders-kept:133](../packages/desktop/electron/main/services/holders-kept.test.ts#L133) | no | yes: case other names | yes: case other names | yes: case other names | no | no | does not apply: outside `LONG` | yes: case other names | no | no | no | 7 |
| 6 | `restore_labels` | write | `restoreLabels` | yes: case trail | yes: case trail | yes: case trail, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case trail | yes: case trail | yes: case trail | no | no | does not apply: outside `LONG` | yes: case trail | no | no | no | 7 |
| 7 | `set_other_names` | write | `setOtherNames` | yes: walk names | yes: walk names | yes: walk names | yes: walk names | yes: walk names | yes: walk names | yes: walk names | yes: own step, [search-words:133](../packages/desktop/electron/main/db/search-words.test.ts#L133) | yes: walk names | does not apply: outside `LONG` | yes: walk names | yes: walk names | no | no | 11 |
| 8 | `make_main_name` | write | `makeMainName` | yes: walk main name | yes: walk main name | yes: walk main name | yes: walk main name | yes: walk main name | yes: walk main name | yes: walk main name | no | yes: walk main name | does not apply: outside `LONG` | yes: walk main name | yes: walk main name | no | no | 10 |
| 9 | `restore_names` | write | `restoreNames` | yes: walk main name † | yes: walk main name † | yes: walk main name † | yes: walk main name † | yes: walk main name † | yes: walk main name † | yes: walk main name † | no | yes: walk main name † | does not apply: outside `LONG` | yes: walk main name † | yes: walk main name † | no | no | 10 |
| 10 | `set_block_note` | write | `setBlockNote` | yes: walk note | yes: walk note | yes: walk note | yes: walk note | yes: walk note | yes: walk note | yes: walk note | yes: own step, [search-words:129](../packages/desktop/electron/main/db/search-words.test.ts#L129) | yes: walk note | does not apply: outside `LONG` | yes: walk note | yes: walk note | yes: note | yes: own case, [kept-index:382](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L382) and 1 more | 12 |
| 11 | `set_task_state` | write | `setTaskState` | yes: walk task | yes: walk task | yes: walk task | yes: walk task | yes: walk task | yes: walk task | yes: walk task | no | yes: walk task | does not apply: outside `LONG` | yes: walk task | yes: walk task | yes: task | yes: own case, [kept-index:253](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L253) | 11 |
| 12 | `add_tag` | write | `addTag` | yes: walk tag | yes: walk tag | yes: walk tag | yes: walk tag | yes: walk tag | yes: walk tag | yes: walk tag | no | yes: walk tag | does not apply: outside `LONG` | yes: walk tag | yes: walk tag | yes: tag | yes: own case, [kept-index:253](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L253) and 8 more | 11 |
| 13 | `remove_tag` | write | `removeTag` | yes: walk untag | yes: walk untag | yes: walk untag | yes: walk untag | yes: walk untag | yes: walk untag | yes: walk untag | no | yes: walk untag | does not apply: outside `LONG` | yes: walk untag | yes: walk untag | yes: untag | yes: own case, [kept-index:346](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L346) and 2 more | 11 |
| 14 | `rename_tag` | write | `renameTag` | yes: case tags | yes: case tags | yes: case tags, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case tags | yes: case tags | yes: case tags | no | no | does not apply: outside `LONG` | yes: case tags | yes: own case, [devices:566](../packages/desktop/electron/main/document/devices.test.ts#L566) | yes: renameTag | yes: own step, [fields-owed:228](../packages/desktop/electron/main/services/fields-owed.test.ts#L228) | 9 |
| 15 | `delete_tag` | write | `deleteTag` | yes: case tags | yes: case tags | yes: case tags, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case tags | yes: case tags | yes: case tags | no | no | yes: [write-line:736](../packages/desktop/electron/main/services/write-line.test.ts#L736) | yes: case tags | yes: own cases, [devices:592](../packages/desktop/electron/main/document/devices.test.ts#L592), [devices:1604](../packages/desktop/electron/main/document/devices.test.ts#L1604) | no | yes: own case, [kept-index:641](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L641) and 2 more | 10 |
| 16 | `remove_tag_from_blocks` | write | `removeTagFromBlocks` | no | no | no | no | no | no | no | no | no | yes: [tag-deletion:517](../packages/desktop/electron/main/services/tag-deletion.test.ts#L517), [long-write:371](../packages/desktop/electron/main/long-write.test.ts#L371) | no | no | no | no | 1 |
| 17 | `put_tag_back_on_blocks` | write | `putTagBackOnBlocks` | no | no | no | no | no | no | no | no | no | yes: [tag-deletion:486](../packages/desktop/electron/main/services/tag-deletion.test.ts#L486) | no | no | no | no | 1 |
| 18 | `replace_tag` | write | `replaceTag` | yes: walk replace tag | yes: walk replace tag | yes: walk replace tag | yes: walk replace tag | yes: walk replace tag | yes: walk replace tag | yes: walk replace tag | no | yes: walk replace tag | does not apply: outside `LONG` | yes: walk replace tag | yes: walk replace tag | no | no | 10 |
| 19 | `clear_template_marks` | write | `clearTemplateMarks` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 20 | `restore_template_marks` | write | `restoreTemplateMarks` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 21 | `unbind_typed_field_row` | write | `unbindTypedFieldRow` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 22 | `get_or_create_tag_block` | upkeep | `getOrCreateTagBlock` | yes: walk tag † | yes: walk tag † | yes: walk tag † | yes: walk tag † | yes: walk tag † | yes: walk tag † | yes: walk tag † | no | yes: walk tag † | does not apply: outside `LONG` | yes: walk tag † | yes: walk tag † | no | no | 10 |
| 23 | `set_tag_color` | write | `setTagColor` | yes: walk colour | yes: walk colour | yes: walk colour | yes: walk colour | yes: walk colour | yes: walk colour | yes: walk colour | no | yes: walk colour | does not apply: outside `LONG` | yes: walk colour | yes: walk colour | no | no | 10 |
| 24 | `set_clippings_tag` | write | `setClippingsTag` | yes: walk clippings tag | yes: walk clippings tag | yes: walk clippings tag | yes: walk clippings tag | yes: walk clippings tag | yes: walk clippings tag | yes: walk clippings tag | no | yes: walk clippings tag | does not apply: outside `LONG` | yes: walk clippings tag | yes: walk clippings tag | no | no | 10 |
| 25 | `set_own_tag_role` | write | `setOwnTagRole` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 26 | `set_tag_child_tag` | write | `setTagChildTag` | yes: walk child tag | yes: walk child tag | yes: walk child tag | yes: walk child tag | yes: walk child tag | yes: walk child tag | yes: walk child tag | no | yes: walk child tag | does not apply: outside `LONG` | yes: walk child tag | yes: walk child tag | no | no | 10 |
| 27 | `set_tag_extends` | write | `setTagExtends` | yes: case tags | yes: case tags | yes: case tags, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case tags | yes: case tags | yes: case tags | no | no | does not apply: outside `LONG` | yes: case tags | no | no | yes: own case, [kept-index:623](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L623) | 8 |
| 28 | `set_tag_task` | write | `setTagTask` | yes: case tag deleted for good | yes: case tag deleted for good | yes: case tag deleted for good, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case tag deleted for good | yes: case tag deleted for good | yes: case tag deleted for good | no | no | does not apply: outside `LONG` | yes: case tag deleted for good | yes: own case, [devices:617](../packages/desktop/electron/main/document/devices.test.ts#L617) | no | no | 8 |
| 29 | `undo_tag_task` | write | `undoTagTask` | no | no | no | no | no | no | no | no | no | yes: [write-line:761](../packages/desktop/electron/main/services/write-line.test.ts#L761) | no | no | no | no | 1 |
| 30 | `restore_task_fields` | write | `restoreTaskFields` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 31 | `undo_repeat` | write | `undoRepeat` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 32 | `remove_schema_property` | write | `removeSchemaProperty` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 33 | `add_tag_property` | write | `addTagProperty` | yes: walk bind | yes: walk bind | yes: walk bind | yes: walk bind | yes: walk bind | yes: walk bind | yes: walk bind | no | yes: walk bind | does not apply: outside `LONG` | yes: walk bind | yes: walk bind | yes: bind | yes: own case, [kept-index:456](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L456) and 3 more | 11 |
| 34 | `remove_tag_property` | write | `removeTagProperty` | yes: walk bind | yes: walk bind | yes: walk bind | yes: walk bind | yes: walk bind | yes: walk bind | yes: walk bind | no | yes: walk bind | does not apply: outside `LONG` | yes: walk bind | yes: walk bind | no | yes: own case, [kept-index:594](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L594) | 11 |
| 35 | `update_tag_property_required` | write | `updateTagPropertyRequired` | yes: case definitions | yes: case definitions | yes: case definitions, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case definitions | yes: case definitions | yes: case definitions | no | no | does not apply: outside `LONG` | yes: case definitions | no | no | no | 7 |
| 36 | `reorder_tag_properties` | write | `reorderTagProperties` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 37 | `keep_trail` | write | `keepTrail` | yes: case trail | yes: case trail | yes: case trail, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case trail | yes: case trail | yes: case trail | no | no | does not apply: outside `LONG` | yes: case trail | no | no | yes: own case, [kept-index:697](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L697) | 8 |
| 38 | `replace_trail_path` | write | `replaceTrailPath` | yes: case trail | yes: case trail | yes: case trail, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case trail | yes: case trail | yes: case trail | no | no | does not apply: outside `LONG` | yes: case trail | no | no | yes: own case, [kept-index:697](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L697) | 8 |
| 39 | `add_property_value` | write | `addPropertyValue` | yes: walk value | yes: walk value | yes: walk value | yes: walk value | yes: walk value | yes: walk value | yes: walk value | no | yes: walk value | does not apply: outside `LONG` | yes: walk value | yes: walk value | yes: value, as a drawer line | yes: own case, [kept-index:216](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L216) and 7 more | 11 |
| 40 | `rebind_property_value_ref` | write | `rebindValue` | no | no | yes: own step, [holders-kept:143](../packages/desktop/electron/main/services/holders-kept.test.ts#L143) † | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 1 |
| 41 | `set_date_property_value` | write | `setDatePropertyValue` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | yes: own case, [kept-index:216](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L216) | 1 |
| 42 | `remove_property_value` | write | `removeValue` | yes: case field takes nodes | yes: case field takes nodes | yes: case field takes nodes, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case field takes nodes | yes: case field takes nodes | yes: case field takes nodes | no | yes: own step, [outline-edit:1249](../packages/desktop/electron/main/services/outline-edit.test.ts#L1249) † | does not apply: outside `LONG` | yes: case field takes nodes | no | no | yes: own case, [kept-index:293](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L293) and 1 more | 9 |
| 43 | `restore_removed_value` | write | `restoreRemovedValue` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | yes: own case, [kept-index:293](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L293) | 1 |
| 44 | `hide_block_field` | write | `hideBlockField` | yes: walk hide | yes: walk hide | yes: walk hide | yes: walk hide | yes: walk hide | yes: walk hide | yes: walk hide | no | yes: walk hide | does not apply: outside `LONG` | yes: walk hide | yes: walk hide | no | yes: own case, [kept-index:443](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L443) and 2 more | 11 |
| 45 | `show_block_field` | write | `showBlockField` | yes: walk show | yes: walk show | yes: walk show | yes: walk show | yes: walk show | yes: walk show | yes: walk show | no | yes: walk show | does not apply: outside `LONG` | yes: walk show | yes: walk show | no | no | 10 |
| 46 | `unhide_block_field` | write | `unhideBlockField` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 47 | `reorder_property_values` | write | `reorderPropertyValues` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 48 | `create_property_definition` | write | `createPropertyDefinition` | yes: case definitions | yes: case definitions | yes: case definitions, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case definitions | yes: case definitions | yes: case definitions | no | no | does not apply: outside `LONG` | yes: case definitions | yes: own cases, [devices:405](../packages/desktop/electron/main/document/devices.test.ts#L405), [devices:860](../packages/desktop/electron/main/document/devices.test.ts#L860) | no | yes: own case, [kept-index:266](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L266) and 6 more | 9 |
| 49 | `update_property_definition` | write | `updatePropertyDefinition` | yes: walk field name | yes: walk field name | yes: walk field name | yes: walk field name | yes: walk field name | yes: walk field name | yes: walk field name | no | yes: walk field name | does not apply: outside `LONG` | yes: walk field name | yes: walk field name | yes: renameField, freeTypeOn | yes: own case, [kept-index:266](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L266) | 11 |
| 50 | `set_tag_field_setting` | write | `setTagFieldSetting` | yes: walk tag setting | yes: walk tag setting | yes: walk tag setting | yes: walk tag setting | yes: walk tag setting | yes: walk tag setting | yes: walk tag setting | no | yes: walk tag setting, in the walk at [outline-edit:1671](../packages/desktop/electron/main/services/outline-edit.test.ts#L1671) alone; the other two leave it out (`tagSettings: false`) | does not apply: outside `LONG` | yes: walk tag setting | yes: walk tag setting | no | no | 10 |
| 51 | `fill_field_default` | write | `fillFieldDefault` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 52 | `delete_property_definition` | write | `deletePropertyDefinition` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | yes: own case, [kept-index:456](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L456) and 4 more | 1 |
| 53 | `bind_typed_field_row` | write | `bindTypedFieldRow` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 54 | `promote_adhoc_key` | write | `promoteAdhocKey` | no | no | yes: own case, [holders-kept:251](../packages/desktop/electron/main/services/holders-kept.test.ts#L251) | no | yes: own case, [kept-counts:195](../packages/desktop/electron/main/services/kept-counts.test.ts#L195) | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 2 |
| 55 | `unpromote_adhoc_key` | write | `unpromoteAdhocKey` | no | no | yes: own case, [holders-kept:251](../packages/desktop/electron/main/services/holders-kept.test.ts#L251) | no | yes: own case, [kept-counts:195](../packages/desktop/electron/main/services/kept-counts.test.ts#L195) | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 2 |
| 56 | `add_tag_slot_row` | write | `addTagSlotRow` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | yes: templateRow | no | 0 |
| 57 | `get_or_create_today` | upkeep | `getOrCreateToday` | yes: walk day † | yes: walk day † | yes: walk day † | yes: walk day † | yes: walk day † | yes: walk day † | yes: walk day † | no | yes: walk day † | does not apply: outside `LONG` | yes: walk day † | yes: walk day † | yes: day | no | 10 |
| 58 | `get_or_create_date` | upkeep | `getOrCreateDate` | yes: walk day | yes: walk day | yes: walk day | yes: walk day | yes: walk day | yes: walk day | yes: walk day | no | yes: walk day | does not apply: outside `LONG` | yes: walk day | yes: walk day | yes: day | yes: own case, [kept-index:355](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L355) | 11 |
| 59 | `set_place_quiet` | write | `setPlaceQuiet` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 60 | `apply_connection_ops` | write | `applyStepOps` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 61 | `create_placement` | write | `createPlacement` | yes: walk clone | yes: walk clone | yes: walk clone | yes: walk clone | yes: walk clone | yes: walk clone | yes: walk clone | no | yes: walk clone | does not apply: outside `LONG` | yes: walk clone | yes: walk clone | yes: link, bareLink | yes: own case, [kept-index:346](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L346) and 2 more | 11 |
| 62 | `move_placement` | write | `moveFilling` | yes: walk move † | yes: walk move † | yes: walk move † | yes: walk move † | yes: walk move † | yes: walk move † | yes: walk move † | no | yes: walk move † | does not apply: outside `LONG` | yes: walk move † | yes: walk move † | yes: move | yes: own case, [kept-index:382](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L382) † | 11 |
| 63 | `remove_placement` | write | `removePlacement` | yes: case taken away | yes: case taken away | yes: case taken away, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case taken away | yes: case taken away | yes: case taken away | no | no | does not apply: outside `LONG` | yes: case taken away | no | yes: unlink | no | 7 |
| 64 | `apply_outline_edit` | write | `applyOutlineEdit` | no | no | no | no | no | no | no | no | yes: own, every gesture of [outline-edit:627](../packages/desktop/electron/main/services/outline-edit.test.ts#L627), [outline-edit:1188](../packages/desktop/electron/main/services/outline-edit.test.ts#L1188) and [outline-edit:1664](../packages/desktop/electron/main/services/outline-edit.test.ts#L1664) | yes: [write-line:874](../packages/desktop/electron/main/services/write-line.test.ts#L874), [write-line:169](../packages/desktop/electron/main/services/write-line.test.ts#L169), [long-write:183](../packages/desktop/electron/main/long-write.test.ts#L183) | no | no | yes: an edit for each of its ops but reify, unwrap and copy | no | 2 |
| 65 | `delete_rendering` | write | `deleteRendering` | yes: walk delete | yes: walk delete | yes: walk delete | yes: walk delete | yes: walk delete | yes: walk delete | yes: walk delete | no | yes: walk delete | does not apply: outside `LONG` | yes: walk delete | yes: walk delete, in four walks of five; the walk at [devices:1495](../packages/desktop/electron/main/document/devices.test.ts#L1495) leaves it out (`trash: false`) | yes: trashRow | yes: own case, [kept-index:329](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L329) and 7 more | 11 |
| 66 | `delete_renderings` | write | `deleteRenderings` | no | no | no | no | no | no | no | no | no | yes: [write-line:700](../packages/desktop/electron/main/services/write-line.test.ts#L700) | no | no | yes: trashRow | no | 1 |
| 67 | `dissolve_library_node` | write | `dissolveLibraryNode` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 68 | `undissolve_library_node` | write | `undissolveLibraryNode` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 69 | `paste_rows` | write | `pasteRows` | yes: walk paste | yes: walk paste | yes: walk paste | yes: walk paste | yes: walk paste | yes: walk paste | yes: walk paste | no | yes: walk paste | yes: [write-line:789](../packages/desktop/electron/main/services/write-line.test.ts#L789) | yes: walk paste | yes: walk paste | yes: addSibling, addChild, a row at a time | yes: own case, [kept-index:764](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L764) and 3 more | 12 |
| 70 | `undo_paste_rows` | write | `undoPasteRows` | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | no | yes: walk undo paste | yes: [write-line:810](../packages/desktop/electron/main/services/write-line.test.ts#L810) | yes: walk undo paste | yes: walk undo paste | yes: remove | yes: own case, [kept-index:791](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L791) and 1 more | 12 |
| 71 | `redo_paste_rows` | write | `redoPasteRows` | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | yes: walk undo paste | no | yes: walk undo paste | yes: [write-line:810](../packages/desktop/electron/main/services/write-line.test.ts#L810) | yes: walk undo paste | yes: walk undo paste | yes: addSibling, addChild, a row at a time | no | 11 |
| 72 | `duplicate_rows` | write | `duplicateRows` | yes: walk duplicate | yes: walk duplicate | yes: walk duplicate | yes: walk duplicate | yes: walk duplicate | yes: walk duplicate | yes: walk duplicate | no | yes: walk duplicate | yes: [write-line:856](../packages/desktop/electron/main/services/write-line.test.ts#L856) | yes: walk duplicate | yes: walk duplicate | yes: addSibling, addChild, a row at a time | yes: own case, [kept-index:779](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L779) | 12 |
| 73 | `create_link_target` | write | `createLinkTarget` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 74 | `create_source_search` | write | `createSourceSearch` | yes: case field takes nodes | yes: case field takes nodes | yes: case field takes nodes, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case field takes nodes | yes: case field takes nodes | yes: case field takes nodes | no | no | does not apply: outside `LONG` | yes: case field takes nodes | no | no | yes: own case, [kept-index:266](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L266) | 8 |
| 75 | `convert_to_clone` | write | `convertToClone` | yes: case taken away | yes: case taken away | yes: case taken away, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case taken away | yes: case taken away | yes: case taken away | no | yes: inside `apply_outline_edit`, its unwrap op, [outline-edit:627](../packages/desktop/electron/main/services/outline-edit.test.ts#L627) † | does not apply: outside `LONG` | yes: case taken away | no | no | no | 8 |
| 76 | `reify_placement_to_wrapper` | write | `reifyPlacementToWrapper` | no | no | no | no | no | no | no | no | yes: inside `apply_outline_edit`, its reify op, [outline-edit:627](../packages/desktop/electron/main/services/outline-edit.test.ts#L627) † | does not apply: outside `LONG` | no | no | no | no | 1 |
| 77 | `pin_block` | write | `pinBlock` | yes: walk pin | yes: walk pin | yes: walk pin | yes: walk pin | yes: walk pin | yes: walk pin | yes: walk pin | no | yes: walk pin | does not apply: outside `LONG` | yes: walk pin | yes: walk pin | no | no | 10 |
| 78 | `unpin_block` | write | `unpinBlock` | yes: case clones and pins | yes: case clones and pins | yes: case clones and pins, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case clones and pins | yes: case clones and pins | yes: case clones and pins | no | no | does not apply: outside `LONG` | yes: case clones and pins | no | no | no | 7 |
| 79 | `trash_block` | write | `trashBlock` | yes: case view | yes: case view | yes: own steps, [list-kept:318](../packages/desktop/electron/main/services/list-kept.test.ts#L318), [list-rows:167](../packages/desktop/electron/main/services/list-rows.test.ts#L167), [days-kept:121](../packages/desktop/electron/main/services/days-kept.test.ts#L121), [file-nodes:144](../packages/desktop/electron/main/services/file-nodes.test.ts#L144) | no | yes: case view | yes: case view | yes: case view | yes: own step, [search-words:138](../packages/desktop/electron/main/db/search-words.test.ts#L138) | no | does not apply: outside `LONG` | yes: case view | yes: own cases, [devices:405](../packages/desktop/electron/main/document/devices.test.ts#L405), [devices:910](../packages/desktop/electron/main/document/devices.test.ts#L910) | yes: trashRow | yes: own case, [kept-index:395](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L395) and 8 more | 10 |
| 80 | `restore_block` | write | `bringBack` | yes: walk restore † | yes: walk restore † | yes: walk restore † | yes: walk restore † | yes: walk restore † | yes: walk restore † | yes: walk restore † | no | yes: walk restore † | does not apply: outside `LONG` | yes: walk restore † | yes: walk restore †, in four walks of five; the walk at [devices:1495](../packages/desktop/electron/main/document/devices.test.ts#L1495) leaves it out (`trash: false`) | yes: restoreRow | yes: own case, [kept-index:820](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L820) and 2 more † | 11 |
| 81 | `trash_blocks` | write | `trashBlocks` | no | no | no | no | no | no | no | no | no | yes: [write-line:716](../packages/desktop/electron/main/services/write-line.test.ts#L716) | no | no | yes: trashRow | no | 1 |
| 82 | `restore_blocks` | write | `restoreBlocks` | no | no | no | no | no | no | no | no | no | yes: [write-line:716](../packages/desktop/electron/main/services/write-line.test.ts#L716) | no | no | yes: restoreRow | no | 1 |
| 83 | `take_away_made` | write | `takeAwayMade` | yes: walk undo paste † | yes: walk undo paste † | yes: walk undo paste † | yes: walk undo paste † | yes: walk undo paste † | yes: walk undo paste † | yes: walk undo paste † | no | yes: walk undo paste † | does not apply: outside `LONG` | yes: walk undo paste † | yes: walk undo paste † | yes: remove | no | 10 |
| 84 | `restore_template_declines` | write | `restoreTemplateDeclines` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 85 | `restore_removed_row` | write | `restoreRemovedRow` | yes: case taken away | yes: case taken away | yes: case taken away, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case taken away | yes: case taken away | yes: case taken away | no | no | does not apply: outside `LONG` | yes: case taken away | no | no | no | 7 |
| 86 | `delete_for_good` | write | `deleteForGood` | yes: case view | yes: case view | yes: case view, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case view | yes: case view | yes: case view | no | no | does not apply: outside `LONG` | yes: case view | yes: own cases, [devices:405](../packages/desktop/electron/main/document/devices.test.ts#L405), [devices:910](../packages/desktop/electron/main/document/devices.test.ts#L910), [devices:1435](../packages/desktop/electron/main/document/devices.test.ts#L1435) | yes: forgetRow | yes: own case, [kept-index:395](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L395) and 4 more | 9 |
| 87 | `empty_trash` | write | `emptyTrash` | no | no | yes: own step, [file-nodes:122](../packages/desktop/electron/main/services/file-nodes.test.ts#L122) | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | yes: forgetRow | no | 1 |
| 88 | `save_graph_places` | upkeep | `saveGraphPlaces` | does not apply: no org file holds it | does not apply: [change-sets.ts](../packages/desktop/electron/main/change-sets.ts) watches no table it writes | does not apply: it changes no block and no list | does not apply: it changes no block and no list | does not apply: it changes no block and no list | yes: own step, [graph-kept:375](../packages/desktop/electron/main/services/graph-kept.test.ts#L375) | does not apply: it changes no block and no list | does not apply: writes no row of `blocks` | does not apply: writes no row and no list | does not apply: outside `LONG` | yes: own step, [doc-support:22](../packages/desktop/electron/main/document/test-support.ts#L22) † | yes: own step, [doc-support:22](../packages/desktop/electron/main/document/test-support.ts#L22) † | does not apply: no org file holds it | yes: own case, [kept-index:424](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L424) | 4 |
| 89 | `clear_graph_positions` | upkeep | `clearGraphPositions` | does not apply: no org file holds it | does not apply: [change-sets.ts](../packages/desktop/electron/main/change-sets.ts) watches no table it writes | does not apply: it changes no block and no list | does not apply: it changes no block and no list | does not apply: it changes no block and no list | yes: own step, [graph-kept:361](../packages/desktop/electron/main/services/graph-kept.test.ts#L361) | does not apply: it changes no block and no list | does not apply: writes no row of `blocks` | does not apply: writes no row and no list | does not apply: outside `LONG` | no | no | does not apply: no org file holds it | no | 1 |
| 90 | `set_asset_width` | write | `setAssetWidth` | does not apply: no org file holds it | does not apply: [change-sets.ts](../packages/desktop/electron/main/change-sets.ts) watches no table it writes | does not apply: it changes no block and no list | does not apply: it changes no block and no list | does not apply: it changes no block and no list | does not apply: the Graph's triggers watch no table it writes | does not apply: it changes no block and no list | does not apply: writes no row of `blocks` | does not apply: writes no row and no list | does not apply: outside `LONG` | yes: own step, [doc-support:23](../packages/desktop/electron/main/document/test-support.ts#L23) | yes: own step, [doc-support:23](../packages/desktop/electron/main/document/test-support.ts#L23) | does not apply: no org file holds it | yes: own case, [kept-index:395](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L395) | 3 |
| 91 | `set_block_kind` | write | `setBlockKind` | yes: walk code | yes: walk code | yes: walk code | yes: walk code | yes: walk code | yes: walk code | yes: walk code | no | yes: walk code | does not apply: outside `LONG` | yes: walk code | yes: walk code | no | yes: own case, [kept-index:670](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L670) and 3 more | 11 |
| 92 | `set_code_header` | write | `setCodeHeader` | yes: walk code | yes: walk code | yes: walk code | yes: walk code | yes: walk code | yes: walk code | yes: walk code | no | yes: walk code | does not apply: outside `LONG` | yes: walk code | yes: walk code | no | yes: own case, [kept-index:670](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L670) | 11 |
| 93 | `clip_passage` | write | `clipPassage` | yes: walk clip | yes: walk clip | yes: walk clip | yes: walk clip | yes: walk clip | yes: walk clip | yes: walk clip | no | yes: walk clip | does not apply: outside `LONG` | yes: walk clip | yes: walk clip | no | yes: own case, [kept-index:735](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L735) | 11 |
| 94 | `set_search_query` | write | `setSearchQuery` | yes: case search node | yes: case search node | yes: case search node, in [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94) alone | no | yes: case search node | yes: case search node | yes: case search node | no | no | does not apply: outside `LONG` | yes: case search node | no | no | yes: own case, [kept-index:719](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L719) | 8 |
| 95 | `file_capture` | write | `fileCapture` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 96 | `set_block_view` | write | `setBlockView` | yes: case view | yes: case view | yes: own steps, [list-window:264](../packages/desktop/electron/main/services/list-window.test.ts#L264), [list-kept:370](../packages/desktop/electron/main/services/list-kept.test.ts#L370), [list-rows:172](../packages/desktop/electron/main/services/list-rows.test.ts#L172) | no | yes: case view | yes: case view | yes: case view | no | yes: own step, [outline-edit:770](../packages/desktop/electron/main/services/outline-edit.test.ts#L770) | does not apply: outside `LONG` | yes: case view | no | no | yes: own case, [kept-index:485](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L485) and 2 more | 9 |
| 97 | `set_record_activity` | upkeep | `activity.setRecording` | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | 0 |
| 98 | `history_close` | upkeep | `versions.closeAll` | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | 0 |
| 99 | `history_cut` | upkeep | `cutVersion` | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | does not apply: writes no table of the index | 0 |
| 100 | `history_restore` | write | `restoreVersion` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 101 | `history_undo_restore` | write | `applyRestoreReceipt` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |
| 102 | `history_redo_restore` | write | `applyRestoreReceipt` | no | no | no | no | no | no | no | no | no | does not apply: outside `LONG` | no | no | no | no | 0 |

Notes on the daggers:

- `move_placement` calls `moveFilling` ([field-from-parent.ts:101](../packages/desktop/electron/main/services/field-from-parent.ts#L101)), which wraps `movePlacement` with the fill a row takes from its new parent. The walks call `movePlacement`. The fill runs in [field-from-parent.test.ts](../packages/desktop/electron/main/services/field-from-parent.test.ts) and, through `apply_outline_edit`, in the gestures walk.
- `restore_block` calls `bringBack` ([take-away.ts:368](../packages/desktop/electron/main/services/take-away.ts#L368)), which calls `restoreBlock` when it holds nothing of the row. The walks call `restoreBlock`. Rows an undo took away come back through `bringBack` in walk undo paste's redo ([paste-rows.ts:303](../packages/desktop/electron/main/services/paste-rows.ts#L303)).
- `get_or_create_tag_block`: `addTag` makes a new tag's block with the same `findOrCreateTagBlock` ([blocks.ts:459](../packages/desktop/electron/main/services/blocks.ts#L459)).
- `get_or_create_today` is `getOrCreateDate` on today's date ([blocks.ts:3920](../packages/desktop/electron/main/services/blocks.ts#L3920)). Case trail calls it itself, through `keepTrail` ([trail-keep.ts:55](../packages/desktop/electron/main/services/trail-keep.ts#L55)).
- `restore_names`: `makeMainName` ends in `restoreNames` ([other-names.ts:90](../packages/desktop/electron/main/services/other-names.ts#L90)).
- `take_away_made`: `undoPasteRows` takes the rows a paste made away with `takeAwayMade` ([paste-rows.ts:276](../packages/desktop/electron/main/services/paste-rows.ts#L276)).
- `rebind_property_value_ref` calls `rebindValue` ([value-removal.ts:70](../packages/desktop/electron/main/services/value-removal.ts#L70)). The kept holders' walk calls the inner `rebindPropertyValueRef`. The branch of `rebindValue` that brings a node back from the Trash runs in [value-rebind.test.ts](../packages/desktop/electron/main/services/value-rebind.test.ts) alone.
- `reify_placement_to_wrapper` and `convert_to_clone`, in row gestures: an outline edit's reify and unwrap ops call them ([outline-edit.ts:175](../packages/desktop/electron/main/services/outline-edit.ts#L175)), and the walk counts both.
- `remove_property_value`, in row gestures: the step calls the inner `removePropertyValue`.
- `save_graph_places`, in the document and devices: the step calls `writeGraphPositions` ([graph.ts:444](../packages/desktop/electron/main/services/graph.ts#L444)), which `saveGraphPlaces` calls for the places a person set ([graph-place-saves.ts:63](../packages/desktop/electron/main/services/graph-place-saves.ts#L63)).
- `create_block` runs `applyChildTags` after `createBlock` ([registry.ts:99](../packages/desktop/electron/main/ipc/registry.ts#L99)). The walks call `createBlock`. The child tags run in [tag-children.test.ts](../packages/desktop/electron/main/services/tag-children.test.ts) and, through `apply_outline_edit`, in the gestures walk.

How many of the thirteen walks that run services hold a channel:

| Walks that hold it | Channels |
| --- | --- |
| none | 23 |
| 1 to 2 | 18 |
| 3 to 6 | 2 |
| 7 to 10 | 32 |
| 11 to 13 | 24 |
| does not apply to any | 3 |

How many of the 102 channels each walk holds:

| Walk | yes | no | does not apply |
| --- | --- | --- | --- |
| saves | 56 | 40 | 6 |
| change sets | 56 | 40 | 6 |
| long lists | 61 | 35 | 6 |
| filters | 36 | 60 | 6 |
| kept searches | 58 | 38 | 6 |
| the Graph | 58 | 40 | 4 |
| the semantic index | 56 | 40 | 6 |
| search words | 5 | 91 | 6 |
| row gestures | 41 | 55 | 6 |
| a large write | 12 | 0 | 90 |
| the document | 58 | 41 | 3 |
| devices | 45 | 54 | 3 |
| reload | 30 | 66 | 6 |
| the kept index | 39 | 60 | 3 |

### Table 1.2. The write paths outside the channels

History's Restore is three channels, rows 100 to 102 above. The paths below reach the index with no channel of the registry: through the session, through an app-level call in [index.ts](../packages/desktop/electron/main/ipc/index.ts), or from a script.

| # | Write path | saves | change sets | long lists | filters | kept searches | the Graph | the semantic index | search words | row gestures | a large write | the document | devices | reload | the kept index |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | A reload of files changed outside Aleph ([reload.ts](../packages/desktop/electron/main/org-sync/reload.ts)) | no | no | yes: own case, [list-kept:262](../packages/desktop/electron/main/services/list-kept.test.ts#L262); the list counts after every reload, [reload:567](../packages/desktop/electron/main/org-sync/reload.test.ts#L567) | yes: own case, [list-filter:218](../packages/desktop/electron/main/services/list-filter.test.ts#L218) | yes: own cases, [search-kept:335](../packages/desktop/electron/main/services/search-kept.test.ts#L335), [kept-counts:231](../packages/desktop/electron/main/services/kept-counts.test.ts#L231) | yes: own case, [graph-kept:296](../packages/desktop/electron/main/services/graph-kept.test.ts#L296) | no | yes: three searches read after every reload, [org-support:266](../packages/desktop/electron/main/org-sync/test-support.ts#L266) | does not apply: no gesture of a window | yes: one reload in ten runs through its plan's steps, [reload:564](../packages/desktop/electron/main/org-sync/reload.test.ts#L564); the line held for its turns, [write-line:390](../packages/desktop/electron/main/services/write-line.test.ts#L390) | no | no | yes: the walk itself, [reload:871](../packages/desktop/electron/main/org-sync/reload.test.ts#L871) | yes: the walk compares the reloaded index with a fresh load by `graphOf`, [reload:571](../packages/desktop/electron/main/org-sync/reload.test.ts#L571) |
| O2 | Another device's changes: a take, its repairs and its landing ([applier.ts](../packages/desktop/electron/main/document/applier.ts)) | no | no | yes: the list counts after every crossing, [devices:202](../packages/desktop/electron/main/document/devices.test.ts#L202) | no | no | no | no | no | does not apply: no gesture of a window | does not apply: a take lands by its own steps, held at [devices:1240](../packages/desktop/electron/main/document/devices.test.ts#L1240) and [devices:1574](../packages/desktop/electron/main/document/devices.test.ts#L1574) | yes: both documents compared after every crossing, [devices:200](../packages/desktop/electron/main/document/devices.test.ts#L200) | yes: the walk itself, [devices:775](../packages/desktop/electron/main/document/devices.test.ts#L775) | no | no |
| O3 | Captures: the phone's ([phone-captures.ts:266](../packages/desktop/electron/main/phone-captures.ts#L266)) and quick capture's, both through `fileCapture` | no | no | no | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | no | no | no | no |
| O4 | The connection: a tool call from the MCP or the API ([connection-tools.ts:564](../packages/desktop/electron/main/services/connection-tools.ts#L564), `applyOp` in [workspace-ops.ts:149](../packages/desktop/electron/main/services/workspace-ops.ts#L149)) | no | no | no | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | no | no | no | no |
| O5 | Writing from outside: [backlog.ts](../packages/desktop/scripts/backlog.ts) runs the same `applyOp` on an index of its own and writes the files, which Aleph then reloads (O1) | no | no | no | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | no | no | no | no |
| O6 | Keep page: `aleph:keep_page` makes the page's node ([keep-page.ts:93](../packages/desktop/electron/main/services/keep-page.ts#L93)) | no | no | no | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | no | no | no | no |
| O7 | Places: `aleph:name_place_here`, `aleph:add_world_place`, and the stamp of where a row was made ([places.ts:344](../packages/desktop/electron/main/services/places.ts#L344)) | no | yes: own case, [row-facts:249](../packages/desktop/electron/main/services/row-facts.test.ts#L249), the stamp alone | no | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | no | no | no | no |
| O8 | A file renamed: `aleph:rename_asset` relinks every mention ([asset-links.ts:59](../packages/desktop/electron/main/services/asset-links.ts#L59)) | no | no | yes: own step, [file-nodes:147](../packages/desktop/electron/main/services/file-nodes.test.ts#L147) | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | no | no | no | no |
| O9 | Workspace settings: `aleph:set_workspace_settings`, kept as rows of the index | does not apply: no org file holds them | no | no | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | yes: own step, [doc-support:25](../packages/desktop/electron/main/document/test-support.ts#L25), straight to the index's rows | yes: the same step, in the walks at [devices:750](../packages/desktop/electron/main/document/devices.test.ts#L750), [devices:775](../packages/desktop/electron/main/document/devices.test.ts#L775) and [devices:1003](../packages/desktop/electron/main/document/devices.test.ts#L1003) | does not apply: no org file holds them | no |
| O10 | A large write cancelled or refused: `aleph:long-write-cancel` and the rollback | no | yes: own case, [change-sets:457](../packages/desktop/electron/main/change-sets.test.ts#L457) | no | no | no | no | no | no | does not apply: no gesture of a window | yes: [write-line:255](../packages/desktop/electron/main/services/write-line.test.ts#L255), [write-line:280](../packages/desktop/electron/main/services/write-line.test.ts#L280), [long-write:528](../packages/desktop/electron/main/long-write.test.ts#L528) | no | no | no | no |
| O11 | A load of the files, and a rebuild ([load.ts](../packages/desktop/electron/main/org-sync/load.ts), [rebuild-behind.ts](../packages/desktop/electron/main/rebuild-behind.ts)) | no | no | yes: [list-rows:89](../packages/desktop/electron/main/services/list-rows.test.ts#L89) and the end of [list-rows:156](../packages/desktop/electron/main/services/list-rows.test.ts#L156); [file-nodes:83](../packages/desktop/electron/main/services/file-nodes.test.ts#L83) | no | yes: [kept-counts:183](../packages/desktop/electron/main/services/kept-counts.test.ts#L183) and the end of [kept-counts:277](../packages/desktop/electron/main/services/kept-counts.test.ts#L277) | no | no | yes: [search-words:109](../packages/desktop/electron/main/db/search-words.test.ts#L109) | does not apply: no gesture of a window | does not apply: outside `LONG` | yes: [document:165](../packages/desktop/electron/main/document/document.test.ts#L165) | no | yes: every comparison loads the edited files afresh, [reload:571](../packages/desktop/electron/main/org-sync/reload.test.ts#L571) | yes: every case builds a fresh index from the files, [kept-index:192](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L192) |
| O12 | The settles at an open: the fields owed, the trash's held rows ([open-settle.ts](../packages/desktop/electron/main/open-settle.ts)) | no | no | no | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | no | no | no | yes: [fields-owed:228](../packages/desktop/electron/main/services/fields-owed.test.ts#L228), [kept-index:650](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L650) |
| O13 | A rename's catch-up: the label steps, which write the files and the list of nodes behind ([org-writer.ts](../packages/desktop/electron/main/org-sync/org-writer.ts)) | yes: the walk's check steps the catch-up, [org-writer:327](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L327); [step-pages:689](../packages/desktop/electron/main/org-sync/step-pages.test.ts#L689) | no | no | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | no | no | no | no |
| O14 | The upkeep a merge needs ([merge-upkeep.ts](../packages/desktop/electron/main/document/merge-upkeep.ts)) | no | no | no | no | no | no | no | no | does not apply: no gesture of a window | does not apply: outside `LONG` | no | yes: own cases, [devices:467](../packages/desktop/electron/main/document/devices.test.ts#L467) to [devices:701](../packages/desktop/electron/main/document/devices.test.ts#L701) | no | no |
| O15 | A tag's Template copied to the rows that carry the tag ([blocks.ts:309](../packages/desktop/electron/main/services/blocks.ts#L309)) | no | no | no | no | no | no | no | no | yes: own, the walk at [outline-edit:627](../packages/desktop/electron/main/services/outline-edit.test.ts#L627) gives a tag a Template of two rows and counts the rows it seeds | does not apply: outside `LONG` | no | yes: own cases, [devices:472](../packages/desktop/electron/main/document/devices.test.ts#L472), [devices:491](../packages/desktop/electron/main/document/devices.test.ts#L491) | yes: templateRow | yes: own cases, [kept-index:857](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L857), [kept-index:917](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L917), [kept-index:935](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L935) |

### Against the plan's rough count

| The plan said, of the 102 | Step 1 found |
| --- | --- |
| 50 call a service the shared walk names | 52 do, and 4 more are reached inside a step (`restore_names`, `get_or_create_tag_block`, `get_or_create_today`, `take_away_made`) |
| 10 more are named in a file that holds a walk | 20 have a step or a fixed case of a walk test's own |
| 34 are only in ordinary unit tests | 19 |
| 4 are in no main-process unit test | 4, the same ones: `clear_template_marks`, `restore_template_marks`, `set_own_tag_role`, `remove_schema_property` |
| 4 its script could not read | `move_placement` is walked as `movePlacement`; `set_record_activity`, `history_close` and `history_cut` write no table of the index |

### Findings

The question is one of the plan's six: relevance, power, redundancy, history, coverage, health. Every evidence command runs from the repository's root.

| Id | File and line | Question | What is wrong | Evidence | What holds the behaviour now | Confidence | State |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | [connection-tools.ts:564](../packages/desktop/electron/main/services/connection-tools.ts#L564), [workspace-ops.ts:149](../packages/desktop/electron/main/services/workspace-ops.ts#L149) | coverage | `apply_connection_ops` and every tool call of the connection are in no walk (O4). A step runs several ops in one transaction, as the app that made it. Each op goes through `applyOp`, which no walk calls. | `grep -rln -e "applyStepOps(" -e "applyOp(" packages/desktop/electron packages/desktop/test-support` | [connection-tools.test.ts](../packages/desktop/electron/main/services/connection-tools.test.ts), [workspace-ops.test.ts](../packages/desktop/electron/main/services/workspace-ops.test.ts): fixed cases | high | open |
| W2 | [restore.ts:190](../packages/desktop/electron/main/history/restore.ts#L190), [restore.ts:378](../packages/desktop/electron/main/history/restore.ts#L378) | coverage | `history_restore`, `history_undo_restore` and `history_redo_restore` are in no walk. A Restore rewrites a node and its rows in one call. | `grep -rln -e "restoreVersion(" -e "applyRestoreReceipt(" packages/desktop/electron` | [restore.test.ts](../packages/desktop/electron/main/history/restore.test.ts): fixed cases | high | open |
| W3 | [quick-capture.ts:45](../packages/desktop/electron/main/services/quick-capture.ts#L45), [phone-captures.ts:266](../packages/desktop/electron/main/phone-captures.ts#L266) | coverage | `file_capture` and the phone's captures are in no walk (O3). | `grep -rln "fileCapture(" packages/desktop/electron` | [quick-capture.test.ts](../packages/desktop/electron/main/services/quick-capture.test.ts), [origin.test.ts](../packages/desktop/electron/main/services/origin.test.ts), [phone-captures.test.ts](../packages/desktop/electron/main/phone-captures.test.ts) | high | open |
| W4 | [library-dissolve.ts:138](../packages/desktop/electron/main/services/library-dissolve.ts#L138), [library-dissolve.ts:217](../packages/desktop/electron/main/services/library-dissolve.ts#L217), [blocks.ts:2102](../packages/desktop/electron/main/services/blocks.ts#L2102) | coverage | `dissolve_library_node`, `undissolve_library_node` and `create_link_target` are in no walk. | `grep -rln -e "dissolveLibraryNode(" -e "createLinkTarget(" packages/desktop/electron` | [library-filing.test.ts](../packages/desktop/electron/main/services/library-filing.test.ts), [library-home.test.ts](../packages/desktop/electron/main/services/library-home.test.ts), [trash-view.test.ts](../packages/desktop/electron/main/services/trash-view.test.ts) | high | open |
| W5 | [blocks.ts:3555](../packages/desktop/electron/main/services/blocks.ts#L3555), [blocks.ts:3761](../packages/desktop/electron/main/services/blocks.ts#L3761), [tag-containers.ts:72](../packages/desktop/electron/main/services/tag-containers.ts#L72), [blocks.ts:2575](../packages/desktop/electron/main/services/blocks.ts#L2575), [blocks.ts:3125](../packages/desktop/electron/main/services/blocks.ts#L3125), [field-defaults.ts:153](../packages/desktop/electron/main/services/field-defaults.ts#L153), [blocks.ts:3067](../packages/desktop/electron/main/services/blocks.ts#L3067) | coverage | Seven configuration channels are in no walk: `bind_typed_field_row`, `unbind_typed_field_row`, `add_tag_slot_row`, `reorder_tag_properties`, `reorder_property_values`, `fill_field_default`, `unhide_block_field`. No walked service calls any of them. | `grep -rn "[^a-zA-Z.]fillFieldDefault(" packages/desktop/electron/main --include="*.ts"` and the same for each | [fields-are-schema.test.ts](../packages/desktop/electron/main/org-sync/fields-are-schema.test.ts), [field-candidates.test.ts](../packages/desktop/electron/main/org-sync/field-candidates.test.ts), [tag-authoring.test.ts](../packages/desktop/electron/main/org-sync/tag-authoring.test.ts), [tag-fields.test.ts](../packages/desktop/electron/main/services/tag-fields.test.ts), [blocks.test.ts](../packages/desktop/electron/main/services/blocks.test.ts), [field-defaults.test.ts](../packages/desktop/electron/main/services/field-defaults.test.ts) | high | open |
| W6 | [tag-tasks.ts:546](../packages/desktop/electron/main/services/tag-tasks.ts#L546), [task-repeat.ts:65](../packages/desktop/electron/main/services/task-repeat.ts#L65), [template-declines.ts:162](../packages/desktop/electron/main/services/template-declines.ts#L162), [tag-replace.ts:219](../packages/desktop/electron/main/services/tag-replace.ts#L219), [tag-replace.ts:235](../packages/desktop/electron/main/services/tag-replace.ts#L235), [own-roles.ts:52](../packages/desktop/electron/main/services/own-roles.ts#L52) | coverage | Six channels an undo or a redo calls are in no walk: `restore_task_fields`, `undo_repeat`, `restore_template_declines`, `clear_template_marks`, `restore_template_marks`, `set_own_tag_role`. No unit test names the service of the last three. `replaceTag` and `deleteForGood` call two of them inside, on a workspace with Template copies or a tag with a role, and the walk's workspace holds neither. | `grep -rln -e "clearTemplateMarks(" -e "restoreTemplateMarks(" -e "setOwnTagRole(" packages/desktop/electron --include="*.test.ts"` prints nothing | the first three by [tag-tasks.test.ts](../packages/desktop/electron/main/services/tag-tasks.test.ts), [task-repeat.test.ts](../packages/desktop/electron/main/org-sync/task-repeat.test.ts), [template-declines.test.ts](../packages/desktop/electron/main/services/template-declines.test.ts) and [tag-deletion.test.ts](../packages/desktop/electron/main/services/tag-deletion.test.ts); the role by [places.test.ts](../packages/desktop/electron/main/services/places.test.ts), through `replaceTag`; the two calls on template marks by no unit test. The specs are step 9's to read | high | open |
| W7 | [places.ts:316](../packages/desktop/electron/main/services/places.ts#L316) | coverage | `set_place_quiet` is in no walk. It writes the place's row, which the file holds as `:QUIET:`. | `grep -rln "setPlaceQuiet(" packages/desktop/electron` | [places.test.ts](../packages/desktop/electron/main/services/places.test.ts) | high | open |
| W8 | [blocks.ts:2516](../packages/desktop/electron/main/services/blocks.ts#L2516) | relevance | `remove_schema_property` is in no walk and no test, and nothing in the window calls it: its wrapper in [ipc.ts](../packages/desktop/src/lib/ipc.ts#L1466) is passed through the two data services and stops there. | `grep -rn "removeSchemaProperty" packages/desktop/src packages/desktop/e2e packages/desktop/electron` | nothing; `remove_tag_property` is the call the window makes | high | open, for the cleanup (section 12) |
| W9 | [keep-page.ts:93](../packages/desktop/electron/main/services/keep-page.ts#L93), [places.ts:265](../packages/desktop/electron/main/services/places.ts#L265), [places.ts:300](../packages/desktop/electron/main/services/places.ts#L300), [backlog.ts](../packages/desktop/scripts/backlog.ts) | coverage | Three paths outside the channels are in no walk: Keep page, the two calls that make a place, and the script that writes from outside (O5 to O7). The stamp of where a row was made has one fixed case in the change sets' area. | `grep -rln -e "makeKeptPage(" -e "namePlaceHere(" -e "addWorldPlace(" packages/desktop/electron` | [keep-page.test.ts](../packages/desktop/electron/main/services/keep-page.test.ts), [places.test.ts](../packages/desktop/electron/main/services/places.test.ts), [world-places.test.ts](../packages/desktop/electron/main/services/world-places.test.ts), [place-pins.test.ts](../packages/desktop/electron/main/services/place-pins.test.ts), [workspace-ops.test.ts](../packages/desktop/electron/main/services/workspace-ops.test.ts) | high | open |
| W10 | [walk:94](../packages/desktop/test-support/writer-workspace.ts#L94), [blocks.ts:309](../packages/desktop/electron/main/services/blocks.ts#L309) | coverage | The shared walk's workspace holds no tag Template, and no step makes a Template row. The copies a Template gives every row that carries its tag are held by three of the thirteen walks that run services, by fixed cases in two of them, and by one edit of the reload's (O15). | `grep -c -i template packages/desktop/test-support/writer-workspace.ts` prints 0 | [outline-edit:627](../packages/desktop/electron/main/services/outline-edit.test.ts#L627), [devices:472](../packages/desktop/electron/main/document/devices.test.ts#L472), [kept-index:857](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L857), [template-declines.test.ts](../packages/desktop/electron/main/services/template-declines.test.ts), [tag-inheritance.test.ts](../packages/desktop/electron/main/services/tag-inheritance.test.ts) | high | open |
| W11 | [outline-edit.ts:26](../packages/desktop/electron/main/services/outline-edit.ts#L26), [registry.ts:273](../packages/desktop/electron/main/ipc/registry.ts#L273) | coverage | `apply_outline_edit`, the one call that carries a row gesture made at the key, is run by 2 of the 13 walks that run services: its own and the large write's. The saves, change sets, kept lists, filters, kept searches, Graph, semantic index, document, devices and kept index are never compared after an edit of several ops in one transaction. Its fill on a move, its child tags, its copy op and its take-away run nowhere else in a walk. | `grep -rln -e "applyOutlineEdit(" -e "outlineEditSteps(" packages/desktop/electron --include="*.test.ts"` | [outline-edit:627](../packages/desktop/electron/main/services/outline-edit.test.ts#L627) compares every list and the list counts; [field-from-parent.test.ts](../packages/desktop/electron/main/services/field-from-parent.test.ts), [take-away.test.ts](../packages/desktop/electron/main/services/take-away.test.ts), [save-away.test.ts](../packages/desktop/electron/main/save-away.test.ts) | high | open |
| W12 | [field-from-parent.ts:101](../packages/desktop/electron/main/services/field-from-parent.ts#L101), [value-removal.ts:70](../packages/desktop/electron/main/services/value-removal.ts#L70), [registry.ts:99](../packages/desktop/electron/main/ipc/registry.ts#L99) | coverage | Three channels are walked as the service inside them: `move_placement` without its fill, `rebind_property_value_ref` without the branch that brings a node back from the Trash, `create_block` without the child tags it gives after. | `grep -rln -e "moveFilling(" -e "rebindValue(" -e "applyChildTags(" packages/desktop/electron --include="*.test.ts"` | [field-from-parent.test.ts](../packages/desktop/electron/main/services/field-from-parent.test.ts), [value-rebind.test.ts](../packages/desktop/electron/main/services/value-rebind.test.ts), [tag-children.test.ts](../packages/desktop/electron/main/services/tag-children.test.ts) | high | open |
| W13 | [kept-index:192](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L192) | coverage | The kept index has no random walk and runs none of the cases. Its column holds 39 channels of 102: 38 in 45 fixed cases, and one in the walk of the fields owed. 22 channels the shared walk runs are absent: `settle_labels`, `restore_labels`, `set_other_names`, `make_main_name`, `restore_names`, `replace_tag`, `get_or_create_tag_block`, `set_tag_color`, `set_clippings_tag`, `set_tag_child_tag`, `set_tag_task`, `update_tag_property_required`, `show_block_field`, `set_tag_field_setting`, `get_or_create_today`, `remove_placement`, `redo_paste_rows`, `convert_to_clone`, `pin_block`, `unpin_block`, `take_away_made`, `restore_removed_row`. The nearest walk compares a load of the saved files with the index in the document's form, every fiftieth step ([document:165](../packages/desktop/electron/main/document/document.test.ts#L165)). | `grep -c -e "walkOps(" -e "SCENARIOS" packages/desktop/electron/main/org-sync/kept-index.test.ts` prints 0 | [kept-index:192](../packages/desktop/electron/main/org-sync/kept-index.test.ts#L192) for the channels it has; [document:165](../packages/desktop/electron/main/document/document.test.ts#L165); the load at the end of [list-rows:156](../packages/desktop/electron/main/services/list-rows.test.ts#L156) and [kept-counts:277](../packages/desktop/electron/main/services/kept-counts.test.ts#L277) | high | open |
| W14 | [devices:750](../packages/desktop/electron/main/document/devices.test.ts#L750) | coverage | The devices' walks run none of the cases. 14 channels the cases hold have no step that crosses two devices: `settle_labels`, `restore_labels`, `set_tag_extends`, `update_tag_property_required`, `keep_trail`, `replace_trail_path`, `remove_property_value`, `remove_placement`, `create_source_search`, `convert_to_clone`, `unpin_block`, `restore_removed_row`, `set_search_query`, `set_block_view`. `clear_graph_positions` crosses in none either. | `grep -c "SCENARIOS" packages/desktop/electron/main/document/devices.test.ts` prints 0 | [document:195](../packages/desktop/electron/main/document/document.test.ts#L195) holds each to the document on one device | high | open |
| W15 | [devices:1495](../packages/desktop/electron/main/document/devices.test.ts#L1495), [walk:556](../packages/desktop/test-support/writer-workspace.ts#L556) | coverage | The walk with writes while a take lands runs with `trash: false` since 2026-11-27: a row deleted, a row restored and a cut are left out of it. Its comment says until a trashed row's value line reads alike in the index and in the document. | `grep -n "trash: false" packages/desktop/electron/main/document/devices.test.ts` | the four other walks, from [devices:750](../packages/desktop/electron/main/document/devices.test.ts#L750), run those steps, with no write during a landing; backlog item 108 is open for the cause | high | open, waits on item 108 |
| W16 | [list-filter:273](../packages/desktop/electron/main/services/list-filter.test.ts#L273) | coverage | The filters' walks run none of the cases: 20 channels have no step under a filter, among them a tag renamed, deleted or given another to extend, a search node's query, a view, Delete for good. | `grep -c "SCENARIOS" packages/desktop/electron/main/services/list-filter.test.ts` prints 0 | [change-sets:439](../packages/desktop/electron/main/change-sets.test.ts#L439) holds the change sets a filter takes | high | open |
| W17 | [list-kept:297](../packages/desktop/electron/main/services/list-kept.test.ts#L297), [list-window:225](../packages/desktop/electron/main/services/list-window.test.ts#L225), [holders-kept:121](../packages/desktop/electron/main/services/holders-kept.test.ts#L121), [unlinked-kept:105](../packages/desktop/electron/main/services/unlinked-kept.test.ts#L105), [days-kept:95](../packages/desktop/electron/main/services/days-kept.test.ts#L95), [file-nodes:83](../packages/desktop/electron/main/services/file-nodes.test.ts#L83) | coverage | Six of the seven long-list tests run none of the cases. The test of the list counts runs them. | `grep -l "SCENARIOS" packages/desktop/electron/main/services/list-*.test.ts packages/desktop/electron/main/services/*-kept.test.ts` | [list-rows:94](../packages/desktop/electron/main/services/list-rows.test.ts#L94); the own steps named in Table 1.1 | high | open |
| W18 | [search-words:117](../packages/desktop/electron/main/db/search-words.test.ts#L117), [search-words.ts:62](../packages/desktop/electron/main/db/search-words.ts#L62) | coverage | The search words' walk is 60 steps of five writes and a bulk copy. Three triggers on `blocks` feed the index: an insert, a delete, and an update of the text, kind, other names or note. No step deletes a block or changes its kind, and no step restores one from the Trash. | `sed -n 117,160p packages/desktop/electron/main/db/search-words.test.ts` | three searches compared by `graphOf` in the reload's walk and the kept index's cases ([org-support:266](../packages/desktop/electron/main/org-sync/test-support.ts#L266)); the search tests are step 6's to read | medium | open |
| W19 | [reload:142](../packages/desktop/electron/main/org-sync/reload.test.ts#L142), [serialize.ts](../packages/org/src/serialize.ts#L261) | coverage | The reload's 27 edits change no drawer key but a value's line, `:TYPE:` and `:MULTI:`. A tag's colour, Extends, child tag and task setting, a view, a search node's query, a kind, other names, hidden fields and a trail's ends changed outside Aleph are no step of it. Seven keys the serializer writes are nowhere in the corpus the walk starts from: `:REQUIRED:`, `:LAST_REPEAT:`, `:SET_BY:`, `:SUGGEST:`, `:DEFAULT:`, `:INVERSE:`, `:PART_OF:`. | the keys `grep -ohE ":[A-Z][A-Z_]+:" packages/org/src/serialize.ts` prints, less the keys `grep -rhoE "^:[A-Z_]+:" packages/desktop/electron/main/org-sync/corpus/` prints | unit tests that name each key; the load and reload tests are step 6's to read | high | open |
| W20 | [change-sets:446](../packages/desktop/electron/main/change-sets.test.ts#L446) | coverage | No walk holds a reload's change sets to what a window shows. The change sets' test writes one day's heading by SQL as a reload would. Five kept views hold one reload in slices of one shape: 40 rows changed and 12 made under one list. | `grep -rln -e "reloadInSlices(" -e "reloadByHeading(" -e "planReload(" packages/desktop/electron --include="*.test.ts"` | [list-kept:262](../packages/desktop/electron/main/services/list-kept.test.ts#L262), [list-filter:218](../packages/desktop/electron/main/services/list-filter.test.ts#L218), [search-kept:335](../packages/desktop/electron/main/services/search-kept.test.ts#L335), [kept-counts:231](../packages/desktop/electron/main/services/kept-counts.test.ts#L231), [graph-kept:296](../packages/desktop/electron/main/services/graph-kept.test.ts#L296) | medium | open |
| W21 | [devices:199](../packages/desktop/electron/main/document/devices.test.ts#L199) | coverage | After a take, the devices' walks compare the two documents, the two indexes and the list counts. No walk compares the files the writer saves, the change sets, a kept search, a filter, the Graph or the semantic index after a take. | `grep -n -e "OrgWriter" -e "ChangeSets" -e "graphOf" packages/desktop/electron/main/document/devices.test.ts` prints nothing | [writer-role.test.ts](../packages/desktop/electron/main/writer-role.test.ts) at the session's level, for step 6 to read; backlog item 55 is open for the files after a merge | medium | open |
| W22 | [outline-edit:1666](../packages/desktop/electron/main/services/outline-edit.test.ts#L1666) | health | The configuration walk's comment says seed `0xc10c` finds a difference in the lists after a refused move, at the commit before as well. The walk runs on `0xc10e`. | `sed -n 1664,1671p packages/desktop/electron/main/services/outline-edit.test.ts` | backlog item 155 is open for the difference | high | open, waits on item 155 |
| W23 | [engine.md](engine.md), [tag-deletion:486](../packages/desktop/electron/main/services/tag-deletion.test.ts#L486), [tag-deletion:517](../packages/desktop/electron/main/services/tag-deletion.test.ts#L517) | history | The engine's rule for a large write says [write-line](../packages/desktop/electron/main/services/write-line.test.ts) holds each service's steps to its call in one go. Two of the twelve, `put_tag_back_on_blocks` and `remove_tag_from_blocks`, are held that way in [tag-deletion](../packages/desktop/electron/main/services/tag-deletion.test.ts). | `grep -n -e "putTagBackSteps" -e "removeTagFromBlocksSteps" packages/desktop/electron/main/services/*.test.ts` | [tag-deletion:486](../packages/desktop/electron/main/services/tag-deletion.test.ts#L486), [tag-deletion:517](../packages/desktop/electron/main/services/tag-deletion.test.ts#L517) | high | open: a line of the doc |
| W24 | [search-kept:238](../packages/desktop/electron/main/services/search-kept.test.ts#L238), [graph-kept:271](../packages/desktop/electron/main/services/graph-kept.test.ts#L271), [indexer:232](../packages/desktop/electron/main/semantic/indexer.test.ts#L232) | power | Three walks run each case to its end and compare once. A step that leaves the kept state wrong passes when a later step of the case repairs it. The other tests that run the cases compare after every step. | `sed -n 238,246p packages/desktop/electron/main/services/search-kept.test.ts` | the random walks of the same tests compare along the way: after every step at [search-kept:347](../packages/desktop/electron/main/services/search-kept.test.ts#L347) and [graph-kept:308](../packages/desktop/electron/main/services/graph-kept.test.ts#L308), after four steps in ten at [indexer:416](../packages/desktop/electron/main/semantic/indexer.test.ts#L416) | medium | open |
| W25 | [document:156](../packages/desktop/electron/main/document/document.test.ts#L156), [document:177](../packages/desktop/electron/main/document/document.test.ts#L177) | power | The document's walk compares every tenth step, and its load of the saved files every fiftieth. A difference a later step removes passes. | `sed -n 142,160p packages/desktop/electron/main/document/document.test.ts` | [document:195](../packages/desktop/electron/main/document/document.test.ts#L195) compares after every step of the cases | low | open |
| W26 | [activity-channels.ts](../packages/desktop/electron/main/services/activity-channels.ts), Table 1.1 | coverage | 16 more channels are held by one or two walks: `link_unlinked_mention`, `keep_device_text`, `remove_tag_from_blocks`, `put_tag_back_on_blocks`, `undo_tag_task`, `set_date_property_value`, `restore_removed_value`, `delete_property_definition`, `promote_adhoc_key`, `unpromote_adhoc_key`, `delete_renderings`, `reify_placement_to_wrapper`, `trash_blocks`, `restore_blocks`, `empty_trash`, `clear_graph_positions`. Among them are the calls a selection's Delete, its undo and a tag's delete make on many rows: the large write's tests hold their steps to their call in one go, and no walk compares the saves, the change sets or the document after that call. | the last column of Table 1.1 | the walk named in each one's row, and the unit tests step 6 reads | high | open |

## 2. Critical paths

Not yet done: step 6 (main process) rates CLAUDE.md's ten critical paths here.

## 3. org

Not yet done: step 3.

## 4. shared

Not yet done: step 4.

## 5. Main process

Not yet done: step 6.

## 6. Renderer

Not yet done: step 7.

## 7. End to end

Not yet done: step 9.

## 8. The full runs

Not yet done: steps 5 (the full unit run) and 8 (the full e2e run).

## 9. To delete

Step 1 proposes no deletion. The join (step 10) orders this list.

## 10. To fix

From step 1. The join completes and orders the list.

| Finding | Test | The fix |
| --- | --- | --- |
| W15 | [devices:1495](../packages/desktop/electron/main/document/devices.test.ts#L1495) | The walk runs with its trash steps once item 108 is fixed. |
| W22 | [outline-edit:1666](../packages/desktop/electron/main/services/outline-edit.test.ts#L1666) | The walk runs on seed `0xc10c` too once item 155 is fixed. |
| W24 | [search-kept:238](../packages/desktop/electron/main/services/search-kept.test.ts#L238), [graph-kept:271](../packages/desktop/electron/main/services/graph-kept.test.ts#L271), [indexer:232](../packages/desktop/electron/main/semantic/indexer.test.ts#L232) | Each compares after every step of a case, as the writer's test does. |
| W25 | [document:156](../packages/desktop/electron/main/document/document.test.ts#L156) | The walk compares after every step, or the ledger records why every tenth is enough. |
| W23 | [engine.md](engine.md), A large write | The rule names [tag-deletion](../packages/desktop/electron/main/services/tag-deletion.test.ts) beside [write-line](../packages/desktop/electron/main/services/write-line.test.ts), or the two cases move. |

## 11. Gaps to fill

From step 1, with what no walk reaches first. The plan's rule for the cleanup (section 4, The tests to add before the cleanup starts, item 1) puts every path of the first group into the shared walk before the cleanup starts. The join marks the others.

### In no walk at all

| Finding | Write paths | Before the cleanup |
| --- | --- | --- |
| W1 | `apply_connection_ops` and the connection's tool calls (O4) | yes, by the plan's rule |
| W2 | `history_restore`, `history_undo_restore`, `history_redo_restore` | yes, by the plan's rule |
| W3 | `file_capture` and the phone's captures (O3) | yes, by the plan's rule |
| W4 | `dissolve_library_node`, `undissolve_library_node`, `create_link_target` | yes, by the plan's rule |
| W5 | `bind_typed_field_row`, `unbind_typed_field_row`, `add_tag_slot_row`, `reorder_tag_properties`, `reorder_property_values`, `fill_field_default`, `unhide_block_field` | yes, by the plan's rule |
| W6 | `restore_task_fields`, `undo_repeat`, `restore_template_declines`, `clear_template_marks`, `restore_template_marks`, `set_own_tag_role` | yes, by the plan's rule |
| W7 | `set_place_quiet` | yes, by the plan's rule |
| W9 | Keep page, the two calls that make a place, the script that writes from outside (O5 to O7) | yes, by the plan's rule |
| W8 | `remove_schema_property` | no: nothing calls it, and the cleanup removes it |

### In a few walks, or in a walk that leaves steps out

| Finding | The gap | Walks that hold it today |
| --- | --- | --- |
| W11 | `apply_outline_edit`, the call of every row gesture at the key | 2 of 13 |
| W10 | A tag's Template and its copies | 3 of 13, two by fixed cases, and one edit of the reload's |
| W12 | The fill on a move, a value bound to a node in the Trash, the child tags a new row takes | as the service inside each |
| W26 | 16 channels held by one or two walks, the many-row calls among them | 1 or 2 of 13 each |
| W13 | The kept index: no random walk, no cases | 38 channels of 102 in fixed cases |
| W14 | Devices: 14 channels of the cases never cross two devices | the document, on one device |
| W21 | After a take: the saved files, change sets, kept searches, filters, the Graph, the semantic index | none |
| W20 | A reload's change sets against what a window shows | none; five kept views hold one shape |
| W19 | A drawer key changed outside Aleph; seven keys the corpus lacks | none |
| W16 | Filters: 20 channels of the cases | none under a filter |
| W17 | Long lists: the cases in six of seven tests | the list counts |
| W18 | Search words: a block deleted, a kind changed, a row restored | three searches in two other walks |

One test the plan already names holds the whole table from now on. It is planned as `walk-paths.test.ts` under `electron/main` (the plan's section 4, item 2), and it fails the day a channel is added with no walk step.

## 12. For the cleanup

The cleanup (item 78) leaves engine code until EA15 ends. Its item names five groups: the writer, loads and reloads, the trash file, migrations, the document between devices. These are their files, by path, read from each file's opening comment. A pass outside the engine leaves them alone.

**The writer and its saves**

- [packages/desktop/electron/main/org-sync/org-writer.ts](../packages/desktop/electron/main/org-sync/org-writer.ts)
- [packages/desktop/electron/main/org-sync/file-scope.ts](../packages/desktop/electron/main/org-sync/file-scope.ts)
- [packages/desktop/electron/main/org-sync/serialize-data.ts](../packages/desktop/electron/main/org-sync/serialize-data.ts)
- [packages/desktop/electron/main/org-sync/sync.ts](../packages/desktop/electron/main/org-sync/sync.ts)
- [packages/desktop/electron/main/org-sync/step-costs.ts](../packages/desktop/electron/main/org-sync/step-costs.ts)
- [packages/desktop/electron/main/save-flight.ts](../packages/desktop/electron/main/save-flight.ts)
- [packages/desktop/electron/main/save-job.ts](../packages/desktop/electron/main/save-job.ts)
- [packages/desktop/electron/main/save-bytes.ts](../packages/desktop/electron/main/save-bytes.ts)
- [packages/desktop/electron/main/save-bytes-worker.ts](../packages/desktop/electron/main/save-bytes-worker.ts)
- [packages/desktop/electron/main/check-job.ts](../packages/desktop/electron/main/check-job.ts)
- [packages/desktop/electron/main/workspace-folder.ts](../packages/desktop/electron/main/workspace-folder.ts)
- [packages/desktop/electron/main/org-file-state.ts](../packages/desktop/electron/main/org-file-state.ts)
- [packages/desktop/electron/main/labels-note.ts](../packages/desktop/electron/main/labels-note.ts)
- [packages/desktop/electron/main/services/labels-behind.ts](../packages/desktop/electron/main/services/labels-behind.ts)
- [packages/desktop/electron/main/workspace-session.ts](../packages/desktop/electron/main/workspace-session.ts)
- [packages/org/src/serialize.ts](../packages/org/src/serialize.ts)
- [packages/org/src/serialize-types.ts](../packages/org/src/serialize-types.ts)
- [packages/org/src/folder.ts](../packages/org/src/folder.ts)
- [packages/org/src/cut.ts](../packages/org/src/cut.ts)

**Loads and reloads**

- [packages/desktop/electron/main/org-sync/load.ts](../packages/desktop/electron/main/org-sync/load.ts)
- [packages/desktop/electron/main/org-sync/load-files.ts](../packages/desktop/electron/main/org-sync/load-files.ts)
- [packages/desktop/electron/main/org-sync/load-version.ts](../packages/desktop/electron/main/org-sync/load-version.ts)
- [packages/desktop/electron/main/org-sync/clone-repairs.ts](../packages/desktop/electron/main/org-sync/clone-repairs.ts)
- [packages/desktop/electron/main/org-sync/compact.ts](../packages/desktop/electron/main/org-sync/compact.ts)
- [packages/desktop/electron/main/org-sync/date-stamps.ts](../packages/desktop/electron/main/org-sync/date-stamps.ts)
- [packages/desktop/electron/main/org-sync/reload.ts](../packages/desktop/electron/main/org-sync/reload.ts)
- [packages/desktop/electron/main/org-sync/corpus](../packages/desktop/electron/main/org-sync/corpus)
- [packages/desktop/electron/main/open-workspace.ts](../packages/desktop/electron/main/open-workspace.ts)
- [packages/desktop/electron/main/open-job.ts](../packages/desktop/electron/main/open-job.ts)
- [packages/desktop/electron/main/open-settle.ts](../packages/desktop/electron/main/open-settle.ts)
- [packages/desktop/electron/main/rebuild-behind.ts](../packages/desktop/electron/main/rebuild-behind.ts)
- [packages/desktop/electron/main/found-job.ts](../packages/desktop/electron/main/found-job.ts)
- [packages/org/src/parse.ts](../packages/org/src/parse.ts)
- [packages/org/src/part.ts](../packages/org/src/part.ts)
- [packages/org/src/merge.ts](../packages/org/src/merge.ts)
- [packages/org/src/properties-outline.ts](../packages/org/src/properties-outline.ts)

**The trash file**

- [packages/desktop/electron/main/org-sync/trash-render.ts](../packages/desktop/electron/main/org-sync/trash-render.ts)
- [packages/desktop/electron/main/workspace-trash.ts](../packages/desktop/electron/main/workspace-trash.ts)
- [packages/desktop/electron/main/services/trash.ts](../packages/desktop/electron/main/services/trash.ts)
- [packages/desktop/electron/main/services/trash-held.ts](../packages/desktop/electron/main/services/trash-held.ts)
- [packages/desktop/electron/main/services/trash-view.ts](../packages/desktop/electron/main/services/trash-view.ts)
- [packages/desktop/electron/main/services/take-away.ts](../packages/desktop/electron/main/services/take-away.ts)
- [packages/org/src/trash.ts](../packages/org/src/trash.ts)

**Migrations**

- [packages/desktop/electron/main/db/schema.ts](../packages/desktop/electron/main/db/schema.ts)
- [packages/desktop/electron/main/db/index.ts](../packages/desktop/electron/main/db/index.ts)
- [packages/desktop/electron/main/db/migrations/index.ts](../packages/desktop/electron/main/db/migrations/index.ts)
- [packages/desktop/electron/main/db/migrations](../packages/desktop/electron/main/db/migrations)

The folder holds 49 migrations, `v2.ts` to `v50.ts`, beside its index.

**The document between devices**

- [packages/desktop/electron/main/document/applier.ts](../packages/desktop/electron/main/document/applier.ts)
- [packages/desktop/electron/main/document/device.ts](../packages/desktop/electron/main/document/device.ts)
- [packages/desktop/electron/main/document/document.ts](../packages/desktop/electron/main/document/document.ts)
- [packages/desktop/electron/main/document/folder.ts](../packages/desktop/electron/main/document/folder.ts)
- [packages/desktop/electron/main/document/loro.ts](../packages/desktop/electron/main/document/loro.ts)
- [packages/desktop/electron/main/document/merge-upkeep.ts](../packages/desktop/electron/main/document/merge-upkeep.ts)
- [packages/desktop/electron/main/document/reader.ts](../packages/desktop/electron/main/document/reader.ts)
- [packages/desktop/electron/main/document/repairs.ts](../packages/desktop/electron/main/document/repairs.ts)
- [packages/desktop/electron/main/document/role.ts](../packages/desktop/electron/main/document/role.ts)
- [packages/desktop/electron/main/document/store.ts](../packages/desktop/electron/main/document/store.ts)
- [packages/desktop/electron/main/document/take-import.ts](../packages/desktop/electron/main/document/take-import.ts)
- [packages/desktop/electron/main/document/translator.ts](../packages/desktop/electron/main/document/translator.ts)
- [packages/desktop/electron/main/document/triggers.ts](../packages/desktop/electron/main/document/triggers.ts)
- [packages/desktop/electron/main/services/devices.ts](../packages/desktop/electron/main/services/devices.ts)
- [packages/desktop/electron/main/services/text-copy.ts](../packages/desktop/electron/main/services/text-copy.ts)
- [packages/shared/src/document.ts](../packages/shared/src/document.ts)

[workspace-session.ts](../packages/desktop/electron/main/workspace-session.ts) drives all five groups, so it stands once, under the writer. The join checks this list against the map of step 2.

Also for the cleanup, from step 1:

- `remove_schema_property` (W8): a channel, a service ([blocks.ts:2516](../packages/desktop/electron/main/services/blocks.ts#L2516)), a wrapper and two pass-throughs that nothing calls. The check of the registry's names against the window's calls, which item 78 asks for, finds the rest: step 2's inventory fills in whether the window calls each channel.
- The notes on the daggers under Table 1.1 name each service the walks reach under another call. A pass that merges or renames one of them changes what a walk holds.

## 13. Questions for you

Step 1 raises none. Its gaps follow a rule the plan already holds: every write path joins the shared walk. The questions of the later steps come here at the join.

## How it was measured

Step 1 read code and ran no test, build or app. Its scripts live in the session's scratchpad, outside the repository. From `packages/desktop`:

- The channel count: `awk` cut the `CHANNELS` object out of [activity-channels.ts](../packages/desktop/electron/main/services/activity-channels.ts), and `grep -E "^  [a-z_]+:"` counted 199 entries, 97 ending in `READ,`, 9 in `UPKEEP,` and 93 others.
- The service each channel calls: a Python script read each of the 102 entries of [registry.ts](../packages/desktop/electron/main/ipc/registry.ts); the six it could not resolve were read by hand.
- The tests that call each service: the same script matched each service's name followed by `(` in every `*.test.ts` under `electron/` and every file of `test-support/`, comments and imports left out, and printed the files and the lines.
- The walks: `grep -rlE "walkOps\(|SCENARIOS|seeded\("` listed the tests that hold one. The shared walk was read whole (734 lines). Each walk test was read at its walk: the 28 files hold 17,869 lines. For a fixed case, a script found the `it(` that encloses each call.
- The reload's edits: `sed -n 142,386p electron/main/org-sync/reload.test.ts`, read whole.
- The drawer keys: `grep -ohE ":[A-Z][A-Z_]+:" ../org/src/serialize.ts ../org/src/folder.ts | sort -u` against `grep -rhoE "^:[A-Z_]+:" electron/main/org-sync/corpus/ | sort -u`, and each key missing from the corpus read at its line of the serializer.
- What a channel's service writes, for a cell that says does not apply: `grep -n -E "INSERT|UPDATE|DELETE"` on the service's file, and `grep` for its tables in [org-writer.ts](../packages/desktop/electron/main/org-sync/org-writer.ts), [change-sets.ts](../packages/desktop/electron/main/change-sets.ts), [change-set-check.ts](../packages/desktop/electron/main/change-set-check.ts), [triggers.ts](../packages/desktop/electron/main/document/triggers.ts), [search-words.ts](../packages/desktop/electron/main/db/search-words.ts) and [v24.ts](../packages/desktop/electron/main/db/migrations/v24.ts).
- The backlog items named: `gh api repos/macedotavares/aleph-backlog/issues/<n>` for 55, 61, 108, 155 and 169.
- The table itself: a script wrote Table 1.1 from one map of channels, steps and lines, and stopped unless it held 102 rows, each cell said yes with a step, no, or does not apply with a reason, and the channels with no yes equalled the list in section 11.
- After writing: `pnpm check:ratchet`.

What step 1 did not check: the specs under `e2e/` (step 9), whether the window calls each channel (step 2), and whether a walk still fails with its rule switched off (step 6).
