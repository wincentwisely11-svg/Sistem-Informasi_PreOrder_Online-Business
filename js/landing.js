/* js/landing.js — interaksi landing page Licia's Bakehouse */
(function () {
  // 1. Pengguna yang sudah login tidak perlu lihat landing — arahkan ke aplikasinya
  try {
    const s = window.PO_AUTH && PO_AUTH.getSession();
    if (s && s.role === 'admin') window.location.replace('admin.html');
    else if (s && s.role === 'customer') window.location.replace('Customer/customer.html');
  } catch (e) { /* auth.js gagal dimuat — biarkan landing tetap tampil */ }

  // 2. Toggle menu mobile
  var toggle = document.getElementById('navToggle');
  var links = document.getElementById('navLinks');
  var cta = document.getElementById('navCta');
  if (toggle && links) {
    toggle.addEventListener('click', function () {
      var open = links.classList.toggle('open');
      if (cta) cta.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.textContent = open ? '✕' : '☰';
    });
    links.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') {
        links.classList.remove('open');
        if (cta) cta.classList.remove('open');
        toggle.textContent = '☰';
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // 3. Reveal on scroll
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en, i) {
        if (en.isIntersecting) {
          var el = en.target;
          var siblings = Array.prototype.slice.call(el.parentElement.children).indexOf(el);
          el.style.transitionDelay = Math.min(siblings, 3) * 70 + 'ms';
          el.classList.add('in');
          io.unobserve(el);
        }
      });
    }, { threshold: 0.12 });
    document.querySelectorAll('.reveal').forEach(function (el) { io.observe(el); });
  } else {
    document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); });
  }

  // 4. Pastikan anchor scroll sedikit di bawah navbar sticky
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var id = a.getAttribute('href').slice(1);
      if (!id || id === 'top') return;
      var target = document.getElementById(id);
      if (target) {
        e.preventDefault();
        window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
      }
    });
  });
})();
