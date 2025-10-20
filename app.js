(function() {
  'use strict';

  // Configuration
  const DEFAULT_USERNAME = 'student';
  const DEFAULT_PASSWORD = 'gis123';

  // DOM elements
  const loginSection = document.getElementById('login-section');
  const appSection = document.getElementById('app-section');
  const loginForm = document.getElementById('login-form');
  const loginError = document.getElementById('login-error');
  const plannerForm = document.getElementById('planner-form');
  const destinationInput = document.getElementById('destination');
  const dateInput = document.getElementById('date');
  const statusEl = document.getElementById('status');

  const resultsEl = document.getElementById('results');
  const resolvedLocationEl = document.getElementById('resolved-location');
  const coordinatesEl = document.getElementById('coordinates');
  const temperatureEl = document.getElementById('temperature');
  const precipitationEl = document.getElementById('precipitation');
  const notesEl = document.getElementById('notes');
  const suggestionsListEl = document.getElementById('suggestions-list');
  const forecastTable = document.getElementById('forecast-table');
  const forecastNote = document.getElementById('forecast-note');
  const destAttractionsTable = document.getElementById('dest-attractions-table');
  const destAttractionsNote = document.getElementById('dest-attractions-note');
  const routeAttractionsTable = document.getElementById('route-attractions-table');
  const routeAttractionsNote = document.getElementById('route-attractions-note');
  const exportAttractionsBtn = document.getElementById('export-attractions-btn');
  const themeToggle = document.getElementById('theme-toggle');
  const photoInput = document.getElementById('photo-input');
  const photoUploadBtn = document.getElementById('photo-upload-btn');
  const photoClearBtn = document.getElementById('photo-clear-btn');
  const photoDropzone = document.getElementById('photo-dropzone');
  const photoGrid = document.getElementById('photo-grid');
  const photoNote = document.getElementById('photo-note');

  // Origin is always Berlin
  const ORIGIN = { name: 'Berlin, Germany', latitude: 52.520008, longitude: 13.404954 };

  // Initialize theme
  initTheme();

  // Initialize photo storage
  const photosDb = createPhotosDb();
  photosDb.then(loadAllPhotosToGrid);

  // Initialize date to today
  dateInput.valueAsDate = new Date();

  // Theme toggle
  if (themeToggle) {
    themeToggle.addEventListener('click', function() {
      const current = document.documentElement.getAttribute('data-theme');
      const next = current === 'light' ? 'dark' : 'light';
      setTheme(next);
    });
  }

  // Export attractions
  if (exportAttractionsBtn) {
    exportAttractionsBtn.addEventListener('click', function() {
      exportAttractionsToTxt();
    });
  }

  // Photos: button triggers file input
  if (photoUploadBtn && photoInput) {
    photoUploadBtn.addEventListener('click', function() { photoInput.click(); });
    photoInput.addEventListener('change', async function(e) {
      const files = Array.from(e.target.files || []);
      await handleIncomingFiles(files);
      photoInput.value = '';
    });
  }

  // Photos: drag and drop
  if (photoDropzone) {
    ['dragenter', 'dragover'].forEach(evt => photoDropzone.addEventListener(evt, function(e) {
      e.preventDefault(); e.stopPropagation();
      photoDropzone.classList.add('dragover');
    }));
    ;['dragleave', 'drop'].forEach(evt => photoDropzone.addEventListener(evt, function(e) {
      e.preventDefault(); e.stopPropagation();
      photoDropzone.classList.remove('dragover');
    }));
    photoDropzone.addEventListener('drop', async function(e) {
      const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
      await handleIncomingFiles(files);
    });
  }

  if (photoClearBtn) {
    photoClearBtn.addEventListener('click', async function() {
      const db = await photosDb;
      const tx = db.transaction('photos', 'readwrite');
      const store = tx.objectStore('photos');
      await store.clear();
      await tx.complete;
      renderPhotoGrid([]);
      setPhotoNote('All photos cleared.');
    });
  }

  // Login handling
  loginForm.addEventListener('submit', function(event) {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const username = String(formData.get('username') || '').trim();
    const password = String(formData.get('password') || '');

    if (username === DEFAULT_USERNAME && password === DEFAULT_PASSWORD) {
      loginError.textContent = '';
      loginSection.classList.add('hidden');
      appSection.classList.remove('hidden');
      destinationInput.focus();
    } else {
      loginError.textContent = 'Invalid credentials. Use username "student" and password "gis123".';
    }
  });

  // Planner handling
  plannerForm.addEventListener('submit', async function(event) {
    event.preventDefault();

    const destination = String(destinationInput.value || '').trim();
    const date = String(dateInput.value || '').trim();

    if (!destination) {
      setStatus('Please enter a destination.');
      return;
    }
    if (!date) {
      setStatus('Please select a travel date.');
      return;
    }

    clearResults();
    setStatus('Looking up location...');

    try {
      const location = await geocodeDestination(destination);
      if (!location) {
        setStatus('Could not find that place. Try a more specific name.');
        return;
      }

      setStatus('Fetching weather...');
      const weather = await fetchDailyWeather(location.latitude, location.longitude, date);

      // Fetch 14-day forecast window starting from selected date
      const forecast14 = await fetchForecastRange(location.latitude, location.longitude, date, 14);

      renderResults(location, weather, date);
      renderForecast14(forecast14);

      setStatus('Finding attractions along route...');
      let attractions = [];
      try {
        attractions = await fetchAttractionsAlongRouteOsrm(ORIGIN, { latitude: location.latitude, longitude: location.longitude });
      } catch (e) {
        console.error(e);
        // Fallback to simple bbox method if OSRM fails
        try {
          attractions = await fetchAttractionsAlongRoute(ORIGIN, { latitude: location.latitude, longitude: location.longitude });
        } catch (_) {}
      }

      setStatus('Finding attractions in destination...');
      const destAttractions = await fetchAttractionsInDestination(location.latitude, location.longitude);

      const split = dedupeAttractions({ routeAttractions: attractions, destAttractions });
      renderRouteAttractions(split.routeOnly);
      renderDestAttractions(split.destOnly);
      setStatus('');
    } catch (error) {
      console.error(error);
      setStatus('Something went wrong. Please try again.');
    }
  });

  function setStatus(message) {
    statusEl.textContent = message;
  }

  function setPhotoNote(message) {
    if (photoNote) photoNote.textContent = message || '';
  }

  function clearResults() {
    resultsEl.classList.add('hidden');
    resolvedLocationEl.textContent = '';
    coordinatesEl.textContent = '';
    temperatureEl.textContent = '';
    precipitationEl.textContent = '';
    notesEl.textContent = '';
    suggestionsListEl.innerHTML = '';
    if (forecastTable) {
      const tbody = forecastTable.querySelector('tbody');
      if (tbody) tbody.innerHTML = '';
    }
    if (forecastNote) forecastNote.textContent = '';
    if (routeAttractionsTable) {
      const tbody = routeAttractionsTable.querySelector('tbody');
      if (tbody) tbody.innerHTML = '';
    }
    if (routeAttractionsNote) routeAttractionsNote.textContent = '';
    if (destAttractionsTable) {
      const tbody = destAttractionsTable.querySelector('tbody');
      if (tbody) tbody.innerHTML = '';
    }
    if (destAttractionsNote) destAttractionsNote.textContent = '';
  }

  async function geocodeDestination(name) {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.searchParams.set('name', name);
    url.searchParams.set('count', '1');
    url.searchParams.set('language', 'en');
    url.searchParams.set('format', 'json');

    const response = await fetch(url.toString());
    if (!response.ok) throw new Error('Geocoding failed');
    const data = await response.json();

    if (!data || !Array.isArray(data.results) || data.results.length === 0) return null;

    const first = data.results[0];
    return {
      latitude: first.latitude,
      longitude: first.longitude,
      name: first.name,
      country: first.country || '',
      admin1: first.admin1 || '',
      timezone: first.timezone || 'auto'
    };
  }

  async function fetchDailyWeather(latitude, longitude, isoDate) {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(latitude));
    url.searchParams.set('longitude', String(longitude));
    url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,precipitation_sum');
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('start_date', isoDate);
    url.searchParams.set('end_date', isoDate);

    const response = await fetch(url.toString());
    if (!response.ok) throw new Error('Weather fetch failed');
    const data = await response.json();

    const daily = data && data.daily;
    if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
      return { available: false };
    }

    const max = Number(daily.temperature_2m_max[0]);
    const min = Number(daily.temperature_2m_min[0]);
    const precip = Number(daily.precipitation_sum[0]);

    return {
      available: true,
      temperatureMaxC: max,
      temperatureMinC: min,
      precipitationMm: precip
    };
  }

  async function fetchForecastRange(latitude, longitude, startIsoDate, days) {
    const start = new Date(startIsoDate);
    const end = new Date(start);
    end.setDate(start.getDate() + (days - 1));

    const startStr = start.toISOString().slice(0, 10);
    const endStr = end.toISOString().slice(0, 10);

    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(latitude));
    url.searchParams.set('longitude', String(longitude));
    url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min,precipitation_sum');
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('start_date', startStr);
    url.searchParams.set('end_date', endStr);

    const response = await fetch(url.toString());
    if (!response.ok) throw new Error('Forecast fetch failed');
    const data = await response.json();

    const daily = data && data.daily;
    if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
      return { available: false, rows: [] };
    }

    const rows = daily.time.map((d, i) => ({
      date: d,
      minC: Number(daily.temperature_2m_min[i]),
      maxC: Number(daily.temperature_2m_max[i]),
      precipMm: Number(daily.precipitation_sum[i])
    }));

    return { available: true, rows };
  }

  function renderResults(location, weather, isoDate) {
    // Location summary
    const parts = [location.name];
    if (location.admin1) parts.push(location.admin1);
    if (location.country) parts.push(location.country);
    resolvedLocationEl.textContent = parts.filter(Boolean).join(', ');
    coordinatesEl.textContent = `Lat ${location.latitude.toFixed(3)}, Lon ${location.longitude.toFixed(3)}`;

    // Weather + suggestions
    if (!weather.available) {
      temperatureEl.textContent = 'No forecast available for that date.';
      notesEl.textContent = 'Tip: Choose a date within the next ~16 days for forecast data.';
      resultsEl.classList.remove('hidden');
      return;
    }

    const avg = (weather.temperatureMaxC + weather.temperatureMinC) / 2;

    temperatureEl.textContent = `Min ${weather.temperatureMinC.toFixed(1)}°C, Max ${weather.temperatureMaxC.toFixed(1)}°C (avg ${avg.toFixed(1)}°C)`;

    const precipText = weather.precipitationMm > 0
      ? `${weather.precipitationMm.toFixed(1)} mm precipitation expected`
      : 'Little to no precipitation expected';
    precipitationEl.textContent = precipText;

    notesEl.textContent = `Date: ${isoDate}`;

    const suggestions = buildClothingSuggestions(avg, weather.precipitationMm);
    suggestionsListEl.innerHTML = '';
    for (const item of suggestions) {
      const li = document.createElement('li');
      li.textContent = item;
      suggestionsListEl.appendChild(li);
    }

    resultsEl.classList.remove('hidden');
  }

  function renderForecast14(forecast) {
    if (!forecastTable) return;
    const tbody = forecastTable.querySelector('tbody');
    if (!tbody) return;

    tbody.innerHTML = '';

    if (!forecast || !forecast.available || !forecast.rows.length) {
      if (forecastNote) forecastNote.textContent = 'No forecast available for that range.';
      return;
    }

    for (const row of forecast.rows) {
      const tr = document.createElement('tr');
      const tdDate = document.createElement('td');
      const tdMin = document.createElement('td');
      const tdMax = document.createElement('td');
      const tdPrecip = document.createElement('td');

      tdDate.textContent = row.date;
      tdMin.textContent = row.minC.toFixed(1);
      tdMax.textContent = row.maxC.toFixed(1);
      tdPrecip.textContent = row.precipMm.toFixed(1);

      tr.appendChild(tdDate);
      tr.appendChild(tdMin);
      tr.appendChild(tdMax);
      tr.appendChild(tdPrecip);
      tbody.appendChild(tr);
    }

    if (forecastNote) forecastNote.textContent = 'Tip: Forecast horizon is usually limited to around 16 days.';
  }

  function buildClothingSuggestions(averageTempC, precipitationMm) {
    const items = [];

    if (averageTempC <= -5) {
      items.push('Heavy winter coat, thermal layers');
      items.push('Insulated boots, gloves, hat, scarf');
    } else if (averageTempC <= 5) {
      items.push('Warm coat and layered clothing');
      items.push('Beanie and gloves recommended');
    } else if (averageTempC <= 12) {
      items.push('Light-to-medium jacket');
      items.push('Sweater or long sleeves');
    } else if (averageTempC <= 18) {
      items.push('Long sleeves and pants');
      items.push('Light jacket for evenings');
    } else if (averageTempC <= 24) {
      items.push('T-shirt and light pants/jeans');
      items.push('Optional light sweater');
    } else if (averageTempC <= 32) {
      items.push('Very light clothing (t-shirt, shorts)');
      items.push('Breathable fabrics, sunscreen');
    } else {
      items.push('Ultra-light clothing');
      items.push('Sun hat, sunglasses, hydrate frequently');
    }

    if (precipitationMm >= 3) {
      items.push('Waterproof jacket or umbrella');
      items.push('Water-resistant shoes');
    } else if (precipitationMm >= 0.5) {
      items.push('Compact umbrella or light rain jacket');
    }

    return items;
  }

  // ---------- Attractions (OSM Overpass) ----------

  async function fetchAttractionsAlongRoute(origin, destination) {
    const bbox = computeExpandedBoundingBox(origin, destination, 0.7); // ~0.7 deg padding (~78 km at equator)
    const query = buildOverpassQuery(bbox);
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: new URLSearchParams({ data: query }).toString()
    });
    if (!response.ok) throw new Error('Overpass fetch failed');
    const data = await response.json();

    const nodes = Array.isArray(data.elements) ? data.elements.filter(e => e.type === 'node') : [];

    // Calculate corridor distance and filter
    const routeInfo = { a: { lat: origin.latitude, lon: origin.longitude }, b: { lat: destination.latitude, lon: destination.longitude } };
    const maxDistanceKm = 25; // keep POIs within 25 km of the straight-line route

    const candidates = nodes.map(n => {
      const name = (n.tags && (n.tags.name || n.tags['name:en'])) || 'Unnamed';
      const category = n.tags && (n.tags.tourism || n.tags.historic || n.tags.amenity || 'poi');
      const distKm = distancePointToSegmentKm({ lat: n.lat, lon: n.lon }, routeInfo.a, routeInfo.b);
      const url = `https://www.openstreetmap.org/node/${n.id}`;
      return { id: n.id, name, category, lat: n.lat, lon: n.lon, distKm, url };
    }).filter(p => p.distKm <= maxDistanceKm);

    candidates.sort((x, y) => x.distKm - y.distKm);

    // Limit to reasonable number to display
    return candidates.slice(0, 50);
  }

  function buildOverpassQuery(bbox) {
    const s = bbox.south.toFixed(6);
    const w = bbox.west.toFixed(6);
    const n = bbox.north.toFixed(6);
    const e = bbox.east.toFixed(6);
    // Tourism and historic nodes inside bbox
    return `[
      out:json][timeout:25];
      (
        node["tourism"](${s},${w},${n},${e});
        node["historic"](${s},${w},${n},${e});
      );
      out body;
    `;
  }

  function renderRouteAttractions(items) {
    if (!routeAttractionsTable) return;
    const tbody = routeAttractionsTable.querySelector('tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!items || items.length === 0) {
      if (routeAttractionsNote) routeAttractionsNote.textContent = 'No route attractions found.';
      return;
    }

    for (const item of items) {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      const tdCat = document.createElement('td');
      const tdDist = document.createElement('td');
      const tdLink = document.createElement('td');

      tdName.textContent = item.name;
      tdCat.textContent = String(item.category);
      tdDist.textContent = item.distKm.toFixed(1);
      const a = document.createElement('a');
      a.href = item.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Open';
      tdLink.appendChild(a);

      tr.appendChild(tdName);
      tr.appendChild(tdCat);
      tr.appendChild(tdDist);
      tr.appendChild(tdLink);
      tbody.appendChild(tr);
    }

    if (routeAttractionsNote) routeAttractionsNote.textContent = 'Within ~10–25 km of the route.';
  }

  function renderDestAttractions(items) {
    if (!destAttractionsTable) return;
    const tbody = destAttractionsTable.querySelector('tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!items || items.length === 0) {
      if (destAttractionsNote) destAttractionsNote.textContent = 'No attractions found in destination area.';
      return;
    }

    for (const item of items) {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      const tdCat = document.createElement('td');
      const tdDist = document.createElement('td');
      const tdLink = document.createElement('td');

      tdName.textContent = item.name;
      tdCat.textContent = String(item.category);
      tdDist.textContent = item.distKm.toFixed(1);
      const a = document.createElement('a');
      a.href = item.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Open';
      tdLink.appendChild(a);

      tr.appendChild(tdName);
      tr.appendChild(tdCat);
      tr.appendChild(tdDist);
      tr.appendChild(tdLink);
      tbody.appendChild(tr);
    }

    if (destAttractionsNote) destAttractionsNote.textContent = 'Within ~10 km of the destination center.';
  }

  function computeExpandedBoundingBox(origin, destination, padDegrees) {
    const south = Math.min(origin.latitude, destination.latitude) - padDegrees;
    const north = Math.max(origin.latitude, destination.latitude) + padDegrees;
    const west = Math.min(origin.longitude, destination.longitude) - padDegrees;
    const east = Math.max(origin.longitude, destination.longitude) + padDegrees;
    return { south, west, north, east };
  }

  // ---------- Route-based (OSRM) attractions ----------

  async function fetchAttractionsAlongRouteOsrm(origin, destination) {
    const route = await fetchOsrmRoute(origin, destination);
    if (!route || route.length < 2) return [];

    const samples = sampleRoute(route, 25); // ~25 km spacing along route
    const maxSamples = 20;
    const step = Math.max(1, Math.ceil(samples.length / maxSamples));
    const sampled = samples.filter((_, idx) => idx % step === 0);

    const radiusMeters = 15000; // 15 km corridor around sampled points
    const query = buildOverpassAroundQuery(sampled, radiusMeters);

    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: new URLSearchParams({ data: query }).toString()
    });
    if (!response.ok) throw new Error('Overpass fetch (route corridor) failed');
    const data = await response.json();

    const nodes = Array.isArray(data.elements) ? data.elements.filter(e => e.type === 'node') : [];

    const seen = new Set();
    const items = [];
    for (const n of nodes) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      const name = (n.tags && (n.tags.name || n.tags['name:en'])) || 'Unnamed';
      const category = n.tags && (n.tags.tourism || n.tags.historic || n.tags.amenity || 'poi');
      const distKm = distancePointToRouteKm({ lat: n.lat, lon: n.lon }, route);
      const url = `https://www.openstreetmap.org/node/${n.id}`;
      items.push({ id: n.id, name, category, lat: n.lat, lon: n.lon, distKm, url });
    }

    const maxCorridorKm = 10; // tighter corridor for route-based search
    const within = items.filter(p => p.distKm <= maxCorridorKm);
    within.sort((a, b) => a.distKm - b.distKm);
    return within.slice(0, 80);
  }

  async function fetchOsrmRoute(origin, destination) {
    const url = new URL(`https://router.project-osrm.org/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`);
    url.searchParams.set('overview', 'full');
    url.searchParams.set('geometries', 'geojson');
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error('OSRM route failed');
    const data = await res.json();
    const route = data && data.routes && data.routes[0];
    if (!route || !route.geometry || !Array.isArray(route.geometry.coordinates)) return null;
    // GeoJSON coordinates are [lon, lat]
    return route.geometry.coordinates.map(([lon, lat]) => ({ lat, lon }));
  }

  function sampleRoute(coords, spacingKm) {
    if (!coords || coords.length === 0) return [];
    const out = [coords[0]];
    let acc = 0;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1];
      const curr = coords[i];
      const d = haversineKm(prev.lat, prev.lon, curr.lat, curr.lon);
      acc += d;
      if (acc >= spacingKm) {
        out.push(curr);
        acc = 0;
      }
    }
    if (out[out.length - 1] !== coords[coords.length - 1]) out.push(coords[coords.length - 1]);
    return out;
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  function distancePointToRouteKm(p, routeCoords) {
    let minKm = Infinity;
    for (let i = 0; i < routeCoords.length - 1; i++) {
      const a = routeCoords[i];
      const b = routeCoords[i + 1];
      const d = distancePointToSegmentKm(p, a, b);
      if (d < minKm) minKm = d;
    }
    return minKm;
  }

  function buildOverpassAroundQuery(points, radiusMeters) {
    const clauses = points.map(p => `node(around:${radiusMeters},${p.lat.toFixed(6)},${p.lon.toFixed(6)})["tourism"];\nnode(around:${radiusMeters},${p.lat.toFixed(6)},${p.lon.toFixed(6)})["historic"];`).join('\n');
    return `[
      out:json][timeout:25];
      (
        ${clauses}
      );
      out body;
    `;
  }

  function distancePointToSegmentKm(p, a, b) {
    // Equirectangular projection approximation for distances
    const degToRad = Math.PI / 180;
    const latRad = ((a.lat + b.lat) / 2) * degToRad;
    function toXY(lat, lon) {
      return {
        x: (lon) * Math.cos(latRad),
        y: (lat)
      };
    }
    const pxy = toXY(p.lat, p.lon);
    const axy = toXY(a.lat, a.lon);
    const bxy = toXY(b.lat, b.lon);

    const vx = bxy.x - axy.x;
    const vy = bxy.y - axy.y;
    const wx = pxy.x - axy.x;
    const wy = pxy.y - axy.y;

    const c1 = vx * wx + vy * wy;
    const c2 = vx * vx + vy * vy;
    let t = c2 !== 0 ? (c1 / c2) : 0;
    t = Math.max(0, Math.min(1, t));

    const projX = axy.x + t * vx;
    const projY = axy.y + t * vy;

    const dx = pxy.x - projX;
    const dy = pxy.y - projY;

    const degDistance = Math.sqrt(dx * dx + dy * dy);
    // Convert degrees to km (approx 111.32 km per degree of latitude)
    const km = degDistance * 111.32;
    return km;
  }

  // ---------- Destination attractions ----------
  async function fetchAttractionsInDestination(lat, lon) {
    // Circle search around destination center (~10 km radius)
    const radiusMeters = 10000;
    const query = `[
      out:json][timeout:25];
      (
        node(around:${radiusMeters},${lat.toFixed(6)},${lon.toFixed(6)})["tourism"];
        node(around:${radiusMeters},${lat.toFixed(6)},${lon.toFixed(6)})["historic"];
      );
      out body;`;
    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: new URLSearchParams({ data: query }).toString()
    });
    if (!response.ok) throw new Error('Overpass fetch (destination) failed');
    const data = await response.json();
    const nodes = Array.isArray(data.elements) ? data.elements.filter(e => e.type === 'node') : [];
    const out = nodes.map(n => {
      const name = (n.tags && (n.tags.name || n.tags['name:en'])) || 'Unnamed';
      const category = n.tags && (n.tags.tourism || n.tags.historic || n.tags.amenity || 'poi');
      const distKm = haversineKm(lat, lon, n.lat, n.lon);
      const url = `https://www.openstreetmap.org/node/${n.id}`;
      return { id: n.id, name, category, lat: n.lat, lon: n.lon, distKm, url };
    });
    out.sort((a, b) => a.distKm - b.distKm);
    return out.slice(0, 80);
  }

  function dedupeAttractions({ routeAttractions, destAttractions }) {
    const seen = new Set();
    const key = (x) => `${x.name}|${x.lat.toFixed(4)}|${x.lon.toFixed(4)}`;
    const routeOnly = [];
    for (const r of routeAttractions || []) {
      const k = key(r);
      if (seen.has(k)) continue;
      seen.add(k);
      routeOnly.push(r);
    }
    const destOnly = [];
    for (const d of destAttractions || []) {
      const k = key(d);
      if (seen.has(k)) continue;
      seen.add(k);
      destOnly.push(d);
    }
    return { routeOnly, destOnly };
  }

  function exportAttractionsToTxt() {
    const routeRows = tableToRows(routeAttractionsTable, ['Name', 'Category', 'Distance to route (km)', 'Link']);
    const destRows = tableToRows(destAttractionsTable, ['Name', 'Category', 'Distance to center (km)', 'Link']);
    const lines = [];
    lines.push('Attractions - Route');
    for (const r of routeRows) lines.push(`${r.Name} | ${r.Category} | ${r['Distance to route (km)']} km | ${r.Link}`);
    lines.push('');
    lines.push('Attractions - Destination');
    for (const d of destRows) lines.push(`${d.Name} | ${d.Category} | ${d['Distance to center (km)']} km | ${d.Link}`);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'attractions.txt';
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(url);
    a.remove();
  }

  function tableToRows(tableEl, headers) {
    const rows = [];
    if (!tableEl) return rows;
    const tbody = tableEl.querySelector('tbody');
    if (!tbody) return rows;
    tbody.querySelectorAll('tr').forEach(tr => {
      const cells = tr.querySelectorAll('td');
      const obj = {};
      headers.forEach((h, i) => {
        if (h === 'Link') {
          const link = cells[i].querySelector('a');
          obj[h] = link ? link.href : '';
        } else {
          obj[h] = cells[i] ? cells[i].textContent : '';
        }
      });
      rows.push(obj);
    });
    return rows;
  }

  // ---------- Photos (IndexedDB) ----------
  function createPhotosDb() {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('trip_photos_db', 1);
      open.onupgradeneeded = function() {
        const db = open.result;
        if (!db.objectStoreNames.contains('photos')) {
          db.createObjectStore('photos', { keyPath: 'id', autoIncrement: true });
        }
      };
      open.onsuccess = function() { resolve(open.result); };
      open.onerror = function() { reject(open.error); };
    });
  }

  async function loadAllPhotosToGrid(db) {
    try {
      const database = db || await photosDb;
      const tx = database.transaction('photos', 'readonly');
      const store = tx.objectStore('photos');
      const request = store.getAll();
      const photos = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
      renderPhotoGrid(photos);
      setPhotoNote(photos.length ? '' : 'No photos yet.');
    } catch (e) {
      console.error(e);
      setPhotoNote('Could not load saved photos.');
    }
  }

  async function handleIncomingFiles(files) {
    if (!files || files.length === 0) return;
    setPhotoNote('Adding photos...');
    const db = await photosDb;
    const newPhotos = [];
    for (const file of files) {
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const photo = { name: file.name, mime: file.type, dataUrl, createdAt: Date.now() };
        newPhotos.push(photo);
      } catch (e) { console.error('Failed reading file', file.name, e); }
    }
    await savePhotos(db, newPhotos);
    await loadAllPhotosToGrid(db);
    setPhotoNote('Photos added.');
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function savePhotos(db, photos) {
    if (!photos.length) return;
    const tx = db.transaction('photos', 'readwrite');
    const store = tx.objectStore('photos');
    await Promise.all(photos.map(p => new Promise((resolve, reject) => {
      const req = store.add(p);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    })));
    await tx.complete;
  }

  function renderPhotoGrid(photos) {
    if (!photoGrid) return;
    photoGrid.innerHTML = '';
    for (const p of photos) {
      const card = document.createElement('div');
      card.className = 'photo-card';
      const img = document.createElement('img');
      img.src = p.dataUrl;
      img.alt = p.name || 'photo';
      const actions = document.createElement('div');
      actions.className = 'photo-actions';
      const del = document.createElement('button');
      del.className = 'btn';
      del.type = 'button';
      del.textContent = 'Delete';
      del.addEventListener('click', async function() {
        try {
          const db = await photosDb;
          const tx = db.transaction('photos', 'readwrite');
          const store = tx.objectStore('photos');
          const req = store.delete(p.id);
          await new Promise((resolve, reject) => { req.onsuccess = resolve; req.onerror = () => reject(req.error); });
          await loadAllPhotosToGrid(db);
        } catch (e) { console.error(e); }
      });
      actions.appendChild(del);
      card.appendChild(img);
      card.appendChild(actions);
      photoGrid.appendChild(card);
    }
  }

  function initTheme() {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') {
      setTheme(saved);
      return;
    }
    const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
    setTheme(prefersLight ? 'light' : 'dark');
  }

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
    localStorage.setItem('theme', theme);
    if (themeToggle) themeToggle.textContent = theme === 'light' ? '🌙' : '☀️';
  }
})(); 