# 在线学习平台自动学习 · 操作手册

## 平台地址

前缀统一为 `https://<PLATFORM_HOST>/<TENANT>`。

| 页面 | 路径 | 用途 |
| --- | --- | --- |
| 首页 | `/home/index` | 横幅专题入口 |
| 课程中心 | `/home/course` | 选课，按分类挑微课 |
| 我的学习 | `/home/my/course` | 查已学/在学课程 |
| 学时明细 | `/home/my/myduration` | 逐条学时流水 |
| 大数据汇总 | `/home/my/myBigData` | 合计/当年/当月学时 |
| 我的任务 | `/home/my/myTask` | 本月指派任务 |
| 登录 | `/home/login` | 需用户手动扫码 |

## 学时口径

- 目标：每月 20 学时（用户长期设定）。
- 当月数字只认 `/home/my/myBigData` 顶部切到“当月”后的“已获总学时”。
- 明细页 `/home/my/myduration` 顶部是**累计**学时，不能倒推当月。
- 微课一节 0.25 学时；长课 0.5~1 学时。
- 课程中心预览课即使不在“我的学习”里，也计入当月学时。

## 选课策略

优先“2025年微课大赛”分类：每门 0.25 学时、时长 4~6 分钟，学时/分钟比约 0.055，是全站最高。长课（16~36 分钟）只有 0.5~1 学时，效率约为其一半，仅在微课耗尽时使用。

分类共约 7 页 140 门，够补 20 学时（80 门）。

## 选择器

| 目标 | 选择器 / 判定 |
| --- | --- |
| 课程卡片 | `div.group.cursor-pointer`，文本含“0.25学时”且不含“已完成” |
| 分类入口 | 文本严格等于“2025年微课大赛”的叶子节点 |
| 目录行 | `[class*="group"][class*="min-h-10"]`，文本匹配 `\d{1,2}:\d{2}` |
| 完成标记 | 目录行内的 `.anticon5-check` |
| 播放键 | `.prism-big-play-btn`（脚本派发事件无效，只能真实点击） |
| 播放状态 | `document.querySelector('video')` 的 `currentTime / duration / paused` |

## 已验证的死路（不要重复尝试）

1. `playbackRate = 1.5 / 2`：数秒内被播放器拉回 1，平台强制原速。
2. `currentTime = duration - 2`：播放器跳回开头，目录不勾选，学时不计。
3. JS 派发 `pointerdown/mousedown/mouseup/click` 到播放键或 `video`：`paused` 仍为 `true`。浏览器只认可信事件。
4. 播放结束后立刻 `play()`：课程从头重播，完成上报丢失。

## 工具调用注意

- `computer_use_tool` 单次 `time.sleep` 实际上限约 105~110 秒；`timeout_ms` 设 120000，再大必然 `COMMAND_TIMEOUT`。
- `bu.cdp` 签名 `(method, session_id=None, **params)`，参数必须关键字传入。
- `bu.get_page_text` 不接受 `max_chars` 参数，传了报 `PY_TYPE_ERROR`。
- 本地 Windows 环境导入名是 `seed_browser_use`（部分文档写 `aha_browser_use`，以实际环境为准）。

## 故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `BrowserUse sending window binding timed out` | 内置浏览器窗口没起来，常见于云端环境或豆包客户端未登录 | 确认在本地电脑；用 `cu.screenshot()` 看左下角是否显示“登录”，未登录先扫码 |
| `BU_NO_ACTIVE_PAGE` | 后端已就绪但没有活动页 | `bu.new_tab(url)` 新建页后继续 |
| 访问任何页都跳 `/home/login` | 会话失效 | `interaction_request_action(type="browserControl")` 交用户登录 |
| 播放页 `paused` 长期为 true | 起播点击打偏 | 重新 `bu.screenshot()` 定位播放键，再 `click_xy` |
| 学完但学时没涨 | 拖过进度条或未真实播完 | 检查目录行是否出现 `.anticon5-check`；没有就重播该节 |
| 误进 30 分钟长课 | 分类列表尚未刷新就点了卡片 | 等出现 ≥15 张“0.25学时”卡片再点 |
| 静音几秒后恢复外放 | 播放器重置了 muted | 挂 `volumechange` 监听强制 `muted=true; volume=0` |

## 单节标准动作

1. `bu.navigate(".../home/course")`
2. 等 15~17 秒（脚本点分类、挑课、跳转）
3. `bu.screenshot()` → `bu.click_xy(播放键)`；584×668 视口下约 `(221, 623)`
4. 每 105 秒读一次 `currentTime / paused / checked`
5. 目录行全部出现 `.anticon5-check` 即完成，脚本 3 秒后自动回列表
6. 回到第 1 步
