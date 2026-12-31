# Changelog

_Every release is also on [GitHub](https://github.com/macedotavares/aleph/releases)._

## Aleph 0.1.84 · 31 December 2026

This release stops the usage reports that earlier versions of Aleph collected for Microsoft, and the section below explains what they held. It also lets you zoom an image with a click, keeps a long title or row reading as one paragraph beside its icon, and fixes a way the same row could appear twice when two copies of Aleph used one folder.

[Download Aleph](https://alephweb.org/download)

### Usage reports in earlier versions

Aleph's search finds notes by meaning with a small model that runs on your computer, through a library made by Microsoft. I found this week that the library has Microsoft's usage reporting switched on by default on Mac and Linux, and that Aleph never switched it off. Every version anyone could download, 0.1.77 to 0.1.83, was affected.

- **What it collected:** each time the model loaded, the library saved a device ID and a list of events in a folder on your computer, ready to send to Microsoft. The events held your computer's model and chip, the version of macOS or Linux, the name of the model's file, and session times and counts.
- **What it didn't collect:** no text from your notes, no file names and no folder paths.
- **Whether it was sent:** I didn't see an upload happen, but the library holds Microsoft's address for one, so it's safest to assume the reports reached Microsoft.
- **What 0.1.84 does:** it switches the reporting off before the model loads, and a test fails if it ever comes back. I didn't find the reporting in the Windows version of the library.
- **What you can do:** delete the folder it left. On a Mac it is `~/Library/Application Support/Microsoft/DeveloperTools/.onnxruntime`. If another app on your computer uses the same library, it may write there again.

I'm sorry this went out unnoticed. Aleph keeps your notes on your computer, and it shouldn't have reported anything about you without asking.

### What's new

- **Zoom an image with a click.** In the image viewer, a click zooms in around the pointer and Option-click zooms out. The mouse wheel zooms too, and a drag moves a zoomed picture. Every step lands on a round size such as 50%, 100% or 200%, so you can always reach the picture's own size.
- **The viewers open from where you pressed.** An image or a PDF grows out of the place you opened it from, and shrinks back there when you close it.
- **Remove link on any web link,** including one Aleph made from an address you typed or pasted.
- **A property from another workspace.** Pasting rows copied from another workspace brings their properties under their own names.
- **Keyboard shortcuts:** choosing a key that another action already uses asks before taking it, and the app's menus show the keys you chose.

### What's better

- **Long titles and rows with an icon** wrap as one paragraph, their later lines starting under the icon. A task's box does the same.
- **Settings** shows only what you can change. Facts about your setup are in About.
- **The Claude Desktop row** in Settings says whether Claude can reach Aleph, and says Off when AI apps are switched off.
- **Enter is quicker:** the new row appears in the same frame, even right after a click, and a paste or Tab pressed straight after Enter lands in the new row.
- **Pickers** take what you typed when you press Enter at once, and an Escape right after Enter no longer undoes the pick.
- **Formulas** that take a while to work out wait until you stop typing. A formula in the sidebar's Pinned or Recent shows its name once, on one line.
- **Narrow windows:** the main column never gets narrower than the sidebar, a page's title uses its full width, and a path that has no room for its last name ends in an ellipsis.
- **Toolbars** fade out when you click elsewhere.
- **Restore in History** keeps the values you typed into a node's properties since that version, and is faster on large pages.
- **Saving** on a computer that reads the files another computer writes is quicker after a large change.

### What's fixed

- **The same row appearing twice** after a tag moved it while two copies of Aleph had one folder open.
- **A field's value** that could be lost when two computers caught up with each other in a certain order.
- **Dragging a row with a row under it selected** keeps the second under the first where you drop them.
- **Filters:** adding a list's first filter no longer empties a list further down the page.
- **Files edited outside Aleph** on an older version are now merged with what Aleph wrote since, at the next open and on close.
- **What you just typed** is kept when you quit, close a window or switch workspace, in dates, Other names and every field that saves when you leave it.
- **Text sent to an app and back:** a text Claude or another connected app reads and writes back keeps its links, a formula it writes becomes a formula, and a row Claude writes says Claude.
- **Printing:** a page with a cover prints without the cover's buttons, and a page printed as it opens waits until it has finished loading.
- **A row's icon** stands on its name's line, and a task's box sits in the middle of its title's first line.
- **The map:** a place you searched for can be dropped without adding it, and the card's × lines up with the place's name.

## Aleph 0.1.83 · 30 December 2026

This release lets you set a property on many rows at once, export a single node from its menu, and give a tag an icon that every node with that tag shows. Writing mode now glides to the line you're writing instead of jumping, and several fixes keep your rows in place after a crash.

[Download Aleph](https://alephweb.org/download)

### What's new

- **Set a property on many rows.** Select rows and choose Set property in the toolbar, or right-click one of them. The list shows every property, the ones the rows already hold first, and you can create a new one there. The value reaches every selected row, including rows that never had that property, and one undo takes it all back.
- **Export a node.** Right-click a node and choose Export… to print it or save it as PDF, Markdown or Word, with everything under it. The page you're on stays open.
- **A tag's icon.** Give a tag an icon on its page, and every node with that tag shows it before its name, in its row, in links to it and at the top of its page. A node with an icon of its own keeps its own.
- **Remove link.** Right-click a link to a node and choose Remove link to keep its words as plain text. The node it pointed to stays where it is.

### What's better

- **Writing mode glides.** When you press Enter or move the cursor, the page glides to keep the line you're writing at its height. It used to jump.
- **Escape in writing mode.** In a page's title, the first Escape takes the cursor out of the title and the second leaves writing mode. View… in writing mode now shows the page's view options.
- **The Graph and fields.** A field's options are drawn like any other value, and they hide with their field when you untick it. A search, or Show in graph, now tells you which option is hiding the node you asked for.
- **Sorted, grouped and filtered lists.** A row you add, or move in with Tab or Shift+Tab, stays where you put it until you next open the page. A row you add inside a group takes that group's value.
- **Menus.** Every entry of the right-click menu has an icon, and an entry in the Trash offers only what makes sense for a deleted node. The text toolbar's Link to a node button shows an @, as typing a link does.
- **Cards** under a row end with a + to add one, as a page of cards does.
- **Files kept online only.** Picking a file that a sync service keeps online only no longer freezes the window while it downloads.
- **Updates to the browser engine Aleph is built on**, with its security fixes.

### What's fixed

- **After a crash:** a row you had just typed, or just moved, is put back in its place the next time Aleph starts, and Aleph reads your files again after a crash that came between a reload and the save after it.
- **Two rows moved under each other** at the same moment, on two computers, now both stay.
- **History:** Restore now brings back a row's other places, its links and its properties in five cases where it missed them.
- **Rows on days from a Template:** a row you drop beside one of them stays there, and Enter between two of them keeps the new row where you made it.
- **A name ending in ]:** a node whose name was a link label ending in a bracket no longer gains an invisible character.
- **A connected app's tick:** when an app such as Claude ticks a repeating task and you undo it, the task's dates go back too.
- **Other names:** a name added while the editor was still reading the last one now joins the others.
- **Pictures:** a picture that sync has just brought from another computer is no longer listed as unused.
- **Clean up** no longer waits for ever on a computer you haven't used for 90 days.
- **The Notebook** is called Notebook everywhere it's listed, Cloned in included.
- **Renaming a workspace:** Settings shows the rename's warning only once the folder has been renamed.

### Known issues

- **Web links made by themselves:** a web link Aleph made from an address you typed or pasted can't be removed yet. One made with the toolbar's Add link can.
- **Undo after setting a tag's icon:** the first Cmd+Z can take away the row you typed just before it, and the second takes the icon.
- **A node's icon** sits a little low beside its row's text.

## Aleph 0.1.82 · 28 December 2026

This release fixes two ways a row could be lost when you use Aleph on more than one computer, so please update all of them. It also makes Aleph work better with files that iCloud, OneDrive or Nextcloud keeps online only, and keeps the whole Graph in view.

[Download Aleph](https://alephweb.org/download)

### What's better

- **The Graph stays in view.** When you open the Graph or switch one of its options, every node comes to rest inside the window, and the nodes and the view move there together in one movement. If you move or zoom the view yourself, Aleph leaves it where you put it. Zoom to fit brings the whole Graph back.
- **History for the Notebook and the Library.** Right-click the title of either page to open its History, so you can bring back a row you took out of the Notebook. History in the command palette also works now when the cursor isn't in a row, on these two pages, on a node's page and on a day, a month or a year.
- **Files kept online only.** When a sync service keeps some of your workspace's files online only, Aleph uses its own copy of the ones that haven't changed, so opening the workspace needs fewer downloads. If it has to prepare the workspace again, the window stays free and shows the progress.

### What's fixed

- **Several computers:** two problems could lose a row you had just typed. One happened when a sync service such as Nextcloud took the file with today's edits offline while you were still writing. The other happened when a computer restarted after it had received only part of an edit, because it then deleted the row on your other computers too. A computer that still runs an older version can cause the second problem, which is why every computer needs this update. Thank you to [@sandbranch](https://github.com/sandbranch), who found the loss by testing with two computers in [#4](https://github.com/macedotavares/aleph/issues/4).
- **Renaming a workspace:** if a rename couldn't finish, Aleph stopped reading changes from your other computers until you opened it again. It now carries on.
- **History and online-only files:** when the file that holds a month's History is online only, Aleph waits for it and never writes over it.
- **Other names:** a name you added very quickly after opening Other names… could replace the names the node already had. It now joins them.
- **Ticking a task:** if you had typed your own text or link in the property that a tick sets, it now goes to the Trash when you tick the task, and undo brings it back. It also stays in place when the task is completed outside Aleph.
- **Undoing a connected app's tick:** when an app such as Claude ticks a task and you undo it, the task's status goes back to what it was. A status of Doing used to come back as Todo.
- **Writing mode:** the coloured line that leads to the row you're writing in now has one even colour. Each part of it used to start darker.
- **Tags in Emacs:** if you put a tag under a row in Emacs, Aleph now saves it there as a link and keeps the tag itself in one place.

### Known issues

- **A slow first start with Nextcloud or ownCloud:** on a new computer where one of these services keeps your workspace's folder online only, Aleph can wait two minutes for files it can't download before it offers Open now. If you choose "Make always available locally" for the folder before you open it, Aleph finds the files it needs.

## Aleph 0.1.81 · 27 December 2026

This release lets you start writing mode on Today, brings History to Windows, and fixes several ways an edit could go missing when another app or computer writes to your files at the same moment.

[Download Aleph](https://alephweb.org/download)

### What's new

- **History on Windows.** Aleph for Windows now keeps earlier versions of your notes, as it already does on the Mac and on Linux. Earlier Windows releases kept none, so your History starts when you install this one.
- **Choose whether the Graph shows properties.** The Graph's card has a Show properties switch, which shows or hides the lines that come from properties. The list where you untick single properties is there while the switch is on. Links in your text always show now, so the Show links switch is gone.
- **See a formula's value from a link to it.** When you rest the pointer on a link to a formula, a tooltip shows its value. A formula you open as a page also shows its name and value in the title.

### What's better

- **Writing mode.** The other rows now fade slowly as they dim and come back, where most of the change used to happen at once. On a day's page, the title dims with the rows and its Previous day, Today and Next day buttons are hidden.
- **The Graph's options.** The nodes, lines and labels you turn off now fade out.
- **Opening a search or an old version.** A search page arrives with its settings and results already in place, also when you switch tabs or go back. History no longer shows an empty page for a moment as you move between versions.
- **Formulas over long lists.** Formulas that compare or filter a very long list take less time to update as you type.
- **When a workspace can't open.** The message now names the file or folder that Aleph couldn't read and gives the reason.

### What's fixed

- **Writing mode on Today:** writing mode now starts on Today and in the continuous calendar. On pages that can't use it, such as the Library and the Graph, its item in the View menu is grey.
- **Properties in writing mode:** a property you type in a row, such as "When:: Friday", stays in the row's text, because writing mode doesn't show properties. Add property… leaves writing mode, so you can see the property you're filling. With rows selected, the first Escape clears the selection and the second leaves writing mode.
- **Online-only files in Nextcloud and ownCloud:** when one of these services keeps a month's file online only, Aleph keeps its rows and no longer writes a second copy beside it. If the file is still missing after about a minute, a message names the service and explains how to keep the folder on your computer.
- **Pictures in iCloud on macOS 13:** a picture or attachment that iCloud keeps online only is now downloaded when a page needs it. It used to show as missing.
- **Filling a property from a link:** when a property's button above the table carries an @, clicking the property's name now adds the linked node too. Before, only a click on the @ did.
- **Typing on long pages:** what you type right after pressing Enter stays in the new row.
- **Several apps or computers:** I fixed a group of rare problems that could lose an edit, or part of a page, when Emacs, a sync service or another of your computers wrote to the same files as Aleph. A heading that one side deletes while the other writes under it now comes back with all its rows.
- **Clean up:** it now also waits for what another computer wrote while it was out of step, so it can't list that computer's pictures as unused.
- **History:** after you follow a link in an old version of a page, Older and Newer step through the page you opened. A message you've answered no longer appears again when the version changes.
- **Deleted pages:** a page that's deleted for good from another window or computer leaves the screen straight away.
- **Links to nodes on Windows and Linux:** an aleph:// link that starts Aleph now opens its node.

### Known issues

- **A slow first start with Nextcloud or ownCloud:** on a new computer where one of these services keeps your workspace's folder online only, Aleph can wait two minutes for files it can't download before it offers Open now. If you choose "Make always available locally" for the folder before you open it, Aleph finds the files it needs.

### Windows and Linux

From this release on, the Windows and Linux files come out together with the Mac version, on the [releases page](https://github.com/macedotavares/aleph/releases). All of them are built from the same code.

## Aleph 0.1.80 · 26 December 2026

This release adds a writing mode, a weekly review and a one-click setup for Claude Desktop, and it makes Aleph much faster on very long pages.

[Download Aleph](https://alephweb.org/download)

### What's new

- **Write with everything else out of the way.** Writing mode shows one node on its own, without the sidebar, the tabs or the properties. The line you're typing stays at the same height in the window, and the other rows are dimmed while you write. They come back when you scroll, and dim again at the next key you press. You start it from the View menu or the command palette, and Escape leaves it.
- **Look back at your week.** The weekly review lists the tasks you finished and the nodes you made, grouped by tag, and the pages you opened on two days or more. You can open it from the Calendar or the command palette, and step back to earlier weeks. Aleph remembers which pages you opened for 14 days, so that last list is empty for older weeks.
- **Connect Claude Desktop with one click.** On the Mac, Settings › Connections has a Set up button that adds Aleph to Claude Desktop's settings, so there's nothing to copy by hand any more. Claude needs to be quit and opened again afterwards. The same row tells you when Claude has connected, and lets you take Aleph out again.
- **Fill a property from the links in your text.** When a node's text links to something that one of its empty properties accepts, an @ appears in that property. If you've written "Kickoff with @Dana" in a meeting, one click on the @ adds Dana to its Attendees. Aleph asks you to choose when there's more than one way to fill it.
- **See which property joins two nodes in the Graph.** A property's line now points from the node to its value and carries the property's name, both when you hover over a node and when you zoom in. The Graph's card can also hide the lines that come from links in your text, or the lines of any property you untick.
- **Number the rows of a list.** View… has a Numbers switch that numbers each row and the rows under it (1, 2, 2.1). In Document, only the headings are numbered. The numbers are included when you export to Markdown or Word.
- **Drag rows to another tab.** Rows you drop on a tab go to the end of its page while you stay on the page you're on. Hold Option as you drop them to keep the originals where they are and show the same nodes in both places.

### What's better

- **Very long pages.** Typing, pressing Enter and saving are much faster on pages with tens of thousands of rows, because Aleph now reads and writes only the part of the page that changed.
- **Places you've named.** If you name a spot that one of your places already covers, Aleph uses that place again, or asks whether the new name is another name for it. You can also remove a place from Settings › Places, which now lists only the places you named yourself.
- **Renaming a workspace.** A new name in Settings › Workspace also renames the workspace's folder. If you rename the folder in Finder, Aleph finds it under its new name and carries on.
- **Easier to read.** Small text such as property names, paths and task counts is darker in the light theme and lighter in the dark one, and Aleph's colours now follow the Mac's Increase Contrast setting.
- **Deleting rows.** A row with other rows under it disappears as soon as you delete it, and undo brings them all back together.
- **Opening Aleph.** If your workspace's folder is slow to answer, for example while macOS asks whether Aleph may read your Documents folder, the window now appears and says what it's waiting for.
- **Weeks start on Monday.** The date picker's weeks now start on Monday, and so do the weekly review's.
- **Smoother movement.** Zoom to fit in the Graph, zooming in a PDF and filtering a list all move more smoothly.

### What's fixed

- **Typing:** text you type right after pressing Enter now lands in the new row, even when Aleph is busy, and an = typed there starts a formula.
- **Files:** if a month's file disappears from your workspace's folder, for example while a sync service is moving it, Aleph keeps its nodes and writes the file again after about a minute. A line typed in Emacs directly under a year or a month is kept.
- **Several computers:** an edit that can't be saved for your other computers straight away is sent later. A node you write under one that another computer has deleted goes to the Trash, where you can restore it. Clean up waits until all your computers are in step before it removes unused files.
- **Properties:** removing a value can always be undone, and typing a link over a value takes one undo. Undoing a tag also removes the nodes it made for its values.
- **Formulas:** every formula in a loop shows #REF!, whichever one Aleph works out first.
- **Keyboard:** Escape closes only the topmost panel, the first letter you type in a list of suggestions is no longer lost, and after you select rows with the mouse, ↑ goes to the first of them and ↓ to the last.
- **Graph:** when you switch an option in the Graph's card, such as Show tags, the nodes and their labels now move smoothly together from the first moment until they come to rest, and the tags, lines and labels it adds fade in. Before, the nodes moved in a few jumps and the tags appeared all at once.
- **Calendar:** the continuous calendar opens with today in its place and no longer shifts as its days load.
- **Links and files in a page's title:** clicking a file or right-clicking a web link there does the same as it does in a row.
- **Search by meaning on Windows and Linux:** on some older processors it suggested nodes that had nothing to do with each other. Thank you to [@sandbranch](https://github.com/sandbranch), who found the cause and fixed it in [#5](https://github.com/macedotavares/aleph/pull/5). The fix comes with a new search model, so every computer prepares search by meaning once more after this update.

### Known issues

- **Writing mode doesn't start on Today:** Aleph opens on Today, and writing mode does nothing there or in the continuous calendar. Open any other node or the Notebook first, and then start it. The next release fixes this.
- **Online-only files in Nextcloud and ownCloud:** this affects Nextcloud on Linux and ownCloud versions 2 to 6. If a month's file is online-only when you first open 0.1.80, Aleph writes its own copy of the file beside the small stand-in file that the sync service keeps there. The service may then upload that copy or keep it as a conflict copy. Aleph doesn't lose any of your notes when this happens, and iCloud isn't affected. To avoid it, make your workspace's folder available offline before you update. I'll fix this in the next release.
- **No History on Windows yet:** the Windows version can't keep earlier versions of your notes, because it looks for the program that stores them in the wrong place. Please keep your own backup if you try Aleph on Windows.

### Windows and Linux

The Windows and Linux files are built after the Mac version is released, so they appear on the [releases page](https://github.com/macedotavares/aleph/releases) a little later. They're built from the same code as the Mac version.

### iPhone

There's still no download for the iPhone companion. If you build it onto your phone from the [repository](https://github.com/macedotavares/aleph), its first screen now opens with the Calendar and the Notebook side by side, and a search field sits at the foot of every screen. Search lists your recent searches before you type. A tap on a tag opens the tag's page, and a node's properties show as a table you can fold. The phone also shows the numbers of a numbered list.

## Aleph 0.1.79 · 24 December 2026

This release is mostly fixes on the Mac, many of them to deleting and restoring nodes, and the Mac now prepares much more of your workspace for the iPhone companion.

[Download Aleph](https://alephweb.org/download)

### What's better

- **Settings arrives whole.** Switching to another Settings page shows the whole page at once, with no empty frame first.
- **Tabs open with their title.** A tab opened with Open in new tab shows its page's title from its first moment, and the other tabs slide along smoothly as one opens or closes.
- **A lighter start on the Notebook.** When Aleph opens on the Notebook, a node that shows in two places is read once, and the first node you unfold unfolds at the same pace as every one after it.
- **The arrow keys after a selection.** With rows selected, ↑, ↓ and Enter put the cursor back in a row, as they did before the toolbar for selected rows arrived.
- **Tooltips.** A tooltip's last line never holds a single word on its own.

### What's fixed

- **Trash and Restore:** a deleted node keeps its places in the order they had, and Restore gives a value back the label it showed. A row whose pin you take off goes to the Trash with the row it sits under. After Delete everywhere, a value that named the deleted node reads the same in Aleph and after a reload.
- **Properties and values:** a value keeps its label when you type its name, change the kind of its row, undo, or reload the workspace. Hiding a property clears the values it made, and undoing a tick on a task leaves nothing behind.
- **Files:** a name or a link label that contains Org's special characters reads back exactly as you wrote it.
- **Windows:** a window whose page stops responding draws its page again and never stays blank.
- **Links:** you can select a web link in a page's title, and Remove link works there.
- **Graph:** a node with two tags keeps the same colour after the index is rebuilt, and the Graph's card and its Tuning open smoothly.
- **Lists:** a group heading and a shown property write a date the way its property is set to show it, and a yes/no as Yes or No.
- **Menus:** a menu that opens under a still pointer keeps its highlight on the top match, and a closed menu leaves nothing behind.
- **Connections:** an app you connect to Aleph puts the rows it writes into a day in the right place among the day's Template rows, and undoing its property change leaves nothing behind.

### iPhone

There's no download for the iPhone companion yet. If you build it onto your phone from the [repository](https://github.com/macedotavares/aleph), it now shows pictures, PDFs, videos and web link cards under their rows. It also draws Cards lists, coloured code and the fields Aleph fills in, lists a page's relations and unlinked mentions as the Mac does, and opens a heavy workspace ready to search within a second. The Mac prepares all of this for the phone each time it saves.

## Aleph 0.1.78 · 22 December 2026

This release teaches formulas to read the rest of your outline, and lets a tag write the text of every node that has it.

[Download Aleph](https://alephweb.org/download)

### What's new

- **Build a node's text from its properties.** A tag's Text can be set to Formula, and then its formula writes the text of each node with the tag: you type the start, such as "Kickoff", and the formula adds the rest from that node's properties.
- **Get a list from a formula.** A formula's result can be a list, which Aleph shows under the formula's node, and FILTER, SORT, SORTBY, UNIQUE and LET work on lists as they do in a spreadsheet.
- **Read the nodes around a node.** Formulas can read the nodes beside a node, above it, under it and linking to it, so `=SUM(SIBLINGS[Hours])` adds up the Hours property of the nodes beside the formula.
- **Find the day a node belongs to.** DAYOF gives the day in the Calendar that a node sits under.
- **Work with text in formulas.** There are 23 new text functions, among them TEXTSPLIT, which cuts a text into a list of pieces, and REGEX, which finds a pattern.
- **Give any node any property.** A node can hold a property that none of its tags defines, added from the node's menu or typed under it as `Owner:: Dana`, and search finds it like any other property.
- **Use your workspace in Emacs.** A free [Emacs package](https://github.com/macedotavares/aleph/tree/main/packages/emacs) lays a workspace out the way Aleph does, with its days, its Library and the results of your search nodes, and works without Aleph installed. One key, `C-x C-q`, turns a file back into its Org text so you can edit it, and Aleph picks up the edits.

### What's better

- **Tags in formulas.** A tag you link inside a formula shows its #, as it does everywhere else.
- **Icons and checkboxes.** A node's icon sits level with its text, and the checkboxes of yes/no properties use the accent colour.

### What's fixed

- **Cards:** a click on the empty part of a card's title opens its page and leaves no cursor behind in the card.
- **Graph:** the preview that Option opens stays open while the pointer moves onto it.
- **Files:** a node whose text starts with a space, and a property that points to a node with Org's special characters in its name, come back the same after a save and a reload. So does a month renamed in another app.
- **History:** a version's date and the line under it sit together, level with Older and Newer.
- **Tags:** a node's tags are listed in name order everywhere.
- **Search nodes:** a folded search node with no results no longer looks as if it hides nodes.
- **Properties:** a property you added by hand leaves the table as soon as you remove it.
- **Formulas:** the list of suggestions offers SIBLINGS, ANCESTORS, CHILDREN and ABOVE at the start of a formula.

### Linux

The Linux builds are about half the size, the `.deb` installs the system libraries Aleph needs, and there are new builds for ARM computers. Thank you to [@sandbranch](https://github.com/sandbranch), who made all of this in [#1](https://github.com/macedotavares/aleph/pull/1), Aleph's first outside contribution.

## Aleph 0.1.77 · 18 December 2026

This is the first version of Aleph that anyone can download. It's an early release, and version 1.0 comes after it. Aleph is a free and open-source outliner that keeps your notes as plain files in a folder on your computer.

[Download Aleph](https://alephweb.org/download)

### What's new

- **Write in an outline.** Every line is a node you can nest under another. Any node can turn into a page, a tag, a property, a search node or a link.
- **Show one node in several places.** A node can sit under several parents, and you can edit it from any of them. There's only ever one node, so an edit in one place is already in all the others.
- **Tag anything.** Type # to give a node a tag. A tag has its own page with properties, a template, a colour and a parent tag, so every node with that tag gets the same properties and the same template.
- **Search by words and by meaning.** Cmd+F finds nodes despite typos and accents. Search by meaning runs on your Mac, so nothing you write leaves it.
- **Plain files you own.** Your notes are Org files in a folder. Emacs or any text editor can open them, and Aleph picks up the changes you make there without ever writing over them. If the folder is synced with iCloud, Dropbox, OneDrive or Syncthing, every computer that opens it sees the same notes.
- **A signed download that updates itself.** Aleph is signed and has been checked by Apple (notarized), so macOS opens it without a warning. It downloads new versions by itself and installs each one the next time you quit and reopen Aleph.
- **Private.** Aleph has no accounts, and I run no server that sees your notes.

Everything else Aleph does is described on the [Features page](https://alephweb.org/features).

### Not here yet

- You can't publish nodes, share them or edit together with someone yet. Those come in phases 3 and 4.
- There's no import from other tools yet, and no way to export a whole workspace at once.
- Search results can't be shown as a table yet.
- The iPhone companion can read and search your workspace and add quick notes. It can't edit yet.
- Builds for Windows and Linux exist, and nobody has tested them yet. The Mac app is the one to use today.
