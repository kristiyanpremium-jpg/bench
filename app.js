(function () {
  "use strict";

  var CFG_KEY = "bench.cfg.v1";
  var DEFAULTS = { mode: "reader", relay: "", last: "" };
  var cfg = Object.assign({}, DEFAULTS);

  var $ = function (id) { return document.getElementById(id); };
  var frame = $("frame");
  var input = $("url");
  var banner = $("banner");
  var modeLabel = $("modeLabel");
  var panel = $("panel");

  function loadCfg() {
    try {
      var raw = localStorage.getItem(CFG_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return;
      cfg.mode = parsed.mode === "relay" || parsed.mode === "direct" ? parsed.mode : "reader";
      cfg.relay = typeof parsed.relay === "string" ? parsed.relay : "";
      cfg.last = typeof parsed.last === "string" ? parsed.last : "";
    } catch (err) {
      // Private mode, quota, corrupt JSON: defaults stand and the site still runs.
    }
  }

  function saveCfg() {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (err) {}
  }

  function relayBase() {
    return String(cfg.relay || "").trim().replace(/\/+$/, "");
  }

  // Bare hostnames become https, anything else becomes a search.
  function toUrl(raw) {
    var u = String(raw || "").trim();
    if (!u) return "";
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) return u;
    if (!/\s/.test(u) && /^[^\s\/]+\.[^\s\/]{2,}/.test(u)) return "https://" + u;
    return "https://duckduckgo.com/html/?q=" + encodeURIComponent(u);
  }

  function srcFor(u) {
    if (!u) return "about:blank";
    if (cfg.mode === "direct") return u;
    if (cfg.mode === "relay") {
      var base = relayBase();
      if (base) return base + "/proxy?url=" + encodeURIComponent(u);
      return "https://r.jina.ai/" + u; // relay picked but empty: stay useful
    }
    return "https://r.jina.ai/" + u;
  }

  function refreshChrome() {
    var suffix = "";
    if (cfg.mode === "relay") {
      suffix = relayBase() ? " - " + relayBase().replace(/^https?:\/\//, "") : " - unset";
    }
    modeLabel.textContent = "mode: " + cfg.mode + suffix;
    banner.classList.toggle("show", cfg.mode === "relay" && !relayBase());
    var radios = document.querySelectorAll('input[name="mode"]');
    for (var i = 0; i < radios.length; i++) {
      radios[i].checked = radios[i].value === cfg.mode;
    }
    $("relay").value = cfg.relay || "";
  }

  function go(raw) {
    var u = toUrl(raw);
    if (!u) return;
    cfg.last = String(raw || "").trim();
    saveCfg();
    frame.src = srcFor(u);
    input.value = cfg.last;
    input.blur();
    document.title = "Docs";
  }

  // about:blank tab: no address bar history, no referrer, title reads as a doc.
  function ghost(raw) {
    var u = toUrl(raw || input.value);
    if (!u) return;
    var w = window.open("about:blank", "_blank");
    if (!w) return;
    var src = srcFor(u).replace(/"/g, "&quot;");
    var doc = w.document;
    doc.open();
    doc.write(
      '<!doctype html><html><head><meta charset="utf-8"><title>Docs</title>' +
      '<style>html,body{margin:0;height:100%;background:#fff}' +
      'iframe{border:0;width:100%;height:100%;display:block}</style></head><body>' +
      '<iframe referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin ' +
      'allow-forms allow-popups allow-modals allow-downloads allow-presentation" src="' +
      src + '"></iframe></body></html>'
    );
    doc.close();
  }

  function panic() {
    document.title = "Untitled document - Google Docs";
    try { history.replaceState(null, "", location.pathname); } catch (err) {}
    location.replace("https://docs.google.com/document/u/0/");
  }

  loadCfg();
  refreshChrome();
  if (cfg.last) input.value = cfg.last;

  $("open").addEventListener("click", function () { go(input.value); });
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); go(input.value); }
  });
  $("ghost").addEventListener("click", function () { ghost(input.value); });
  $("settings").addEventListener("click", function () {
    refreshChrome();
    if (typeof panel.showModal === "function") panel.showModal();
    else panel.setAttribute("open", "open");
  });
  $("closePanel").addEventListener("click", function () { panel.close(); });
  $("save").addEventListener("click", function () {
    var picked = document.querySelector('input[name="mode"]:checked');
    if (picked) cfg.mode = picked.value;
    cfg.relay = $("relay").value.trim();
    saveCfg();
    refreshChrome();
    panel.close();
    if (cfg.last) go(cfg.last);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (panel.open) return; // native dialog close wins this press
      e.preventDefault();
      panic();
    }
    if (e.key.toLowerCase() === "h" && e.ctrlKey && e.shiftKey) {
      e.preventDefault();
      document.body.classList.toggle("clean");
    }
    if (e.key.toLowerCase() === "l" && e.ctrlKey) {
      e.preventDefault();
      document.body.classList.remove("clean");
      input.focus();
      input.select();
    }
  });

  // A proxied page can try to rewrite the title; keep the doc look.
  setInterval(function () {
    if (document.title !== "Docs") document.title = "Docs";
  }, 900);
})();
