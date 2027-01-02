/* txtsite - tiny ES5-only enhancement script. The site is fully usable without it. */
(function () {
  "use strict";

  function hasClass(el, name) {
    return (" " + el.className + " ").indexOf(" " + name + " ") !== -1;
  }
  function addClass(el, name) {
    if (!hasClass(el, name)) {
      el.className = (el.className ? el.className + " " : "") + name;
    }
  }
  function removeClass(el, name) {
    el.className = (" " + el.className + " ")
      .replace(" " + name + " ", " ")
      .replace(/^\s+|\s+$/g, "");
  }
  function storeGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  function storeSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (e) {}
  }

  var docEl = document.documentElement;
  var pre = document.getElementById("content");
  var toggle = document.getElementById("wrap-toggle");
  if (pre && toggle) {
    var wrapped = true;
    toggle.onclick = function () {
      wrapped = !wrapped;
      pre.className = wrapped ? "txt" : "txt pre-nowrap";
      toggle.innerHTML = wrapped ? "自动换行：开" : "自动换行：关";
    };
  }

  /* reader controls: fullscreen, night mode, font size */
  if (pre) {
    var tools = document.createElement("div");
    tools.className = "reader-tools";

    function makeButton(id, label, title) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.id = id;
      btn.className = "btn";
      btn.innerHTML = label;
      btn.setAttribute("title", title);
      return btn;
    }

    var fsBtn = makeButton("reader-fs-btn", "全屏", "全屏阅读");
    var themeBtn = makeButton("reader-theme-btn", "黑夜", "切换黑夜/白天");
    var minusBtn = makeButton("reader-font-minus", "A-", "减小字号");
    var plusBtn = makeButton("reader-font-plus", "A+", "放大字号");
    var fontLabel = document.createElement("span");
    fontLabel.id = "reader-font-label";
    fontLabel.className = "font-size-label";
    fontLabel.innerHTML = "16px";

    tools.appendChild(fsBtn);
    tools.appendChild(themeBtn);
    tools.appendChild(minusBtn);
    tools.appendChild(fontLabel);
    tools.appendChild(plusBtn);
    if (pre.parentNode) {
      pre.parentNode.insertBefore(tools, pre);
    }

    var FS_KEY = "txtsite.reader.fs";
    var fsOn = false;
    function fsElement() {
      return (
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.msFullscreenElement ||
        null
      );
    }
    function updateFsButton() {
      fsBtn.innerHTML = fsOn ? "退出全屏" : "全屏";
    }
    function setFs(on) {
      fsOn = !!on;
      if (fsOn) {
        addClass(docEl, "reader-fs");
      } else {
        removeClass(docEl, "reader-fs");
      }
      updateFsButton();
    }
    function requestNativeFs() {
      var fn =
        docEl.requestFullscreen ||
        docEl.webkitRequestFullscreen ||
        docEl.msRequestFullscreen;
      if (!fn) {
        return;
      }
      try {
        var result = fn.call(docEl);
        if (result && result["catch"]) {
          result["catch"](function () {});
        }
      } catch (e) {}
    }
    function exitNativeFs() {
      var fn =
        document.exitFullscreen ||
        document.webkitExitFullscreen ||
        document.msExitFullscreen;
      if (!fn) {
        return;
      }
      try {
        fn.call(document);
      } catch (e) {}
    }
    fsBtn.onclick = function () {
      if (fsOn) {
        storeSet(FS_KEY, "0");
        setFs(false);
        if (fsElement()) {
          exitNativeFs();
        }
      } else {
        storeSet(FS_KEY, "1");
        setFs(true);
        requestNativeFs();
      }
    };
    function onFullscreenChange() {
      if (fsElement() && !fsOn) {
        storeSet(FS_KEY, "1");
        setFs(true);
      }
      // Native fullscreen ends on page navigation, but the remembered
      // reader-fs state must survive so the next chapter stays fullscreen.
    }
    function applyFsPreference() {
      if (storeGet(FS_KEY) === "1") {
        setFs(true);
      }
    }
    if (document.addEventListener) {
      document.addEventListener("fullscreenchange", onFullscreenChange, false);
      document.addEventListener("webkitfullscreenchange", onFullscreenChange, false);
      document.addEventListener("MSFullscreenChange", onFullscreenChange, false);
      document.addEventListener(
        "keydown",
        function (e) {
          var key = e.keyCode || e.which;
          if (key === 27 && fsOn && !fsElement()) {
            storeSet(FS_KEY, "0");
            setFs(false);
          }
        },
        false
      );
    }
    applyFsPreference();

    var THEME_KEY = "txtsite.reader.theme";
    var storedTheme = storeGet(THEME_KEY);
    var autoDark = !!(
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
    );
    var dark = storedTheme === "dark" || (storedTheme === null && autoDark);
    function applyTheme() {
      removeClass(docEl, "reader-dark");
      removeClass(docEl, "reader-light");
      if (dark) {
        addClass(docEl, "reader-dark");
      } else if (storedTheme !== null) {
        addClass(docEl, "reader-light");
      }
      themeBtn.innerHTML = dark ? "白天" : "黑夜";
    }
    themeBtn.onclick = function () {
      dark = !dark;
      storedTheme = dark ? "dark" : "light";
      storeSet(THEME_KEY, storedTheme);
      applyTheme();
    };
    applyTheme();

    var FONT_KEY = "txtsite.reader.font";
    var MIN_FONT = 12;
    var MAX_FONT = 36;
    var FONT_STEP = 2;
    var initialFont = 16;
    if (window.getComputedStyle) {
      var computed = parseFloat(window.getComputedStyle(pre).fontSize);
      if (!isNaN(computed)) {
        initialFont = Math.round(computed);
      }
    }
    var savedFont = parseInt(storeGet(FONT_KEY), 10);
    var fontSize =
      savedFont >= MIN_FONT && savedFont <= MAX_FONT ? savedFont : initialFont;
    function applyFont() {
      pre.style.fontSize = fontSize + "px";
      fontLabel.innerHTML = fontSize + "px";
    }
    minusBtn.onclick = function () {
      fontSize = Math.max(MIN_FONT, fontSize - FONT_STEP);
      storeSet(FONT_KEY, String(fontSize));
      applyFont();
    };
    plusBtn.onclick = function () {
      fontSize = Math.min(MAX_FONT, fontSize + FONT_STEP);
      storeSet(FONT_KEY, String(fontSize));
      applyFont();
    };
    applyFont();
  }

  var deletes = document.getElementsByClassName
    ? document.getElementsByClassName("js-del")
    : [];
  for (var i = 0; i < deletes.length; i++) {
    deletes[i].onclick = function () {
      var name = this.getAttribute("data-name") || "";
      return window.confirm("确定删除「" + name + "」吗？删除后不可恢复。");
    };
  }
})();
