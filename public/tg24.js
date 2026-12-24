/* ===================================================================== */
(function (W, D) {
  'use strict'

  var $ = function (id) { return D.getElementById(id) }

  /*
   * ------------------------------------------------------------------
   * ------------------------------------------------------------------
   */

  function nodeLen (n) {
    if (n.nodeType === 3) return n.nodeValue.length
    if (n.nodeName === 'IMG') return (n.getAttribute('alt') || '').length
    if (n.nodeName === 'BR') return 1
    var t = 0
    for (var i = 0; i < n.childNodes.length; i++) t += nodeLen(n.childNodes[i])
    return t
  }

  function readValue (host) {
    var out = ''
    var walk = function (n) {
      for (var i = 0; i < n.childNodes.length; i++) {
        var c = n.childNodes[i]
        if (c.nodeType === 3) out += c.nodeValue
        else if (c.nodeName === 'IMG') out += (c.getAttribute('alt') || '')
        else if (c.nodeName === 'BR') out += '\n'
        else walk(c)
      }
    }
    walk(host)
    return out
  }

  function writeValue (host, text) {
    host.innerHTML = ''
    var s = String(text == null ? '' : text)
    if (!s) return
    var lines = s.split('\n')
    for (var i = 0; i < lines.length; i++) {
      if (i) host.appendChild(D.createElement('br'))
      appendRich(host, lines[i])
    }
  }

  function appendRich (host, line) {
    if (!line) return
    var IM = W.EMOJIIMG
    if (!IM || !IM.isReady || !IM.isReady() || !IM.enabled || !IM.enabled()) {
      host.appendChild(D.createTextNode(line))
      return
    }
    var tmp = D.createElement('span')
    tmp.appendChild(D.createTextNode(line))
    try { IM.sweepNode ? IM.sweepNode(tmp) : IM.sweep(tmp) } catch (e) {}
    while (tmp.firstChild) host.appendChild(tmp.firstChild)
  }

  /*
   * ------------------------------------------------------------------
   * ------------------------------------------------------------------
   */

  function offsetOf (host, node, offset) {
    var n = 0
    var done = false
    var walk = function (parent) {
      for (var i = 0; i < parent.childNodes.length && !done; i++) {
        var c = parent.childNodes[i]
        if (c === node) {
          if (c.nodeType === 3) { n += offset; done = true; return }
          for (var k = 0; k < offset && k < c.childNodes.length; k++) n += nodeLen(c.childNodes[k])
          done = true
          return
        }
        if (c.nodeType === 3) n += c.nodeValue.length
        else if (c.nodeName === 'IMG') n += (c.getAttribute('alt') || '').length
        else if (c.nodeName === 'BR') n += 1
        else {
          walk(c)
          if (done) return
        }
      }
    }
    if (node === host) {
      for (var k = 0; k < offset && k < host.childNodes.length; k++) n += nodeLen(host.childNodes[k])
      return n
    }
    walk(host)
    return n
  }

  function pointAt (host, pos) {
    var left = pos
    var found = null
    var walk = function (parent) {
      for (var i = 0; i < parent.childNodes.length && !found; i++) {
        var c = parent.childNodes[i]
        if (c.nodeType === 3) {
          if (left <= c.nodeValue.length) { found = { node: c, off: left }; return }
          left -= c.nodeValue.length
        } else if (c.nodeName === 'IMG') {
          var L = (c.getAttribute('alt') || '').length
          if (left < L) { found = { node: parent, off: i }; return }
          if (left === L) { found = { node: parent, off: i + 1 }; return }
          left -= L
        } else if (c.nodeName === 'BR') {
          if (left === 0) { found = { node: parent, off: i }; return }
          left -= 1
        } else {
          walk(c)
        }
      }
    }
    walk(host)
    if (found) return found
    return { node: host, off: host.childNodes.length }
  }

  function getSel (host) {
    var s = W.getSelection ? W.getSelection() : null
    if (!s || !s.rangeCount) return { start: 0, end: 0 }
    var r = s.getRangeAt(0)
    if (!host.contains(r.startContainer) || !host.contains(r.endContainer)) {
      var L = readValue(host).length
      return { start: L, end: L }
    }
    var a = offsetOf(host, r.startContainer, r.startOffset)
    var b = offsetOf(host, r.endContainer, r.endOffset)
    return { start: Math.min(a, b), end: Math.max(a, b) }
  }

  function setSel (host, a, b) {
    if (b == null) b = a
    var s = W.getSelection ? W.getSelection() : null
    if (!s) return
    var p1 = pointAt(host, a)
    var p2 = pointAt(host, b)
    try {
      var r = D.createRange()
      r.setStart(p1.node, p1.off)
      r.setEnd(p2.node, p2.off)
      s.removeAllRanges()
      s.addRange(r)
    } catch (e) {}
  }

  /*
   * ------------------------------------------------------------------
   * ------------------------------------------------------------------
   */

  function upgrade () {
    var old = $('input')
    if (!old || old.__rich) return
    if (old.tagName !== 'TEXTAREA') return

    var host = D.createElement('div')
    host.id = 'input'
    host.className = (old.className || '') + ' rich-input'
    host.setAttribute('contenteditable', 'plaintext-only')
    if (host.contentEditable !== 'plaintext-only') host.setAttribute('contenteditable', 'true')
    host.setAttribute('role', 'textbox')
    host.setAttribute('aria-multiline', 'true')
    host.setAttribute('data-ph', old.getAttribute('placeholder') || '')
    host.setAttribute('dir', 'auto')
    host.spellcheck = false
    host.__rich = true

    Object.defineProperty(host, 'value', {
      configurable: true,
      get: function () { return readValue(host) },
      set: function (v) {
        writeValue(host, v)
        refreshPh(host)
      }
    })
    Object.defineProperty(host, 'selectionStart', {
      configurable: true,
      get: function () { return getSel(host).start },
      set: function (v) { setSel(host, v, getSel(host).end) }
    })
    Object.defineProperty(host, 'selectionEnd', {
      configurable: true,
      get: function () { return getSel(host).end },
      set: function (v) { setSel(host, getSel(host).start, v) }
    })
    Object.defineProperty(host, 'placeholder', {
      configurable: true,
      get: function () { return host.getAttribute('data-ph') || '' },
      set: function (v) { host.setAttribute('data-ph', v == null ? '' : v) }
    })
    Object.defineProperty(host, 'rows', {
      configurable: true, get: function () { return 1 }, set: function () {}
    })

    host.setSelectionRange = function (a, b) { setSel(host, a, b) }

    host.setRangeText = function (text, start, end, mode) {
      var v = readValue(host)
      if (start == null) { var s0 = getSel(host); start = s0.start; end = s0.end }
      if (end == null) end = start
      var next = v.slice(0, start) + text + v.slice(end)
      writeValue(host, next)
      var caret = mode === 'start' ? start
        : mode === 'select' ? start
          : start + text.length
      setSel(host, mode === 'select' ? start : caret, mode === 'select' ? start + text.length : caret)
      refreshPh(host)
      return undefined
    }

    host.select = function () { setSel(host, 0, readValue(host).length) }

    old.parentNode.replaceChild(host, old)

    host.addEventListener('keydown', function (e) {
      var coarse = false
      try { coarse = W.matchMedia && W.matchMedia('(pointer: coarse)').matches } catch (err) {}
      if (e.key === 'Enter' && (e.shiftKey || coarse)) {
        e.preventDefault()
        insertText(host, '\n')
        fireInput(host)
        return
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        var onEnter = true
        try { onEnter = !(W.SET && W.SET.sendOnEnter === false) } catch (err) {}
        if (onEnter) {
          setTimeout(function () { refreshPh(host) }, 0)
          return
        }
      }
    })

    host.addEventListener('paste', function (e) {
      var cd = e.clipboardData || W.clipboardData
      if (!cd) return
      var hasFile = false
      try {
        for (var i = 0; i < (cd.items || []).length; i++) {
          if (cd.items[i].kind === 'file') { hasFile = true; break }
        }
      } catch (err) {}
      if (hasFile) return
      var t = ''
      try { t = cd.getData('text/plain') || '' } catch (err) {}
      e.preventDefault()
      insertText(host, t)
      fireInput(host)
    })

    host.addEventListener('drop', function (e) {
      var dt = e.dataTransfer
      if (!dt) return
      if (dt.files && dt.files.length) return
      var t = ''
      try { t = dt.getData('text/plain') || '' } catch (err) {}
      if (!t) return
      e.preventDefault()
      insertText(host, t)
      fireInput(host)
    })

    host.addEventListener('input', function () { refreshPh(host) })
    refreshPh(host)

    var EMO = /[‼-㊙\u{1F000}-\u{1FAFF}\u{FE0F}\u{200D}]/u
    host.addEventListener('input', function () {
      var IM = W.EMOJIIMG
      if (!IM || !IM.isReady || !IM.isReady() || !IM.enabled || !IM.enabled()) return
      var need = false
      var scan = function (p) {
        for (var i = 0; i < p.childNodes.length && !need; i++) {
          var c = p.childNodes[i]
          if (c.nodeType === 3) { if (EMO.test(c.nodeValue)) need = true }
          else if (c.nodeType === 1 && c.nodeName !== 'IMG') scan(c)
        }
      }
      scan(host)
      if (!need) return
      var sel = getSel(host)
      var v = readValue(host)
      writeValue(host, v)
      setSel(host, sel.start, sel.end)
    })

    W.addEventListener('emoji-set-changed', function () {
      var sel = getSel(host)
      var v = readValue(host)
      writeValue(host, v)
      setSel(host, sel.start, sel.end)
    })
  }

  function insertText (host, t) {
    if (!t) return
    var sel = getSel(host)
    var v = readValue(host)
    var next = v.slice(0, sel.start) + t + v.slice(sel.end)
    writeValue(host, next)
    setSel(host, sel.start + t.length)
    refreshPh(host)
  }

  function fireInput (host) {
    try { host.dispatchEvent(new Event('input', { bubbles: true })) } catch (e) {}
  }

  function refreshPh (host) {
    var empty = !readValue(host).trim()
    host.classList.toggle('is-empty', empty)
    if (empty && host.childNodes.length === 1 && host.firstChild.nodeName === 'BR') {
      host.innerHTML = ''
    }
  }

  /*
   * ------------------------------------------------------------------
   *
   * ------------------------------------------------------------------
   */

  upgrade()
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', upgrade)

  W.RICHINPUT = {
    upgrade: upgrade,
    read: readValue,
    write: writeValue,
    _len: nodeLen,
    _offsetOf: offsetOf,
    _pointAt: pointAt
  }
})(window, document)
