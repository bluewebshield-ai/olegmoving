// Quote form, footer year and the floating "quote" button.
// Kept separate from main.js so the form works even if WebGL / the CDN fails.
(function () {
  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  // ---------- floating button: hidden on the hero and when the form is on screen ----------
  var fab = document.querySelector('.fab');
  var quote = document.getElementById('quote');
  if (fab && quote) {
    var updateFab = function () {
      var r = quote.getBoundingClientRect();
      var formVisible = r.top < window.innerHeight * 0.85;
      var onHero = window.scrollY < window.innerHeight * 0.6;
      fab.classList.toggle('hide', formVisible || onHero);
    };
    window.addEventListener('scroll', updateFab, { passive: true });
    window.addEventListener('resize', updateFab);
    updateFab();
  }

  // ---------- form ----------
  var form = document.getElementById('quote-form');
  var msg = document.getElementById('form-msg');
  if (!form) return;

  var dateInput = document.getElementById('f-date');
  if (dateInput) dateInput.min = new Date().toISOString().slice(0, 10);

  function setInvalid(input, bad) {
    input.closest('.field').classList.toggle('invalid', bad);
    input.setAttribute('aria-invalid', bad ? 'true' : 'false');
  }

  form.addEventListener('input', function (e) {
    if (e.target.closest('.field.invalid')) setInvalid(e.target, false);
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var firstBad = null;

    ['f-name', 'f-from', 'f-to'].forEach(function (id) {
      var el = document.getElementById(id);
      var bad = el.value.trim().length < 2;
      setInvalid(el, bad);
      if (bad && !firstBad) firstBad = el;
    });

    var phone = document.getElementById('f-phone');
    var digits = phone.value.replace(/[\s\-()]/g, '').replace(/^\+972/, '0');
    var phoneBad = !/^0\d{8,9}$/.test(digits);
    setInvalid(phone, phoneBad);
    if (phoneBad && !firstBad) firstBad = phone;

    if (firstBad) {
      msg.className = 'form-msg field-full err';
      msg.textContent = phoneBad && firstBad === phone
        ? 'נא להזין מספר טלפון תקין'
        : 'נא למלא את השדות המסומנים';
      firstBad.focus();
      return;
    }

    var data = Object.fromEntries(new FormData(form).entries());
    sendLead(data).then(function () {
      msg.className = 'form-msg field-full ok';
      msg.textContent = 'תודה, ' + data.name.split(' ')[0] + '! קיבלנו את הפרטים ונחזור אליכם בהקדם.';
      form.reset();
    }).catch(function () {
      msg.className = 'form-msg field-full err';
      msg.textContent = 'משהו השתבש. נסו שוב או התקשרו אלינו.';
    });
  });

  /**
   * TODO: connect to a real destination before going live, for example:
   *  - a form service (Formspree / Getform): fetch('https://formspree.io/f/XXXX', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } })
   *  - your own backend / CRM endpoint
   *  - WhatsApp: window.open('https://wa.me/972528512977?text=' + encodeURIComponent(...))
   * Right now it only simulates a successful send.
   */
  function sendLead(data) {
    return new Promise(function (resolve) { setTimeout(resolve, 400); });
  }
})();
