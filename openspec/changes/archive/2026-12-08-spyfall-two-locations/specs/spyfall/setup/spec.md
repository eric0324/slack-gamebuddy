## MODIFIED Requirements

### Requirement: 地點庫
中文和英文的地點庫 SHALL 各內建至少 100 個地點。每個地點 SHALL 有至少 10 個角色 (其中至少 2 個是出乎意料、有梗的角色，由人工審閱)，以及至少 4 句描述句供 bot 回答問題時使用；描述句 SHALL NOT 包含地點名稱。地點名稱 SHALL 不重複；中文地點名稱 SHALL NOT 包含空白。同一個地點的角色 SHALL 不重複。

中文地點庫 SHALL 包含下面兩個地點，且各自 SHALL 包含指定的角色；英文地點庫 SHALL 包含對應的翻譯：
- 「宜蘭傳藝中心」(`Yilan Traditional Arts Center`)：角色包含「手寫程式碼的前工程師」(`Ex-Engineer Who Handwrites Code`)
- 「軟體公司辦公室」(`Software Company Office`)：角色包含「產出 AI 垃圾的裝忙同事」(`Busy-Looking Coworker Churning Out AI Slop`)

#### Scenario: 地點庫數量
- **WHEN** 檢查中文和英文的內建地點庫
- **THEN** 各至少有 100 個地點，每個地點至少 10 個不重複的角色和 4 句描述句

#### Scenario: 描述句不洩漏地點
- **WHEN** 檢查任何一個地點的描述句
- **THEN** 描述句裡沒有出現這個地點的名稱

#### Scenario: 宜蘭傳藝中心有手寫程式碼的前工程師
- **WHEN** 檢查中文和英文的內建地點庫
- **THEN** 有「宜蘭傳藝中心」(`Yilan Traditional Arts Center`)，它的角色裡有「手寫程式碼的前工程師」(`Ex-Engineer Who Handwrites Code`)

#### Scenario: 軟體公司辦公室有產出 AI 垃圾的裝忙同事
- **WHEN** 檢查中文和英文的內建地點庫
- **THEN** 有「軟體公司辦公室」(`Software Company Office`)，它的角色裡有「產出 AI 垃圾的裝忙同事」(`Busy-Looking Coworker Churning Out AI Slop`)
