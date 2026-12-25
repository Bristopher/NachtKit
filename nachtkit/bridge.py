from __future__ import annotations

import json
import threading
import urllib.parse
from collections.abc import Callable
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from .state import APP_VERSION

USERSCRIPT_TEMPLATE = r"""// ==UserScript==
// @name         NachtKit Workshop Bridge
// @namespace    nachtkit.local
// @version      1.0.0
// @description  Send Black Ops III workshop items straight to NachtKit; optionally remap Subscribe to a local download.
// @match        https://steamcommunity.com/sharedfiles/filedetails/*
// @match        https://steamcommunity.com/app/311210/workshop/*
// @match        https://steamcommunity.com/workshop/browse/?appid=311210*
// @match        https://steamcommunity.com/myworkshopfiles/?appid=311210*
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      127.0.0.1
// ==/UserScript==
(function () {
  'use strict';
  var PORT = __PORT__;
  var BASE = 'http://127.0.0.1:' + PORT;
  var remap = GM_getValue('remapSubscribe', true);
  var online = false;

  function getItemId() {
    if (!/sharedfiles\/filedetails/.test(location.pathname)) return null;
    var id = new URLSearchParams(location.search).get('id');
    return id && /^\d{5,}$/.test(id) ? id : null;
  }

  function injectStyles() {
    if (document.getElementById('nk-style')) return;
    var style = document.createElement('style');
    style.id = 'nk-style';
    style.textContent = [
      '.nk-float{position:fixed;right:22px;bottom:22px;z-index:99999;display:flex;align-items:center;gap:10px;',
      'padding:11px 16px;border-radius:14px;background:#141922;color:#eef1f6;border:1px solid #ff8a3d;',
      'font:600 13px/1 Inter,Segoe UI,sans-serif;cursor:pointer;box-shadow:0 12px 34px rgba(0,0,0,.45);transition:transform .12s ease,background .12s ease}',
      '.nk-float:hover{background:#1a212d;transform:translateY(-1px)}.nk-float:active{transform:scale(.97)}',
      '.nk-float.nk-off{border-color:#3a4352;color:#9aa5b5}',
      '.nk-float .nk-mark{display:inline-flex;width:20px;height:20px;border-radius:6px;align-items:center;justify-content:center;',
      'background:linear-gradient(180deg,#ffa35c,#f06d1a);color:#1a0d02;font:800 12px/1 Inter,sans-serif}',
      '.nk-inline{display:inline-flex;align-items:center;gap:7px;margin-left:8px;padding:6px 12px;border-radius:8px;',
      'background:rgba(255,138,61,.14);color:#ffb070;border:1px solid rgba(255,138,61,.5);font:600 12px/1.2 Inter,Segoe UI,sans-serif;',
      'cursor:pointer;vertical-align:middle}.nk-inline:hover{background:rgba(255,138,61,.24)}',
      '.nk-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(10px);z-index:100000;max-width:520px;',
      'padding:12px 16px;border-radius:12px;background:#141922;color:#eef1f6;border:1px solid #2a3342;',
      'font:500 13px/1.45 Inter,Segoe UI,sans-serif;box-shadow:0 16px 40px rgba(0,0,0,.5);opacity:0;transition:opacity .18s ease,transform .18s ease}',
      '.nk-toast.nk-show{opacity:1;transform:translateX(-50%) translateY(0)}',
      '.nk-toast.nk-good{border-color:#67d99a}.nk-toast.nk-bad{border-color:#ff6464}',
      '.nk-remapped{outline:1px dashed rgba(255,138,61,.7);outline-offset:2px}'
    ].join('');
    document.head.appendChild(style);
  }

  var toastTimer = null;
  function toast(text, kind) {
    injectStyles();
    var el = document.getElementById('nk-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'nk-toast';
      el.className = 'nk-toast';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.className = 'nk-toast nk-show' + (kind === 'good' ? ' nk-good' : kind === 'bad' ? ' nk-bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'nk-toast'; }, 4800);
  }

  function ping(cb) {
    GM_xmlhttpRequest({
      method: 'GET', url: BASE + '/api/ping', timeout: 2500,
      onload: function (res) {
        try { online = res.status === 200 && JSON.parse(res.responseText).ok === true; } catch (e) { online = false; }
        if (cb) cb(online);
        refresh();
      },
      onerror: function () { online = false; if (cb) cb(false); refresh(); },
      ontimeout: function () { online = false; if (cb) cb(false); refresh(); }
    });
  }

  function send(itemId) {
    toast('Sending item ' + itemId + ' to NachtKit...', '');
    GM_xmlhttpRequest({
      method: 'POST', url: BASE + '/api/workshop/install', timeout: 20000,
      headers: { 'Content-Type': 'application/json', 'X-NachtKit-Client': 'nachtkit-userscript' },
      data: JSON.stringify({ item_id: itemId }),
      onload: function (res) {
        var data = null;
        try { data = JSON.parse(res.responseText); } catch (e) {}
        if (res.status >= 200 && res.status < 300 && data && data.ok) {
          toast('NachtKit is downloading item ' + itemId + ' into your local library.', 'good');
        } else {
          toast('NachtKit said no: ' + ((data && data.error) || ('HTTP ' + res.status)) + '. Is NachtKit open?', 'bad');
        }
      },
      onerror: function () { online = false; refresh(); toast('NachtKit is not running. Open NachtKit and try again.', 'bad'); },
      ontimeout: function () { toast('NachtKit did not answer in time.', 'bad'); }
    });
  }

  function findSubscribeButton() {
    var selectors = ['#SubscribeItemBtn', '.subscribeButton', '.subscribeButtonContainer .general_btn',
      'a[href*="javascript:SubscribeItem"]', '.general_btn[onclick*="SubscribeItem"]'];
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el && el.offsetParent !== null) return el;
    }
    var candidates = document.querySelectorAll('a.general_btn, button.general_btn, .general_btn');
    for (var j = 0; j < candidates.length; j++) {
      var text = (candidates[j].textContent || '').trim();
      if (/^Subscribe$/i.test(text) && candidates[j].offsetParent !== null) return candidates[j];
    }
    return null;
  }

  function ensureInlineButton() {
    var id = getItemId();
    if (!id) return;
    var btn = findSubscribeButton();
    if (!btn) return;
    if (remap) btn.classList.add('nk-remapped');
    else btn.classList.remove('nk-remapped');
    if (btn.dataset.nkInline === '1') return;
    var local = document.createElement('button');
    local.type = 'button';
    local.className = 'nk-inline';
    local.innerHTML = '<span>Download locally</span>';
    local.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
      send(id);
    }, true);
    if (btn.parentElement) {
      btn.parentElement.insertBefore(local, btn.nextSibling);
      btn.dataset.nkInline = '1';
    }
  }

  function ensureFloat() {
    var id = getItemId();
    var existing = document.getElementById('nk-float');
    if (!id) { if (existing) existing.remove(); return; }
    if (existing) {
      existing.className = 'nk-float' + (online ? '' : ' nk-off');
      existing.querySelector('.nk-label').textContent = online ? 'Send to NachtKit' : 'NachtKit offline';
      return;
    }
    var btn = document.createElement('button');
    btn.id = 'nk-float';
    btn.type = 'button';
    btn.className = 'nk-float' + (online ? '' : ' nk-off');
    btn.innerHTML = '<span class="nk-mark">N</span><span class="nk-label">' + (online ? 'Send to NachtKit' : 'NachtKit offline') + '</span>';
    btn.addEventListener('click', function () { send(id); });
    document.body.appendChild(btn);
  }

  function refresh() { injectStyles(); ensureInlineButton(); ensureFloat(); }

  document.addEventListener('click', function (ev) {
    if (!remap) return;
    var id = getItemId();
    if (!id) return;
    var target = ev.target && ev.target.closest ? ev.target.closest('#SubscribeItemBtn, .subscribeButton, .general_btn, a, button') : null;
    if (!target) return;
    var isSubscribe = target.matches('#SubscribeItemBtn, .subscribeButton') ||
      (/^\s*Subscribe\s*$/i.test((target.textContent || '').trim()) && target.classList.contains('general_btn'));
    if (!isSubscribe) return;
    ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
    toast('Subscribe remapped to NachtKit (turn it off in the Tampermonkey menu).', 'good');
    send(id);
  }, true);

  GM_registerMenuCommand('Toggle Subscribe remap (now: ' + (remap ? 'ON' : 'OFF') + ')', function () {
    remap = !remap;
    GM_setValue('remapSubscribe', remap);
    toast('NachtKit Subscribe remap is now ' + (remap ? 'ON' : 'OFF'), '');
    refresh();
  });
  GM_registerMenuCommand('Check NachtKit connection', function () {
    ping(function (ok) { toast(ok ? 'NachtKit is listening on port ' + PORT : 'NachtKit is not running on port ' + PORT, ok ? 'good' : 'bad'); });
  });

  var lastHref = location.href;
  setInterval(function () {
    if (location.href !== lastHref) { lastHref = location.href; }
    refresh();
  }, 1200);
  ping();
  window.addEventListener('load', function () { refresh(); ping(); });
})();
"""


def userscript_for_port(port: int) -> str:
    return USERSCRIPT_TEMPLATE.replace("__PORT__", str(port))


class BridgeServer:
    """Localhost HTTP bridge for the Tampermonkey userscript and browser install page."""

    def __init__(
        self,
        port: int,
        on_install: Callable[[str, str], dict[str, Any]],
        ping_info: Callable[[], dict[str, Any]],
        host: str = "127.0.0.1",
    ) -> None:
        self.requested_port = int(port)
        self.port: int | None = None
        self.host = host
        self._on_install = on_install
        self._ping_info = ping_info
        self._server: ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None

    def start(self) -> int:
        parent = self

        class Handler(BaseHTTPRequestHandler):
            server_version = "NachtKitBridge/1.0"

            def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
                return

            def _send(
                self, status: int, body: bytes, content_type: str, extra: dict[str, str] | None = None
            ) -> None:
                self.send_response(status)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                for key, value in (extra or {}).items():
                    self.send_header(key, value)
                self.end_headers()
                self.wfile.write(body)

            def _json(self, status: int, payload: dict[str, Any]) -> None:
                self._send(status, json.dumps(payload).encode("utf-8"), "application/json; charset=utf-8")

            def do_GET(self) -> None:  # noqa: N802
                path = urllib.parse.urlparse(self.path).path
                if path == "/api/ping":
                    info = {"ok": True, "app": "NachtKit", "version": APP_VERSION}
                    try:
                        info.update(parent._ping_info())
                    except Exception:  # noqa: BLE001
                        pass
                    self._json(200, info)
                    return
                if path == "/nachtkit-workshop.user.js":
                    script = userscript_for_port(parent.port or 0)
                    self._send(
                        200,
                        script.encode("utf-8"),
                        "application/javascript; charset=utf-8",
                        {"Content-Disposition": 'inline; filename="nachtkit-workshop.user.js"'},
                    )
                    return
                if path == "/":
                    html = (
                        "<!doctype html><meta charset='utf-8'><title>NachtKit bridge</title>"
                        "<style>body{background:#0b0e13;color:#eef1f6;font:15px/1.6 system-ui;padding:40px;max-width:640px;margin:auto}"
                        "a{color:#ff9a54}code{background:#171c25;padding:2px 6px;border-radius:6px}</style>"
                        "<h1>NachtKit bridge is running</h1>"
                        f"<p>Port <code>{parent.port}</code>.</p>"
                        "<p><a href='/nachtkit-workshop.user.js'>Install the NachtKit Workshop userscript</a></p>"
                    )
                    self._send(200, html.encode("utf-8"), "text/html; charset=utf-8")
                    return
                self._json(404, {"ok": False, "error": "Not found"})

            def do_OPTIONS(self) -> None:  # noqa: N802
                self.send_response(204)
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type, X-NachtKit-Client")
                self.end_headers()

            def do_POST(self) -> None:  # noqa: N802
                path = urllib.parse.urlparse(self.path).path
                if path != "/api/workshop/install":
                    self._json(404, {"ok": False, "error": "Not found"})
                    return
                client = (self.headers.get("X-NachtKit-Client") or "").strip().lower()
                if client != "nachtkit-userscript":
                    self._json(403, {"ok": False, "error": "Missing NachtKit client header"})
                    return
                try:
                    length = int(self.headers.get("Content-Length") or "0")
                    if length <= 0 or length > 64 * 1024:
                        raise ValueError("Invalid body length")
                    payload = json.loads(self.rfile.read(length).decode("utf-8", errors="replace"))
                    if not isinstance(payload, dict):
                        raise ValueError("Invalid JSON body")
                    raw_id = str(payload.get("item_id") or payload.get("url") or "").strip()
                    from .workshop import parse_item_id

                    item_id = parse_item_id(raw_id)
                    if not item_id:
                        raise ValueError("Missing or invalid workshop item ID")
                    result = parent._on_install(item_id, "userscript")
                    self._json(202, {"ok": True, "item_id": item_id, **result})
                except Exception as exc:  # noqa: BLE001
                    self._json(400, {"ok": False, "error": str(exc)})

        last_error: Exception | None = None
        for offset in range(0, 12):
            candidate = self.requested_port + offset
            try:
                server = ThreadingHTTPServer((self.host, candidate), Handler)
            except OSError as exc:
                last_error = exc
                continue
            self._server = server
            self.port = int(server.server_address[1])
            self._thread = threading.Thread(target=server.serve_forever, name="nachtkit-bridge", daemon=True)
            self._thread.start()
            return self.port
        raise RuntimeError(f"Could not start the local bridge server: {last_error}")

    def stop(self) -> None:
        server = self._server
        self._server = None
        if server is not None:
            try:
                server.shutdown()
            except Exception:  # noqa: BLE001
                pass
            try:
                server.server_close()
            except Exception:  # noqa: BLE001
                pass
        self.port = None
