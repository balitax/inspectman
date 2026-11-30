// Gallery arrows and copy buttons. Everything else is plain HTML and CSS.
(function () {
  var strip = document.querySelector('.strip')
  document.querySelectorAll('.arrow').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!strip) return
      var step = Math.max(320, Math.round(strip.clientWidth * 0.7))
      var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      strip.scrollBy({ left: Number(btn.dataset.dir) * step, behavior: reduce ? 'auto' : 'smooth' })
    })
  })

  document.querySelectorAll('.copy-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var text = btn.dataset.copy || ''
      var done = function () {
        var old = btn.textContent
        btn.textContent = 'Copied'
        setTimeout(function () { btn.textContent = old }, 1600)
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {})
      else done()
    })
  })
})()
