// Motion, gallery arrows and copy buttons. The page is complete HTML and CSS without this file.
(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  var $ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)) }

  // ---------- Gallery arrows ----------
  var strip = document.querySelector('.strip')
  $('.arrow').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (!strip) return
      var step = Math.max(320, Math.round(strip.clientWidth * 0.7))
      strip.scrollBy({ left: Number(btn.dataset.dir) * step, behavior: reduce ? 'auto' : 'smooth' })
    })
  })

  // ---------- Copy buttons ----------
  $('.copy-btn').forEach(function (btn) {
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

  // ---------- Nav: shadow after scrolling, and the current section ----------
  var nav = document.querySelector('.nav')
  var onScroll = function () { if (nav) nav.classList.toggle('scrolled', window.scrollY > 8) }
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()

  if ('IntersectionObserver' in window) {
    var links = {}
    $('.links a[href^="#"]').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a })
    // sections without their own nav link borrow the previous one
    var owner = { build: 'build', inspect: 'build', git: 'git', docs: 'docs', scripts: 'docs', install: 'install' }
    var current = null
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return
        var key = owner[e.target.id]
        if (!key || key === current) return
        current = key
        Object.keys(links).forEach(function (k) { if (k === key) links[k].setAttribute('aria-current', 'true'); else links[k].removeAttribute('aria-current') })
      })
    }, { rootMargin: '-45% 0px -50% 0px' })
    Object.keys(owner).forEach(function (id) { var el = document.getElementById(id); if (el) spy.observe(el) })
  }

  // ---------- Scroll reveals ----------
  // Elements are hidden by CSS only when this script runs (html.js), and are always shown again,
  // either by the observer or by the safety timeout, so content can never stay invisible.
  var targets = []
  var add = function (sel, opts) {
    $(sel).forEach(function (el, i) {
      if (el.classList.contains('reveal')) return
      el.classList.add('reveal')
      if (opts && opts.win) el.classList.add('reveal-win')
      el.style.setProperty('--i', String((opts && opts.stagger === false) ? 0 : i))
      targets.push(el)
    })
  }
  add('.facts li')
  $('.copy').forEach(function (c) { $('h2, :scope > p, .ticks li', c).forEach(function (el, i) { el.classList.add('reveal'); el.style.setProperty('--i', String(i)); targets.push(el) }) })
  add('.row .shot .window', { win: true, stagger: false })
  add('.night-head > *')
  add('.git-grid > .window', { win: true, stagger: false })
  add('.git-points > div')
  add('.docs-head .shot .window', { win: true, stagger: false })
  add('.window.wide', { win: true, stagger: false })
  add('.gallery-head h2', { stagger: false })   // not the arrows: they are display:none on phones and would never be revealed
  add('.strip', { stagger: false })   // the strip as one piece: figures past the right edge never "intersect" until scrolled
  add('.privacy h2', { stagger: false })
  add('.privacy-copy p')
  add('.install-head > *')
  add('.steps li')
  add('.web', { stagger: false })

  var showAll = function () { targets.forEach(function (el) { el.classList.add('in') }) }
  if (reduce || !('IntersectionObserver' in window)) {
    showAll()
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return
        e.target.classList.add('in')
        io.unobserve(e.target)
      })
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' })
    targets.forEach(function (el) { io.observe(el) })
    // Safety net: in a background tab nothing scrolls, so reveal everything rather than leave it stuck.
    setTimeout(function () { if (document.visibilityState !== 'visible') showAll() }, 6000)
    window.addEventListener('beforeprint', showAll)
  }

  // ---------- Hero: live traffic ----------
  var wire = document.getElementById('wire')
  if (wire) {
    // method, path, status, milliseconds, bar offset %, bar width %
    var DATA = [
      ['GET', '/api/v1/products?page=2', 200, '118 ms', 0, 34],
      ['POST', '/api/v1/orders', 201, '184 ms', 8, 46],
      ['GET', '/api/v1/cart/items', 304, '41 ms', 4, 14],
      ['PUT', '/api/v1/profile', 200, '142 ms', 20, 38],
      ['GET', '/search?q=standing+desk', 200, '129 ms', 12, 32],
      ['DELETE', '/api/v1/cart/items/12', 204, '63 ms', 30, 18],
      ['POST', '/api/v1/payments/charge', 500, '2.14 s', 6, 92],
      ['GET', '/api/v1/orders/ord_99999', 404, '74 ms', 38, 20],
      ['PATCH', '/api/v1/orders/ord_20419', 200, '173 ms', 16, 40],
      ['GET', '/api/v1/dashboard/summary', 200, '318 ms', 2, 64]
    ]
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] }) }
    var rowHtml = function (d) {
      var cls = 's' + String(d[2])[0]
      return '<li class="w-row ' + cls + '"><b class="w-m ' + d[0].toLowerCase() + '">' + d[0] + '</b><span class="w-p">' + esc(d[1]) + '</span><span class="w-t"><i style="left:' + d[4] + '%;width:' + d[5] + '%"></i></span><span class="w-c">' + d[2] + '</span></li>'
    }
    wire.innerHTML = '<div class="wire-head"><span class="wire-dot"></span>Live traffic<span class="wire-n" id="wire-n">0 requests</span></div><ul class="wire-list" id="wire-list"></ul>'
    var list = document.getElementById('wire-list')
    var counter = document.getElementById('wire-n')
    var next = 0, total = 0
    var push = function (animate) {
      var d = DATA[next++ % DATA.length]
      list.insertAdjacentHTML('beforeend', rowHtml(d))
      var row = list.lastElementChild
      if (animate) row.classList.add('in')
      total++
      counter.textContent = (total + 36) + ' requests'
      var rows = list.children
      if (rows.length > 6) {
        var old = rows[0]
        if (animate) { old.classList.add('out'); setTimeout(function () { old.remove() }, 520) } else old.remove()
      }
    }
    for (var i = 0; i < 6; i++) push(false)
    if (!reduce) {
      var timer = null
      var tick = function () { push(true) }
      var start = function () { if (!timer) timer = setInterval(tick, 2600) }
      var stop = function () { clearInterval(timer); timer = null }
      var visible = true
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible && document.visibilityState === 'visible') start(); else stop() }).observe(wire)
      }
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && visible) start(); else stop() })
      setTimeout(start, 2200)
    }
  }
})()
