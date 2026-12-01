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
      // hidden while the form itself is on screen; back once it has scrolled out of view
      var formVisible = r.top < window.innerHeight * 0.85 && r.bottom > window.innerHeight * 0.15;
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

    // only the name is required: the WhatsApp message itself carries the customer's number
    var nameEl = document.getElementById('f-name');
    var nameBad = nameEl.value.trim().length < 2;
    setInvalid(nameEl, nameBad);
    if (nameBad) firstBad = nameEl;

    if (firstBad) {
      msg.className = 'form-msg field-full err';
      msg.textContent = 'נא למלא שם';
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
    // Only the fields the customer actually filled in.
    var lines = ['שלום, אשמח להצעת מחיר להובלה', '', 'שם: ' + d.name.trim()];
    var opt = [['מה מובילים', d.size], ['מאיפה', d.from], ['לאן', d.to]];
    opt.forEach(function (o) {
      var v = (o[1] || '').trim();
      if (v) lines.push(o[0] + ': ' + v.replace('–', '-'));
    });
    return lines.join('\n');
  }

})();
