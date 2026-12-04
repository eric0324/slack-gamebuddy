# celebrity Specification

## Purpose

在 Slack 看一張名人照片，自由輸入姓名作答。

## Requirements

### Requirement: 開房與出題

`/game celebrity new` SHALL 開啟 1～8 人的房間。房主可用 `/game celebrity start [回合數]` 開始遊戲。系統 SHALL 從 200 位名人的固定題庫隨機出題，其中 120 位來自台灣，80 位來自其他地區。題庫包含藝人與政治人物。同一局不重複出題。預設 10 回合，可指定 1～200 回合，每回合顯示一張人物照片。

### Requirement: 作答與得分

每題作答時間 SHALL 為 25 秒。參加者可按「作答」或用 `/game celebrity answer <名字>` 私下交一個答案。系統 SHALL 比對繁體中文、英文或題庫所列的別名，忽略大小寫、空白、標點和拉丁字母重音。全員交卷或時間到時 SHALL 公布答案、列出該題得分者，並在同一則訊息附上照片作者、授權與來源。每答對一題得 1 分，最高分獲勝，同分並列；全員 0 分時無人獲勝。單人遊玩 SHALL 顯示答對題數，多人遊玩 SHALL 記錄戰績。

### Requirement: 題目來源

題庫 SHALL 為每位名人保留 Wikidata 項目 ID、Wikimedia Commons 檔案來源和授權資料。遊戲 SHALL 直接使用題庫中的資料和圖片連結，出題時不查詢 Wikidata 或 Commons API。
