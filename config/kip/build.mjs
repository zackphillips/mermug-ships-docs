// Builds KIP dashboards for Mermug (KIP 4.8+, config version 12).
//   node config/kip/build.mjs                       writes config/kip/mermug-kip.json (a complete KIP config)
//   node config/kip/build.mjs --merge KipConfig.json  writes config/kip/merged-kip.json: your downloaded config,
//                                            its settings and dashboards kept, with these added
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TZ = 'America/Los_Angeles';
const here = name => fileURLToPath(new URL(name, import.meta.url));

// Stable ids: rebuilding updates the same widgets, so chart history and --merge keep working.
const uid = key => {
  const h = createHash('sha1').update('mermug-kip/' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

// Units: [KIP display unit, Signal K base unit]
const U = {
  kn: ['knots', 'm/s'], deg: ['deg', 'rad'], ft: ['feet', 'm'], nm: ['nm', 'm'], F: ['fahrenheit', 'K'],
  pct: ['percent', 'ratio'], V: ['V', 'V'], A: ['A', 'A'], W: ['W', 'W'], Ah: ['Ah', 'C'], h: ['Hours', 's'],
  dur: ['D HH:MM:SS', 's'], rpm: ['rpm', 'Hz'], Hz: ['Hz', 'Hz'], gal: ['gallon', 'm3'], none: ['unitless', null],
  kWh: ['kWh', 'J'],
};
const path = (p, unit, sampleTime = 1000) => ({
  description: 'Numeric Data', path: 'self.' + p, source: 'default', pathType: 'number', isPathConfigurable: true,
  convertUnitTo: U[unit][0], showPathSkUnitsFilter: true, pathSkUnitsFilter: U[unit][1], sampleTime,
  suppressBootstrapNull: true,
});

// Sailing data that stops updating must blank, not freeze on the last good number.
// KIP shows "--" at dataTimeout plus its fixed 5 s retry, so 5 here blanks about 10 s after the last update.
const live = { enableTimeout: true, dataTimeout: 5 };

const w = (type, x, y, width, h, config = {}) => ({ type, x, y, w: width, h, config });
const num = (x, y, wd, h, displayName, p, unit, o = {}) => w('widget-numeric', x, y, wd, h, {
  displayName, filterSelfPaths: true, numDecimal: 1, color: 'contrast', ignoreZones: false,
  showMin: false, showMax: false, showMiniChart: false, enableTimeout: false, dataTimeout: 5,
  ...o, paths: { numericPath: path(p, unit, o.sampleTime) },
});
const text = (x, y, wd, h, displayName, p, color = 'contrast') => w('widget-text', x, y, wd, h, {
  displayName, filterSelfPaths: true, color, enableTimeout: false, dataTimeout: 5,
  paths: { stringPath: { description: 'String Data', path: 'self.' + p, source: 'default', pathType: 'string', isPathConfigurable: true, sampleTime: 1000 } },
});
const time = (x, y, wd, h, displayName, p, dateFormat = 'HH:mm', color = 'contrast', o = {}) => w('widget-datetime', x, y, wd, h, {
  displayName, filterSelfPaths: true, dateFormat, dateTimezone: TZ, color, enableTimeout: false, dataTimeout: 5, ...o,
  paths: { gaugePath: { description: 'Date / Time', path: 'self.' + p, source: 'default', pathType: 'Date', isPathConfigurable: true, sampleTime: 1000 } },
});
const tank = (x, y, wd, h, displayName, p, color) => w('widget-gauge-ng-linear', x, y, wd, h, {
  displayName, filterSelfPaths: true, color, ignoreZones: false, numInt: 1, numDecimal: 0,
  displayScale: { lower: 0, upper: 100, type: 'linear' },
  gauge: { type: 'ngLinear', subType: 'vertical', highlightsWidth: 5, enableTicks: true, enableNeedle: false },
  enableTimeout: false, dataTimeout: 5, paths: { gaugePath: path(p, 'pct') },
});
const chart = (x, y, wd, h, displayName, p, unit, timeScale, period, o = {}) => w('widget-data-chart', x, y, wd, h, {
  displayName, filterSelfPaths: true, datachartPath: 'self.' + p, datachartSource: 'default', convertUnitTo: U[unit][0],
  timeScale, period, numDecimal: 1, color: 'contrast', datasetAverageArray: 'sma', showAverageData: true,
  showDatasetAverageValueLine: true, showLabel: true, showTimeScale: true, showYScale: true, ...o,
});
// KIP parks the waypoint marker on north when there is no destination, so it is on only where
// the bearing tile next to it reads "--" and gives that away.
const windsteer = (x, y, wd, h, waypointEnable = false) => w('widget-wind-steer', x, y, wd, h, {
  filterSelfPaths: true, compassModeEnabled: true, windSectorEnable: true, windSectorWindowSeconds: 30,
  // KIP draws these lines around the apparent wind, so this is an apparent angle: the polar's best
  // upwind VMG (42 to 50 deg true) works out to 28 to 32 deg apparent in 6 to 12 kn true.
  laylineEnable: true, laylineAngle: 30, waypointEnable, courseOverGroundEnable: true, driftEnable: true,
  awsEnable: true, twsEnable: true, twaEnable: true, sailSetupEnable: false, ...live,
});
const states = (x, y, wd, h, displayName, items) => w('widget-zones-state-panel', x, y, wd, h, {
  displayName, showLabel: true, filterSelfPaths: true, color: 'contrast', zonesOnlyPaths: true, putEnable: false,
  enableTimeout: false, dataTimeout: 5,
  paths: items.map(([label, p]) => ({
    description: label, path: 'self.' + p, source: 'default', pathType: 'number', isPathConfigurable: true,
    zonesOnlyPaths: true, sampleTime: 1000, pathID: uid('zone/' + p),
  })),
  multiChildCtrls: items.map(([ctrlLabel, p]) => ({
    ctrlLabel, type: '4', pathID: uid('zone/' + p), color: 'contrast', isNumeric: true, value: null,
  })),
});

const HOUSE = 'electrical.batteries.house';
const SOLAR = 'electrical.solar.bimini';
const PUCK = { propane: 'sensors.propane_b_CD_A5_8E_1A_0E_FC', black: 'sensors.blackwater_stern_D3_8C_0D_58_BA_27', fuel: 'sensors.fuel_reserve_D3_D4_D2_7D_A9_EC' };

// Destination data comes from Signal K's Course Provider and reads "--" with no active waypoint.
const WPT = 'navigation.course.calcValues';
const clock = (x, y, wd, h) => time(x, y, wd, h, 'Time', 'navigation.datetime', 'HH:mm', 'contrast', live);
const btw = (x, y, wd, h) => num(x, y, wd, h, 'Bearing to WP T', WPT + '.bearingTrue', 'deg', { ...live, numDecimal: 0, color: 'purple' });
const dtw = (x, y, wd, h) => num(x, y, wd, h, 'Distance to WP', WPT + '.distance', 'nm', { ...live, numDecimal: 2, color: 'purple' });

// Deck pages leave out what the Garmins already show: STW, SOG, TWD, TWS, AWA and AWS as numbers.
const pages = [
  { key: 'helm', name: 'Helm', icon: 'dashboard-map', widgets: [
    w('widget-freeboardsk', 0, 0, 16, 24),
    num(16, 0, 8, 5, 'Below keel', 'environment.depth.belowKeel', 'ft', { ...live, sampleTime: 500, showMiniChart: true, inverseYAxis: true, yScaleMin: 0, yScaleMax: 60, color: 'yellow' }),
    windsteer(16, 5, 8, 11, true),
    num(16, 16, 4, 4, 'COG T', 'navigation.courseOverGroundTrue', 'deg', { ...live, numDecimal: 0 }),
    clock(20, 16, 4, 4),
    btw(16, 20, 4, 4),
    dtw(20, 20, 4, 4),
  ] },

  { key: 'start', name: 'Start', icon: 'dashboard-activity-chart', widgets: [
    w('widget-racer-timer', 0, 0, 12, 12, { displayName: 'TTS', playBeeps: true, filterSelfPaths: true, color: 'contrast' }),
    w('widget-racer-line', 0, 12, 12, 12, { displayName: 'DTS', playBeeps: true, filterSelfPaths: true, convertUnitTo: 'm', numDecimal: 0, color: 'contrast' }),
    windsteer(12, 0, 12, 18),
    clock(12, 18, 6, 6),
    num(18, 18, 6, 6, 'Current', 'environment.current.drift', 'kn', live),
  ] },

  // Read from the helm, 12 ft from the dodger: the rose at full height plus three big tiles.
  { key: 'race', name: 'Race', icon: 'dashboard-beating-starboard', widgets: [
    windsteer(0, 0, 14, 24),
    num(14, 0, 10, 8, '% polar', 'performance.polarSpeedRatio', 'pct', { ...live, numDecimal: 0, color: 'green' }),
    num(14, 8, 10, 8, 'TWA', 'environment.wind.angleTrueWater', 'deg', { ...live, numDecimal: 0, color: 'yellow' }),
    clock(14, 16, 10, 8),
  ] },

  { key: 'racedata', name: 'Race data', icon: 'dashboard-digital-meter', widgets: [
    num(0, 0, 8, 8, '% polar', 'performance.polarSpeedRatio', 'pct', { ...live, numDecimal: 0, color: 'green' }),
    num(8, 0, 8, 8, 'Polar speed', 'performance.polarSpeed', 'kn', { ...live, color: 'green' }),
    num(16, 0, 8, 8, 'VMG', 'performance.velocityMadeGood', 'kn', live),
    num(0, 8, 8, 8, 'TWA', 'environment.wind.angleTrueWater', 'deg', { ...live, numDecimal: 0, color: 'yellow' }),
    num(8, 8, 8, 8, 'Target TWA', 'performance.targetAngle', 'deg', { ...live, numDecimal: 0, color: 'green' }),
    num(16, 8, 8, 8, 'Heel', 'navigation.attitude.roll', 'deg', { ...live, numDecimal: 0, color: 'orange' }),
    btw(0, 16, 8, 8),
    dtw(8, 16, 8, 8),
    clock(16, 16, 8, 8),
  ] },

  { key: 'waypoint', name: 'Waypoint', icon: 'dashboard-pin', widgets: [
    windsteer(0, 0, 14, 24, true),
    btw(14, 0, 10, 8),
    dtw(14, 8, 10, 8),
    num(14, 16, 5, 4, 'VMG to WP', WPT + '.velocityMadeGood', 'kn', { ...live, color: 'purple' }),
    num(19, 16, 5, 4, 'Cross track', WPT + '.crossTrackError', 'ft', { ...live, numDecimal: 0, color: 'purple' }),
    time(14, 20, 5, 4, 'ETA', WPT + '.estimatedTimeOfArrival', 'HH:mm', 'purple', live),
    clock(19, 20, 5, 4),
  ] },

  { key: 'wind', name: 'Wind', icon: 'dashboard-chart', widgets: [
    w('widget-windtrends-chart', 0, 0, 15, 24, { filterSelfPaths: true, color: 'contrast', timeScale: 'Last 30 Minutes' }),
    windsteer(15, 0, 9, 13),
    chart(15, 13, 9, 7, 'TWS, 3 h', 'environment.wind.speedTrue', 'kn', 'hour', 3, { color: 'blue', startScaleAtZero: true, showDatasetMaximumValueLine: true }),
    num(15, 20, 5, 4, 'TWA', 'environment.wind.angleTrueWater', 'deg', { ...live, numDecimal: 0, color: 'yellow' }),
    clock(20, 20, 4, 4),
  ] },

  // Pixel 4a, landscape: 851 x 393 CSS px. KIP never reflows its grid, so this page is built for that shape.
  // Fuel*: the main sender only reads true with the engine key off.
  { key: 'cabin', name: 'Cabin', icon: 'dashboard-diesel-pump', widgets: [
    tank(0, 0, 3, 15, 'Fuel*', 'tanks.fuel.0.currentLevel', 'orange'),
    tank(3, 0, 3, 15, 'Reserve', 'tanks.fuel.reserve.currentLevel', 'orange'),
    tank(6, 0, 3, 15, 'Water aft', 'tanks.freshWater.0.currentLevel', 'blue'),
    tank(9, 0, 3, 15, 'Water fwd', 'tanks.freshWater.1.currentLevel', 'blue'),
    tank(12, 0, 3, 15, 'Black', 'tanks.blackwater.stern.currentLevel', 'purple'),
    tank(15, 0, 3, 15, 'Bilge', 'tanks.liveWell.0.currentLevel', 'pink'),
    tank(18, 0, 3, 15, 'Prop A', 'tanks.propane.a.currentLevel', 'green'),
    tank(21, 0, 3, 15, 'Prop B', 'tanks.propane.b.currentLevel', 'green'),
    num(0, 15, 6, 9, 'House battery', HOUSE + '.capacity.stateOfCharge', 'pct', { numDecimal: 0 }),
    num(6, 15, 6, 9, 'House current', HOUSE + '.current', 'A'),
    num(12, 15, 6, 9, 'Fridge', 'environment.inside.refridgerator.temperature', 'F', { numDecimal: 0, color: 'blue' }),
    num(18, 15, 6, 9, 'Freezer', 'environment.inside.freezer.temperature', 'F', { numDecimal: 0, color: 'blue' }),
  ] },

  { key: 'power', name: 'Power', icon: 'dashboard-car-battery', widgets: [
    w('widget-bms', 0, 0, 8, 7, { color: 'contrast', ignoreZones: false }),
    w('widget-solar-charger', 0, 7, 8, 11, { color: 'yellow', ignoreZones: false }),
    chart(8, 0, 16, 9, 'House current, 12 h', HOUSE + '.current', 'A', 'hour', 12, { color: 'orange', yScaleSuggestedMin: -10, yScaleSuggestedMax: 10 }),
    chart(8, 9, 16, 9, 'House voltage, 12 h', HOUSE + '.voltage', 'V', 'hour', 12, { numDecimal: 2, yScaleSuggestedMin: 12, yScaleSuggestedMax: 14.5 }),
    num(0, 18, 5, 6, 'House volts', HOUSE + '.voltage', 'V', { numDecimal: 2 }),
    num(5, 18, 5, 6, 'Used since full', HOUSE + '.capacity.dischargeSinceFull', 'Ah'),
    num(10, 18, 5, 6, 'Hours left', HOUSE + '.capacity.timeRemaining', 'h', { numDecimal: 0 }),
    num(15, 18, 5, 6, 'Battery power', HOUSE + '.power', 'W', { numDecimal: 0 }),
    num(20, 18, 4, 6, 'Solar today', SOLAR + '.yieldToday', 'kWh', { numDecimal: 2, color: 'yellow' }),
  ] },

  { key: 'anchor', name: 'Anchor', icon: 'dashboard-anchor', widgets: [
    w('widget-anchor-alarm', 0, 0, 12, 24),
    num(12, 0, 6, 6, 'Below keel', 'environment.depth.belowKeel', 'ft', { ...live, showMin: true, color: 'yellow' }),
    num(18, 0, 6, 6, 'Total depth', 'environment.depth.belowSurface', 'ft', live),
    num(12, 6, 4, 5, 'Tide now', 'environment.tide.heightNow', 'ft', { color: 'blue' }),
    num(16, 6, 4, 5, 'Next low', 'environment.tide.heightLow', 'ft', { color: 'blue' }),
    num(20, 6, 4, 5, 'Next high', 'environment.tide.heightHigh', 'ft', { color: 'blue' }),
    chart(12, 11, 12, 7, 'Apparent wind, 12 h', 'environment.wind.speedApparent', 'kn', 'hour', 12, { startScaleAtZero: true, showDatasetMaximumValueLine: true }),
    num(12, 18, 4, 6, 'AWS', 'environment.wind.speedApparent', 'kn', { ...live, showMax: true }),
    num(16, 18, 4, 6, 'Heading T', 'navigation.headingTrue', 'deg', { ...live, numDecimal: 0 }),
    num(20, 18, 4, 6, 'House battery', HOUSE + '.capacity.stateOfCharge', 'pct', { numDecimal: 0 }),
  ] },

  { key: 'info', name: 'Info', icon: 'dashboard-weather', widgets: [
    time(0, 0, 8, 8, 'Local time', 'navigation.datetime', 'HH:mm'),
    time(8, 0, 8, 8, 'Date', 'navigation.datetime', 'EEE MMM d'),
    w('widget-position', 16, 0, 8, 8, { displayName: 'Position', color: 'contrast' }),
    num(0, 8, 4, 5, 'Tide now', 'environment.tide.heightNow', 'ft', { color: 'blue' }),
    text(4, 8, 4, 5, 'Tide', 'environment.tide.state', 'blue'),
    time(8, 8, 4, 5, 'High at', 'environment.tide.timeHigh', 'HH:mm', 'blue'),
    num(12, 8, 4, 5, 'High', 'environment.tide.heightHigh', 'ft', { color: 'blue' }),
    time(16, 8, 4, 5, 'Low at', 'environment.tide.timeLow', 'HH:mm', 'blue'),
    num(20, 8, 4, 5, 'Low', 'environment.tide.heightLow', 'ft', { color: 'blue' }),
    time(0, 13, 6, 5, 'Next sunrise', 'environment.sunlight.times.nextSunrise', 'HH:mm', 'yellow'),
    time(6, 13, 6, 5, 'Next sunset', 'environment.sunlight.times.nextSunset', 'HH:mm', 'yellow'),
    text(12, 13, 6, 5, 'Moon', 'environment.moon.phaseName', 'grey'),
    num(18, 13, 6, 5, 'Moon lit', 'environment.moon.fraction', 'pct', { numDecimal: 0, color: 'grey' }),
    num(0, 18, 4, 6, 'Outside', 'environment.outside.temperature', 'F', { numDecimal: 0 }),
    num(4, 18, 4, 6, 'Water', 'environment.water.temperature', 'F', { numDecimal: 0, color: 'blue' }),
    num(8, 18, 4, 6, 'Trip', 'navigation.trip.log', 'nm'),
    num(12, 18, 4, 6, 'Log', 'navigation.log', 'nm', { numDecimal: 0 }),
    text(16, 18, 4, 6, 'State', 'navigation.state', 'green'),
    text(20, 18, 4, 6, 'Tide station', 'environment.tide.stationName', 'blue'),
  ] },

  { key: 'diag', name: 'Diagnostics', icon: 'dashboard-switchboard', widgets: [
    states(0, 0, 7, 24, 'Alarm zones', [
      ['House battery', HOUSE + '.capacity.stateOfCharge'],
      ['Main fuel', 'tanks.fuel.0.currentVolume'],
      ['Bilge', 'tanks.liveWell.0.currentLevel'],
      ['Propane B', 'tanks.propane.b.currentLevel'],
      ['Fridge', 'environment.inside.refridgerator.temperature'],
      ['Freezer', 'environment.inside.freezer.temperature'],
      ['Cabin', 'environment.inside.temperature'],
      ['Pi SD card', 'environment.rpi.sd.utilisation'],
    ]),
    // Raw tank capacity: 40 gal when @signalk/calibration is working, about 57 million when it isn't.
    num(7, 0, 5, 6, 'Fuel cap (40)', 'tanks.fuel.0.capacity', 'gal', { numDecimal: 0, color: 'orange' }),
    num(12, 0, 4, 6, 'N2K rate', 'providers.can0.deltaRate', 'Hz', { numDecimal: 0 }),
    num(16, 0, 4, 6, 'GPS puck rate', 'providers.gpspuck.deltaRate', 'Hz', { numDecimal: 0 }),
    num(20, 0, 4, 6, 'Internet ms', 'internet.ping.latency', 'none', { numDecimal: 0 }),
    num(7, 6, 5, 6, 'Pi CPU temp', 'environment.rpi.cpu.temperature', 'F', { numDecimal: 0 }),
    num(12, 6, 4, 6, 'Pi CPU', 'environment.rpi.cpu.utilisation', 'pct', { numDecimal: 0 }),
    num(16, 6, 4, 6, 'Pi memory', 'environment.rpi.memory.utilisation', 'pct', { numDecimal: 0 }),
    num(20, 6, 4, 6, 'Pi SD used', 'environment.rpi.sd.utilisation', 'pct', { numDecimal: 0 }),
    num(7, 12, 5, 6, 'Satellites', 'navigation.gnss.satellites', 'none', { numDecimal: 0, color: 'green' }),
    num(12, 12, 4, 6, 'HDOP', 'navigation.gnss.horizontalDilution', 'none', { color: 'green' }),
    text(16, 12, 8, 6, 'GPS fix', 'navigation.gnss.methodQuality', 'green'),
    num(7, 18, 3, 6, 'Fuel puck', PUCK.fuel + '.battery.strength', 'pct', { numDecimal: 0, color: 'purple' }),
    num(10, 18, 3, 6, 'Black puck', PUCK.black + '.battery.strength', 'pct', { numDecimal: 0, color: 'purple' }),
    num(13, 18, 3, 6, 'Prop B puck', PUCK.propane + '.battery.strength', 'pct', { numDecimal: 0, color: 'purple' }),
    num(16, 18, 4, 6, 'Engine RPM', 'propulsion.port.revolutions', 'rpm', { numDecimal: 0 }),
    num(20, 18, 4, 6, 'Engine hours', 'propulsion.port.runTime', 'h', { numDecimal: 0 }),
  ] },

  // Companion for any phone, portrait: is the boat all right, and what is it doing.
  { key: 'phone', name: 'Phone', icon: 'dashboard-dashboard', widgets: [
    num(0, 0, 12, 4, 'Below keel', 'environment.depth.belowKeel', 'ft', { ...live, color: 'yellow' }),
    num(12, 0, 12, 4, 'SOG', 'navigation.speedOverGround', 'kn', live),
    num(0, 4, 12, 4, 'TWS', 'environment.wind.speedTrue', 'kn', { ...live, showMax: true, color: 'blue' }),
    num(12, 4, 12, 4, 'TWD', 'environment.wind.directionTrue', 'deg', { ...live, numDecimal: 0, color: 'blue' }),
    num(0, 8, 12, 4, 'House battery', HOUSE + '.capacity.stateOfCharge', 'pct', { numDecimal: 0 }),
    num(12, 8, 12, 4, 'House current', HOUSE + '.current', 'A'),
    num(0, 12, 12, 4, 'Bilge', 'tanks.liveWell.0.currentLevel', 'pct', { numDecimal: 0, color: 'pink' }),
    num(12, 12, 12, 4, 'Fuel reserve', 'tanks.fuel.reserve.currentLevel', 'pct', { numDecimal: 0, color: 'orange' }),
    num(0, 16, 12, 4, 'Fridge', 'environment.inside.refridgerator.temperature', 'F', { numDecimal: 0, color: 'blue' }),
    num(12, 16, 12, 4, 'Freezer', 'environment.inside.freezer.temperature', 'F', { numDecimal: 0, color: 'blue' }),
    num(0, 20, 8, 4, 'Tide now', 'environment.tide.heightNow', 'ft', { color: 'blue' }),
    text(8, 20, 8, 4, 'Tide', 'environment.tide.state', 'blue'),
    text(16, 20, 8, 4, 'State', 'navigation.state', 'green'),
  ] },
];

const dashboards = pages.map(({ key, name, icon, widgets }) => ({
  id: uid(key), name, icon, collapseSplitShell: true,
  configuration: widgets.map(({ type, x, y, w: width, h, config }, i) => {
    const id = uid(`${key}/${type}/${config.displayName ?? i}`);
    return { x, y, w: width, h, id, selector: 'widget-host2', input: { widgetProperties: { type, uuid: id, config } } };
  }),
}));

const app = {
  configVersion: 12, autoNightMode: true, redNightMode: true, nightModeBrightness: 0.27, isRemoteControl: false,
  instanceName: '', dataSets: [], splitShellEnabled: false, splitShellSide: 'left', splitShellSwipeDisabled: false, splitShellWidth: 0.5,
  unitDefaults: {
    Unitless: 'unitless', Speed: 'knots', Flow: 'l/h', Temperature: 'fahrenheit', Length: 'feet', Volume: 'gallon', Current: 'A',
    Potential: 'V', Charge: 'Ah', Power: 'W', Energy: 'kWh', Pressure: 'mbar', 'Fuel Distance': 'nm/l', 'Energy Distance': 'nm/kWh',
    Density: 'kg/m3', Time: 'Hours', 'Angular Velocity': 'deg/min', Angle: 'deg', Frequency: 'Hz', Ratio: 'percent', Resistance: 'ohm',
  },
  notificationConfig: {
    disableNotifications: false, menuGrouping: true, security: { disableSecurity: true },
    devices: { disableDevices: false, showNormalState: false, showNominalState: false },
    sound: { disableSound: false, muteNormal: true, muteNominal: true, muteWarn: true, muteAlert: false, muteAlarm: false, muteEmergency: false },
  },
};

const mergeAt = process.argv.indexOf('--merge');
let out = 'mermug-kip.json', config = { app, theme: { themeName: '' }, dashboards };
if (mergeAt > 0) {
  const src = process.argv[mergeAt + 1];
  if (!src) throw new Error('usage: node config/kip/build.mjs --merge KipConfig.json');
  const mine = JSON.parse(readFileSync(src, 'utf8'));
  if (mine.app?.configVersion !== 12 || !Array.isArray(mine.dashboards))
    throw new Error(`${src}: expected a KIP config with configVersion 12, got ${mine.app?.configVersion}. Update KIP, open it once, download again.`);
  const fresh = new Map(pages.map((p, i) => [uid(p.key), dashboards[i]]));
  const list = mine.dashboards.map(d => { const f = fresh.get(d.id); fresh.delete(d.id); return f ?? d; });
  config = { ...mine, dashboards: [...list, ...fresh.values()] };
  out = 'merged-kip.json';
}
writeFileSync(here(out), JSON.stringify(config, null, 1) + '\n');
console.log(`config/kip/${out}`);
config.dashboards.forEach((d, i) => console.log(`  #/dashboard/${i}  ${d.name}  (${d.configuration?.length ?? 0} widgets)`));
