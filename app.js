(() => {
  const {getCurrentYear, parseActivitiesCsv, normalizeActivities, summarizeYear, TIME_OF_DAY} = window.WrappedAnalytics;
  const deck = document.getElementById('deck');
  const chapters = [...document.querySelectorAll('.chapter')];
  const yearSelect = document.getElementById('year-select');
  const importInput = document.getElementById('import-file');
  const toast = document.getElementById('toast');
  const musicButton = document.getElementById('music-toggle');
  let activities = [];
  let hasImported = false;
  let sharedWrapped = null;
  let activeChapter = 0;
  let toastTimer;
  let audioContext;
  let musicTimer;
  let musicStep = 0;

  const melodies = [
    [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23],
    [220, 261.63, 329.63, 392, 329.63, 293.66, 261.63, 196],
    [293.66, 369.99, 440, 493.88, 440, 369.99, 329.63, 246.94],
    [246.94, 293.66, 369.99, 440, 392, 329.63, 293.66, 220],
    [196, 246.94, 293.66, 369.99, 329.63, 293.66, 246.94, 220],
    [329.63, 392, 493.88, 587.33, 493.88, 392, 349.23, 293.66],
    [261.63, 392, 523.25, 392, 329.63, 440, 523.25, 440],
  ];

  const formatNumber = (value, digits = 0) => new Intl.NumberFormat('es-ES', {maximumFractionDigits: digits, minimumFractionDigits: digits}).format(value);
  const formatKm = (meters) => formatNumber(meters / 1000, meters >= 10000 ? 0 : 1);
  const formatHours = (seconds) => formatNumber(seconds / 3600, seconds >= 36000 ? 0 : 1);
  const formatDate = (date) => new Intl.DateTimeFormat('es-ES', {day: 'numeric', month: 'short'}).format(date);
  const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const WEEKDAY_INITIALS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const TIME_OF_DAY_LABELS = {night: 'De madrugada', morning: 'Por la mañana', afternoon: 'Por la tarde', evening: 'Por la noche'};
  const monthName = (index) => new Intl.DateTimeFormat('es-ES', {month: 'long'}).format(new Date(2026, index, 1));
  const localDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[character]));

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 3600);
  }

  function populateYears(selectedYear = getCurrentYear()) {
    const currentYear = getCurrentYear();
    const years = new Set([currentYear, selectedYear, ...activities.map((activity) => activity.date.getFullYear())]);
    yearSelect.replaceChildren(...[...years].sort((a, b) => b - a).map((year) => {
      const option = document.createElement('option');
      option.value = String(year);
      option.textContent = String(year);
      return option;
    }));
    yearSelect.value = String(selectedYear);
    yearSelect.disabled = Boolean(sharedWrapped);
    document.getElementById('cover-year').textContent = String(selectedYear);
  }

  function renderSportList(summary) {
    const list = document.getElementById('sport-list');
    if (!hasImported) {
      list.innerHTML = '<p class="chapter-lede">Importa tu export para ver kilómetros y comparaciones reales.</p>';
      return;
    }
    const sports = Object.entries(summary.bySport).filter(([, sport]) => sport.activityCount > 0)
      .sort((a, b) => b[1].distanceKm - a[1].distanceKm);
    if (!sports.length) {
      list.innerHTML = '<p class="chapter-lede">No hay actividades de este año en el archivo.</p>';
      return;
    }
    const longest = Math.max(...sports.map(([, sport]) => sport.distanceKm), 1);
    list.innerHTML = sports.map(([key, sport]) => {
      const comparison = sport.previousDistanceKm == null
        ? 'Sin datos del año anterior'
        : `${sport.distanceChangeKm >= 0 ? '+' : ''}${formatKm(sport.distanceChangeKm * 1000)} km vs ${summary.year - 1}`;
      return `<div class="sport-row"><span class="sport-name">${escapeHtml(sport.name)}</span><div class="sport-track" aria-hidden="true"><i class="sport-fill" style="--fill:${Math.max(3, sport.distanceKm / longest * 100)}%"></i></div><span class="sport-figure"><strong>${formatKm(sport.distanceKm * 1000)} km</strong><small class="${sport.distanceChangeKm != null && sport.distanceChangeKm >= 0 ? 'sport-change' : ''}">${escapeHtml(comparison)}</small></span></div>`;
    }).join('');
  }

  function renderCountries(summary) {
    document.getElementById('country-count').textContent = hasImported ? String(summary.countries.length) : '—';
    const list = document.getElementById('country-list');
    if (!hasImported) {
      list.innerHTML = '<li><span>Importa tu export</span><b>—</b></li>';
      document.getElementById('map-note').textContent = 'El mapa se calcula al cargar tus actividades.';
      document.getElementById('map-caption').textContent = 'Esperando coordenadas del export';
    } else if (sharedWrapped) {
      list.innerHTML = summary.countries.length
        ? summary.countries.slice(0, 6).map((country) => `<li><span>${escapeHtml(country.name)}</span><b>${country.count}</b></li>`).join('')
        : '<li><span>Sin países compartidos</span><b>—</b></li>';
      document.getElementById('map-note').textContent = 'Esta vista compartida no contiene ubicaciones exactas.';
      document.getElementById('map-caption').textContent = 'Coordenadas omitidas en el enlace compartido';
    } else if (!summary.countries.length) {
      list.innerHTML = '<li><span>Sin países en el export</span><b>—</b></li>';
      document.getElementById('map-note').textContent = 'Este export no incluye países. No se infieren desde tus datos.';
    } else {
      list.innerHTML = summary.countries.slice(0, 6).map((country) => `<li><span>${escapeHtml(country.name)}</span><b>${country.count}</b></li>`).join('');
      document.getElementById('map-note').textContent = 'Países contados solo cuando aparecen explícitamente en el export.';
    }
    if (hasImported && !sharedWrapped) {
      document.getElementById('map-caption').textContent = summary.mapPoints.length
        ? `${summary.mapPoints.length} puntos de inicio · coordenadas del export`
        : 'Sin coordenadas de inicio en el export';
    }
    drawMap(summary.mapPoints);
  }

  function drawMap(points = []) {
    const canvas = document.getElementById('activity-map');
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(bounds.width * ratio);
    canvas.height = Math.round(bounds.height * ratio);
    const context = canvas.getContext('2d');
    context.scale(ratio, ratio);
    const width = bounds.width;
    const height = bounds.height;
    context.fillStyle = '#30221d';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = 'rgba(255,243,230,.12)';
    context.lineWidth = 1;
    for (let longitude = -180; longitude <= 180; longitude += 30) {
      const x = width * (longitude + 180) / 360;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
    for (let latitude = -60; latitude <= 60; latitude += 30) {
      const y = height * (85 - latitude) / 170;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
    context.fillStyle = 'rgba(255,243,230,.5)';
    context.font = '9px Trebuchet MS, sans-serif';
    context.fillText('180°', 8, 15);
    context.fillText('0°', width / 2 + 4, 15);
    context.fillText('180°', width - 34, 15);
    points.forEach((point) => {
      const x = width * (point.longitude + 180) / 360;
      const y = height * (85 - point.latitude) / 170;
      if (x < 0 || x > width || y < 0 || y > height) return;
      context.beginPath();
      context.arc(x, y, 7, 0, Math.PI * 2);
      context.fillStyle = 'rgba(255,208,90,.2)';
      context.fill();
      context.beginPath();
      context.arc(x, y, 3.2, 0, Math.PI * 2);
      context.fillStyle = '#ffd05a';
      context.fill();
    });
    if (!points.length) {
      context.fillStyle = 'rgba(255,243,230,.7)';
      context.font = '700 12px Trebuchet MS, sans-serif';
      context.textAlign = 'center';
      const emptyLabel = sharedWrapped ? 'Ubicaciones exactas omitidas' : hasImported ? 'Aún no hay puntos que mostrar' : 'Importa tu export para ver el mapa';
      context.fillText(emptyLabel, width / 2, height / 2);
      context.textAlign = 'left';
    }
  }

  function renderElevation(summary, yearActivities) {
    document.getElementById('total-elevation').textContent = hasImported ? formatNumber(summary.totalElevationMeters) : '—';
    if (!hasImported) {
      document.getElementById('elevation-bars').replaceChildren();
      return;
    }
    if (sharedWrapped) {
      document.getElementById('elevation-bars').replaceChildren();
      return;
    }
    const monthly = Array(12).fill(0);
    yearActivities.forEach((activity) => {
      if (activity.elevationMeters != null) monthly[activity.date.getMonth()] += activity.elevationMeters;
    });
    const peak = Math.max(...monthly, 1);
    document.getElementById('elevation-bars').innerHTML = monthly.map((value, index) => {
      const height = value ? Math.max(8, value / peak * 100) : 3;
      return `<i title="${new Intl.DateTimeFormat('es-ES', {month: 'long'}).format(new Date(2026, index, 1))}: ${formatNumber(value)} m" style="height:${height}%"></i>`;
    }).join('');
  }

  function renderRecords(summary) {
    if (sharedWrapped) {
      const sharedRecords = [
        ['La salida más larga', summary.records.longestDistanceMeters, (value) => `${formatKm(value)} km`],
        ['Más desnivel en una salida', summary.records.highestElevationMeters, (value) => `${formatNumber(value)} m`],
        ['Ritmo medio más rápido', summary.records.fastestRunPaceSecondsPerKm, (value) => {
          const minutes = Math.floor(value / 60);
          return `${minutes}:${String(Math.round(value - minutes * 60)).padStart(2, '0')} /km`;
        }],
      ];
      document.getElementById('records-list').innerHTML = sharedRecords.map(([label, value, format], index) => value != null
        ? `<article class="record"><span class="record-index">0${index + 1}</span><div><strong>${escapeHtml(format(value))}</strong><p>${escapeHtml(label)} · Récord compartido</p></div></article>`
        : `<article class="record record-empty"><span class="record-index">0${index + 1}</span><div><strong>Sin dato</strong><p>${escapeHtml(label)} · No se compartió</p></div></article>`).join('');
      return;
    }
    const records = [
      {label: 'La salida más larga', activity: summary.records.longestDistance,
        value: (activity) => `${formatKm(activity.distanceMeters)} km`, detail: (activity) => activity.name || formatDate(activity.date)},
      {label: 'Más desnivel en una salida', activity: summary.records.highestElevation,
        value: (activity) => `${formatNumber(activity.elevationMeters)} m`, detail: (activity) => activity.name || formatDate(activity.date)},
      {label: 'Ritmo medio más rápido', activity: summary.records.fastestRun,
        value: (activity) => {
          const pace = activity.movingSeconds / 60 / (activity.distanceMeters / 1000);
          const minutes = Math.floor(pace);
          const seconds = Math.round((pace - minutes) * 60);
          return `${minutes}:${String(seconds % 60).padStart(2, '0')} /km`;
        }, detail: (activity) => activity.name || formatDate(activity.date)},
    ];
    document.getElementById('records-list').innerHTML = records.map((record, index) => !hasImported
      ? `<article class="record record-empty"><span class="record-index">0${index + 1}</span><div><strong>—</strong><p>${escapeHtml(record.label)} · Importa tu export</p></div></article>`
      : record.activity
      ? `<article class="record"><span class="record-index">0${index + 1}</span><div><strong>${escapeHtml(record.value(record.activity))}</strong><p>${escapeHtml(record.label)} · ${escapeHtml(record.detail(record.activity))}</p></div></article>`
      : `<article class="record record-empty"><span class="record-index">0${index + 1}</span><div><strong>Sin dato</strong><p>${escapeHtml(record.label)} · No aparece en el export</p></div></article>`).join('');
  }

  function renderStory(summary, sports) {
    const hours = hasImported ? `${formatHours(summary.totalMovingSeconds)} h` : '—';
    const distance = hasImported ? `${formatKm(summary.totalDistanceMeters)} km` : '—';
    const count = hasImported ? String(sports.length) : '—';
    document.getElementById('story-year').textContent = String(summary.year);
    document.getElementById('story-hours').textContent = hours;
    document.getElementById('story-distance').textContent = distance;
    document.getElementById('story-sports').textContent = count;
  }

  function renderRhythm(summary) {
    const habits = hasImported ? summary.habits : null;
    const bars = document.getElementById('weekday-bars');
    const facts = document.getElementById('rhythm-facts');
    document.getElementById('streak-days').textContent = habits ? formatNumber(habits.longestStreakDays) : '—';
    document.getElementById('rhythm-bottom').textContent = habits ? `${formatNumber(habits.activeDays)} DÍAS ACTIVOS` : '—';
    if (!habits) {
      document.getElementById('active-days').textContent = hasImported ? 'Este enlace no incluye hábitos.' : 'Importa tu export para ver tu ritmo.';
      bars.replaceChildren();
      bars.setAttribute('aria-label', 'Actividades por día de la semana: sin datos');
      facts.replaceChildren();
      return;
    }
    const total = habits.byWeekday.reduce((sum, count) => sum + count, 0);
    const percent = (count) => `${formatNumber(total ? count / total * 100 : 0)} %`;
    document.getElementById('active-days').textContent = `${formatNumber(habits.activeDays)} días con al menos una actividad.`;
    const peak = Math.max(...habits.byWeekday, 1);
    bars.innerHTML = habits.byWeekday.map((count, index) => `<div class="weekday-bar${index === habits.favoriteWeekday ? ' is-top' : ''}"><i style="--bar:${count / peak * 100}%"></i><span>${WEEKDAY_INITIALS[index]}</span></div>`).join('');
    bars.setAttribute('aria-label', `Actividades por día de la semana: ${habits.byWeekday.map((count, index) => `${WEEKDAYS[index]} ${count}`).join(', ')}`);
    const band = habits.favoriteTimeOfDay;
    const rows = [
      ['Franja favorita', band ? `${TIME_OF_DAY_LABELS[band]} · ${percent(habits.byTimeOfDay[band])}` : '—'],
      ['Día favorito', habits.favoriteWeekday == null ? '—' : `${WEEKDAYS[habits.favoriteWeekday]} · ${percent(habits.byWeekday[habits.favoriteWeekday])}`],
      ['Mes más activo', habits.busiestMonth == null ? '—' : `${monthName(habits.busiestMonth)} · ${habits.byMonth[habits.busiestMonth]} actividades`],
    ];
    facts.innerHTML = rows.map(([label, value]) => `<li><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></li>`).join('');
  }

  function renderBodyExtras(summary) {
    const set = (id, value) => { document.getElementById(id).textContent = value; };
    const missing = hasImported ? 'Sin datos en el export' : 'Importa tu export';
    const hardest = summary.records?.hardestEffort;
    const hardestValue = sharedWrapped ? summary.records?.hardestRelativeEffort : hardest?.relativeEffort;
    const week = summary.busiestWeek;
    set('total-calories', hasImported && summary.calorieActivityCount ? `${formatNumber(summary.totalCalories)} kcal` : '—');
    set('calories-note', hasImported && summary.calorieActivityCount ? `de ${summary.calorieActivityCount} actividades` : missing);
    set('total-steps', hasImported && summary.stepActivityCount ? formatNumber(summary.totalSteps) : '—');
    set('steps-note', hasImported && summary.stepActivityCount ? `de ${summary.stepActivityCount} actividades` : missing);
    set('hardest-effort', hasImported && hardestValue != null ? formatNumber(hardestValue) : '—');
    set('hardest-effort-note', hasImported && hardestValue != null
      ? sharedWrapped ? 'esfuerzo relativo' : `${hardest.name || 'Actividad'} · ${formatDate(hardest.date)}` : missing);
    set('busiest-week', hasImported && week ? `${formatDate(week.start)}` : '—');
    set('busiest-week-note', hasImported && week ? `semana con ${formatNumber(week.relativeEffort)} de esfuerzo` : missing);
  }

  // Strava's activities.csv has no country or coordinates, so the chapter would only show an empty map.
  function togglePlacesChapter(hidden) {
    const index = chapters.findIndex((chapter) => chapter.id === 'lugares');
    chapters[index].hidden = hidden;
    document.querySelector(`.chapter-nav button[data-index="${index}"]`)?.toggleAttribute('hidden', hidden);
    chapters.filter((chapter) => !chapter.hidden && chapter.id !== 'portada').forEach((chapter, position) => {
      const eyebrow = chapter.querySelector('.eyebrow');
      eyebrow.textContent = eyebrow.textContent.replace(/^\d+/, String(position + 1).padStart(2, '0'));
    });
  }

  function selectedSummary(year) {
    return sharedWrapped ? sharedWrapped.summary : summarizeYear(activities, year);
  }

  function render() {
    const year = Number(yearSelect.value) || getCurrentYear();
    const summary = selectedSummary(year);
    const yearActivities = sharedWrapped ? [] : activities.filter((activity) => activity.date.getFullYear() === year);
    const display = (value) => hasImported ? value : '—';
    document.getElementById('cover-year').textContent = String(year);
    document.getElementById('cover-title').innerHTML = `Tu ${year}<br>fue <em>movimiento.</em>`;
    document.getElementById('cover-subtitle').textContent = hasImported
      ? sharedWrapped ? `${summary.activityCount} actividades. Vista compartida con cifras agregadas.` : `${summary.activityCount} actividades. Todo contado a partir de tu export.`
      : 'Tus entrenamientos. Tus números. Tu historia.';
    document.getElementById('total-hours').textContent = display(formatHours(summary.totalMovingSeconds));
    document.getElementById('time-session-count').textContent = `${display(summary.activityCount)} sesiones`;
    document.getElementById('total-hours-detail').textContent = hasImported
      ? 'Tiempo en movimiento sumado desde las actividades del año.'
      : 'Importa tu archivo para ver el tiempo registrado.';
    document.getElementById('total-km').textContent = `${display(formatKm(summary.totalDistanceMeters))} km`;
    renderSportList(summary);
    renderCountries(summary);
    togglePlacesChapter(hasImported && !summary.countries.length && !summary.mapPoints.length);
    renderElevation(summary, yearActivities);

    const withHr = summary.heartRateActivityCount;
    document.getElementById('average-hr').textContent = summary.averageHeartRate == null ? '—' : `${formatNumber(summary.averageHeartRate)} ppm`;
    document.getElementById('average-hr-note').textContent = withHr
      ? `Media de ${withHr} ${withHr === 1 ? 'actividad' : 'actividades'} con pulso`
      : 'Sin pulso registrado en el export';
    document.getElementById('max-hr').textContent = summary.maxHeartRate == null ? '—' : `${formatNumber(summary.maxHeartRate)} ppm`;
    document.getElementById('hr-coverage').textContent = hasImported
      ? `${withHr} actividades con pulso` : '—';
    renderRecords(summary);
    renderRhythm(summary);
    renderBodyExtras(summary);
    const sports = Object.values(summary.bySport).filter((sport) => sport.activityCount > 0);
    renderStory(summary, sports);
    document.getElementById('records-year').textContent = String(year);
    document.title = `Wrapped ${year} · Año en movimiento`;
  }

  function buildChapterNavigation() {
    const nav = document.getElementById('chapter-nav');
    nav.innerHTML = chapters.map((chapter, index) => `<button type="button" aria-label="Ir al capítulo ${index + 1}: ${escapeHtml(chapter.id)}" aria-current="${index === 0}" data-index="${index}"></button>`).join('');
    nav.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-index]');
      if (button) chapters[Number(button.dataset.index)].scrollIntoView({behavior: 'smooth'});
    });
  }

  function updateActiveChapter(index) {
    activeChapter = index;
    document.querySelectorAll('.chapter-nav button').forEach((button, buttonIndex) => {
      button.setAttribute('aria-current', String(buttonIndex === index));
    });
    if (musicTimer) {
      musicStep = 0;
      clearInterval(musicTimer);
      scheduleMusic();
    }
  }

  function scheduleMusic() {
    if (!audioContext || audioContext.state !== 'running') return;
    const pattern = melodies[activeChapter % melodies.length];
    const frequency = pattern[musicStep % pattern.length];
    const start = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.045, start + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.33);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.34);
    musicStep += 1;
  }

  async function toggleMusic() {
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
      await audioContext.suspend();
      musicButton.setAttribute('aria-pressed', 'false');
      musicButton.title = 'Activar música';
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) {
      showToast('Este navegador no permite reproducir la música generada.');
      return;
    }
    audioContext ||= new AudioContext();
    await audioContext.resume();
    musicStep = 0;
    scheduleMusic();
    musicTimer = setInterval(scheduleMusic, 430);
    musicButton.setAttribute('aria-pressed', 'true');
    musicButton.title = 'Pausar música';
  }

  async function unzipActivitiesCsv(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = -1;
    for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset -= 1) {
      if (view.getUint32(offset, true) === 0x06054b50) { end = offset; break; }
    }
    if (end < 0) throw new Error('No he podido leer el índice del ZIP.');
    const entryCount = view.getUint16(end + 10, true);
    let position = view.getUint32(end + 16, true);
    const decoder = new TextDecoder();
    for (let entry = 0; entry < entryCount; entry += 1) {
      if (view.getUint32(position, true) !== 0x02014b50) break;
      const method = view.getUint16(position + 10, true);
      const compressedSize = view.getUint32(position + 20, true);
      const nameLength = view.getUint16(position + 28, true);
      const extraLength = view.getUint16(position + 30, true);
      const commentLength = view.getUint16(position + 32, true);
      const localOffset = view.getUint32(position + 42, true);
      const name = decoder.decode(bytes.subarray(position + 46, position + 46 + nameLength));
      if (/(^|\/)activities\.csv$/i.test(name)) {
        const localNameLength = view.getUint16(localOffset + 26, true);
        const localExtraLength = view.getUint16(localOffset + 28, true);
        const dataStart = localOffset + 30 + localNameLength + localExtraLength;
        const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
        if (method === 0) return decoder.decode(compressed);
        if (method !== 8 || !('DecompressionStream' in window)) {
          throw new Error('Este navegador no puede descomprimir este ZIP. Extrae activities.csv y vuelve a importarlo.');
        }
        const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return decoder.decode(await new Response(stream).arrayBuffer());
      }
      position += 46 + nameLength + extraLength + commentLength;
    }
    throw new Error('El ZIP no contiene activities.csv.');
  }

  async function loadActivities(file) {
    let loaded;
    let rows = [];
    if (/\.zip$/i.test(file.name)) {
      rows = parseActivitiesCsv(await unzipActivitiesCsv(file));
      loaded = normalizeActivities(rows);
    } else if (/\.json$/i.test(file.name) || file.type.includes('json')) {
      let data;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('El archivo JSON no tiene un formato válido.'); }
      rows = Array.isArray(data) ? data : Array.isArray(data?.activities) ? data.activities : data && typeof data === 'object' ? [data] : [];
      loaded = normalizeActivities(rows);
    } else {
      rows = parseActivitiesCsv(await file.text());
      loaded = normalizeActivities(rows);
    }
    if (!loaded.length) {
      const headers = rows[0] ? Object.keys(rows[0]) : [];
      const dateHeader = headers.find((header) => /date|fecha|start|inicio/i.test(header));
      if (rows.length && dateHeader) {
        throw new Error(`He encontrado ${rows.length} filas en ${file.name}, pero no he podido interpretar las fechas de «${dateHeader}».`);
      }
      if (rows.length) {
        throw new Error(`He encontrado ${rows.length} filas en ${file.name}, pero no identifico la columna de fecha. Columnas: ${headers.slice(0, 8).join(', ')}.`);
      }
      throw new Error(`No he encontrado filas de actividades en ${file.name}. Comprueba que sea un export completo de Strava.`);
    }
    activities = loaded;
    sharedWrapped = null;
    hasImported = true;
    populateYears();
    render();
    const yearCount = new Set(activities.map((activity) => activity.date.getFullYear())).size;
    showToast(`${activities.length} actividades importadas · ${yearCount} ${yearCount === 1 ? 'año' : 'años'} disponibles.`);
  }

  function downloadStory() {
    if (!hasImported) {
      showToast('Importa primero tu export para crear la ficha.');
      return;
    }
    const year = Number(yearSelect.value);
    const summary = selectedSummary(year);
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const context = canvas.getContext('2d');
    context.fillStyle = '#241a16';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#f15b2a';
    context.fillRect(0, 0, canvas.width, 1380);
    context.strokeStyle = 'rgba(36,26,22,.24)';
    context.lineWidth = 2;
    for (let radius = 150; radius < 680; radius += 54) {
      context.beginPath();
      context.arc(970, 130, radius, 0, Math.PI * 2);
      context.stroke();
    }
    context.fillStyle = '#241a16';
    context.font = 'bold 28px Trebuchet MS, sans-serif';
    context.fillText('MI AÑO EN MOVIMIENTO', 92, 175);
    context.fillStyle = '#fff3e6';
    context.font = '900 170px Arial Black, Trebuchet MS, sans-serif';
    context.fillText(String(year), 86, 390);
    context.fillStyle = '#241a16';
    context.fillRect(92, 470, 896, 2);
    const facts = [
      [`${formatHours(summary.totalMovingSeconds)} h`, 'HORAS EN MOVIMIENTO'],
      [`${formatKm(summary.totalDistanceMeters)} km`, 'KILÓMETROS TOTALES'],
      [String(Object.values(summary.bySport).filter((sport) => sport.activityCount > 0).length), 'DEPORTES'],
    ];
    facts.forEach(([value, label], index) => {
      const top = 630 + index * 260;
      context.fillStyle = '#241a16';
      context.font = '900 100px Arial Black, Trebuchet MS, sans-serif';
      context.fillText(value, 92, top);
      context.fillStyle = 'rgba(36,26,22,.72)';
      context.font = 'bold 24px Trebuchet MS, sans-serif';
      context.fillText(label, 96, top + 50);
    });
    context.fillStyle = '#ffd05a';
    context.font = 'bold 24px Trebuchet MS, sans-serif';
    context.fillText('HECHO CON MIS DATOS', 92, 1740);
    context.fillStyle = '#fff3e6';
    context.font = '20px Trebuchet MS, sans-serif';
    context.fillText('AÑO / MOVIMIENTO', 92, 1790);
    const link = document.createElement('a');
    link.download = `mi-wrapped-${year}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  function encodeSharePayload(summary) {
    const payload = {
      version: 1,
      year: summary.year,
      activityCount: summary.activityCount,
      totalMovingSeconds: summary.totalMovingSeconds,
      totalDistanceMeters: summary.totalDistanceMeters,
      totalElevationMeters: summary.totalElevationMeters,
      bySport: Object.fromEntries(Object.entries(summary.bySport).map(([key, sport]) => [key, {
        name: sport.name,
        activityCount: sport.activityCount,
        movingSeconds: sport.movingSeconds,
        distanceKm: sport.distanceKm,
        previousDistanceKm: sport.previousDistanceKm,
        distanceChangeKm: sport.distanceChangeKm,
      }])),
      averageHeartRate: summary.averageHeartRate,
      maxHeartRate: summary.maxHeartRate,
      heartRateActivityCount: summary.heartRateActivityCount,
      countries: summary.countries,
      habits: summary.habits ?? null,
      totalCalories: summary.totalCalories,
      calorieActivityCount: summary.calorieActivityCount,
      totalSteps: summary.totalSteps,
      stepActivityCount: summary.stepActivityCount,
      busiestWeek: summary.busiestWeek
        ? {start: localDay(summary.busiestWeek.start), relativeEffort: summary.busiestWeek.relativeEffort}
        : null,
      records: {
        hardestRelativeEffort: summary.records.hardestEffort?.relativeEffort ?? summary.records.hardestRelativeEffort ?? null,
        longestDistanceMeters: summary.records.longestDistance?.distanceMeters ?? null,
        highestElevationMeters: summary.records.highestElevation?.elevationMeters ?? null,
        fastestRunPaceSecondsPerKm: summary.records.fastestRun
          ? summary.records.fastestRun.movingSeconds / (summary.records.fastestRun.distanceMeters / 1000)
          : null,
      },
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let binary = '';
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  const countOrNull = (value) => (Number.isFinite(value) && value >= 0 ? value : null);
  const countsOf = (values, length) => (Array.isArray(values) && values.length === length && values.every((value) => countOrNull(value) != null) ? values : null);
  const indexBelow = (value, length) => (Number.isInteger(value) && value >= 0 && value < length ? value : null);

  // Shared links are untrusted input: keep only well-formed aggregates, drop anything else.
  function readSharedHabits(habits) {
    if (!habits || typeof habits !== 'object') return null;
    const byWeekday = countsOf(habits.byWeekday, 7);
    const byMonth = countsOf(habits.byMonth, 12);
    const byTimeOfDay = countsOf(TIME_OF_DAY.map((band) => habits.byTimeOfDay?.[band]), TIME_OF_DAY.length);
    if (!byWeekday || !byMonth || !byTimeOfDay) return null;
    return {
      byWeekday,
      byMonth,
      byTimeOfDay: Object.fromEntries(TIME_OF_DAY.map((band, index) => [band, byTimeOfDay[index]])),
      favoriteWeekday: indexBelow(habits.favoriteWeekday, 7),
      busiestMonth: indexBelow(habits.busiestMonth, 12),
      favoriteTimeOfDay: TIME_OF_DAY.includes(habits.favoriteTimeOfDay) ? habits.favoriteTimeOfDay : null,
      activeDays: countOrNull(habits.activeDays) ?? 0,
      longestStreakDays: countOrNull(habits.longestStreakDays) ?? 0,
    };
  }

  function readSharedWeek(week) {
    const match = typeof week?.start === 'string' && week.start.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match || countOrNull(week.relativeEffort) == null) return null;
    return {start: new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])), relativeEffort: week.relativeEffort};
  }

  function readSharePayload() {
    const match = location.hash.match(/^#wrapped=([A-Za-z0-9_-]+)$/);
    if (!match) return null;
    try {
      const base64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
      const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const payload = JSON.parse(new TextDecoder().decode(bytes));
      if (payload.version !== 1 || !Number.isInteger(payload.year) || !payload.bySport || !payload.records) return null;
      const numericFields = ['activityCount', 'totalMovingSeconds', 'totalDistanceMeters', 'totalElevationMeters'];
      if (numericFields.some((field) => !Number.isFinite(payload[field]) || payload[field] < 0)) return null;
      return {
        year: payload.year,
        summary: {
          year: payload.year,
          activityCount: payload.activityCount,
          totalMovingSeconds: payload.totalMovingSeconds,
          totalDistanceMeters: payload.totalDistanceMeters,
          totalElevationMeters: payload.totalElevationMeters,
          bySport: payload.bySport,
          averageHeartRate: Number.isFinite(payload.averageHeartRate) ? payload.averageHeartRate : null,
          maxHeartRate: Number.isFinite(payload.maxHeartRate) ? payload.maxHeartRate : null,
          heartRateActivityCount: Number.isFinite(payload.heartRateActivityCount) ? payload.heartRateActivityCount : 0,
          countries: Array.isArray(payload.countries) ? payload.countries : [],
          mapPoints: [],
          records: {...payload.records, hardestRelativeEffort: countOrNull(payload.records.hardestRelativeEffort)},
          habits: readSharedHabits(payload.habits),
          totalCalories: countOrNull(payload.totalCalories) ?? 0,
          calorieActivityCount: countOrNull(payload.calorieActivityCount) ?? 0,
          totalSteps: countOrNull(payload.totalSteps) ?? 0,
          stepActivityCount: countOrNull(payload.stepActivityCount) ?? 0,
          busiestWeek: readSharedWeek(payload.busiestWeek),
          hasPreviousYear: Object.values(payload.bySport).some((sport) => sport.previousDistanceKm != null),
        },
      };
    } catch {
      return null;
    }
  }

  function confirmShare() {
    const dialog = document.getElementById('share-consent');
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'share'), {once: true});
    });
  }

  function showShareLink(url) {
    const dialog = document.getElementById('share-link-dialog');
    const input = document.getElementById('share-link-value');
    input.value = url;
    dialog.showModal();
    input.focus();
    input.select();
  }

  async function copyShareLink() {
    const input = document.getElementById('share-link-value');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(input.value);
      showToast('Enlace copiado. Ya puedes enviárselo.');
    } catch {
      input.focus();
      input.select();
      showToast('Mantén pulsado el enlace para copiarlo.');
    }
  }

  async function shareWrapped() {
    if (!hasImported) {
      showToast('Importa primero el export con los datos del año.');
      return;
    }
    if (location.protocol === 'file:') {
      showToast('Abre el Wrapped desde una dirección web para compartir el enlace.');
      return;
    }
    const summary = selectedSummary(Number(yearSelect.value));
    const confirmed = await confirmShare();
    if (!confirmed) return;
    const url = new URL(location.href);
    url.hash = `wrapped=${encodeSharePayload(summary)}`;
    const shareData = {title: `Mi Wrapped ${summary.year}`, text: `Mi año en movimiento: ${summary.year}`, url: url.href};
    try {
      if (navigator.share) await navigator.share(shareData);
      else showShareLink(url.href);
    } catch (error) {
      if (error.name !== 'AbortError') showToast('No se pudo compartir el enlace.');
    }
  }

  yearSelect.addEventListener('change', render);
  importInput.addEventListener('change', async () => {
    const [file] = importInput.files || [];
    if (!file) return;
    try { await loadActivities(file); } catch (error) { showToast(error.message || 'No pude leer ese archivo.'); }
    importInput.value = '';
  });
  musicButton.addEventListener('click', toggleMusic);
  document.getElementById('start-button').addEventListener('click', () => document.getElementById('tiempo').scrollIntoView({behavior: 'smooth'}));
  document.getElementById('download-story').addEventListener('click', downloadStory);
  document.getElementById('share-wrapped').addEventListener('click', shareWrapped);
  document.getElementById('copy-share-link').addEventListener('click', copyShareLink);
  document.getElementById('close-share-link').addEventListener('click', () => document.getElementById('share-link-dialog').close());
  window.addEventListener('resize', () => drawMap(selectedSummary(Number(yearSelect.value) || getCurrentYear()).mapPoints));
  deck.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    let next = activeChapter + step;
    while (chapters[next]?.hidden) next += step;
    chapters[next]?.scrollIntoView({behavior: 'smooth'});
  });
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (visible) updateActiveChapter(chapters.indexOf(visible.target));
  }, {root: deck, threshold: [0.35, 0.55, 0.75]});
  chapters.forEach((chapter) => observer.observe(chapter));
  buildChapterNavigation();
  sharedWrapped = readSharePayload();
  hasImported = Boolean(sharedWrapped);
  populateYears(sharedWrapped?.year || getCurrentYear());
  render();
})();