## Context

GameBuddy 透過純邏輯 game engine 產生事件，Slack adapter 負責 I/O。色階對決沿用 `GameDef`、房間工具和語系字典。

## Decisions

- 以獨立 engine 處理配置、先手、後手、結算；各局和每次出牌推進按鈕序號，視窗也帶上配置階段的序號。
- 用 ephemeral 面板和 Slack 視窗處理私下操作。提供 slash command 重新叫出操作面板及提交配置，以免錯過原本的面板或視窗無法開啟。
- 開始公告建立串文，公開回合訊息回覆到同一串。雙人對戰結果沿用共用戰績格式，和局沒有勝者。
- 房間的規則連到 repo 內的文件，隨 PR 一起提供。
