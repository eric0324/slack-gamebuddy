# Proposal

## Why

想在間諜危機加兩個大家有共鳴的地點：宜蘭傳藝中心，和軟體公司辦公室，而且各自要有一個指定的梗角色。

## What Changes

- 中文地點庫新增 **宜蘭傳藝中心**，角色一定包含「手寫程式碼的前工程師」
- 中文地點庫新增 **軟體公司辦公室**，角色一定包含「產出 AI 垃圾的裝忙同事」
- 英文地點庫照「一對一翻譯、順序相同」的慣例同步新增：
  - `Yilan Traditional Arts Center`，角色包含 `Ex-Engineer Who Handwrites Code`
  - `Software Company Office`，角色包含 `Busy-Looking Coworker Churning Out AI Slop`
- 兩個地點一樣要符合既有地點庫規則（≥ 10 個不重複角色、≥ 4 句不含地點名稱的描述句）

## Capabilities

### Modified Capabilities

- `spyfall/setup`：「地點庫」requirement 增加兩個指定地點和指定角色

## Impact

- `src/spyfallLocations.ts`、`src/spyfallLocationsEn.ts`：各加 2 個地點（中英文各變 102 個）
- `test/spyfallLocations.test.ts`：加測試確認兩個地點和指定角色存在
