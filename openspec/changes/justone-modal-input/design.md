## Context

一字千金目前只能用 slash command 給提示和猜詞。共用的 `modal` 事件、`GameDef.modals` 和 Slack adapter 已經支援「按鈕 → 開視窗 → 送出變成 action」，同詞相遇 (`openWrite` → `samewordWord`) 是現成的寫法。

## Decisions

- **照同詞相遇的寫法**：新增 `openClue`、`openGuess` 兩個 action。engine 檢查資格，可以就發 `modal` 事件 (`justoneClue`、`justoneGuess`)，不行就 `reply` 原因；開視窗本身不改 state。視窗送出後轉成既有的 `clue`、`guess` action，驗證規則完全沿用。
- **按鈕放在頻道**：給提示按鈕跟著回合公告發成 channel prompt；猜詞按鈕和「跳過」放在同一則 prompt。不用 ephemeral，因為每個人都要按得到，資格由 engine 判斷。
- **不加序號**：視窗送出時 engine 本來就會檢查階段和身分，過期的視窗送出會被拒絕，不需要額外的輪次序號。
- **舊指令保留**：視窗打不開 (例如 trigger 過期) 時，fallback 文字請玩家改用指令。

## Risks / Trade-offs

- [視窗開著時階段結束] 送出會被拒絕並看到原因 → 和現在打指令太晚的行為一樣，可以接受。
