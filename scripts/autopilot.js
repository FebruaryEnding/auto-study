/* 在线学习平台连播脚本
 * 用法：bu.cdp("Page.addScriptToEvaluateOnNewDocument", source=<本文件内容>)
 * 职责：课程列表自动挑下一门微课；播放页强制静音、检测完成、自动跳回列表。
 * 不负责起播：浏览器只接受可信点击，必须由 agent 侧 click_xy 点播放键。
 */
(function () {
  if (window.__autoStudy) return;
  window.__autoStudy = true;

  var TENANT = '/<TENANT>';  // 替换为实际租户路径
  var LIMIT = 140;          // 本脚本最多连续跳转节数，防止死循环
  var COOLDOWN = 0;         // 播放结束瞬间的冷却截止时间戳
  var PICK_TIMEOUT = 40;    // 选课轮询次数（每次 500ms，约 20 秒）

  function rows() {
    return [].slice
      .call(document.querySelectorAll('[class*="group"][class*="min-h-10"]'))
      .filter(function (r) { return /\d{1,2}:\d{2}/.test(r.textContent); });
  }

  function checkedRows() {
    return rows().filter(function (r) { return !!r.querySelector('.anticon5-check'); });
  }

  function allDone() {
    var rs = rows();
    return rs.length > 0 && rs.every(function (r) { return !!r.querySelector('.anticon5-check'); });
  }

  function mute(v) {
    if (!v) return;
    try { v.muted = true; v.volume = 0; } catch (e) {}
    if (!v.__muteGuard) {
      v.__muteGuard = true;
      // 播放器会把 muted 重置成 false，必须持续拉回
      v.addEventListener('volumechange', function () {
        if (!v.muted || v.volume > 0) { v.muted = true; v.volume = 0; }
      });
    }
  }

  function backToList() {
    var n = +(localStorage.getItem('autoStudyN') || 0);
    if (n >= LIMIT) return;
    localStorage.setItem('autoStudyN', String(n + 1));
    setTimeout(function () { location.href = TENANT + '/home/course'; }, 3000);
  }

  function clickLeaf(text) {
    var els = [].slice
      .call(document.querySelectorAll('div,span,a,li,p'))
      .filter(function (e) { return e.children.length === 0 && e.textContent.trim() === text; });
    if (els.length) { els[0].click(); return true; }
    return false;
  }

  function findCard() {
    // 只认 0.25 学时的微课；宁可不点，也不误进 30 分钟长课
    var cards = [].slice
      .call(document.querySelectorAll('div.group.cursor-pointer'))
      .filter(function (c) { return /0\.25学时/.test(c.textContent) && !/已完成/.test(c.textContent); });
    return cards[0] || null;
  }

  function pick() {
    var tries = 0;
    function step() {
      tries++;
      var card = findCard();
      if (card) { card.click(); return; }
      if (tries === 1 || tries % 8 === 0) clickLeaf('2025年微课大赛');
      if (tries < PICK_TIMEOUT) setTimeout(step, 500);
      else window.__autoStudyNoCard = true; // 微课池耗尽，需 agent 换来源
    }
    step();
  }

  function tick() {
    var path = location.pathname;

    if (path.indexOf('courseplay') >= 0) {
      var v = document.querySelector('video');
      if (!v) return;
      mute(v);

      // 播放结束后 currentTime 会回绕，先冷却，避免反复 play 导致重播
      if (v.__lastT !== undefined && v.currentTime < v.__lastT - 3) {
        COOLDOWN = Date.now() + 25000;
      }
      v.__lastT = v.currentTime;
      if (Date.now() < COOLDOWN) return;

      if (allDone()) {
        if (!window.__autoStudyMarked) { window.__autoStudyMarked = true; backToList(); }
        return;
      }

      // 尽力而为：很多浏览器会忽略脚本派发的播放事件，起播仍靠真实点击
      if (v.paused) {
        var btn = document.querySelector('.prism-big-play-btn');
        if (btn) {
          ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (t) {
            btn.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }));
          });
        }
        try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      }
      return;
    }

    if (path.indexOf('/home/course') >= 0) {
      if (window.__picking) return;
      window.__picking = true;
      pick();
    }
  }

  setInterval(tick, 2000);
})();
