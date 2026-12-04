# Design

## Context

間諜危機的 engine 在 `src/spyfall.ts`（純邏輯），地點庫在 `src/spyfallLocations.ts`／`src/spyfallLocationsEn.ts`，格式是 `{ name, roles, hints }`。發牌在 `deal()`，用 `Math.floor(rng() * n)` 選 1 位間諜。`runGame` 開新房（`new` 或 `rematch`）時會把頻道目前的 state 當成 `prev` 傳給 `createLobby`，目前只用來延續 `timerSeq`。動機見 proposal.md，規則見 specs。

## Goals / Non-Goals

**Goals:**
- 特殊身分、雙間諜、公平選間諜都只改 `src/spyfall.ts`，不動共用模組
- 既有測試（固定 rng `0.99999`）行為不變

**Non-Goals:**
- 不做房主開關特殊身分的設定（照使用者決定：每局依機率）
- 不讓雙間諜互相知道，也不讓他們私下溝通
- 不做跨頻道或跨重開 bot 的間諜歷史（只記同頻道上一局，存在記憶體裡的 state）
- 英文地點維持既有慣例：和中文一對一翻譯、順序相同 (既有測試檢查)

## Decisions

### 1. 玩家資料加欄位，不新增 role 種類

`SPlayer.role` 維持 `'spy' | 'civilian'`，另外加 `twist?: 'confused' | 'informant'` 和 `fakeLocation?: string`（糊塗蛋用）。這樣勝負判斷和 `result` 事件的陣營邏輯（`role === 'spy'`）完全不用改，糊塗蛋和情報員自然算平民陣營。

### 2. `spyOf` 改成 `spiesOf` 回傳陣列

- 猜地點：提問階段 `guess` 檢查 `spiesOf(s).includes(user)`；`lastGuess` 階段只允許被指控的人，所以 state 加 `accused?: string`
- 結束公告的「間諜」用 `、`／`, ` 串起所有間諜
- 公告猜測結果的 `{spy}` 用實際猜的那位

### 3. 公平選間諜：`lastSpies` 存在 state

`SState` 加 `lastSpies: string[]`。`createLobby(prev)` 時，如果 `prev` 有發過牌（有玩家 `role === 'spy'`），就把那些間諜的 id 存進新房間的 `lastSpies`；否則延續 `prev.lastSpies`（例如上一局在大廳就取消了），沒有 prev 就是空陣列。`deal()` 從「不在 `lastSpies` 裡的玩家」中抽間諜。最多 2 位間諜、至少 4 人，所以候選人一定夠，不需要後備邏輯。

### 4. 機率判定的順序固定

`deal()` 依序呼叫 rng：間諜人數（7 人以上才判定）→ 選間諜 → 地點 → 角色洗牌 → 糊塗蛋判定（5 人以上）→ 選糊塗蛋＋假地點 → 情報員判定（5 人以上）→ 選情報員＋提示人選。機率判定用 `rng() < 0.3`。順序固定方便用自訂 rng 寫測試。既有測試的 rng 是 `0.99999`，所有判定都不成立，跟現在的行為一樣。

### 5. 地點資料

中英文各擴充到 100 個以上，既有 32 個地點保留，角色補到 10 個以上。資料直接寫在現有兩個檔案裡，不拆檔（boring、好 diff）。測試加上：數量 ≥ 100、角色 ≥ 10 且不重複、英文的檢查和中文一樣（描述句不含地點名稱、名稱不重複）。間諜私訊會列出全部 100 個地點，Slack 訊息上限是 40,000 字元，不會有問題。「出乎意料的角色」沒辦法用程式判斷，交給人工 review。

### 6. 新的 i18n 字串

`spyDmMaybeMore`（可能還有其他間諜）、`informantLine`、開局公告拆成 `start` 加上可選的 `startSpies`（1 位／1～2 位）和 `startTwists`，結束時的 `rosterConfused`、`rosterInformant`。中英都要加。

## Risks / Trade-offs

- **資料量大**：200 個地點的內容要人工寫，品質不一 → 測試檢查格式，內容讓使用者在 PR review 時看
- **雙間諜時「抓到一位就進入猜地點」對平民比較有利** → 符合使用者選的規則，先上線再看平衡
- **`lastSpies` 存在記憶體**：bot 重開就會清掉，可以接受
