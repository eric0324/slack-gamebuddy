## Why

一字千金給提示和猜詞都要打 `/game justone clue <詞>`、`/game justone guess <詞>`，每一輪都要打長指令，很麻煩。同詞相遇、從眾心理等遊戲已經用「按鈕開視窗」輸入，一字千金也改成一樣。

## What Changes

- 給提示階段，頻道的回合公告下方出現「✏️ 給提示」按鈕，給提示的人按下去跳出輸入視窗，送出就等於 `/game justone clue <詞>`。
- 猜詞階段，原本只有「跳過」的按鈕列多一個「💬 猜詞」，猜詞的人按下去跳出輸入視窗，送出就等於 `/game justone guess <詞>`。
- 不能操作的人 (猜詞的人按給提示、其他人按猜詞、不在遊戲裡的人、時間不對) 按按鈕時不開視窗，只讓按的人看到原因。
- 舊指令 `clue`、`guess` 保留；視窗打不開時提示改用指令。
- 回合公告、私訊的詞、提示公告的文字改成先教按鈕，指令當備用。

## Capabilities

### New Capabilities

(無)

### Modified Capabilities

- `justone/rounds`：給提示、猜詞多了按鈕和視窗的輸入方式。

## Impact

- 程式：`src/justone.ts`、`src/games/justone.ts`、`src/i18n/games/justone.ts`。
- 測試：`test/justone.test.ts`、`test/slack.test.ts` (一字千金部分)。
- 文件：wiki 的一字千金規則和指令頁 (中英文)、指令說明。
