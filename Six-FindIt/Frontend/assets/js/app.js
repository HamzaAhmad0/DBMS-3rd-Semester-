/* SIX FINDIT | assets/js/app.js
   Small progressive enhancements. The site works without JavaScript;
   this only adds comfort. No inline scripts are used anywhere, so a strict
   Content-Security-Policy can be switched on in Phase 10. */
(function () {
  'use strict';

  // Show / hide password buttons:  <button data-toggle-password="inputId">
  document.querySelectorAll('[data-toggle-password]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var input = document.getElementById(btn.getAttribute('data-toggle-password'));
      if (!input) { return; }
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      var icon = btn.querySelector('i');
      if (icon) { icon.className = show ? 'bi bi-eye-slash' : 'bi bi-eye'; }
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  // Stop double submits:  <form data-once>
  // Important: a DISABLED button is left out of the form data, so a button that carries the action
  // (<button name="action" value="resend">) must be copied into a hidden field first, and the
  // disabling must happen after the browser has collected the form data.
  document.querySelectorAll('form[data-once]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      var clicked = event.submitter || form.querySelector('button[type="submit"]');
      if (clicked && clicked.name) {
        var copy = document.createElement('input');
        copy.type = 'hidden';
        copy.name = clicked.name;
        copy.value = clicked.value;
        copy.setAttribute('data-once-copy', '1');
        form.appendChild(copy);
      }
      setTimeout(function () {
        form.querySelectorAll('button[type="submit"]').forEach(function (b) {
          if (!b.disabled) { b.dataset.label = b.innerHTML; b.disabled = true; }
        });
        if (clicked) {
          clicked.innerHTML = '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Please wait...';
        }
      }, 0);
    });
  });
  // Coming back with the Back button: re-enable the buttons and drop the copied fields.
  window.addEventListener('pageshow', function () {
    document.querySelectorAll('input[data-once-copy]').forEach(function (i) { i.remove(); });
    document.querySelectorAll('form[data-once] button[type="submit"]').forEach(function (b) {
      if (b.dataset.label) { b.innerHTML = b.dataset.label; b.disabled = false; }
    });
  });

  // Live "passwords match" hint on the register form.
  var pw = document.getElementById('password');
  var confirm = document.getElementById('password_confirm');
  if (pw && confirm) {
    var check = function () {
      if (confirm.value === '') { confirm.classList.remove('is-valid', 'is-invalid'); return; }
      var ok = pw.value === confirm.value;
      confirm.classList.toggle('is-valid', ok);
      confirm.classList.toggle('is-invalid', !ok);
    };
    pw.addEventListener('input', check);
    confirm.addEventListener('input', check);
  }

  // Report form: preview the chosen photos and warn early about size / count problems.
  // (The server checks everything again; this is only for comfort.)
  var photoInput = document.querySelector('input[type="file"][data-image-preview]');
  if (photoInput) {
    var preview = document.getElementById('photoPreview');
    var problem = document.getElementById('photoProblem');
    var maxFiles = parseInt(photoInput.getAttribute('data-max-files'), 10) || 3;
    var maxBytes = (parseFloat(photoInput.getAttribute('data-max-mb')) || 5) * 1048576;
    var existing = parseInt(photoInput.getAttribute('data-existing'), 10) || 0;

    var keptExisting = function () {
      var removed = document.querySelectorAll('.sf-existing-photo input:checked').length;
      return existing - removed;
    };
    var refresh = function () {
      var files = Array.prototype.slice.call(photoInput.files);
      preview.innerHTML = '';
      problem.textContent = '';
      var bad = '';
      if (keptExisting() + files.length > maxFiles) {
        bad = 'You can have at most ' + maxFiles + ' photos on a report.';
      }
      files.forEach(function (file) {
        if (file.size > maxBytes) { bad = '"' + file.name + '" is larger than ' + (maxBytes / 1048576) + ' MB.'; }
        var tile = document.createElement('div');
        tile.className = 'sf-photo-tile' + (file.size > maxBytes ? ' sf-too-big' : '');
        var img = document.createElement('img');
        img.alt = 'Selected photo preview';
        img.src = URL.createObjectURL(file);
        img.onload = function () { URL.revokeObjectURL(img.src); };
        tile.appendChild(img);
        preview.appendChild(tile);
      });
      if (bad) {
        problem.textContent = bad;
        photoInput.value = '';
        preview.innerHTML = '';
      }
    };
    photoInput.addEventListener('change', refresh);
    document.querySelectorAll('.sf-existing-photo input').forEach(function (box) {
      box.addEventListener('change', refresh);
    });
  }

  // Delete dialog: copy the report's details from the clicked button into the dialog.
  var deleteModal = document.getElementById('deleteModal');
  if (deleteModal) {
    deleteModal.addEventListener('show.bs.modal', function (event) {
      var button = event.relatedTarget;
      if (!button) { return; }
      document.getElementById('deleteType').value = button.getAttribute('data-report-type');
      document.getElementById('deleteId').value = button.getAttribute('data-report-id');
      document.getElementById('deleteName').textContent = button.getAttribute('data-report-name');
    });
  }

  // Live character counter:  <textarea data-counter="idOfCounterElement">
  document.querySelectorAll('textarea[data-counter]').forEach(function (area) {
    var out = document.getElementById(area.getAttribute('data-counter'));
    if (!out) { return; }
    var update = function () { out.textContent = area.value.length; };
    area.addEventListener('input', update);
    update();
  });
})();
