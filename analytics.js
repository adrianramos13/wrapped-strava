(() => {
  const SPORT_NAMES = {
    run: 'Carrera',
    trailrun: 'Trail',
    virtualrun: 'Carrera virtual',
    bike: 'Bici',
    swim: 'Natación',
    walk: 'Caminata',
    hike: 'Senderismo',
    weighttraining: 'Fuerza',
    workout: 'Entrenamiento',
    crossfit: 'Crossfit',
    highintensityintervaltraining: 'HIIT',
    yoga: 'Yoga',
    snowboard: 'Snowboard',
    other: 'Otro',
  };

  const HEADER_ALIASES = {
    id: ['activity id', 'id de actividad', 'id'],
    date: ['activity date', 'fecha de la actividad', 'fecha de actividad', 'start date local', 'start date', 'date', 'fecha', 'start_time'],
    name: ['activity name', 'nombre de la actividad', 'name', 'nombre'],
    sport: ['activity type', 'tipo de actividad', 'sport type', 'tipo de deporte', 'type', 'sport', 'deporte'],
    elapsed: ['elapsed time', 'tiempo transcurrido', 'tiempo total'],
    moving: ['moving time', 'tiempo en movimiento', 'tiempo de movimiento', 'moving_time', 'active time'],
    distance: ['distance', 'distancia', 'distance meters'],
    elevation: ['elevation gain', 'ganancia de elevacion', 'desnivel positivo', 'desnivel total', 'desnivel', 'total elevation gain', 'total_elevation_gain'],
    calories: ['calories', 'calorias'],
    relativeEffort: ['relative effort', 'esfuerzo relativo', 'suffer score', 'suffer_score'],
    steps: ['total steps', 'total de pasos'],
    averageHr: ['average heart rate', 'frecuencia cardiaca media', 'frecuencia cardiaca promedio', 'fc media', 'pulso medio', 'average_heartrate', 'average hr'],
    maxHr: ['max heart rate', 'frecuencia cardiaca maxima', 'fc maxima', 'pulso maximo', 'max_heartrate', 'max hr'],
    country: ['location country', 'pais de ubicacion', 'pais', 'country'],
    latitude: ['start latitude', 'latitud de inicio', 'start_latitude'],
    longitude: ['start longitude', 'longitud de inicio', 'start_longitude'],
  };

  const getCurrentYear = (date = new Date()) => date.getFullYear();
  const normalizedHeader = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  const numberOrNull = (value) => {
    if (value == null || value === '') return null;
    const number = Number(String(value).replace(',', '.'));
    return Number.isFinite(number) ? number : null;
  };

  function parseActivitiesCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    const source = String(text).replace(/^\uFEFF/, '');

    for (let index = 0; index < source.length; index += 1) {
      const character = source[index];
      if (quoted) {
        if (character === '"' && source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else if (character === '"') quoted = false;
        else field += character;
      } else if (character === '"') quoted = true;
      else if (character === ',') {
        row.push(field);
        field = '';
      } else if (character === '\n' || character === '\r') {
        if (character === '\r' && source[index + 1] === '\n') index += 1;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else field += character;
    }
    if (field || row.length) {
      row.push(field);
      rows.push(row);
    }

    const [headers, ...records] = rows;
    if (!headers) return [];
    const keys = headers.map(normalizedHeader);
    return records.filter((record) => record.some((value) => value !== '')).map((record) =>
      Object.fromEntries(keys.map((key, index) => [key, record[index] || ''])));
  }

  function fieldValue(record, key) {
    const headers = HEADER_ALIASES[key];
    for (const header of headers) {
      const normalized = normalizedHeader(header);
      const property = Object.keys(record).find((candidate) => normalizedHeader(candidate) === normalized);
      const value = property == null ? null : record[property];
      if (value != null && value !== '') return value;
    }
    return null;
  }

  function parseDate(value) {
    if (!value) return null;
    const source = String(value).trim().replace(/\s+(?:UTC|GMT)$/i, '');
    const dateFirst = source.match(/^(\d{1,2})\s+([\p{L}.]+)\s+(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})\s*([AP]\.?M\.?)?$/iu);
    const monthFirst = source.match(/^([\p{L}.]+)\s+(\d{1,2}),\s*(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})\s*([AP]\.?M\.?)?$/iu);
    const match = dateFirst || monthFirst;
    if (!match) {
      const date = new Date(source);
      return Number.isNaN(date.getTime()) ? null : date;
    }
    const monthName = normalizedHeader(dateFirst ? match[2] : match[1]).replace(/\./g, '').slice(0, 3);
    const months = {jan: 0, ene: 0, feb: 1, mar: 2, abr: 3, apr: 3, may: 4, jun: 5, jul: 6, ago: 7, aug: 7, sep: 8, oct: 9, nov: 10, dic: 11, dec: 11};
    const month = months[monthName];
    if (month == null) return null;
    const day = Number(dateFirst ? match[1] : match[2]);
    let hour = Number(match[4]);
    const meridiem = (match[7] || '').toLowerCase();
    if (meridiem.includes('p') && hour < 12) hour += 12;
    if (meridiem.includes('a') && hour === 12) hour = 0;
    // Strava's CSV export writes activity dates in UTC (checked against the GPX <time> of the same activity).
    return new Date(Date.UTC(Number(match[3]), month, day, hour, Number(match[5]), Number(match[6])));
  }

  function sportKey(value) {
    const key = normalizedHeader(value || 'other').replace(/[\s_-]+/g, '');
    if (/run|carrera/.test(key)) return key.includes('trail') ? 'trailrun' : 'run';
    if (/ride|bike|bici|cycling|ciclismo/.test(key)) {
      return 'bike';
    }
    if (/swim|natacion/.test(key)) return 'swim';
    if (/walk|caminata/.test(key)) return 'walk';
    if (/hike|senderismo/.test(key)) return 'hike';
    if (/weighttraining|strength|fuerza|pesas/.test(key)) return 'weighttraining';
    if (key === 'entrenamiento') return 'workout';
    if (/crossfit/.test(key)) return 'crossfit';
    if (/hiit|highintensity/.test(key)) return 'highintensityintervaltraining';
    if (/yoga/.test(key)) return 'yoga';
    return SPORT_NAMES[key] ? key : 'other';
  }

  function coordinatePair(value) {
    if (Array.isArray(value) && value.length >= 2) {
      const coordinates = value.slice(0, 2).map(numberOrNull);
      return coordinates.every((part) => part != null) ? coordinates : null;
    }
    if (typeof value === 'string') {
      const coordinates = value.replace(/[\[\]()]/g, '').split(/[;,\s]+/).map(numberOrNull);
      return coordinates.length >= 2 && coordinates.slice(0, 2).every((part) => part != null) ? coordinates.slice(0, 2) : null;
    }
    return null;
  }

  function normalizeActivity(record, index) {
    const date = parseDate(fieldValue(record, 'date'));
    if (!date) return null;
    const start = coordinatePair(record.start_latlng || record.startLatLng)
      || (() => {
        const latitude = numberOrNull(fieldValue(record, 'latitude'));
        const longitude = numberOrNull(fieldValue(record, 'longitude'));
        return latitude == null || longitude == null ? null : [latitude, longitude];
      })();

    return {
      id: String(fieldValue(record, 'id') || record.id || index),
      date,
      name: String(fieldValue(record, 'name') || record.name || '').trim(),
      sport: sportKey(fieldValue(record, 'sport') || record.sport_type || record.type || record.sport),
      movingSeconds: numberOrNull(fieldValue(record, 'moving') ?? record.moving_time ?? record.active_time),
      elapsedSeconds: numberOrNull(fieldValue(record, 'elapsed') ?? record.elapsed_time),
      distanceMeters: numberOrNull(fieldValue(record, 'distance') ?? record.distance),
      elevationMeters: numberOrNull(fieldValue(record, 'elevation') ?? record.total_elevation_gain),
      averageHr: numberOrNull(fieldValue(record, 'averageHr') ?? record.average_heartrate),
      maxHr: numberOrNull(fieldValue(record, 'maxHr') ?? record.max_heartrate),
      calories: numberOrNull(fieldValue(record, 'calories')),
      relativeEffort: numberOrNull(fieldValue(record, 'relativeEffort')),
      steps: numberOrNull(fieldValue(record, 'steps')),
      country: String(fieldValue(record, 'country') || record.location_country || record.country || '').trim() || null,
      start,
    };
  }

  function normalizeActivities(records) {
    return (Array.isArray(records) ? records : []).map(normalizeActivity).filter(Boolean);
  }

  const DAY_MS = 86400000;
  const TIME_OF_DAY = ['night', 'morning', 'afternoon', 'evening'];
  const sumOf = (items, key) => items.reduce((total, item) => total + (item[key] || 0), 0);
  const indexOfMax = (counts) => (counts.some(Boolean) ? counts.indexOf(Math.max(...counts)) : null);
  const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const startOfWeek = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - (date.getDay() + 6) % 7).getTime();

  function summarizeStreak(selected) {
    const days = [...new Set(selected.map((activity) => startOfDay(activity.date)))].sort((a, b) => a - b);
    let longestStreakDays = 0;
    let current = 0;
    days.forEach((day, index) => {
      // Math.round absorbs the 23 h / 25 h days around DST changes.
      current = index > 0 && Math.round((day - days[index - 1]) / DAY_MS) === 1 ? current + 1 : 1;
      longestStreakDays = Math.max(longestStreakDays, current);
    });
    return {activeDays: days.length, longestStreakDays};
  }

  function summarizeHabits(selected) {
    const byWeekday = Array(7).fill(0); // Monday first
    const byMonth = Array(12).fill(0);
    const byTimeOfDay = Array(TIME_OF_DAY.length).fill(0); // 6-hour bands starting at midnight
    selected.forEach(({date}) => {
      byWeekday[(date.getDay() + 6) % 7] += 1;
      byMonth[date.getMonth()] += 1;
      byTimeOfDay[Math.floor(date.getHours() / 6)] += 1;
    });
    const favoriteBand = indexOfMax(byTimeOfDay);
    return {
      byWeekday,
      favoriteWeekday: indexOfMax(byWeekday),
      byMonth,
      busiestMonth: indexOfMax(byMonth),
      byTimeOfDay: Object.fromEntries(TIME_OF_DAY.map((band, index) => [band, byTimeOfDay[index]])),
      favoriteTimeOfDay: favoriteBand == null ? null : TIME_OF_DAY[favoriteBand],
      ...summarizeStreak(selected),
    };
  }

  function summarizeEffort(selected) {
    const withEffort = selected.filter((activity) => activity.relativeEffort > 0);
    const weeks = new Map();
    withEffort.forEach((activity) => {
      const week = startOfWeek(activity.date);
      weeks.set(week, (weeks.get(week) || 0) + activity.relativeEffort);
    });
    const busiest = [...weeks].reduce((best, week) => (!best || week[1] > best[1] ? week : best), null);
    return {
      hardestEffort: withEffort.reduce((best, activity) => (!best || activity.relativeEffort > best.relativeEffort ? activity : best), null),
      busiestWeek: busiest ? {start: new Date(busiest[0]), relativeEffort: busiest[1]} : null,
    };
  }

  function summarizeYear(activities, year) {
    const selected = activities.filter((activity) => activity.date.getFullYear() === year);
    const previous = activities.filter((activity) => activity.date.getFullYear() === year - 1);
    const sportKeys = new Set([...selected, ...previous].map((activity) => activity.sport));
    const bySport = {};

    sportKeys.forEach((sport) => {
      const currentActivities = selected.filter((activity) => activity.sport === sport);
      const previousDistance = previous.filter((activity) => activity.sport === sport)
        .reduce((total, activity) => total + (activity.distanceMeters || 0), 0);
      const distance = currentActivities.reduce((total, activity) => total + (activity.distanceMeters || 0), 0);
      bySport[sport] = {
        name: SPORT_NAMES[sport] || 'Otro',
        activityCount: currentActivities.length,
        movingSeconds: currentActivities.reduce((total, activity) => total + (activity.movingSeconds || 0), 0),
        distanceKm: distance / 1000,
        previousDistanceKm: previous.filter((activity) => activity.sport === sport).length ? previousDistance / 1000 : null,
        distanceChangeKm: previous.filter((activity) => activity.sport === sport).length ? (distance - previousDistance) / 1000 : null,
      };
    });

    const heartRateActivities = selected.filter((activity) => activity.averageHr != null);
    const countries = new Map();
    selected.forEach((activity) => {
      if (activity.country) countries.set(activity.country, (countries.get(activity.country) || 0) + 1);
    });

    const longestDistance = selected.filter((activity) => activity.distanceMeters > 0)
      .reduce((best, activity) => !best || activity.distanceMeters > best.distanceMeters ? activity : best, null);
    const highestElevation = selected.filter((activity) => activity.elevationMeters > 0)
      .reduce((best, activity) => !best || activity.elevationMeters > best.elevationMeters ? activity : best, null);
    const effort = summarizeEffort(selected);
    const fastestRun = selected.filter((activity) => ['run', 'trailrun'].includes(activity.sport)
      && activity.distanceMeters > 0 && activity.movingSeconds > 0)
      .reduce((best, activity) => !best || activity.movingSeconds / activity.distanceMeters < best.movingSeconds / best.distanceMeters ? activity : best, null);

    return {
      year,
      activityCount: selected.length,
      totalMovingSeconds: selected.reduce((total, activity) => total + (activity.movingSeconds || 0), 0),
      totalDistanceMeters: selected.reduce((total, activity) => total + (activity.distanceMeters || 0), 0),
      totalElevationMeters: selected.reduce((total, activity) => total + (activity.elevationMeters || 0), 0),
      bySport,
      averageHeartRate: heartRateActivities.length
        ? heartRateActivities.reduce((total, activity) => total + activity.averageHr, 0) / heartRateActivities.length
        : null,
      maxHeartRate: selected.reduce((max, activity) => activity.maxHr == null ? max : Math.max(max, activity.maxHr), null),
      heartRateActivityCount: heartRateActivities.length,
      countries: [...countries.entries()].map(([name, count]) => ({name, count})).sort((a, b) => b.count - a.count),
      mapPoints: selected.filter((activity) => activity.start).map((activity) => ({
        latitude: activity.start[0],
        longitude: activity.start[1],
        country: activity.country,
      })),
      records: {longestDistance, highestElevation, fastestRun, hardestEffort: effort.hardestEffort},
      hasPreviousYear: previous.length > 0,
      habits: summarizeHabits(selected),
      busiestWeek: effort.busiestWeek,
      totalCalories: sumOf(selected, 'calories'),
      calorieActivityCount: selected.filter((activity) => activity.calories > 0).length,
      totalSteps: sumOf(selected, 'steps'),
      stepActivityCount: selected.filter((activity) => activity.steps > 0).length,
    };
  }

  const api = {getCurrentYear, parseActivitiesCsv, normalizeActivities, summarizeYear, SPORT_NAMES, TIME_OF_DAY};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.WrappedAnalytics = api;
})();