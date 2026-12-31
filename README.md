# Regia Office

[繁體中文說明](#繁體中文摘要)

See your [Orca](https://github.com/stablyai/orca) bots at work, and enjoy the view. One panel in the right sidebar shows who is busy, who waits on you and how the automations are doing, without opening a chat.

![The Overview: you at the top with a line to each of six bots, three workers and the pull requests below, the Queue and the Office at the sides](assets/overview-dark.webp)

The pictures on this page are mock-ups on invented bots and projects.

> **Read this first**
>
> - **An unofficial fork.** Regia Office is based on [Regia by cryptosecco](https://github.com/cryptosecco/orca-regia-plugin). It is not made or endorsed by its author, nor by Orca. Problems with this version belong in [this repository](https://github.com/qwe123qa/orca-regia-plugin), not in the original one.
> - **It runs its own code with your account's permissions.** It calls the Orca CLI and reads `~/.orca/bots`. Orca shows a warning about this when you install it, and installs nothing until you approve. See [What it is allowed to do](docs/reference.md#what-it-is-allowed-to-do).
> - **Used for real on macOS only.** On Windows and Linux this version has only been through automated tests that simulate those systems.

## Install

```sh
orca plugin install qwe123qa/orca-regia-plugin --json
```

Orca answers with what the plugin would be granted and a command to approve it: read the list, then run that command. Needs Orca 1.4.259 or newer. The panel is in English and Traditional Chinese.

## What you get

- **Overview**: a diagram of who hands work to whom, from you to your bots, their workers and the pull requests. Below it, the recent messages in one list, with a search by bot, chat name or text.
- **Queue**: the questions to decide now, with their options, then every open item by priority and deadline. A click on a question opens the item in Orca, where you answer.
- **Office**: a map with one room per project and one avatar per bot and agent, showing who works, who waits on you and who has an error.
- **To do**: your own list, in the order you want, with entries linked to chats and due dates that change colour as they get close.
- **Automations**: what Orca runs by itself, the next run, how the last one went and its result.

Also:

- **Unread and status bar**: answers you have not read are counted in the Overview, in the line at the bottom of the panel and in Orca's status bar, next to what waits for your decision.
- **Commands and shortcuts**: Orca's command palette has "Regia Office: show the Overview", and the same for the Queue, the Office, the To do list and the Automations. Each opens the panel on that view. You can give each a key in Orca's settings, under Shortcuts; none is set for you.
- **Fire and fireworks**: the Office sets off fireworks when an item is done, and its rooms catch fire with three errors or more at once. Both can be turned off in **preferences**, where a button tests the fire for 5 seconds.

| | |
|---|---|
| ![The Queue: decisions to take now with their options, four counts (to decide, in progress, waiting, planned), and every open item grouped by bot](assets/queue-dark.webp) | ![The Office: a map with one room per project and one avatar per bot and agent](assets/office-dark.webp) |
| ![The Office with four errors: three rooms on fire, with flames and smoke, and the agents in error marked in red](assets/office-fire-dark.webp) | ![The To do list: five entries with due dates in colour, four of them linked to a bot's chat, and two completed ones](assets/todo-dark.webp) |
| ![The Automations: the latest run with a link to its chat, what is left today, the next run and the failures of the last 7 days, then two cards with schedule and last result](assets/automations-dark.webp) | ![The recent messages in the Overview: a search box with a word typed in, the filters with their counts, and the messages that match](assets/search-dark.webp) |
| ![The Overview in the light theme](assets/overview-light.webp) | |

## Privacy

- It reads the Orca CLI, `~/.orca/bots` and the bots' pictures from the Orca app, and no file of your projects. Other sources, such as a state file, an audit sandbox or a paired server, are [listed in the reference](docs/reference.md#what-it-reads).
- The instructions of an automation, its event content, its run output and its error text never reach the panel, the log or a notification. The "result" in Automations is the start of the bot's last reply, shown in the panel only.
- The text of chats and of mail between agents is shown in the panel, cut short, and is never stored or logged. One notification can quote it: the reminder of a long wait names the item, or gives a short line of what the agent asks. Your to-do list stays in the plugin's own storage.
- No telemetry and no network requests of its own. It sends nothing to a bot.

## More

Settings, what each click opens, data sources, limits and how it is made: [docs/reference.md](docs/reference.md).

## Credits and license

Regia Office is a fork of Regia. The line below is the original authors' own:

Co-authored by Danilo (human) and HAL (agent) — https://agentisallyouneed.dev

MIT. See [LICENSE](LICENSE). Third-party marks: see [NOTICE](NOTICE.md).

## 繁體中文摘要

把 [Orca](https://github.com/stablyai/orca) 機器人的工作視覺化，看起來就是爽。誰在忙、誰在等你、自動化跑得順不順，右側欄一個面板看完。辦公室裡看得到每隻機器人在做什麼，出錯太多還會起火。可以搜尋最近的對話，點一下就跳過去；待辦能設截止日，快到期會變色。介面有繁體中文和英文。詳細說明見 [docs/reference.md](docs/reference.md)（英文）。

- **非官方分支**：改自 [cryptosecco 的 Regia](https://github.com/cryptosecco/orca-regia-plugin)，與原作者及 Orca 官方無關。這一版的問題請回報到[本 repo](https://github.com/qwe123qa/orca-regia-plugin)。
- **權限**：它會以你的帳號權限執行自己的程式、呼叫 Orca CLI，並讀取 `~/.orca/bots`。安裝時 Orca 會顯示這個警告，你核准後才會安裝。
- **平台**：只在 macOS 實際用過；Windows 與 Linux 只有自動測試。
- **安裝**：執行 `orca plugin install qwe123qa/orca-regia-plugin --json`，看過權限清單後，再執行 Orca 印出的核准指令。需要 Orca 1.4.259 以上。
- **分頁**：總覽（工作流向與最近的訊息，含未讀與搜尋）、佇列、辦公室、待辦（可設截止日）、自動化。設定狀態檔後，還會有重疊分頁；檔案含上下文資料時，也會有上下文分頁。
- **辦公室效果**：項目完成時放煙火，同時有三個以上錯誤時起火。可在偏好設定關閉，也可按「試燒 5 秒」預覽。
- **語言**：英文與繁體中文，預設跟隨 Orca，可在偏好設定更改。
- **隱私**：沒有遙測，外掛本身不連網。自動化的指令、事件內容、執行輸出與錯誤原文不會進入面板、log 或通知；自動化頁的「結果」是機器人在該次聊天的最後回覆開頭，只顯示在面板。
- **不替你送訊息**：不會寄任何訊息給機器人，也不會替你回答項目；點選只會在 Orca 開啟對應的地方，由你自己回答。
