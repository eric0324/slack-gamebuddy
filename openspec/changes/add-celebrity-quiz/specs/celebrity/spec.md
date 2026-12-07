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

題庫 SHALL 保留各題的 Wikidata 項目 ID、Wikimedia Commons 檔案來源和授權資料。題圖 SHALL 清理姓名相關中繼資料後預先發布到 Cloudinary。Bot SHALL 讀取部署端的題圖對照表，使用匿名 HTTPS 網址在 Slack 顯示照片。不同頻道與對局 SHALL 重用同一題的圖片網址。

#### Scenario: 仍在作答時查看照片

- **WHEN** 玩家開啟題目的照片
- **THEN** 題目顯示匿名圖片網址與通用照片說明，Wikimedia Commons 檔案頁等來源資料於揭曉時顯示

#### Scenario: 等待 Slack 貼出題目

- **WHEN** 玩家在 Slack 確認貼出題目之前作答
- **THEN** 系統在同一頻道立即私下回覆題目準備中，並於同一回合的貼文成功後才啟動 25 秒計時

#### Scenario: Slack 貼題失敗

- **WHEN** 缺少題圖網址或 Slack 貼題失敗
- **THEN** 頻道收到照片暫時無法顯示的提示，該題維持關閉作答與計時，房主仍可取消對局

#### Scenario: 等待貼題時取消

- **WHEN** 房主在 Slack 確認貼出題目之前取消
- **THEN** 系統結束對局，若 Slack 稍後才回傳舊貼文，系統關閉該則訊息的作答按鈕

### Requirement: 取消對局

房主 SHALL 可用 `/game celebrity cancel` 結束對局。出題期間取消時，系統 SHALL 關閉當前題目的作答按鈕，並附上已展示的照片對應的答案、作者、授權與來源。取消的對局 SHALL 排除於戰績。

#### Scenario: 房主取消出題中的對局

- **WHEN** 房主在作答期間輸入 `/game celebrity cancel`
- **THEN** 當前題目的畫面改為答案與照片署名，系統結束對局並清除計時，該局不計入戰績
