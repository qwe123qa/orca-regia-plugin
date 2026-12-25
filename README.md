# Regia Office

[繁體中文說明](#繁體中文摘要)

> **Read this first**
>
> - **An unofficial fork.** Regia Office is based on [Regia by cryptosecco](https://github.com/cryptosecco/orca-regia-plugin). It is not made or endorsed by its author, nor by Orca. Problems with this version belong in [this repository](https://github.com/qwe123qa/orca-regia-plugin), not in the original one.
> - **It runs its own code with your account's permissions.** It calls the Orca CLI and reads `~/.orca/bots`. Orca shows a warning about this when you install it, and installs nothing until you approve. See "What it is allowed to do".
> - **Used for real on macOS only.** On Windows and Linux this version has only been through automated tests that simulate those systems.

A control room for your [Orca](https://github.com/stablyai/orca) bots, in a panel of the right sidebar. It answers four questions without opening a chat: what is waiting on you, what is in the queue, who is working on what, and how work flows between bots, workers and pull requests.

It only shows, with one exception you turn on yourself: if you pick a bot, or "the bot that asked", in the Queue's **Send choices to** menu, a click on an option of a question sends your choice to that bot (with "the bot that asked", the one whose item it is), once. With nobody picked (the default) it sends nothing, ever. It never writes to an agent or a terminal, never answers an item by itself, and never presses a permission for you. Any other click takes Orca to a chat, a terminal or a workspace; a click on a chat link opens that chat with `orca bot chats open` (see "What a click opens").

![The Overview: you at the top, Atlas holding the queue, five other bots, three workers and the pull requests, with amber lines where something waits on you](assets/overview-dark.webp)

The pictures on this page are mock-ups on invented bots and projects.

## What you get

| View | What it shows |
|---|---|
| **Overview** | A diagram of who hands work to whom: you, the bots, the agents each bot started, the pull requests. Dashes flow toward whoever receives the work; amber means something waits on you, red that something failed. With no queue bot set, a line goes from you straight to each bot, blue while the bot or one of its workers is working, red when one of them ended with an error, amber when it waits on you (amber comes before red, red before blue), and the Queue and the Office stand at the sides as shortcuts to their views; with one set, that bot is the centre the work goes through. Each agent a bot started has its own card, whatever workspace it runs in. A bot is working when any of its chats is. A bot that has something waiting on you and is working meanwhile says both ("working · 1 waiting on you"): its card stays amber, with a blue edge; failures are written on the card too, and under the diagram a line gives their total when there are any. Below it, the recent messages in one list, newest first: the last question and answer of every open chat of your bots (click one to open the chat), and the mail between bots, coordinators and workers, subject and first line. Filter by chats or agents, and the mail by type. A request is marked as yours only when Orca says a person sent it; otherwise the row names the automation, the bot or the worker it came from, or says the sender is unknown. A dot and bold text mark a conversation whose last answer you have not read; mail between agents is never unread, as there is no chat to open. The title counts them, the "unread" switch, in the second row of filters under "all" and "conversations", lists all of them and nothing else, and "mark all as read" clears them. A message is read once you click it (or open its chat from anywhere in the panel) or write in that chat again. On a new installation the starting point is set by the plugin's worker, in the background, the first time the Orca CLI answers: what was there by then counts as read, and what arrives later is unread, also before you first open the panel. The plugin cannot tell what you read directly in Orca. |
| **Queue** | "Decide now": up to five items that wait on your answer, each question with its options as buttons (the recommended one marked). Then every open item in lanes, by priority and deadline: click one to open its chat, or the triangle beside it to read its question here. See "Choices" below for what a button does. |
| **Office** | A map seen from above: one room per project, one avatar per bot and agent. A bot is one avatar however many chats it has, showing its most active one; the workers it started are agents of their own. Who is working sits at a desk, who waits on you has a question mark, who does both types with a question mark, the others rest on the couch. Avatars also have two expressions: who has waited on you past the reminder time (30 minutes when the reminder is off) dozes off (Zzz), and who has an error smokes until it is gone. When an item closes as done, three small fireworks (a rocket goes up, bursts, and its sparks fall and fade, two seconds in all) go off in the room of its project (on its bot, when no room matches): once per item, never for what was done before you opened the panel. With three errors or more at once, the rooms that have one catch fire until the errors are two or fewer: flames up from the floor and along the side walls, sparks, smoke and a flickering red light, bigger with one, two, or three errors and more in that room. The fire burns behind the faces and the names, and takes no clicks. **Test the fire for 5 seconds**, in the same box, shows the biggest one without any error: only on screen, nothing is changed or sent. **Office expressions and effects**, in the **preferences** box, turns all of them off; with reduced motion the fire stands still and there are no fireworks. A click on an avatar opens its card, with the button for its chat or terminal. The same agents as a list are one click away ("list"). Below the rooms, one card per bot: what it is doing now, its open items, the agents it started, its next automation, the last thing it said. Click an open item to open its chat; one button opens or folds all the cards. |
| **To do** | Your own list. Write a line and press Enter; it is linked to the chat you last wrote in, unless you pick another one or none. Each entry has its chat (a click opens it), when you added it, and buttons to edit (the text and the linked chat) and delete it. Drag a line (or its handle on the left; by touch, only the handle) to put it where you want; from the keyboard, focus the handle and press the up and down arrows. The order is saved at once. The menu of chats is grouped by bot, in the order of Orca's sidebar, with the six most recent open chats of each. Checked ones go under "Completed", which folds and can be cleared. The small list button on a chat in the recent messages, and on an item of the Queue, adds it here with its title and its chat. If the chat is closed later, the entry stays and says so. |
| **Automations** | Everything Orca runs by itself, by bot: whether it is enabled, how it starts (the schedule in words, or the event), its next run, how the last one went and, if it failed, which kind of failure it was (the text of the error can repeat an event, so it is not shown: `orca automations runs --id <id>` has it), and the chat it runs in. Under the last run, its result: the start of the bot's last reply (Orca gives the first 200 characters), three lines that open on a click, and a link to the chat of that run. The reply is shown only when it is surely of that run; otherwise there is only the link. At the top: the one that ran last, when and how it went, how many runs are left today, the next one, and failures in the last 7 days. The tab shows a red "✗ 2" while there are failed runs you have not seen, until you open it. Read only: nothing here creates, changes or starts an automation. |
| **Context** | Only with a state file that carries it (see "The optional state file"): bots and agents together, fullest context window first, with marks at 60% and 80%. Those the file has no number for are listed at the bottom with a dash. |
| **Overlaps** | Only with a state file set: which files two or more agents are touching at the same time, and which folders are shared or used by one agent alone. |

The line at the bottom of every view says how many agents there are, how many are working and, when there are any, how many ended with an error (and, with a state file, how many overlaps there are). When there are unread messages it says how many, and a click there goes to the recent messages in the Overview, filtered to those. The filters on top of the Office give the count for each state (working, waiting on you, in error) and show only those agents. Providers are shown by the mark of the CLI the agent runs where the vendor's rules allow it (the `>_` of Codex, the mark of Grok CLI), and by a plain shape with the provider's name written next to it otherwise (Claude, Gemini). The name of the CLI is in the tooltip, and on top of an agent's card in the Office when its CLI has no mark of its own ("Claude Code", "Gemini CLI", "OpenCode"); when it is not known, or a provider's agents run more than one, the provider's name stays. See "CLI marks" below.

The header stays silent while everything arrives: a line appears only when a source stops answering. Long explanations sit behind "how to read this". A status bar item shows how many decisions wait ("Regia Office · 3 to decide · 1 today · 2 unread") and how many conversations have an answer you have not read. Unread messages never change its colour and never notify. Regia Office does not notify you of a new question: Orca already does.

It sends two notifications of its own, each once, also across a restart:

- **Something has waited on you for too long** (30 minutes; 10, 60 or off in the **preferences** box): it names the bot, the matter and how long it has waited. The status bar item turns red, with the longest wait, until nothing is past that time. A thing you answered that waits again is a new wait.
- **A run of an automation failed**: its name, its bot and the kind of failure, never the text of the error. Failures of the same automation within 10 minutes of the last notification are put together in the next one, with their number. What had failed before this version was installed is not reported.

The setting **Notify about long waits and failed automations** turns them off; the colours and the mark on the tab stay. What happens while it is off is not sent when you turn it on again.

If you run third-party code in an audit sandbox that writes status files (see "The audit sandbox" below), the panel shows it: a lock on whoever is running something, a fenced **Sandbox** room in the Office that they walk into while the run goes, a red flash at every blocked attempt, and on a click the run itself, live, then its log. Without such a sandbox none of this appears.

The **language** section of the **preferences** box (the gear in the top bar), picks English, Traditional Chinese, or the language of Orca (the default: Traditional Chinese when Orca is in any Chinese, English otherwise).

The panel updates by itself every few seconds, follows Orca's light or dark theme, and stops its animations when your system asks to reduce motion. Its colours come in four templates, picked in the **preferences** box (the gear in the top bar) (see "Colors" below).

| | |
|---|---|
| ![The Queue: decisions to take now with their options, and every open item in lanes by project](assets/queue-dark.webp) | ![The Office: a map with one room per project and one avatar per bot and agent, and below it the first bot's card](assets/office-dark.webp) |
| ![The Office with four errors: three rooms on fire, with flames and smoke, and the agents in error marked in red](assets/office-fire-dark.webp) | ![The To do list: five entries, four of them linked to a bot's chat, and two completed ones](assets/todo-dark.webp) |
| ![The Automations: the latest run, what is left today, the next run and the failures of the last 7 days, then two cards with schedule and last result](assets/automations-dark.webp) | ![The Overview in the light theme](assets/overview-light.webp) |

## Install

```sh
orca plugin install qwe123qa/orca-regia-plugin --json
```

Orca answers with what the plugin would be granted and a command to approve it. Read that list (it is the one below), then run the command it prints. To try it from a folder while you change it: `orca plugin dev load <folder> --json`.

The plugin's id is `regia-office`. It is a separate plugin from the original Regia, not an update of it.

Needs Orca 1.4.259 or newer. In English and Traditional Chinese.

## With a paired Orca server

If Orca on this computer is the window and a paired Orca server holds your bots and projects, the plugin can read the server too. **It is off until you turn it on.** When Orca knows a paired server, a **Paired servers** menu appears at the bottom of the Overview: off (the default), every one, or one of them. The pick is kept in the plugin's own storage; picking sends nothing to any bot. While it is off, the bots of a server are listed with nothing about them, and the plugin asks the server nothing itself, except when you click one of its bots (see below). A bot or an agent that lives on a server carries a small server mark next to its name, on its card and on its avatar.

With a server picked, the plugin runs the same read commands against it (`--environment <name>`): a bot's items, work and chats from the server the bot lives on, and workspaces, messages, orchestration workers and automations from this computer and from every server picked, joined. The effort of orchestration workers (`orchestration worker-show`) is asked on this computer only: a server's workers show their platform and model without it. Which servers exist it learns from Orca's CLI (`bot list`, and what `worktree ps` says it left out). A bot of a server with the same name as one of yours is told apart by the server mark.

- **What you click about a bot of a server goes to that server, or nowhere.** The question is read again there and your choice is sent there, and only to a bot on the same computer as the item: an item's number means something only where the item is. Otherwise nothing is sent and the card says why. A click that opens a chat or a tab opens the server's own, never one of this computer with the same path. Orca's workspace list often leaves paired servers out: the id to open comes from that server's `worktree ps`, and never leaves the worker. A git worktree of a server, which Orca does not open yet, opens its bot's home instead, and the panel says so. A click on a bot of a server opens its chat also while that server is off in the menu: the worker then asks that one server for its tabs (`worktree ps`), once, to find the bot's home.
- **A server that does not answer** is named in the header once it has been silent for a minute; one that never answered since the panel started is named at once. Its bots and what they had stay on screen as they were last read, marked “not updated” from the first missed read, and it is not asked again for a minute, or until Orca's bot list finds it again ("refresh" asks it anyway). Silent means its own lists (workspaces, messages, workers, automations) did not answer, or it cannot be reached. One slow read about one bot (a bot with hundreds of chats) is not silence: that bot and that read are skipped for a minute, and the rest of the server is read as usual. A choice already sent to it is remembered meanwhile, and a question you were already told about does not notify you again when the server comes back. If the panel starts while the server is silent, there is nothing read yet to keep.
- A command to a server crosses the network, so those run up to six at a time; commands to this computer still run one after another. Each read of a round is given 30 seconds; after the first one that runs out, the rest of that round to the same computer gets 10. A round that takes long is not a stopped one: "Not updating" shows only when no new picture has come for 30 seconds plus twice the time the last round took, five minutes at most.
- Not shown for a server's bots: their pictures, which are files on the server.

## Platform and model

Agents, bots, their workers and the Queue's items carry a small label with what they run on, such as "Claude · Opus 5.5"; the exact id and the effort are in the tooltip. The **platform and model** section of the **preferences** box (the gear in the top bar), turns the labels off or makes them long ("Claude Code · claude-opus-5-5 · effort xhigh"). The model comes from the optional state file, or from Orca for orchestration workers. When neither says, the label shows the platform alone: nothing is guessed.

## Colors

The **colors** section of the **preferences** box (the gear in the top bar), picks the panel's colour template. The change shows at once, without reloading the panel.

- **Classic** (the default): the dark terminal look of the dark pictures above, on light paper when Orca is light.
- **Orca**: the colours of Orca around the panel. It reads the theme variables Orca passes to its panels, so it follows Orca's light or dark theme and any change to it, live; the status colours are Orca's own.
- **Terminal**: green phosphor on a dark screen, whatever Orca's theme.
- **High contrast**: black on white, or white on black when Orca is dark; text at 7:1 or more, for bright light.

Text keeps a contrast of at least 4.5:1 (WCAG AA) in Orca, Terminal and High contrast, and in Terminal and High contrast the red, amber, green and blue of the states stay apart with the common colour blindnesses too. The pick is kept in the plugin's own storage, like the other preferences in that box; it is not a setting, so it adds nothing to what you approved.

## What it is allowed to do

It is a full-access plugin (`trusted-worker`): part of it is Node code that runs with your user account. It has to be, because Orca's plugin API has no way to list bots, their items or the messages between agents; the plugin gets those by running Orca's own CLI (`orca`; on Linux `orca-ide`).

It asks Orca for six capabilities:

| Capability | Used for |
|---|---|
| `workspace:read` | listing workspaces, to take you to one on a click; hearing when one changes |
| `agent:read` | hearing when an agent's status changes. The CLI is read on the plugin's own timer, so an event does not start a read of its own |
| `workspace:write` | the click: show a workspace, focus a terminal, show the right sidebar. Nothing else is written |
| `notifications:show` | the desktop notifications; a setting turns them off |
| `storage:own` | remembering which waits and which failed runs you were already told about, after how long to remind you, which lanes you collapsed, which bot receives your choices, which paired servers you read, your to-do list (its text, and the chat each entry is linked to), which recent messages you have read (the starting point, then ids and times, at most 500, never the text), the colour template and how platform and model show, the panel's language and the last known language of Orca, whether the Office expressions and effects are on, which bot cards are open, which choices were already sent, the teams corrected by hand in earlier versions and which bots were seen writing to each other |
| `settings:own` | reading the settings below |

### What it reads

- **The Orca CLI**, from a fixed list of thirteen read commands, one at a time except `worker-show`, which runs in the background, two at most at once: `bot list`, `repo list` (the order of your projects), `bot item list` (the open items, and in turn the last 50 with the closed ones, used only to name who writes in the mail and to know how an item ended: read at once when one leaves the open ones), `bot work list`, `bot chats`, `worktree ps`, `automations list`, `automations runs --limit 100` (how the last runs went) and `automations runs --id <id> --limit 1` (once, for an automation that is not among those), `orchestration inbox`, `orchestration worker-list`, `orchestration worker-show --dispatch <id> --full` (in the background, once for each dispatch of this computer that `worker-list` lists with its agent, the 24 most recent at most, for the effort its worker was started with; never while platform and model are hidden in **preferences**), and `bot item show <number>` (only right before sending a choice). A bot enters a command only by its id; a dispatch only by the id `worker-list` gives it; a paired server only by its name or id, and only once you picked it in the **Paired servers** menu. On Linux the CLI is `orca-ide`; plain `orca` there is the GNOME screen reader, and the plugin never runs it.
- **`~/.orca/bots/<bot>/bot.json`**, for the bot's id, name and avatar; and the bot's uploaded picture in that folder, if it has one (up to 1 MB, checked to be a real image, links refused).
- **Orca's own mascot pictures**, from the Orca app on your machine, for bots that use one. The plugin does not ship them.
- **Orca's own list of the bots on your paired servers, only when `bot list` shows a bot that lives on one.** The CLI lists those bots without their picture, and the bot's folder is on the server. The Orca app on this computer keeps the list for its sidebar in its local storage (`Local Storage/leveldb` in Orca's data folder, entries named `orca.bots.pairedHostList…`). The plugin reads those files as bytes (only `NNNNNN.log` and `NNNNNN.ldb`, up to 8 MB each), keeps the entries with that name, and takes each bot's id, name and avatar from them. Nothing else in that storage is decoded or kept. With no bot on a paired server, the folder is never opened.
- **`~/orca/sandbox/`, only if that folder exists**: the status files in `attive/` (only `*.json`, up to 64 kB each, links refused) and, when you open a finished run, its log in `registri/` (only a `.log` file named by that run's status file, up to 512 kB). See "The audit sandbox". If the folder is not there, nothing in it is read or watched.
- **Nothing else.** In particular, no file of your projects.

Messages between agents are read whole by the worker and cut to subject and first line before anything is shown or stored. Of a bot's chats the panel gets the last request and the last answer, and of an agent its last answer and the tool it is using, each cut to one short line; nothing of these is stored by the plugin, written to its log or put in a notification.

Of an automation, the panel gets its name, its schedule or the name of its event, its times, how its runs went and the kind of a failure. The event filters, the content of the events, and the output and error text that Orca keeps for each run are dropped as soon as the CLI answers: they never reach the panel, the log, a notification or the storage. The **result** shown under the last run is not that output: it is the start of the bot's last reply in the chat of that run, the same text `bot chats` and `worktree ps` give for any chat. It is shown in the panel only, and never logged, notified or stored. The instructions of an automation stay only in the memory of the plugin's worker, to recognise them in a chat and leave them out: they never reach the panel, the log, a notification or the storage. In a chat an automation runs in, the last request is shown only when Orca says a person wrote it and it has nothing of those instructions; otherwise only the bot's answer is. When the automations cannot be read, what was read stays good for ten minutes; after that, in every chat, only the requests Orca says a person wrote are shown, and the others say why they are not. Terminal previews are dropped.

The notification of a long wait names the bot and the matter, which can be the title of an item; the one of a failed automation gives its name, its bot and the kind of failure.

Your to-do list stays in the plugin's own storage: the panel reads and writes it by itself, the worker does not look at it, and its text goes to no log and no bot.

### What it sends, and only when you ask

One command writes, and only when you picked a bot, or "the bot that asked", in the Queue's **Send choices to** menu and you click an option of a question: `orca orchestration send --from regia --to bot:<id> [--item <number>] --type status --subject "Regia Office · choice · item <number>" --body-file -`. It sends a status message to that bot (in the item's chat when the item is that bot's and that chat is not a group of bots', in its Home chat otherwise) with the item, the question, the option you clicked with its exact label, and the time. The text comes only from the item as Orca has it, read again a moment before; the message body goes on standard input, never on the command line. No capability covers this: it is the CLI the plugin already runs. For an item of a bot on a paired server the same command carries `--environment <server>` and runs there. See "Choices".

### What a click opens

A click on an agent, a workspace or a terminal goes through Orca's plugin API (`terminal.focus`, `workspace.open`). A click on a chat link ("open chat", "answer in <bot>'s chat", a bot in the Office or in the diagram) runs one more command of the fixed list, and only then: `orca bot chats open <chat id> --bot <bot id> --focus`. It gives that chat its tab in the bot's workspace again, also when Orca had closed it, and brings it to the front. It sends nothing to the bot. The bot's id comes from `bot list`, the chat id from the item, the recent message or the to-do entry you clicked or, for a bot in the diagram and for "open chat" on its card, from the chat that has been waiting on you longest (an item's, or a session of the bot in `worktree ps`), else the one that started a worker that failed, else the one it is working in, else its Home chat in `bot chats`; each must have the shape of an id, or the command does not run. For a bot on a paired server the command carries `--environment <server>`, and the bot's workspace is opened too. If Orca does not have the command yet (it is missing from older versions), refuses or does not answer within 10 seconds, the click opens the bot's workspace as it did before 0.9.7, and a note on screen says why.

### What it never does

- No network of its own: it makes no request to any server, and Orca's panel frame has no network anyway. Orca's CLI talks to your paired Orca servers when it lists bots; the plugin asks it to read them, or to send them a choice, only for the servers you pick.
- No telemetry, analytics or tracking of any kind.
- No dependencies: no package is installed, nothing is downloaded, there is no build step.
- No writing outside its own storage in Orca. It creates and changes no file.

## Settings

Everything works with nothing set. Settings → Plugins → Regia Office:

| Setting | Default | What it does |
|---|---|---|
| **Bot that holds the queue** | empty | If one bot orchestrates the others, write its name or id: the Queue becomes that bot's items, in lanes by project. Empty: the Queue shows the open items of every bot, in one lane per bot. |
| **Read priority and project from item titles** | on | See "Titles" below. Off: titles are shown as they are. |
| **Project order** | empty | Project names separated by commas, in the order you want their lanes. Others follow alphabetically. |
| **Animations** | follow the system | "Off" stops them always. |
| **Notify about long waits and failed automations** | on | Off: no desktop notification of any kind. The colours stay. |
| **Slow refresh, in seconds** | 20 | While the panel is open, the queue, agent states and messages are re-read 4 seconds after the previous read ends; everything else in turns, and this is about how long a full turn takes (10 to 300; longer when a read takes long). With no panel open the CLI is read once a minute, so the status bar and notifications can lag by up to a minute; opening the panel reads again at once. |
| **Bots not there yet** | empty | Names shown dashed in the diagram until a bot with that name exists. |
| **State file (optional)** | empty | See "The optional state file" below. Empty: off. |
| **Orca CLI executable** | empty | Only if the CLI is somewhere unusual. Empty: the CLI of the Orca app on this machine, then the PATH (`orca`; on Linux `orca-ide`, because a plain `orca` there is the GNOME screen reader and the plugin never runs it). |

### Choices

In the Queue every option of a question is a button, one per line, with the recommended one marked. An item with several questions gets one group of buttons per question.

The bot that receives your choices is picked in the Queue, in the **Send choices to** menu under "Decide now": nobody (the default), the bot that asked, or one of your bots. The pick is kept in the plugin's own storage; picking a bot sends nothing.

- **Nobody picked (the default).** Nothing is sent. A click marks your choice on the card, copies the answer to the clipboard when the panel is allowed to ("Item 12: One more review round"), and opens the chat of the bot that asked, where you paste or write it.
- **A bot picked.** A click sends your choice to that bot as a status message, once: the item, the question, the option with its exact label, the time. The plugin first reads the item again; if the question changed or the item no longer waits on you, nothing is sent and the card says so. While it goes out and afterwards the buttons of that question are off; the card shows "Sending…", then "✓ Sent to <bot> at 10:42", or "Not sent: <why>" and you can try again. A choice is remembered (in the plugin's storage) until the item stops waiting on you or asks something else, so a double click, a second panel or a restart never sends it twice. The card stays until the bot updates the item.
- **The bot that asked.** The same, but each choice goes to the bot whose item it is: a choice on Atlas's item to Atlas, one on Sage's item to Sage. Use it when several bots ask you things and each keeps its own items. With paired servers read, an item of a server goes to its bot on that server.
- **Where the message lands.** A choice on the receiving bot's own item goes to the item's chat. When that chat belongs to a group of bots, which takes mail only from its members, it goes to the bot's Home chat instead, with the item's number in the subject and the body. A choice on another bot's item goes to the receiving bot's Home chat, with the owner named.
- **Create bot cards.** When an item that waits on you mentions a Create bot card and has no options of its own, the Queue shows a note on it: Orca draws that card only in the bot's chat, so the note's button opens that bot in Orca, like the item's own link. The chat's title is a hint, not a promise: the card is in the chat the bot posted it from. The proposed bot's name is shown only when the text gives it with `--name` or in bold right after "proposed"; the note is found by its English words.
- It is up to the bot to record the choice on the item; Orca gives plugins no way to answer an item for you. Nothing is ever chosen for you, not even the recommended option.
- A question you can answer with several options sends each option on its own.

### Teams

**Teams.** With more than one team the Office splits the bots' room into one per team and groups the bot cards by team, and, when a queue bot is set, the diagram becomes a tree with one frame per team instead of a single centre. Orca's CLI does not say which team a bot belongs to, so the panel proposes the teams from what it already reads, strongest signal first:

1. bots that are members of the same group chat in Orca (`bot chats` lists it for each member);
2. bots that wrote to each other (the connected groups of `orchestration inbox`; only mail between two bots counts);
3. bots with a workspace in the same project (`worktree ps`);
4. bots left alone stay with the other lone bots of the same computer.

A weaker signal brings a lone bot into a team but never merges two teams. The bots are split only on strong evidence: at least one group chat, or at least two sets of bots that write among themselves and not to each other. One orchestrator writing to some of the bots, a shared project or a second computer separates nobody: then there is one team, "All bots", and the panel looks as it did before teams existed. Who wrote to whom is remembered in the plugin's storage, because the CLI only returns the last 40 messages and teams would otherwise dissolve by themselves.

### Titles

If you (or the bot that keeps your queue) write item titles like this, the Queue sorts them by priority and deadline and groups them by project:

```text
🔴 Website · Approve the pricing page · ⏰ 24/12 17:00
```

| Part | Meaning |
|---|---|
| the dot | 🔴 today or overdue, 🟠 within 3 days, 🟡 this week, ⚪ whenever |
| `Website` | the project, up to the first `·` |
| `⏰ 24/12 17:00` | an optional deadline: day/month, and optionally the time. `⏰ 24/12` means by the end of that day |

A deadline of today, or one already passed, moves the item to the top whatever its dot says. A title written any other way is left exactly as it is, with no priority and no project: nothing is guessed. Dates are day first, then month.

### The audit sandbox

There is no setting for it. At every round the worker looks whether `~/orca/sandbox/` exists; if it does not, that is the end of it: no file is read, no folder is watched, and the panel shows no room, lock, count or error about it.

If it exists, the worker reads, and only reads, what a sandbox tool keeps there while it runs third-party code:

- `attive/<id>.json`, one per run in progress, removed when the run ends. `<id>` is `<yyyymmdd-hhmmss>-<name>-<pid>` and must match the `id` field. Fields: `stato` (`avvio`, `in_corso`, `chiusura`), `pid` (the run's process: a file whose process is gone is ignored), `agente`, `bot`, `terminale` (the Orca terminal handle, which ties the run to an agent in the Office), `worktree`, `workspace`, `scheda`, `cartella`, `comando`, `nome`, `inizio` (ISO time), `rete` (`si` or `no`), `dominio`, `tempo_max`, `cpu_max`, `mem_max_mb`, `bloccati` (attempts blocked so far), `memoria_mb`, `processi`, `secondi`, `registro` (the path of the log, of which only the file name is used). Missing or `null` fields stay empty. `*.json.tmp` files are ignored.
- `registri/<name>.log`, the log written when a run ends, read only when you open that run.

A run that ends stays in the Office for a quarter of an hour, so its log can still be opened. The plugin never writes, deletes or launches anything there. The format comes from a small macOS sandbox script (Seatbelt) we use for audits; it is not a standard and may change.

### The optional state file

Orca's CLI and plugin API tell the plugin which agents exist and what state they are in. For orchestration workers, `orchestration worker-list` also gives the agent and its model, and `orchestration worker-show` the effort it was started with (a dispatch that reuses a worker already running in the same terminal launches nothing, so it shows the effort of the dispatch that started that worker, with the same agent and model); for every other agent they do not tell which model it runs, nor how full its context window is or which files it touches. If you have a tool that writes that to a JSON file, give its path here and the Office gains model, effort, context and cache for each agent, and one more view, **Overlaps**, shows when two agents touch the same files.

If the file also carries the context window (`contesto` and `finestra` below) of at least one agent, the panel shows it wherever that agent is:

- a ring on the frame of its picture, in the Overview, the Office map and the Office list: it fills clockwise from the bottom-left corner, green below 60%, amber from 60%, red from 80%, with the number next to it;
- one more view, **Context**, with everybody in order.

An agent without both numbers has no ring and no percentage: nothing is estimated. Without a state file, or with one that carries no context, none of this appears, and nothing else is read to find out.

A bot can have several chats, and its picture shows the most active one. Its ring and number are meant to be those of its **Home chat**: the one session in its folder whose `nome` is `Home`, as Orca titles that chat (Claude Code adds two words when the name is taken, `Home-quiet-river`). The bot's other sessions that carry both numbers get a row of their own, named after them and marked "other chat of …" in Context. The bot has no number when no session is its Home, or when two are.

An earlier Home whose process is still running has the same name, so `orca bot chats` is used to tell it apart, with the session's `fermoDaSecondi`: a session that has been idle (no sub-agent at work) since more than two minutes before the Home chat last moved is not taken as the Home, and while the Home chat has not been used yet only a session working since it was opened is. What the CLI said is set aside when it could not be read again for ten minutes. This is a judgement from names and times, since the file carries no chat id: without `fermoDaSecondi`, or with an earlier Home that is still working or stopped only moments before, its number can show as the bot's.

If that file stops being written (its `aggiornato` time is more than a minute old), the panel says so: a red band on top of every view and a red status bar item, "State file stopped", with since when. Its last data stays on screen, marked "not updated since 10:53", while agent states keep coming from the Orca CLI. Restart whatever writes the file, or clear the setting.

Without a state file set none of this exists: nothing is missing from the other views, no file is looked for, and no warning about it is ever shown.

#### What the file holds

While the file is fresh, the rooms and the agents of the Office are the ones it lists, with the states it gives: write every agent you want to see there, not only the ones you have numbers for. When it stops, they come from the Orca CLI again.

The names are Italian, like the rest of the code, and the states are the words below, exactly as written. Every field is optional unless it says otherwise; a missing or `null` one stays empty in the panel. It is not a standard and may change: the code that reads it is `normaMotore` in `src/norma.ts`.

| Field | Meaning |
|---|---|
| `aggiornato` | **required**: when the file was written, as an ISO time or in milliseconds. Rewrite the file at least once a minute, even when nothing changed. Write it to another name and rename it, so that it is never read half-written |
| `progetti` | the rooms of the Office: a list of `{ "nome", "schede", "agenti" }`. `schede` is a list of tab names (or of `{ "nome" }`) |
| `incroci` | the overlaps: a list of `{ "tipo", "percorso", "agenti" }`, with the names of the agents that touch that path |

Each agent in `agenti`:

| Field | Meaning |
|---|---|
| `nome` | its name. For a bot's Home chat write `Home` (or `Home-two-words`): it is the session the bot's context window is read from |
| `stato` | `al lavoro` (working), `aspetta te` (waiting on you), `errore` (error), `finito` (done), `fermo` (idle, the default) |
| `contesto` | **for the context window**: the tokens in the context now, a number above zero |
| `finestra` | **for the context window**: how many tokens the model's window holds, a number above zero |
| `terminaleOrca` | the Orca terminal handle (`term_…`, as `orca terminal list` prints it): it ties the agent to its terminal, so that a click goes there |
| `cartella` | its working folder, as a full path. A session whose folder is in `~/.orca/bots/<bot>` is that bot |
| `tipo` | `interattiva` or `in background` for a Claude Code session; `agente <name>` for another CLI (`agente codex`) |
| `modello`, `sforzo` | the model; the effort: `low`, `medium`, `high`, `xhigh`, `max` |
| `dettaglio`, `domanda` | what it is doing, in a line; what it is asking you |
| `fermoDaSecondi` | for how many seconds it has been in this state |
| `cacheScadeTraSecondi` | in how many seconds its prompt cache expires; negative: it expired that long ago |
| `subAgentiAttivi`, `subAgentiConclusi` | a list with one entry per sub-agent at work; how many have finished. An entry can be a short line of text (`"builder: Write the migration"`) or an object with any of `tipo` (its agent type), `descrizione`, `modello` and `daSecondi` (for how many seconds it has been running); Claude Code's own names, `subagent_type`, `description` and `model`, are read too. Each one is a line under the count on the agent's card: what it is, then its model and how long, when given. Six lines at most reach the panel and four are shown, with "+N more" after them. Entries of any other kind only count |
| `tocca` | the files it touches: paths, or `{ "percorso" }` |
| `ruolo` | a word shown next to its kind |

An example, with everything invented:

```json
{
  "aggiornato": "2026-06-10T12:00:00Z",
  "progetti": [
    {
      "nome": "orbit-api",
      "schede": ["rate-limits"],
      "agenti": [
        {
          "nome": "Rate limits: middleware and tests",
          "stato": "al lavoro",
          "dettaglio": "Running the test suite",
          "tipo": "interattiva",
          "terminaleOrca": "term_demo_rate",
          "cartella": "/home/demo/code/orbit-api-rate-limits",
          "modello": "opus-5-5",
          "sforzo": "high",
          "contesto": 656000,
          "finestra": 1000000,
          "fermoDaSecondi": 540
        }
      ]
    }
  ],
  "incroci": []
}
```

That agent shows 66%, in amber.

## Limits

- Orca's CLI returns up to 50 open items per bot and the last 40 messages; the panel shows those, and the 40 most recent open chats of each bot.
- A worker is put under a bot by the chat that started it, or by its dispatch on an open item of the bot. One that Orca ties to neither stays under its project only.
- A bot's mascot is read from the Orca app: on macOS at its default location; on Windows the app that runs the plugin, wherever it is installed, then `%LOCALAPPDATA%\Programs\orca`. Elsewhere the bot gets a drawn icon derived from its name; uploaded pictures and emoji avatars work everywhere.
- Teams are a proposal from group chats, mail and projects, not something Orca reports: two teams whose bots write to each other look like one.
- Names in the message list are inferred: Orca's mail records terminals and sessions, not names.
- `orca bot list` also asks your paired Orca servers, and one that hangs can keep it from answering: the last full list then stays on screen, marked as old, and is asked again every minute.
- A bot that lives on a paired server shows the emoji or the mascot it has in Orca, as Orca's sidebar on this computer last saw it. A picture uploaded for it is a file on the server, which neither Orca's CLI nor its plugin API hands over: it is shown only when a bot on this computer has the very same upload (a bot you moved to the server keeps it); otherwise that bot shows its initials. If Orca's data folder is somewhere unusual, or a later Orca keeps that list differently, those bots get a drawn icon too.
- This version has been used on macOS only. The Windows and Linux support comes from contributors to the original Regia and is covered by tests that simulate those systems.
- The original Regia 0.9.0, not this version, was tested on a real Windows 11 desktop (Orca 1.4.283, local): the CLI answers, the status bar and the panel load the bots. With 0.8.5 on the same Orca every CLI call failed, even with the CLI's full path set: so the worker there most likely still starts without `APPDATA`, and the fix is needed after 1.4.280 too.

## CLI marks

Where an agent's CLI is known, the Office shows its mark instead of the provider's name, or its name on the agent's card. What each vendor's trademark rules say was checked on 26 November 2026; the details are in [NOTICE](NOTICE.md).

| CLI | What is shown | Why |
|---|---|---|
| Codex (OpenAI) | `>_`, written in the panel's monospace font | the two characters its start screen opens with; no logo file |
| Grok CLI (xAI) | the mark its start screen draws in braille, dot for dot (`panel/marchi/grok-cli.svg`), white on dark, black on light | xAI's brand guidelines allow its marks to accurately refer to its services |
| Claude Code (Anthropic) | a circle and the name "Claude"; "Claude Code" on the agent's card | Anthropic allows its marks only as it specifically permits, in materials approved beforehand; a plain-text mention is fine |
| Gemini CLI (Google) | a triangle and the name "Gemini"; "Gemini CLI" on the agent's card | Google licenses its brand features only after approving a permission request |

The name of the CLI, when it is known, is in the tooltip and the accessible label (otherwise the provider's), and comes back on screen if an image does not load. Codex and Grok are trademarks of their owners; they are used only to say which tool an agent runs, and imply no endorsement.

## Tests

```sh
orca plugin validate . --json
orca plugin test . --json
```

`src/generic.test.ts` runs the plugin on invented data (`demo/demo.mjs`) with nothing configured, and checks what the worker reads, launches and calls. The bots, projects and people in that file are made up. `src/colors.test.ts` checks the colour templates: every token set, the contrast of their text, and their section of **preferences**. `src/lingua.test.ts` checks the languages, and `src/models.test.ts` the platform and model labels.

## How it is made

| File | What it does |
|---|---|
| `orca-plugin.json` | the manifest: panel, command, status bar item, events, settings, capabilities |
| `panel/letti.js` | which conversations are unread: one rule for the panel and the status bar |
| `src/worker.ts` | the worker: reading rounds that never overlap, the status bar, notifications, the click |
| `src/fonti.ts` | the sources outside the plugin API: the CLI's fixed command list, the bot folders, the optional state file, the audit sandbox |
| `src/norma.ts` | pure functions: from raw data to the picture the panel draws |
| `src/promemoria.ts` | pure functions: the reminder of a long wait and the failed runs, each said once |
| `src/opzioni.ts` | the settings and their neutral defaults |
| `src/protocol.ts` | the contract between worker and panel |
| `panel/viste.js` | the views as pure functions: from the picture to HTML |
| `panel/contesto.js` | the context windows: the ring and the Context view |
| `panel/automazioni.js` | the Automations view, and schedules in words |
| `panel/espressioni.js` | the expressions of the Office's avatars: who has one, and how it is drawn |
| `panel/effetti.js` | the fireworks and the flames of the Office |
| `panel/todo.js` | the to-do list and its view |
| `panel/trascina.js` | dragging the lines of the to-do list |
| `panel/cassetto.js` | a value in the plugin's storage, read before it is ever written |
| `panel/gerarchia.js`, `gerarchia.css` | the former Hierarchy view, no longer shown |
| `panel/testi.js`, `testi.zh-TW.js` | every text of the panel: English, the base, and Traditional Chinese |
| `panel/lingua.js` | the choice of the language |
| `panel/marchi/` | the CLI marks the panel ships, and the list of which provider has one |
| `panel/regia.js`, `index.html`, `regia.css` | the page: asks for the picture, redraws what changed, runs the clicks |

No build step: Orca loads the TypeScript as it is written. Code comments and identifiers are in Italian; what a user sees in the panel is in English or Traditional Chinese.

## License

MIT. See [LICENSE](LICENSE). Third-party marks: see [NOTICE](NOTICE.md).

## 繁體中文摘要

Regia Office 是 [Orca](https://github.com/stablyai/orca) 機器人的控制室，放在右側欄：哪些事等你處理、佇列裡有什麼、誰在做什麼，一個畫面看完。

- **非官方分支**：改自 [cryptosecco 的 Regia](https://github.com/cryptosecco/orca-regia-plugin)，與原作者及 Orca 官方無關。這一版的問題請回報到[本 repo](https://github.com/qwe123qa/orca-regia-plugin)。
- **權限**：它會以你的帳號權限執行自己的程式、呼叫 Orca CLI，並讀取 `~/.orca/bots`。安裝時 Orca 會顯示這個警告，你核准後才會安裝。
- **平台**：只在 macOS 實際用過；Windows 與 Linux 只有自動測試。
- **安裝**：執行 `orca plugin install qwe123qa/orca-regia-plugin --json`，看過權限清單後，再執行 Orca 印出的核准指令。需要 Orca 1.4.259 以上。
- **分頁**：總覽（工作流向與最近的訊息，含未讀）、佇列、辦公室、待辦、自動化。設定狀態檔後，還會有重疊分頁；檔案含上下文資料時，也會有上下文分頁。
- **辦公室效果**：項目完成時放煙火，同時有三個以上錯誤時起火。可在偏好設定關閉，也可按「試燒 5 秒」預覽。
- **語言**：英文與繁體中文，預設跟隨 Orca，可在偏好設定更改。
- **隱私**：沒有遙測，外掛本身不連網。自動化的指令、事件內容、執行輸出與錯誤原文不會進入面板、log 或通知；自動化頁的「結果」是機器人在該次聊天的最後回覆開頭，只顯示在面板。
- **只在你要求時送出**：預設不送任何訊息。只有在佇列選了收件的機器人，再點選項時，才會把你的選擇送給它。

---

Regia Office is a fork of Regia. The line below is the original authors' own:

Co-authored by Danilo (human) and HAL (agent) — https://agentisallyouneed.dev
