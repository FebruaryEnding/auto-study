---
name: auto-study
description: 在机构在线学习平台（<PLATFORM_HOST>/<TENANT>）自动完成视频课学时：静音连播微课、播完自动切下一节，并按“每月 20 学时”目标核算当月缺口。当用户说“继续学习”“自动学习”“刷学时”“补学时”“把这个月的课学完”“这个月还差多少学时”时使用。依赖本地 Windows 电脑上豆包内置浏览器（browser use），云主机环境不适用。
---

# 在线学习平台自动学习

## 使用前配置

把以下占位符替换成实际值，再开始执行：

- `<PLATFORM_HOST>`：平台域名
- `<TENANT>`：租户路径，同时改 `scripts/autopilot.js` 顶部的 `TENANT`
- `<TOPIC_ID>`：专题短课列表 ID

目标是替用户把当月学时补到 20，全程静音、真实播放、播完自动切下一节。平台强制 1 倍速，所以时间成本约等于课程时长，不要试图压缩。

## 前置检查

1. 确认执行环境是**本地 Windows 电脑**（不是云主机）。云主机没有内置浏览器窗口，`bu` 会报 `BrowserUse sending window binding timed out`。
2. 打开平台并确认已登录：`bu.navigate("https://<PLATFORM_HOST>/<TENANT>/home/index")`，若跳到 `/home/login`，调用 `interaction_request_action(type="browserControl")` 让用户手动扫码，登录后再继续；不要自己猜账号。
3. 若 `bu` 报 `BU_NO_ACTIVE_PAGE`，先 `bu.new_tab(url)` 建页；报绑定超时则先用 `cu.list_apps()` / `cu.screenshot()` 检查豆包客户端是否处于未登录状态。

## 第一步：算缺口

导航到 `https://<PLATFORM_HOST>/<TENANT>/home/my/myBigData`，页面默认是“合计”，**必须用 JS 点“当月”标签**后再读“已获总学时”，否则读到的是累计值。

```javascript
[...document.querySelectorAll('div,span,li,a')].filter(e=>e.textContent.trim()==='当月'&&e.children.length===0).pop()?.click()
```

- 当月已获学时记为 `H`，缺口 `G = 20 - H`。
- 需要节数：微课一节 0.25 学时，`G / 0.25`。
- 交叉核对明细页 `/home/my/myduration`：顶部是累计学时，最近记录应有 `+0.25` 的流水。当月数字只认 myBigData 的“当月”，不要用累计数倒推。

## 第二步：注入连播脚本

只注入一次，脚本会通过 CDP 常驻，跨页面跳转后仍生效：

```python
script = open(r"<skill目录>\scripts\autopilot.js", encoding="utf-8").read()
bu.cdp("Page.addScriptToEvaluateOnNewDocument", source=script)
```

注意 `bu.cdp` 的签名是 `(method, session_id=None, **params)`，参数必须用关键字传入；把 dict 当第二个位置参数会报 `-32600 Message may have string 'sessionId' property`。移除时用 `bu.cdp("Page.removeScriptToEvaluateOnNewDocument", identifier="1")`。

脚本职责（细节见脚本内注释）：

- `/home/course` 页：点“2025年微课大赛”分类 → 等到出现 ≥15 张“0.25学时”卡片 → 点第一张不含“已完成”的卡片。
- `courseplay` 页：强制静音、守护 volumechange、检测播完后把目录全部打勾的情况上报，并 3 秒后跳回 `/home/course`。
- 不做自动起播（浏览器安全策略拦截脚本派发的播放事件）。

## 第三步：逐节起播（唯一必须人工/工具介入的环节）

每节固定三步循环：

1. `bu.navigate("https://<PLATFORM_HOST>/<TENANT>/home/course")`，随后等约 15–17 秒让脚本完成选课跳转。
2. `bu.screenshot()` 找到播放器中央的圆形播放键，用 `bu.click_xy(x, y)` 真实点击。584×668 视口下归一化坐标约为 `(221, 623)`；窗口尺寸变了必须重新截图定位，不要沿用。
3. 轮询播放进度，单次最多睡 105–110 秒（`computer_use_tool` 的 `timeout_ms` 设 120000，再大必然超时）。读：

```javascript
(()=>{const v=document.querySelector('video');
 return v?{t:+v.currentTime.toFixed(1),d:+v.duration.toFixed(1),paused:v.paused,
 rows:[...document.querySelectorAll('[class*="group"][class*="min-h-10"]')].length,
 checked:[...document.querySelectorAll('[class*="group"][class*="min-h-10"] .anticon5-check')].length}:null})()
```

完成判据：目录行出现 `.anticon5-check`（通常全部行都打勾），脚本会自动跳回课程列表。若 90 秒内 `paused` 仍是 `true`，说明点击没打中，重新截图点击。

## 关键约束（已验证，不要重复试错）

- **起播只能靠真实点击**。对 `.prism-big-play-btn` 或 `video` 派发 `pointerdown/mousedown/mouseup/click`、直接调 `video.play()` 全部无效，`paused` 一直是 `true`。只有工具层点击有效。
- **倍速无效**。设 `playbackRate=1.5` 或 `2`，数秒内被播放器拉回 1。
- **不能拖进度条**。`currentTime = duration - 2` 会被弹回开头，目录不勾选，学时不计。
- **静音会被播放器重置**。每次进播放页补一次：`v.muted=true; v.volume=0;`，并挂 `volumechange` 监听强制回静音。
- **选课要等分类刷新**。刚进 `/home/course` 立刻点卡片可能命中 30 分钟的长课（1 学时），必须等出现“0.25学时”卡片再点，保证选到 4–6 分钟的微课。脚本约 20 秒仍找不到可学微课时会置 `window.__autoStudyNoCard = true`，此时说明微课池耗尽，改去专题短课（`/home/index?microId=<TOPIC_ID>`）或课程中心长课，不要继续空转。
- **播放结束瞬间不要重复 play**。检测到 `currentTime` 回绕先冷却 25 秒，否则会从头重播、错过完成上报。

## 收尾

跑完若干节后回到 `myBigData` 点“当月”核对实际增量，再和 `G` 比对；不要用“跑了 N 节”推算学时。汇报格式：当月已获 / 20、缺口、本次新增节数与学时、剩余预计时长。

更多选择器、URL、故障对照表见 `references/playbook.md`。
