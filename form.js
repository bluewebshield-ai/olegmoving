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
    var url = 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(leadText(data));

    msg.className = 'form-msg field-full ok';
    msg.textContent = 'תודה, ' + data.name.trim().split(' ')[0] + '! נפתח וואטסאפ עם כל הפרטים, רק ללחוץ "שליחה".';
    // Must run inside the submit handler (a user gesture) so phones don't block it.
    // Same tab on phones (opens the WhatsApp app), new tab on desktop (WhatsApp Web).
    if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      window.location.href = url;
    } else if (!window.open(url, '_blank', 'noopener')) {
      window.location.href = url;
    }
  });

  // ---------- WhatsApp ----------
  var WHATSAPP = '972528512977'; // 052-851-2977, international format without + or leading 0

  function leadText(d) {
    // Plain text only: emojis showed up as "?" boxes on some phones / WhatsApp versions.
    var lines = [
      'שלום אולג, אשמח להצעת מחיר להובלה',
      '',
      'שם: ' + d.name.trim(),
      'טלפון: ' + d.phone.trim(),
      'מאיפה: ' + d.from.trim(),
      'לאן: ' + d.to.trim(),
      'תאריך: ' + (d.date ? d.date.split('-').reverse().join('/') : 'גמיש'),
      'סוג ההובלה: ' + d.size.replace('–', '-'),
      'שירות אריזה: ' + (d.packing ? 'כן' : 'לא'),
      'ייתכן מנוף: ' + (d.crane ? 'כן' : 'לא'),
    ];
    if (d.notes && d.notes.trim()) lines.push('הערות: ' + d.notes.trim());
    return lines.join('\n');
  }
})();
