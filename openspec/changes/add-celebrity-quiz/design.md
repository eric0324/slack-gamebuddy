## Context

看圖猜名人沿用共用房間、階段計時器、Slack 圖片區塊、作答視窗與戰績介面。Wikimedia Commons 的原始照片網址經常含有照片人物姓名。

## Decisions

- 題庫固定在 repo 中。每局以 Fisher–Yates 洗牌抽出 10 道不同的題目。
- 由 bot 在出題時下載 Commons 的 JPEG 或 PNG，移除文字中繼資料後用通用檔名上傳 Slack。題目的圖片區塊使用 Slack 檔案 ID。
- 同一個 bot 進程內重用已上傳的檔案 ID。載入失敗時顯示無法載入的提示。使用這個功能需要 Slack App 的 `files:write` 權限。
- Slack 作答視窗的 `private_metadata` 帶遊戲頻道與回合序號。引擎每次作答時檢查玩家、階段、回合與是否已作答。
- 每回合關閉時才揭曉答案與圖片署名。出題中由房主取消時，同一則題目訊息會關閉作答並附上已展示照片的來源與授權。取消的對局不計入戰績。
- 房間公告使用遊戲大廳共用的 Wiki 規則連結。`wiki/` 中的 Markdown 檔案可直接作為 Wiki 頁面內容。
