"""Helpers for the optional in-app Steam Workshop browser window."""

from __future__ import annotations

import re
import urllib.parse

from .workshop import parse_item_id

DEFAULT_URL = "https://steamcommunity.com/app/311210/workshop/"
ITEM_URL = "https://steamcommunity.com/sharedfiles/filedetails/?id={item_id}"
ALLOWED_HOSTS = {"steamcommunity.com", "www.steamcommunity.com"}


def browser_url(url: str | None) -> str:
    """Normalize a pasted workshop URL or item id into a safe Steam Community URL."""
    raw = str(url or "").strip()
    if not raw:
        return DEFAULT_URL
    if re.fullmatch(r"\d{5,}", raw):
        return ITEM_URL.format(item_id=raw)
    if raw.startswith("steam://"):
        item_id = parse_item_id(raw)
        return ITEM_URL.format(item_id=item_id) if item_id else DEFAULT_URL
    parsed = urllib.parse.urlparse(raw)
    if parsed.scheme not in ("http", "https") or parsed.hostname not in ALLOWED_HOSTS:
        return DEFAULT_URL
    item_id = parse_item_id(raw)
    if item_id and "/sharedfiles/filedetails" in parsed.path:
        return ITEM_URL.format(item_id=item_id)
    if (
        parsed.path.startswith("/app/311210")
        or parsed.path.startswith("/sharedfiles/filedetails")
        or parsed.path.startswith("/myworkshopfiles")
    ):
        return urllib.parse.urlunparse(parsed._replace(scheme="https", netloc="steamcommunity.com"))
    return DEFAULT_URL


INJECT_JS = r"""
(function () {
  if (window.top !== window) return;
  if (window.__nachtkitInjected) { return; }
  window.__nachtkitInjected = true;

  function showToast(text, good) {
    var el = document.getElementById('nk-wb-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'nk-wb-toast';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.borderColor = good === false ? '#ff6b6b' : '#67d99a';
    el.style.opacity = '1';
    el.style.transform = 'translateY(0)';
    if (window.__nkToastTimer) clearTimeout(window.__nkToastTimer);
    window.__nkToastTimer = setTimeout(function () {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
    }, 4500);
  }

  function callDownload() {
    var api = window.pywebview && window.pywebview.api;
    if (!api || typeof api.download_item !== 'function') {
      showToast('NachtKit is still connecting; try again in a second.', false);
      return;
    }
    showToast('Sending this page to NachtKit...', true);
    api.download_item(location.href).then(function (res) {
      if (res && res.ok) showToast(res.message || 'Queued in NachtKit', true);
      else showToast((res && res.error) || 'Could not queue this page', false);
    }).catch(function (err) {
      showToast('Could not reach NachtKit: ' + err, false);
    });
  }

  function makeButton(id, label) {
    var btn = document.createElement('button');
    btn.id = id;
    btn.type = 'button';
    btn.textContent = label;
    return btn;
  }

  function install() {
    if (!document.body) return;
    if (!document.getElementById('nk-wb-style')) {
      var style = document.createElement('style');
      style.id = 'nk-wb-style';
      style.textContent = [
        '#nk-wb-bar{position:fixed;right:18px;bottom:18px;z-index:2147483000;display:flex;align-items:center;gap:8px;',
        'padding:8px;border-radius:14px;background:#10141bf2;border:1px solid #2b3545;',
        'box-shadow:0 16px 44px rgba(0,0,0,.5);backdrop-filter:blur(10px);font-family:Inter,Segoe UI,sans-serif}',
        '#nk-wb-bar button{height:32px;padding:0 12px;border-radius:9px;border:1px solid #2b3545;background:#151a23;',
        'color:#c8cfda;font:600 12px/1 Inter,Segoe UI,sans-serif;cursor:pointer}',
        '#nk-wb-bar button:hover{border-color:#ff8a3d;color:#eef1f6}',
        '#nk-wb-bar #nk-wb-download{background:linear-gradient(180deg,#ffa05c,#ef7422);border-color:#ffb070;color:#1c0d02}',
        '#nk-wb-bar #nk-wb-download:hover{filter:brightness(1.07);color:#1c0d02}',
        '#nk-wb-download span.nk-wb-mark{display:inline-grid;place-items:center;width:16px;height:16px;margin-right:6px;',
        'border-radius:5px;background:#1c0d02;color:#ffa05c;font:800 10px/1 Inter,sans-serif;vertical-align:-3px}',
        '#nk-wb-toast{position:fixed;left:50%;bottom:74px;transform:translate(-50%,8px);z-index:2147483001;max-width:560px;',
        'padding:11px 15px;border-radius:12px;background:#10141b;border:1px solid #67d99a;color:#eef1f6;',
        'font:500 13px/1.4 Inter,Segoe UI,sans-serif;box-shadow:0 16px 44px rgba(0,0,0,.55);opacity:0;transition:all .18s ease}'
      ].join('');
      document.head.appendChild(style);
    }
    if (!document.getElementById('nk-wb-bar')) {
      var bar = document.createElement('div');
      bar.id = 'nk-wb-bar';
      var home = makeButton('nk-wb-home', 'Workshop home');
      var back = makeButton('nk-wb-back', 'Back');
      var download = makeButton('nk-wb-download', '');
      download.innerHTML = '<span class="nk-wb-mark">N</span>Download with NachtKit';
      back.addEventListener('click', function () { history.back(); });
      home.addEventListener('click', function () { location.href = 'https://steamcommunity.com/app/311210/workshop/'; });
      download.addEventListener('click', callDownload);
      bar.appendChild(home);
      bar.appendChild(back);
      bar.appendChild(download);
      document.body.appendChild(bar);
    }
    if (!document.getElementById('nk-wb-toast')) {
      var toast = document.createElement('div');
      toast.id = 'nk-wb-toast';
      document.body.appendChild(toast);
    }
    update();
  }

  function update() {
    var download = document.getElementById('nk-wb-download');
    if (!download) return;
    var isItemPage = /sharedfiles\/filedetails/.test(location.pathname) && /[?&]id=\d+/.test(location.search);
    download.style.display = isItemPage ? 'inline-flex' : 'none';
  }

  install();
  window.addEventListener('load', install);
  window.addEventListener('popstate', update);
})();
"""
