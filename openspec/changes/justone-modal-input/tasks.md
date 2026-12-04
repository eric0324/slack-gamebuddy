## 1. 測試 (先紅燈)

- [ ] 1.1 engine 測試：給提示階段有「✏️ 給提示」按鈕；給提示的人 `openClue` 得到 `justoneClue` 視窗；猜詞的人、局外人、非給提示階段被拒絕。
- [ ] 1.2 engine 測試：猜詞階段的按鈕有「💬 猜詞」和「跳過」；猜詞的人 `openGuess` 得到 `justoneGuess` 視窗；其他人、非猜詞階段被拒絕。
- [ ] 1.3 Slack 測試：按「給提示」開視窗、送出後收到提示；按「猜詞」開視窗、送出後公告猜對。

## 2. 實作

- [ ] 2.1 engine 新增 `openClue`、`openGuess` 和按鈕 prompt，更新雙語文案。
- [ ] 2.2 `src/games/justone.ts` 對應按鈕和 `modals`，更新指令說明。
- [ ] 2.3 跑完整測試和 type check。

## 3. 文件

- [ ] 3.1 更新 wiki 一字千金的中英文規則和指令頁。
