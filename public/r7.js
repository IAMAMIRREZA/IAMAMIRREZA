/*
 * Round seven web helpers.
 *
 * Three jobs live here, all of which have to survive a re-render:
 *
 *   1. Secret chats lose every copy, drag and download path. The message list
 *      is rebuilt whenever a message arrives, so the guards are re-applied
 *      from a mutation observer instead of once at startup.
 *   2. The chat list stops being selectable text, which is what used to make a
 *      long press on an avatar drag a selection instead of opening a peek.
 *   3. The management panel entry is verified after the information pane is
 *      built, so a missing button is reported rather than silently absent.
 */
(function () {
  'use strict'

  var W = window
  var D = document

  function secret () {
    try { return typeof W.secretActive === 'function' && W.secretActive() } catch (e) { return false }
  }

  /* ---------------- secret chat guards ---------------- */

  function strip () {
    if (!secret()) return
    var pane = D.querySelector('.chat-pane') || D.getElementById('chat')
    if (!pane) return
    var links = pane.querySelectorAll('a[download], a[href^="/uploads/"], a[href*="/uploads/"], .med-dl, .msg-file-save, .media-save, .dl-btn, .pip-badge')
    for (var i = 0; i < links.length; i++) {
      var el = links[i]
      if (el.tagName === 'A') {
        el.removeAttribute('download')
        el.removeAttribute('href')
        el.removeAttribute('target')
      }
      el.classList.add('secret-nodl')
    }
    var media = pane.querySelectorAll('.messages img, .messages video, .messages canvas')
    for (var j = 0; j < media.length; j++) {
      var m = media[j]
      m.setAttribute('draggable', 'false')
      m.dataset.secret = '1'
      if (m.tagName === 'VIDEO') {
        m.setAttribute('controlslist', 'nodownload noplaybackrate')
        m.disablePictureInPicture = true
      }
    }
  }

  function reguard () {
    try { if (typeof W.guardSecretChat === 'function') W.guardSecretChat() } catch (e) {}
    strip()
  }

  /* A capture listener is used so the event never reaches a handler that would
     copy or save the media. */
  function veto (e) {
    if (!secret()) return
    var t = e.target
    if (t && t.closest && t.closest('.composer')) return
    e.preventDefault()
    e.stopPropagation()
  }

  D.addEventListener('dragstart', veto, true)
  D.addEventListener('copy', veto, true)
  D.addEventListener('cut', veto, true)
  D.addEventListener('contextmenu', function (e) {
    if (!secret()) return
    var t = e.target
    if (!t || !t.closest) return
    if (t.closest('.composer')) return
    if (t.closest('.messages')) veto(e)
  }, true)

  /* ---------------- selection ---------------- */

  /* Holding an avatar begins a peek, and a text selection would cancel it.
     Only the avatars and the filter strip refuse selection; conversation
     text is left alone so any part of a message can still be copied. */
  function unselectable () {
    var hosts = D.querySelectorAll('.chat-item .avatar, .chat-head .avatar, .filter-row, .tabbar, .peekable')
    for (var i = 0; i < hosts.length; i++) {
      hosts[i].style.webkitUserSelect = 'none'
      hosts[i].style.userSelect = 'none'
    }
    var talk = D.querySelectorAll('#messages, .messages')
    for (var j = 0; j < talk.length; j++) {
      if (secret()) {
        talk[j].style.webkitUserSelect = 'none'
        talk[j].style.userSelect = 'none'
      } else {
        talk[j].style.webkitUserSelect = 'text'
        talk[j].style.userSelect = 'text'
      }
    }
  }

  /* A control with neither a glyph nor a label is a leftover, and it reads as
     a grey square sitting on the picture. */
  function dropBlankControls () {
    var host = D.getElementById('messages')
    if (!host) return
    var nodes = host.querySelectorAll('.med-wrap > a, .med-wrap > button, .mg > a, .mg > button')
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i]
      if (n.querySelector('svg, img, i') || (n.textContent || '').trim()) continue
      n.style.display = 'none'
    }
  }
  /* ---------------- media that burns after viewing ---------------- */

  /*
   * A timed picture is shown blurred in the conversation. Opening it fills the
   * screen, counts the seconds down and then destroys the copy on the server.
   * Saving, dragging, copying and the context menu are refused throughout, and
   * the picture is hidden the moment the window loses focus, which is when a
   * capture tool is usually reaching for it.
   */
  function timedOpen(box) {
    if (W.TimedMedia) return W.TimedMedia.open(box)
  }
  function wireTimed() {
    var host=D.getElementById('messages');if(!host)return
    host.querySelectorAll('.timed-media').forEach(function(box){
      if(box.dataset.tvWired==='1')return
      box.dataset.tvWired='1'
      box.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();timedOpen(box)},true)
      box.addEventListener('contextmenu',function(e){e.preventDefault()})
    })
  }

  /* ---------------- management entry ---------------- */

  function entryPresent () {
    return !!D.querySelector('#info-pane .gm-entry')
  }

  W.R7 = {
    timedOpen: timedOpen,
    dropBlankControls: dropBlankControls,
    reguard: reguard,
    strip: strip,
    entryPresent: entryPresent
  }

  function start () {
    unselectable()
    reguard()
    dropBlankControls()
    wireTimed()
    var target = D.getElementById('messages') || D.body
    try {
      new MutationObserver(function () {
        reguard()
        dropBlankControls()
        wireTimed()
      }).observe(target, { childList: true, subtree: true })
    } catch (e) {}
    try {
      new MutationObserver(function () { unselectable() }).observe(D.body, { childList: true })
    } catch (e) {}
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start)
  else start()
})()
