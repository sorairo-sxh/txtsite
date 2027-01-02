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
    var fontFamilyBtn = makeButton("reader-font-family", "字体：默认", "切换字体");
    var minusBtn = makeButton("reader-font-minus", "A-", "减小字号");
    var plusBtn = makeButton("reader-font-plus", "A+", "放大字号");
    var fontLabel = document.createElement("span");
    fontLabel.id = "reader-font-label";
    fontLabel.className = "font-size-label";
    fontLabel.innerHTML = "16px";

    tools.appendChild(fsBtn);
    tools.appendChild(themeBtn);
    tools.appendChild(fontFamilyBtn);
    tools.appendChild(minusBtn);
    tools.appendChild(fontLabel);
    tools.appendChild(plusBtn);
    if (pre.parentNode) {
      pre.parentNode.insertBefore(tools, pre);
    }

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
        setFs(false);
        if (fsElement()) {
          exitNativeFs();
        }
      } else {
        setFs(true);
        requestNativeFs();
      }
    };
    function onFullscreenChange() {
      if (fsElement()) {
        if (!fsOn) {
          setFs(true);
        }
      } else if (fsOn) {
        setFs(false);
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
            setFs(false);
          }
        },
        false
      );
    }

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

    var FONT_FAMILY_KEY = "txtsite.reader.fontfamily";
    var FONT_FAMILIES = [
      { label: "默认", css: "" },
      {
        label: "宋体",
        css: '"Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", "SimSun", serif',
      },
      {
        label: "黑体",
        css: '"Noto Sans CJK SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
      },
      {
        label: "等宽",
        css: '"Noto Sans Mono CJK SC", "Cascadia Mono", Consolas, "Courier New", monospace',
      },
    ];
    var fontFamilyIndex = parseInt(storeGet(FONT_FAMILY_KEY), 10);
    if (!(fontFamilyIndex >= 0 && fontFamilyIndex < FONT_FAMILIES.length)) {
      fontFamilyIndex = 0;
    }
    function applyFontFamily() {
      var preset = FONT_FAMILIES[fontFamilyIndex];
      pre.style.fontFamily = preset.css;
      fontFamilyBtn.innerHTML = "字体：" + preset.label;
    }
    fontFamilyBtn.onclick = function () {
      fontFamilyIndex = (fontFamilyIndex + 1) % FONT_FAMILIES.length;
      storeSet(FONT_FAMILY_KEY, String(fontFamilyIndex));
      applyFontFamily();
    };
    applyFontFamily();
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
