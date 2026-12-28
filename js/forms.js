/*
 * Contact form and newsletter sign-up: sends the form in the background to its
 * Google Apps Script web app (see google-apps-script/) and shows the result in
 * place. The form needs elements with data-form-fields, data-form-status and
 * data-form-thanks, and data-recaptcha-action matching the script.
 * reCAPTCHA v3 is only loaded once someone starts filling in the form; a text
 * about it with data-form-notice appears at the same moment.
 */
(function () {
  'use strict';

  var MESSAGES = {
    sending: 'Bezig met verzenden…',
    check: 'Controleer de gemarkeerde velden.',
    invalid: 'Controleer de volgende velden: ',
    too_fast: 'Dat ging wel erg snel. Wacht een paar seconden en probeer het opnieuw.',
    recaptcha: 'We konden niet bevestigen dat je geen robot bent. Probeer het opnieuw.',
    limit: 'Er worden op dit moment te veel berichten verstuurd. Probeer het over een uur opnieuw.',
    not_configured: 'Dit formulier is nog niet gekoppeld. Probeer het later opnieuw.',
    network: 'Het versturen is niet gelukt. Controleer je internetverbinding en probeer het opnieuw.',
    generic: 'Er ging iets mis bij het versturen. Probeer het later opnieuw.'
  };
  var FIELD_NAMES = {
    naam: 'naam', email: 'e-mailadres', telefoon: 'telefoonnummer',
    onderwerp: 'onderwerp', bericht: 'bericht'
  };

  var recaptchaPromise = null;

  function loadRecaptcha(siteKey) {
    if (!siteKey) return Promise.resolve(null);
    if (!recaptchaPromise) {
      recaptchaPromise = new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = 'https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(siteKey);
        script.async = true;
        script.onload = function () { window.grecaptcha.ready(function () { resolve(window.grecaptcha); }); };
        script.onerror = function () { recaptchaPromise = null; reject(new Error('reCAPTCHA niet geladen')); };
        document.head.appendChild(script);
      });
    }
    return recaptchaPromise;
  }

  function getToken(siteKey, action) {
    if (!siteKey) return Promise.resolve('');
    return loadRecaptcha(siteKey).then(function (grecaptcha) {
      return grecaptcha.execute(siteKey, { action: action });
    });
  }

  function setup(form) {
    if (form.dataset.ready) return;   // this file is loaded once per form
    form.dataset.ready = 'true';
    var siteKey = form.getAttribute('data-recaptcha-site-key') || '';
    var action = form.getAttribute('data-recaptcha-action') || 'contact';
    var endpoint = form.getAttribute('action') || '';
    var fields = form.querySelector('[data-form-fields]');
    var status = form.querySelector('[data-form-status]');
    var thanks = form.querySelector('[data-form-thanks]');
    var button = form.querySelector('button[type="submit"]');
    var startedAt = form.querySelector('input[name="started_at"]');

    startedAt.value = String(Date.now());

    // Links such as /contact/?onderwerp=Aanvraag%20lezing fill in the subject
    var subject = form.elements.onderwerp;
    var asked = new URLSearchParams(location.search).get('onderwerp');
    if (subject && asked && !subject.value) subject.value = asked.slice(0, subject.maxLength > 0 ? subject.maxLength : 120);

    // Load reCAPTCHA as soon as someone starts filling in the form
    var notice = form.querySelector('[data-form-notice]');
    form.addEventListener('input', function () {
      if (notice) notice.hidden = false;
      loadRecaptcha(siteKey).catch(function () { /* shown on submit */ });
    }, { once: true });

    function showStatus(message, type) {
      status.textContent = message;
      status.classList.toggle('is-error', type === 'error');
      status.hidden = !message;
    }

    function setBusy(busy) {
      button.disabled = busy;
      button.textContent = busy ? MESSAGES.sending : button.getAttribute('data-label');
    }

    function showThanks() {
      form.reset();
      fields.hidden = true;
      showStatus('');
      thanks.hidden = false;
      thanks.focus();
    }

    function showError(code, invalidFields) {
      var message = MESSAGES[code] || MESSAGES.generic;
      if (code === 'invalid' && invalidFields && invalidFields.length) {
        message = MESSAGES.invalid + invalidFields.map(function (name) {
          return FIELD_NAMES[name] || name;
        }).join(', ') + '.';
      }
      showStatus(message, 'error');
      setBusy(false);
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      form.classList.add('is-validated');

      if (!form.checkValidity()) {
        showStatus(MESSAGES.check, 'error');
        form.reportValidity();
        return;
      }

      // Honeypot filled in: act as if it worked, send nothing
      if (form.elements.website.value) {
        showThanks();
        return;
      }

      if (!endpoint) {
        console.warn('Form: the endpoint is empty in _config.yml');
        showError('not_configured');
        return;
      }

      setBusy(true);
      showStatus(MESSAGES.sending);

      getToken(siteKey, action)
        .catch(function () { throw { code: 'recaptcha' }; })
        .then(function (token) {
          var body = new URLSearchParams(new FormData(form));
          body.set('recaptcha_token', token);
          return fetch(endpoint, { method: 'POST', body: body }).catch(function () {
            throw { code: 'network' };
          });
        })
        .then(function (response) {
          if (!response.ok) throw { code: 'generic' };
          return response.json().catch(function () { throw { code: 'generic' }; });
        })
        .then(function (result) {
          if (result && result.result === 'success') {
            showThanks();
          } else {
            showError(result && result.code, result && result.fields);
          }
        })
        .catch(function (error) {
          showError(error && error.code);
        });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var forms = document.querySelectorAll('.js-form');
    for (var i = 0; i < forms.length; i++) setup(forms[i]);
  });
})();
