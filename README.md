# CFMOTO Scriptable 车辆卡片 · 使用教程

> 对应脚本：`CFMOTO_Scriptable卡片脚本.js`（原名 `CFMOTO_Scriptable.js`，773 行）
> 运行环境：iOS 的 **Scriptable** App（免费，App Store）
> 作用：把春风摩托的车辆状态做成 iOS 桌面/锁屏小组件（小/中/大三种尺寸）

---

## 1. 这是什么

一个 Scriptable 脚本，登录春风 App 的账号后，定时拉取**车况**并渲染成一张小组件卡片，显示：

- 车名、在线/离线、信号格、当前时间
- 油量（或电量）进度条 + 数字 + 状态文字（充足/警告/不足…）
- 电瓶电压 + 状态
- 续航里程、油耗/电耗、总里程、当月里程
- 最近一次骑行的日期/里程/终点（中、大卡片）
- 车辆照片（中、大卡片）+「最后上报」时间

数据**完全来自春风 App 的接口**（`c.cfmoto.com`），签名算法参考自 GitHub 上同类型的签到脚本，没有第三方服务。

---

## 2. 安装

1. App Store 安装 **Scriptable**。
2. 把 `CFMOTO_Scriptable卡片脚本.js` 的内容放进 Scriptable：
   - 最简单：在电脑上复制脚本全文 → 打开 Scriptable → 右上角 **+** 新建脚本 → 粘贴 → 命名（比如「春风车况」）→ 完成。
   - 或者把 `.js` 文件拷进 iCloud Drive 的 Scriptable 目录（Files App 里能看到）。

> ⚠️ 脚本里的 `APP_ID` / `APP_SECRET` 与签名方式来自 GitHub 上同类型的签到脚本；这个脚本属于**个人自用**工具，不要大范围传播或用于商业用途。

---

## 3. 首次使用（在 Scriptable **App 内**运行，不是小组件）

1. 打开 Scriptable，点中「春风车况」脚本，点右下 ▶ 运行。
2. 第一次会弹菜单「首次使用请先登录」，两个选择：

   **A. 密码登录**（推荐）
   - 输入 11 位手机号
   - 输入密码（**不是**短信验证码）
   - 成功后自动保存登录凭证，并演示一次卡片

   **B. 粘贴 Token**
   - 需要自己从 App 里抓 Cookie，格式是
     `ticket=TK-...; user_id=...`（只贴 `ticket=...` 也行）
   - 脚本会把剪贴板里的内容预填进输入框

3. 登录成功后，Scriptable 里会直接弹出一次卡片预览。

> 登录态存在 Keychain（`cfmoto_token_v1`）并兼容写一份 `cfmoto_token.txt`，**不会**写死在脚本代码里。

---

## 4. 添加到桌面小组件

1. 长按桌面空白处 → 左上 **+** → 搜索 **Scriptable** → 选一个尺寸（小 / 中 / 大）→ 添加。
2. 长按刚加的小组件 → **编辑小组件** → **Script** 选「春风车况」。
3. 之后 iOS 会在后台按自己的节奏调用这个脚本刷新（见第 6 节）。

三种尺寸的差异：

| 尺寸 | 显示内容 |
| --- | --- |
| 小 (small) | 车名/在线状态/信号、油量条+数字、电压、续航/油耗、总里程、当月里程。**不显示照片和骑行信息** |
| 中 (medium) | 以上 + 车辆照片、最后上报时间、最近骑行（日期里程 + 终点） |
| 大 (large) | 同中 + 底部再多一行「更新 <时间>」 |

---

## 5. 数据来源

所有数据来自下面 4 个接口（`BASE = https://c.cfmoto.com`）。

### 5.1 接口一览

| 用途 | 方法 | 路径 | 关键参数 |
| --- | --- | --- | --- |
| 手机号密码登录 | POST | `/cfmotoservermall/user/loginByPhone/` | body: `{phone, password}` → 返回 `ticket` + `user_id`，拼成 Cookie |
| 拿车机 deviceId + 车辆图 | GET | `/cfmotoservervehicle/app/vehicle/mine` | `position=1` |
| 取车况 | GET | `/cfmotoservervehicle/app/vehicle/detail/v1` | `deviceId=<数字>&type=2` |
| 车辆照片 | GET | `assistantWholeCarPic` 或 `vehicleTypeImageUrl` 的 URL | 从上面两个接口的返回里取 |

### 5.2 请求签名

除登录 POST 外，每个请求都带这些头：

```
Cfmoto-X-Sign: md5( sha1( query排序串 + "appId=<APP_ID>&nonce=<nonce>&timestamp=<ts>" + APP_SECRET ) )
Cfmoto-X-Param: "appId=<APP_ID>&nonce=<nonce>&timestamp=<ts>"
Cfmoto-X-Sign-Type: 0
appId / nonce / signature / timestamp
cookie: ticket=...; user_id=...
user-agent / x-app-info: 固定 UA 串（脚本内的 UA 常量）
interfaceversion: 2
```

- `nonce` = 16 位随机字母数字 + 当前毫秒时间戳
- `query排序串` = 把 query 参数按 key 排序后 `k=v&k=v` 拼接（空参数时不拼）
- POST 的签名串是 **JSON body + param + APP_SECRET**（不拼 query）

> 签名算法来自 GitHub 上同类型的签到脚本，已与抓包结果核对一致。

### 5.3 卡片字段 → 接口字段对照

`detail/v1` 的 `data` 对象：

| 卡片上显示 | 来源字段 | 备注 |
| --- | --- | --- |
| 车名 | `vehicleType` | 缺省显示「春风摩托」 |
| ●在线 / ○离线 | `deviceState` | 等于 `ONLINE` 为在线 |
| 信号 | `gsmRxLevStr` | 原样显示 |
| 油量条 / 大数字 | `remainingOil`、`totalOilNum` | 百分比 = remaining/total；≤1 红、≤3 黄、其余绿 |
| 油量状态文字（充足/警告…） | `remainingOilDisplay` | 按文字着色 |
| 电量%（电车） | `bmsSoc` | `energyType != "1"` 时显示电量，不显示油量 |
| 电压 + 状态 | `fireVoltage`、`fireVoltageDisplay` | |
| 续航 | `hmiRidableMile` | km |
| 油耗 / 电耗 | `powerUseAvg` | 油车显示「油耗」，否则「电耗」 |
| 总里程 | `totalRideMile` | km |
| 当月里程 | `rideMileageMonth` | 接口单位是**米**，脚本 `/1000` 保留 1 位小数 |
| 骑行信息（中/大） | `vehicleRideHistoryListVO.startTime`、`.dayRideMileage`（没有则 `.rideMileage`）、`.endAddr` | 最近一次骑行 |
| 最后上报 / 更新 | `dataLastUpdateTime` | 中卡「最后上报」、大卡「更新」 |
| 车辆照片 | mine 的 `assistantWholeCarPic`；拿不到时回退 detail 的 `vehicleTypeImageUrl` | 下载后转 base64 缓存 |

另外：

- 卡片左上角「**刷新 HH:mm**」是**手机当前时间**（`new Date()`），不是服务器时间。
- 脚本里还定义了一个 `getFeatureNames(d)`（读 `checkVehicleFunctionSign*` 字段），目前**没有用到**，属于死代码。
- `mine` 接口返回的车：`data` 可能是数组，脚本取 `data[0]`；`deviceId` 依次看 `deviceId / device_id / vehicleId`。

---

## 6. 数据更新逻辑

### 6.1 每次运行做什么（顺序固定）

```
读 Keychain/文件里的 token → 没有 token：小组件显示「⚠️ 未登录」
        ↓
读 Keychain/cfmoto_cache.json → 取缓存的 deviceId（small 小组件不加载照片）
        ↓
deviceId 有效？（必须是正整数，-1/0/空 都算无效）
   ├─ 否 → GET mine?position=1（最多试 4 次，间隔 1.5s）
   │        ├─ 拿到合法 deviceId → 写缓存（连同照片 base64）
   │        └─ 拿不到 → 抛错（显示「获取失败 · 车型信息还没同步好…」），不再往下请求
   └─ 是 → 跳过 mine
        ↓
GET detail/v1?deviceId=…&type=2
   ├─ code != 0 → 清掉缓存里的 deviceId，抛错「接口返回 code=…」
   └─ 成功 → 若还没有照片，用 detail 的 vehicleTypeImageUrl 再下载一次
        ↓
buildWidget() 渲染（小/中/大）→ Script.setWidget()
```

### 6.2 刷新时机

- **没有任何定时器 / 后台任务**。脚本只在 iOS 调起它的时候执行：
  1. **小组件刷新**：iOS 自己安排（Scriptable 小组件的刷新频率由系统决定，一般**十几分钟到半小时**一次，低电量模式/夜间会更慢；脚本**没有**设置 `refreshAfterDate`，不强求更勤）。
  2. **手动运行**：在 Scriptable App 里点 ▶，或在快捷指令里调用；这时会立刻请求一次并刷新。
- 因此 **桌面上看到的不是实时数据**，最坏可能滞后几十分钟。急用就看卡片上的「最后上报」时间，或去 App 里运行一下。

### 6.3 本地缓存

两个文件放在 Scriptable 的本地文档目录（`FileManager.local().documentsDirectory()`）：

| 文件 | 内容 | 何时写 / 清 |
| --- | --- | --- |
| Keychain `cfmoto_token_v1` + `cfmoto_token.txt` | `ticket=…; user_id=…` | 登录成功时两处都写；「删除 Token」时两处都删。Keychain 在 App 与小组件之间共享 |
| Keychain `cfmoto_device_id_v1` + `cfmoto_cache.json` | `{ "deviceId": "12345" }` | 拿到有效 deviceId 时写；`saveToken`（换 token）和 `deleteToken` 会删掉；detail 返回 code≠0 时只把 deviceId 清空 |
| `cfmoto_carimg.txt` | 车辆照片 base64（最长边缩到 ≤600px） | 下载照片后写；**small 小组件不读它**（省内存） |

- **deviceId 只认正整数**（`normalizeDeviceId`）。服务端在“车型还没同步 / 账号下没车”时会回 `-1` 这种占位值，旧版本会把它写进缓存，之后每次都请求 `detail/v1?deviceId=-1&type=2` → 一直 500。现在这种值会被判定为无效：不会缓存，读缓存时也会被丢掉、自动重新走 `mine`。
- 车辆照片只下载一次（base64 缩到 ≤600px，存在 `cfmoto_carimg.txt`）；想换图删掉它即可。

### 6.4 App 内的操作菜单

在 Scriptable App 里运行（非小组件）时会先弹菜单：

| 情况 | 菜单项 |
| --- | --- |
| 已登录 | 🔄 刷新并显示 ／ 🗑 删除 Token ／ 取消 |
| 未登录 | 🔑 密码登录 ／ 📋 粘贴 Token ／ 取消 |

> 小组件环境里（`config.runsInWidget`）**不会**弹任何交互框：没登录就显示「⚠️ 未登录」。要登录得先在 Scriptable App 里跑一次。

---

## 7. 常见问题排查

| 现象 | 原因 / 处理 |
| --- | --- |
| 卡片显示「⚠️ 未登录」 | 在 Scriptable App 里运行一次，选密码登录/粘贴 Token |
| 「获取失败 · 车型信息还没同步好（deviceId 无效）」 | 服务端没给有效 deviceId。确认账号下已绑定车辆，等几十秒再刷新；**不要**手动把 DEVICE_ID 填成 -1 |
| 「获取失败 · 接口返回 code=… 」（500 等） | 可能是缓存 deviceId 失效或接口变了。脚本会清掉缓存 deviceId，下次重新走 mine；仍不行就删 Token 重新登录 |
| 数字一直不变 / 很旧 | iOS 小组件刷新很懒，看「最后上报」时间；手动打开 Scriptable 跑一次 |
| 没有车辆照片 | 检查网络；脚本会回退 `vehicleTypeImageUrl`；也可删 `cfmoto_cache.json` 重新拉 |
| 想换账号 | App 内运行 → 菜单「🗑 删除 Token」→ 再登录（会自动清缓存） |
| 登录失败 code=… | 手机号/密码错误，或改成了用短信验证码登录；重新试 |

---

## 8. 配置项（脚本顶部）

```js
const BASE = "https://c.cfmoto.com";
const APP_ID = "gxNLnk9s";
const APP_SECRET = "…";          // 来自 GitHub 同类型签到脚本
const DEVICE_ID = "";            // 留空自动从 mine 取；填了则跳过 mine（必须是数字）
const TYPE = "2";                // detail/v1 的 type，固定 2
const UA = "MOBILE|Android|…";   // 伪装成官方 App 的 UA
```

正常使用**不需要改任何配置**：登录后 `deviceId` 自动取、自动缓存。

---

## 9. 免责 / 合规提示

- 脚本调用的是春风官方 App 的私有接口与签名方式（来自 GitHub 上同类型签到脚本），**仅限个人自用**学习/查询自己的车辆；
- 接口和签名可能随 App 版本更新而失效；
- 不要把账号、Token、`APP_SECRET` 分享到公开仓库 / 群里。
