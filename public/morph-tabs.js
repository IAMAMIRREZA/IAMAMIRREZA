/* Shared selection motion: layout is settled once; only a decorative layer moves. */
(function (W, D) {
  W.morphTabSelection = function (bar, from, selected) {
    if (!bar || !from || !selected) return
    var existing = bar.querySelector('.tab-morph-indicator')
    if (existing) { existing.getAnimations().forEach(function (a) { a.cancel() }); existing.remove() }
    bar.querySelectorAll('.tab-morphing').forEach(function (n) { n.classList.remove('tab-morphing') })
    if (!selected.animate ||
      (W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
      D.body.classList.contains('no-anim') || D.documentElement.classList.contains('lite-mode')) return
    var to = selected.getBoundingClientRect(), bounds = bar.getBoundingClientRect()
    if (!to.width || !from.width) return
    var marker = D.createElement('span')
    marker.className = 'tab-morph-indicator'
    marker.setAttribute('aria-hidden', 'true')
    marker.style.cssText = 'left:' + (to.left - bounds.left + bar.scrollLeft) + 'px;top:' + (to.top - bounds.top + bar.scrollTop) + 'px;width:' + to.width + 'px;height:' + to.height + 'px'
    bar.appendChild(marker)
    selected.classList.add('tab-morphing')
    var anim = marker.animate([
      {transform: 'translate(' + (from.left-to.left) + 'px,' + (from.top-to.top) + 'px) scale(' + (from.width/to.width) + ',' + (from.height/to.height) + ')'},
      {transform: 'translate(0,0) scale(1)'}
    ], {duration: 260, easing:'cubic-bezier(.22,1,.36,1)'})
    function done () { selected.classList.remove('tab-morphing'); marker.remove() }
    anim.onfinish = done; anim.oncancel = done
  }
})(window, document)
