(function (W, D) {
  'use strict'

  var $ = function (id) { return D.getElementById(id) }
  var ic = function (n, s) {
    try { return W.icon ? W.icon(n, s || 18) : '' } catch (e) { return '' }
  }
  var fa = function (v) {
    try { return W.faNum ? W.faNum(v) : String(v) } catch (e) { return String(v) }
  }

  var bar = null
  var timer = null
  var startedAt = 0

  function build () {
    if (bar && bar.isConnected) return bar
    bar = D.createElement('div')
    bar.className = 'recbar'
    bar.innerHTML =
      '<span class="rb-dot"></span>' +
      '<span class="rb-time">۰:۰۰</span>' +
      '<span class="rb-hint"></span>' +
      '<button type="button" class="rb-pause" aria-label="Pause recording"></button>' +
      '<button type="button" class="rb-lock" title="قفلِ ضبط"></button>' +
      '<button type="button" class="rb-cancel" title="لغو"></button>'
    var host = $('composer')
    if (host && host.parentNode) host.parentNode.insertBefore(bar, host)
    else D.body.appendChild(bar)

    bar.querySelector('.rb-pause').innerHTML = ic('pause',18)
    bar.querySelector('.rb-pause').onclick = function(e){e.preventDefault();e.stopPropagation();if(W.pauseRec)W.pauseRec()}
    bar.querySelector('.rb-lock').innerHTML = ic('lock', 17)
    bar.querySelector('.rb-cancel').innerHTML = ic('trash', 17) || ic('close', 17)

    bar.querySelector('.rb-lock').onclick = function (e) {
      e.preventDefault(); e.stopPropagation()
      if (W.lockRec) W.lockRec()
    }
    bar.querySelector('.rb-cancel').onclick = function (e) {
      e.preventDefault(); e.stopPropagation()
      if (W.cancelRec) W.cancelRec()
    }
    return bar
  }

  function clock (s) {
    var m = Math.floor(s / 60)
    var r = s % 60
    return fa(m + ':' + (r < 10 ? '0' : '') + r)
  }

  function tick () {
    if (!bar) return
    var el = bar.querySelector('.rb-time')
    if (el) el.textContent = clock(Math.floor(W.recElapsed ? W.recElapsed() : (Date.now() - startedAt) / 1000))
  }

  function show (locked) {
    var b = build()
    startedAt = Date.now()
    b.classList.remove('locked', 'paused')
    b.classList.add('on')
    setHint(locked)
    if (locked) b.classList.add('locked')
    tick()
    clearInterval(timer)
    timer = setInterval(tick, 500)
  }

  function setHint (locked) {
    if (!bar) return
    var h = bar.querySelector('.rb-hint')
    if (!h) return
    h.textContent = locked
      ? 'ضبط قفل است — برای ارسال دکمهٔ ارسال را بزنید'
      : 'رها کنید تا ارسال شود · برای قفل به بالا بکشید'
  }

  function lock () {
    if (!bar) return
    bar.classList.add('locked')
    setHint(true)
  }

  function hide () {
    clearInterval(timer)
    timer = null
    if (!bar) return
    bar.classList.remove('on', 'locked')
  }

  function paused(on){if(!bar)return;bar.classList.toggle('paused',on);var b=bar.querySelector('.rb-pause');b.innerHTML=ic(on?'play':'pause',18);b.setAttribute('aria-label',W.tr?W.tr(on?'ادامهٔ ضبط':'مکث ضبط'):(on?'Resume recording':'Pause recording'));var h=bar.querySelector('.rb-hint');if(on)h.textContent=W.tr?W.tr('ضبط متوقف است'):'Recording paused';else setHint(true)}
  W.RECBAR = { show: show, lock: lock, hide: hide, paused: paused }

  try {
    new MutationObserver(function () {
      if (!D.body.classList.contains('rec-on')) hide()
    }).observe(D.body, { attributes: true, attributeFilter: ['class'] })
  } catch (e) {}
})(window, document)
