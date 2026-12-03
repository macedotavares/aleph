# The test audit

The ledger of backlog item `macedotavares/aleph-backlog#77`, planned in [plans/test-audit.md](plans/test-audit.md). It says, for every test area, whether its tests protect behaviour that exists today. Step 1 of the plan, the walk check, wrote this file on 2026-12-03 from main at `5eec71bf`, by reading code: no test, build or app ran. Sections 2 to 8 wait for their steps. A finding fixed later is marked `(fixed <date> <commit>)` and stays in its table.

Words used here:

- **Walk**: a test that makes hundreds of random edits and, after each one, compares what Aleph kept with what a fresh build would give.
- **Channel**: one named call the window makes to the main process.
- **Write path**: any way a change reaches the notes: a channel, a reload of files changed outside Aleph, a change from another device, a capture.
- **The shared walk**: [walk](../packages/desktop/test-support/writer-workspace.ts), which most walks run. It holds 33 random steps (`walkOps`) and 23 fixed cases (`SCENARIOS`).

## At a glance

Steps 1 to 3 of 10 are done; step 3's own glance is in [section 3](#3-org). The other rows of this section are the join's (step 10).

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

Step 3 of the plan, run on 2026-12-03 from main at `e5a0b74d`, in two scratch worktrees of that commit outside the repository. All 30 test files under [packages/org/src](../packages/org/src) were read whole (4,812 lines). The package's tests ran once with coverage. Stryker 10.1.1 then planted 6,870 small bugs in the 26 source files that hold code and ran the tests against each one. Each bug in `serialize.ts` that no org test caught was then planted, one at a time, in a scratch copy of the desktop, and the desktop's tests that save and load the files ran against it.

Words used here:

- **Mutant**: one small bug planted on purpose, such as a condition flipped, a line's text emptied, or a `+ 1` made `- 1`.
- **Killed**: a test failed, or ran past its time, with the mutant in place.
- **Survivor**: a mutant every test passed, either because no test checks what it changed (survived) or because no test runs its line at all (no coverage).
- **Equivalent**: a survivor that changes nothing anyone could see, such as a loop that stops one step later on a character it then ignores. No test can kill it.
- **Held**: a survivor that a desktop test kills, named in its row.
- **Gap**: a survivor that changes what is written or read and that no test run here kills. For the files other than `serialize.ts` the desktop's tests were not run, so a gap there is a gap in org's own tests; a survivor was counted equivalent only where reading it showed so, which makes the gap counts an upper bound.

### At a glance

| What step 3 counted | Number |
| --- | --- |
| Test files, read whole | 30, 4,812 lines |
| Tests | 325 in a fresh checkout; 333 on this Mac, where the cross-check finds four files git ignores (O1) |
| Line coverage | 96.1% (3,330 of 3,466 lines); branches 88.4% (1,828 of 2,068); functions 96.6% (225 of 233) |
| Mutants | 6,870 in 26 files |
| Killed | 4,795: 4,646 by a failing test, 149 by running past their time |
| Survivors | 2,074: 1,698 survived, 376 with no test on their line |
| Mutation score | 69.8% of all mutants; 73.9% of the mutants a test runs |
| Survivors of `serialize.ts`, run against the desktop | 423: 150 held by a desktop test, 272 gaps, 1 equivalent |
| Survivors of the other 25 files, read | 1,651: 36 equivalent, 1,615 gaps in org's own tests |
| Findings | 14 (O1 to O14) |
| Verdicts on the 30 files | 25 keep, 5 fix, 0 merge, 0 delete |

What it means in plain words. The org tests run almost every line of the package (96%). Seven of every ten bugs planted in those lines make a test fail. The gap sits mostly where the package writes and reads the drawer's keys and where it reads text edited outside Aleph: a view's sort, a field's default, the app that changed a row last, a place's coordinates, a date that can't exist, a link with a bracket missing. For the serializer, the desktop's walk of saves turned out to compare each save with a full render made by the same serializer (O3), so it can't see a change that both make alike; the loads of the saved files in the desktop's other tests catch 150 of the serializer's 423 survivors. Two org tests can pass without testing what they name: the cross-check with uniorg runs only on this Mac, on files from before the folder of files (O1), and the home-zone test holds only in a forked test process (O2). No test is proposed for deletion.

### Coverage and mutation score by file

Coverage from vitest's v8 provider over all of `src`; the mutants from Stryker. `index.ts` holds re-exports alone: 0% of its 26 lines run, since every test imports the module it tests, and it has no mutants. The last two columns sort the survivors (section "The other survivors, read").

| File | Code lines | Line % | Branch % | Function % | Mutants | Killed | Survived | No coverage | Score % | Equivalent | Gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [aliases.ts](../packages/org/src/aliases.ts) | 32 | 100.0 | 100.0 | 100.0 | 74 | 67 | 7 | 0 | 90.5 | 4 | 3 |
| [cut.ts](../packages/org/src/cut.ts) | 350 | 95.4 | 87.2 | 83.3 | 630 | 444 | 159 | 27 | 70.5 | 0 | 186 |
| [folder.ts](../packages/org/src/folder.ts) | 280 | 100.0 | 90.5 | 100.0 | 673 | 511 | 138 | 24 | 75.9 | 0 | 162 |
| [fragment.ts](../packages/org/src/fragment.ts) | 91 | 100.0 | 89.5 | 100.0 | 82 | 50 | 32 | 0 | 61.0 | 0 | 32 |
| [heading-line.ts](../packages/org/src/heading-line.ts) | 15 | 100.0 | 100.0 | 100.0 | 31 | 28 | 3 | 0 | 90.3 | 2 | 1 |
| [heading-tags.ts](../packages/org/src/heading-tags.ts) | 18 | 100.0 | 100.0 | 100.0 | 62 | 52 | 10 | 0 | 83.9 | 0 | 10 |
| [links.ts](../packages/org/src/links.ts) | 181 | 95.6 | 87.3 | 100.0 | 291 | 227 | 48 | 16 | 78.0 | 0 | 64 |
| [merge.ts](../packages/org/src/merge.ts) | 181 | 96.7 | 82.1 | 100.0 | 389 | 263 | 112 | 14 | 67.6 | 0 | 126 |
| [note.ts](../packages/org/src/note.ts) | 22 | 100.0 | 100.0 | 100.0 | 59 | 51 | 8 | 0 | 86.4 | 4 | 4 |
| [parse.ts](../packages/org/src/parse.ts) | 400 | 97.8 | 97.0 | 100.0 | 757 | 487 | 240 | 30 | 64.3 | 3 | 267 |
| [part.ts](../packages/org/src/part.ts) | 378 | 99.7 | 98.8 | 100.0 | 763 | 568 | 194 | 1 | 74.4 | 0 | 195 |
| [position.ts](../packages/org/src/position.ts) | 20 | 80.0 | 66.7 | 100.0 | 29 | 20 | 5 | 4 | 69.0 | 0 | 9 |
| [properties-outline.ts](../packages/org/src/properties-outline.ts) | 70 | 100.0 | 96.0 | 100.0 | 144 | 130 | 13 | 0 | 90.9 | 6 | 7 |
| [property-values.ts](../packages/org/src/property-values.ts) | 48 | 93.8 | 79.2 | 100.0 | 89 | 66 | 21 | 2 | 74.2 | 7 | 16 |
| [quote-block.ts](../packages/org/src/quote-block.ts) | 19 | 100.0 | 100.0 | 100.0 | 38 | 33 | 5 | 0 | 86.8 | 0 | 5 |
| [sections.ts](../packages/org/src/sections.ts) | 120 | 88.3 | 93.2 | 88.9 | 250 | 167 | 36 | 47 | 66.8 | 0 | 83 |
| [serialize-types.ts](../packages/org/src/serialize-types.ts) | 45 | 100.0 | 100.0 | 100.0 | 7 | 6 | 1 | 0 | 85.7 | 1 | 0 |
| [serialize.ts](../packages/org/src/serialize.ts) | 522 | 93.7 | 74.3 | 100.0 | 1,115 | 692 | 268 | 155 | 62.1 | 1 | 272, and 150 held |
| [slugify.ts](../packages/org/src/slugify.ts) | 91 | 93.4 | 90.9 | 100.0 | 192 | 125 | 42 | 25 | 65.1 | 0 | 67 |
| [src-block.ts](../packages/org/src/src-block.ts) | 29 | 100.0 | 100.0 | 100.0 | 80 | 66 | 14 | 0 | 82.5 | 0 | 14 |
| [tag-field-settings.ts](../packages/org/src/tag-field-settings.ts) | 53 | 100.0 | 93.9 | 100.0 | 123 | 107 | 15 | 1 | 87.0 | 9 | 7 |
| [task-keyword.ts](../packages/org/src/task-keyword.ts) | 16 | 100.0 | 100.0 | 100.0 | 34 | 34 | 0 | 0 | 100.0 | 0 | 0 |
| [timestamp.ts](../packages/org/src/timestamp.ts) | 68 | 92.6 | 71.4 | 100.0 | 207 | 106 | 82 | 19 | 51.2 | 0 | 101 |
| [trash.ts](../packages/org/src/trash.ts) | 212 | 98.6 | 92.1 | 100.0 | 352 | 268 | 79 | 5 | 76.1 | 0 | 84 |
| [types.ts](../packages/org/src/types.ts) | 68 | 100.0 | 100.0 | 100.0 | 97 | 8 | 89 | 0 | 8.2 | 0 | 89 |
| [version-page.ts](../packages/org/src/version-page.ts) | 111 | 98.2 | 87.8 | 100.0 | 302 | 219 | 77 | 6 | 72.5 | 0 | 83 |
| All files | 3,466 | 96.1 | 88.4 | 96.6 | 6,870 | 4,795 | 1,698 | 376 | 69.8 | 37 | 1,887, and 150 held |

The functions no org test runs: `dropSubtree`, `dropAll` and the class `CutSet` in [cut.ts](../packages/org/src/cut.ts#L428), and `scanFile` in [sections.ts](../packages/org/src/sections.ts#L131). The desktop calls each of them (O13).

### The survivors of serialize.ts, against the desktop

`serialize.ts` has no test file of its own: 17 org test files import it, and its branch coverage is the package's lowest after `position.ts` and `timestamp.ts` (74.3%). Its 423 survivors were each planted in a scratch copy of the desktop and run through the memory guard against four files: [org-writer.test.ts](../packages/desktop/electron/main/org-sync/org-writer.test.ts) (the writer's walk: the 23 cases of the shared walk, the 500-step walk away from home, and the shorter cases), [kept-index.test.ts](../packages/desktop/electron/main/org-sync/kept-index.test.ts) (45 cases, each comparing the kept index with one a load of the saved files builds), the desktop's [folder.test.ts](../packages/desktop/electron/main/org-sync/folder.test.ts) (the corpus written, loaded and written again) and the load walk of [document.test.ts](../packages/desktop/electron/main/document/document.test.ts#L165) (six seeds of 400 steps, the saved files loaded every 50). The writer's three long walks (2,000 steps twice and 1,000, 112 seconds of its 124) were left out of the first pass and run in a second pass on the 150 held, to see which the writer's walk alone fails on, and on a sample of 15 gaps at the walk's own lines, with the long walks in.

| Lines | What they write | Survivors | Held | The file that failed first | Of the held, the writer's walk alone | Gap | Equivalent | Lines of the gaps |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [64 to 91](../packages/org/src/serialize.ts#L64) | Calendar pruning, and a quiet year’s file | 15 | 1 | org-writer 1 | 1 | 14 | 0 | 73 to 77, 81, 88 to 90 |
| [93 to 111](../packages/org/src/serialize.ts#L93) | a placement’s link line | 6 | 0 | none | 0 | 5 | 1 | 106, 109 |
| [113 to 192](../packages/org/src/serialize.ts#L113) | a block’s heading, planning line, and the copy’s plain flavour | 9 | 3 | org-writer 3 | 3 | 6 | 0 | 139, 157, 175 to 176 |
| [193 to 286](../packages/org/src/serialize.ts#L193) | a block’s drawer keys | 92 | 44 | kept-index 35, folder 7, document 2 | 0 | 48 | 0 | 198 to 200, 203 to 207, 210 to 216, 219 to 221, 224, 240 to 242, 245, 248, 251, 260 to 261, 266, 270, 275 |
| [287 to 327](../packages/org/src/serialize.ts#L287) | a definition’s drawer | 72 | 41 | kept-index 21, document 20 | 0 | 31 | 0 | 292, 303, 310 to 325 |
| [328 to 372](../packages/org/src/serialize.ts#L328) | a tag’s drawer | 21 | 8 | kept-index 8 | 4 | 13 | 0 | 332, 336, 340, 345, 349, 352, 366 to 367, 370 |
| [373 to 466](../packages/org/src/serialize.ts#L373) | the Properties outline | 23 | 2 | kept-index 1, org-writer 1 | 2 | 21 | 0 | 387, 403 to 405, 413 to 414, 419, 440 to 441, 458 to 460 |
| [467 to 522](../packages/org/src/serialize.ts#L467) | the walk: dated headings, the trace | 16 | 0 | none | 0 | 16 | 0 | 496 to 502, 519 |
| [523 to 662](../packages/org/src/serialize.ts#L523) | the walk: placements, the Properties and Tags anchors, the Calendar’s depths | 66 | 10 | kept-index 7, org-writer 3 | 7 | 56 | 0 | 533, 544, 548, 586 to 589, 594 to 596, 605 to 607, 612 to 613, 619, 626, 634, 645, 653, 658 |
| [663 to 732](../packages/org/src/serialize.ts#L663) | a node’s file, a year or a month in its file, `serialize` | 22 | 1 | org-writer 1 | 1 | 21 | 0 | 676, 684, 696 to 697, 702, 705 to 710, 728 to 729 |
| [733 to 757](../packages/org/src/serialize.ts#L733) | `serializeFolder`: anchors and strays | 9 | 0 | none | 0 | 9 | 0 | 746 to 750, 754 to 755 |
| [758 to 837](../packages/org/src/serialize.ts#L758) | `serializeFiles`: one file alone | 36 | 16 | org-writer 16 | 16 | 20 | 0 | 798, 804 to 806, 809 to 812, 816 to 817, 824, 833 |
| [838 to 889](../packages/org/src/serialize.ts#L838) | `serializeSubtree`: the clipboard | 2 | 0 | none | 0 | 2 | 0 | 877, 884 |
| [890 to 928](../packages/org/src/serialize.ts#L890) | `serializeTrash`: the trash file | 34 | 24 | document 14, kept-index 10 | 0 | 10 | 0 | 904, 908, 912, 915 to 917 |
| All | | 423 | 150 | | 34 | 272 | 1 | |

Of the 150 held, the writer's walk alone (its cases, the walk away from home and its short cases) failed on 34: the task settings of a tag, the walk's placements, a node's file and one file rendered alone, where a save by heading and a full render can differ. The other 116 failed only in the tests that load the saved files. Counted by the file that failed first in the four-file run: `kept-index.test.ts` 82, the load walk of `document.test.ts` 36, `org-writer.test.ts` 25, the desktop's `folder.test.ts` 7. A sample of 15 gaps at the walk's own lines (lines 73, 88, 498, 519, 533, 548, 588, 626, 658, 684, 708, 750, 798, 816 and 833) ran again with the writer's long walks in, 73 seconds each: all 15 passed. The one equivalent is line 94, the first entry of a cache of stars that no heading at level 0 reads.

What the gaps change, by group. A save drops a drawer key or writes one with no value (O4). A definition's drawer loses its `:END:`, which a load forgives until a definition has a note. A row the data no longer holds throws where the comment promises an empty line (`entry?.[0]` made `entry[0]`). The Calendar keeps or drops an empty day, month or year's file wrongly. The Properties outline writes a property with no values, or a value written in full twice. A file rendered alone keeps the preamble or Root's strays on the wrong file. The clipboard's plain flavour loses its code, its quote and its outline. The trash file writes a tag or a definition as a plain block.

### The other survivors, read

Every survivor of the other 25 files, grouped by the lines it sits on and the behaviour it would change. A group's mutants are counted by the line they start on.

| File | The behaviour no org test holds, or why none changes | Class | Mutants | Lines |
| --- | --- | --- | --- | --- |
| [aliases.ts](../packages/org/src/aliases.ts) | loop ends that read past the text and stop alike | equivalent | 4 | 10 to 11, 30 |
| [aliases.ts](../packages/org/src/aliases.ts) | a quoted name ending in a lone backslash | gap | 3 | 18 |
| [cut.ts](../packages/org/src/cut.ts) | a heading line's trailing spaces, a file top's id and title | gap | 15 | 66 to 70, 78, 82, 149 to 151, 157 |
| [cut.ts](../packages/org/src/cut.ts) | a scan of a Properties outline, a planning line, a link key, a dated heading | gap | 48 | 100, 104 to 106, 111 to 113, 119, 123, 127 to 133, 142 |
| [cut.ts](../packages/org/src/cut.ts) | a trace that doesn't add up, a splice whose pages changed shape | gap | 26 | 208 to 211, 217, 226, 231 to 233, 265, 299, 305 |
| [cut.ts](../packages/org/src/cut.ts) | the cut's lists and lookups: idAt past the end, topsOf, topIndex of a block placed twice | gap | 44 | 333 to 334, 338 to 339, 344 to 351, 363 to 368, 384 to 385, 397, 402 to 411, 417 to 421 |
| [cut.ts](../packages/org/src/cut.ts) | dropSubtree, dropAll, copyInto and CutSet: called by the desktop (file-scope.ts), run by no org test | gap | 43 | 428 to 429, 439 to 440, 451 to 452, 457 to 458, 479, 483 to 484, 495 to 500, 522 to 531 |
| [cut.ts](../packages/org/src/cut.ts) | restar by more than one level | gap | 6 | 52 to 55 |
| [cut.ts](../packages/org/src/cut.ts) | the scan patterns | gap | 4 | 30, 47 |
| [folder.ts](../packages/org/src/folder.ts) | a file's top edited outside Aleph: no drawer, a drawer not closed, a planning line, a title elsewhere | gap | 49 | 120, 131 to 132, 153, 158 to 159, 179 to 197, 204 |
| [folder.ts](../packages/org/src/folder.ts) | the join: files read in order, years and months sorted, what it leaves out | gap | 42 | 210 to 211, 226, 251, 271, 275 to 276, 284 to 287, 291 to 297, 302, 308 to 310, 319 |
| [folder.ts](../packages/org/src/folder.ts) | the split of one text: a drawer's :ID: and :CREATED: in other case or spacing, a planning line, strays | gap | 61 | 340 to 341, 345 to 348, 362 to 371, 389, 417, 421 to 422, 427 to 432, 442 to 445, 451 |
| [folder.ts](../packages/org/src/folder.ts) | file names: a month 13, a Library month with a sign, a time that is no number | gap | 10 | 51, 81, 86 to 88, 94 |
| [fragment.ts](../packages/org/src/fragment.ts) | a lone carriage return in a pasted text | gap | 1 | 33 |
| [fragment.ts](../packages/org/src/fragment.ts) | a code block that lost its drawer: the branches a test leaves out | gap | 16 | 56 to 61, 65 |
| [fragment.ts](../packages/org/src/fragment.ts) | a fresh block's empty fields: a test reads only the fields it names | gap | 15 | 81, 85 to 89, 97 to 103, 116 to 120, 126 |
| [heading-line.ts](../packages/org/src/heading-line.ts) | a row text holding a line break | gap | 1 | 40 |
| [heading-line.ts](../packages/org/src/heading-line.ts) | the text after the stars always starts with a space | equivalent | 2 | 32 to 35 |
| [heading-tags.ts](../packages/org/src/heading-tags.ts) | a colon run inside a heading, before the end | gap | 1 | 26 |
| [heading-tags.ts](../packages/org/src/heading-tags.ts) | a run holding an empty tag (::) | gap | 6 | 29, 44 |
| [heading-tags.ts](../packages/org/src/heading-tags.ts) | a two-space run holding a word that is no tag | gap | 3 | 34 to 35 |
| [links.ts](../packages/org/src/links.ts) | a file link whose label holds a link; a web link | gap | 20 | 90 to 97, 101 to 107, 120 |
| [links.ts](../packages/org/src/links.ts) | a ref placement whose label holds a link, or with text after it | gap | 19 | 218, 225 to 230, 235 to 240, 247 to 248 |
| [links.ts](../packages/org/src/links.ts) | a link with no ] or no [ after its id, a link at the text end | gap | 11 | 26, 36, 54 to 59, 64, 201 |
| [links.ts](../packages/org/src/links.ts) | a label holding a line break flattens to its first line | gap | 1 | 139 |
| [links.ts](../packages/org/src/links.ts) | flattening: text before and after links, web links, labels in order | gap | 13 | 146 to 149, 155 to 157, 167 to 169, 176 |
| [merge.ts](../packages/org/src/merge.ts) | the heading scanner: a planning line before the drawer, an indented drawer, a file with no last newline | gap | 33 | 34 to 36, 68 to 71, 77 to 83, 89 to 94 |
| [merge.ts](../packages/org/src/merge.ts) | keys for headings with no id and for link lines written twice | gap | 17 | 112 to 114, 118 to 123 |
| [merge.ts](../packages/org/src/merge.ts) | the list merge when both sides insert or reorder | gap | 18 | 133, 146, 155, 162 to 165 |
| [merge.ts](../packages/org/src/merge.ts) | placing a moved block among its new siblings, and writing the result | gap | 24 | 247, 252 to 256, 261 to 264, 270 to 273 |
| [merge.ts](../packages/org/src/merge.ts) | the choice of a block's lines and parent when both sides changed, and copies | gap | 34 | 188 to 197, 212, 217 to 219, 227 to 231, 236 to 237 |
| [note.ts](../packages/org/src/note.ts) | a lone carriage return | gap | 1 | 37 |
| [note.ts](../packages/org/src/note.ts) | trimming loops that stop alike | equivalent | 4 | 42 to 43 |
| [note.ts](../packages/org/src/note.ts) | a note line holding ,* inside it, or an indented planning word, read back | gap | 3 | 13 |
| [parse.ts](../packages/org/src/parse.ts) | drawer keys a load reads that no org test asserts: :LAST_REPEAT:, :TYPE:, :MULTI:, :VALUES:, :SUGGEST:, :SET_BY:, :DEFAULT:, :PART_OF:, :FROM_PARENT:, :REQUIRED:, :TEMPLATE_DELETED:, :ORIGIN:, :CHANGED_BY:, :MADE_AT:, :GEO:, :RADIUS:, :QUIET:, :ALEPH_ROLE:, :QUERY:, :FROM:, :TO:, :SORT:, :GROUP:, :FILTER:, :FILTER_QUERY:, :SHOW:, :TEMPLATE_TAG:, :TEMPLATE_SOURCE:, :TASK_*:, :EXTENDS:, a reserved key with no arm | gap | 223 | 439 to 441, 451 to 459, 463 to 470, 476 to 492, 496 to 504, 513 to 551, 563 to 570, 574 to 582, 592 |
| [parse.ts](../packages/org/src/parse.ts) | line splitting, stars, trailing spaces, body counts | gap | 21 | 56, 62, 74 to 75, 90, 381, 415, 599 |
| [parse.ts](../packages/org/src/parse.ts) | a planning line: CLOSED with other words, kept entries | gap | 6 | 94, 104, 111, 116 |
| [parse.ts](../packages/org/src/parse.ts) | a fresh block's empty fields, and which kind reads its body | gap | 17 | 203 to 205, 217 to 223, 236, 263, 287, 294 to 297, 302, 315 |
| [parse.ts](../packages/org/src/parse.ts) | where a chunk ends: the blocks are the same | equivalent | 3 | 640 |
| [part.ts](../packages/org/src/part.ts) | Properties outlines kept whole, and the list ends the walk computes | gap | 57 | 88 to 91, 108 to 113, 117 to 119, 123, 129 to 142, 159 to 166, 185, 189 |
| [part.ts](../packages/org/src/part.ts) | which subtrees a part keeps whole, marks and reach of asked headings | gap | 31 | 201 to 204, 214, 236, 244, 254 to 255, 265, 284, 289, 294, 299 to 300, 307 to 309, 315 to 320 |
| [part.ts](../packages/org/src/part.ts) | two lists read alike: runs at the start and end, keys placed once, alike checks | gap | 62 | 332 to 334, 339, 348, 352 to 354, 360, 370, 374, 378, 382 to 385, 389, 406 to 415, 429 to 430, 437 to 438 |
| [part.ts](../packages/org/src/part.ts) | what is left out between the runs, ajar and windowed bookkeeping | gap | 45 | 452 to 453, 462 to 463, 468 to 469, 491, 501, 507 to 508, 513, 517 to 519, 524 to 526, 530 |
| [position.ts](../packages/org/src/position.ts) | the two errors indexToKey throws | gap | 9 | 15 to 16, 29 to 30 |
| [properties-outline.ts](../packages/org/src/properties-outline.ts) | a property heading with spaces or no title, a value heading with rows, the folded count | gap | 7 | 38 to 41, 83, 89, 105 to 107 |
| [properties-outline.ts](../packages/org/src/properties-outline.ts) | a fast path that returns what the walk returns | equivalent | 6 | 71 |
| [property-values.ts](../packages/org/src/property-values.ts) | extractInlineLinks over brackets that are no link, or a link at the second character | gap | 8 | 22 to 28, 36 |
| [property-values.ts](../packages/org/src/property-values.ts) | scans that find the same links either way | equivalent | 7 | 38, 59, 76 |
| [property-values.ts](../packages/org/src/property-values.ts) | a value line with spaces at its ends | gap | 1 | 58 |
| [property-values.ts](../packages/org/src/property-values.ts) | a list of links with a malformed one in it | gap | 7 | 70 to 73 |
| [quote-block.ts](../packages/org/src/quote-block.ts) | a passage with spaces at its ends | gap | 1 | 37 |
| [quote-block.ts](../packages/org/src/quote-block.ts) | a begin or end marker with text before it or trailing spaces | gap | 4 | 13 to 14 |
| [sections.ts](../packages/org/src/sections.ts) | the heading scanner: a planning line, an indented drawer, a drawer not closed | gap | 20 | 17, 32 to 33, 37 to 40, 46 to 52 |
| [sections.ts](../packages/org/src/sections.ts) | scanFile: run by the desktop (version-scan.ts), by no org test | gap | 45 | 131 to 142 |
| [sections.ts](../packages/org/src/sections.ts) | changes reaching the pages of a clone placed several times | gap | 5 | 154, 166, 177 to 179, 183 |
| [sections.ts](../packages/org/src/sections.ts) | a heading written twice, a file with no last newline, levels that skip | gap | 13 | 70, 76, 84, 97, 105, 111, 121 |
| [serialize-types.ts](../packages/org/src/serialize-types.ts) | an initial list the caller replaces | equivalent | 1 | 224 |
| [slugify.ts](../packages/org/src/slugify.ts) | the character classes at their edges: ! / : @ [ ` { ~, 0 and 9, A and Z | gap | 51 | 16 to 22, 28, 32 |
| [slugify.ts](../packages/org/src/slugify.ts) | a key whose id prefix collides, a slug no definition holds | gap | 5 | 88, 94, 109, 139 |
| [slugify.ts](../packages/org/src/slugify.ts) | a name with leading separators, underscores, or other scripts | gap | 11 | 47 to 49, 55 to 56 |
| [src-block.ts](../packages/org/src/src-block.ts) | a header with spaces at its ends | gap | 5 | 29, 53 |
| [src-block.ts](../packages/org/src/src-block.ts) | code indented with tabs | gap | 4 | 43 |
| [src-block.ts](../packages/org/src/src-block.ts) | a line of code holding ,* or ,#+ in its middle loses its comma on load | gap | 1 | 11 |
| [src-block.ts](../packages/org/src/src-block.ts) | begin and end markers with text before or after them | gap | 4 | 14 to 15 |
| [tag-field-settings.ts](../packages/org/src/tag-field-settings.ts) | the separators between entries, and #tag t for a field that is part of | gap | 3 | 81, 85 |
| [tag-field-settings.ts](../packages/org/src/tag-field-settings.ts) | the same scanner as aliases: loop ends that stop alike | equivalent | 9 | 28 to 32, 36, 49 |
| [tag-field-settings.ts](../packages/org/src/tag-field-settings.ts) | a quoted heading ending in a lone backslash | gap | 3 | 37 |
| [tag-field-settings.ts](../packages/org/src/tag-field-settings.ts) | a word with no tag, or a tag with nothing after it, at the end | gap | 1 | 63 |
| [timestamp.ts](../packages/org/src/timestamp.ts) | RFC 3339 times with no offset, and the Date.parse fallback | gap | 54 | 43, 54 to 56, 60 to 63, 71 to 79 |
| [timestamp.ts](../packages/org/src/timestamp.ts) | a time that is no number | gap | 1 | 18 |
| [timestamp.ts](../packages/org/src/timestamp.ts) | invalid dates and times: month 13, day 32, 30 February, 24:00 | gap | 31 | 24 to 30, 35 to 38 |
| [timestamp.ts](../packages/org/src/timestamp.ts) | parseOrgLocalTimestamp with an invalid date or time, or spaces | gap | 14 | 90 to 91, 95 |
| [timestamp.ts](../packages/org/src/timestamp.ts) | an id that holds no time reads as no creation | gap | 1 | 106 |
| [trash.ts](../packages/org/src/trash.ts) | entries under entries, places held by another entry, rows already placed | gap | 31 | 216 to 219, 227 to 229, 241, 248, 259, 269 to 271, 275 to 277, 287, 298 to 302 |
| [trash.ts](../packages/org/src/trash.ts) | a trash place's link with no label, a code block's label, a root with no id | gap | 12 | 38 to 40, 67, 74, 84, 88, 92, 96 |
| [trash.ts](../packages/org/src/trash.ts) | grafting into a Calendar: days and months made in date order, a place whose parent is gone | gap | 29 | 105, 131, 137, 149, 154, 158 to 163, 176, 182 to 183, 187 |
| [trash.ts](../packages/org/src/trash.ts) | reading a dated heading at each depth | gap | 12 | 203 to 209, 214 |
| [types.ts](../packages/org/src/types.ts) | Aleph's own drawer keys: a field named after one (Sort, Kind, Color...) takes its id suffix; no test names one | gap | 49 | 246 to 293, 298 to 303 |
| [types.ts](../packages/org/src/types.ts) | Org's property keys: four of 41 are held by leaf.test.ts | gap | 39 | 318 to 325 |
| [types.ts](../packages/org/src/types.ts) | the anchors listed: an anchor pinned elsewhere | gap | 1 | 365 |
| [version-page.ts](../packages/org/src/version-page.ts) | the heading scanner: a planning line, an indented drawer, a drawer not closed | gap | 30 | 30 to 37, 42 to 48, 54 to 55 |
| [version-page.ts](../packages/org/src/version-page.ts) | a page that is gone, a file with no last newline, link lines | gap | 19 | 62, 72 to 74, 90 to 91, 96, 100 |
| [version-page.ts](../packages/org/src/version-page.ts) | ghosts: where a removed row goes among siblings that moved, and its stars at other depths | gap | 34 | 101, 107 to 109, 115 to 132, 139, 150 to 152 |

Three readings run through the table. The drawer's keys are written by `serialize.ts` and read by `parse.ts`, and the org tests hold about a third of them each way; the survivors of the two files pair up key by key (O4). Five files read a heading's `:ID:` from the lines under it with the same code, and the same shapes survive in each (O9). The lowest scores are `types.ts` (8.2%: its lists of key names, O14), `timestamp.ts` (51.2%, O7), `fragment.ts` (61%: a pasted block's empty fields), `serialize.ts` (62.1%), `parse.ts` (64.3%) and `merge.ts` (67.6%, O8).

### Findings

The ids O1 to O14 are step 3's findings, as the plan names org's (decision 2). Table 1.2's rows O1 to O15 are write paths outside the channels, and keep their ids there.

| Id | File and line | Question | What is wrong | Evidence | What holds the behaviour now | Confidence | State |
| --- | --- | --- | --- | --- | --- | --- | --- |
| O1 | [uniorg-crosscheck.test.ts:29](../packages/org/src/uniorg-crosscheck.test.ts#L29) | relevance | The cross-check of the scanner with `uniorg-parse` (heading levels, tags, drawer keys and values) reads four files at the repository's root that git ignores: one text each, from before the folder of files (EA12a), the newest from 2026-09-30. Every scratch worktree, cloud run and fresh clone skips it (`describe.skipIf`); on this Mac it runs and passes, 8 tests. Run over the committed corpus in a scratch copy it fails 4 of 18: its comparison predates the Properties outline and the quote and code blocks, which Aleph reads otherwise by design. Its comments name a heading from those files. | `git check-ignore -v ACME.org workspace.org`; the scratch probe in How it was measured | Nothing on committed input. [parse.test.ts](../packages/org/src/parse.test.ts#L55) holds the scanner's own divergences by fixed cases; [src-block.test.ts](../packages/org/src/src-block.test.ts#L185) and [inline-code-crosscheck.test.ts](../packages/org/src/inline-code-crosscheck.test.ts) compare a code block and inline code with uniorg | high | open |
| O2 | [home-zone.test.ts:15](../packages/org/src/home-zone.test.ts#L15) | health | The test moves the clock by setting `process.env.TZ` before each case. Node applies that to the clock only in a process's main thread. Under vitest's `threads` pool, which Stryker uses unless told otherwise, the first and third cases fail and the second passes on the Mac's own zone, holding nothing away from home. The package's config names no pool, so it runs under vitest 3's default, `forks`, where all three hold. [org-writer:596](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L596) moves the clock the same way and checks the zone it reads, never the clock. | `pnpm vitest run src/home-zone.test.ts --pool=threads` in `packages/org`: 2 failed | the test itself, under `forks` | high | open |
| O3 | [org-writer:340](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L340), [org-writer:341](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L341) | power | The writer's walk compares each save with a full render, and the joined files with `serialize` of the index: both sides come from `serialize.ts`. A change to what the serializer writes, made alike for every render, passes it. Of the 423 survivors of `serialize.ts`, 34, all among the 150 the four files hold, and none of a sample of 15 more with its long walks in failed in the writer's walk; the loads of the saved files killed the other 116. Section 1 counts the walk as the saves' column; it holds the save by heading to the full render, and the files' content to nothing. | the table above, and `sed -n 338,342p packages/desktop/electron/main/org-sync/org-writer.test.ts` | the loads in [document:165](../packages/desktop/electron/main/document/document.test.ts#L165) and [kept-index.test.ts](../packages/desktop/electron/main/org-sync/kept-index.test.ts); org's expected texts | high | open |
| O4 | [serialize.ts:198](../packages/org/src/serialize.ts#L198) to [serialize.ts:370](../packages/org/src/serialize.ts#L370), [parse.ts:439](../packages/org/src/parse.ts#L439) to [parse.ts:592](../packages/org/src/parse.ts#L592) | coverage | Drawer keys whose writing or reading no test run here holds: on a block, `:CHANGED_BY:`, `:MADE_AT:`, `:GEO:`, `:RADIUS:`, `:QUIET:`, `:ALEPH_ROLE:`, `:SORT:`, `:FILTER_QUERY:`, `:REQUIRED:` and `:LAST_REPEAT:`; on a definition, `:SET_BY:`, `:SUGGEST:`, `:DEFAULT:`, `:INVERSE:`, `:PART_OF:`, `:FROM_PARENT:`, `:ALEPH_ROLE:` and the drawer's `:END:`; on a tag, `:ALEPH_ROLE:` and the spaces between the names `:EXTENDS:` holds. On the reader's side, `parse.ts` keeps survivors on the arms that read 34 keys, these among them. A save that dropped one of them, or a load that misread it, passes every org test and the four desktop files above. | the gap rows of the table above; `grep -c ":SORT:\|:DEFAULT:\|:TASK_FIELD:" packages/org/src/*.test.ts` | nothing found; the desktop's unit tests of each feature (step 6's to read) | high | open |
| O5 | [src-block.ts:11](../packages/org/src/src-block.ts#L11), [note.ts:13](../packages/org/src/note.ts#L13) | coverage | The comma escape's patterns are anchored at a line's start. With the anchor gone, a line of code holding `,*` or `,#+` in its middle (Python's `f(a,*b)`) loses its comma on every load, and a note line likewise; no test has such a line, so the mutant survives. The same holds for an indented planning word in a note read back. | the survivors at those lines | nothing | high | open |
| O6 | [heading-tags.ts:26](../packages/org/src/heading-tags.ts#L26), [heading-tags.ts:34](../packages/org/src/heading-tags.ts#L34) | coverage | A heading with a colon run before its end (`see :x: later`) and a two-space run holding a word that is no tag (`ratio  :1.5:`) are in no test. With the tag pattern unanchored, the first loses the text after the run on load. | the survivors at those lines | nothing | high | open |
| O7 | [timestamp.ts:24](../packages/org/src/timestamp.ts#L24) to [timestamp.ts:106](../packages/org/src/timestamp.ts#L106) | coverage | No test gives a date or time that can't exist (month 13, 30 February, 24:00), an RFC 3339 time with no offset (19 mutants with no coverage), or a drawer with no `:CREATED:` on an id that holds no time. Each check could go and every test would pass; the last would give such a row a creation in 1970. | the survivors in the file: 101 of 207 mutants | nothing | high | open |
| O8 | [merge.ts](../packages/org/src/merge.ts) | coverage | The three-way merge of an edit made outside Aleph while Aleph has one unsaved scores 67.6%: 126 survivors in the list merge when both sides insert or reorder, the choice of a block's lines and parent when both changed, copies, and placing a moved block among its new siblings. [workspace-session.ts](../packages/desktop/electron/main/workspace-session.ts#L2557) calls it at three places. | the survivors in the file | the 14 cases of [merge.test.ts](../packages/org/src/merge.test.ts); the desktop's tests of a live reload, step 6's to read | medium | open |
| O9 | [merge.ts:67](../packages/org/src/merge.ts#L67), [sections.ts:36](../packages/org/src/sections.ts#L36), [version-page.ts:33](../packages/org/src/version-page.ts#L33), [folder.ts:340](../packages/org/src/folder.ts#L340) | redundancy | `headingLevel` and `drawerId`, which read a heading's `:ID:` from under a planning line, are written three times line for line, and a fourth time in the folder's reader. Each copy keeps survivors on the same shapes: a planning line before the drawer, an indented drawer, a drawer left open. | `grep -n "PLANNING.test(lines\[" packages/org/src/*.ts` | each copy by its own file's tests | high | open, for the cleanup |
| O10 | [leaf.test.ts:252](../packages/org/src/leaf.test.ts#L252) | redundancy | Two of the "port-specific guards" hold rules [heading-tags.test.ts](../packages/org/src/heading-tags.test.ts#L47) holds: one space before a colon run, and a run with a space inside. Two cases are its own: a tag with accented letters, and two tags after two spaces. | `sed -n 252,261p packages/org/src/leaf.test.ts` | [heading-tags:17](../packages/org/src/heading-tags.test.ts#L17), [heading-tags:47](../packages/org/src/heading-tags.test.ts#L47), [heading-tags:54](../packages/org/src/heading-tags.test.ts#L54) | high | open |
| O11 | [cut.test.ts:28](../packages/org/src/cut.test.ts#L28), [cut.test.ts:320](../packages/org/src/cut.test.ts#L320), [part.test.ts:734](../packages/org/src/part.test.ts#L734) | redundancy | The seeded generator is written twice, in `cut.test.ts` and `part.test.ts`, and `cut.test.ts`'s workspace starts as a copy of `folder.test.ts`'s. jscpd finds 12 repeated passages in org's tests, 124 lines (2.58%), most of them these and the set-up lines every file repeats. | the jscpd run in How it was measured | an upkeep cost alone: no behaviour depends on it | high | open |
| O12 | [leaf.test.ts:1](../packages/org/src/leaf.test.ts#L1), [parse.test.ts:1](../packages/org/src/parse.test.ts#L1), [later-values.test.ts:1](../packages/org/src/later-values.test.ts#L1) | relevance | Three headers describe what is gone. `leaf.test.ts` and `parse.test.ts` say they are ported verbatim from a Rust module in `packages/desktop/src-tauri`, deleted on 2026-09-22 with the parity bar it served (`a118e778`); their cases hold the TypeScript as it is. `later-values.test.ts` says Aleph writes a field's later values as `:key+:`; since `4f3544b7` (2026-11-24) it writes them as headings, as the file's first case checks. | `git show a118e778 --stat`; `git show 4f3544b7 -- packages/org/src/later-values.test.ts` | the cases themselves | high | open |
| O13 | [cut.ts:428](../packages/org/src/cut.ts#L428), [cut.ts:457](../packages/org/src/cut.ts#L457), [cut.ts:520](../packages/org/src/cut.ts#L520), [sections.ts:131](../packages/org/src/sections.ts#L131) | coverage | `dropSubtree`, `dropAll`, `CutSet` and `scanFile` run in no org test: 47 of `sections.ts`'s mutants and 27 of `cut.ts`'s have no coverage. The desktop's save by heading ([file-scope.ts](../packages/desktop/electron/main/org-sync/file-scope.ts#L614)) and History's scan ([version-scan.ts](../packages/desktop/electron/main/history/version-scan.ts#L64)) call them. | the coverage report; `grep -rn "scanFile\|CutSet" packages/desktop/electron/main` | the writer's walk through `file-scope.ts` and [version-scan.test.ts](../packages/desktop/electron/main/history/version-scan.test.ts); this step ran neither for them | medium | open |
| O14 | [types.ts:245](../packages/org/src/types.ts#L245), [types.ts:316](../packages/org/src/types.ts#L316) | coverage | The lists of Aleph's drawer keys and of the keys Org gives a meaning hold 92 names; a field named after one takes its id in its drawer key. Four names are tested ([leaf.test.ts:110](../packages/org/src/leaf.test.ts#L110)); any of the other 88 could be dropped from the lists and every test would pass. | the survivors in the file | four names by `leaf.test.ts` | medium | open |

### Verdicts by file

A test goes on the delete list only when the ledger names what holds its behaviour now, or shows the behaviour is gone (decision 9). None here qualifies.

| File | Lines | Tests | Verdict | Why |
| --- | --- | --- | --- | --- |
| [aliases.test.ts](../packages/org/src/aliases.test.ts) | 81 | 9 | keep | Holds `:ALIASES:` both ways and its place in the drawer; 90.5% of `aliases.ts` killed |
| [children-tag.test.ts](../packages/org/src/children-tag.test.ts) | 44 | 2 | keep | The only test of `:CHILDREN:` both ways |
| [clippings-tag.test.ts](../packages/org/src/clippings-tag.test.ts) | 48 | 2 | keep | The only test of `:CLIPPINGS:` both ways, and that a row outside Tags writes none |
| [cut.test.ts](../packages/org/src/cut.test.ts) | 467 | 13 | keep | Holds the cut against a scan of the text and E107's spliced cut over 51 seeds; it reads `HeadingCut`'s private lists by a cast, as its oracle needs; shares helpers with two files (O11) |
| [drawer-times.test.ts](../packages/org/src/drawer-times.test.ts) | 131 | 9 | keep | Holds the user's answer of 2026-11-20 (every heading writes `:CREATED:`) and the Calendar's drawers |
| [folder.test.ts](../packages/org/src/folder.test.ts) | 266 | 13 | keep | Holds the cut into files and the join; 75.9% of `folder.ts` killed, its gaps in files edited outside Aleph |
| [fragment.test.ts](../packages/org/src/fragment.test.ts) | 131 | 11 | keep | The only test of a pasted fragment and of `serializeSubtree`'s shapes |
| [heading-line.test.ts](../packages/org/src/heading-line.test.ts) | 26 | 3 | keep | Holds a heading as a load reads it against the parser itself |
| [heading-tags.test.ts](../packages/org/src/heading-tags.test.ts) | 70 | 8 | keep | Holds the two-space rule from a seen data loss; takes the two cases O10 moves |
| [hidden-fields.test.ts](../packages/org/src/hidden-fields.test.ts) | 66 | 4 | keep | The only test of `:HIDDEN:`, and of a day kept for it |
| [home-zone.test.ts](../packages/org/src/home-zone.test.ts) | 93 | 3 | fix | O2: each case checks first that the clock moved, or the package's config names `pool: 'forks'` |
| [inline-code-crosscheck.test.ts](../packages/org/src/inline-code-crosscheck.test.ts) | 99 | 3 | keep | Holds `@aleph/shared`'s `readInline` and `writeInline` against uniorg, which is org's dependency alone; step 4 counts it for shared |
| [later-values.test.ts](../packages/org/src/later-values.test.ts) | 57 | 3 | fix | O12: its header; the reader of `:key+:` it holds stays, for files Emacs writes |
| [leaf.test.ts](../packages/org/src/leaf.test.ts) | 339 | 42 | fix | O10: its two heading-tag guards move into `heading-tags.test.ts`, two cases kept; O12: its header. The other 40 tests hold timestamps, slugs, drawer keys, links and positions, most of them alone |
| [leaner-files.test.ts](../packages/org/src/leaner-files.test.ts) | 149 | 9 | keep | Holds the user's answer at the leaner files' Step 8 |
| [links.test.ts](../packages/org/src/links.test.ts) | 115 | 13 | keep | Holds escaped labels, file links, code and web links in labels, and bare placement lines |
| [merge.test.ts](../packages/org/src/merge.test.ts) | 127 | 14 | keep | The only test of the three-way merge; its gaps are O8 |
| [note.test.ts](../packages/org/src/note.test.ts) | 37 | 4 | keep | Holds the escape both ways; its gap is O5 |
| [parse.test.ts](../packages/org/src/parse.test.ts) | 267 | 29 | fix | O12: its header; the cases hold the scanner's divergences from Org and the read in pieces over the desktop's corpus |
| [part.test.ts](../packages/org/src/part.test.ts) | 743 | 29 | keep | Holds a reload's read in part over the corpus with 40 edits a file and 600 random outlines; 74.4% of `part.ts` killed |
| [properties-outline.test.ts](../packages/org/src/properties-outline.test.ts) | 235 | 16 | keep | Holds the Properties outline both ways; 90.9% of its reader killed |
| [quote-block.test.ts](../packages/org/src/quote-block.test.ts) | 196 | 17 | keep | The only test of quote blocks and `:NOTER_*:` |
| [sections.test.ts](../packages/org/src/sections.test.ts) | 97 | 11 | keep | Holds which blocks a version changed; `scanFile` is O13 |
| [src-block.test.ts](../packages/org/src/src-block.test.ts) | 200 | 17 | keep | Holds code blocks both ways and against uniorg; its gap is O5 |
| [tag-color.test.ts](../packages/org/src/tag-color.test.ts) | 58 | 4 | keep | The only test of `:COLOR:` both ways |
| [tag-field-settings.test.ts](../packages/org/src/tag-field-settings.test.ts) | 48 | 3 | keep | The only test of `:INVERSE_FOR:` and `:PART_OF_FOR:` |
| [task-keyword.test.ts](../packages/org/src/task-keyword.test.ts) | 146 | 13 | keep | Kills every mutant of `task-keyword.ts`; holds the planning line both ways |
| [trash.test.ts](../packages/org/src/trash.test.ts) | 256 | 14 | keep | Holds the trash file's graft, with the Calendar cases two bugs found |
| [uniorg-crosscheck.test.ts](../packages/org/src/uniorg-crosscheck.test.ts) | 149 | 2 | fix | O1: it reads the committed corpus, sets apart the shapes Aleph reads otherwise by design, and quotes no heading of the user's |
| [version-page.test.ts](../packages/org/src/version-page.test.ts) | 71 | 6 | keep | The only test of History's page at a version |

### Against the plan

| The plan said | Step 3 found |
| --- | --- |
| 327 tests in org | 325 in a fresh checkout, 333 on this Mac (O1) |
| Stryker on vitest 3.2.7, from a scratch install with `--ignore-scripts` | It runs, with three settings the plan didn't name: the vitest runner loaded by its path (pnpm keeps it out of Stryker's reach by name), the mutants planted in place (Stryker's sandbox copy loses the desktop's corpus, which `parse.test.ts` and `part.test.ts` read by a relative path), and `pool: "forks"` (O2). Stop condition 5 did not apply |
| 10 to 40 minutes for org | 47 minutes, 149 of the mutants by running past their 10-second limit |
| Check each survivor of `serialize.ts` against `org-writer.test.ts` and the shared walk | Done, and the loads in `kept-index.test.ts`, the desktop's `folder.test.ts` and `document.test.ts` with them, since the writer's walk can't see the serializer alone (O3) |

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

Steps 1 and 3 propose no deletion. The join (step 10) orders this list.

## 10. To fix

From steps 1 and 3. The join completes and orders the list.

| Finding | Test | The fix |
| --- | --- | --- |
| W15 | [devices:1495](../packages/desktop/electron/main/document/devices.test.ts#L1495) | The walk runs with its trash steps once item 108 is fixed. |
| W22 | [outline-edit:1666](../packages/desktop/electron/main/services/outline-edit.test.ts#L1666) | The walk runs on seed `0xc10c` too once item 155 is fixed. |
| W24 | [search-kept:238](../packages/desktop/electron/main/services/search-kept.test.ts#L238), [graph-kept:271](../packages/desktop/electron/main/services/graph-kept.test.ts#L271), [indexer:232](../packages/desktop/electron/main/semantic/indexer.test.ts#L232) | Each compares after every step of a case, as the writer's test does. |
| W25 | [document:156](../packages/desktop/electron/main/document/document.test.ts#L156) | The walk compares after every step, or the ledger records why every tenth is enough. |
| W23 | [engine.md](engine.md), A large write | The rule names [tag-deletion](../packages/desktop/electron/main/services/tag-deletion.test.ts) beside [write-line](../packages/desktop/electron/main/services/write-line.test.ts), or the two cases move. |
| O1 | [uniorg-crosscheck.test.ts](../packages/org/src/uniorg-crosscheck.test.ts) | It reads the committed corpus, sets apart the shapes Aleph reads otherwise by design (the Properties outline, quote and code blocks), and names no heading of the user's. |
| O2 | [home-zone.test.ts](../packages/org/src/home-zone.test.ts), [org-writer:596](../packages/desktop/electron/main/org-sync/org-writer.test.ts#L596) | Each checks that the clock moved before it tests, or org's vitest config names `pool: 'forks'`. |
| O10 | [leaf.test.ts:252](../packages/org/src/leaf.test.ts#L252) | Its two heading-tag guards go; their two cases of their own join [heading-tags.test.ts](../packages/org/src/heading-tags.test.ts). |
| O12 | [leaf.test.ts](../packages/org/src/leaf.test.ts), [parse.test.ts](../packages/org/src/parse.test.ts), [later-values.test.ts](../packages/org/src/later-values.test.ts) | Their headers say what each holds today. |
| O11 | [cut.test.ts](../packages/org/src/cut.test.ts), [part.test.ts](../packages/org/src/part.test.ts) | One seeded generator and one workspace builder for org's tests. |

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

### From step 3 (org)

| Finding | The gap | Before the cleanup |
| --- | --- | --- |
| O3 | The writer's walk loads none of the files it saves. Each of its checks also loads the saved folder into a fresh index and compares it with the index that saved it, as [document:165](../packages/desktop/electron/main/document/document.test.ts#L165) does every 50 steps | yes: the cleanup's passes near the writer lean on this walk |
| O4 | Drawer keys a save could drop or a load misread with no test failing, listed in the finding; a case each, written and read back, in org's tests | no: engine files, which the cleanup leaves until EA15 ends (section 12) |
| O9 | One reader of a heading's `:ID:` for `merge.ts`, `sections.ts`, `version-page.ts` and `folder.ts`, with a test of the shapes each copy misses | no for `merge.ts` and `folder.ts`, engine files (section 12); yes for `sections.ts` and `version-page.ts`, by the plan's item 7, if a pass merges their copies |
| O5 | A line of code and a note line holding `,*` in the middle, read back | the join decides |
| O6 | A colon run before a heading's end, and a two-space run holding a word that is no tag | the join decides |
| O7 | Dates and times that can't exist, RFC 3339 with no offset, an id with no time and no `:CREATED:` | the join decides |
| O8 | The three-way merge: both sides inserting or reordering one list, both changing one block, a moved block among new siblings | no: an engine file (section 12) |
| O13 | `dropSubtree`, `dropAll`, `CutSet` and `scanFile`, each through an org test | no for `cut.ts`, an engine file (section 12); the join decides for `scanFile` |
| O14 | The names in the two key lists, each as a field's name | the join decides |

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

### The instruments (step 2, 2026-12-03)

Step 2 built two instruments and ran neither suite. Both write to the scratchpad or to `docs/quality/`.

- **The inventory.** `pnpm test:inventory`, from the repo root (wired there as `find-similar` is), runs [test-inventory.ts](../scripts/quality/test-inventory.ts) and writes [test-inventory.json](quality/test-inventory.json). The rules are pure functions in [test-inventory-lib.ts](../scripts/quality/test-inventory-lib.ts), held by [test-inventory.test.ts](../scripts/quality/test-inventory.test.ts) (`pnpm test:guarded ../../scripts/quality/test-inventory.test.ts`, from `packages/desktop`). `pnpm test:inventory --check` exits 1 when the file on disk differs from the tree. A run reads tracked files only and holds no clock, so two runs on one commit write the same bytes.
- **Coverage.** `pnpm test:guarded <files> --coverage --coverage.reportsDirectory=$SCRATCH/cov-desktop` in `packages/desktop`; `npx vitest run <files> --coverage --coverage.reportsDirectory=$SCRATCH/cov-org` in `packages/org` and `packages/shared`. Each run writes `coverage-summary.json` and `coverage-final.json`. Each config counts every file under its source folders (the desktop's `electron/` and `src/`, the other two's `src/`), run or not.

What the inventory holds, per test file: area (org, shared, main, renderer, e2e, quality for `scripts/quality`, other for the api, embeddings and site packages and the efficiency probes), lines, test count and full titles (`describe > it`), the repo files it imports directly, its `vi.mock` calls sorted into Electron, Aleph's own modules and packages, whether it holds a walk (`walkOps(`, `SCENARIOS` or `seeded(`), fixed waits (`setTimeout(` and `.waitForTimeout(` calls), raised limits (`test.setTimeout(` and `test.slow(`), fake clocks, first and last commit that touched it, and the frozen lint counts from `eslint-suppressions.json`. Per source file a test imports: those tests, the number of other files that import it, and `onlyTests` when no file outside the tests, their support folders and the probes imports it. Per channel: kind (the bare `READ` and `UPKEEP` entries of `CHANNELS`, else write), the first `namespace.function` call its entry in `registry.ts` makes and that namespace's file, the tests and the specs with a string literal equal to its name, and whether `src/lib/ipc.ts` passes the name as the first argument of a call. Last, the class names the specs look for (selector-shaped string literals, `[class*="x"]` included) that no file under `packages/desktop/src` holds as a token; a class built as `` `chip-${kind}` `` counts as held by its prefix.

Limits of the inventory: imports are direct, so a test that imports a barrel names the barrel; a unit test that calls a service by its function name and never writes the channel's name is not joined to that channel (the step 1 table did that join by service name); `onlyTests` is wrong for a file the app loads by path, which nothing imports; a title built from a variable is kept as written; the git dates follow a file's current path, so a file moved before its tests were written shows the date of the move.

Real counts (2026-12-03): org 30, shared 32, main 225, renderer 132, e2e 251, as the plan expected; also 10 test files under `scripts/quality` (this step's own included) and 23 elsewhere (api, embeddings, site, the probes). The e2e specs hold 1,054 tests and the main process 2,111. 57 mocks in 50 files: 30 of Electron, 24 of Aleph's own modules, 3 of packages. 28 files hold a walk. 913 fixed waits and 17 raised limits in the specs; 24 files use a fake clock. 199 channels (97 read, 9 upkeep, 93 write); `src/lib/ipc.ts` calls all 199. 5 of the 461 class names the specs look for are held nowhere in the renderer (`calendar-title`, `property-value-suggest`, `references-subsection-header`, `row-origin-mark`, `webp`), each in one spec; the plan's rough 7 of 423 came from a looser reading of the literals. Smoke runs with `--coverage` on one small test file in each package wrote `coverage-summary.json`.

### org (step 3, 2026-12-03)

Step 3 ran its tests in two scratch worktrees of `e5a0b74d`, outside the repository, with no measuring lock held and no other vitest run on the Mac; the repository gained nothing but this ledger. `$SCRATCH` is the session's scratchpad.

- **The reading.** Each of the 30 files whole, with `git log --format='%h %ad %s' -- <file>`. The history check: a script listed, for each commit that touched an org test, the assertion lines it removed and added (`git show -U0 <commit> -- <file>`), and each commit that removed more than it added was read against the decision its message cites: `87df6afc` (the leaner files' Step 8, the user's answer), `1af8610d` (`docs/plans/no-legacy-paths.md`), `11460a0e` (the old trails removed with their feature) and `a118e778` (the Rust oracle deleted with the Rust). None loosened a test to make it pass. No commit changed org's tests alone.
- **The scratch copy.** `git worktree add --detach $SCRATCH/mut-org main`, then `pnpm install --frozen-lockfile --ignore-scripts --filter "@aleph/org..."` there (3.5 s), and `pnpm vitest run --coverage --coverage.reportsDirectory=$SCRATCH/cov-org` in its `packages/org`: 325 passed, the cross-check skipped. Coverage by file from `coverage-summary.json` and the unrun lines from `coverage-final.json`.
- **Mutation testing.** In the scratch copy's `packages/org`: `pnpm add -D --ignore-scripts @stryker-mutator/core@10.1.1 @stryker-mutator/vitest-runner@10.1.1`, and a `stryker.config.json` with `testRunner: "vitest"`, `mutate: ["src/**/*.ts", "!src/**/*.test.ts"]`, `coverageAnalysis: "perTest"`, `concurrency: 4`, `timeoutMS: 10000`, the json and html reporters, and three settings found by running: `plugins: ["./node_modules/@stryker-mutator/vitest-runner/dist/src/index.js"]` (by name, pnpm's layout hides the runner from Stryker: "no TestRunner plugins were loaded"), `inPlace: true` (Stryker's sandbox copy loses the desktop's corpus, which two org tests read by a relative path: the first dry run failed on it), and `vitest: { pool: "forks" }` (under Stryker's default `threads` pool the dry run failed in `home-zone.test.ts`, O2). Then `caffeinate -i node_modules/.bin/stryker run` in the background: 6,870 mutants in 47 minutes. The report, `reports/mutation/mutation.json`, was read by a script that lists each survivor with its line, its mutator, the code it replaced and the replacement.
- **The survivors read.** Grouped by file and line, each group's lines read in the source. The groups of the table above and their counts come from one map of lines to groups, which a script checked leaves no survivor out.
- **The survivors of `serialize.ts` against the desktop.** A second worktree, `git worktree add --detach $SCRATCH/desk-org main`, given its dependencies by `bash packages/desktop/scripts/worktree-deps.sh`. A script planted each survivor in that worktree's `packages/org/src/serialize.ts`, ran `bash scripts/vitest-guarded.sh electron/main/org-sync/org-writer.test.ts electron/main/org-sync/kept-index.test.ts electron/main/org-sync/folder.test.ts electron/main/document/document.test.ts --bail=1 -t <pattern>` in its `packages/desktop`, recorded the exit code and the first failing test, and put the file back, waiting a few seconds between runs so another session's guarded run could take the lock. The pattern leaves out the writer's three long walks and the document tests that load no files (about 13 seconds a run, 124 for the writer's file whole). A second pass ran the 150 held mutants against `org-writer.test.ts` alone, with the same pattern, and a sample of 15 gaps at the walk's own lines against `org-writer.test.ts` with its long walks in (`-t '^(?!.*handed over).*'`, about 73 seconds a run). The three passes took about 2 hours 40 minutes of guarded runs.
- **Redundancy.** `jscpd` from a scratch config (`minTokens` 50, `minLines` 5, the repository's values) over `packages/org/src` with the pattern `**/*.test.ts`: 12 clones, 124 lines of 4,812.
- **The cross-check's files.** `git check-ignore -v ACME.org workspace.org ACME.org.bak.org ACME.org.bak2.org` names `.gitignore`'s `/*.org`. `node_modules/.bin/vitest run src/uniorg-crosscheck.test.ts` in the main checkout's `packages/org`, its output cut to the pass lines so no line of those files was printed: 8 passed. A copy of the test pointed at `packages/desktop/electron/main/org-sync/corpus/workspace`, run in the scratch worktree and deleted: 4 of 18 failed.
- **The pool.** `node_modules/.bin/vitest run src/home-zone.test.ts --pool=threads` in the scratch copy: 2 of 3 failed; with `--pool=forks`, 3 passed.
- Both worktrees were removed at the end with `git worktree remove --force`.
