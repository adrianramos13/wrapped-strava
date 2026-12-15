const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getCurrentYear,
  parseActivitiesCsv,
  normalizeActivities,
  summarizeYear,
} = require('../analytics.js');

test('uses the requested calendar year as the default wrapped year', () => {
  assert.equal(getCurrentYear(new Date(2026, 11, 15)), 2026);
});

test('parses quoted CSV fields and maps activity columns', () => {
  const rows = parseActivitiesCsv([
    'Activity Date,Activity Name,Activity Type,Moving Time,Distance,Elevation Gain,Average Heart Rate,Max Heart Rate,Location Country,Start Latitude,Start Longitude',
    '2026-04-03 09:00:00,"Morning, easy run",Run,3600,10000,120,145,176,Spain,40.4,-3.7',
  ].join('\n'));

  const [activity] = normalizeActivities(rows);
  assert.equal(activity.name, 'Morning, easy run');
  assert.equal(activity.sport, 'run');
  assert.equal(activity.distanceMeters, 10000);
  assert.equal(activity.country, 'Spain');
  assert.deepEqual(activity.start, [40.4, -3.7]);
});

test('reads Spanish Strava headers and localized activity dates', () => {
  const rows = parseActivitiesCsv([
    'Id de actividad,Fecha de la actividad,Nombre de la actividad,Tipo de actividad,Tiempo en movimiento,Distancia,Desnivel total,Frecuencia cardíaca media',
    '9001,"4 nov 2026, 20:15:14",Rodaje,Carrera,3600,10000,120,145',
    '9002,"18 abr. 2026, 8:05:06 PM",Paseo,Caminata,1800,3000,25,110',
    '9003,"7 dic 2026, 19:08:00",Pierna,Entrenamiento con pesas,3600,0,0,120',
  ].join('\n'));

  const activities = normalizeActivities(rows);
  assert.equal(activities.length, 3);
  assert.equal(activities[2].date.getMonth(), 11);
  assert.equal(activities[2].date.getUTCHours(), 19);
  assert.equal(activities[0].date.getFullYear(), 2026);
  assert.equal(activities[0].date.getMonth(), 10);
  assert.equal(activities[0].sport, 'run');
  assert.equal(activities[0].movingSeconds, 3600);
  assert.equal(activities[0].distanceMeters, 10000);
  assert.equal(activities[0].averageHr, 145);
  assert.equal(activities[1].date.getMonth(), 3);
  assert.equal(activities[1].sport, 'walk');
});

test('summarizes only the selected year and compares sport distances with the prior year', () => {
  const activities = normalizeActivities([
    {id: 'run-26', start_date_local: '2026-03-01T08:00:00', sport_type: 'Run', distance: 10000, moving_time: 3600,
      total_elevation_gain: 120, average_heartrate: 145, max_heartrate: 176, location_country: 'Spain', start_latlng: [40.4, -3.7]},
    {id: 'ride-26', start_date_local: '2026-04-01T08:00:00', sport_type: 'Ride', distance: 40000, moving_time: 7200,
      total_elevation_gain: 500, average_heartrate: 130, max_heartrate: 165, location_country: 'France', start_latlng: [45.7, 4.8]},
    {id: 'run-25', start_date_local: '2025-03-01T08:00:00', sport_type: 'Run', distance: 6000, moving_time: 2400,
      total_elevation_gain: 40, average_heartrate: 150, max_heartrate: 180, location_country: 'Spain'},
    {id: 'run-27', start_date_local: '2027-01-01T08:00:00', sport_type: 'Run', distance: 30000, moving_time: 5400},
  ]);

  const result = summarizeYear(activities, 2026);
  assert.equal(result.activityCount, 2);
  assert.equal(result.totalMovingSeconds, 10800);
  assert.equal(result.totalDistanceMeters, 50000);
  assert.equal(result.totalElevationMeters, 620);
  assert.equal(result.bySport.run.distanceKm, 10);
  assert.equal(result.bySport.run.previousDistanceKm, 6);
  assert.equal(result.bySport.run.distanceChangeKm, 4);
  assert.equal(result.bySport.bike.distanceKm, 40);
  assert.deepEqual(result.countries.map(({name}) => name).sort(), ['France', 'Spain']);
  assert.equal(result.averageHeartRate, 137.5);
  assert.equal(result.maxHeartRate, 176);
  assert.equal(result.records.longestDistance.distanceMeters, 40000);
});

test('does not infer countries or heart-rate values when the export omits them', () => {
  const activities = normalizeActivities([
    {id: 'walk', start_date_local: '2026-02-02T08:00:00', type: 'Walk', distance: 3000, moving_time: 2400},
  ]);

  const result = summarizeYear(activities, 2026);
  assert.deepEqual(result.countries, []);
  assert.deepEqual(result.mapPoints, []);
  assert.equal(result.averageHeartRate, null);
  assert.equal(result.maxHeartRate, null);
});
test('reads Strava CSV dates as UTC in both Spanish and English exports', () => {
  const [spanish, english] = normalizeActivities(parseActivitiesCsv([
    'Activity Date,Activity Type',
    '"8 mar 2026, 18:46:57",Run',
    '"Mar 8, 2026, 6:46:57 PM",Run',
  ].join('\n')));
  assert.equal(spanish.date.toISOString(), '2026-03-08T18:46:57.000Z');
  assert.equal(english.date.toISOString(), '2026-03-08T18:46:57.000Z');
});

test('maps the real Spanish export columns for elevation, gym sports, calories, effort and steps', () => {
  const activities = normalizeActivities(parseActivitiesCsv([
    'Fecha de la actividad,Tipo de actividad,Desnivel positivo,Calorías,Esfuerzo Relativo,Total de pasos',
    '"2 mar 2026, 10:00:00",Carrera,85.5,640,52,9800',
    '"3 mar 2026, 10:00:00",Entrenamiento con pesas,,310,,',
    '"4 mar 2026, 10:00:00",Entrenamiento,,,,',
    '"5 mar 2026, 10:00:00",Snowboard,,,,',
  ].join('\n')));

  assert.deepEqual(activities.map(({sport}) => sport), ['run', 'weighttraining', 'workout', 'snowboard']);
  const result = summarizeYear(activities, 2026);
  assert.equal(result.totalElevationMeters, 85.5);
  assert.equal(result.totalCalories, 950);
  assert.equal(result.calorieActivityCount, 2);
  assert.equal(result.totalSteps, 9800);
  assert.equal(result.stepActivityCount, 1);
});

test('summarizes training habits: weekday, month, time of day and longest streak', () => {
  const activities = normalizeActivities([
    // Mon 2 Mar, Tue 3 Mar, Wed 4 Mar (streak of 3), then Mon 9 Mar and Sat 4 Apr
    {start_date_local: '2026-03-02T07:00:00', type: 'Run'},
    {start_date_local: '2026-03-02T19:00:00', type: 'Run'},
    {start_date_local: '2026-03-03T07:30:00', type: 'Run'},
    {start_date_local: '2026-03-04T08:00:00', type: 'Run'},
    {start_date_local: '2026-03-09T23:00:00', type: 'Run'},
    {start_date_local: '2026-04-04T13:00:00', type: 'Run'},
  ]);

  const {habits} = summarizeYear(activities, 2026);
  assert.deepEqual(habits.byWeekday, [3, 1, 1, 0, 0, 1, 0]);
  assert.equal(habits.favoriteWeekday, 0);
  assert.equal(habits.byMonth[2], 5);
  assert.equal(habits.busiestMonth, 2);
  assert.deepEqual(habits.byTimeOfDay, {night: 0, morning: 3, afternoon: 1, evening: 2});
  assert.equal(habits.favoriteTimeOfDay, 'morning');
  assert.equal(habits.activeDays, 5);
  assert.equal(habits.longestStreakDays, 3);
});

test('returns empty habits and no effort records for a year without activities', () => {
  const result = summarizeYear([], 2026);
  assert.equal(result.habits.favoriteWeekday, null);
  assert.equal(result.habits.favoriteTimeOfDay, null);
  assert.equal(result.habits.longestStreakDays, 0);
  assert.equal(result.records.hardestEffort, null);
  assert.equal(result.busiestWeek, null);
});

test('finds the hardest activity and the week with the most relative effort', () => {
  const activities = normalizeActivities([
    {id: 'a', start_date_local: '2026-05-04T08:00:00', type: 'Run', suffer_score: 90},
    {id: 'b', start_date_local: '2026-05-11T08:00:00', type: 'Run', suffer_score: 60},
    {id: 'c', start_date_local: '2026-05-17T08:00:00', type: 'Run', suffer_score: 50},
  ]);

  const result = summarizeYear(activities, 2026);
  assert.equal(result.records.hardestEffort.id, 'a');
  assert.equal(result.busiestWeek.relativeEffort, 110);
  assert.equal(result.busiestWeek.start.getDate(), 11);
});
