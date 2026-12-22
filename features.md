# Features

## Write and organise

### Outliner
Everything you write in Aleph is a node, whether it's one line or a whole book, and nodes nest inside each other as deep as you need. Any node can open as a page of its own, so a line on today's page can grow into a whole project without being moved.

![A project open as a page, with its properties, five tasks and a node of decisions](https://macedotavares.github.io/aleph/screenshots/crop-outline-light.png)

![A book page with its Author, Status, Rating and Finished properties](https://macedotavares.github.io/aleph/screenshots/crop-tags-light.png)

### Tags and properties
A tag says what a node is. It can bring its own properties, so every book you tag has an author, a status and a rating to fill in. A tag can also hold a template, and its content is added to each node you tag.

![Thursday 17 December in the Calendar, with morning notes and a call](https://macedotavares.github.io/aleph/screenshots/crop-day-light.png)

### Calendar
Every day has a page of its own, where you can write before you know where a note belongs. The notes of a call can stay on the day it happened and also sit under their project, because one node can have several places.

![A trip budget whose formulas add up the nodes under it](https://macedotavares.github.io/aleph/screenshots/crop-formulas-light.png)

### Formulas
You can write a formula in any node, with the syntax you know from Excel. In this trip budget, the total adds up the costs above it.

## Find and connect

### Graph
The graph draws your notes as dots and the links between them as lines. The colours come from your tags, so people, places and books are easy to tell apart.

![The graph: notes, people, places and the links between them](https://macedotavares.github.io/aleph/screenshots/crop-graph-light.png)

### Search
Cmd+F searches your whole workspace as you type, and it allows for typos. It can also look for notes that are close in meaning to what you typed, and it does that on your own computer.

[Recording: Global search in Aleph: the word catalogue is typed with a mistake, the Quiet Rooms catalogue is found, and Enter opens it](https://macedotavares.github.io/aleph/clips/search-light.mp4)

![A search node with its conditions and its live results](https://macedotavares.github.io/aleph/screenshots/crop-search-light.png)

### Search nodes
A search node keeps a question and its answers together, such as the books you haven't read yet. You choose the conditions once, and the results change along with your notes.

![Trails between a book and a project, with the nodes along each path](https://macedotavares.github.io/aleph/screenshots/crop-trails-light.png)

### Trails
Pick a starting node and a destination, and Aleph lists the paths that connect them. Each step says how one node is related to the next, for example by a mention or by a similar meaning.

![The Map zoomed in on Bristol, with pins where notes were made](https://macedotavares.github.io/aleph/screenshots/crop-map-light.png)

### Map
The map shows where your notes were taken, and groups the ones that sit close together. You can search it for a place, and zoom in to see what else is around. Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

## Read and look back

![A PDF open in Aleph, with a sentence selected and a button to clip it](https://macedotavares.github.io/aleph/screenshots/crop-pdf-light.png)

### PDF clippings
You can read PDFs inside Aleph. A passage you clip becomes a note of its own, with an arrow that takes you back to its page. Aleph marks each clipping on the page whenever you open the PDF there.

![An earlier version of a node, with buttons to step through versions and restore one](https://macedotavares.github.io/aleph/screenshots/crop-history-light.png)

### History
Aleph keeps the past versions of your notes. You can open any node's page as it was, step back through its versions, and restore the one you want.

## Make it yours

![A page with a cover, an emoji icon and a warm accent colour](https://macedotavares.github.io/aleph/screenshots/crop-customisation-light.png)

### Customisation
Aleph has a light and a dark theme, and you can change the accent colour and the tint of the window. Any page can have a cover and an emoji.

### Pinned, recents, tabs and side pane
Pin the nodes you return to, and they stay in the sidebar above the ones you opened last. Tabs and a side pane let you keep several pages open at once.

![Pinned nodes, recents, three tabs and a side pane open at once](https://macedotavares.github.io/aleph/screenshots/feature-pinned-recents-tabs-sidepane-light.png)

## Beyond the app

### Emacs
Your notes are Org files, so Emacs opens them without any help from Aleph. For people who use Emacs, I also made [a free package](https://github.com/macedotavares/aleph/tree/main/packages/emacs) that lays the workspace out the way Aleph does, with the sidebar, the calendar's days and your search nodes, and lets you follow links from note to note. You can keep reading and editing your workspace with it even if you stop using Aleph. The laid-out view is read-only, so you can't damage a file by accident. To edit a file, press `C-x C-q` to see it as it's written, and press the same keys to go back. If you still use Aleph, it picks up your edits.

### Phone
I'm also making an iPhone companion for quick captures and edits. It's coming soon, and the [roadmap](https://macedotavares.github.io/aleph/roadmap) says what it can do so far.

## More features

**Writing and structure**
- **Clones.** The same node can sit under several parents, and editing it under any of them changes it everywhere.
- **Inverse relations.** When a property points to another node, that node can list everything that points to it, under a name you choose. A book whose Author property points to a person, for example, appears on that person's page under Books.
- **Bi-directional linking.** Every node shows where it's mentioned or cloned.
- **Alternative views.** A page can show its nodes as continuous text, and a list can lay its children out as tabs or cards.
- **Sort, filter and group** any outline or search.
- **Unlinked mentions and related nodes.** At the bottom of each page, Aleph lists the nodes that mention its name without a link, and the nodes closest to it in meaning that nothing links to yet.
- **Long outlines.** The path to the node you're in stays at the top as you scroll, and one command folds every branch except the one you're working in.
- **Code snippets** with syntax highlighting and a copy button.
- **Kept web pages.** Keep a copy of any web page in your workspace: a picture of it, the page itself in one file that opens offline, and a link to its copy on the Wayback Machine.

**Tags, properties and tasks**
- **Tasks.** Any node can become a task with a checkbox, and its parent shows how many of its tasks are done. Tasks can also repeat.
- **Tag inheritance.** A tag can extend another tag and inherit its properties and template.
- **Property options.** A property can be required, start with a default, copy its value from the parent, or be worked out by a formula. A date property can also record when a task was ticked.
- **Calendar tags.** Choose one tag for the calendar's years, one for its months and one for its days. Each new year, month or day then starts from its tag's template.
- **Dates in plain words.** Aleph understands dates such as "next Friday" and links each one to that day's page.

**Finding things**
- **Command palette and slash commands.** Find any action by its name in one box, or type / in a node to pick one.
- **Search by location.** When you turn on Locations in Settings, each new note records where you wrote it. A search for notes made in England then also finds the ones made in Bristol, because Aleph knows that Bristol is part of England.
- **Trash.** Deleted nodes wait in the Trash, and you can restore them from there.

**Files and attachments**
- **Attachments.** Drop in images, audio, video and PDFs. They're saved in your workspace folder, beside your notes.
- **Plain Org files.** Your notes live in a folder you own, and Emacs or any text editor can open them. When you change a file outside Aleph, Aleph picks up the change.
- **Sync between computers** through any synced folder: iCloud, Dropbox, OneDrive or Syncthing.
- **Print and export** a page as PDF, Markdown or Word.

**Around the app**
- **Quick capture.** A global shortcut adds a note to today's page from any app.
- **Custom shortcuts.** Rebind any key.
- **Text settings.** Adjust text size and page width.
- **Private.** Aleph has no accounts, and I run no server that sees your notes. It goes online to check for updates, and otherwise only when you ask it to, for example to show a link's preview, keep a copy of a web page or show the map in detail.
- **Links from other apps.** Every node has an aleph:// address, and opening it from any app takes you to that node in Aleph.
- **Connect an AI assistant.** A switch in Settings lets AI assistants read and write your workspace through MCP, and every change they make can be undone.
- **Automatic updates.** The Mac app downloads new versions by itself and installs each one the next time you quit and reopen Aleph.

## Get Aleph for your Mac

Aleph is free, and there's no account to create. Your notes go into a folder you choose.

[Download for Mac](https://macedotavares.github.io/aleph/download) [See the roadmap](https://macedotavares.github.io/aleph/roadmap)
