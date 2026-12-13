/* txtsite - tiny ES5-only enhancement script. The site is fully usable without it. */
(function () {
  "use strict";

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
