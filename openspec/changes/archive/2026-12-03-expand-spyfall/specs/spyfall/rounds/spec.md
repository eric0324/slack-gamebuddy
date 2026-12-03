## MODIFIED Requirements

### Requirement: 間諜猜地點
每位間諜在提問階段 SHALL 可以隨時用 `/game spyfall guess <地點>` 猜一次地點；比對時 SHALL 忽略前後空白和大小寫。只要有任何一位間諜猜了，遊戲就立刻結束：猜中所有間諜一起獲勝，猜錯平民獲勝。被指控的是間諜時，被指控的那位間諜 SHALL 有 60 秒最後一次猜地點的機會，猜中所有間諜一起獲勝，猜錯或沒猜平民獲勝；這時另一位間諜 (如果有) SHALL NOT 能猜。不是間諜的人 (包含糊塗蛋和情報員)、或不在可以猜的時間，輸入 guess SHALL 被拒絕並只讓輸入的人看到「現在不能猜地點」。

#### Scenario: 間諜在提問中猜中
- **WHEN** 地點是夜市，間諜在提問階段輸入 `/game spyfall guess 夜市`
- **THEN** 頻道公告間諜猜中，間諜獲勝

#### Scenario: 間諜在提問中猜錯
- **WHEN** 地點是夜市，間諜輸入 `/game spyfall guess 機場`
- **THEN** 頻道公告間諜猜錯，平民獲勝

#### Scenario: 雙間諜其中一位猜中
- **WHEN** 間諜是 D 和 F，D 在提問階段猜中地點
- **THEN** 遊戲結束，D 和 F 都獲勝

#### Scenario: 被指控後最後一次機會
- **WHEN** 間諜被指控
- **THEN** 頻道公告抓到間諜，被指控的間諜有 60 秒可以猜地點

#### Scenario: 沒被指控的間諜不能代猜
- **WHEN** 間諜是 D 和 F，D 被指控，F 輸入 `/game spyfall guess 夜市`
- **THEN** 系統拒絕，只讓 F 看到「現在不能猜地點」

#### Scenario: 平民不能猜地點
- **WHEN** 平民 (包含糊塗蛋) 輸入 `/game spyfall guess 夜市`
- **THEN** 系統拒絕，只讓這位玩家看到「現在不能猜地點」
