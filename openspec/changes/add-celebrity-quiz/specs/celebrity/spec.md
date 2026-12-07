## ADDED Requirements

### Requirement: 開房與出題

系統 SHALL 提供 `/game celebrity new` 以開啟 1～8 人的房間。房主可用 `/game celebrity start` 開始遊戲。系統 SHALL 從 200 位名人的固定題庫隨機選出 10 道不同的題目，每回合顯示一張人物照片。題庫收錄藝人和運動員，其中 120 位來自台灣，80 位來自其他地區。

#### Scenario: 開始固定 10 題

- **WHEN** 房主在已開啟的房間按下「開始」或輸入 `/game celebrity start`
- **THEN** 系統關閉房間加入功能並送出第一張照片，本局共 10 回合

#### Scenario: 開局指令帶有回合數

- **WHEN** 房主輸入 `/game celebrity start 20`
- **THEN** 系統私下顯示固定 10 題的指令說明，房間繼續等待開局

### Requirement: 作答與得分

作答時間 SHALL 為每題 25 秒。參加者可按「作答」或用 `/game celebrity answer <名字>` 私下提交一次。系統 SHALL 拒絕局外人、重複作答、逾時作答與其他回合的視窗送出。系統 SHALL 比對繁體中文、英文或題庫所列的別名，忽略大小寫、空白、標點和拉丁字母重音。全員交卷或時間到時 SHALL 公布答案、列出該題得分者，並在同一則訊息附上照片作者、授權與來源。每答對一題得 1 分。最高分者獲勝，同分並列。全員 0 分時無人獲勝。單人遊玩 SHALL 顯示答對題數，多人遊玩 SHALL 記錄戰績。

#### Scenario: 參加者答出姓名

- **WHEN** 參加者用可接受的姓名或別名作答，且全員交卷或作答時間結束
- **THEN** 系統關閉作答、公布答案與照片署名，該參加者得 1 分

#### Scenario: 局外人、重複作答與逾時

- **WHEN** 局外人交卷、參加者第二次交卷，或有人在答案公布後交卷
- **THEN** 系統只讓送出者看到拒絕原因，保留原有答案與分數

#### Scenario: 送出上一題的視窗

- **WHEN** 玩家在第二題期間送出第一題的作答視窗
- **THEN** 系統拒絕這次作答，該玩家仍可以第二題的視窗或指令提交答案

#### Scenario: 多人比分

- **WHEN** 多人對局結束且最高分大於 0
- **THEN** 僅各位最高分玩家記 1 勝

#### Scenario: 全員 0 分

- **WHEN** 多人對局結束且全員 0 分
- **THEN** 所有玩家記 1 場，各玩家的勝場數維持原值

### Requirement: 題目來源與圖片網址

題庫 SHALL 保留各題的 Wikidata 項目 ID、Wikimedia Commons 檔案來源和授權資料。出題時 bot SHALL 從題庫中的網址下載照片，以不含姓名的檔名上傳至 Slack，並以 Slack 檔案 ID 顯示圖片。

#### Scenario: 仍在作答時查看照片

- **WHEN** 玩家開啟題目的照片
- **THEN** Slack 顯示以通用檔名上傳的檔案，Wikimedia Commons 檔案頁等來源資料於揭曉時顯示

#### Scenario: Slack 無法顯示照片

- **WHEN** 照片下載、上傳或顯示失敗
- **THEN** 頻道收到照片暫時無法顯示的提示，揭曉時才附上原始照片的來源

### Requirement: 取消對局

房主 SHALL 可用 `/game celebrity cancel` 結束對局。出題期間取消時，系統 SHALL 關閉當前題目的作答按鈕，並附上已展示的照片對應的答案、作者、授權與來源。取消的對局 SHALL 排除於戰績。

#### Scenario: 房主取消出題中的對局

- **WHEN** 房主在作答期間輸入 `/game celebrity cancel`
- **THEN** 當前題目的畫面改為答案與照片署名，系統結束對局並清除計時，該局不計入戰績
