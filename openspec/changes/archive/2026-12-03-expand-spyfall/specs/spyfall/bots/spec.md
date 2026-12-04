## MODIFIED Requirements

### Requirement: bot 提問與回答
bot 的名字和顯示方式 SHALL 和其他遊戲相同 (🤖<英文名字>)。
- 輪到 bot 提問時，系統 SHALL 立刻替 bot 隨機選一位可以問的玩家，並在頻道公告「🤖<名字>：<問題>」，問題從一組通用問題中隨機選 (例如「你覺得這裡的人多嗎？」)，SHALL NOT 包含任何地點名稱
- bot 被問時，系統 SHALL 立刻公告 bot 的回答並換 bot 當提問者：平民 bot 和情報員 bot 從這局地點的描述句中隨機選一句，糊塗蛋 bot 從自己拿到的假地點的描述句中隨機選一句，間諜 bot 從一組通用的模糊回答中隨機選一句；同一局同一位 bot 盡量不重複
- 間諜 bot SHALL NOT 在提問階段主動猜地點

#### Scenario: bot 提問
- **WHEN** 輪到 bot 提問
- **THEN** 頻道公告 bot 問了某位玩家一個通用問題，不用等計時

#### Scenario: 平民 bot 回答
- **WHEN** 地點是夜市，平民 bot 被問
- **THEN** 頻道公告 bot 的回答是夜市的一句描述句，裡面沒有出現「夜市」

#### Scenario: 糊塗蛋 bot 回答
- **WHEN** 地點是夜市，糊塗蛋 bot 拿到的假地點是機場，糊塗蛋 bot 被問
- **THEN** 頻道公告 bot 的回答是機場的一句描述句

#### Scenario: 間諜 bot 回答
- **WHEN** 間諜 bot 被問
- **THEN** 頻道公告一句通用的模糊回答
