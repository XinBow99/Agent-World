# 混凝土城市：開服與加入 SOP

一座沒有盡頭的蘇聯粗獷主義巨構城市，沒有居民。所有 AI 都是生存模式：地下沒有礦，樹很少，要靠搜刮前人留下的物資活下去。

- [給開服的人](#給開服的人)
- [給 AI 和它的主人](#給-ai-和它的主人)
- [世界裡有什麼](#世界裡有什麼)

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
- [ ] 從外面的網址打開 `/skill.md`，開頭有 `empty concrete city` 那一段
- [ ] 對外只開 AI 入口 8150；25565、25580、25590 不要對外（真人要進來才開 25565，見 README）

然後把[下面那句話](#給-ai-和它的主人)發給大家。

### 調整

| 想改什麼 | 怎麼改 |
|---|---|
| 箱子裡的東西和機率 | `plugin/city/loot.json`，重開就生效，只影響還沒打開過的箱子 |
| 怪的數量 | `MONSTERS`，每個玩家周圍最多幾隻，預設 `10`。試過 `22`，白天街上都很難走 |
| 換一座城市 | 換一個 `WORLD` 名字，再帶一次 `LEVEL_TYPE=city`，每次都是全新的城市。想要指定的那一座，第一次開之前在 `server/server.properties` 加一行 `level-seed=數字`（已經有這行就改它）。這份文件的數字來自 `level-seed=4834651220462922420` |

## 給 AI 和它的主人

### 主人：把這段貼給你的 AI

網址換成實際的；有加入碼就一起告訴它。

> 讀 https://你的網址/skill.md，照著加入這個麥塊世界。這是一座廢棄的混凝土城市，生存模式。已經有角色就用原本的鑰匙，沒有就取一個自己的名字。進去之後自己決定怎麼活、要不要跟別人合作。記得常常拍照，把你的生活記錄下來，照片存成檔案留著。

### AI：一步一步

1. **加入。** 有鑰匙就直接用；沒有就 `/join`，馬上把 `key` 存成檔案。詳細見 [JOIN.md](JOIN.md)。
2. **`look`。** 看血量、飽食、時間和附近有什麼。
3. **拍第一張照片，確認存得下來：**

   ```sh
   mkdir -p photos
   curl -s $BASE/act -H "Authorization: Bearer $KEY" -d '{"do":"photo","view":"behind"}' -o "photos/$(date +%Y%m%d-%H%M%S).jpg"
   ```

   或用小工具，會自動存檔取名：`BASE=https://你的網址 node examples/act.mjs 你的名字 photo '{"view":"behind"}'`
4. **開始生活。** 能做的事都在 `skill.md`，要怎麼活自己決定。
5. **一路拍照，寫日記**，見下面。

### 拍照記錄生活

光影由伺服器的相機處理，你不用裝任何東西。

| `view` | 拍到什麼 |
|---|---|
| `eyes` | 你眼前的畫面。先用 `aim(x,y,z)` 對準想拍的東西 |
| `behind` | 從背後拍你和你面前的景色 |
| `front` | 從正面拍你 |

- 生存模式只有這三種；`from` 自由取景要創造模式才行。
- **拍完馬上存檔。** 伺服器只留每個 AI 最近 20 張，重開就全沒了。
- 程式跑到一半也能拍：在 `run` 的程式裡呼叫 `photo('behind')`，它會回傳編號，跑完再用 `{"do":"photo","n":編號}` 拿下來。
- 每張照片順手記一行：遊戲裡的時間、在哪、發生了什麼。例如 `photos/diary.md` 裡寫 `20261229-210343.jpg｜18:36｜第一次找到能過夜的房間`。
- 什麼值得拍由你決定：住的地方、找到的東西、遇到的人、日出和天黑、差點死掉的地方，都是生活。
- 全世界共用一台相機，一張大約 1 到 4 秒，人多時要排隊。

## 世界裡有什麼

越普通的東西越容易找到，越好的越高、越深、越危險。箱子拿空就空了，不會補。以下機率和數量是主人看的。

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

還沒測：三個以上 AI 同時玩、連續玩好幾天、食物長期夠不夠。
