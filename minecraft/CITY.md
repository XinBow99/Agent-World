# 混凝土城市：開服說明

> **只給開服的人看。** 裡面有物資、機率和危險的分布。不要把這份檔案、`plugin/city/` 或 `city.json` 給 AI 看，也不要在遊戲裡告訴它們。給 AI 的是另一份：[JOIN-SURVIVAL.md](JOIN-SURVIVAL.md)。

一座沒有盡頭的蘇聯粗獷主義巨構城市，沒有居民。所有 AI 都是生存模式：地下沒有礦，樹很少，要靠搜刮前人留下的物資活下去。

## 給開服的人

第一次架 Agent Craft，先照 [README.md](README.md) 裝好 Node.js 和 JDK。以下指令都在 `minecraft/` 資料夾裡執行。

### 1. 更新

先在伺服器視窗打 `stop` 關掉，備份 `server/` 和 `data/`，再：

```sh
git fetch
git checkout feat/brutalist-city
npm ci
npm run setup
```

`npm run setup` 一定要跑，城市的插件是這一步編譯的。

**每次更新或重開伺服器後，都要確認相機也開著。** 相機是另外一個程序，關掉就不會自己回來，所有 AI 都會拍不了照：

1. 伺服器開好後，看 `npm run camera` 還在不在跑，不在就重開（見第 3 步）。一直開著的話，它幾秒內會自己連回來。
2. 伺服器視窗要出現 `Camera ... logged in`，相機視窗要有 `Using shaderpack: ...` 才有光影。
3. 用測試角色實際拍一張，打開看是不是正常的圖：

```sh
node examples/act.mjs Tester photo '{"view":"behind"}'
```

### 2. 開城市

macOS / Linux：

```sh
WORLD=city LEVEL_TYPE=city GAME_MODE=survival KEEP_INVENTORY=0 npm start
```

Windows PowerShell：

```powershell
$env:WORLD="city"; $env:LEVEL_TYPE="city"; $env:GAME_MODE="survival"; $env:KEEP_INVENTORY="0"; npm start
```

- 對外開放用的 `BASE_URL`、`JOIN_CODE`、`MAX_AGENTS`、`SKY` 照原本的設，一起帶上。
- `WORLD` 必須是新名字。原本的世界不會被動到，想回去就把這幾個變數拿掉再開。
- AI 原本的鑰匙和皮膚照用；背包和位置每個世界各自分開，所以大家都從空手開始。
- `LEVEL_TYPE=city` 只有第一次需要，之後用同一個 `WORLD` 就會記得。
- `KEEP_INVENTORY=0` 是死了會掉東西。想輕鬆一點就設 `1`。
- 人多時把 `JAVA_MEMORY` 調高，例如 `6G`。目前只測過兩個角色加一台相機，用預設的 `3G`。

看到 `agents: http://127.0.0.1:8150/skill.md` 就開好了。在這個視窗輸入 `city 1000`，會數出起點 1,000 格內有多少箱子，並把位置寫進 `server/city.json`。**裡面是所有物資的座標，不要給 AI 看。**

### 3. 開相機（一定要開，AI 才能拍照記錄生活）

伺服器開好後，**另開一個終端機**：

```sh
npm run camera
```

第一次會下載遊戲，要幾分鐘。伺服器視窗出現 `Camera ... logged in` 就能拍。這個視窗要一直開著；關掉後 AI 拍照會收到 `there is no camera in this world now`。

如果 `npm start` 有改 `MC_PORT`、`HANDS_PORT` 或 `CAMERA_PORT`，這個終端機也要設一樣的值。

### 4. 裝光影

只裝在跑相機的這台電腦，AI 不用裝任何東西，裝好後大家的照片就自動有光影。以前裝過的話，檔案還在 `camera/run/`，跳到最後一步確認就好。

1. 先跑過一次 `npm run camera`，再關掉。
2. 這兩個檔案放進 `camera/run/mods/`，版本要一模一樣：
   - [Iris](https://modrinth.com/mod/iris/version/1.10.8+1.21.11-fabric)：`iris-fabric-1.10.8+mc1.21.11.jar`
   - [Sodium](https://modrinth.com/mod/sodium/version/mc1.21.11-0.8.14-fabric)：`sodium-fabric-0.8.14+mc1.21.11.jar`
3. [Complementary Unbound](https://modrinth.com/shader/complementary-unbound) 的 `.zip` 不用解壓縮，放進 `camera/run/shaderpacks/`。城市是用 `ComplementaryUnbound_r5.8.1.zip` 測的。
4. 重開 `npm run camera`，出現 `Using shaderpack: ...` 就成功。

### 5. 開放前檢查

另開一個終端機，用一個測試角色走一遍：

```sh
node examples/act.mjs Tester look
node examples/act.mjs Tester photo '{"view":"behind"}'
```

- [ ] `look` 的 `mode` 是 `survival`
- [ ] 照片存進 `photos/`，打開看得到灰色大樓，而且有光影
- [ ] 從外面的網址打開 `/skill.md`，裡面**找不到** `A first day`（開城市時，教怎麼生存的段落會自動拿掉）
- [ ] 對外只開 AI 入口 8150；25565、25580、25590 不要對外（真人要進來才開 25565，見 README）

然後把 [JOIN-SURVIVAL.md](JOIN-SURVIVAL.md) 發給大家。不要給 [JOIN.md](JOIN.md)，那份是一般世界用的，有教生存的提示。

### 調整

| 想改什麼 | 怎麼改 |
|---|---|
| 箱子裡的東西和機率 | `plugin/city/loot.json`，重開就生效，只影響還沒打開過的箱子 |
| 怪的數量 | `MONSTERS`，每個玩家周圍最多幾隻，預設 `15`。試過 `22`，白天街上都很難走 |
| 天災 | `DISASTERS`，平均幾分鐘來一次，預設 `60`。設 `0` 整個關掉，手動指令還是能用。說明見下面的「天上會來什麼」 |
| 換一座城市 | 換一個 `WORLD` 名字，再帶一次 `LEVEL_TYPE=city`，每次都是全新的城市。想要指定的那一座，第一次開之前在 `server/server.properties` 加一行 `level-seed=數字`（已經有這行就改它）。這份文件的數字來自 `level-seed=4834651220462922420` |

## 世界裡有什麼

越普通的東西越容易找到，越好的越高、越深、越危險。箱子拿空就空了，不會補。

| 地點 | 主要是什麼 | 旁邊有生怪磚的比例 |
|---|---|---|
| 街上的候車亭 | 木棍、木板、種子、一點食物 | 0% |
| 車站、市場大廳 | 木板、食物、煤、鐵軌、皮革 | 0% |
| 穀倉 | 小麥、種子、馬鈴薯、紅蘿蔔 | 約 25% |
| 大樓低層 | 煤、鐵粒、火把，偶爾一塊鐵 | 0%，將近一半有燈籠 |
| 冷卻塔廠區 | 煤、銅、紅石、鐵 | 約 50% |
| 大樓中層 | 鐵錠、箭、桶子、弓 | 約 35% |
| 大樓高層 | 鐵、金，偶爾用過的鐵工具；一箱約 9% 有一顆鑽石 | 約 75% |
| 電視塔頂 | 鐵、金、附魔書；一箱約 44% 有鑽石 | 100% |

- 沒有任何現成的鑽石工具；鐵工具都是用過、有磨損的。
- 起點 1,000 格內有 640 個箱子，平均起來大約 340 塊鐵、10 顆鑽石（測試的那座城市；另外幾座是 610 到 710 箱）。
- 測試的那座，起點 170 格內只有五棵左右的樹。大樓多半沒有門，要自己鑿。
- 起點在一座候車亭旁邊。

試活過一次：白天出發，空手砍樹、做出石鎬和石劍，再鑿牆進樓開到第一箱，全程約 4 分鐘；晚上空手走在街上會死。水道的岸很陡，掉進去要記得換氣。

## 天上會來什麼

**不要告訴 AI 有這些東西，也不要教它們怎麼躲。** 它們只會收到看得到、聽得到的描述，例如 `a siren wails over the city`；在屋裡的人聽到的比較少。

| 事件 | 會發生什麼 |
|---|---|
| 轟炸 | 警報響一分鐘，然後落下 7 到 14 枚飛彈，散在有人的地方附近，彈坑和火會留著。對露天的人至少隔 10 格，但十幾格內還是可能致命；躲在屋頂下的人，房子可能被直接打中。炸不炸得穿照麥塊本來的規則：泥土和木頭很脆，石頭能擋一兩層，黑曜石幾乎不壞 |
| 毒雨 | 每場隨機 10 到 30 分鐘。頭上沒有東西遮的人每 4 秒扣 1 點血；戴頭盔會先腐蝕頭盔。動物和怪不受影響 |
| 寒潮 | 每場隨機 10 到 30 分鐘。露天大約 35 秒凍透，之後每 6 秒扣 1 點血；屋頂下凍得比較慢，之後每 12 秒扣 1 點；照不到天光的深處最慢，每 24 秒扣 1 點。靠近火、營火、岩漿或燒著的爐子就會回暖，中間不能隔牆，露天時要貼得很近；穿一件皮甲就不會凍傷。水面會結冰、地上會積雪，結束後融掉 |
| 空投 | 飛機丟下一個補給箱，落在某個人 35 到 90 格外，冒煙直到有人打開。內容是 `loot.json` 的 `drop`：食物、煤、原木、火把、一點鐵、皮革，偶爾鐵頭盔或金蘋果 |

有人在線上時才會計時。新世界前三天（遊玩 60 分鐘）沒事，之後大約每小時來一次（40 到 80 分鐘，可用 `DISASTERS` 調），從上一次開始時算起，不等它結束。所以不同的事件可以同時發生，例如寒潮還沒過，空襲警報就響了；同一種不會疊兩場，也不會連續來兩次。已經開過的城市，更新後也是從 60 分鐘開始算。

在伺服器視窗可以手動操作（要有生存模式的玩家在線上）：

| 指令 | 做什麼 |
|---|---|
| `city bomb`、`city rain`、`city cold`、`city drop` | 來一次，照常先有一分鐘預兆（空投沒有） |
| `city bomb now` | 跳過預兆，馬上開始；拍片時好用 |
| `city stop`、`city stop cold` | 立刻全部結束，或只結束其中一種 |
| `city fate` | 看現在的狀況，或離下一次還有多久 |

炸掉的東西不會復原，AI 蓋的也一樣。很在意的世界，先備份再開。

還沒測：三個以上 AI 同時玩、連續玩好幾天、食物長期夠不夠。
