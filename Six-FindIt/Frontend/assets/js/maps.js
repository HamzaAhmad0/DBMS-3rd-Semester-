/* =====================================================================
   SIX FINDIT | assets/js/maps.js
   Three kinds of map, chosen by the data-map attribute on the element:
     data-map="picker"  report form: click the map / drag the pin / use GPS
     data-map="view"    one report: exact pin (owner) or approximate circle (others)
     data-map="browse"  all active reports as markers, with Lost / Found filters
   Settings (tile server, allowed area, ...) arrive as JSON in data-config; they
   come from the database, nothing about Mardan is hard-coded here.

   Safety: text from reports is NEVER put into innerHTML. Popups are built from
   DOM nodes with textContent, so a report titled "<img onerror=...>" is harmless.
   ===================================================================== */
(function () {
  'use strict';

  var mapEls = document.querySelectorAll('[data-map]');
  if (!mapEls.length) { return; }

  // Leaflet itself failed to load (blocked, corrupted download...): explain, do not crash.
  if (typeof L === 'undefined') {
    mapEls.forEach(function (el) {
      el.classList.add('sf-map-failed');
      el.textContent = 'The map could not be loaded. You can still type the coordinates in the boxes below.';
    });
    return;
  }

  /* ---------------------------------------------------------------- helpers */

  function readConfig(el) {
    try { return JSON.parse(el.getAttribute('data-config') || '{}'); } catch (e) { return {}; }
  }

  function insideAllowed(cfg, lat, lng) {
    if (!cfg.restrict) { return true; }
    return (cfg.regions || []).some(function (r) {
      return lat >= r.minLat && lat <= r.maxLat && lng >= r.minLng && lng <= r.maxLng;
    });
  }

  function regionBounds(cfg) {
    var bounds = null;
    (cfg.regions || []).forEach(function (r) {
      var b = L.latLngBounds([r.minLat, r.minLng], [r.maxLat, r.maxLng]);
      bounds = bounds ? bounds.extend(b) : b;
    });
    return bounds;
  }

  function pinIcon(kind) {
    return L.divIcon({
      className: 'sf-pin sf-pin-' + kind,
      html: '<span></span>',
      iconSize: [30, 40],
      iconAnchor: [15, 38],
      popupAnchor: [0, -34]
    });
  }

  /* ---------------------------------------------------------- corner badge */

  // Flags drawn as small SVGs (Windows does not render flag emoji). Static, trusted markup.
  var FLAG_PS = '<svg class="sf-flag" viewBox="0 0 30 20" aria-hidden="true" focusable="false">' +
    '<rect width="30" height="6.67" fill="#000"/><rect y="6.67" width="30" height="6.66" fill="#fff"/>' +
    '<rect y="13.33" width="30" height="6.67" fill="#009736"/><path d="M0 0L12.5 10L0 20Z" fill="#ed2e38"/></svg>';
  var FLAG_PK = '<svg class="sf-flag" viewBox="0 0 30 20" aria-hidden="true" focusable="false">' +
    '<rect width="30" height="20" fill="#01411c"/><rect width="7.5" height="20" fill="#fff"/>' +
    '<circle cx="19.2" cy="10" r="5.6" fill="#fff"/><circle cx="20.9" cy="8.8" r="4.7" fill="#01411c"/>' +
    '<polygon points="21.47,5.25 22.92,6.30 24.40,5.30 23.86,7.01 25.26,8.11 23.47,8.12 22.86,9.80 22.30,8.10 20.51,8.03 21.95,6.97" fill="#fff"/></svg>';

  /**
   * Copy the map credit into the panel using DOM nodes only: plain text plus https links.
   * (The credit string comes from system_settings; anything else in it is dropped.)
   * If it is empty we fall back to the OpenStreetMap credit: the data licence requires it.
   */
  function fillCredit(panel, html) {
    var source = (html && html.trim()) ? html : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
    var doc = new DOMParser().parseFromString('<div>' + source + '</div>', 'text/html');
    (function walk(node) {
      node.childNodes.forEach(function (n) {
        if (n.nodeType === 3) { panel.appendChild(document.createTextNode(n.textContent)); }
        else if (n.nodeName === 'A') {
          var href = n.getAttribute('href') || '';
          if (/^https:\/\//i.test(href)) {
            var a = document.createElement('a');
            a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = n.textContent;
            panel.appendChild(a);
          } else { panel.appendChild(document.createTextNode(n.textContent)); }
        } else { walk(n); }
      });
    })(doc.body.firstChild);
  }

  /** Bottom-right corner: the two flags and a small (c) button that opens the map credit. */
  function addCornerBadge(map, cfg) {
    var Badge = L.Control.extend({
      options: { position: 'bottomright' },
      onAdd: function () {
        var box = L.DomUtil.create('div', 'sf-corner leaflet-control');
        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.disableScrollPropagation(box);

        var flags = L.DomUtil.create('span', 'sf-flags', box);
        flags.setAttribute('role', 'img');
        flags.setAttribute('aria-label', 'Flags of Palestine and Pakistan');
        flags.setAttribute('title', 'Palestine \u00D7 Pakistan');
        flags.innerHTML = FLAG_PS + '<span class="sf-flag-x" aria-hidden="true">\u00D7</span>' + FLAG_PK;

        var button = L.DomUtil.create('button', 'sf-credit-btn', box);
        button.type = 'button';
        button.textContent = '\u00A9';
        button.setAttribute('aria-label', 'Show map data credit');
        button.setAttribute('aria-expanded', 'false');

        var panel = L.DomUtil.create('div', 'sf-credit-panel', box);
        panel.hidden = true;
        fillCredit(panel, cfg.attribution);

        function setOpen(open) {
          panel.hidden = !open;
          button.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
        button.addEventListener('click', function () { setOpen(panel.hidden); });
        box.addEventListener('keydown', function (e) { if (e.key === 'Escape') { setOpen(false); button.focus(); } });
        map.on('click movestart', function () { setOpen(false); });
        return box;
      }
    });
    new Badge().addTo(map);
  }

  /** Create the Leaflet map with tiles, the allowed-area outline and sensible limits. */
  function createMap(el, cfg, options) {
    var map = L.map(el, Object.assign({ zoomControl: true, attributionControl: false, worldCopyJump: false, zoomSnap: 0.5, zoomDelta: 0.5 }, options || {}));
    var bounds = regionBounds(cfg);

    var tiles = L.tileLayer(cfg.tileUrl, { maxZoom: 19 }).addTo(map);
    addCornerBadge(map, cfg);   // flags + the (c) credit button, instead of Leaflet's default text strip
    var failures = 0;
    tiles.on('tileerror', function () {
      failures += 1;
      if (failures === 4) { showTileNotice(el); }
    });
    tiles.on('tileload', function () { failures = -1000; });   // tiles do load: never show the notice

    if (bounds) {
      (cfg.regions || []).forEach(function (r) {
        L.rectangle([[r.minLat, r.minLng], [r.maxLat, r.maxLng]], {
          color: '#22d3ee', weight: 2, dashArray: '6 6', fillColor: '#22d3ee', fillOpacity: 0.05, interactive: false
        }).addTo(map);
      });
      map.fitBounds(bounds);
      map.setMaxBounds(bounds.pad(0.5));
      map.setMinZoom(Math.max(2, map.getZoom() - 1));
    } else {
      map.setView(cfg.center || [30.3753, 69.3451], cfg.zoom || 5);
    }
    return { map: map, bounds: bounds };
  }

  function showTileNotice(el) {
    if (el.parentNode.querySelector('.sf-map-notice')) { return; }
    var note = document.createElement('div');
    note.className = 'sf-map-notice small mt-2';
    note.setAttribute('role', 'status');
    note.textContent = 'The map background could not be loaded (no internet connection?). Everything else still works: ' +
      'you can place the pin and the coordinates are saved normally.';
    el.parentNode.insertBefore(note, el.nextSibling);
  }

  /* ----------------------------------------------------------------- picker */

  function initPicker(el) {
    var cfg = readConfig(el);
    var latInput = document.getElementById('latitude');
    var lngInput = document.getElementById('longitude');
    var status = document.getElementById('locateStatus');
    var button = document.getElementById('btnLocate');
    if (!latInput || !lngInput) { return; }

    var made = createMap(el, cfg);
    var map = made.map;
    var marker = null;
    var accuracyCircle = null;
    var lastGood = null;

    function say(message, kind) {
      if (!status) { return; }
      status.textContent = message;
      status.className = 'small mt-2 ' + (kind === 'bad' ? 'text-danger' : kind === 'warn' ? 'text-warning' : 'text-success');
    }

    function clearAccuracy() {
      if (accuracyCircle) { map.removeLayer(accuracyCircle); accuracyCircle = null; }
    }

    /** Put the pin at a point if it is allowed; update the two number boxes. */
    function setPoint(lat, lng, pan) {
      lat = Math.round(lat * 1e6) / 1e6;
      lng = Math.round(lng * 1e6) / 1e6;
      if (!insideAllowed(cfg, lat, lng)) {
        say('That spot is outside the allowed area (' + cfg.label + '). Please choose a point inside the dashed outline.', 'bad');
        return false;
      }
      if (!marker) {
        marker = L.marker([lat, lng], { draggable: true, icon: pinIcon('cyan'), keyboard: true, title: 'Drag to adjust the position' }).addTo(map);
        marker.on('dragend', function () {
          var p = marker.getLatLng();
          if (!setPoint(p.lat, p.lng, false)) { marker.setLatLng(lastGood); }
          else { say('Pin moved.', 'ok'); clearAccuracy(); }
        });
      } else {
        marker.setLatLng([lat, lng]);
      }
      lastGood = [lat, lng];
      latInput.value = lat.toFixed(6);
      lngInput.value = lng.toFixed(6);
      latInput.classList.remove('is-invalid');
      lngInput.classList.remove('is-invalid');
      if (pan) { map.setView([lat, lng], Math.max(map.getZoom(), 15)); }
      return true;
    }

    // 1. click on the map
    map.on('click', function (e) {
      clearAccuracy();
      if (setPoint(e.latlng.lat, e.latlng.lng, false)) { say('Pin placed. Drag it to fine-tune the position.', 'ok'); }
    });

    // 2. typing coordinates by hand
    function fromInputs() {
      var lat = parseFloat(latInput.value);
      var lng = parseFloat(lngInput.value);
      var ok = isFinite(lat) && isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
      if (!ok) { return; }
      clearAccuracy();
      if (setPoint(lat, lng, true)) { say('Pin moved to the coordinates you typed.', 'ok'); }
      else { latInput.classList.add('is-invalid'); lngInput.classList.add('is-invalid'); }
    }
    latInput.addEventListener('change', fromInputs);
    lngInput.addEventListener('change', fromInputs);

    // 3. existing values (editing a report, or the form re-shown after an error)
    var startLat = parseFloat(latInput.value);
    var startLng = parseFloat(lngInput.value);
    if (isFinite(startLat) && isFinite(startLng) && insideAllowed(cfg, startLat, startLng)) {
      setPoint(startLat, startLng, true);
    }

    // 4. the device's GPS
    if (!button) { return; }
    var label = button.innerHTML;

    if (!navigator.geolocation) {     // missing, or present but empty (some privacy tools do this)
      button.disabled = true;
      say('Your browser cannot provide a location. Click the map to place the pin instead.', 'warn');
      return;
    }

    function resetButton() { button.disabled = false; button.innerHTML = label; }

    button.addEventListener('click', function () {
      if (!window.isSecureContext) {
        say('Browsers only share the location on secure (https) pages or on localhost. Please click the map to place the pin instead.', 'warn');
        return;
      }
      button.disabled = true;
      button.innerHTML = '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Finding you...';
      say('Waiting for your device to share its location...', 'warn');

      navigator.geolocation.getCurrentPosition(function (pos) {
        resetButton();
        var lat = pos.coords.latitude;
        var lng = pos.coords.longitude;
        var accuracy = Math.round(pos.coords.accuracy || 0);

        if (!insideAllowed(cfg, lat, lng)) {
          say('Your current location is outside the allowed area (' + cfg.label + '). Click the map inside the dashed outline to choose the place instead.', 'bad');
          return;
        }
        setPoint(lat, lng, true);
        clearAccuracy();
        if (accuracy > 0) {
          accuracyCircle = L.circle([lat, lng], { radius: accuracy, color: '#22d3ee', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(map);
        }
        if (accuracy > 150) {
          say('Location found, but only accurate to about ' + accuracy + ' m. Please drag the pin to the exact spot.', 'warn');
        } else {
          say('Location found' + (accuracy ? ' (accurate to about ' + accuracy + ' m)' : '') + '. Drag the pin if it is not exactly right.', 'ok');
        }
      }, function (err) {
        resetButton();
        var messages = {
          1: 'Location permission was denied. You can allow it in your browser settings, or simply click the map to place the pin.',
          2: 'Your device could not work out its location. Click the map to place the pin instead.',
          3: 'Finding your location took too long. Try again, or click the map to place the pin.'
        };
        say(messages[err.code] || 'The location could not be read. Click the map to place the pin instead.', 'bad');
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    });
  }

  /* ------------------------------------------------------------------- view */

  function initView(el) {
    var cfg = readConfig(el);
    var mode = el.getAttribute('data-mode');
    var lat = parseFloat(el.getAttribute('data-lat'));
    var lng = parseFloat(el.getAttribute('data-lng'));
    var radius = parseFloat(el.getAttribute('data-radius')) || 800;
    if (!isFinite(lat) || !isFinite(lng)) { return; }

    var made = createMap(el, Object.assign({}, cfg, { regions: [] }), { maxZoom: 17 });
    var map = made.map;
    map.setMaxBounds(null);
    map.setMinZoom(5);

    var circle;
    if (mode === 'exact') {
      // owner / staff: the real pin, plus what everybody else gets to see
      L.marker([lat, lng], { icon: pinIcon('cyan'), title: 'Exact position (only you and administrators see this)' }).addTo(map);
      var pLat = parseFloat(el.getAttribute('data-public-lat'));
      var pLng = parseFloat(el.getAttribute('data-public-lng'));
      if (isFinite(pLat) && isFinite(pLng)) {
        circle = L.circle([pLat, pLng], { radius: radius, color: '#fbbf24', weight: 2, dashArray: '6 6', fillColor: '#fbbf24', fillOpacity: 0.08 }).addTo(map);
        circle.bindTooltip('What other users see', { direction: 'top' });
        map.fitBounds(circle.getBounds().extend([lat, lng]).pad(0.25));
      } else {
        map.setView([lat, lng], 16);
      }
    } else {
      circle = L.circle([lat, lng], { radius: radius, color: '#22d3ee', weight: 2, fillColor: '#22d3ee', fillOpacity: 0.14 }).addTo(map);
      circle.bindTooltip('Approximate area', { direction: 'top' });
      map.fitBounds(circle.getBounds().pad(0.3));
    }
  }

  /* ----------------------------------------------------------------- browse */

  function textEl(tag, text, className) {
    var node = document.createElement(tag);
    node.textContent = text;
    if (className) { node.className = className; }
    return node;
  }

  function popupFor(report) {
    var box = document.createElement('div');
    box.className = 'sf-popup';

    var head = document.createElement('div');
    head.appendChild(textEl('span', report.type.toUpperCase(), 'badge ' + (report.type === 'lost' ? 'sf-badge-lost' : 'sf-badge-found')));
    if (report.reward) { head.appendChild(document.createTextNode(' ')); head.appendChild(textEl('span', 'Reward ' + report.reward, 'badge sf-badge-reward')); }
    box.appendChild(head);

    var title = document.createElement('a');
    title.href = report.url;
    title.className = 'sf-popup-title';
    title.textContent = report.title;
    box.appendChild(title);

    box.appendChild(textEl('div', report.category + ' \u00B7 ' + report.date, 'small'));
    box.appendChild(textEl('div', report.area, 'small'));
    box.appendChild(textEl('div', 'Approximate location (about ' + report.radius + ' m)', 'small sf-popup-note'));
    return box;
  }

  function initBrowse(el) {
    var cfg = readConfig(el);
    var dataUrl = el.getAttribute('data-url');
    var made = createMap(el, cfg);
    var map = made.map;
    var layers = { lost: L.layerGroup().addTo(map), found: L.layerGroup().addTo(map) };
    var counters = { lost: document.getElementById('countLost'), found: document.getElementById('countFound') };
    var emptyNote = document.getElementById('mapEmpty');
    var errorNote = document.getElementById('mapError');
    var areaCircle = null;
    var points = [];

    function clearArea() { if (areaCircle) { map.removeLayer(areaCircle); areaCircle = null; } }
    map.on('click', clearArea);

    fetch(dataUrl, { credentials: 'same-origin', headers: { 'Accept': 'application/json' } })
      .then(function (response) {
        if (!response.ok) { throw new Error('HTTP ' + response.status); }
        return response.json();
      })
      .then(function (data) {
        var count = { lost: 0, found: 0 };
        data.reports.forEach(function (r) {
          var color = r.type === 'lost' ? '#22d3ee' : '#34d399';
          var marker = L.circleMarker([r.lat, r.lng], {
            radius: 10, color: '#06101f', weight: 2, fillColor: color, fillOpacity: 0.95
          });
          marker.bindPopup(popupFor(r), { maxWidth: 260 });
          marker.on('click', function () {
            clearArea();
            areaCircle = L.circle([r.lat, r.lng], { radius: r.radius, color: color, weight: 1, fillColor: color, fillOpacity: 0.1, interactive: false }).addTo(map);
          });
          marker.addTo(layers[r.type]);
          count[r.type] += 1;
          points.push([r.lat, r.lng]);
        });
        ['lost', 'found'].forEach(function (t) { if (counters[t]) { counters[t].textContent = count[t]; } });
        if (points.length) { map.fitBounds(L.latLngBounds(points).pad(0.2), { maxZoom: 15 }); }
        else if (emptyNote) { emptyNote.classList.remove('d-none'); }
      })
      .catch(function () { if (errorNote) { errorNote.classList.remove('d-none'); } });

    // Lost / Found switches
    document.querySelectorAll('[data-layer-toggle]').forEach(function (box) {
      box.addEventListener('change', function () {
        var layer = layers[box.getAttribute('data-layer-toggle')];
        if (!layer) { return; }
        if (box.checked) { map.addLayer(layer); } else { map.removeLayer(layer); clearArea(); }
      });
    });
  }

  /* ------------------------------------------------------------------ start */

  mapEls.forEach(function (el) {
    var kind = el.getAttribute('data-map');
    try {
      if (kind === 'picker') { initPicker(el); }
      else if (kind === 'view') { initView(el); }
      else if (kind === 'browse') { initBrowse(el); }
    } catch (e) {
      el.classList.add('sf-map-failed');
      el.textContent = 'The map could not be started. You can still use the coordinate boxes.';
      if (window.console) { console.error(e); }
    }
  });
})();
