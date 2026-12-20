import {openStationWorkshop} from './station-workshop.js';
import {needsStationTemplate,stationTemplateReady,templateDraft,applyStationTemplate} from './station-template.js';
import {appendFiberPoint,finishFiberDraft,undoFiberPoint,fiberDraftTarget,beginTrainingFiber,trainingFiberDone,beginFiberRoute,fiberNodes} from './fiber-editor.js';
import {isPrimorye,CONTEXT_BOUNDS,FORBIDDEN_BUILD_CURSOR} from './region-geography.js';
import {FREE_PLAY_FORMATS,FREE_PLAY_STATION_LIMIT} from './free-play.js';
import {accentById,applyAccentTokens} from './theme.js';
import {advanceThermal,thermalOutageIds} from './thermal.js';
import {advanceWeatherDamage,powerOutageIds} from './weather-damage.js';
import {CIVIL_PORTS,buildSeaRoute,shipsAt} from './maritime.js';
import {flightsAt} from './aviation.js';
import {isCellularFormat,syncCellularSites} from './cellular-site.js';
import {rdsDescription} from './broadcast-site.js';
import {tvSoundCarrier} from './tv-audio.js';
import {addAirActivity} from './air-activity.js';
import {signalAudioProfile,SIGNAL_AUDIO_TEXT} from './signal-audio.js';
import { BROADCAST_IDS, broadcastNight, enforceBroadcastPowerLimits, TV_BANDS, selectedTvBand, broadcastFrequencyAllowed } from './broadcast.js';
import { renderBroadcastTools, broadcastFormatCards, beginBroadcastPlacement } from './broadcast-ui.js';
import { initInfrastructure, transportStatus, placeTerminalRow } from './infrastructure.js';
import { openInfrastructure,updateInfrastructureLive } from './infrastructure-ui.js';
import { modulationOptions } from './radio-effects.js';
import {autoSlot,makeSnapshot,validSnapshot,restoreState,readSaves,writeSave} from './saves.js';
import { weatherAt, weatherText, WEATHER_NAMES } from './weather.js';
// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: Copyright (C) 2026 orandzhs
// Signal Engineer: free software under GNU AGPL v3.0 or later; see LICENSE.

// Main game controller: three guided shifts + sandbox, minimal controls outside, real RF inside.
import { createClock, advanceClock, formatClock, clockKey, CLOCK_SPEED_TEXT } from './clock.js';
import { RETRO_STAGES, retroGoalDone, migrateRetro450 } from './retro.js';
import { STREET_TOWNS, REGION_ROAD_TILES, mergeStreetRecords, readStreetCache, downloadTownStreets } from './streets.js';
import { routeStats, loadTelephoneRoutes, validRoutePoint } from './telephone.js';
import { RETRO_FORMAT_IDS, retroFormats, MISSIONS, BUILD_STEPS, CABLE_STEPS, KNOWLEDGE, BUILD_CATEGORY_GROUPS, SANDBOX_MAX_STATIONS, SANDBOX_SAVE_KEY, SANDBOX_PRESETS, REPEATER_BANDS, repeaterBandById, formatById, formatFor, isDampsUnlocked, shiftsCompleted, bandLabelAt, SDR_BANDS, sdrBandAt, sdrBandById } from './data.js';
import { TerrainModel, WORLD, PADS, CORE, CLUSTERS } from './terrain.js';
import { CityTerrain, CITY_BOUNDS, REGION_PHONE_ENDPOINTS, cityCost, cityCostTotal, cityGeo, dollars, REGION_STAGES, REGION_MAX_STATIONS, regionFormats, regionFunding, regionGoalDone } from './city.js';
import { MapView } from './mapview.js';
import { MastView } from './mastview.js';
import { drawProfileView, drawOtdrView } from './profileview.js';
import { SpectrumEngine } from './spectrum.js';
import { RadioAudio, rxProfileOf } from './audio.js';
import { floatingBoxPosition, clamp, escapeHtml, fmtTime, fmtKm, wrap360, bearingDeg, storage, downloadBlob } from './utils.js';
import { toast, openModal, closeModal, isModalOpen, doesModalPauseGame, showMissions, showHelp, showCareer, showPitch, showFact, showWhy, showDebrief } from './ui.js';
import { categoryTabsHtml, renderCategoryBody, bindCategoryControls, renderMapStationCard, positionMapStationCard, stationStatusPill, formatPickerHtml, sectorRoseSvg } from './antenna-ui.js';
import { StartScreen } from './start-screen.js';
import { showTraining } from './academy.js';

const BUILD_COST = BUILD_STEPS.reduce((a, s) => a + s.cost, 0);

const RX_ICON_MUTED = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2v3.6h2.6L8.5 12V4L5.1 6.2H2.5Z"/><path d="M11 6.3l3 3.4M14 6.3l-3 3.4"/></svg>';
const RX_ICON_LIVE = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2v3.6h2.6L8.5 12V4L5.1 6.2H2.5Z"/><path d="M10.8 6.1a2.8 2.8 0 0 1 0 3.8M12.8 4.4a5.4 5.4 0 0 1 0 7.2"/></svg>';
const LOCK_MINI_SVG = '<svg viewBox="0 0 12 14" width="9" height="11" fill="none" aria-hidden="true"><rect x="1.5" y="6" width="9" height="6.5" rx="1.2" stroke="currentColor" stroke-width="1.3"/><path d="M3.5 6V4a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" stroke-width="1.3"/></svg>';

const RX_PROFILE_TEXT = {
  noise: 'между несущими · тихий шум полосы',
  lte: '4G OFDM · ровный широкий шелест',
  nr: '5G NR OFDM · широкий шелест данных',
  umts: '3G WCDMA · шелест полосы 5 МГц',
  gsm: '2G GSM · мягкие пачки TDMA 217 Гц',
  damps: 'D-AMPS · кадры TDMA 50 Гц · цифровой голос',
  nmt: 'NMT-450 · учебная аналоговая FM-несущая',
  cdma: 'cdmaOne · учебный широкополосный сигнал CDMA',
  beacon: 'узкая несущая / опорный блок · тон биения',
  rogue: 'чужой репитер · грубый шум + тихий звон генерации',
};

const CASES = [
  {
    id: 'repeater', title: 'Дело 1 · «Палочки есть, интернета нет»', place: 'ЖК «Меридиан»',
    symptoms: ['📶 RSRP −82 dBm (отлично)', '✨ SINR −9 дБ (помеха)', '📥 Шум на входе БС: −74 dBm вместо −102'],
    brief: 'Жители стеклянного ЖК видят полную шкалу, но даже сообщения не уходят.',
    tool: { id: 'spectrum', icon: '∿', title: 'Посмотреть эфир у ЖК', sub: 'Открыть спектр и водопад вокруг 1800 МГц' },
    coachStart: 'Полная шкала — не гарантия интернета. Жми «Посмотреть эфир у ЖК», затем кликни по подозрительному горбу на спектре и нажми «⌖ Это помеха!».',
    coachAfterTool: 'Справа от нашего широкого сигнала торчит чужой горб около 1809,4 МГц с «звенящей» иголкой на краю. Наведи на него VFO кликом или кнопкой «◎ Навести на пик» → «⌖ Это помеха!».',
    need: 'markerOk', needText: 'Сначала поставь маркер на чужой пик в спектре',
    actions: [
      { id: 'power', icon: '▂▄▆', title: 'Выкрутить мощность нашей вышки на максимум', sub: '«Перекричим» помеху', cost: 4, ok: false,
        reply: 'Стало только шумнее: чужой усилитель всё равно давит приём вышки, а соседние кварталы получили лишние помехи. Мощность тут не лечит.' },
      { id: 'reboot', icon: '↻', title: 'Перезагрузить системный блок BBU', sub: 'Классическое «выключи и включи»', cost: 2, ok: false,
        reply: 'BBU перезагрузился штатно, но горб на 1809,4 МГц остался в эфире. Причина снаружи, а не в контроллере.' },
      { id: 'suppress', icon: '⌖', title: 'Подтвердить источник у ЖК и отключить нелегальный репитер через проверку', sub: 'Маркер частоты + выезд группы радиоконтроля', cost: 8, ok: true,
        reply: 'Попадание! Самодельный репитер усиливал весь шум полосы и «звенел» сам на себя. После отключения шум на входе БС вернулся к −103 dBm, SINR вырос выше +15 дБ — интернет ожил без поднятия мощности.' },
    ],
    fact: 'repeater',
  },
  {
    id: 'crane', title: 'Дело 2 · «Восточный узел мигает»', place: 'ФАП и трасса · радиомост',
    symptoms: ['🔋 Питание и АКБ: норма', '📻 RRH / BBU: аварий нет', '🛰 Радиомост RSL: −45 ↔ −91 dBm скачет'],
    brief: 'ФАП и трасса теряют связь рывками каждые несколько секунд, хотя радиооборудование исправно.',
    tool: { id: 'rrl', icon: 'РРЛ', title: 'Проверить коридор радиомоста', sub: 'Профиль пролёта Сопка Ветров → восточная опора' },
    coachStart: 'Радио к абонентам исправно, а падает канал до ядра по радиомосту. Нажми «Проверить коридор радиомоста» — посмотрим, что происходит между «тарелками».',
    coachAfterTool: 'Смотри на середину пролёта: рельеф не мешает, но стрела автокрана на стройке периодически входит в коридор луча (зону Френеля). Теперь выбери верное действие.',
    need: 'rrlInspected', needText: 'Сначала осмотри пролёт радиомоста',
    actions: [
      { id: 'swaprrh', icon: 'RRH', title: 'Отправить вышку менять приёмопередатчики RRH', sub: 'Дорогой выезд на мачту', cost: 8, ok: false,
        reply: 'Замена RRH ничего не дала: они обслуживают телефоны, а обрывы идут в транспортном радиолуче между сопками.' },
      { id: 'loopreboot', icon: '↻', title: 'Перезагружать узел при каждом провале', sub: 'Дежурить с кнопкой reset', cost: 3, ok: false,
        reply: 'Пока стрела снова поднимается в створ, перезагрузка лишь удлиняет простой. Причина остаётся на стройплощадке.' },
      { id: 'clearpath', icon: '↘', title: 'Связаться с прорабом: опустить стрелу из створа и согласовать окно работ + держать резерв', sub: 'Освобождаем зону Френеля, потом корректируем высоту пролёта', cost: 6, ok: true,
        reply: 'Стрела ушла из коридора — RSL стабилизировался на −45 dBm, ФАП и трасса перестали мигать. На перспективу инженер поднимает точку подвеса «тарелки» с запасом над зоной Френеля.' },
    ],
    fact: 'rrl',
  },
  {
    id: 'storm', title: 'Дело 3 · «Шторм: нет света и оборвана оптика»', place: 'Сопка Ветров + трасса 1,8 км',
    symptoms: ['🔌 Сопка Ветров: MAINS_FAIL → работа от АКБ', '∿ Восточная оптика: потеря сигнала (LOS)', '🌨 Мокрый снег: запас радио ниже обычного'],
    brief: 'Центральная сопка перешла на батареи, а на трассе экскаватор повредил магистральное волокно.',
    tool: { id: 'otdr', icon: 'OTDR', title: 'Сделать замер OTDR', sub: 'Найти дистанцию обрыва оптики за один импульс' },
    tool2: { id: 'cabinet', icon: '−48', title: 'Телеметрия шкафа и АКБ', sub: 'Сколько часов осталось на батареях' },
    coachStart: 'Двойной удар: сопка сидит на АКБ (сжатый таймер сверху), а восточная оптика пропала. Сними замер OTDR и проверь телеметрию шкафа — тогда отправим нужные бригады сразу в нужные точки.',
    coachAfterTool: 'Теперь видно обе половины задачи: где искать обрыв и сколько живут батареи. Выбери верный выезд.',
    need: 'otdrAndPower', needText: 'Нужны оба замера: OTDR + телеметрия АКБ',
    actions: [
      { id: 'laptop', icon: 'ПК', title: 'Отправить одного инженера с ноутбуком в центр посёлка', sub: 'Проверить настройки вручную', cost: 5, ok: false,
        reply: 'Ноутбуком не сваришь разорванное волокно и не запитаешь шкаф: пока едем не туда, АКБ продолжает садиться.' },
      { id: 'boost', icon: '▂▄▆', title: 'Прибавить мощность всем секторам и ждать утра', sub: 'Вдруг само пройдёт', cost: 4, ok: false,
        reply: 'Лишние дБ в радио не возвращают оптический сигнал и тратят драгоценный заряд АКБ быстрее.' },
      { id: 'dispatch', icon: 'АМ', title: 'Генератор на Сопку Ветров + бригада ВОЛС со сваркой к отметке 1,8 км; восток временно на радиомост', sub: 'Точно по приборам: энергетик → шкаф, оптики → колодец № 18', cost: 12, ok: true,
        reply: 'Сработано как часы: генератор взял нагрузку шкафа, восточная станция сразу вернулась через временный радиомост, а бригада ВОЛС сварила муфту у колодца № 18 на 1,8 км — трасса восстановлена.' },
    ],
    fact: 'otdr',
  },
];

// Point readings are independent of the current layer and shared with SDR.
// Recalculate when the network, weather or location changes, not every frame.
function refreshCityMeasurement(game) {
  const st = game.state, point = st.measurePoint;
  const chosen=st.broadcast&&st.stations.find(s=>s.id===st.selectedBsId);
  const stations=chosen?st.stations.filter(s=>Math.abs(formatFor(s).freqMHz-formatFor(chosen).freqMHz)<Math.max(formatFor(s).bwMHz,formatFor(chosen).bwMHz)/2):st.stations;
  st.cityMeasurement = point ? game.terrain.measureAt(stations, point, st.env) : null;
  if (!point) return;
  const { link, sinr } = st.cityMeasurement;
  const altitude = game.terrain.hasElevation?.(point.x,point.y)===false?'нет DEM; плоская модель':Math.round(game.terrain.height(point.x, point.y));
  if (!link) { game.say(`Замер · высота ${altitude} м. Станций пока нет — сигнала нет.`); return; }
  const name = st.stations.find(s => s.id === link.bsId).name;
  if(st.broadcast){const r=st.cityMeasurement;game.say(`${name} · ${r.broadcast?.name} · ${r.rsrp.toFixed(1)} dBm · SINR ${r.sinr.toFixed(1)} дБ · ${r.broadcast?.description} · качество ${r.broadcast?.score}%`);return;}
  game.say(`Замер · ${altitude} м. Лучшая БС: ${name} · ${link.rsrp.toFixed(1)} dBm · SINR ${sinr.toFixed(1)} дБ. ${link.los ? 'Прямая видимость' : 'Радиотень'} · над водой ${(link.waterKm || 0).toFixed(2)} км · потери на рельефе ${link.diffLoss.toFixed(1)} дБ. Переотражения: ${link.multipath?.gainDb.toFixed(1)||0} дБ, задержка ${link.multipath?.delayUs.toFixed(1)||0} мкс.${st.cityMeasurement.digital?` ${st.cityMeasurement.digital.waveform} · ${st.cityMeasurement.digital.name} · ~${st.cityMeasurement.digital.rateMbps} Мбит/с${st.cityMeasurement.digital.ok?'':' · недостаточно SINR'}.`:''}${link.tropoGain>0?` Тропопрохождение: +${Math.round((link.rangeFactor-1)*100)}% расчётной дальности · +${link.tropoGain.toFixed(1)} дБ.`:''}`);
}

export class Game {
  constructor() {
    this.trainingTerrain = new TerrainModel();
    this.terrain = this.trainingTerrain;
    this.mapView = new MapView(this.terrain);
    this.mapView.showWaterCoverage=storage.get('efir_show_water_coverage',true)!==false;
    this.streetRecords = [];
    this.streetStatus = '';
    this.streetCacheReady = readStreetCache().then(records => {
      this.streetRecords = records; this._refreshStreetPaths();
    }).catch(() => { this.streetStatus = 'Хранилище улиц недоступно. Включите сохранение данных сайта.'; });

    this.mastView = new MastView();
    this.audio = new RadioAudio();
    this.spectrum = new SpectrumEngine(() => this.getRadioScenario(), (vfo, info) => this.onVfoChange(vfo, info));
    this.spectrum.largeActiveFn = () => this.state && this.state.stage === 'sdr';
    this.progress = storage.get('efir_progress_v1', {});
    // Monochrome engineering shell: all magenta/pink accents removed; optional higher contrast instead.
    this.accentMode = accentById(storage.get('efir_accent', 'orange')).id;
    this.contrast = storage.get('efir_contrast', 'normal') === 'high' ? 'high' : 'normal';
    this.cmap = storage.get('efir_cmap', 'graphite');
    this.uiScale = String(storage.get('efir_uiscale', '115'));
    if (!['100', '115', '130'].includes(this.uiScale)) this.uiScale = '115';
    this.spectrum.setCmap(this.cmap);
    this.cmap = this.spectrum.cmap;
    storage.set('efir_cmap', this.cmap);
    this.evalStamp = 0;
    this.timers = new Set();
    this.logs = [];
    this.bsCounter = 0;
    this.lastFrame = 0;
    this.meterTimer = 0;
    this.slowTimer = 0;
    this.panelDirty = true;
    this.state = null;
    this.canvas = document.getElementById('main-canvas');
    this.miniCanvas = document.getElementById('spectrum-mini');
    this._applyAccent();
    this._applyUiScale();
    this._applySwatches();
    this._bindChrome();
    this._bindCanvas();
    this._applySwatches();
    this.startScreen = new StartScreen(this);
  }

  boot() {
    const saved = storage.get('efir_last_mission', 'm1');
    const id = MISSIONS.some(m => m.id === saved) ? saved : 'm1';
    this.startMission(id, { silent: true });
    const hash = location.hash || '';
    const q = new URLSearchParams(location.search || '');
    const sbParam = q.get('sandbox');
    const wantSandbox = hash === '#sandbox' || hash.startsWith('#sandbox=') || sbParam != null;
    const skip = location.hash === '#play' || /[?&]play=1/.test(location.search);
    if (wantSandbox) {
      const rawPreset = hash.startsWith('#sandbox=') ? hash.slice('#sandbox='.length) : (sbParam && sbParam !== '1' && sbParam !== 'true' ? sbParam : null);
      this.openSandbox({ preset: rawPreset, silent: true });
    } else if (skip) this.startScreen.close({ silent: true });
    else this.startScreen.open({ initial: true });
  }

  openSandbox({ preset = null, formatId = null, silent = false } = {}) {
    if (preset === 'saved') {
      const saved = this.getSandboxSave();
      if (saved) { this.loadSandboxLayout(saved, { source: 'save' }); return; }
      toast('Сохранённой раскладки пока нет — открываю старт «2 БС»', 'info', 'Настрой стенд и нажми «Сохранить» справа.');
      preset = 'pair';
    }
    if (preset && !SANDBOX_PRESETS.some(p => p.id === preset)) preset = 'pair';
    if (this.state && this.state.missionId === 'sandbox' && !this.state.retro && !this.state.city && !preset && !formatId) {
      closeModal();
      if (this.startScreen) this.startScreen.close({ silent });
      this.renderAll();
      return;
    }
    this.startMission('sandbox', { silent, formatId, preset: preset || 'pair' });
  }

  _trainingComplete() { return shiftsCompleted(this.progress) >= 3; }

  _requireTraining() {
    if (this._trainingComplete()) return true;
    toast(`Сначала завершите обучение: ${shiftsCompleted(this.progress)}/3 уровней`, 'info', 'После трёх уровней откроются карта Приморского края и ретро-режим.');
    return false;
  }

  openFullSandbox() { this.startMission('sandbox',{city:true,fullSandbox:true,preset:'empty'}); }

  openCity() { if (this._requireTraining()) this.startMission('sandbox', { preset: 'empty', city: true }); }

  openBroadcast() {
    if(this._requireTraining())this.startMission('sandbox',{city:true,broadcast:true,preset:'empty',formatId:'bc-fm'});
  }

  _tuneBroadcast(s) {
    const f=formatFor(s||{formatId:this.state.nextFormatId});
    if(f.broadcast)this.spectrum.resetView(f.freqMHz,Math.max(.05,f.bwMHz*4),f.freqMHz);
  }

  openRetro() {
    if (!this._requireTraining()) return;
    this.startMission('sandbox', { preset: 'empty', formatId: 'damps', retro: true, city: true });
  }

  _loadCityStations() {
    const retro = this.state.retro;
    const saved = storage.get(this.state.broadcast?'efir_broadcast_v1':retro ? 'efir_retro_region_v1' : 'efir_city_v1', retro ? {} : []);
    const stations = Array.isArray(saved) ? saved : saved?.stations;
    if (retro) {
      this.state.retroStage = Number.isInteger(saved?.retroStage) ? Math.max(0, Math.min(RETRO_STAGES.length - 1, saved.retroStage)) : 0;
      this.state.retroComplete = saved?.retroComplete === true;
    }
    if (!retro && !this.state.broadcast) {
      const stage = Number.isInteger(saved?.stage) ? Math.max(0, Math.min(REGION_STAGES.length - 1, saved.stage)) : 0;
      this.state.regionStage = stage;
      this.state.regionComplete = saved?.campaignVersion === 2 && saved?.complete === true;
      this.state.regionLegacyCredit = Number.isFinite(saved?.legacyCredit) ? Math.max(0, saved.legacyCredit) : 0;
      this.state.nextFormatId = regionFormats(stage)[0];
    }
    if (retro && Array.isArray(saved?.telephoneLines)) this.state.telephoneLines = saved.telephoneLines.filter(id => REGION_PHONE_ENDPOINTS.slice(1).some(c => c.id === id));
    if (retro) this.state.telephoneRoutes = loadTelephoneRoutes(saved?.telephoneRoutes, this.state.telephoneLines);
    if(stationTemplateReady(saved?.stationTemplate))this.state.stationTemplate=saved.stationTemplate;
    if(saved?.stationTemplateDraft)this.state.stationTemplateDraft=templateDraft(saved.stationTemplateDraft);
    if(saved?.thermal)this.state.thermal=saved.thermal;
    if(saved?.weatherDamage)this.state.weatherDamage=saved.weatherDamage;
    if(saved?.infrastructure && typeof saved.infrastructure==='object')this.state.infrastructure=saved.infrastructure;
    initInfrastructure(this.state);
    if (!Array.isArray(stations)) return;
    for (const item of stations.slice(0,this.state.broadcast?24:REGION_MAX_STATIONS)) {
      const x = Number(item.x), y = Number(item.y);
      const fmt = formatById(retro && item.formatId === 'wifi5000' ? 'wifi2400' : retro && this.state.retroStage>=5 && item.formatId==='nmt450' ? 'cdma450' : item.formatId);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !isPrimorye(x,y) || this.terrain.isWater(x, y) || (this.state.broadcast?!BROADCAST_IDS.includes(fmt.id):retro ? !retroFormats(this.state.retroStage).includes(fmt.id) : !regionFormats(this.state.regionStage).includes(fmt.id))) continue;
      const s = this.makeStation(x, y, { id:typeof item.id==='string'?item.id:undefined,formatId: fmt.id, mastH: fmt.omni && item.mastH === 6 ? 6 : item.mastH === 40 ? 40 : 30 });
      s.cooling=['shade','active'].includes(item.cooling)?item.cooling:'passive';
      s.powerLineType=item.powerLineType==='underground'?'underground':'overhead';
      if(typeof item.cellularHostId==='string')s.cellularHostId=item.cellularHostId;
      if(typeof item.siteHostId==='string')s.siteHostId=item.siteHostId;
      if(Number.isFinite(item.hfElevationDeg))s.hfElevationDeg=clamp(item.hfElevationDeg,3,89);
      if(item.rds)s.rds=item.rds;if(item.tvAudioSystem)s.tvAudioSystem=item.tvAudioSystem;
      const savedCounter=/^bs(\d+)$/.exec(s.id);if(savedCounter)this.bsCounter=Math.max(this.bsCounter,Number(savedCounter[1]));
      s.azimuth = Number.isFinite(item.azimuth) ? wrap360(Math.round(item.azimuth)) : 0;
      if(this.state.broadcast){s.freqMHz=broadcastFrequencyAllowed(fmt,item.freqMHz)?item.freqMHz:fmt.freqMHz;s.powerDbm=Number.isFinite(item.powerDbm)?clamp(item.powerDbm,50,80):60;s.mastH=Number.isFinite(item.mastH)?clamp(item.mastH,10,600):60;s.name=item.name||`Передатчик ${s.id}`;s.tilt=Number.isFinite(item.tilt)?clamp(item.tilt,-15,20):0;s.antennaPattern=item.antennaPattern==='directional'?'directional':'omni';}
      s.modulation=modulationOptions(fmt.id).includes(item.modulation)?item.modulation:'auto';
      this.state.stations.push(s);
    }
    this.state.selectedBsId = this.state.stations[0]?.id || null;
    // Preserve previously saved free-build networks without putting the new budget in debt.
    if (!retro && Array.isArray(saved)) this.state.regionLegacyCredit = this.state.stations.reduce((sum, s) => sum + cityCostTotal(s), 0);
  }

  _saveCityStations() {
    if (!this.state?.city || this.state.fullSandbox) return;
    const stations = this.state.stations.map(s => ({ equipmentTemplate:s.equipmentTemplate,id:s.id,cellularHostId:s.cellularHostId,siteHostId:s.siteHostId,powerLineType:s.powerLineType,cooling:s.cooling,rds:s.rds,tvAudioSystem:s.tvAudioSystem,hfElevationDeg:s.hfElevationDeg,x: s.x, y: s.y, formatId: s.formatId, mastH: s.mastH, azimuth: s.azimuth, modulation:s.modulation||'auto',freqMHz:s.freqMHz,powerDbm:s.powerDbm,name:s.name,tilt:s.tilt,antennaPattern:s.antennaPattern }));
    if(this.state.broadcast)storage.set('efir_broadcast_v1',{stationTemplate:this.state.stationTemplate,stationTemplateDraft:this.state.stationTemplateDraft,stations,thermal:this.state.thermal,weatherDamage:this.state.weatherDamage,infrastructure:this.state.infrastructure});
    else if (this.state.retro) storage.set('efir_retro_region_v1', { stationTemplate:this.state.stationTemplate,stationTemplateDraft:this.state.stationTemplateDraft,thermal:this.state.thermal,weatherDamage:this.state.weatherDamage,infrastructure:this.state.infrastructure, stations, retroStage: this.state.retroStage, retroComplete: this.state.retroComplete, telephoneLines: this.state.telephoneLines, telephoneRoutes: this.state.telephoneRoutes });
    else storage.set('efir_city_v1', { campaignVersion: 2, stationTemplate:this.state.stationTemplate,stationTemplateDraft:this.state.stationTemplateDraft,thermal:this.state.thermal,weatherDamage:this.state.weatherDamage,infrastructure:this.state.infrastructure, stations, stage: this.state.regionStage, complete: !!this.state.regionComplete, legacyCredit: this.state.regionLegacyCredit || 0 });
  }

  setMapTool(tool) {
    const st = this.state;
    if (!st) return;
    const next = tool === 'phone' && st.city && (st.retro||st.fullSandbox) ? 'phone' : tool === 'repeater' && st.missionId === 'sandbox' ? 'repeater' : (tool === 'measure' ? 'measure' : 'place');
    if (next === 'phone') {
      if (st.telephoneRoutes.length >= 30 && !st.phoneDraft) return toast('Лимит: 30 линий', 'warn');
      st.phoneDraft ??= [];
      if (st.stage !== 'map') this.setStage('map');
      this.say('Телефонная линия: нажимайте на карту, чтобы добавить точки трассы. Начало и конец — на суше. Голубые участки — подводный кабель. Esc — отмена.');
    }
    if (next !== 'phone' && st.phoneDraft) st.phoneDraft = null;
    st.mapTool = next;
    st.placeMode = next === 'place';
    if (next === 'repeater') {
      st.mapCardOpen = false;
      if (st.stage !== 'map' && st.mission.tabs.some(t => t.id === 'map')) this.setStage('map');
      this.say('Режим переноса репитера: кликни по суше на карте — усилитель встанет в эту точку (крыша у дома, склон, двор). Esc возвращает установку БС.');
    }
    this.renderToolbar();
    this.renderActions();
    this.renderMapCard();
  }

  _syncChromeActive() {
    const mid = this.state ? this.state.missionId : '';
    document.querySelectorAll('.menu-btn[data-action]').forEach(b => {
      const a = b.dataset.action;
      const on = (a === 'open-city' && this.state?.city) || (a === 'open-retro' && this.state?.retro) || (a === 'open-sandbox' && mid === 'sandbox' && !this.state?.city && !this.state?.retro) || (a === 'open-missions' && ['m1', 'm2', 'm3'].includes(mid));
      b.classList.toggle('active', on);
      if (a === 'open-city' || a === 'open-retro') { const locked = !this._trainingComplete(); b.setAttribute('aria-disabled', String(locked)); b.title = locked ? `Завершите обучение: ${shiftsCompleted(this.progress)}/3 уровней` : 'Обучение завершено'; }
      if (a === 'open-sandbox') b.setAttribute('aria-pressed', String(mid === 'sandbox'));
    });
  }

  openGameMenu(){
    openModal({title:'Меню',narrow:true,panelClass:'game-pause-menu',html:`<nav class="st-main-menu" aria-label="Игровое меню">
      <button class="btn st-menu-button" data-game-menu="settings">Настройки</button>
      <button class="btn st-menu-button" data-game-menu="help">Как играть</button>
      <button class="btn st-menu-button" data-game-menu="career">Профессия</button>
      <button class="btn st-menu-button" data-game-menu="about">О проекте</button>
      <button class="btn st-menu-button st-menu-exit" data-game-menu="exit">Выйти в главное меню</button>
    </nav>`,onMount:back=>{
      const actions={settings:()=>this.startScreen.openSettings(),help:()=>showHelp(),career:()=>showCareer(),about:()=>showPitch(),exit:()=>this.showStartScreen()};
      back.querySelectorAll('[data-game-menu]').forEach(b=>b.onclick=()=>actions[b.dataset.gameMenu]());
    }});
  }

  showStartScreen() {
    this.autoSave();
    if (this.startScreen) this.startScreen.open({ initial: false });
  }

  later(fn, ms) {
    const id = setTimeout(() => { this.timers.delete(id); fn(); }, ms);
    this.timers.add(id);
    return id;
  }

  clearTimers() {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    document.getElementById('big-callout').classList.add('hidden');
  }

  callout(text, sub = '', ms = 2600) {
    const el = document.getElementById('big-callout');
    el.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
    el.classList.remove('hidden');
    this.later(() => el.classList.add('hidden'), ms);
  }

  _applyAccent() {
    const app = document.getElementById('app');
    app.dataset.accent = this.accentMode;
    applyAccentTokens(document.documentElement,this.accentMode);
    applyAccentTokens(app,this.accentMode);
    app.dataset.contrast = this.contrast;
    const btn = document.getElementById('accent-btn');
    btn.textContent = this.contrast === 'high' ? 'Контраст: высокий' : 'Контраст: обычный';
    btn.setAttribute('aria-pressed', String(this.contrast === 'high'));
    if (this.state) this.state.accent = accentById(this.accentMode).color;
    if (this.startScreen) this.startScreen.bgDirty = true;
  }

  _applyUiScale() {
    document.getElementById('app').dataset.uiscale = this.uiScale;
    const lbl = document.getElementById('ui-zoom-label');
    if (lbl) lbl.textContent = `${this.uiScale}%`;
    this._cardPosKey = '';
  }

  setUiScale(v) {
    const steps = ['100', '115', '130'];
    this.uiScale = String(v);
    if (!steps.includes(this.uiScale)) this.uiScale = '115';
    storage.set('efir_uiscale', this.uiScale);
    this._applyUiScale();
    toast(`Масштаб интерфейса: ${this.uiScale}%`, 'ok');
  }

  renderMapCard() { if (this.state?.city) { document.getElementById('map-bs-popover')?.classList.add('hidden'); return; } renderMapStationCard(this); }

  _applySwatches() {
    document.querySelectorAll('.swatch').forEach(b => b.classList.toggle('active', b.dataset.cmap === this.cmap));
  }

  _bindChrome() {
    document.querySelectorAll('[data-action]').forEach(btn => btn.addEventListener('click', () => {
      const a = btn.dataset.action;
      if (a === 'open-missions') this.openMissions({ canClose: true });
      else if (a === 'open-sandbox') this.openSandbox();
      else if (a === 'open-retro') this.openRetro();
      else if (a === 'open-city') this.openCity();
      else if (a === 'open-start') this.showStartScreen();
      else if (a === 'open-saves') this.openSaves();
      else if (a === 'open-help') showHelp();
      else if (a === 'open-training') showTraining(this);
      else if (a === 'open-career') showCareer();
      else if (a === 'open-pitch') showPitch();
      else if (a === 'why-colors') showFact('hill');
    }));
    document.getElementById('game-menu-btn').addEventListener('click', () => this.openGameMenu());
    document.getElementById('brand-btn').addEventListener('click', () => this.showStartScreen());
    document.getElementById('accent-btn').addEventListener('click', () => {
      this.contrast = this.contrast === 'high' ? 'normal' : 'high';
      storage.set('efir_contrast', this.contrast);
      this._applyAccent();
      toast(this.contrast === 'high' ? 'Высокий контраст: чёткие рамки и белый текст без свечений' : 'Монохром: спокойный графит, чёрный и белый', 'ok');
    });
    const scaleSteps = ['100', '115', '130'];
    document.getElementById('ui-zoom-in').addEventListener('click', () => this.setUiScale(scaleSteps[Math.min(2, scaleSteps.indexOf(this.uiScale) + 1)]));
    document.getElementById('ui-zoom-out').addEventListener('click', () => this.setUiScale(scaleSteps[Math.max(0, scaleSteps.indexOf(this.uiScale) - 1)]));
    document.getElementById('ui-zoom-label').addEventListener('click', () => this.setUiScale(scaleSteps[(scaleSteps.indexOf(this.uiScale) + 1) % 3]));
    document.getElementById('audio-btn').addEventListener('click', () => this.toggleAudio());
    this._buildSdrBands();
    const rxBtn = document.getElementById('sdr-audio-btn');
    if (rxBtn) rxBtn.addEventListener('click', () => this.toggleRxAudio());
    const sigBox = document.getElementById('sdr-signals');
    if (sigBox) sigBox.addEventListener('click', e => {
      const b = e.target.closest('[data-sig-fc]');
      if (!b) return;
      const fc = Number(b.dataset.sigFc);
      if (!Number.isFinite(fc)) return;
      this.spectrum.setVfo(fc);
      this.audio.blip('click');
      this.updateMeters();
    });
    document.getElementById('restart-btn').addEventListener('click', () => {
      closeModal();
      this.state.fullSandbox?this.openFullSandbox():this.state.broadcast?this.openBroadcast():this.state.retro ? this.openRetro() : this.state.city ? this.openCity() : this.startMission(this.state.missionId);
      toast('Смена начата заново', 'ok');
    });
    document.getElementById('hint-btn').addEventListener('click', () => this.giveHint());
    document.getElementById('why-btn').addEventListener('click', () => this.openWhy());

    // Simple VFO controls
    document.getElementById('tune-left').addEventListener('click', () => { this.spectrum.nudge(-this.spectrum.spanMHz / 24); this.audio.blip('click'); });
    document.getElementById('tune-right').addEventListener('click', () => { this.spectrum.nudge(this.spectrum.spanMHz / 24); this.audio.blip('click'); });
    document.getElementById('sdr-demodulation').addEventListener('change',e=>{this.audio.demodulation=e.target.value==='AM'?'AM':'NFM';});
    document.getElementById('sdr-bandwidth').addEventListener('change',e=>{const value=Number(e.target.value);if(e.target.value.trim()&&Number.isFinite(value))this.spectrum.setBandwidth(value/1000);e.target.value=String(this.spectrum.bwMHz*1000);});
    document.getElementById('sdr-span').addEventListener('change',e=>{const value=Number(e.target.value);if(e.target.value.trim()&&Number.isFinite(value))this.spectrum.setSpan(value);e.target.value=String(this.spectrum.spanMHz);});
    document.getElementById('zoom-in-btn').addEventListener('click', () => this.spectrum.zoom(0.72));
    document.getElementById('zoom-out-btn').addEventListener('click', () => this.spectrum.zoom(1.35));
    document.getElementById('snap-signal-btn').addEventListener('click', () => {
      const t = this.spectrum.snapToPeak();
      if (t) {
        this.audio.blip('ok');
        toast(t.kind === 'rogue' ? `VFO наведён на аномалию ${t.fcMHz.toFixed(1)} МГц` : `VFO наведён на несущую ${t.fcMHz.toFixed(1)} МГц`, t.kind === 'rogue' ? 'warn' : 'ok');
      }
    });
    document.getElementById('mark-peak-btn').addEventListener('click', () => this.markInterference());
    this.miniCanvas.addEventListener('dblclick', () => {
      const tabs = this.state.mission.tabs;
      if (tabs.some(t => t.id === 'sdr')) this.setStage('sdr');
      else toast('В этой смене крупный SDR-экран откроется в ночном дежурстве', 'info', 'Потяни по мини-спектру — VFO уже настраивается.');
    });
    document.querySelectorAll('.swatch').forEach(b => b.addEventListener('click', () => {
      this.cmap = b.dataset.cmap;
      this.spectrum.setCmap(this.cmap);
      storage.set('efir_cmap', this.cmap);
      this._applySwatches();
    }));

    // Mobile dock switcher
    document.querySelectorAll('#mobile-nav [data-dock]').forEach(b => b.addEventListener('click', () => {
      const app = document.getElementById('app');
      const cur = app.dataset.mobileDock;
      const next = b.dataset.dock === cur ? 'center' : b.dataset.dock;
      app.dataset.mobileDock = next;
      document.querySelectorAll('#mobile-nav [data-dock]').forEach(o => o.classList.toggle('active', o.dataset.dock === next));
      if (next === 'left' && this.state.stage === 'sdr') this.setStage('map');
    }));

    document.querySelectorAll('[data-clock]').forEach(b=>b.addEventListener('click',()=>this._clockAction(b.dataset.clock)));
    window.addEventListener('pagehide',()=>{this._saveGameClock();this.autoSave();});
    document.addEventListener('visibilitychange',()=>{this.lastFrame=0;this._saveGameClock();if(document.hidden)this.autoSave();});
    document.addEventListener('keydown', e => {
      if(e.defaultPrevented)return;
      if (e.target && (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable)) return;
      if (this.startScreen && this.startScreen.isOpen) {
        if (isModalOpen()) return;
        if(e.key!=='Escape'&&e.target?.closest?.('button,a,summary'))return;
        if (e.key === 'Enter') { e.preventDefault(); this.startScreen.togglePlayMenu(true); }
        else if (e.key === 'Escape') { e.preventDefault(); this.startScreen.backMenu(); }
        return;
      }
      if(e.key==='Escape'&&this.state?.infraDraft&&!isModalOpen()){e.preventDefault();this.state.infraDraft=null;this.renderToolbar();this.renderTools();this.say('Прокладка оптики отменена.');return;}
      if(e.key==='Escape'&&this.state?.fiberPicker&&!isModalOpen()){e.preventDefault();this.state.fiberPicker=false;this.renderToolbar();return;}
      if(e.key==='Escape'&&!isModalOpen()){e.preventDefault();this.openGameMenu();return;}
      if (this.state?.city && !isModalOpen() && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const action = e.code==='Space' || e.key===' ' ? 'pause' : ['+','=','Add'].includes(e.key) ? 'faster' : ['-','−','Subtract'].includes(e.key) ? 'slower' : null;
        if(action) {
          e.preventDefault();if(!e.repeat)this._clockAction(action);return;
        }
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const step = (this.spectrum.spanMHz / 30) * (e.shiftKey ? 4 : 1);
        this.spectrum.nudge(e.key === 'ArrowLeft' ? -step : step);
      } else if (e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') this.toggleAudio();
      else if ((e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') && !isModalOpen()) this.giveHint();
      else if (['1', '2', '3'].includes(e.key) && !isModalOpen()) {
        const tab = this.state.mission.tabs[Number(e.key) - 1];
        if (tab) this.setStage(tab.id);
      }
    });
  }

  saveSession(slot,{silent=false}={}) {
    if(!this.state || this._restoring)return false;
    try {
      writeSave(slot,makeSnapshot(this));
      this.lastSessionSave=new Date().toLocaleTimeString();
      if(!silent)toast('Игра сохранена','ok');
      return true;
    } catch(error) {
      if(!silent || !this._saveErrorShown)toast('Не удалось сохранить игру','err','Хранилище сайта недоступно или переполнено. Предыдущие слоты не изменены.');
      this._saveErrorShown=true;return false;
    }
  }

  autoSave() {
    if(this._restoring || !this.state || this.startScreen?.isOpen)return;
    this.saveSession(autoSlot(this.state),{silent:true});
  }

  loadSession(slot) {
    const snapshot=readSaves()[slot];
    if(!validSnapshot(snapshot))return toast('Сохранение повреждено или несовместимо','err');
    // Preserve the outgoing game before replacing it; read the incoming snapshot first.
    this.autoSave();
    try {
      const restored=restoreState(snapshot);
      if(restored.city)restored.stations=restored.stations.filter(s=>isPrimorye(s.x,s.y));
      for(const [id,result] of Object.entries(snapshot.progress||{})) {
        if(['m1','m2','m3'].includes(id) && Number.isFinite(result?.stars) && result.stars>(this.progress[id]?.stars||0))this.progress[id]=result;
      }
      storage.set('efir_progress_v1',this.progress);
      if(restored.city && !restored.fullSandbox && !this._trainingComplete())return toast('Для регионального сохранения нужно завершить обучение','warn');
      this._restoring=true;
      this.startMission(restored.missionId,{city:!!restored.city,retro:!!restored.retro,broadcast:!!restored.broadcast,fullSandbox:!!restored.fullSandbox,silent:true,preset:'empty'});
      const mission=this.state.mission;
      this.state={...this.state,...restored,mission,evalRes:null,cityMeasurement:null};
      this.bsCounter=snapshot.bsCounter||this.state.stations.length;
      if(this.state.city)this.state.clock=createClock(this.state.retro,this.state.clock);
      this._buildSdrBands();
      const camera=snapshot.camera;
      if(camera?.center&&Number.isFinite(camera.center.x)&&Number.isFinite(camera.center.y))this.mapView.center={...camera.center};
      if(Number.isFinite(camera?.zoom))this.mapView.zoom=clamp(camera.zoom,this.mapView.minZoom,12);
      const radio=snapshot.spectrum;
      if(Number.isFinite(radio?.center)&&Number.isFinite(radio?.span)&&Number.isFinite(radio?.vfo))this.spectrum.resetView(radio.center,radio.span,radio.vfo);
      this._updateWeather(true);this.recompute();this.renderAll();this._syncGameClock();
      this._saveGameClock();this.lastFrame=0;this.sessionSaveTimer=0;
      closeModal();toast('Сохранение загружено','ok');
    } catch(error) {toast('Не удалось загрузить сохранение','err');}
    finally {this._restoring=false;}
  }

  openSaves({loadOnly=false}={}) {
    const saves=readSaves(),manual=['slot-1','slot-2','slot-3'];
    const slots=[...manual,...Object.keys(saves).filter(k=>k.startsWith('auto-')).sort()];
    openModal({title:loadOnly?'Загрузить игру':'Сохранения',sub:'Локально в этом браузере · автосохранение каждые 3 минуты игры',
      html:`<p class="dim">Сохраняются текущая смена, сеть, дата, погода и камера. Ручные слоты не перезаписываются автоматически. Очистка данных сайта удалит сохранения.</p>${slots.map(slot=>{
        const s=saves[slot],valid=validSnapshot(s),st=s?.state;
        const name=manual.includes(slot)?`Слот ${slot.at(-1)}`:'Авто · '+(st?.fullSandbox?'Песочница':st?.city?(st.broadcast?'Радио / ТВ':st.retro?'Ретро':'Владивосток'):st?.missionId||'смена');
        return `<section class="save-row"><b>${escapeHtml(name)}</b><small class="dim">${valid?escapeHtml(new Date(s.savedAt).toLocaleString())+' · '+(st.fullSandbox?'Песочница':st.city?(st.broadcast?'Радио / ТВ':st.retro?'Ретро':'Владивосток'):escapeHtml(st.missionId))+' · БС: '+st.stations.length:'Пусто или несовместимо'}</small><div>${!loadOnly&&manual.includes(slot)?`<button class="btn btn-small" data-session-save="${slot}">${valid?'Перезаписать':'Сохранить'}</button>`:''} <button class="btn btn-small" data-session-load="${slot}" ${!valid?'disabled':''}>Загрузить</button></div></section>`;
      }).join('')}`,
      onMount:root=>{
        root.querySelectorAll('[data-session-save]').forEach(b=>b.onclick=()=>{
          const slot=b.dataset.sessionSave;
          if(validSnapshot(saves[slot]))openModal({title:'Перезаписать слот?',html:'Предыдущее ручное сохранение будет заменено.',actions:[{label:'Отмена',onClick:()=>this.openSaves({loadOnly})},{label:'Перезаписать',onClick:()=>{this.saveSession(slot);this.openSaves();}}]});
          else {this.saveSession(slot);this.openSaves();}
        });
        root.querySelectorAll('[data-session-load]').forEach(b=>b.onclick=()=>openModal({title:'Загрузить сохранение?',html:'Текущая игра будет заменена. Активная игра сначала попадёт в автосохранение.',actions:[{label:'Отмена',onClick:()=>this.openSaves({loadOnly})},{label:'Загрузить',onClick:()=>this.loadSession(b.dataset.sessionLoad)}]}));
      }});
  }

  _updateWeather(force=false) {
    const st=this.state;
    if(!st?.city || !st.clock)return;
    if(st.weatherManual){delete st.weatherManual;force=true;}
    const climate=weatherAt(st.clock.timeMs);
    const night=(st.broadcast||st.fullSandbox)?broadcastNight(st.clock.timeMs):undefined;
    const ionosphereHour=Math.floor(st.clock.timeMs/3600000);
    if(!force && st.env.climate?.key===climate.key && st.env.broadcastNight===night&&st.env.ionosphereHour===ionosphereHour)return;
    st.env.broadcastNight=night;st.env.ionosphereHour=ionosphereHour;
    st.env.climate=climate; st.env.weather=climate.kind;
    if(st.evalRes) {this.recompute({keepTools:true});this.renderToolbar();}
    this._syncGameClock();
  }

  _saveGameClock() {
    const st=this.state;
    if (st?.city && st.clock) storage.set((st.fullSandbox?'efir_freeplay_clock_v1':st.broadcast?'efir_broadcast_clock_v1':clockKey(st.retro)),st.clock);
  }

  _clockAction(action) {
    const clock=this.state?.city && this.state.clock;
    if (!clock) return;
    if (action==='help') {
      toast('Скорости: 1 — 2 с/час; 2 — 0,5 с/час; 3 — 0,2 с/час; 4 — 0,1 с/час; 5 — без задержки, час за кадр.', 'info', 'Пробел — пауза/пуск; + и − — скорость. На паузе можно планировать сеть. Календарь не открывает технологии: для этого проходите этапы.');
      return;
    }
    if (action==='pause') clock.paused=!clock.paused;
    else if (action==='faster') clock.speed=Math.min(5,clock.speed+1);
    else if (action==='slower') clock.speed=Math.max(1,clock.speed-1);
    else if (action==='speed') clock.speed=clock.speed%5+1;
    this._saveGameClock(); this._syncGameClock();
  }

  _syncGameClock(blocked=false) {
    const st=this.state,box=document.getElementById('game-clock');
    if(!box)return;
    box.classList.toggle('hidden',!st?.city);
    if(!st?.city || !st.clock)return;
    const wx=document.getElementById('weather-label');
    if(wx) {wx.textContent=st.env.climate?weatherText(st.env.climate):`Ручная погода: ${WEATHER_NAMES[st.env.weather]||st.env.weather}`;wx.title='Климатическая симуляция, не прогноз. Тропо: высокая влажность + резкая смена фронта, +30–60% расчётной дальности; старые стандарты и низкие диапазоны чувствительнее. Рельеф и потери от осадков сохраняются.';}
    const c=st.clock,label=formatClock(c),pause=box.querySelector('[data-clock="pause"]');
    document.getElementById('clock-label').textContent=label;
    document.getElementById('clock-label').dateTime=new Date(c.timeMs).toISOString();
    document.getElementById('clock-mode').textContent=st.fullSandbox?'Песочница':st.broadcast?'Радио / ТВ':st.retro?'Ретро':'Владивосток';
    document.getElementById('clock-status').textContent=c.paused?'Ⅱ Пауза':blocked?'Ⅱ Автопауза':CLOCK_SPEED_TEXT[c.speed];
    pause.textContent=c.paused?'▶':'Ⅱ';pause.setAttribute('aria-pressed',String(c.paused));
    pause.setAttribute('aria-label',c.paused?'Продолжить время':'Пауза');
    box.querySelector('[data-clock="speed"]').textContent=`${c.speed}${c.speed===5?' · Макс':''}`;
    box.querySelector('[data-clock="speed"]').title=`Скорость ${c.speed}: ${CLOCK_SPEED_TEXT[c.speed]}. Нажмите для переключения.`;
    box.querySelector('[data-clock="slower"]').disabled=c.speed===1;
    box.querySelector('[data-clock="faster"]').disabled=c.speed===5;
  }

  _syncAudioButtons() {
    const en = !!this.audio.enabled;
    const btn = document.getElementById('audio-btn');
    if (btn) {
      btn.classList.toggle('active', en);
      btn.textContent = en ? 'Звук: вкл' : 'Звук: выкл';
      btn.setAttribute('aria-pressed', String(en));
    }
    if (this.startScreen) this.startScreen.syncChrome();
    this._syncSdrAudio(true);
  }

  async toggleAudio() {
    const next = !this.audio.enabled;
    const ok = await this.audio.setEnabled(next);
    this._syncAudioButtons();
    if (ok) this.audio.blip('ok');
    else if (next) toast('Браузер не дал включить звук — игра полностью работает и без него', 'warn');
    this.updateMeters();
  }

  async toggleRxAudio() {
    const wantUnmute = !this.audio.isRxAudible();
    const ok = await this.audio.setRxMuted(!wantUnmute);
    this._syncAudioButtons();
    this.updateMeters();
    if (wantUnmute && !ok) toast('Браузер не дал включить прослушку — игра полностью работает и без неё', 'warn');
    else if (ok) {
      const vfo = this.spectrum.vfoMHz.toFixed(2);
      const prof = RX_PROFILE_TEXT[this.audio.lastProfile] || RX_PROFILE_TEXT.noise;
      this.log(`Прослушка VFO ${vfo} МГц: ${prof}`, 'radio');
      toast(`Прослушка VFO ${vfo} МГц включена`, 'ok', 'Учебный синтез тембра сигнала · повторный клик — мьют');
    }
  }

  _sdrBandAllowed(b) {
    const st = this.state;
    if(st?.fullSandbox)return true;
    if(st?.broadcast)return false;
    if (st?.retro) return retroFormats(st.retroStage).includes(b.fmtId);
    if (b.regionalOnly && !st?.city) return false;
    if (b.archive) return false;
    return !st?.city || regionFormats(st.regionStage).includes(b.fmtId);
  }

  _buildSdrBands() {
    const box = document.getElementById('sdr-bands');
    if (!box) return;
    box.innerHTML = SDR_BANDS.filter(b => this._sdrBandAllowed(b)).map(b => `<button type="button" class="sdr-band-chip" data-sdr-band="${b.id}" aria-pressed="false"><span class="sbc-f mono" data-sbc-f></span><span class="sbc-g" data-sbc-g></span></button>`).join('');
    box.querySelectorAll('[data-sdr-band]').forEach(btn => btn.addEventListener('click', () => this.selectSdrBand(btn.dataset.sdrBand)));
    this._syncSdrChrome(true);
  }

  selectSdrBand(id, { vfoMHz = null, silent = false } = {}) {
    const band = sdrBandById(id);
    if (!this._sdrBandAllowed(band)) {
      this.audio.blip('warn');
      toast('Этот диапазон пока недоступен в текущем режиме', 'info');
      return false;
    }
    const st = this.state;
    this.spectrum.resetView(band.centerMHz, band.spanMHz, vfoMHz != null ? vfoMHz : band.vfoMHz, { keepMarkers: true, keepHint: true });
    if (st && !(st.missionId === 'm3' && st.caseState.index === 0) && st.missionId !== 'sandbox') this.spectrum.hintRogue = false;
    if (!silent) {
      this.audio.blip('click');
      this.log(`SDR обзор: ${band.title} · центр ${band.centerMHz} МГц · ${band.listen}`, 'radio');
    }
    this._selectedSdrBand = { id: band.id, centerMHz: band.centerMHz };
    this._syncSdrChrome(true);
    this.updateMeters();
    return true;
  }

  _syncSdrChrome(force = false) {
    const st = this.state;
    const active = this._selectedSdrBand?.centerMHz === this.spectrum.centerMHz && this._sdrBandAllowed(sdrBandById(this._selectedSdrBand.id))
      ? this._selectedSdrBand.id : sdrBandAt(this.spectrum.centerMHz);
    const unlocked = isDampsUnlocked(this.progress);
    const done = shiftsCompleted(this.progress);
    const need1800 = !!(st && st.missionId === 'm3' && st.caseState.index === 0 && !st.caseState.markerOk && active !== '1800');
    const key = `${active}|${unlocked ? 1 : 0}|${done}|${need1800 ? 1 : 0}`;
    if (force || key !== this._sdrChipKey) {
      this._sdrChipKey = key;
      document.querySelectorAll('[data-sdr-band]').forEach(el => {
        const b = sdrBandById(el.dataset.sdrBand);
        const locked = !!b.archive && !st?.retro;
        const on = b.id === active;
        el.classList.toggle('active', on);
        el.classList.toggle('locked', locked);
        el.classList.toggle('need', need1800 && b.id === '1800');
        el.setAttribute('aria-pressed', String(on));
        el.title = locked
          ? `${b.title} · архив откроется после 3/3 смен (сейчас ${done}/3)`
          : `${b.title} · ${b.listen}${need1800 && b.id === '1800' ? ' · здесь горб дела 1 (~1809,4 МГц)' : ''}`;
        if (el.classList.contains('sdr-band-chip')) {
          const f = el.querySelector('[data-sbc-f]'), g = el.querySelector('[data-sbc-g]');
          if (f) f.innerHTML = locked ? `${LOCK_MINI_SVG} ${b.short}` : b.short;
          if (g) g.textContent = locked ? `${done}/3` : b.gen;
        } else {
          el.textContent = b.short;
          el.setAttribute('aria-label', el.title);
        }
      });
    }
    this._syncSdrAudio(force);
  }

  _syncSdrAudio(force = false) {
    const on = this.audio.isRxAudible();
    const key = on ? '1' : '0';
    if (!force && key === this._sdrAudioKey) return;
    this._sdrAudioKey = key;
    let exit=document.getElementById('relay-monitor-exit');
    if(!exit){exit=document.createElement('button');exit.id='relay-monitor-exit';exit.className='mini-btn';exit.textContent='↩ Абонентский приём';document.getElementById('sdr-bands')?.after(exit);exit.onclick=()=>{this.state.monitoredRelayId=null;this.renderAll();};}
    exit.classList.toggle('hidden',!this.state?.monitoredRelayId);
    const btn = document.getElementById('sdr-audio-btn');
    if (btn) {
      btn.classList.toggle('rx-on', on);
      btn.setAttribute('aria-pressed', String(on));
      const lbl = document.getElementById('sdr-audio-label');
      if (lbl) lbl.textContent = on ? 'Прослушка: вкл' : 'Прослушка: мьют';
      const ico = btn.querySelector('.rx-ico');
      if (ico) ico.innerHTML = on ? RX_ICON_LIVE : RX_ICON_MUTED;
    }
    document.querySelectorAll('[data-s="rx"]').forEach(b => {
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? 'VFO · звук вкл' : 'Слушать VFO';
      b.title = on ? 'Выключить прослушку приёмника (мьют)' : 'Включить прослушку текущей частоты VFO';
    });
  }

  openMissions({ canClose = true } = {}) {
    showMissions(this.progress, {
      canClose,
      initialId: this.state ? this.state.missionId : 'm1',
      onStart: id => this.startMission(id),
      onSandbox: () => this.openSandbox(),
      onReset: () => {
        this.progress = {};
        if (sdrBandAt(this.spectrum.centerMHz) === '800') this.spectrum.resetView(1805, 40, 1803);
        this._syncSdrChrome(true);
        if (this.startScreen) this.startScreen.syncChrome();
        if (this.state) { this.renderTools(); this.updateMeters(); }
      },
      onHome: canClose ? () => this.showStartScreen() : null,
      onHelp: () => showHelp(),
      onTraining: () => showTraining(this),
      onCareer: () => showCareer(),
      onPitch: () => showPitch(),
    });
  }

  makeStation(x, y, opts = {}) {
    const fmt = opts.formatId ? formatById(opts.formatId) : formatFor({ freqMHz: opts.freqMHz || 1800 });
    const bs = {
      id: opts.id || `bs${++this.bsCounter}`,
      name: opts.name || `${fmt.omni ? 'ТД' : 'БС'}-${this.bsCounter}`,
      x, y,
      padId: opts.padId || null,
      siteName: opts.siteName || (opts.padId ? PADS.find(p => p.id === opts.padId)?.name : 'Своя площадка'),
      mastH: opts.mastH || fmt.defaultMast || 30,
      formatId: fmt.id,
      freqMHz: opts.freqMHz || fmt.freqMHz,
      baseCost: opts.baseCost != null ? opts.baseCost : 28,
      prewired: !!opts.prewired,
      forceType: opts.forceType || null,
      rerouted: false,
      batteryPct: 100,
      _seed: Math.random(),
    };
    this.terrain.autoAim(bs, this.state ? this.state.stations : []);
    if (opts.azimuth != null) bs.azimuth = opts.azimuth;
    return bs;
  }

  startMission(id, { silent = false, formatId = null, preset = 'pair', retro = false, city = false, broadcast = false, fullSandbox = false } = {}) {
    if ((city || retro) && !fullSandbox && !this._requireTraining()) return;
    this.autoSave();
    this._saveGameClock();
    if (this.state?.city) this.cityTerrain.clearCoverage();
    if (city && !this.cityTerrain) this.cityTerrain = new CityTerrain();
    this.terrain = city ? this.cityTerrain : this.trainingTerrain;
    this.mapView.terrain = this.terrain;
    this.mapView.minZoom = city ? 0.003 : 1;
    if (city) this.mapView.showCity(); else this.mapView.resetView();
    this.clearTimers();
    closeModal();
    if (this.startScreen) this.startScreen.close({ silent: true });
    const baseMission = MISSIONS.find(m => m.id === id) || MISSIONS[0];
    const mission = city ? {
      ...baseMission, level: broadcast?'ВЕЩАНИЕ':retro ? 'РЕТРО' : 'РЕГИОН',
      title: broadcast?'Радиовещание и телевидение':retro ? 'Ретро · Приморский край' : 'Приморский край · планирование сети',
      goal: broadcast?'Разместите радио- и ТВ-передатчики и проверьте приём':retro ? 'Строй ретро-сети и проводные линии' : 'Строй сеть по всему региону',
      coach: 'Выберите площадку на суше. «Замер» покажет сигнал в точке, а профиль луча — какие сопки мешают приёму.',
      hint: 'Приблизьте карту и откройте «Рельеф». Поставьте БС повыше, поверните сектор A к точке замера и проверьте профиль луча.',
      tabs: [{ id: 'map', label: 'Карта Приморья' }, { id: 'profile', label: '▲ Профиль луча' }, { id: 'sdr', label: '∿ Эфир' }],
    } : baseMission;
    if(fullSandbox)Object.assign(mission,{level:'ПЕСОЧНИЦА',title:'Песочница · весь регион',goal:'Современные сети, ретро, радио и ТВ на общей карте — без этапов и бюджета'});
    storage.set('efir_last_mission', mission.id);
    this.bsCounter = 0;
    this.logs = [];
    this.state = {
      missionId: mission.id, mission, retro, city, broadcast, fullSandbox, telephoneLines: [], telephoneRoutes: [], phoneDraft: null, retroStage: 0, retroComplete: false, regionStage: 0, regionComplete: false, regionLegacyCredit: 0,
      stage: mission.tabs[0].id,
      stations: [], evalRes: null,
      selectedBsId: null, selectedClusterId: null, measurePoint: null,
      overlay: 'coverage', showSectors: true,
      allowPlace: false, placeMode: true, mapTool: 'place', maxStations: 3,
      hintPads: [], highlightRrl: false, showNest: false, instrument: 'profile',
      antennaCat: 'mount', mapCardOpen: false, sandboxTab: 'antenna', nextFormatId: formatById(formatId || 'lte1800').id,
      env: { weather: 'clear', trafficScale: 1, repeater: null, crane: null, fiberCut: null, mainsFail: null },
      sandbox: { preset: 'pair', touched: [], savedAt: null },
      build: { placed: new Set(), selectedStep: 'mast', cables: new Set(), nextCableIndex: 0, powerOn: false, testsRun: false },
      caseState: { index: 0, markerOk: false, rrlInspected: false, otdrDone: false, powerChecked: false, fiberFixed: false, wrongTries: 0, craneStopped: false, toolSeen: false, batteryStart: 100, resolved: [] },
      accent: accentById(this.accentMode).color,
      elapsed: 0, extraSpent: 0, hintsUsed: 0, finished: false,
      coachMsg: mission.coach,
    };
    this.state.clock = city ? createClock(retro,storage.get(fullSandbox?'efir_freeplay_clock_v1':broadcast?'efir_broadcast_clock_v1':clockKey(retro),null)) : null;
    this.clockSaveTimer=0;this.lastFrame=0;this._updateWeather(true);this._syncGameClock();
    document.getElementById('app').dataset.mobileDock = 'center';
    document.getElementById('center-stage').classList.toggle('regional', city);
    const rd = document.getElementById('right-dock'), ld = document.getElementById('left-dock');
    if (rd) rd.scrollTop = 0;
    if (ld) ld.scrollTop = 0;
    document.querySelectorAll('#mobile-nav [data-dock]').forEach(o => o.classList.toggle('active', o.dataset.dock === 'center'));

    this._buildSdrBands();
    this.log(`Смена открыта: ${mission.title}`, 'radio');
    if (mission.id === 'm1') {
      this.spectrum.resetView(1805, 40, 1803);
      this.log(`На площадке 6 комплектов оборудования · смета ${BUILD_COST} из ${mission.budget}`, 'info');
    } else if (mission.id === 'm2') {
      this.state.allowPlace = true;
      this.spectrum.resetView(1805, 40, 1803);
      this.log('Первая Речка на связи с ядром пока нет: выбери площадки на сопках', 'warn');
      this.recompute();
    } else if (mission.id === 'm3') {
      this.setupCityNetwork();
      this.setupCase(0, { initial: true });
    } else if (mission.id === 'sandbox') {
      this.state.allowPlace = true;
      this.state.maxStations = city ? REGION_MAX_STATIONS : SANDBOX_MAX_STATIONS;
      this._buildSandboxPreset(preset || 'pair');
      if (retro) this.spectrum.resetView(881, 24, 880.3);
      else this.spectrum.resetView(city ? 2135 : 1805, city ? 30 : 40, city ? 2135 : 1803);
      if (city && !fullSandbox) this._loadCityStations();
      if(fullSandbox){this.state.maxStations=FREE_PLAY_STATION_LIMIT;this.state.retroStage=RETRO_STAGES.length-1;}
      if(broadcast){this.state.maxStations=24;this._tuneBroadcast(this.state.stations[0]);}
      this._buildSdrBands();
      this.recompute();
      const pr = SANDBOX_PRESETS.find(o => o.id === this.state.sandbox.preset);
      this.log(city ? `Региональная сеть: ${this.state.stations.length}/${this.state.maxStations} БС · смета ${dollars(this.spent())}` : `Учебный полигон · ${pr ? pr.label : 'стенд'}: ${this.state.stations.length}/${this.state.maxStations} БС · ${this.spent()} учебных баллов`, 'ok');
    }
    this._syncChromeActive();
    this.renderAll();
    if (!silent) this.audio.blip('ok');
  }

  _buildSandboxPreset(presetId) {
    const st = this.state;
    const id = SANDBOX_PRESETS.some(o => o.id === presetId) ? presetId : 'pair';
    this.bsCounter = 0;
    st.stations = [];
    st.sandbox.preset = id;
    st.mapCardOpen = false;
    this._cardPosKey = '';
    const addPad = (pid, name, fmtId) => {
      const p = PADS.find(o => o.id === pid);
      if (!p) return null;
      const bs = this.makeStation(p.x, p.y, { padId: pid, baseCost: p.cost, name, formatId: fmtId || 'lte1800' });
      st.stations.push(bs);
      return bs;
    };
    if (id === 'pair') {
      addPad('p1', 'БС-1', 'lte1800');
      addPad('p2', 'БС-2', 'lte1800');
    } else if (id === 'city') {
      addPad('p1', 'БС-1 · Сосновая', 'lte1800');
      addPad('p2', 'БС-2 · Ветров', 'lte1800');
      addPad('p4', 'БС-3 · Берег', 'nr3500');
      addPad('p3', 'БС-4 · Восток', 'lte1800');
    }
    st.selectedBsId = st.stations.length > 1 ? st.stations[1].id : (st.stations[0] ? st.stations[0].id : null);
    st.selectedClusterId = null;
    if (!st.stations.length) st.sandboxTab = 'antenna';
  }

  applySandboxPreset(presetId) {
    const st = this.state;
    if (!st || st.missionId !== 'sandbox') return;
    if (presetId === 'saved') { this.openSandbox({ preset: 'saved' }); return; }
    this.resetSandboxIncidents({ silent: true, keepTraffic: false, render: false });
    this._buildSandboxPreset(presetId);
    this.spectrum.resetView(1805, 40, 1803);
    this.recompute();
    this.renderToolbar();
    const pr = SANDBOX_PRESETS.find(o => o.id === st.sandbox.preset);
    const msg = `Раскладка «${pr ? pr.label : presetId}»: ${st.stations.length} БС · смета ${this.spent()} б.`;
    this.log(msg, 'ok');
    this.say(st.stations.length
      ? `${msg}. Кликни вышку для 4 категорий настройки или открой «Нагрузка и аварии».`
      : 'Пустая карта: выбери формат следующей БС справа и кликни «+» на сопке или любую сухую точку. Смета считается справочно, без верхнего лимита.');
    toast(msg, 'ok');
    this.audio.blip('place');
  }

  _markSandbox(tag) {
    const st = this.state;
    if (!st || st.missionId !== 'sandbox') return;
    if (!st.sandbox) st.sandbox = { preset: 'custom', touched: [], savedAt: null };
    if (tag && !st.sandbox.touched.includes(tag)) st.sandbox.touched.push(tag);
  }

  setupCityNetwork() {
    const st = this.state.stations;
    const defs = [
      { pid: 'p1', name: 'БС-1 · Сосновая', f: 1800 },
      { pid: 'p2', name: 'БС-2 · Ветров', f: 1800 },
      { pid: 'p4', name: 'БС-3 · Берег', f: 3500 },
      { pid: 'p3', name: 'БС-4 · Восток', f: 1800 },
    ];
    for (const d of defs) {
      const p = PADS.find(o => o.id === d.pid);
      const s = this.makeStation(p.x, p.y, { padId: d.pid, name: d.name, freqMHz: d.f, prewired: true, baseCost: 0 });
      st.push(s);
    }
    this.state.selectedBsId = 'bs3';
  }

  currentCase() { return CASES[this.state.caseState.index] || null; }

  setupCase(idx, { initial = false } = {}) {
    const cs = this.state.caseState;
    cs.index = idx;
    cs.markerOk = false; cs.rrlInspected = false; cs.otdrDone = false; cs.powerChecked = false; cs.toolSeen = false;
    this.state.highlightRrl = false;
    this.state.instrument = 'profile';
    const c = this.currentCase();
    if (!c) return;
    if (c.id === 'repeater') {
      this.state.env.repeater = { active: true, found: false, x: 2.86, y: 3.22, fcMHz: 1809.4, bwMHz: 5.0, eirpDbm: 32 };
      this.state.selectedClusterId = 'glass';
      this.state.selectedBsId = 'bs3';
      this.state.stage = 'map';
      this.spectrum.resetView(1805, 30, 1802);
      this.log('Жалоба ЖК «Меридиан»: палочки полные, данные не идут · RTWP −74 dBm', 'err');
    } else if (c.id === 'crane') {
      this.state.env.repeater = null;
      const east = this.state.stations.find(s => s.padId === 'p3');
      if (east) east.forceType = 'rrl';
      this.state.env.crane = { active: true, x: 3.97, y: 2.12, boomUp: true };
      cs.craneStopped = false;
      this.state.selectedBsId = east ? east.id : 'bs4';
      this.state.selectedClusterId = 'fap';
      this.state.stage = 'map';
      this.spectrum.resetView(1805, 30, 1803);
      this.log('Телеметрия: БС-4 Восток теряет транспорт РРЛ пачками · RSL падает до −91 dBm', 'err');
    } else if (c.id === 'storm') {
      this.state.env.crane = null;
      const east = this.state.stations.find(s => s.padId === 'p3');
      if (east) { east.forceType = 'fiber'; east.rerouted = false; }
      const central = this.state.stations.find(s => s.padId === 'p2');
      if (central) central.batteryPct = 100;
      this.state.env.weather = 'wetsnow';
      this.state.env.mainsFail = { active: true, targetPad: 'p2' };
      this.state.env.fiberCut = { active: true, km: 1.8 };
      cs.batteryStart = 100;
      this.state.selectedBsId = central ? central.id : 'bs2';
      this.state.selectedClusterId = null;
      this.state.stage = 'map';
      this.spectrum.resetView(1805, 30, 1803);
      this.log('Шторм: MAINS_FAIL на БС-2 Ветров (переход на АКБ) + LOS магистральной оптики', 'err');
    }
    this.say(c.coachStart);
    this.recompute();
    if (!initial) this.callout(c.title, c.brief, 3200);
  }

  log(msg, kind = 'info') {
    const mins = Math.floor((this.state ? this.state.elapsed : 0) / 60);
    const secs = Math.floor((this.state ? this.state.elapsed : 0) % 60);
    const t = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    this.logs.push({ t, msg, kind });
    if (this.logs.length > 60) this.logs.shift();
    const el = document.getElementById('log-body');
    if (el) {
      el.innerHTML = this.logs.slice(-8).map(l => `<div class="log-line ${l.kind}"><span class="t">${l.t}</span><span>${escapeHtml(l.msg)}</span></div>`).join('');
      el.scrollTop = el.scrollHeight;
      const lc = document.getElementById('log-count');
      if (lc) lc.textContent = String(this.logs.length);
    }
  }

  say(msg) {
    if (!this.state) return;
    this.state.coachMsg = msg;
    const el = document.getElementById('coach-msg');
    if (el) el.textContent = msg;
  }

  setStage(id) {
    if (!this.state.mission.tabs.some(t => t.id === id)) return;
    this.state.stage = id;
    if (id !== 'sdr' && window.innerWidth <= 900) {
      document.getElementById('app').dataset.mobileDock = 'center';
      document.querySelectorAll('#mobile-nav [data-dock]').forEach(o => o.classList.toggle('active', o.dataset.dock === 'center'));
    }
    this.renderTabs();
    this.renderToolbar();
    this._cardPosKey = '';
    this.renderMapCard();
  }

  _formatLocked(fmt) {
    if(this.state?.fullSandbox)return false;
    if (this.state?.retro) return !retroFormats(this.state.retroStage).includes(fmt.id);
    if(this.state?.broadcast)return !BROADCAST_IDS.includes(fmt.id);
    if (this.state?.city) return !regionFormats(this.state.regionStage).includes(fmt.id);
    if (!fmt.retro && !fmt.regionalOnly) return false;
    toast('Этот формат недоступен в учебной песочнице; откройте подходящий региональный режим', 'info');
    return true;

  }

  setNextFormat(fmtId) {
    const st = this.state;
    const fmt = formatById(fmtId);
    if (this._formatLocked(fmt)) return;
    st.nextFormatId = fmt.id;
    this.audio.blip('click');
    this.log(`Формат следующей БС: ${fmt.label} — ${fmt.role}`, 'info');
    this.say(`Следующий клик по «+» поставит ${fmt.label} (${fmt.role}). ${fmt.note}`);
    this.renderTools();
  }

  setStationFormat(bs, fmtId) {
    const st = this.state;
    const fmt = formatById(fmtId);
    if (this._formatLocked(fmt)) return;
    const prev = formatFor(bs);
    st.nextFormatId = fmt.id;
    if (prev.id === fmt.id) { this.renderTools(); this.renderMapCard(); return; }
    bs.formatId = fmt.id;
    bs.freqMHz = fmt.freqMHz;
    this.log(`${bs.name}: ${fmt.gen} ${fmt.band} (${fmt.freqMHz}${fmt.altFreqMHz ? '/' + fmt.altFreqMHz : ''} МГц) — ${fmt.role}`, 'radio');
    if (st.missionId !== 'm3') this.spectrum.resetView(fmt.rxMHz, fmt.spanMHz, fmt.rxMHz);
    this.audio.blip('place');
    this.recompute();
    if (st.missionId === 'm2') this.say(this.nextAdvice());
  }

  tryFormatFromMonitor(fmtId) {
    const fmt = formatById(fmtId);
    if (this._formatLocked(fmt)) return;
    const mid = fmt.archive || (this.state && this.state.missionId === 'sandbox') ? 'sandbox' : 'm2';
    this.startMission(mid, { silent: true, formatId: fmt.id });
    const st = this.state;
    st.antennaCat = 'band';
    if (mid === 'sandbox') {
      st.sandboxTab = 'antenna';
      const sel = st.stations.find(x => x.id === st.selectedBsId) || st.stations[0];
      if (sel) this.setStationFormat(sel, fmt.id);
      st.mapCardOpen = true;
      this._cardPosKey = '';
      this.recompute();
      this.renderAll();
      this.say(`${sel ? sel.name + ' переведена на ' : 'Выбран '}${fmt.label}: ${fmt.note} Новые «+» тоже ставят этот формат.`);
    } else {
      this.renderAll();
      this.say(`Испытываем ${fmt.label} (${fmt.role}). Кликни по «+» на сопке — новая станция встанет в этом формате; у уже стоящей открой «3 · Диапазон».`);
    }
    this.log(`Монитор RX → карта: выбран формат ${fmt.label}`, 'ok');
    this.audio.blip('ok');
  }

  stationCost(s) {
    if (this.state.city) return cityCostTotal(s);
    if (s.prewired) return 0;
    const fmt = formatFor(s);
    const pwrExtra = (s.powerDbm || 46) > 46 ? 2 : 0;
    const hw = Math.max(10, s.baseCost + (s.mastH > 30 ? 7 : 0) + fmt.costDelta + pwrExtra);
    const bh = s.backhaul ? s.backhaul.cost : 10;
    return hw + bh;
  }

  spent() {
    if (this.state.missionId === 'm1') {
      let sum = 0;
      for (const st of BUILD_STEPS) if (this.state.build.placed.has(st.id)) sum += st.cost;
      return sum;
    }
    return this.state.stations.reduce((a, s) => a + this.stationCost(s), 0) + (this.state.extraSpent || 0) + (this.state.city?(this.state.infrastructure?.links||[]).reduce((sum,l)=>sum+(l.type==='fiber'?(l.cost||0):0),0):0);
  }

  recompute({ keepTools = false } = {}) {
    const st = this.state;
    if (!st) return;
    enforceBroadcastPowerLimits(st);
    if(st.city&&!st.broadcast)syncCellularSites(st.stations);
    if(st.broadcast||st.fullSandbox)for(const guest of st.stations){const host=st.stations.find(s=>s.id===guest.siteHostId);if(host){guest.x=host.x;guest.y=host.y;guest.mastH=host.mastH;}}
    if(st.city) {
      st.infrastructureStatus=transportStatus(st,this.terrain);
      st.env.powerOutageIds=powerOutageIds(st);st.env.thermalOutageIds=thermalOutageIds(st);
      st.env.transportIds=st.infrastructure.enforce?[...st.infrastructureStatus.reached]:null;
    }
    if(st.city && !st.fullSandbox && migrateRetro450(st))this._buildSdrBands();
    st.evalRes = this.terrain.evaluate(st.stations, st.env);
    if(st.city) {
      const visible=st.stations.filter(s=>!st.mapBand||st.mapBand==='all'||String(formatFor(s).freqMHz)===String(st.mapBand));
      st.mapEval=visible.length===st.stations.length?st.evalRes:this.terrain.evaluate(visible,st.env);
      st.mapEval.stamp=++this.evalStamp;
    }
    if (st.city) {
      refreshCityMeasurement(this);
      this._saveCityStations();
    }
    st.evalRes.stamp = ++this.evalStamp;
    const summary=document.querySelector('[data-band-summary]');
    if(st.city && summary)summary.textContent=`${st.mapEval.coveredKm2.toFixed(2)} км² · ${st.mapEval.covPct}% суши`;
    if(st.city)this.renderToolbar();
    this.renderHud();
    this.renderTask();
    if (keepTools && st.city) this._updateCityReadout();
    else if (keepTools) this._updateSandboxLiveReadout();
    else {
      this.renderTools();
      this.renderActions();
      this.renderMapCard();
    }
  }

  renderAll() {
    this._syncChromeActive();
    this._syncSdrChrome(true);
    this.renderTabs();
    this.renderHud();
    this.renderTask();
    this.renderTools();
    this.renderActions();
    this.renderToolbar();
    this.updateMeters();
    const el = document.getElementById('log-body');
    el.innerHTML = this.logs.slice(-8).map(l => `<div class="log-line ${l.kind}"><span class="t">${l.t}</span><span>${escapeHtml(l.msg)}</span></div>`).join('');
    el.scrollTop = el.scrollHeight;
    this.say(this.state.coachMsg);
    this.renderMapCard();
  }

  _keepDockScroll(fn) {
    const dock = document.getElementById('right-dock');
    const top = dock ? dock.scrollTop : 0;
    fn();
    if (dock) dock.scrollTop = top;
  }

  renderTabs() {
    const st = this.state;
    const box = document.getElementById('stage-tabs');
    box.innerHTML = st.mission.tabs.map(t => {
      const ping = (st.missionId === 'm1' && t.id === 'map' && st.build.powerOn && st.stage !== 'map') ? '<span class="tab-hint"></span>' : '';
      const label = (st.missionId === 'm3' && t.id === 'profile' && st.caseState.index === 2) ? '📈 OTDR / луч' : t.label;
      return `<button class="stage-tab ${st.stage === t.id ? 'active' : ''}" data-tab="${t.id}" role="tab" aria-selected="${st.stage === t.id}">${label}${ping}</button>`;
    }).join('');
    box.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => this.setStage(b.dataset.tab)));
  }

  checks() {
    const st = this.state, ev = st.evalRes;
    if(st.fullSandbox)return [{label:`Свободное проектирование · ${st.stations.length}/${st.maxStations} станций`,sub:'Все стандарты открыты, бюджет не ограничен',done:st.stations.length>0},{label:'Проверить приём в точке',done:!!st.cityMeasurement}];
    if(st.broadcast)return [{label:'Разместите радиопередатчик',done:st.stations.some(s=>formatFor(s).service==='radio')},{label:'Разместите ТВ-передатчик',done:st.stations.some(s=>formatFor(s).service==='tv')},{label:'Проверьте приём в точке',done:!!st.cityMeasurement?.broadcast}];
    if (st.city && !st.retro) {
      const task = REGION_STAGES[st.regionStage];
      return [{
        label: `Этап ${st.regionStage + 1}/${REGION_STAGES.length}: ${task.goal}`,
        sub: task.type === 'measure' ? 'До 3 км от подписи города, не слабее −110 dBm' : 'Покрытие — доля суши, не доля жителей',
        done: st.regionComplete || regionGoalDone(st.regionStage, st.stations, ev, st.measurePoint, this.terrain, st.env),
        current: !st.regionComplete,
      }];
    }
    if (st.city && (st.retro||st.fullSandbox)) return [{ label: `Ретро · этап ${(st.retroStage || 0) + 1}/${RETRO_STAGES.length}: ${RETRO_STAGES[st.retroStage || 0].goal}`, sub: 'Wi-Fi 868 / 2,4 — этап 10; WiBro — 11; WiMAX — 12', done: st.retroComplete || retroGoalDone(st), current: !st.retroComplete }];
    if (st.city) return [
      { label: `Построено станций: ${st.stations.length} / ${st.maxStations}`, sub: `Оценка CAPEX: ${dollars(this.spent())}`, done: st.stations.length > 0, current: !st.stations.length },
      { label: `Покрытие суши: ${ev.covPct}%`, sub: 'Расчёт по сетке 250 м, не доля жителей', done: ev.covPct >= 90 },
      { label: 'Проверить приём в точке', sub: 'Выберите «Замер» и нажмите на карту.', done: !!st.cityMeasurement?.link }
    ];
    if (st.missionId === 'm1') {
      const b = st.build;
      return [
        { label: `Узлы БС на месте (${b.placed.size}/${BUILD_STEPS.length})`, sub: b.placed.size < BUILD_STEPS.length ? 'Жми карточки справа или подсветку на мачте' : 'Опора, антенны, RRH, шкаф с BBU, АКБ, «тарелка»', done: b.placed.size === BUILD_STEPS.length, current: b.placed.size < BUILD_STEPS.length },
        { label: `Цепочка соединена (${b.cables.size}/${CABLE_STEPS.length})`, sub: b.placed.size < BUILD_STEPS.length ? 'Откроется после монтажа узлов' : (b.cables.size < CABLE_STEPS.length ? `Далее: ${CABLE_STEPS[b.nextCableIndex].short}` : 'Антенны → RRH → оптика → BBU → ядро и питание'), done: b.cables.size === CABLE_STEPS.length, current: b.placed.size === BUILD_STEPS.length && b.cables.size < CABLE_STEPS.length },
        { label: 'Проверка КСВ и включение сектора', sub: b.powerOn ? 'КСВ 1,18 · дома вокруг получили сигнал' : 'Проверим отражённую мощность, оптику и резерв', done: b.powerOn, current: b.cables.size === CABLE_STEPS.length && !b.powerOn },
      ];
    }
    if (st.missionId === 'm2') {
      const sch = ev.clusters.find(c => c.id === 'school');
      const fap = ev.clusters.find(c => c.id === 'fap');
      const left = st.mission.budget - this.spent();
      const capIssue = ev.stations.find(s => s.overloaded);
      return [
        { label: 'Проложить оптику от узла связи до БС', sub: trainingFiberDone(st)?'✓ Трасса с изгибом завершена, БС подключена оптикой':'Связь по автоматическому транспорту уже может работать. Для практики нарисуйте оптику вручную: начало → изгиб → БС.', done:trainingFiberDone(st),current:st.stations.length>0&&!trainingFiberDone(st) },
        { label: `Покрытие ≥ 90% · сейчас ${ev.covPct}%`, sub: `${ev.onlinePop} из ${ev.totalPop} жителей со связью`, done: ev.covPct >= 90, current: ev.covPct < 90 },
        { label: `Качество ≥ 85% · сейчас ${ev.qualPct}%`, sub: capIssue ? `${capIssue.name}: ${capIssue.loadMbps}/${capIssue.capMbps} Мбит/с — нужна 2-я БС или шире полоса` : 'Без перегруза и с чистым SINR', done: ev.qualPct >= 85 && ev.capOk, current: ev.covPct >= 85 && (!ev.capOk || ev.qualPct < 85) },
        { label: 'Школа и ФАП онлайн', sub: `★ Школа: ${sch.ok ? '✓' : sch.reason} · ✚ ФАП: ${fap.ok ? '✓' : fap.reason}`, done: sch.ok && fap.ok, current: ev.covPct >= 80 && (!sch.ok || !fap.ok) },
        { label: `Уложиться в бюджет ${st.mission.budget}`, sub: left >= 0 ? `Потрачено ${this.spent()} · осталось ${left}` : `Превышение на ${-left} — выбери 30 м / 4G или убери БС`, done: left >= 0 && st.stations.length > 0 },
      ];
    }
    if (st.missionId === 'm3') {
      return CASES.map((c, i) => {
        const done = st.caseState.resolved.includes(c.id);
        return { label: c.title.replace(/Дело \d · /, ''), sub: done ? '✓ Причина найдена и устранена' : (i === st.caseState.index ? c.brief : 'Ждёт в очереди дежурного'), done, current: i === st.caseState.index };
      });
    }
    const trafficPct = Math.round((st.env.trafficScale || 1) * 100);
    const activeFx = [];
    if (trafficPct !== 100) activeFx.push(`трафик ${trafficPct}%`);
    if (st.env.weather && st.env.weather !== 'clear') activeFx.push(WEATHER_NAMES[st.env.weather] || st.env.weather);
    if (st.env.repeater && st.env.repeater.active) activeFx.push(`репитер ${st.env.repeater.freqMHz || 1800} МГц`);
    if (st.env.crane && st.env.crane.active) activeFx.push('кран в створе РРЛ');
    if (st.env.mainsFail && st.env.mainsFail.active) activeFx.push('узел на АКБ');
    if (st.showNest) activeFx.push('КСВ 2,4');
    if (st.env.fiberCut && st.env.fiberCut.active) activeFx.push('обрыв оптики');
    return [
      { label: `Станций: ${st.stations.length} / ${st.maxStations} · смета ${this.spent()} б.`, sub: 'Смета справочно, без потолка · «+» на сопке или клик по суше', done: st.stations.length >= 1, current: st.stations.length === 0 },
      { label: `Покрытие ${ev.covPct}% · качество ${ev.qualPct}% · трафик ${trafficPct}%`, sub: ev.capOk
        ? (ev.qualPct < 85 ? 'Часть точек слышит только голосовую соту — добавь 4G/5G рядом' : `Спрос ~${ev.demandMbps || 0} из ${ev.capacityMbps || 0} Мбит/с широкополосной ёмкости`)
        : (ev.stations.some(s => s.overloaded && !formatFor(s).voiceOnly)
          ? `Широкополосная БС перегружена (${ev.demandMbps || 0}/${ev.capacityMbps || 0} Мбит/с) — 2-я БС, полоса шире или трафик ниже`
          : 'Голосовые стандарты несут голос и SMS, не интернет — переведи узел на 4G/5G или добавь широкополосную БС'),
        done: st.stations.length > 0 && ev.covPct >= 90 && ev.qualPct >= 85 && ev.capOk },
      { label: activeFx.length ? `Активно: ${activeFx.length} усл.` : 'Проведи эксперимент «что если?»', sub: activeFx.length ? activeFx.join(' · ') : 'Вкладка «Нагрузка и аварии»: трафик, точка репитера, погода, кран, свет, КСВ, оптика', done: activeFx.length > 0, current: activeFx.length === 0 },
    ];
  }

  renderTask() {
    const st = this.state;
    const list = this.checks();
    const done = list.filter(c => c.done).length;
    document.getElementById('task-progress-label').textContent = `${done}/${list.length}`;
    const pct = Math.round(100 * done / list.length);
    const brief = st.city ? '' : st.missionId === 'm3' ? this.currentCase()?.brief : (
      st.missionId === 'm2' ? 'Поставь вышки так, чтобы связь дошла до всех ключевых точек и хватило скорости вечером.' :
      (st.missionId === 'm1' ? 'Собери станцию из 6 узлов, соедини цепочку и запусти сектор.' : 'Конструктор без штрафов и потолка сметы: собери раскладку, добавь нагрузку или помеху и сравни отклик карты и водопада.'));
    const body = document.getElementById('task-body');
    body.innerHTML = `
      ${brief ? `<p class="task-brief">${escapeHtml(brief)}</p>` : ''}
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <ul class="check-list">${list.map((c, i) => `<li class="check-item ${c.done ? 'done' : ''} ${!c.done && c.current ? 'current' : ''}"><span class="ck">${c.done ? '✓' : i + 1}</span><div>${escapeHtml(c.label)}${c.sub ? `<small>${escapeHtml(c.sub)}</small>` : ''}</div></li>`).join('')}</ul>`;
  }

  renderHud() {
    const st = this.state, ev = st.evalRes;
    document.getElementById('hud-level').textContent = st.mission.level;
    document.getElementById('hud-title').textContent = st.missionId === 'm3' ? this.currentCase()?.title || st.mission.title : st.mission.title;
    document.getElementById('hud-goal').textContent = st.mission.goal;
    const cov = document.getElementById('hud-cov');
    const sinr = document.getElementById('hud-sinr');
    const bud = document.getElementById('hud-budget');
    cov.textContent = `${ev ? ev.covPct : 0}%`;
    sinr.textContent = ev && st.stations.length ? `${ev.qualPct}%${!ev.capOk ? ' ⚠' : ''}` : '—';
    const left = st.mission.budget - this.spent();
    const freeBudget = st.missionId === 'sandbox';
    const budK = document.getElementById('hud-budget-k');
    const budStat = bud.parentElement.parentElement;
    if(st.fullSandbox){if(budK)budK.textContent='Песочница';bud.textContent='∞';budStat.title='Без бюджетных ограничений';budStat.classList.remove('bad');}
    else if(st.broadcast){if(budK)budK.textContent='Передатчики';bud.textContent=`${st.stations.length}/${st.maxStations}`;budStat.title='Свободное проектирование вещания без бюджета';}
    else if (st.city && !st.retro) {
      if (budK) budK.textContent = 'Остаток · тыс. $';
      bud.textContent = `${((regionFunding(st.regionStage, st.regionLegacyCredit) - this.spent()) / 1000).toLocaleString('ru-RU')}`;
      budStat.title = 'Сумма выданных средств за вычетом текущей сметы; удаление возвращает стоимость';
      budStat.classList.remove('bad');
    } else if (freeBudget) {
      if (budK) budK.textContent = 'Смета';
      bud.textContent = st.city ? dollars(this.spent()) : `${this.spent()} б.`;
      budStat.title = st.city ? 'Ориентировочные разовые затраты на строительство в долларах США' : `Учебные баллы без верхнего лимита · ${st.stations.length}/${st.maxStations} БС`;
      budStat.classList.remove('bad');
    } else {
      if (budK) budK.textContent = 'Бюджет';
      bud.textContent = `${left}`;
      budStat.title = 'Свободные средства смены';
      budStat.classList.toggle('bad', left < 0);
    }
    cov.parentElement.parentElement.title = st.city ? 'Доля ячеек суши с сигналом, не доля абонентов' : 'Доля абонентов с уверенным сигналом';
    sinr.parentElement.parentElement.title = st.city ? 'Доля ячеек суши с качественным сигналом данных' : 'Доля абонентов без мешающих помех';
    cov.parentElement.querySelector('small').textContent = st.city ? 'Суша · сигнал' : 'Покрытие';
    sinr.parentElement.querySelector('small').textContent = st.broadcast?'Суша · качество':st.city ? 'Суша · данные' : 'Качество';
    cov.parentElement.parentElement.classList.toggle('good', !!ev && ev.covPct >= 90);
    sinr.parentElement.parentElement.classList.toggle('good', !!ev && ev.qualPct >= 85 && ev.capOk);
    sinr.parentElement.parentElement.classList.toggle('bad', !!ev && !ev.capOk);

    const battStat = document.getElementById('hud-batt-stat');
    const batt = document.getElementById('hud-batt');
    const battK = document.getElementById('hud-batt-k');
    const mf = st.env.mainsFail;
    const central = (mf && mf.targetId && st.stations.find(s => s.id === mf.targetId)) || st.stations.find(s => s.onBattery) || st.stations.find(s => s.batteryPct < 100);
    if (st.env.mainsFail && st.env.mainsFail.active && central) {
      battStat.classList.remove('hidden');
      battK.textContent = st.missionId === 'sandbox' ? 'АКБ узла' : 'АКБ сопки';
      const simHours = (central.batteryPct / 100) * 3.67;
      const hh = Math.floor(simHours), mm = Math.round((simHours - hh) * 60);
      batt.textContent = `${Math.round(central.batteryPct)}% · ~${hh}ч${String(mm).padStart(2, '0')}`;
      battStat.classList.toggle('bad', central.batteryPct < 40);
    } else if (st.missionId === 'm3') {
      battStat.classList.remove('hidden');
      battK.textContent = 'Дела закрыты';
      batt.textContent = `${st.caseState.resolved.length}/3`;
      battStat.classList.toggle('good', st.caseState.resolved.length === 3);
    } else {
      battStat.classList.add('hidden');
      battStat.classList.remove('bad', 'good');
    }
  }

  renderTools() {
    this._keepDockScroll(() => {
      const st = this.state;
      const title = document.getElementById('tools-title');
      const body = document.getElementById('tools-body');
      if (st.fullSandbox) this._renderFullSandboxTools(title,body);
      else if (st.missionId === 'm1') this._renderM1Tools(title, body);
      else if (st.missionId === 'm2') this._renderPlannerTools(title, body, false);
      else if (st.missionId === 'm3') this._renderM3Tools(title, body);
      else this._renderPlannerTools(title, body, true);
    });
  }

  _freePlayBroadcast() {
    const st=this.state;
    return st.fullSandbox && formatFor(st.stations.find(s=>s.id===st.selectedBsId)||{formatId:st.nextFormatId}).broadcast;
  }

  _renderFullSandboxTools(title,body) {
    const st=this.state;
    if(this._freePlayBroadcast())renderBroadcastTools(this,title,body);
    else this._renderCityTools(title,body);
    title.textContent='ПЕСОЧНИЦА · ВЕСЬ РЕГИОН';
    const picker=document.createElement('div');picker.className='info-box';
    picker.innerHTML=`<label class="field-label">Добавить оборудование · все режимы<select data-free-format>${FREE_PLAY_FORMATS.map(id=>`<option value="${id}" ${st.nextFormatId===id?'selected':''}>${escapeHtml(formatById(id).label)}</option>`).join('')}</select></label><button class="btn btn-accent btn-block" data-free-new>+ Разместить на карте</button><p class="dim">Без этапов и бюджета. Все станции остаются на общей карте. Сохранение — через меню игры.</p>`;
    if(!this._freePlayBroadcast()){
      const broadcastPicker=document.createElement('section');
      broadcastPicker.className='free-broadcast-picker';
      broadcastPicker.innerHTML=`<h3>ТВ и радио · добавить передатчик</h3>${broadcastFormatCards(st.nextFormatId)}`;
      broadcastPicker.querySelectorAll('[data-broadcast-format]').forEach(button=>button.onclick=()=>{
        beginBroadcastPlacement(this,button.dataset.broadcastFormat);this.renderAll();
      });
      body.prepend(broadcastPicker);
    }
    body.prepend(picker);
    picker.querySelector('[data-free-format]').onchange=()=>{
      const id=picker.querySelector('[data-free-format]').value;
      if(formatById(id).broadcast)beginBroadcastPlacement(this,id);
      else{st.nextFormatId=id;st.selectedBsId=null;st.mapBand='all';this.setMapTool('place');}
      this.renderAll();
    };
    picker.querySelector('[data-free-new]').onclick=()=>{
      st.nextFormatId=picker.querySelector('[data-free-format]').value;st.selectedBsId=null;st.mapBand='all';
      this.setMapTool('place');this.renderAll();
    };
  }

  _renderM1Tools(title, body) {
    const b = this.state.build;
    const allPlaced = b.placed.size === BUILD_STEPS.length;
    title.textContent = allPlaced ? 'КОММУТАЦИЯ · ШАГ ЗА ШАГОМ' : 'ОБОРУДОВАНИЕ НА ПЛОЩАДКЕ';
    if (!allPlaced) {
      body.innerHTML = BUILD_CATEGORY_GROUPS.map(g => {
        const items = BUILD_STEPS.filter(st => (st.cat || 'mount') === g.id);
        const doneN = items.filter(st => b.placed.has(st.id)).length;
        return `<div class="cat-group-head ${doneN === items.length ? 'all-done' : ''}"><span>${g.title}</span><span class="mono">${doneN}/${items.length}</span></div>
          <div class="action-grid">${items.map(st => {
            const done = b.placed.has(st.id);
            const sel = b.selectedStep === st.id && !done;
            return `<button class="action-card ${done ? 'done' : ''} ${sel ? 'selected' : ''}" data-build="${st.id}">
              <span class="action-ico">${done ? '✓' : st.icon}</span>
              <span class="action-main"><span class="action-title">${st.title}</span><span class="action-sub">${done ? st.done : st.sub}</span></span>
              <span class="action-cost">${done ? 'готово' : st.cost + ' б.'}</span>
            </button>`;
          }).join('')}</div>`;
      }).join('') + '<div class="info-box">Клик по карточке ставит узел сразу; можно и ткнуть в пунктирное место на мачте. Порядок монтажа свободный.</div>';
      body.querySelectorAll('[data-build]').forEach(btn => btn.addEventListener('click', () => this.placeBuildStep(btn.dataset.build)));
    } else if (!b.powerOn) {
      body.innerHTML = `
        <div class="action-grid">${CABLE_STEPS.map((c, i) => {
          const done = b.cables.has(c.id);
          const next = i === b.nextCableIndex;
          return `<button class="action-card ${done ? 'done' : ''} ${next ? 'selected' : ''}" data-cable="${i}" ${!done && !next ? 'disabled' : ''}>
            <span class="action-ico">${done ? '✓' : '🔌'}</span>
            <span class="action-main"><span class="action-title">${c.short}</span><span class="action-sub">${done ? `${c.title} · ${c.loss}` : c.sub}</span></span>
            <span class="action-cost">${done ? 'ок' : (next ? 'соединить' : 'ждёт')}</span>
          </button>`;
        }).join('')}</div>
        <div id="cable-why" class="info-box ${b.cables.size === CABLE_STEPS.length ? 'ok' : ''}">${b.cables.size === CABLE_STEPS.length ? '<b>Вся цепочка собрана!</b> Осталось проверить КСВ (отражённую мощность), оптику и резерв — кнопка «Проверить и включить» внизу.' : escapeHtml(CABLE_STEPS[b.nextCableIndex].why)}</div>`;
      body.querySelectorAll('[data-cable]').forEach(btn => btn.addEventListener('click', () => {
        const i = Number(btn.dataset.cable);
        if (i === b.nextCableIndex) this.connectNextCable();
        else if (b.cables.has(CABLE_STEPS[i].id)) toast(CABLE_STEPS[i].why, 'ok');
      }));
    } else {
      body.innerHTML = `
        <div class="info-box ok"><b>✓ Станция на воздухе</b><br>КСВ: <b>1,18</b> (норма &lt; 1,5) · Оптика RRH→BBU: <b>−4,1 dBm</b> · Радиомост: <b>−48 dBm</b> · АКБ: <b>100%</b> (~3 ч 40 мин).</div>
        <div class="action-grid">
          <button class="action-card" data-fact="rrh"><span class="action-ico">📻</span><span class="action-main"><span class="action-title">Зачем RRH наверху?</span><span class="action-sub">30 секунд — ключевой инженерный приём</span></span></button>
          <button class="action-card" data-fact="vswr"><span class="action-ico">〰</span><span class="action-main"><span class="action-title">Что такое КСВ 1,18?</span><span class="action-sub">Как ловим «эхо» в кабеле и разъёмах</span></span></button>
          <button class="action-card" data-go-map="1"><span class="action-ico">🗺</span><span class="action-main"><span class="action-title">Дома вокруг на карте</span><span class="action-sub">Посмотреть палочки у школы и улиц</span></span></button>
        </div>`;
      body.querySelectorAll('[data-fact]').forEach(btn => btn.addEventListener('click', () => showFact(btn.dataset.fact)));
      body.querySelector('[data-go-map]').addEventListener('click', () => this.setStage('map'));
    }
  }

  setCityAzimuth(bs, angle) {
    const azimuth = wrap360(Math.round(angle));
    if (!Number.isFinite(azimuth) || azimuth === bs.azimuth) return;
    bs.azimuth = azimuth;
    this.recompute({ keepTools: true });
  }

  // Don't replace the active range input during a pointer/keyboard gesture.
  _updateCityReadout() {
    const st = this.state, body = document.getElementById('tools-body');
    if(st.fullSandbox&&this._freePlayBroadcast()){this._renderFullSandboxTools(document.getElementById('tools-title'),body);return;}
    if(st.broadcast){renderBroadcastTools(this,document.getElementById('tools-title'),body);return;}
    const bs = st.stations.find(s => s.id === st.selectedBsId);
    const next = body.querySelector('[data-region-next]');
    if (next) next.disabled = !regionGoalDone(st.regionStage, st.stations, st.evalRes, st.measurePoint, this.terrain, st.env);
    const retroNext = body.querySelector('[data-retro-next]');
    if (retroNext) retroNext.disabled = !retroGoalDone(st);
    const area = body.querySelector('[data-city-area]');
    if (area) area.textContent = `${st.evalRes.coveredKm2.toFixed(2).replace('.', ',')} км²`;
    if (!bs) return;
    const az = bs.azimuth;
    const slider = body.querySelector('[data-city-azimuth]');
    if (wrap360(slider.valueAsNumber) !== az) slider.value = az;
    slider.setAttribute('aria-valuetext', `${az}° от севера по часовой стрелке`);
    body.querySelector('[data-city-rose]').innerHTML = sectorRoseSvg(bs, 94, true);
    body.querySelector('[data-city-angle]').textContent = `${az}°`;
    body.querySelector('[data-city-others]').textContent = `B ${wrap360(az + 120)}°  ·  C ${wrap360(az + 240)}°`;
    const link = st.cityMeasurement?.links.find(l => l.bsId === bs.id);
    if (link) {
      body.querySelector('[data-city-rsrp]').textContent = `${link.rsrp.toFixed(1)} dBm`;
      body.querySelector('[data-city-loss]').textContent = `Потери: азимут ${Math.abs(link.gh).toFixed(1)} · рельеф ${link.diffLoss.toFixed(1)} дБ`;
    }
  }

  _renderCityTools(title, body) {
    const st = this.state;
    if(st.broadcast){renderBroadcastTools(this,title,body);return;}
    body.classList.remove('broadcast-tools');
    const selected = st.stations.find(s => s.id === st.selectedBsId);
    const current = selected || { formatId: st.nextFormatId, mastH: st.cityNextHeight || 30 };
    const cost = cityCost(current);
    const categories = [['tower', 'Опора, проект и строительство'], ['radio', 'Радиооборудование и антенны'], ['power', 'Питание и резерв'], ['backhaul', 'Подключение к сети'], ['commissioning', 'Монтаж радио и запуск']];
    const fmts = st.fullSandbox ? FREE_PLAY_FORMATS.filter(id=>!formatById(id).broadcast) : st.retro ? RETRO_FORMAT_IDS.filter(id=>!(st.retroStage>=5&&id==='nmt450')) : regionFormats(st.regionStage);
    title.textContent = st.retro ? 'РЕТРО · ПРИМОРСКИЙ КРАЙ' : 'ПЛАНИРОВАНИЕ СЕТИ';
    const task = REGION_STAGES[st.regionStage];
    const available = !st.retro ? regionFunding(st.regionStage, st.regionLegacyCredit) - this.spent() : 0;
    const geo = selected && cityGeo(selected.x, selected.y);
    const ground = selected && Math.round(this.terrain.height(selected.x, selected.y));
    const link = st.cityMeasurement?.links.find(l => l.bsId === selected?.id);
    body.innerHTML = `
      ${selected && !this.terrain.hasDetailedElevation(selected.x,selected.y)?'<div class="info-box">Рельеф площадки: реальные обобщённые высоты ETOPO · 10′ (около 13–19 км). Мелкие сопки и локальные радиотени на таком масштабе не разрешаются.</div>':''}
      ${st.retro && !st.fullSandbox ? `<div class="info-box"><b>Ретро · этап ${(st.retroStage || 0)+1}/${RETRO_STAGES.length}</b><p>${RETRO_STAGES[st.retroStage || 0].goal}</p>${st.retroComplete ? '<b>✓ Все ретро-этапы пройдены</b>' : '<button class="btn btn-primary btn-small" data-retro-next>Завершить этап →</button>'}<p class="dim">Этап 10: Wi-Fi 868 МГц и 2,4 ГГц · этап 11: WiBro · этап 12: WiMAX. Wi-Fi 5 ГГц — только в современном регионе. С этапа 6 узлы NMT-450 автоматически переводятся в CDMA-450.</p></div>` : ''}
      ${!st.retro && !st.fullSandbox ? `<div class="city-grant" title="Средства накапливаются. При удалении станции её стоимость возвращается.">
        <div><span>Выдано на этапе</span><b class="mono">${dollars(task.grant)}</b></div>
        <div><span>Остаток</span><b class="mono">${dollars(available)}</b></div>
        ${task.type === 'coverage' ? `<div><span>Покрытие суши</span><b class="mono">${st.evalRes?.covPct || 0}% / ${task.coverage}%</b></div>` : ''}
        ${st.regionComplete ? '<b class="ok-text">✓ Все этапы пройдены</b>' : `<button type="button" class="btn btn-primary btn-small btn-block" data-region-next>${st.regionStage === REGION_STAGES.length - 1 ? '✓ Завершить этапы' : 'Следующий этап →'}</button>`}
      </div>` : ''}
      ${st.stations.length ? `
        <div class="field-label">Покрытие сети на суше <span class="mono" data-city-area></span></div>
        <div class="station-switch city-stations">${st.stations.map(s => `<button class="bs-chip ${selected?.id === s.id ? 'active' : ''}" data-city-select="${s.id}">${escapeHtml(s.name)} · ${escapeHtml(formatFor(s).short)}</button>`).join('')}</div>` : ''}
      <div class="cat-group-head"><span>${selected ? escapeHtml(selected.name) : 'Следующая станция'}</span><span>${dollars(cityCostTotal(current))}</span></div>
      ${selected ? `
        <button type="button" class="btn btn-accent btn-block" data-city-fiber ${st.infraDraft?'disabled':''}>⌁ Подключить оптикой от узла</button>
        <p class="dim">Кабель: начало у узла → изгибы кликами → эта станция. Другой начальный узел — кнопка «Оптика» над картой.</p>
        <div class="city-site">
          <span>${geo.lat.toFixed(5)}° с. ш. · ${geo.lon.toFixed(5)}° в. д.</span>
          <button type="button" class="link-btn" data-city-focus>К БС</button>
          <div>Площадка <b>${ground} м</b> · антенна <b>${ground + selected.mastH} м</b></div>
        </div>
        <div class="city-sectors" ${formatFor(selected).omni ? 'style="display:none"' : ''} role="group" aria-label="Поворот секторов на 360 градусов">
          <div class="field-label">Секторы · шаг 120° <span class="dim">0° — север</span></div>
          <div class="city-aim">
            <div data-city-rose></div>
            <div>
              <label class="field-label" for="city-azimuth">Азимут A <output for="city-azimuth" class="mono" data-city-angle></output></label>
              <input class="sb-range" type="range" id="city-azimuth" data-city-azimuth min="0" max="360" step="1" value="${selected.azimuth}" aria-label="Азимут сектора A от 0 до 360 градусов">
              <div class="dim mono" data-city-others></div>
            </div>
          </div>
          <div class="seg-row three sb-mini-seg">
            <button type="button" class="seg-btn" data-rot="-15" aria-label="Повернуть против часовой стрелки на 15 градусов">↺ −15°</button>
            <button type="button" class="seg-btn" data-city-aim>${link?.dKm ? 'К замеру' : 'На север'}</button>
            <button type="button" class="seg-btn" data-rot="15" aria-label="Повернуть по часовой стрелке на 15 градусов">↻ +15°</button>
          </div>
          <div class="dim">Тяните A, B или C на карте, чтобы повернуть весь веер.</div>
        </div>
        ${formatFor(selected).omni ? `<div class="cat-note">Круговая точка доступа · ${formatFor(selected).txDbm} dBm · уровень RSSI в dBm (в общем интерфейсе обозначен RSRP). Для малой зоны Wi-Fi используйте точечный замер; сетка карты — 250 м.</div>` : ''}
        ${link ? `<div class="city-reading">
          <div class="field-label">${escapeHtml(selected.name)} → замер <b class="mono" data-city-rsrp></b></div>
          <div><span class="${link.los ? 'ok-text' : 'warn-text'}">${link.los ? 'Прямая видимость' : 'Радиотень'}</span> · ${fmtKm(link.dKm)} · ${wrap360(Math.round(link.bearing))}°</div>
          <div class="dim" data-city-loss></div><div class="dim">Над водой: ${(link.waterKm || 0).toFixed(2)} км. Луч идёт над поверхностью, не сквозь толщу воды.</div>
          <button type="button" class="link-btn" data-city-profile>Профиль луча →</button>
        </div>` : ''}` : `
        <div class="cat-note">Выберите стандарт и нажмите на сушу. На слое «Рельеф» видны высоты сопок. Колесо меняет масштаб, перетаскивание сдвигает карту. Сеть сохраняется автоматически.</div>`}
      <div class="field-label">Стандарт ${selected ? 'выбранной' : 'новой'} станции</div>
      <div class="fmt-grid city-formats">${fmts.map(id => {
        const f = formatById(id);
        const locked = !st.fullSandbox && st.retro && !retroFormats(st.retroStage).includes(id);
        return `<button ${locked ? 'disabled' : ''} title="${escapeHtml(f.note)}" class="fmt-card ${current.formatId === id ? 'active' : ''}" data-city-format="${id}"><b>${locked ? '🔒 ' : ''}${escapeHtml(f.label)}</b><small>${locked ? `Этап ${(f.retroStage||0) + 1}/12` : escapeHtml(f.role)}</small></button>`;
      }).join('')}</div>
      ${formatFor(current).omni ? `<div class="cat-note">${escapeHtml(formatFor(current).note)}<br>Смета ТД условная, отдельно от стоимости макростанции.</div>` : ''}
      ${!st.fullSandbox && !st.retro && st.regionStage < 6 ? '<div class="cat-note">🔒 LTE-450 откроется на 6 этапе.</div>' : ''}
      ${selected && modulationOptions(selected.formatId).length ? `<label class="field-label">Цифровая модуляция · ${selected.formatId==='umts2100'?'WCDMA/HSPA':'OFDM'}<select data-city-modulation>${modulationOptions(selected.formatId).map(m=>`<option value="${m}" ${(selected.modulation||'auto')===m?'selected':''}>${m==='auto'?'Авто · адаптация по SINR':m}</option>`).join('')}</select></label><div class="cat-note">Выше порядок — выше скорость, но нужен лучший SINR. Переотражения могут ухудшать приём.</div>`:''}
      <div class="field-label">Высота опоры</div><div class="seg-row">${formatFor(current).omni ? `<button class="seg-btn ${current.mastH === 6 ? 'active' : ''}" data-city-height="6">6 м · точка доступа</button>` : ''}<button class="seg-btn ${current.mastH === 30 ? 'active' : ''}" data-city-height="30">30 м</button><button class="seg-btn ${current.mastH === 40 ? 'active' : ''}" data-city-height="40">${formatFor(current).omni ? '40 м · +$4,000' : '40 м · +$30,000'}</button></div>
      ${selected&&isCellularFormat(selected.formatId)?`<h3>Общая сотовая площадка</h3>${selected.cellularHostId?`<p class="dim">На опоре ${escapeHtml(st.stations.find(s=>s.id===selected.cellularHostId)?.name||'БС')}. Координаты и высота общие, азимут и радиооборудование отдельные.</p>`:`<label class="field-label">Дополнительное оборудование<select data-cellular-guest>${(st.fullSandbox?FREE_PLAY_FORMATS:st.retro?retroFormats(st.retroStage):regionFormats(st.regionStage)).filter(isCellularFormat).map(id=>`<option value="${id}">${escapeHtml(formatById(id).label)}</option>`).join('')}</select></label><button class="btn btn-small" data-cellular-attach>+ На эту опору · без оплаты новой вышки</button><p class="dim">Опора, питание и транспорт оплачены основной БС; добавляются радиооборудование и монтаж. Все модули входят в общий лимит станций.</p>`}`:''}
      ${selected ? '<div class="seg-row"><button class="btn btn-ghost btn-small" data-city-new>+ Новая БС</button><button class="btn btn-ghost btn-small" data-city-delete>Удалить БС</button></div>' : ''}
      ${(st.retro||st.fullSandbox) ? `<div class="info-box"><b>Телефонные линии · маршрут</b><br>Наземный кабель — жёлтый, подводный — голубой. Это отдельная проводная сеть, не радиопокрытие.
        ${st.phoneDraft ? `<p>Точек: ${st.phoneDraft.length}/128 · ${routeStats(st.phoneDraft).km.toFixed(2)} км · вода ${routeStats(st.phoneDraft).waterKm.toFixed(2)} км</p><small>Нажимайте на карту. Начало и конец должны быть на суше; море пересекается подводным кабелем.</small><div class="seg-row"><button class="btn btn-small" data-phone-undo>↶ Точка</button><button class="btn btn-small" data-phone-finish>Проложить</button><button class="btn btn-small" data-phone-cancel>Отмена</button></div>` : '<button class="btn btn-small" data-phone-start>☎ Проложить линию</button>'}
        ${(st.telephoneRoutes || []).map((r,i)=>{const a=routeStats(r.points);return `<div class="cat-note">Линия ${i+1}: ${a.km.toFixed(2)} км · под водой ${a.waterKm.toFixed(2)} км <button class="link-btn" data-phone-delete="${r.id}">Удалить</button></div>`;}).join('')}
        <small>До 30 линий. Промежуточные точки задают трассу, а не реальные колодцы или разрешения на строительство.</small></div>` : ''}
      <button class="btn btn-block" data-infrastructure>☎ Терминалы / транспорт · РРЛ / оптика</button>
      <div class="cat-note">Весь Приморский край: реальные высоты NASA SRTM с шагом около 100–155 м; юг — сетка 125 м. Покрытие рассчитано по ячейкам суши 250 м с учётом рельефа, секторов и помех. Здания и питание условные. Транспорт можно настроить отдельно; проверка обязательного подключения включается в редакторе. Сеть учебная.</div>
      <div class="info-box"><b>Дороги и улицы · OpenStreetMap</b>
        <p>Весь Приморский край: межгородские трассы, дороги городов, посёлков, северных районов и лесные проезды, отмеченные в OSM.</p>
        <p>Регион: ${(this.streetRecords||[]).filter(r=>REGION_ROAD_TILES.some(t=>t.id===r.id)).length}/${REGION_ROAD_TILES.length} участков сохранено.</p>
        <button class="btn btn-small btn-block" data-region-roads-download ${this.streetAbort&&this.streetDownloadScope!=='region'?'disabled':(this.streetRecords||[]).filter(r=>REGION_ROAD_TILES.some(t=>t.id===r.id)).length===REGION_ROAD_TILES.length&&!this.streetAbort?'disabled':''}>${this.streetAbort&&this.streetDownloadScope==='region'?'Отменить загрузку дорог':'Загрузить дороги всего края'}</button>
        <details><summary>Улицы отдельных городов · быстрая загрузка</summary>
        <p>Уссурийск, Находка, Артём, Большой Камень, Фокино, Славянка и посёлки.</p>
        <p>Города: ${(this.streetRecords||[]).filter(r=>STREET_TOWNS.some(t=>t.id===r.id)).length}/${STREET_TOWNS.length} сохранено.</p>
        <button class="btn btn-small" data-streets-download ${this.streetAbort&&this.streetDownloadScope!=='town'?'disabled':(this.streetRecords||[]).filter(r=>STREET_TOWNS.some(t=>t.id===r.id)).length===STREET_TOWNS.length&&!this.streetAbort?'disabled':''}>${this.streetAbort&&this.streetDownloadScope==='town'?'Отменить загрузку':'Загрузить улицы городов'}</button></details>
        <p class="dim">Нужен интернет. Публичные границы участков отправляются сервису Overpass. Весь край загружается последовательно, по ${REGION_ROAD_TILES.length} участкам; это может занять длительное время. Каждый полученный участок сохраняется отдельно. Можно отменить и продолжить с недостающих участков. Дороги работают офлайн, пока браузер хранит данные сайта. Трассы видны на обзоре, местные улицы — при приближении.</p>
        <small role="status" aria-live="polite">${escapeHtml(this.streetStatus || '')}</small></div>
      <div class="cat-group-head">Ориентировочная смета, USD</div><table class="kv-table">${categories.map(([key, label]) => `<tr><td>${label}</td><td class="mono">${dollars(cost[key])}</td></tr>`).join('')}<tr><td><b>Итого</b></td><td><b>${dollars(cityCostTotal(current))}</b></td></tr></table>
      <div class="cat-note">Оценка разовых затрат для новой макростанции, не коммерческое предложение и не цена Владивостока. Земля, лицензии, аренда, налоги и эксплуатация не включены. Цена зависит от проекта и страны. <a href="https://dgtlinfra.com/how-much-does-it-cost-to-build-a-cell-tower/" target="_blank" rel="noopener noreferrer">Источник: стоимость опоры</a> · <a href="https://www.alibaba.com/product-insights/cell-tower-price.html" target="_blank" rel="noopener noreferrer">оборудование и подключение</a>.</div>
      ${st.retro ? '<div class="cat-note">Смета носит условный характер и не отражает исторические цены ретро-оборудования.</div>' : ''}
      `;
    body.querySelector('[data-infrastructure]').onclick=()=>openInfrastructure(this);
    body.querySelector('[data-city-fiber]')?.addEventListener('click',()=>this.startMapFiber('core',selected.id));
    this._updateCityReadout();
    if (selected) {
      const slider = body.querySelector('[data-city-azimuth]');
      slider.oninput = () => this.setCityAzimuth(selected, slider.valueAsNumber);
      body.querySelectorAll('[data-rot]').forEach(b => b.onclick = () => this.setCityAzimuth(selected, selected.azimuth + Number(b.dataset.rot)));
      body.querySelector('[data-city-aim]').onclick = () => this.setCityAzimuth(selected, link?.dKm ? link.bearing : 0);
      body.querySelector('[data-city-focus]').onclick = () => {
        this.mapView.center = { x: selected.x, y: selected.y };
        this.mapView.zoom = 1;
        this.setStage('map');
      };
      if (link) body.querySelector('[data-city-profile]').onclick = () => this.setStage('profile');
    }
    const next = body.querySelector('[data-region-next]');
    if (next) next.onclick = () => {
      if (!regionGoalDone(st.regionStage, st.stations, st.evalRes, st.measurePoint, this.terrain, st.env)) return;
      if (st.regionStage === REGION_STAGES.length - 1) st.regionComplete = true;
      else { st.regionStage++; st.measurePoint = null; const unlocked = REGION_STAGES[st.regionStage].unlock; if (unlocked) st.nextFormatId = unlocked; }
      this._buildSdrBands(); this.recompute();
      this.say(st.regionComplete ? 'Все этапы пройдены.' : REGION_STAGES[st.regionStage].goal);
    };
    const retroNextButton = body.querySelector('[data-retro-next]');
    if (retroNextButton) retroNextButton.onclick = () => {
      if (!retroGoalDone(st)) return;
      if (st.retroStage === RETRO_STAGES.length - 1) st.retroComplete = true;
      else st.retroStage++;
      this._buildSdrBands(); this.recompute();
      this.say(st.retroComplete ? 'Все ретро-этапы пройдены.' : RETRO_STAGES[st.retroStage].goal);
    };
    const streetsButton = body.querySelector('[data-streets-download]');
    if (streetsButton) streetsButton.onclick = () => this.downloadRegionalStreets('town');
    body.querySelector('[data-region-roads-download]').onclick=()=>this.downloadRegionalStreets('region');
    const phoneAction = (attr, fn) => { const el = body.querySelector(`[${attr}]`); if (el) el.onclick = () => { fn(); this.renderTask(); this.renderTools(); }; };
    phoneAction('data-phone-start', () => { if (st.telephoneRoutes.length >= 30) return toast('Лимит: 30 линий', 'warn'); st.phoneDraft = []; this.setMapTool('phone'); });
    phoneAction('data-phone-undo', () => st.phoneDraft.pop());
    phoneAction('data-phone-cancel', () => { st.phoneDraft = null; this.setMapTool('place'); });
    phoneAction('data-phone-finish', () => {
      const pts = st.phoneDraft;
      if (!pts || pts.length < 2 || routeStats(pts).km < .05) return toast('Нужно минимум две точки и 50 м линии', 'warn');
      if (this.terrain.isWater(pts.at(-1).x, pts.at(-1).y)) return toast('Завершите кабель на суше', 'warn');
      st.telephoneRoutes.push({id: `line-${Date.now()}-${st.telephoneRoutes.length}`, points: pts});
      st.phoneDraft = null; this.setMapTool('place'); this._saveCityStations();
    });
    body.querySelectorAll('[data-phone-delete]').forEach(b => b.onclick = () => { st.telephoneRoutes = st.telephoneRoutes.filter(r => r.id !== b.dataset.phoneDelete); this._saveCityStations(); this.renderTask(); this.renderTools(); });
    body.querySelectorAll('[data-city-select]').forEach(b => b.onclick = () => { st.selectedBsId = b.dataset.citySelect; this.renderTools(); });
    body.querySelector('[data-city-modulation]')?.addEventListener('change',e=>{if(selected){selected.modulation=e.target.value;this.recompute();}});
    body.querySelectorAll('[data-city-format]').forEach(b => b.onclick = () => { const f = formatById(b.dataset.cityFormat); if(selected){const root=selected.cellularHostId||selected.id;if(st.stations.some(s=>s.id!==selected.id&&(s.id===root||s.cellularHostId===root)&&s.formatId===f.id))return toast('Этот стандарт уже есть на площадке','warn');} if(selected&&(selected.cellularHostId||st.stations.some(s=>s.cellularHostId===selected.id))&&!isCellularFormat(f.id))return toast('На общей сотовой площадке допустимы только сотовые стандарты','warn'); if (!(st.fullSandbox ? FREE_PLAY_FORMATS : st.retro ? retroFormats(st.retroStage) : regionFormats(st.regionStage)).includes(f.id)) return; st.nextFormatId = f.id; if (selected) { const extra = cityCostTotal({ ...selected, formatId: f.id }) - cityCostTotal(selected); if (!st.fullSandbox && !st.retro && extra > regionFunding(st.regionStage, st.regionLegacyCredit) - this.spent()) { toast('Недостаточно средств для смены стандарта', 'warn'); return; } if (f.omni) selected.mastH = 6; else if (formatFor(selected).omni) selected.mastH = 30; selected.powerDbm = f.txDbm ?? 46; selected.formatId = f.id; selected.freqMHz = f.freqMHz; } const band = SDR_BANDS.find(band => band.fmtId === f.id); if (band) this.selectSdrBand(band.id, { silent: true }); this.recompute(); });
    body.querySelectorAll('[data-city-height]').forEach(b => b.onclick = () => { const height = Number(b.dataset.cityHeight); if(!selected&&isCellularFormat(st.nextFormatId)){st.stationTemplateDraft=templateDraft(st.stationTemplateDraft||st.stationTemplate);st.stationTemplateDraft.equipment.mastH=height;openStationWorkshop(this);return;} if (selected?.cellularHostId)return toast('Высота меняется у основной БС площадки','warn'); if (selected) { const extra = cityCostTotal({ ...selected, mastH: height }) - cityCostTotal(selected); if (!st.fullSandbox && !st.retro && extra > regionFunding(st.regionStage, st.regionLegacyCredit) - this.spent()) { toast('Недостаточно средств для опоры', 'warn'); return; } selected.mastH = height; } else st.cityNextHeight = height; this.recompute(); });
    body.querySelector('[data-cellular-attach]')?.addEventListener('click',()=>{
      const id=body.querySelector('[data-cellular-guest]').value;
      const allowed=st.fullSandbox?FREE_PLAY_FORMATS:st.retro?retroFormats(st.retroStage):regionFormats(st.regionStage);
      if(!selected||selected.cellularHostId||!isCellularFormat(selected.formatId)||!allowed.includes(id)||!isCellularFormat(id))return;
      if(st.stations.length>=st.maxStations)return toast('Достигнут лимит станций','warn');
      if(st.stations.some(s=>(s.id===selected.id||s.cellularHostId===selected.id)&&s.formatId===id))return toast('Этот стандарт уже установлен на площадке','warn');
      if(needsStationTemplate(st,id)){openStationWorkshop(this);return;}
      const guest=applyStationTemplate(this.makeStation(selected.x,selected.y,{formatId:id,mastH:selected.mastH}),st.stationTemplate,{sharedMast:true});guest.cellularHostId=selected.id;guest.name=`${selected.name} · ${formatById(id).short}`;
      if(!st.fullSandbox&&!st.retro&&cityCostTotal(guest)>regionFunding(st.regionStage,st.regionLegacyCredit)-this.spent())return toast('Недостаточно средств для радиооборудования и монтажа','warn');
      st.stations.push(guest);st.selectedBsId=guest.id;this.recompute();
    });
    const create = body.querySelector('[data-city-new]'); if (create) create.onclick = () => { st.selectedBsId = null; this.setMapTool('place'); this.renderTools(); };
    const del = body.querySelector('[data-city-delete]'); if (del) del.onclick = () => { if(st.stations.some(s=>s.cellularHostId===selected.id))return toast('Сначала удалите дополнительные модули площадки','warn');st.stations = st.stations.filter(s => s.id !== selected.id); st.selectedBsId = null; this.recompute(); };
  }

  _refreshStreetPaths() {
    const roads=mergeStreetRecords(this.streetRecords);
    this.mapView.extraStreets=roads.streets;this.mapView.extraRegionRoads=roads.majorRoads;
    this.mapView._buildCityPaths();
    this.mapView.cityBaseKey = '';
    if (this.state?.city) this.renderTools();
  }

  async downloadRegionalStreets(scope='town') {
    if (this.streetAbort) { this.streetAbort.abort(); return; }
    const controller = new AbortController(); this.streetAbort = controller;this.streetDownloadScope=scope;
    const targets=scope==='region'?REGION_ROAD_TILES:STREET_TOWNS;
    try {
      await this.streetCacheReady;
      for (const town of targets) {
        if (controller.signal.aborted) break;
        if (this.streetRecords.some(r => r.id === town.id)) continue;
        this.streetStatus = `Загрузка ${scope==='region'?'дорог края':'улиц'} (${targets.filter(t=>this.streetRecords.some(r=>r.id===t.id)).length}/${targets.length}): ${town.name}…`; if (this.state?.city) this.renderTools();
        try {
          const record = await downloadTownStreets(town, controller.signal);
          this.streetRecords.push(record); this._refreshStreetPaths();
        } catch (error) {
          if (controller.signal.aborted) break;
          this.streetStatus = `${town.name}: ${error.message}. Нажмите «Загрузить», чтобы повторить.`;
          return;
        }
      }
      this.streetStatus = controller.signal.aborted ? 'Загрузка отменена. Полученные участки сохранены; следующая загрузка продолжится с недостающих.' : `${scope==='region'?'Дороги всего края':'Улицы городов'} загружены и доступны офлайн.`;
    } finally { this.streetAbort = null;this.streetDownloadScope=null; if (this.state?.city) this.renderTools(); }
  }

  startMapFiber(fromId,toId,deployment='overhead'){
    try{
      if(this.state.missionId==='m2'&&!this.state.city)beginTrainingFiber(this.state,toId);
      else beginFiberRoute(this.state,fromId,toId,{deployment});
      this.state.fiberPicker=false;this.state.mapCardOpen=false;
      this.setStage('map');this.setMapTool('place');
      this.mapView.frameFiberRoute([...this.state.infraDraft.points,fiberDraftTarget(this.state)]);this.renderAll();
      this.say('Начало кабеля закреплено на узле. Кликайте по карте, чтобы добавить изгибы, затем нажмите на подсвеченный конечный узел или «Завершить оптику». Esc — отмена.');
    }catch(error){toast(escapeHtml(error.message),'warn');}
  }

  startFiberPractice(targetId){
    try{
      beginTrainingFiber(this.state,targetId);this.state.mapCardOpen=false;
      this.setStage('map');this.setMapTool('place');
      this.mapView.frameFiberRoute([...this.state.infraDraft.points,fiberDraftTarget(this.state)]);this.renderAll();
      this.say('Шаг 1: оптика начинается у узла связи. Шаг 2: кликните по свободному месту, чтобы сделать изгиб. Шаг 3: нажмите на подсвеченную БС или «Завершить оптику» сверху.');
    }catch(error){toast(escapeHtml(error.message),'warn');}
  }

  _handleFiberClick(px,py){
    const st=this.state,point=this.mapView.toWorld(px,py);
    try{
      const target=fiberDraftTarget(st),screen=target&&this.mapView.toScreen(target.x,target.y);
      if(screen&&Math.hypot(px-screen.x,py-screen.y)<=12){
        finishFiberDraft(st,this.terrain);this.recompute();this.renderToolbar();
        if(st.missionId!=='m2')this.say('Оптика проложена! Кабель соединяет выбранные узлы. Доступность сети зависит от пути к ядру, питания и исправности линий.');
        if(st.missionId==='m2')this.say('Оптика подключена! БС передаёт данные к узлу связи по нарисованному кабелю. Теперь добейтесь покрытия школы и ФАПа, качества и бюджета.');return;
      }
      appendFiberPoint(st,point);this.renderToolbar();
      if(st.missionId!=='m2')this.say('Изгиб добавлен. Продолжайте трассу или нажмите на подсвеченный конечный узел, чтобы подключить кабель.');
      if(st.missionId==='m2'){this.renderTools();this.renderTask();this.say('Изгиб добавлен. Можно добавить ещё точки или нажать на подсвеченную конечную БС, чтобы завершить кабель.');}
    }catch(error){toast(escapeHtml(error.message),'warn');}
  }

  _handleCityClick(px, py) {
    const st = this.state, hit = this.mapView.pick(px, py, st);
    if(st.infraPlacement || st.infraDraft) {
      const point=this.mapView.toWorld(px,py);
      if(!validRoutePoint(point))return toast('Точка за пределами региона','warn');
      if(st.infraDraft){this._handleFiberClick(px,py);return;}
      try {
        if(this.terrain.isWater(point.x,point.y))throw Error('Выберите сушу');
        const i=initInfrastructure(st),p=st.infraPlacement;
        if(p.kind==='terminal')placeTerminalRow(st,point,p.model,p.connection,p.count,this.terrain);
        else {if(i.houses.length>=100)throw Error('Лимит: 100 домов');i.houses.push({...point,id:`house-${Date.now()}`,name:`Дом ${i.houses.length+1}`,mastH:8});}
        st.infraPlacement=null;this.recompute();return;
      } catch(error){return toast(escapeHtml(error.message),'warn');}
    }
    if ((st.retro||st.fullSandbox) && st.phoneDraft && st.mapTool === 'phone') {
      const p = this.mapView.toWorld(px, py);
      if (!validRoutePoint(p)) return toast('Точка за пределами региона', 'warn');
      if (!st.phoneDraft.length && this.terrain.isWater(p.x,p.y)) return toast('Начните линию на суше', 'warn');
      if (st.phoneDraft.length >= 128) return toast('Лимит: 128 точек', 'warn');
      if (st.phoneDraft.length && Math.hypot(p.x-st.phoneDraft.at(-1).x,p.y-st.phoneDraft.at(-1).y)<.02) return;
      st.phoneDraft.push({x:p.x,y:p.y}); this.renderTools(); return;
    }
    if (hit.type === 'sector' && st.mapTool !== 'measure') {
      this.say('Потяните за букву A, B или C. Все три сектора повернутся вокруг опоры с шагом 1°.');
      return;
    }
    if (hit.type === 'station' && st.mapTool !== 'measure') {
      st.selectedBsId = hit.id; this.renderTools();
      if(st.broadcast||formatFor(hit.station).broadcast){this._tuneBroadcast(hit.station);this.say(`${hit.station.name} · ${formatFor(hit.station).label}. Настройте частоту, мощность и высоту в панели.`);return;}
      this.say(formatFor(hit.station).omni ? `${hit.station.name}: круговая точка Wi-Fi. Выберите «Замер» рядом с точкой: зона мала относительно сетки 250 м.` : `${hit.station.name}: тяните за букву сектора или задайте азимут в панели «Задача».`);
      return;
    }
    const point = st.mapTool === 'measure' && this.mapView.toWorld ? this.mapView.toWorld(px, py) : { x: hit.wx, y: hit.wy };
    const { x, y } = point;
    if (x < CONTEXT_BOUNDS.minX || x > CONTEXT_BOUNDS.maxX || y < CONTEXT_BOUNDS.minY || y > CONTEXT_BOUNDS.maxY) { toast('Точка за пределами карты', 'warn'); return; }
    if (st.mapTool === 'measure') {
      st.measurePoint = { x, y, label: 'Регион · замер' };
      refreshCityMeasurement(this);
      if (!st.selectedBsId && st.cityMeasurement.link) st.selectedBsId = st.cityMeasurement.link.bsId;
      if (this.spectrum) this.spectrum.resetView(this.spectrum.centerMHz, this.spectrum.spanMHz, this.spectrum.vfoMHz, { keepMarkers: true });
      this.updateMeters?.();
      this.renderTask?.();
      this.renderTools();
      return;
    }
    if(!isPrimorye(x,y))return toast('Строительство БС разрешено только в Приморском крае','warn');
    if (this.terrain.isWater(x, y)) { toast('Выберите сушу в Приморском крае', 'warn'); return; }
    if (st.stations.length >= st.maxStations) { toast(`Лимит модели: ${st.maxStations} станций`, 'warn'); return; }
    if (st.stations.some(s => Math.hypot(s.x - x, s.y - y) < 0.1)) { toast('Станции расположены слишком близко: минимум 100 м', 'warn'); return; }
    if (!(st.fullSandbox?FREE_PLAY_FORMATS:st.broadcast?BROADCAST_IDS:st.retro ? retroFormats(st.retroStage) : regionFormats(st.regionStage)).includes(st.nextFormatId)) { toast(st.retro ? 'Формат недоступен на текущем ретро-этапе' : 'Формат недоступен на текущем этапе регионального режима', 'warn'); return; }
    if(needsStationTemplate(st,st.nextFormatId)){openStationWorkshop(this);return;}
    const bs = this.makeStation(x, y, { formatId: st.nextFormatId, mastH: st.cityNextHeight || formatById(st.nextFormatId).defaultMast || 30, siteName: 'Городская площадка' });
    applyStationTemplate(bs,st.stationTemplate);
    if (!st.fullSandbox && !st.broadcast && !st.retro && cityCostTotal(bs) > regionFunding(st.regionStage, st.regionLegacyCredit) - this.spent()) { toast('Недостаточно средств для станции', 'warn'); return; }
    if(st.broadcast||formatFor(bs).broadcast){if(formatFor(bs).service==='tv')bs.freqMHz=selectedTvBand(formatFor(bs),st.broadcastTvBand).frequency;bs.name=`Передатчик ${st.stations.length+1}`;bs.mastH=60;bs.tilt=0;bs.antennaPattern='omni';this._tuneBroadcast(bs);}
    st.stations.push(bs); st.selectedBsId = bs.id; st.measurePoint = null;
    this.recompute();
    if(st.broadcast||formatFor(bs).broadcast){this.say(`${bs.name} · ${formatFor(bs).label}. Выберите «Замер» для оценки приёма.`);return;}
    this.log(`${bs.name} · ${formatFor(bs).label} · ориентировочно ${dollars(cityCostTotal(bs))}`, 'ok');
    this.say(`${bs.name} · ${this.terrain.hasElevation(x,y)?`площадка ${Math.round(this.terrain.height(x,y))} м над уровнем моря`:'нет подробного DEM, плоская модель рельефа'}. Тяните за A, B или C, чтобы повернуть секторы. Для проверки выберите «Замер».`);
  }

  _renderPlannerTools(title, body, sandbox) {
    const st = this.state, ev = st.evalRes;
    if (st.city) { this._renderCityTools(title, body); return; }
    const sel = ev.stations.find(s => s.id === st.selectedBsId) || null;
    title.textContent = st.retro ? 'РЕТРО · СЕТЬ ПЕРВОЙ РЕЧКИ' : sandbox ? 'ОБУЧЕНИЕ · КОНСТРУКТОР СЕТИ' : 'АНТЕННЫ · УСТАНОВКА И НАСТРОЙКА';
    let html = st.missionId==='m2'?`<section class="info-box fiber-lesson"><b>Практика · учимся прокладывать оптику</b>
      ${!trainingFiberDone(st)?'<p><b>Почему связь уже есть?</b> На этом этапе транспорт выбирается автоматически: РРЛ (пунктир) или готовая оптика. Покрытие от этого уже работает. Отдельное задание — научиться вручную рисовать оптику: автотранспорт не засчитывает эту практику.</p>':''}
      <ol><li>${st.stations.length?'✓ БС поставлена. Выберите, какую подключить.':'Поставьте первую БС на площадке «+».'}</li>
      <li>${st.infraDraft?'На карте нажмите на свободное место: это изгиб трассы.':'Выберите БС ниже и нажмите «Начать оптику от узла».'}</li>
      <li>${trainingFiberDone(st)?'✓ Оптика подключена. Продолжайте планировать сеть.':'После изгиба нажмите на подсвеченную конечную БС или «Завершить оптику» сверху.'}</li></ol>
      ${st.stations.length?`<label class="field-label">Конечная БС<select data-training-fiber-target>${st.stations.map(s=>`<option value="${s.id}" ${s.id===st.selectedBsId?'selected':''}>${escapeHtml(s.name)}</option>`).join('')}</select></label>
      <button class="btn btn-accent btn-block" data-training-fiber-start ${st.infraDraft?'disabled':''}>${trainingFiberDone(st)?'Проложить другую трассу':'Начать оптику от узла'}</button>`:''}
      <p class="dim">Начало — узел связи (квадрат на карте). Жёлтая линия — суша, голубая — вода. Клики добавляют изгибы; «Убрать точку» исправляет последний клик. Передача данных БС в сеть идёт по этому кабелю, а к абонентам — по радио. В региональной игре: «Терминалы / транспорт» → «РРЛ и оптика» → Откуда / Куда → Оптика → «Добавить».</p></section>`:'';

    const renderAntennaPane = () => {
      if (!sel) {
        let empty = `<div class="info-box" style="margin-top:0">${st.stations.length ? 'Кликни по вышке на карте — рядом откроется карточка с 4 категориями: <b>Установка</b>, <b>Секторы</b>, <b>Диапазон</b>, <b>Канал</b>.' : 'Кликни по кружку <b>«+»</b> на сопке: станция встанет с авто-наводкой к домам, а рядом на карте откроются категории установки и настройки антенн.'}</div>`;
        if (!sandbox && !st.stations.length) {
          empty += `<div class="info-box"><b>С чего начать:</b> Сопка Сосновая (${Math.round(this.terrain.height(PADS[0].x, PADS[0].y))} м) или гребень Сопки Ветров (${Math.round(this.terrain.height(PADS[1].x, PADS[1].y))} м). За хребтом на востоке остаётся ФАП — одной вышки обычно мало.</div>`;
          empty += `<div class="cat-group-head"><span>4 категории каждой антенны</span><span class="mono">на карте</span></div>
            <table class="kv-table">
              <tr><td><b>1 · Установка</b></td><td>площадка, 30 / 40 м</td></tr>
              <tr><td><b>2 · Секторы</b></td><td>азимут ×3·120°, наклон</td></tr>
              <tr><td><b>3 · Диапазон</b></td><td>2G–5G · мощность</td></tr>
              <tr><td><b>4 · Канал</b></td><td>РРЛ / оптика, АКБ</td></tr>
            </table>`;
        }
        if (st.allowPlace) {
          const nf = formatById(st.nextFormatId || 'lte1800');
          empty += `<div class="next-fmt-box"><div class="cat-group-head"><span>Формат следующей БС</span><span class="mono">${escapeHtml(nf.role)}</span></div>${formatPickerHtml(this, nf.id, { next: true })}</div>`;
        }
        return empty;
      }
      const switcher = ev.stations.length > 1 ? `<div class="station-switch">${ev.stations.map(x => `<button type="button" class="bs-chip ${x.id === sel.id ? 'active' : ''}" data-pick-bs="${x.id}">${escapeHtml(x.name.split('·')[0].trim())} · ${formatFor(x).short}</button>`).join('')}</div>` : '';
      return `
        ${switcher}
        <div class="info-box ${!sel.online || sel.overloaded ? 'warn' : 'ok'}" style="margin-top:4px;display:flex;justify-content:space-between;align-items:center;gap:8px">
          <div style="min-width:0"><b>${escapeHtml(sel.name)}</b><br><span style="font-size:11.5px">${sel.online ? (sel.overloaded && !formatFor(sel).voiceOnly ? `Вечером перегружена: ${sel.loadMbps}/${sel.capMbps} Мбит/с` : `${formatFor(sel).gen} ${formatFor(sel).band} · кликни вышку на карте`) : escapeHtml(sel.backhaul && !sel.backhaul.ok ? sel.backhaul.reason : 'сели АКБ')}</span></div>
          ${stationStatusPill(sel)}
        </div>
        ${categoryTabsHtml(st.antennaCat || 'mount')}
        <div id="dock-antenna-body">${renderCategoryBody(this, sel, st.antennaCat || 'mount')}</div>
        ${st.mapCardOpen ? '' : '<button type="button" class="btn btn-ghost btn-small btn-block" data-open-mapcard="1">▣ Показать эти категории прямо на карте</button>'}`;
    };

    if (sandbox) {
      const tab = st.sandboxTab || 'antenna';
      html += st.retro ? `<div class="info-box"><b>Ретро-сеть</b><br>Выберите стандарт и поставьте станции на карте. Затем проведите телефонные линии от узла к районам: это отдельная проводная сеть, не радиопокрытие.<br><b>Задача: ${RETRO_FORMAT_IDS.filter(id => st.stations.some(s => s.formatId === id)).length} / ${RETRO_FORMAT_IDS.length} стандартов · линий: ${st.telephoneLines.length} / ${CLUSTERS.length}</b>${RETRO_FORMAT_IDS.every(id => st.stations.some(s => s.formatId === id)) && st.telephoneLines.length === CLUSTERS.length ? '<br>✓ Ретро-сеть построена!' : ''}<div class="sb-chip-row">${CLUSTERS.map(c => `<button type="button" class="sb-chip ${st.telephoneLines.includes(c.id) ? 'active' : ''}" data-phone-line="${c.id}" aria-pressed="${st.telephoneLines.includes(c.id)}">☎ ${escapeHtml(c.short)}</button>`).join('')}</div></div>` : this._sandboxBenchHtml();
      html += `<div class="sandbox-switch">
        <button type="button" class="seg-btn ${tab === 'antenna' ? 'active' : ''}" data-sbtab="antenna">◮ Антенны<small>${st.stations.length}/${st.maxStations} БС · 4 категории</small></button>
        <button type="button" class="seg-btn ${tab === 'scenarios' ? 'active' : ''}" data-sbtab="scenarios">⚡ Нагрузка и аварии<small>трафик · репитер · погода · сбой</small></button>
      </div>`;
      if (tab === 'antenna') {
        html += renderAntennaPane();
        if (st.stations.length >= st.maxStations) {
          html += `<div class="cat-note">На стенде ${st.maxStations} из ${st.maxStations} БС. Убери лишнюю в «1 · Установка» или перенастрой стоящие — смета при этом не ограничена.</div>`;
        }
      } else {
        const env = st.env;
        const rp = env.repeater && env.repeater.active ? env.repeater : null;
        const trafficPct = Math.round((env.trafficScale || 1) * 100);
        const tgl = (key, icon, name, sub, active) => `<button type="button" class="action-card ${active ? 'selected' : ''}" data-scen="${key}"><span class="action-ico">${icon}</span><span class="action-main"><span class="action-title">${name}</span><span class="action-sub">${sub}</span></span><span class="action-cost">${active ? 'ВКЛ' : 'выкл'}</span></button>`;
        const selIdForMains = (st.stations.find(x => x.id === st.selectedBsId) || st.stations[0] || {}).id;
        const mainsOnSelected = !!(env.mainsFail && env.mainsFail.active && env.mainsFail.targetId === selIdForMains);
        const spots = [['glass', 'ЖК'], ['central', 'Центр'], ['school', 'Школа'], ['dacha', 'Дачи'], ['fap', 'ФАП']];
        html += `
        <div class="sb-block" id="sb-load-block">
          <div class="field-label-row"><span class="field-label" style="margin:0">Вечерняя нагрузка на данные</span><b id="sb-load-val" class="mono">${trafficPct}%</b></div>
          <input type="range" id="sb-load-range" class="sb-range" min="50" max="200" step="5" value="${trafficPct}" aria-label="Вечерняя нагрузка на данные, процентов">
          <div class="seg-row four sb-mini-seg">
            ${[[70, '70% тихо'], [100, '100% норма'], [150, '150% пик'], [200, '200% стресс']].map(([v, l]) => `<button type="button" class="seg-btn ${trafficPct === v ? 'active' : ''}" data-sb-load="${v}">${l.split(' ')[0]}<small>${l.split(' ')[1]}</small></button>`).join('')}
          </div>
          <small id="sb-load-sum" class="sb-sum ${!ev.capOk ? 'err-text' : 'dim'}"></small>
        </div>
        <div class="subhead">Погода</div><div class="seg-row three">
          <button type="button" class="seg-btn ${env.weather === 'clear' ? 'active' : ''}" data-wx="clear">Ясно<small>запас максимум</small></button>
          <button type="button" class="seg-btn ${env.weather === 'rain' ? 'active' : ''}" data-wx="rain">Дождь<small>мокрая листва</small></button>
          <button type="button" class="seg-btn ${env.weather === 'wetsnow' ? 'active' : ''}" data-wx="wetsnow">Мокрый снег<small>сильнее на 5G</small></button>
        </div>
        <div class="subhead">Источник помехи · переносится по карте</div>
        <div class="action-grid">
          ${tgl('repeater', 'REP', '«Серый» усилитель связи', rp ? `${this.describeRepeaterPlace(rp)} · ${rp.freqMHz || 1800} МГц · ${rp.eirpDbm} дБм` : 'Палочки RSRP останутся, чистота SINR упадёт', !!rp)}
        </div>
        ${rp ? `<div class="sb-block sb-rp-box">
          <div class="sb-rp-where"><span class="dim">Место:</span> <b>${escapeHtml(this.describeRepeaterPlace(rp))}</b> <span class="mono dim">${rp.x.toFixed(2)}, ${rp.y.toFixed(2)}</span></div>
          <button type="button" class="btn ${st.mapTool === 'repeater' ? 'btn-accent' : 'btn-primary'} btn-small btn-block" data-sb-rp-pick="1">${st.mapTool === 'repeater' ? '⌖ Кликни точку на карте (Esc — отмена)' : '⌖ Точка на карте…'}</button>
          <div class="sb-chip-row" role="group" aria-label="Быстрое место репитера">${spots.map(([id, l]) => `<button type="button" class="sb-chip" data-sb-rp-spot="${id}">${l}</button>`).join('')}</div>
          <div class="field-label">Диапазон помехи</div>
          <div class="seg-row three">${REPEATER_BANDS.map(b => `<button type="button" class="seg-btn ${String(rp.bandId || '1800') === b.id ? 'active' : ''}" data-sb-rp-band="${b.id}">${b.label}<small>~${b.fcMHz.toFixed(1)} МГц</small></button>`).join('')}</div>
          <div class="field-label">Эквивалентная мощность помехи</div>
          <div class="seg-row three">${[26, 32, 38].map(v => `<button type="button" class="seg-btn ${(rp.eirpDbm || 32) === v ? 'active' : ''}" data-sb-rp-pwr="${v}">${v} дБм<small>${v === 26 ? 'слабее' : (v === 32 ? 'как в деле 1' : 'громкий')}</small></button>`).join('')}</div>
          <small class="dim">Мешает только выбранному диапазону: сравни «Покрытие» (RSRP) и «Качество SINR», затем «◎ Навести на пик» в SDR.</small>
        </div>` : ''}
        <div class="subhead">Транспорт, питание и антенный тракт</div>
        <div class="action-grid">
          ${tgl('crane', '↟', 'Автокран под радиомостом', 'Стрела периодически режет пролёт на восток', !!(env.crane && env.crane.active))}
          ${tgl('mains', '~220', st.stations.length ? 'Отключить свет на выбранной БС' : 'Свет: сначала поставь БС', 'Перейдёт на АКБ −48 В и начнёт садиться', mainsOnSelected)}
          ${tgl('nest', 'КСВ', 'Гнездо у панели / влага в разъёме', 'КСВ растёт → часть мощности отражается', !!st.showNest)}
          ${tgl('cut', '✕', 'Обрыв оптики у трассы (1,8 км)', 'Восточная оптика падает; спасает радиомост', !!(env.fiberCut && env.fiberCut.active))}
          ${env.fiberCut && env.fiberCut.active && st.stations.some(x => x.padId === 'p3' && !x.rerouted) ? `<button type="button" class="action-card selected" data-scen="reroute"><span class="action-ico">РРЛ</span><span class="action-main"><span class="action-title">Включить обходной радиомост на восток</span><span class="action-sub">Временный канал через соседнюю сопку на время сварки</span></span><span class="action-cost">спасти</span></button>` : ''}
        </div>
        <button type="button" class="btn btn-ghost btn-small btn-block sb-reset-btn" data-sb-reset="1">↺ Сбросить аварии · ясно · АКБ 100%</button>`;
      }
    } else {
      html += renderAntennaPane();
    }

    body.innerHTML = html;
    body.querySelector('[data-training-fiber-start]')?.addEventListener('click',()=>this.startFiberPractice(body.querySelector('[data-training-fiber-target]').value));
    body.querySelectorAll('[data-phone-line]').forEach(b => b.addEventListener('click', () => { const id = b.dataset.phoneLine; st.telephoneLines = st.telephoneLines.includes(id) ? st.telephoneLines.filter(x => x !== id) : [...st.telephoneLines, id]; this.renderTools(); }));
    this._updateSandboxLiveReadout();
    body.querySelectorAll('[data-sbtab]').forEach(b => b.addEventListener('click', () => {
      st.sandboxTab = b.dataset.sbtab;
      this.audio.blip('click');
      this.renderTools();
    }));
    body.querySelectorAll('[data-sb-preset]').forEach(b => b.addEventListener('click', () => this.applySandboxPreset(b.dataset.sbPreset)));
    body.querySelectorAll('[data-sb-io]').forEach(b => b.addEventListener('click', () => {
      const op = b.dataset.sbIo;
      if (op === 'save') this.saveSandboxLayout();
      else if (op === 'load') this.openSandbox({ preset: 'saved' });
      else if (op === 'export') this.exportSandboxLayout();
      else if (op === 'import') this.openSandboxImport();
    }));
    body.querySelectorAll('[data-pick-bs]').forEach(b => b.addEventListener('click', () => {
      st.selectedBsId = b.dataset.pickBs;
      st.selectedClusterId = null;
      this._cardPosKey = '';
      this.renderTools();
      this.renderMapCard();
    }));
    body.querySelectorAll('[data-wx]').forEach(b => b.addEventListener('click', () => {
      st.env.weather = b.dataset.wx;
      this._markSandbox('weather');
      this.log(`Погода на полигоне: ${b.dataset.wx === 'clear' ? 'ясно' : (b.dataset.wx === 'rain' ? 'дождь' : 'мокрый снег и туман')}`, 'radio');
      this.recompute();
      this.renderToolbar();
    }));
    body.querySelectorAll('[data-scen]').forEach(b => b.addEventListener('click', () => this.toggleScenario(b.dataset.scen)));
    body.querySelectorAll('[data-next-fmt]').forEach(b => b.addEventListener('click', () => this.setNextFormat(b.dataset.nextFmt)));
    if (sandbox) {
      const range = body.querySelector('#sb-load-range');
      if (range) {
        range.addEventListener('input', () => {
          st.env.trafficScale = clamp(Number(range.value) / 100, 0.5, 2);
          this._markSandbox('traffic');
          this.recompute({ keepTools: true });
          body.querySelectorAll('[data-sb-load]').forEach(c => c.classList.toggle('active', Number(c.dataset.sbLoad) === Number(range.value)));
        });
        range.addEventListener('change', () => {
          const pct = Math.round((st.env.trafficScale || 1) * 100);
          this.log(`Вечерний трафик данных: ${pct}% · спрос ~${st.evalRes.demandMbps || 0} / ${st.evalRes.capacityMbps || 0} Мбит/с${st.evalRes.capOk ? '' : ' · перегруз!'}`, st.evalRes.capOk ? 'radio' : 'warn');
          this.recompute();
        });
      }
      body.querySelectorAll('[data-sb-load]').forEach(b => b.addEventListener('click', () => {
        st.env.trafficScale = clamp(Number(b.dataset.sbLoad) / 100, 0.5, 2);
        this._markSandbox('traffic');
        const pct = Math.round(st.env.trafficScale * 100);
        this.log(`Вечерний трафик данных: ${pct}%`, 'radio');
        this.recompute();
      }));
      const pickRp = body.querySelector('[data-sb-rp-pick]');
      if (pickRp) pickRp.addEventListener('click', () => this.setMapTool(st.mapTool === 'repeater' ? 'place' : 'repeater'));
      body.querySelectorAll('[data-sb-rp-spot]').forEach(b => b.addEventListener('click', () => {
        const cid = b.dataset.sbRpSpot;
        if (cid === 'glass') this.placeRepeaterAt(2.86, 3.22, { source: 'spot' });
        else {
          const c = CLUSTERS.find(o => o.id === cid);
          if (c) this.placeRepeaterAt(c.x + 0.04, c.y - 0.03, { source: 'spot' });
        }
      }));
      body.querySelectorAll('[data-sb-rp-band]').forEach(b => b.addEventListener('click', () => this.setRepeaterBand(b.dataset.sbRpBand)));
      body.querySelectorAll('[data-sb-rp-pwr]').forEach(b => b.addEventListener('click', () => this.setRepeaterPower(Number(b.dataset.sbRpPwr))));
      const rst = body.querySelector('[data-sb-reset]');
      if (rst) rst.addEventListener('click', () => this.resetSandboxIncidents());
    }
    bindCategoryControls(this, body);
  }

  getSandboxSave() {
    const d = storage.get(SANDBOX_SAVE_KEY, null);
    return d && d.v === 1 && Array.isArray(d.stations) ? d : null;
  }

  _sandboxBenchHtml() {
    const st = this.state;
    const saved = this.getSandboxSave();
    const cur = (st.sandbox && st.sandbox.preset) || 'pair';
    let savedTime = '';
    if (saved && saved.savedAt) {
      const d = new Date(saved.savedAt);
      if (!Number.isNaN(d.getTime())) savedTime = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    }
    const unlocked = isDampsUnlocked(this.progress);
    const done = shiftsCompleted(this.progress);
    const hasFx = !!(st.env.repeater?.active || st.env.crane?.active || st.env.fiberCut?.active || st.env.mainsFail?.active || st.showNest || (st.env.weather && st.env.weather !== 'clear'));
    return `<div class="sb-bench">
      <div class="sb-bench-top">
        <span><b>Стенд:</b> ${st.stations.length}/${st.maxStations} БС · <span class="mono">${this.spent()} б.</span> <span class="dim">без лимита</span></span>
        <span class="dim">Современные стандарты</span>
      </div>
      <div class="sb-chip-row" role="group" aria-label="Стартовая раскладка полигона">
        ${SANDBOX_PRESETS.map(pr => `<button type="button" class="sb-chip ${cur === pr.id ? 'active' : ''}" data-sb-preset="${pr.id}" title="${escapeHtml(pr.sub)}">${escapeHtml(pr.label)}</button>`).join('')}
        ${saved ? `<button type="button" class="sb-chip saved ${cur === 'saved' ? 'active' : ''}" data-sb-preset="saved" title="Сохранено ${savedTime} · ${saved.stations.length} БС">★ Моя${savedTime ? ' · ' + savedTime : ''}</button>` : ''}
      </div>
      <div class="sb-io-row">
        <button type="button" class="btn btn-ghost btn-small" data-sb-io="save" title="Сохранить раскладку, нагрузку и помеху в этом браузере">✓ Сохранить</button>
        <button type="button" class="btn btn-ghost btn-small" data-sb-io="load" ${saved ? '' : 'disabled'} title="${saved ? 'Загрузить сохранённую раскладку' : 'Пока нет сохранения'}">↺ Загрузить</button>
        <button type="button" class="btn btn-ghost btn-small" data-sb-io="export" title="Скачать раскладку файлом JSON для урока или демо">⇩ JSON</button>
        <button type="button" class="btn btn-ghost btn-small" data-sb-io="import" title="Загрузить раскладку из файла JSON или текста">⇪ Импорт</button>
        ${hasFx ? '<button type="button" class="btn btn-ghost btn-small sb-io-reset" data-sb-reset="1" title="Снять помехи и аварии, вернуть ясную погоду и АКБ 100%">⌫ Аварии</button>' : ''}
      </div>
    </div>`;
  }

  _updateSandboxLiveReadout() {
    const st = this.state;
    if (!st || st.missionId !== 'sandbox' || !st.evalRes) return;
    const ev = st.evalRes;
    const pct = Math.round((st.env.trafficScale || 1) * 100);
    const val = document.getElementById('sb-load-val');
    if (val) val.textContent = `${pct}%`;
    const sum = document.getElementById('sb-load-sum');
    if (sum) {
      sum.textContent = `Спрос данных ~${ev.demandMbps || 0} Мбит/с · ёмкость 3G/4G/5G ${ev.capacityMbps || 0} Мбит/с${!ev.capOk ? ' · есть перегруз!' : ''}`;
      sum.className = `sb-sum ${!ev.capOk ? 'err-text' : ((ev.demandMbps || 0) > (ev.capacityMbps || 0) * 0.85 && ev.capacityMbps ? 'warn-text' : 'dim')}`;
    }
  }

  _renderM3Tools(title, body) {
    const st = this.state, cs = st.caseState, c = this.currentCase();
    if (!c) { title.textContent = 'СМЕНА ЗАКРЫТА'; body.innerHTML = '<div class="info-box ok">Все три дела разобраны.</div>'; return; }
    title.textContent = `ДОСЬЕ ${cs.index + 1}/3 · ${c.place.toUpperCase()}`;
    const needMet = c.need === 'markerOk' ? cs.markerOk : (c.need === 'rrlInspected' ? cs.rrlInspected : (cs.otdrDone && cs.powerChecked));
    let toolsHtml = `<button class="action-card ${cs.toolSeen && c.id !== 'storm' ? 'done' : 'selected'}" data-inspect="${c.tool.id}">
      <span class="action-ico">${c.tool.icon}</span><span class="action-main"><span class="action-title">${c.tool.title}</span><span class="action-sub">${c.tool.sub}</span></span><span class="action-cost">${cs.toolSeen && c.id !== 'storm' ? '✓' : 'осмотр'}</span></button>`;
    if (c.tool2) {
      toolsHtml += `<button class="action-card ${cs.powerChecked ? 'done' : 'selected'}" data-inspect="${c.tool2.id}">
        <span class="action-ico">${c.tool2.icon}</span><span class="action-main"><span class="action-title">${c.tool2.title}</span><span class="action-sub">${c.tool2.sub}</span></span><span class="action-cost">${cs.powerChecked ? '✓' : 'осмотр'}</span></button>`;
    }
    if (c.id === 'repeater') {
      toolsHtml += `<button class="action-card ${cs.markerOk ? 'done' : ''}" data-mark-ui="1"><span class="action-ico">⌖</span><span class="action-main"><span class="action-title">${cs.markerOk ? 'Пик помехи зафиксирован' : 'Отметить текущий VFO как помеху'}</span><span class="action-sub" id="case-mark-vfo-sub">VFO ${this.spectrum.vfoMHz.toFixed(2)} МГц · ${cs.markerOk ? 'улика в досье' : (this.spectrum.inspectVfo().onRogue ? 'аномалия в полосе — можно фиксировать' : 'сначала наведись на горб ~1809,4 МГц')}</span></span></button>`;
    }
    const tried = cs.tried || new Set();
    body.innerHTML = `
      <div class="case-symptoms">${c.symptoms.map(s => `<span class="case-symptom">${escapeHtml(s)}</span>`).join('')}</div>
      <div id="batt-case-line"></div>
      <div class="subhead">1 · Осмотр прибором</div>
      <div class="action-grid">${toolsHtml}</div>
      <div class="subhead">2 · Что делаем? ${needMet ? '<span class="ok-text">улики собраны</span>' : ''}</div>
      <div class="action-grid">${c.actions.map(a => {
        const wasTried = tried.has(a.id);
        const locked = a.ok && !needMet;
        return `<button class="action-card ${wasTried && !a.ok ? '' : ''}" data-case-act="${a.id}" ${wasTried ? 'disabled' : ''}>
          <span class="action-ico">${wasTried ? '✕' : a.icon}</span>
          <span class="action-main"><span class="action-title">${a.title}</span><span class="action-sub">${locked ? 'Сначала: ' + c.needText : (wasTried ? 'Уже проверили — не помогло' : a.sub)}</span></span>
          <span class="action-cost">${a.cost} б.</span>
        </button>`;
      }).join('')}</div>`;
    body.querySelectorAll('[data-inspect]').forEach(b => b.addEventListener('click', () => this.inspectTool(b.dataset.inspect)));
    const mk = body.querySelector('[data-mark-ui]');
    if (mk) mk.addEventListener('click', () => this.markInterference());
    body.querySelectorAll('[data-case-act]').forEach(b => b.addEventListener('click', () => this.chooseCaseAction(b.dataset.caseAct)));
    this._updateCaseBatteryLine();
  }

  _updateCaseBatteryLine() {
    const el = document.getElementById('batt-case-line');
    if (!el || !this.state || this.state.missionId !== 'm3' || this.state.caseState.index !== 2) return;
    const central = this.state.stations.find(s => s.padId === 'p2');
    const cs = this.state.caseState;
    if (!central || !this.state.env.mainsFail || !this.state.env.mainsFail.active) return;
    const simH = central.batteryPct / 100 * 3.67;
    el.innerHTML = `<div class="info-box ${cs.powerChecked ? 'ok' : 'warn'}" style="margin:4px 0">${cs.powerChecked ? `🔋 <b>Шкаф БС-2 Ветров:</b> сеть 230 В пропала, шина −48 В от АКБ · заряд <b>${Math.round(central.batteryPct)}%</b> (≈ ${simH.toFixed(1)} ч). Питание RRH и BBU в норме — нужен генератор до посадки батарей.` : 'На БС-2 Ветров горит MAINS_FAIL — проверь телеметрию шкафа, чтобы узнать остаток АКБ.'}</div>`;
  }

  renderActions() {
    const st = this.state;
    const box = document.getElementById('stage-actions');
    if (st.city) {
      box.innerHTML = `<button class="btn btn-ghost" data-city-mode>${st.mapTool === 'place' ? '∡ Замер сигнала' : '+ Ставить станции'}</button>`;
      box.querySelector('[data-city-mode]').onclick = () => {
        if (st.stage !== 'map') this.setStage('map');
        this.setMapTool(st.mapTool === 'place' ? 'measure' : 'place');
      };
      return;
    }
    if (st.missionId === 'm1') {
      const b = st.build;
      if (b.powerOn) {
        box.innerHTML = `<button class="btn btn-ghost" data-a="fact">💡 Почему заработало?</button>${st.stage === 'map' ? '<button class="btn btn-accent btn-big" data-a="finish">✓ Закрыть смену</button>' : '<button class="btn btn-accent btn-big" data-a="tomap">🗺 Увидеть связь у домов →</button>'}`;
      } else {
        const ready = b.placed.size === BUILD_STEPS.length && b.cables.size === CABLE_STEPS.length;
        box.innerHTML = `<button class="btn btn-accent btn-big" data-a="commission" ${ready ? '' : 'disabled'}>⚡ Проверить и включить</button>`;
      }
    } else if (st.missionId === 'm2') {
      box.innerHTML = `<button class="btn btn-ghost" data-a="place">⌖ Ставить кликом: ${st.placeMode ? 'ВКЛ' : 'ВЫКЛ'}</button><button class="btn btn-accent btn-big" data-a="submit" ${st.stations.length ? '' : 'disabled'}>${trainingFiberDone(st)?'✓ Проверить сеть':'✓ Проверить сеть · практика оптики'}</button>`;
    } else if (st.missionId === 'm3') {
      box.innerHTML = `<button class="btn btn-ghost" data-a="why">Почему не reboot?</button><button class="btn btn-primary" data-a="map">🗺 Карта района</button>`;
    } else {
      const rpMode = st.mapTool === 'repeater';
      box.innerHTML = `<button class="btn btn-ghost ${rpMode ? 'active' : ''}" data-a="rp-place">${rpMode ? '✕ Закончить перенос (Esc)' : '⌖! Репитер на карте'}</button><button class="btn btn-ghost" data-a="place">⌖ Ставить БС: ${st.mapTool === 'place' ? 'ВКЛ' : 'ВЫКЛ'}</button><button class="btn btn-primary" data-a="summary">✓ Снимок полигона</button>`;
    }
    box.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'commission') this.commission();
      else if (a === 'tomap') this.setStage('map');
      else if (a === 'finish') this.finishM1();
      else if (a === 'fact') showFact('rrh');
      else if (a === 'place') {
        if (st.missionId === 'sandbox') {
          const next = st.mapTool === 'place' ? 'measure' : 'place';
          this.setMapTool(next);
          toast(next === 'place' ? 'Клик по сухому месту или «+» поставит станцию' : 'Режим замера: клик по карте покажет RSRP, SINR и профиль луча', 'info');
        } else {
          st.placeMode = !st.placeMode; st.mapTool = st.placeMode ? 'place' : 'measure';
          this.renderActions(); this.renderToolbar();
          toast(st.placeMode ? 'Клик по сухому месту или «+» поставит станцию' : 'Режим замера: клик по карте покажет сигнал и профиль луча', 'info');
        }
      }
      else if (a === 'rp-place') this.setMapTool(st.mapTool === 'repeater' ? 'place' : 'repeater');
      else if (a === 'submit') this.submitM2();
      else if (a === 'why') showFact('bars');
      else if (a === 'map') this.setStage('map');
      else if (a === 'summary') this.finishSandbox();
    }));
  }

  renderToolbar() {
    const st = this.state;
    const box = document.getElementById('canvas-toolbar');
    box.classList.toggle('city-toolbar', st.city && st.stage === 'map');
    const label = (full, short) => st.city ? `<span class="full-label">${full}</span><span class="short-label">${short}</span>` : full;
    if (st.stage === 'map') {
      const wx = st.env.weather || 'clear';
      const fiberEndpoints=fiberNodes(st),fiberTarget=st.stations.find(n=>n.id===st.selectedBsId)||st.stations[0];
      const fiberOptions=(selected)=>fiberEndpoints.map(n=>`<option value="${escapeHtml(n.id)}" ${n.id===selected?'selected':''}>${escapeHtml(n.name||n.id)}</option>`).join('');
      const bandOptions=[...new Set(st.stations.map(s=>formatFor(s).freqMHz))].sort((a,b)=>a-b);
      if(st.mapBand && st.mapBand!=='all' && !bandOptions.includes(Number(st.mapBand)))bandOptions.push(Number(st.mapBand));
      box.innerHTML = `
        ${st.city?`<button class="tool-btn" data-infrastructure>${st.broadcast?'📡 РРЛ / MMDS · ТВ и радио':'☎ Терминалы / транспорт'}${st.infraDraft?' · Завершить оптику':''}</button><div class="tool-group band-filter"><label>Диапазон <select data-map-band aria-label="Диапазон карты"><option value="all">Все диапазоны</option>${bandOptions.map(f=>`<option value="${f}" ${String(st.mapBand)===String(f)?'selected':''}>${f} МГц · ${st.stations.filter(s=>formatFor(s).freqMHz===f).length} БС</option>`).join('')}</select></label><span data-band-summary>${(st.mapEval||st.evalRes)?.coveredKm2?.toFixed(2)||'0'} км² · ${(st.mapEval||st.evalRes)?.covPct||0}% суши</span>${st.broadcast?'<span class="broadcast-legend" title="Зелёный — запас уровня ≥20 дБ, SINR ≥30 дБ для аналога или на 10 дБ выше порога цифры, дифракция <10 дБ; жёлтый — приём без такого запаса; оранжевый — ниже порога; синий — слабый сигнал, приём не гарантирован. Внешняя зона приближённая, сетка 2 км.">🟢 Уверенно · 🟡 На границе · 🟠 Ниже порога · 🔵 Слабо</span>':''}</div>`:''}
        ${st.city&&st.allowPlace&&isCellularFormat(st.nextFormatId)?`<button class="tool-btn ${stationTemplateReady(st.stationTemplate)?'':'accent'}" data-station-workshop>${stationTemplateReady(st.stationTemplate)?'✓ Шаблон БС':'⚒ Собрать шаблон БС'}</button>`:''}
        ${st.missionId!=='m1'?`<button class="tool-btn ${st.fiberPicker||st.infraDraft?'active accent':''}" data-map-fiber ${st.infraDraft?'disabled':''}>⌁ Оптика</button>`:''}
        ${st.fiberPicker&&!st.infraDraft?`<form class="fiber-route-picker" data-fiber-picker aria-label="Новая оптическая линия">
          <b>1 · Выберите узлы</b>
          <label>Откуда<select data-map-fiber-from>${st.city?fiberOptions('core'):`<option value="core">Узел связи</option>`}</select></label>
          <label>Куда<select data-map-fiber-to>${fiberOptions(fiberTarget?.id)}</select></label>
          <label>Прокладка<select data-map-fiber-deployment><option value="overhead">Воздушная</option><option value="underground">Подземная</option></select></label>
          <button class="tool-btn accent" type="submit" ${fiberEndpoints.length<2?'disabled':''}>Начать трассу</button>
          <button class="tool-btn" type="button" data-map-fiber-close>Закрыть</button>
          <small>${fiberEndpoints.length<2?'Сначала поставьте станцию на карте.':'2 · Клики по карте — изгибы. До 20 км суши за линию; море без лимита, тариф ×5. 3 · Нажмите на подсвеченный конечный узел — кабель подключён.'}</small>
        </form>`:''}
        ${st.infraDraft?`<div class="tool-group fiber-draft-tools" role="group" aria-label="Прокладка оптики"><span>Оптика · ${escapeHtml(fiberEndpoints.find(n=>n.id===st.infraDraft.from)?.name||st.infraDraft.from)} → ${escapeHtml(fiberDraftTarget(st)?.name||st.infraDraft.to)} · ${routeStats(st.infraDraft.points).km.toFixed(2)} км · ${st.infraDraft.points.length} точек</span><small>Клик — изгиб · конечный узел — подключить · Esc — отмена</small><button class="tool-btn accent active" data-fiber-finish ${st.missionId==='m2'&&st.infraDraft.points.length<2?'disabled':''}>✓ Завершить оптику</button><button class="tool-btn" data-fiber-undo ${st.infraDraft.points.length<2?'disabled':''}>↶ Убрать точку</button><button class="tool-btn" data-fiber-cancel>✕ Отменить</button></div>`:''}
        <div class="tool-group" aria-label="Масштаб карты" title="Колесо мыши или жест двумя пальцами — масштаб; перетаскивание — перемещение">
          <button class="tool-btn" data-map-zoom="out" aria-label="Отдалить карту" title="Отдалить">−</button>
          <button class="tool-btn" data-map-zoom="in" aria-label="Приблизить карту" title="Приблизить">+</button>
          ${st.city ? `<button class="tool-btn" data-map-zoom="city" title="Показать Приморский край и соседние территории">${label('Весь регион', 'Регион')}</button>` : ''}
          <button class="tool-btn" data-map-zoom="reset" title="${st.city ? 'Приблизить Первую Речку' : 'Вернуться к учебному полигону'}">${st.city ? label('Первая Речка', '1-я Речка') : 'Полигон'}</button>
        </div>
        <div class="tool-group">
          ${st.allowPlace ? `<button class="tool-btn accent ${st.mapTool !== 'measure' && st.mapTool !== 'repeater' && st.placeMode ? 'active' : ''}" data-t="place">${st.broadcast?label('+ Передатчик','+ РП'):st.city ? label('+ Поставить', '+ БС') : '⌖ Поставить'}</button><button class="tool-btn ${st.mapTool === 'measure' || (!st.placeMode && st.mapTool !== 'repeater' && st.mapTool !== 'phone') ? 'active' : ''}" data-t="measure">${label('∡ Замер', 'Замер')}</button>${st.missionId === 'sandbox' && !st.city ? `<button class="tool-btn ${st.mapTool === 'repeater' ? 'active' : ''}" data-t="repeater" title="Перенести «серый» репитер кликом по карте">⌖! Репитер</button>` : ''}` : ''}
          ${st.city && (st.retro||st.fullSandbox) ? `<button class="tool-btn ${st.mapTool === 'phone' ? 'active' : ''}" data-t="phone">☎ Линия</button>` : ''}
        </div>
        <div class="tool-group">
          <button class="tool-btn ${st.overlay === 'coverage' ? 'active' : ''}" data-ov="coverage">Покрытие</button>
          <button class="tool-btn ${st.overlay === 'quality' ? 'active' : ''}" data-ov="quality">${label('Качество SINR', 'SINR')}</button>
          <button class="tool-btn ${st.overlay === 'terrain' ? 'active' : ''}" data-ov="terrain">Рельеф</button>
        </div>
        ${!st.city && st.missionId !== 'm1' ? `<div class="tool-group">
          <button class="tool-btn wx-btn ${wx === 'clear' ? 'active' : ''}" data-wx="clear" title="Ясно" aria-label="Ясно"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="8" cy="8" r="3"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6L13 13M13 3l-1.4 1.4M4.4 11.6L3 13"/></svg></button>
          <button class="tool-btn wx-btn ${wx === 'rain' ? 'active' : ''}" data-wx="rain" title="Дождь · мокрая листва" aria-label="Дождь"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 9.5h8a2.5 2.5 0 0 0 0-5A3.5 3.5 0 0 0 5.3 5 2.3 2.3 0 0 0 4 9.5Z"/><path d="M5 11.5 4.3 13M8.5 11.5l-.7 1.5M12 11.5l-.7 1.5"/></svg></button>
          <button class="tool-btn wx-btn ${wx === 'wetsnow' ? 'active' : ''}" data-wx="wetsnow" title="Мокрый снег · сильнее на 5G" aria-label="Мокрый снег"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 9h8a2.5 2.5 0 0 0 0-5A3.5 3.5 0 0 0 5.3 4.5 2.3 2.3 0 0 0 4 9Z"/><path d="M5 11v2M8 11v2M11 11v2M4.4 12h1.2M7.4 12h1.2M10.4 12h1.2"/></svg></button>
        </div>` : ''}`;
      box.querySelector('[data-station-workshop]')?.addEventListener('click',()=>openStationWorkshop(this));
      box.querySelector('[data-map-fiber]')?.addEventListener('click',()=>{st.fiberPicker=!st.fiberPicker;this.renderToolbar();if(st.fiberPicker)this.say('Оптика: выберите начальный и конечный узлы прямо над картой, затем нажмите «Начать трассу».');});
      box.querySelector('[data-map-fiber-close]')?.addEventListener('click',()=>{st.fiberPicker=false;this.renderToolbar();});
      box.querySelector('[data-fiber-picker]')?.addEventListener('submit',e=>{e.preventDefault();this.startMapFiber(box.querySelector('[data-map-fiber-from]').value,box.querySelector('[data-map-fiber-to]').value,box.querySelector('[data-map-fiber-deployment]').value);});
      box.querySelector('[data-fiber-finish]')?.addEventListener('click',()=>{try{finishFiberDraft(st,this.terrain);this.recompute();this.renderToolbar();this.say('Оптика проложена! Выбранные узлы соединены кабелем.');}catch(error){toast(escapeHtml(error.message),'warn');}});
      box.querySelector('[data-fiber-undo]')?.addEventListener('click',()=>{undoFiberPoint(st);this.renderToolbar();if(st.missionId==='m2')this.renderTools();});
      box.querySelector('[data-fiber-cancel]')?.addEventListener('click',()=>{st.infraDraft=null;this.renderToolbar();if(st.missionId==='m2')this.renderTools();this.say('Прокладка оптики отменена.');});
      box.querySelector('[data-infrastructure]')?.addEventListener('click',()=>openInfrastructure(this));
      box.querySelector('[data-map-band]')?.addEventListener('change',e=>{st.mapBand=e.target.value;this.recompute({keepTools:true});this.renderToolbar();});
      box.querySelectorAll('[data-map-zoom]').forEach(b => b.addEventListener('click', () => { const r = this.canvas.getBoundingClientRect(); const action = b.dataset.mapZoom; if (action === 'city') this.mapView.showCity(); else if (action === 'reset') this.mapView.resetView(); else this.mapView.zoomAt(action === 'in' ? 1.5 : 1 / 1.5, r.width / 2, r.height / 2); this._cardPosKey = ''; this.renderMapCard(); }));
      box.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => { this.setMapTool(b.dataset.t); if (st.city) this.renderTools(); }));
      box.querySelectorAll('[data-ov]').forEach(b => b.addEventListener('click', () => { st.overlay = b.dataset.ov; this.renderToolbar(); }));
      box.querySelectorAll('[data-wx]').forEach(b => b.addEventListener('click', () => {
        if(st.city)return;
        st.env.weather = b.dataset.wx;
        this._markSandbox('weather');
        this.log(`Погода: ${b.dataset.wx === 'clear' ? 'ясно' : (b.dataset.wx === 'rain' ? 'дождь' : 'мокрый снег')}`, 'radio');
        this.recompute(); this.renderToolbar();
      }));
    } else if (st.stage === 'profile') {
      box.innerHTML = `<div class="tool-group"><button class="tool-btn active" data-p="back">‹ К карте</button>${st.missionId === 'm3' && st.caseState.index === 2 ? '<button class="tool-btn" data-p="otdr">∿ Рефлектограмма OTDR</button><button class="tool-btn" data-p="prof">⛰ Профиль луча</button>' : ''}</div>`;
      box.querySelector('[data-p="back"]').addEventListener('click', () => this.setStage('map'));
      const o = box.querySelector('[data-p="otdr"]');
      if (o) o.addEventListener('click', () => { st.instrument = 'otdr'; this.inspectTool('otdr'); });
      const pr = box.querySelector('[data-p="prof"]');
      if (pr) pr.addEventListener('click', () => { st.instrument = 'profile'; });
    } else if (st.stage === 'sdr') {
      const chips = SDR_BANDS.filter(b => this._sdrBandAllowed(b)).map(b => `<button type="button" class="tool-btn sdr-band-inline" data-sdr-band="${b.id}" aria-pressed="false">${b.short}</button>`).join('');
      box.innerHTML = `<div class="tool-group sdr-toolbar-bands" role="group" aria-label="Диапазон обзора SDR">${chips}</div><div class="tool-group"><button type="button" class="tool-btn" data-s="rx" aria-pressed="false">Слушать VFO</button><button class="tool-btn" data-s="snap">◎ Навести на пик</button><button class="tool-btn" data-s="zin">＋ Ближе</button><button class="tool-btn" data-s="zout">− Шире</button>${st.missionId === 'm3' && st.caseState.index === 0 && !st.caseState.markerOk ? '<button class="tool-btn accent active" data-s="mark">⌖ Это помеха!</button>' : ''}</div>`;
      box.querySelectorAll('[data-sdr-band]').forEach(b => b.addEventListener('click', () => this.selectSdrBand(b.dataset.sdrBand)));
      box.querySelector('[data-s="rx"]').addEventListener('click', () => this.toggleRxAudio());
      box.querySelector('[data-s="snap"]').addEventListener('click', () => this.spectrum.snapToPeak());
      box.querySelector('[data-s="zin"]').addEventListener('click', () => this.spectrum.zoom(0.72));
      box.querySelector('[data-s="zout"]').addEventListener('click', () => this.spectrum.zoom(1.35));
      const mk = box.querySelector('[data-s="mark"]');
      if (mk) mk.addEventListener('click', () => this.markInterference());
      this._syncSdrChrome(true);
    } else {
      box.innerHTML = `<div class="tool-group"><span class="tool-btn" style="cursor:default">🗼 Полигон «Сопка Тихая» · опора 35 м · безопасный монтаж</span></div>`;
    }
  }

  // ---- Level 1 ----
  placeBuildStep(id) {
    const st = this.state, b = st.build;
    if (st.missionId !== 'm1' || b.powerOn) return;
    const step = BUILD_STEPS.find(s => s.id === id);
    if (!step) return;
    if (b.placed.has(id)) {
      toast(step.done, 'ok', step.fact);
      return;
    }
    b.placed.add(id);
    b.selectedStep = (BUILD_STEPS.find(s => !b.placed.has(s.id)) || {}).id || null;
    this.audio.blip('place');
    this.log(`Установлено: ${step.title} (−${step.cost} б.)`, 'ok');
    const left = BUILD_STEPS.length - b.placed.size;
    if (left > 0) {
      this.say(`${step.fact} Осталось узлов: ${left}.`);
    } else {
      this.say('Железо на месте! Теперь собери цепочку кабелей: нажимай подсвеченную строку «Антенны → RRH» справа или кликай по подсказке на мачте.');
      this.log('Монтаж узлов завершён → переходим к коммутации', 'radio');
    }
    this.renderAll();
  }

  connectNextCable() {
    const st = this.state, b = st.build;
    if (b.placed.size < BUILD_STEPS.length || b.nextCableIndex >= CABLE_STEPS.length || b.powerOn) return;
    const c = CABLE_STEPS[b.nextCableIndex];
    b.cables.add(c.id);
    b.nextCableIndex++;
    this.audio.blip('click');
    this.log(`Подключено: ${c.short} · ${c.loss}`, 'ok');
    this.say(b.nextCableIndex < CABLE_STEPS.length ? `${c.why} Дальше: «${CABLE_STEPS[b.nextCableIndex].short}».` : 'Все четыре связи собраны! Жми большую кнопку «⚡ Проверить и включить» внизу — проведём приёмку как на реальном ПНР.');
    this.renderAll();
  }

  commission() {
    const st = this.state, b = st.build;
    if (b.powerOn || b.placed.size < BUILD_STEPS.length || b.cables.size < CABLE_STEPS.length) return;
    b.testsRun = true;
    this.audio.blip('ok');
    this.log('Тест КСВ секторов A/B/C: 1,18 / 1,21 / 1,16 (< 1,5) — OK', 'ok');
    this.log('Оптический бюджет CPRI: −4,1 dBm · РРЛ RSL −48 dBm · АКБ 100% — OK', 'ok');
    b.powerOn = true;
    const p = PADS[0];
    const bs = this.makeStation(p.x, p.y, { padId: 'p1', name: 'Учебная БС', mastH: 35, freqMHz: 1800, baseCost: 0, prewired: false });
    st.stations = [bs];
    st.selectedBsId = bs.id;
    this.spectrum.setVfo(1803);
    this.say('Есть эфир! КСВ 1,18 — почти вся мощность ушла в антенну, а не обратно в передатчик. Переключаю на карту: смотри, как зажглись палочки у школы и улиц.');
    this.callout('✓ ON AIR · Базовая станция включена', 'КСВ 1,18 · оптика в норме · резерв АКБ ~3 ч 40 мин', 3000);
    this.recompute();
    this.renderTabs();
    this.later(() => { if (this.state === st && !isModalOpen()) { this.setStage('map'); this.renderActions(); } }, 1400);
    this.later(() => { if (this.state === st && !st.finished && !isModalOpen()) this.finishM1(); }, 3400);
  }

  finishM1() {
    const st = this.state;
    if (st.finished) return;
    st.finished = true;
    const left = st.mission.budget - this.spent();
    const independent = Math.max(20, 80 - st.hintsUsed * 20);
    const breakdown = [
      { label: 'Все 6 узлов на месте', pct: 100, pts: 100 },
      { label: 'Цепочка ВЧ → оптика → BBU', pct: 100, pts: 90 },
      { label: 'КСВ, резерв АКБ и доступ', pct: 100, pts: 80 },
      { label: 'Самостоятельность и смета', pct: independent, pts: independent + Math.min(20, left * 5) },
    ];
    this._finish({
      breakdown,
      learnedTitle: 'Почему «мозг» внизу, а приёмопередатчики наверху',
      learnedText: 'RRH стоят рядом с антеннами на мачте, чтобы не терять мощность в длинном ВЧ-кабеле; вниз к системному блоку BBU в климатшкафу идёт оптика. АКБ держат узел несколько часов без света, а КСВ < 1,5 подтверждает, что разъёмы и джамперы не возвращают мощность назад.',
      careerTitle: 'Техник по монтажу и ПНР базовых станций',
      careerText: 'Собирает опоры, вешает панели и RRH, обжимает джамперы, подключает шкаф и АКБ, прогоняет тесты КСВ и сдаёт сектор в эксплуатацию.',
      careerStudy: 'группа СПО 11.02.00 · монтаж и обслуживание оборудования связи',
      insight: 'RRH вешают под антенной: короткий джампер < 1 дБ, вниз к BBU — оптика. КСВ 1,18!',
      roleLine: 'Эта роль в телекоме: техник монтажа и пусконаладки БС → инженер ПНР (старт после колледжа, группа 11.02.00).',
      challenge: 'соберёшь БС без единой подсказки?',
      nextId: 'm2', nextLabel: 'Уровень 2 · Связь в посёлок →',
    });
  }

  // ---- Level 2 ----
  placeStationAt(x, y, pad = null) {
    const st = this.state;
    if (!st.allowPlace) return;
    if (st.stations.length >= st.maxStations) {
      toast(`На этой смене лимит ${st.maxStations} станции(й) — убери лишнюю или перенастрой текущие`, 'warn');
      return;
    }
    if (this.terrain.isWater(x, y)) { toast('В бухте опору не поставить — выбери сушу выше береговой линии', 'warn'); return; }
    if (st.stations.some(s => Math.hypot(s.x - x, s.y - y) < 0.35)) { toast('Слишком близко к уже стоящей вышке — отойди хотя бы на 350 м', 'warn'); return; }
    const b = this.terrain.buildingAt(x, y);
    if (b && b.mat !== 'house') { toast(`Точка занята объектом «${b.name}» — поставь на площадку рядом`, 'warn'); return; }
    if(needsStationTemplate(st,st.nextFormatId||'lte1800')){openStationWorkshop(this);return;}
    const baseCost = pad ? pad.cost : 34;
    const bs = this.makeStation(x, y, { padId: pad ? pad.id : null, baseCost, siteName: pad ? pad.name : 'Полевая площадка', formatId: st.nextFormatId || 'lte1800' });
    applyStationTemplate(bs,st.stationTemplate);
    st.stations.push(bs);
    if (st.missionId === 'sandbox') { st.sandbox.preset = 'custom'; this._markSandbox('build'); }
    st.selectedBsId = bs.id;
    st.selectedClusterId = null;
    st.measurePoint = null;
    if (!st.stations.some(o => o.id !== bs.id)) st.antennaCat = st.antennaCat || 'mount';
    this._cardPosKey = '';
    this.audio.blip('place');
    this.recompute();
    const bh = bs.backhaul;
    this.log(`${bs.name} (${formatFor(bs).label}) на ${pad ? pad.name : 'своей площадке'}: ${this.stationCost(bs)} б. · ${bh && bh.ok ? (bh.type === 'rrl' ? 'радиомост до ядра' : 'оптика вдоль дороги') : '⚠ нет канала до ядра'}`, bh && bh.ok ? 'ok' : 'warn');
    const left = st.mission.budget - this.spent();
    if (st.missionId !== 'sandbox' && left < 0) toast(`Бюджет ушёл в минус на ${-left} б.`, 'warn', 'Выбери более экономный формат в «3 · Диапазон», 30 м вместо 40 м или убери лишний узел.');
    else this.say(this.nextAdvice() + (st.stations.length === 1 && !st.mapCardOpen ? ' Кликни по самой вышке — те же 4 категории откроются прямо рядом с ней на карте.' : ''));
    if (window.innerWidth <= 900) {
      document.getElementById('app').dataset.mobileDock = 'center';
      document.querySelectorAll('#mobile-nav [data-dock]').forEach(o => o.classList.toggle('active', o.dataset.dock === 'center'));
    }
  }

  removeStation(id) {
    const st = this.state;
    const s = st.stations.find(o => o.id === id);
    if (!s) return;
    if(st.stations.some(o=>o.cellularHostId===id))return toast('Сначала удалите дополнительные модули площадки','warn');
    st.stations = st.stations.filter(o => o.id !== id);
    st.selectedBsId = st.stations.length ? st.stations[st.stations.length - 1].id : null;
    if (st.missionId === 'sandbox') {
      st.sandbox.preset = 'custom';
      this._markSandbox('build');
      if (st.env.mainsFail && st.env.mainsFail.targetId === id) st.env.mainsFail = null;
    }
    this._cardPosKey = '';
    this.log(`${s.name} демонтирована — смета ${this.spent()} б.`, 'info');
    this.recompute();
    this.say(this.nextAdvice());
  }

  nextAdvice() {
    const st = this.state, ev = st.evalRes;
    const sandbox = st.missionId === 'sandbox';
    if (!st.stations.length) return sandbox
      ? 'Карта пустая: выбери формат следующей БС справа и кликни «+» на сопке или сухую точку — смета без потолка, до 6 станций.'
      : 'Кликни по кружку «+» на сопке: первая вышка сразу покажет, куда достаёт сигнал.';
    if(st.missionId==='m2'&&!trainingFiberDone(st))return st.infraDraft?'Оптика: поставьте изгиб кликом по карте, затем нажмите на конечную БС или «Завершить оптику» сверху.':'Связь уже может работать через автоматический РРЛ или оптику. Осталось отдельное упражнение: нарисуйте оптику вручную — выберите БС → начало → изгиб → конечная БС.';
    const left = st.mission.budget - this.spent();
    if (!sandbox && left < 0) return `Смета превышена на ${-left}: в «1 · Установка» верни 30 м вместо 40 м, в «3 · Диапазон» выбери 4G 1800 без надбавки или убери лишний узел.`;
    const badBh = ev.stations.find(s => !s.online);
    if (badBh) return `${badBh.name} не в сети: ${badBh.onBattery && badBh.batteryPct <= 0 ? 'сели АКБ — верни свет или нажми «Сбросить аварии»' : (badBh.backhaul ? badBh.backhaul.reason : 'нет канала')}. Попробуй другую высоту/площадку или транспорт.`;
    const ov = ev.stations.find(s => s.overloaded && !formatFor(s).voiceOnly);
    if (ov) {
      const trafficPct = Math.round((st.env.trafficScale || 1) * 100);
      return `Палочки появились, но ${ov.name} перегружена при трафике ${trafficPct}% (${ov.loadMbps}/${ov.capMbps} Мбит/с). Поставь ещё БС ближе к домам, выбери полосу шире (4G 2600 / 5G 3500) в «3 · Диапазон»${sandbox && trafficPct > 100 ? ' или верни нагрузку к 100% во вкладке «Нагрузка и аварии»' : ''}.`;
    }
    const sch = ev.clusters.find(c => c.id === 'school'), fap = ev.clusters.find(c => c.id === 'fap');
    if (sch.centerRes.voiceOnly || fap.centerRes.voiceOnly || ev.qualPct < 40 && ev.covPct >= 85) {
      return `Голосовые стандарты дают дальний голос и SMS, но качество данных ${ev.qualPct}%. Переключи ключевые опоры на 4G/5G в «3 · Диапазон» или добавь широкополосную БС у школы, ФАПа и ЖК.`;
    }
    if (!fap.ok) return `ФАП на востоке ещё закрыт: ${fap.centerRes.reason}. Гребень Сопки Ветров или восточная опора смотрят по обе стороны хребта.`;
    if (!sch.ok) return `Школе не хватает уверенного сигнала: ${sch.centerRes.reason}. Проверь западную сопку рядом со школой.`;
    const worst = ev.clusters.filter(c => c.id !== 'school' && c.id !== 'fap').sort((a, b) => a.onlineRatio - b.onlineRatio)[0];
    if (ev.covPct >= 90 && ev.qualPct >= 85 && ev.capOk) {
      const wet = this.terrain.evaluate(st.stations, { ...st.env, weather: 'wetsnow' });
      if (sandbox) {
        const trafficPct = Math.round((st.env.trafficScale || 1) * 100);
        return `Стенд держит трафик ${trafficPct}%: покрытие ${ev.covPct}%, качество ${ev.qualPct}%, смета ${this.spent()} б. Сохрани раскладку кнопкой «✓ Сохранить» или подними нагрузку / перенеси репитер в «Нагрузка и аварии».`;
      }
      return `Все условия выполнены: покрытие ${ev.covPct}%, качество ${ev.qualPct}%! Можно жать «✓ Проверить сеть». ${wet.covPct >= 90 && wet.qualPct >= 85 && wet.capOk ? 'Даже в мокрый снег есть запас — шанс на максимум звёзд.' : 'Хочешь третью звезду — включи «Мокрый снег» на панели сверху: запас пока на грани.'}`;
    }
    if (worst && worst.onlineRatio < 0.75) return `Уже ${ev.covPct}% жителей онлайн. Слабее всего: ${worst.icon} ${worst.short} — ${worst.reason}. Кликни по этой подписи на карте, чтобы увидеть луч.`;
    return `Покрытие ${ev.covPct}%, качество ${ev.qualPct}%. Добавь вторую станцию на другом краю или подними опору до 40 м там, где мешает сопка.`;
  }

  submitM2() {
    const st = this.state, ev = st.evalRes;
    if(!trainingFiberDone(st)){
      const message=st.infraDraft?'Закончите ручную трассу: добавьте изгиб, затем нажмите на подсвеченную БС или «Завершить оптику».':'Сеть уже может работать через автоматический транспорт. Для зачёта осталось отдельное упражнение — вручную проложить оптику от узла к БС.';
      this.say(message);this.audio.blip('warn');
      if(window.innerWidth<=900)document.getElementById('app').dataset.mobileDock='right';
      document.querySelector('.fiber-lesson')?.scrollIntoView({block:'nearest'});
      document.querySelector('[data-training-fiber-start]')?.focus({preventScroll:true});
      toast('Не завершена практика ручной прокладки оптики','warn',message);return;
    }
    const sch = ev.clusters.find(c => c.id === 'school'), fap = ev.clusters.find(c => c.id === 'fap');
    const left = st.mission.budget - this.spent();
    const ok = trainingFiberDone(st) && ev.covPct >= 90 && ev.qualPct >= 85 && ev.capOk && sch.ok && fap.ok && left >= 0;
    if (!ok) {
      this.audio.blip('warn');
      const ov = ev.stations.find(s => s.overloaded);
      if (ov) { st.selectedBsId = ov.id; st.overlay = 'quality'; }
      else if (!fap.ok || !sch.ok) { const c = !fap.ok ? fap : sch; st.selectedClusterId = c.id; st.measurePoint = { x: c.x, y: c.y, label: c.short }; }
      this.say(this.nextAdvice());
      this.recompute(); this.renderToolbar();
      toast('Сеть почти готова — посмотри подсказку наставника внизу', 'warn', `Покрытие ${ev.covPct}% (нужно 90) · качество ${ev.qualPct}% (нужно 85) · бюджет ${left >= 0 ? 'ок' : 'минус ' + (-left)} · оптика ${trainingFiberDone(st)?'подключена':'нужно проложить'}`);
      return;
    }
    const wet = this.terrain.evaluate(st.stations, { ...st.env, weather: 'wetsnow' });
    const wetPass = wet.covPct >= 90 && wet.qualPct >= 85 && wet.capOk;
    this.finishM2({ wetPass, wet });
  }

  finishM2({ wetPass, wet }) {
    const st = this.state, ev = st.evalRes;
    if (st.finished) return;
    st.finished = true;
    const left = Math.max(0, st.mission.budget - this.spent());
    const covPts = clamp(Math.round(70 + (ev.covPct - 90) * 4), 70, 110);
    const qualPts = clamp(Math.round(60 + (ev.qualPct - 85) * 2), 60, 90);
    const budgetPts = clamp(Math.round(20 + left * 2), 20, 70);
    const marginPts = wetPass ? 50 : clamp(Math.round((wet.qualPct - 70) * 2), 10, 45);
    const indPts = Math.max(10, 40 - st.hintsUsed * 10);
    this._finish({
      breakdown: [
        { label: `Покрытие ${ev.covPct}% жителей`, pct: covPts / 1.1, pts: covPts },
        { label: `Чистота и ёмкость ${ev.qualPct}%`, pct: qualPts / 0.9, pts: qualPts },
        { label: `Экономия сметы (осталось ${left})`, pct: budgetPts / 0.7, pts: budgetPts },
        { label: wetPass ? 'Запас на мокрый снег ✓' : 'Запас на непогоду (частично)', pct: marginPts * 2, pts: marginPts },
        { label: 'Самостоятельность', pct: indPts * 2.5, pts: indPts },
      ],
      headline: wetPass ? 'Первая Речка онлайн — и в мокрый снег тоже!' : 'Первая Речка получило устойчивую связь!',
      subline: wetPass ? 'Сеть прошла дополнительную проверку в приморский мокрый снег' : 'Школа и ФАП на связи; для третьей звезды можно добавить запас на мокрый снег',
      learnedTitle: 'Высота решает тень, диапазон — дальность и «трубу»',
      learnedText: 'Сопка закрывает волну, как гора закрывает лампочку: поэтому важны высота опоры (30–40 м) и место на гребне. 4G 1800 МГц достаёт дальше через лес, а 5G 3500 МГц даёт большую вечернюю ёмкость у плотных кварталов. Лес, мокрый снег и стекло-металл съедают запас децибел.',
      careerTitle: 'Инженер радиопланирования / радиодоступа (RAN)',
      careerText: 'Выбирает площадки, высоту, азимуты и наклон секторов, считает бюджет линии RSRP/SINR и следит, чтобы хватило и покрытия, и ёмкости.',
      careerStudy: '11.02.15 «Инфокоммуникационные сети и системы связи» → практика RAN',
      insight: `Покрытие ${ev.covPct}%, качество ${ev.qualPct}%, смета ${this.spent()}/100${wetPass ? ' · держит мокрый снег!' : '.'}`,
      roleLine: 'Эта роль в телекоме: инженер радиодоступа / планирования 4G·5G (11.02.15 «Инфокоммуникационные сети и системы связи»).',
      challenge: `я покрыл(а) Первая Речка на ${ev.covPct}% за ${this.spent()} из 100 б. — уложишься дешевле?`,
      nextId: 'm3', nextLabel: 'Уровень 3 · Почему пропал сигнал? →',
    });
  }

  // ---- Level 3 ----
  inspectTool(tool) {
    const st = this.state, cs = st.caseState, c = this.currentCase();
    if (!c) return;
    this.audio.blip('click');
    if (tool === 'spectrum') {
      cs.toolSeen = true;
      this.spectrum.resetView(1805, 30, 1802);
      this.spectrum.hintRogue = true;
      this.setStage('sdr');
      this.say(c.coachAfterTool);
      this.log('SDR осмотр: широкий блок БС 1803 МГц + чужой нестабильный горб ~1809,4 МГц со «звоном»', 'warn');
    } else if (tool === 'rrl') {
      cs.toolSeen = true; cs.rrlInspected = true;
      if (st.env.crane && !cs.craneStopped) { st.env.crane.boomUp = true; st.craneHoldUp = 3.2; this.recompute(); }
      st.highlightRrl = true;
      st.instrument = 'profile';
      const p2 = this.state.stations.find(s => s.padId === 'p2');
      const p3 = this.state.stations.find(s => s.padId === 'p3');
      st.selectedBsId = p2 ? p2.id : st.selectedBsId;
      st.measurePoint = p3 ? { x: p3.x, y: p3.y, label: 'БС-4 · Восток (РРЛ)' } : { x: 4.52, y: 2.16, label: 'Восток' };
      this.setStage('profile');
      this.say(c.coachAfterTool);
      this.log('Профиль РРЛ: рельеф ниже луча на 25 м; в створе пролёта периодически поднимается стрела автокрана', 'warn');
    } else if (tool === 'otdr') {
      cs.toolSeen = true; cs.otdrDone = true;
      st.instrument = 'otdr';
      st.highlightRrl = false;
      this.setStage('profile');
      this.log('OTDR: нормальная трасса до муфты 1,55 км → отражённый пик и обрыв на 1,80 км (колодец № 18)', 'warn');
      this.say(cs.powerChecked ? c.coachAfterTool : 'Рефлектограмма ясна: резкий пик и провал в шум ровно на 1,8 км — туда едет бригада со сваркой. Проверь ещё телеметрию шкафа и АКБ.');
    } else if (tool === 'cabinet') {
      cs.powerChecked = true;
      const central = st.stations.find(s => s.padId === 'p2');
      if (central) st.selectedBsId = central.id;
      this.log(`Шкаф БС-2: MAINS_FAIL → буферные АКБ −48 В · заряд ${central ? Math.round(central.batteryPct) : 100}% · климат +21°C`, 'warn');
      this.say(cs.otdrDone ? c.coachAfterTool : 'Свет пропал, шкаф живёт на аккумуляторах −48 В: в запасе часы, не сутки — нужен генератор. Осталось снять рефлектограмму OTDR по оптике.');
      if (window.innerWidth > 900) toast(`Шкаф БС-2: питание от АКБ, заряд ${central ? Math.round(central.batteryPct) : 100}%`, 'warn', 'Климат +21 °C · BBU и RRH исправны · нужен генератор.');
    }
    if (cs.otdrDone && cs.powerChecked && c.id === 'storm') this.say(c.coachAfterTool);
    this.renderTools(); this.renderTask(); this.renderToolbar(); this.renderHud();
  }

  markInterference() {
    const st = this.state;
    if (st.missionId === 'sandbox') {
      const m = this.spectrum.addMarker('полигон');
      toast(`Маркер: ${m.fcMHz.toFixed(2)} МГц · ${m.powerDbm.toFixed(1)} dBm`, m.onRogue ? 'warn' : 'ok', m.onRogue ? 'Да, это чужой усилитель!' : 'На этой частоте нет пика «серого» репитера.');
      return;
    }
    if (st.missionId !== 'm3' || st.caseState.index !== 0 || st.caseState.markerOk) return;
    const info = this.spectrum.inspectVfo();
    const m = this.spectrum.addMarker('дело 1');
    if (info.onRogue) {
      st.caseState.markerOk = true;
      st.caseState.toolSeen = true;
      if (st.env.repeater) st.env.repeater.found = true;
      this.audio.blip('ok');
      this.log(`Улика: VFO ${m.fcMHz.toFixed(2)} МГц · пик ${m.powerDbm.toFixed(1)} dBm · нестабильный горб с генерацией на краю`, 'ok');
      this.say('Улика в досье! Узкий «горб» со звенящей иголкой на краю — типичный след нелегального репитера. Теперь выбери действие справа: мощность или перезагрузка тут не помогут.');
      this.callout('⌖ Помеха зафиксирована', `${m.fcMHz.toFixed(2)} МГц · направление на ЖК «Меридиан»`, 2400);
      document.getElementById('mark-peak-btn').classList.add('hidden');
      this.renderTools(); this.renderTask(); this.renderToolbar();
    } else {
      this.audio.blip('warn');
      this.say(`Сейчас VFO на ${this.spectrum.vfoMHz.toFixed(2)} МГц: ${info.hit && info.hit.kind !== 'rogue' ? 'это штатный широкий сигнал нашей сети' : 'здесь в основном шум'}. Сдвинься на высокий узкий горб около 1809,4 МГц — проще всего кнопкой «◎ Навести на пик».`);
      toast('Маркер мимо чужого пика', 'warn', 'Нажми «◎ Навести на пик» и затем «⌖ Это помеха!».');
    }
  }

  chooseCaseAction(actionId) {
    const st = this.state, cs = st.caseState, c = this.currentCase();
    if (!c || st.finished) return;
    const a = c.actions.find(x => x.id === actionId);
    if (!a) return;
    if (!cs.tried) cs.tried = new Set();
    if (cs.tried.has(actionId)) return;
    const needMet = c.need === 'markerOk' ? cs.markerOk : (c.need === 'rrlInspected' ? cs.rrlInspected : (cs.otdrDone && cs.powerChecked));
    if (a.ok && !needMet) {
      toast(c.needText, 'warn', 'Нажми кнопку осмотра в блоке «1 · Осмотр прибором».');
      this.say(`Сначала собери улики: ${c.needText.toLowerCase()}. Так дежурный не гадает и не гоняет бригады впустую.`);
      return;
    }
    st.extraSpent += a.cost;
    if (!a.ok) {
      cs.wrongTries++;
      cs.tried.add(actionId);
      this.audio.blip('warn');
      this.log(`Гипотеза «${a.title}» не сработала (−${a.cost} б.)`, 'warn');
      this.say(a.reply);
      toast('Не помогло — но теперь мы знаем почему', 'warn', a.reply);
      this.recompute();
      return;
    }
    // Correct action
    this.audio.blip('ok');
    cs.resolved.push(c.id);
    this.log(`✓ ${c.title}: ${a.reply}`, 'ok');
    if (c.id === 'repeater') {
      st.env.repeater.active = false;
      st.highlightRrl = false;
      this.callout('✓ Эфир очищен', 'RTWP −103 dBm · SINR у ЖК вернулся выше +15 дБ', 2400);
    } else if (c.id === 'crane') {
      cs.craneStopped = true;
      if (st.env.crane) st.env.crane.boomUp = false;
      st.highlightRrl = false;
      this.callout('✓ Коридор радиомоста свободен', 'RSL стабилен: −45 dBm · ФАП и трасса без провалов', 2400);
    } else if (c.id === 'storm') {
      cs.fiberFixed = true;
      st.env.mainsFail.active = false;
      st.env.fiberCut.active = false;
      const east = st.stations.find(s => s.padId === 'p3');
      if (east) { east.rerouted = true; east.forceType = null; }
      const central = st.stations.find(s => s.padId === 'p2');
      if (central) { central.onBattery = false; central.batteryPct = Math.max(central.batteryPct, 35); }
      this.callout('✓ Узлы спасены: генератор + сварка на 1,8 км', 'Восток сразу вернулся через радиомост · оптика восстановлена', 2800);
    }
    st.stage = 'map';
    st.overlay = 'quality';
    this.say(a.reply);
    this.recompute();
    this.renderAll();
    showFact(KNOWLEDGE[c.fact]);
    this.later(() => {
      if (this.state !== st || st.finished) return;
      if (cs.index < CASES.length - 1) {
        this.setupCase(cs.index + 1);
        this.renderAll();
      } else {
        this.finishM3();
      }
    }, 3600);
  }

  // ---- Sandbox ----
  describeRepeaterPlace(rp) {
    if (!rp) return 'выключен';
    let best = null, bd = 99;
    for (const c of CLUSTERS) {
      const d = Math.hypot(c.x - rp.x, c.y - rp.y);
      if (d < bd) { bd = d; best = c; }
    }
    if (best && bd <= 0.32) return `у кластера «${best.short}»`;
    if (best && bd <= 0.55) return `между точками, ${Math.round(bd * 1000)} м от «${best.short}»`;
    return `склон · высота ${Math.round(this.terrain.height(rp.x, rp.y))} м`;
  }

  _makeSandboxRepeater(prev = null) {
    const band = repeaterBandById(prev && (prev.bandId || prev.interf) || '1800');
    const x = prev && Number.isFinite(+prev.x) ? +prev.x : 2.86;
    const y = prev && Number.isFinite(+prev.y) ? +prev.y : 3.22;
    return {
      active: true, found: true, x, y,
      bandId: band.id, interf: band.id, freqMHz: band.freqMHz,
      fcMHz: band.fcMHz, bwMHz: 5.0,
      eirpDbm: prev && Number.isFinite(+prev.eirpDbm) ? clamp(Math.round(+prev.eirpDbm), 15, 45) : 32,
    };
  }

  _focusRepeaterBand(rp) {
    if (!rp) return;
    const band = repeaterBandById(rp.bandId || rp.interf || '1800');
    const c = this.spectrum.centerMHz;
    const inSameBand = Math.abs(c - band.centerMHz) < 120;
    this.spectrum.hintRogue = true;
    if (!inSameBand) this.spectrum.resetView(band.centerMHz, band.spanMHz, band.centerMHz);
  }

  placeRepeaterAt(x, y, { source = 'map' } = {}) {
    const st = this.state;
    if (!st || st.missionId !== 'sandbox') return;
    const wx = clamp(Number(x), 0.05, WORLD.w - 0.05), wy = clamp(Number(y), 0.05, WORLD.h - 0.05);
    if (!Number.isFinite(wx) || !Number.isFinite(wy) || this.terrain.isWater(wx, wy)) {
      this.audio.blip('warn');
      toast('Над бухтой репитер не поставить — выбери крышу, двор или склон на суше', 'warn');
      return;
    }
    const rp = this._makeSandboxRepeater(st.env.repeater);
    rp.x = Math.round(wx * 1000) / 1000;
    rp.y = Math.round(wy * 1000) / 1000;
    rp.active = true;
    st.env.repeater = rp;
    st.overlay = 'quality';
    st.selectedClusterId = null;
    this._markSandbox('repeater');
    this._focusRepeaterBand(rp);
    const where = this.describeRepeaterPlace(rp);
    this.log(`Репитер ${rp.freqMHz} МГц (${rp.eirpDbm} дБм) → ${where} [${rp.x.toFixed(2)}, ${rp.y.toFixed(2)}]`, 'warn');
    this.say(`Репитер ${where}: на слое «Качество SINR» видно пятно помехи, хотя RSRP на слое «Покрытие» остаётся высоким. Горб ~${rp.fcMHz.toFixed(1)} МГц ищется кнопкой «◎ Навести на пик». ${st.mapTool === 'repeater' ? 'Кликни другую точку для сравнения или Esc — назад к БС.' : ''}`);
    this.audio.blip('click');
    this.recompute();
    this.renderToolbar();
    if (source === 'map') toast(`Репитер перенесён: ${where}`, 'warn', `${rp.freqMHz} МГц · ${rp.eirpDbm} дБм · слой «Качество SINR»`);
  }

  setRepeaterBand(bandId) {
    const st = this.state, env = st.env;
    if (!st || st.missionId !== 'sandbox' || !env.repeater) return;
    const band = repeaterBandById(bandId);
    env.repeater = { ...this._makeSandboxRepeater(env.repeater), bandId: band.id, interf: band.id, freqMHz: band.freqMHz, fcMHz: band.fcMHz, active: true };
    this._markSandbox('repeater');
    st.overlay = 'quality';
    this.spectrum.resetView(band.centerMHz, band.spanMHz, band.centerMHz);
    this.spectrum.hintRogue = true;
    this.log(`Диапазон помехи репитера: ${band.label} · горб ~${band.fcMHz.toFixed(1)} МГц`, 'warn');
    this.say(`Репитер переведён на ${band.label}: теперь он забивает только несущие ${band.freqMHz} МГц. Сравни SINR у домов и нажми «◎ Навести на пик».`);
    this.audio.blip('click');
    this.recompute();
  }

  setRepeaterPower(dbm) {
    const st = this.state, env = st.env;
    if (!st || st.missionId !== 'sandbox' || !env.repeater) return;
    const v = clamp(Math.round(Number(dbm) || 32), 15, 45);
    env.repeater.eirpDbm = v;
    env.repeater.active = true;
    this._markSandbox('repeater');
    this.log(`Мощность помехи репитера: ${v} дБм EIRP`, 'radio');
    this.recompute();
  }

  _ensureEastStation(forceType) {
    const st = this.state;
    let east = st.stations.find(s => s.padId === 'p3');
    const p = PADS.find(o => o.id === 'p3');
    if (!east && forceType && p && st.stations.length < st.maxStations && !st.stations.some(s => Math.hypot(s.x - p.x, s.y - p.y) < 0.2)) {
      east = this.makeStation(p.x, p.y, { padId: 'p3', baseCost: p.cost, name: 'БС-Восток', forceType });
      st.stations.push(east);
      if (st.missionId === 'sandbox') st.sandbox.preset = 'custom';
      this.log('Для сценария добавлена БС-Восток на опоре у восточной трассы', 'info');
    }
    if (east) {
      if (forceType) {
        if (east._scenForceType === undefined) east._scenForceType = east.forceType || null;
        east.forceType = forceType;
      } else if (east._scenForceType !== undefined) {
        east.forceType = east._scenForceType;
        delete east._scenForceType;
      }
    }
    return east;
  }

  toggleScenario(key, { silent = false } = {}) {
    const st = this.state, env = st.env;
    if (key === 'repeater') {
      if (env.repeater && env.repeater.active) {
        env.repeater.active = false;
        if (st.mapTool === 'repeater') this.setMapTool('place');
      } else {
        env.repeater = this._makeSandboxRepeater(env.repeater);
        st.overlay = 'quality';
        this._focusRepeaterBand(env.repeater);
      }
      this._markSandbox('repeater');
      this.say(env.repeater.active
        ? `Включён «серый» усилитель (${this.describeRepeaterPlace(env.repeater)}, ${env.repeater.freqMHz} МГц): палочки RSRP высокие, а SINR просел. Перенеси его кнопкой «⌖ Точка на карте…».`
        : 'Репитер отключён — чистота эфира восстановилась.');
    } else if (key === 'crane') {
      const on = !(env.crane && env.crane.active);
      env.crane = on ? { active: true, x: 3.97, y: 2.12, boomUp: true } : null;
      st.highlightRrl = on;
      this._ensureEastStation(on ? 'rrl' : (env.fiberCut && env.fiberCut.active ? 'fiber' : null));
      this._markSandbox('crane');
      if (!silent) this.say(on ? 'Автокран поднимает и опускает стрелу под коридором радиомоста к восточному узлу: смотри статус БС-Восток и профиль РРЛ.' : 'Кран убран, коридор радиомоста снова свободен.');
    } else if (key === 'mains') {
      if (!st.stations.length) { toast('Сначала поставь хотя бы одну БС на карту', 'info'); return; }
      const target = st.stations.find(s => s.id === st.selectedBsId) || st.stations[0];
      const sameTarget = env.mainsFail && env.mainsFail.active && env.mainsFail.targetId === target.id;
      const on = !sameTarget;
      if (!on) {
        st.stations.forEach(x => { if (!env.mainsFail || env.mainsFail.targetId === x.id) { x.batteryPct = 100; x.onBattery = false; } });
        env.mainsFail = null;
      } else {
        target.onBattery = true;
        if (target.batteryPct == null || target.batteryPct <= 0) target.batteryPct = 100;
        env.mainsFail = { active: true, targetId: target.id };
      }
      this._markSandbox('mains');
      this.say(on ? `${target.name}: свет отключён, шкаф на АКБ −48 В. Сжатые часы идут сверху (~3,5 мин ≈ 3,7 ч) — при 0% сектор отключится, соседи возьмут нагрузку. Повторный клик вернёт свет.` : 'Электропитание восстановлено, АКБ заряжены.');
    } else if (key === 'reroute') {
      const east = st.stations.find(s => s.padId === 'p3');
      if (east) {
        east.rerouted = true;
        if (east._scenForceType !== undefined) { east.forceType = east._scenForceType; delete east._scenForceType; } else east.forceType = null;
        this.log('Восток переведён на обходной радиомост → связь восстановлена', 'ok');
        this.say('Обходной радиомост через соседнюю сопку вернул восточный узел в ядро, пока бригада варит оптику.');
      }
    } else if (key === 'nest') {
      st.showNest = !st.showNest;
      const target = st.stations.find(s => s.id === st.selectedBsId) || st.stations[0];
      if (target) {
        if (st.showNest) {
          if (target._nestPrevPwr == null) target._nestPrevPwr = target.powerDbm || 46;
          target.powerDbm = Math.max(38, target._nestPrevPwr - 4);
        } else if (target._nestPrevPwr != null) {
          target.powerDbm = target._nestPrevPwr;
          delete target._nestPrevPwr;
        }
      }
      this._markSandbox('nest');
      if (st.showNest && !silent) {
        st.build.powerOn = true;
        st.build.placed = new Set(BUILD_STEPS.map(s => s.id));
        toast('КСВ сектора B вырос до 2,4: часть мощности отражается назад', 'warn', 'В жизни — осмотр с автовышки / по лестнице, ревизия разъёма; гнездо убирают по правилам.');
      }
      this.say(st.showNest ? `Гнездо у панели / влага в разъёме подняли КСВ${target ? ` на ${target.name}` : ''}: мощность просела на 4 дБ. Вкладка «∿ Эфир» и карта показывают потерю запаса.` : 'Антенный тракт очищен, прежняя мощность и КСВ 1,2 восстановлены.');
    } else if (key === 'cut') {
      const on = !(env.fiberCut && env.fiberCut.active);
      env.fiberCut = on ? { active: true, km: 1.8 } : null;
      const east = this._ensureEastStation(on ? 'fiber' : (env.crane && env.crane.active ? 'rrl' : null));
      if (east && on) east.rerouted = false;
      this._markSandbox('cut');
      this.say(on ? 'Экскаватор перебил оптику на 1,8 км от узла: восточная станция на оптике потеряла ядро. Нажми карточку «Обходной радиомост» — вернёшь её до сварки.' : 'Магистральная оптика восстановлена.');
    }
    this.log(`Сценарий «${key}» обновлён`, 'radio');
    this.recompute();
    this.renderToolbar();
  }

  resetSandboxIncidents({ silent = false, keepTraffic = true, render = true } = {}) {
    const st = this.state;
    if (!st) return;
    const env = st.env;
    env.repeater = null;
    env.crane = null;
    env.fiberCut = null;
    env.mainsFail = null;
    env.weather = 'clear';
    if (!keepTraffic) env.trafficScale = 1;
    st.showNest = false;
    st.highlightRrl = false;
    if (st.mapTool === 'repeater') { st.mapTool = 'place'; st.placeMode = true; }
    for (const s of st.stations) {
      s.onBattery = false;
      s.batteryPct = 100;
      s.rerouted = false;
      if (s._scenForceType !== undefined) { s.forceType = s._scenForceType; delete s._scenForceType; }
      if (s._nestPrevPwr != null) { s.powerDbm = s._nestPrevPwr; delete s._nestPrevPwr; }
    }
    if (st.sandbox) st.sandbox.touched = (st.sandbox.touched || []).filter(t => ['build', ...(keepTraffic ? ['traffic'] : [])].includes(t));
    this.log(`Аварии стенда сняты: ясно, эфир чист, свет и АКБ 100%${keepTraffic ? '' : ', трафик 100%'}`, 'ok');
    if (render) {
      this.recompute();
      this.renderToolbar();
    }
    if (!silent) {
      this.audio.blip('ok');
      this.say(`Все аварии сняты: ясная погода, репитер/кран/обрыв выключены, питание ~220 В и АКБ 100% восстановлены. Нагрузка данных — ${Math.round((env.trafficScale || 1) * 100)}%.`);
      toast('Аварии сброшены · ясно · АКБ 100%', 'ok', `Станции и их настройки сохранены · трафик ${Math.round((env.trafficScale || 1) * 100)}%`);
    }
  }

  serializeSandbox() {
    const st = this.state, env = st.env;
    const trafficPct = Math.round((env.trafficScale || 1) * 100);
    return {
      app: 'Signal Engineer', kind: 'sandbox-layout', v: 1,
      savedAt: new Date().toISOString(),
      title: `Полигон Первая Речка · ${st.stations.length} БС · трафик ${trafficPct}%`,
      nextFormatId: st.nextFormatId || 'lte1800',
      overlay: ['coverage', 'quality', 'terrain'].includes(st.overlay) ? st.overlay : 'coverage',
      weather: ['clear', 'rain', 'wetsnow'].includes(env.weather) ? env.weather : 'clear',
      trafficScale: trafficPct / 100,
      selectedIndex: Math.max(0, st.stations.findIndex(s => s.id === st.selectedBsId)),
      stations: st.stations.map(s => ({
        name: String(s.name || 'БС').slice(0, 48),
        padId: s.padId || null,
        siteName: s.siteName || null,
        x: Math.round(s.x * 1000) / 1000,
        y: Math.round(s.y * 1000) / 1000,
        mastH: s.mastH || 30,
        formatId: formatFor(s).id,
        azimuth: ((Math.round(s.azimuth || 0) % 360) + 360) % 360,
        tilt: s.tilt != null ? s.tilt : 4,
        powerDbm: s._nestPrevPwr != null ? s._nestPrevPwr : (s.powerDbm || 46),
        powerTouched: !!s.powerTouched,
        baseCost: s.baseCost != null ? s.baseCost : (s.padId ? 28 : 34),
        prewired: !!s.prewired,
        forceType: s._scenForceType !== undefined ? s._scenForceType : (s.forceType || null),
        rerouted: !!s.rerouted,
        batteryPct: Math.round((s.batteryPct != null ? s.batteryPct : 100) * 10) / 10,
      })),
      repeater: env.repeater && env.repeater.active ? {
        active: true,
        x: Math.round(env.repeater.x * 1000) / 1000,
        y: Math.round(env.repeater.y * 1000) / 1000,
        bandId: String(env.repeater.bandId || env.repeater.interf || '1800'),
        eirpDbm: env.repeater.eirpDbm || 32,
      } : null,
      incidents: {
        crane: !!(env.crane && env.crane.active),
        fiberCut: !!(env.fiberCut && env.fiberCut.active),
        showNest: !!st.showNest,
        mainsIndex: env.mainsFail && env.mainsFail.active ? st.stations.findIndex(s => s.id === env.mainsFail.targetId) : -1,
      },
    };
  }

  saveSandboxLayout() {
    const st = this.state;
    if (!st || st.missionId !== 'sandbox') return;
    const data = this.serializeSandbox();
    storage.set(SANDBOX_SAVE_KEY, data);
    if (!this.getSandboxSave()) {
      toast('Браузер не дал записать локальное хранилище', 'warn', 'Нажми «⇩ JSON» — раскладка скачается файлом и откроется через «⇪ Импорт».');
      return;
    }
    st.sandbox.savedAt = data.savedAt;
    st.sandbox.preset = 'saved';
    this.log(`Раскладка сохранена: ${data.stations.length} БС · смета ${this.spent()} б. · трафик ${Math.round(data.trafficScale * 100)}%`, 'ok');
    this.audio.blip('ok');
    toast(`Стенд сохранён: ${data.stations.length} БС · трафик ${Math.round(data.trafficScale * 100)}%`, 'ok', 'Откроется кнопкой «↺ Загрузить», чипом «★ Моя» или index.html#sandbox=saved');
    this.renderTools();
  }

  exportSandboxLayout() {
    const st = this.state;
    if (!st || st.missionId !== 'sandbox') return;
    const data = this.serializeSandbox();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, 'signal_engineer_sandbox.json');
    this.log(`Экспорт JSON: ${data.stations.length} БС · трафик ${Math.round(data.trafficScale * 100)}%`, 'ok');
    toast('Файл signal_engineer_sandbox.json подготовлен', 'ok', 'Передаётся коллеге или классу и открывается через «⇪ Импорт».');
  }

  loadSandboxLayout(raw, { source = 'import' } = {}) {
    let data = raw;
    if (typeof raw === 'string') {
      try { data = JSON.parse(raw); }
      catch { throw new Error('Это не корректный JSON: проверь скобки и кавычки или выбери файл из «⇩ JSON».'); }
    }
    if (!data || typeof data !== 'object' || !Array.isArray(data.stations)) {
      throw new Error('В файле нет массива stations — нужен файл раскладки Signal Engineer (kind: "sandbox-layout").');
    }
    const notes = [];
    const unlocked = isDampsUnlocked(this.progress);
    const accepted = [];
    const srcList = data.stations.slice(0, SANDBOX_MAX_STATIONS);
    if (data.stations.length > SANDBOX_MAX_STATIONS) notes.push(`оставлены первые ${SANDBOX_MAX_STATIONS} БС`);
    let dampsReplaced = 0;
    for (let i = 0; i < srcList.length; i++) {
      const e = srcList[i];
      if (!e || typeof e !== 'object') continue;
      const x = Number(e.x), y = Number(e.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) { notes.push(`БС №${i + 1}: пропущена (нет координат)`); continue; }
      const cx = clamp(x, 0.05, WORLD.w - 0.05), cy = clamp(y, 0.05, WORLD.h - 0.05);
      if (this.terrain.isWater(cx, cy)) { notes.push(`БС №${i + 1}: точка в бухте — пропущена`); continue; }
      if (accepted.some(a => Math.hypot(a.x - cx, a.y - cy) < 0.08)) { notes.push(`БС №${i + 1}: дублирует соседнюю точку — пропущена`); continue; }
      let fmt = formatById(e.formatId || 'lte1800');
      if (fmt.retro || fmt.regionalOnly) { fmt = formatById('lte1800'); dampsReplaced++; }
      const pad = e.padId ? PADS.find(o => o.id === e.padId) : null;
      const mastH = Number(e.mastH) >= 35 ? 40 : 30;
      const forceType = e.forceType === 'rrl' || e.forceType === 'fiber' ? e.forceType : null;
      accepted.push({
        x: cx, y: cy, pad, fmt, mastH,
        name: typeof e.name === 'string' && e.name.trim() ? e.name.trim().slice(0, 48) : `БС-${accepted.length + 1}`,
        azimuth: Number.isFinite(Number(e.azimuth)) ? Math.round(Number(e.azimuth)) : null,
        tilt: Number.isFinite(Number(e.tilt)) ? clamp(Math.round(Number(e.tilt)), 0, 15) : null,
        powerDbm: Number.isFinite(Number(e.powerDbm)) ? clamp(Math.round(Number(e.powerDbm)), 38, 52) : null,
        powerTouched: e.powerTouched === true,
        baseCost: e.prewired ? 0 : (Number.isFinite(Number(e.baseCost)) ? clamp(Math.round(Number(e.baseCost)), 10, 80) : (pad ? pad.cost : 34)),
        prewired: e.prewired === true,
        forceType, rerouted: e.rerouted === true,
        batteryPct: Number.isFinite(Number(e.batteryPct)) ? clamp(Number(e.batteryPct), 0, 100) : 100,
      });
    }
    if (dampsReplaced) notes.push(`Архивный формат недоступен на учебном полигоне — ${dampsReplaced} БС переведены на 4G 1800`);
    let nextFmt = formatById(data.nextFormatId || 'lte1800');
    if (nextFmt.retro || nextFmt.regionalOnly) nextFmt = formatById('lte1800');
    let rpData = null;
    if (data.repeater && data.repeater.active !== false) {
      const rx = Number(data.repeater.x), ry = Number(data.repeater.y);
      if (Number.isFinite(rx) && Number.isFinite(ry) && !this.terrain.isWater(clamp(rx, 0.05, WORLD.w - 0.05), clamp(ry, 0.05, WORLD.h - 0.05))) {
        rpData = this._makeSandboxRepeater({ x: clamp(rx, 0.05, WORLD.w - 0.05), y: clamp(ry, 0.05, WORLD.h - 0.05), bandId: data.repeater.bandId || data.repeater.interf, eirpDbm: data.repeater.eirpDbm });
      } else notes.push('точка репитера некорректна — помеха не включена');
    }
    const inc = data.incidents && typeof data.incidents === 'object' ? data.incidents : {};
    const trafficScale = Number.isFinite(Number(data.trafficScale)) ? clamp(Math.round(Number(data.trafficScale) * 20) / 20, 0.5, 2) : 1;
    const weather = ['clear', 'rain', 'wetsnow'].includes(data.weather) ? data.weather : 'clear';
    const selIdx = Number.isFinite(Number(data.selectedIndex)) ? clamp(Math.round(Number(data.selectedIndex)), 0, Math.max(0, accepted.length - 1)) : 0;

    // Validation passed -> build a clean sandbox state.
    this.startMission('sandbox', { silent: true, preset: 'empty', formatId: nextFmt.id });
    const st = this.state;
    this.bsCounter = 0;
    for (const a of accepted) {
      const bs = this.makeStation(a.x, a.y, {
        padId: a.pad ? a.pad.id : null, baseCost: a.baseCost, prewired: a.prewired,
        name: a.name, siteName: a.pad ? a.pad.name : 'Полевая площадка', formatId: a.fmt.id,
        mastH: a.mastH, forceType: a.forceType,
      });
      if (a.azimuth != null) bs.azimuth = ((a.azimuth % 360) + 360) % 360;
      if (a.tilt != null) bs.tilt = a.tilt;
      if (a.powerDbm != null) bs.powerDbm = a.powerDbm;
      bs.powerTouched = a.powerTouched;
      bs.rerouted = a.rerouted;
      bs.batteryPct = a.batteryPct;
      st.stations.push(bs);
    }
    st.env.weather = weather;
    st.env.trafficScale = trafficScale;
    st.overlay = ['coverage', 'quality', 'terrain'].includes(data.overlay) ? data.overlay : (rpData ? 'quality' : 'coverage');
    st.selectedBsId = st.stations.length ? st.stations[selIdx].id : null;
    st.sandbox.preset = source === 'save' ? 'saved' : 'custom';
    st.sandbox.savedAt = typeof data.savedAt === 'string' ? data.savedAt : null;
    st.sandbox.touched = ['build'];
    if (trafficScale !== 1) st.sandbox.touched.push('traffic');
    if (rpData) {
      st.env.repeater = rpData;
      st.sandbox.touched.push('repeater');
      this._focusRepeaterBand(rpData);
    } else {
      const sel = st.stations.find(o => o.id === st.selectedBsId);
      const fmt = sel ? formatFor(sel) : nextFmt;
      this.spectrum.resetView(fmt.rxMHz, fmt.spanMHz, fmt.rxMHz);
    }
    if (inc.crane) { st.env.crane = { active: true, x: 3.97, y: 2.12, boomUp: true }; st.highlightRrl = true; this._ensureEastStation('rrl'); st.sandbox.touched.push('crane'); }
    if (inc.fiberCut) { st.env.fiberCut = { active: true, km: 1.8 }; const e = this._ensureEastStation('fiber'); if (e && !e.rerouted) e.forceType = 'fiber'; st.sandbox.touched.push('cut'); }
    if (inc.showNest) {
      const t = st.stations.find(o => o.id === st.selectedBsId) || st.stations[0];
      if (t) { t._nestPrevPwr = t.powerDbm || 46; t.powerDbm = Math.max(38, t._nestPrevPwr - 4); }
      st.showNest = true; st.sandbox.touched.push('nest');
    }
    const mi = Number(inc.mainsIndex);
    if (Number.isInteger(mi) && mi >= 0 && mi < st.stations.length) {
      st.env.mainsFail = { active: true, targetId: st.stations[mi].id };
      st.stations[mi].onBattery = true;
      st.sandbox.touched.push('mains');
    }
    this.recompute();
    this.renderAll();
    const sub = notes.length ? notes.join(' · ') : 'Все настройки БС, каналов, нагрузки и помехи восстановлены.';
    this.log(`Раскладка загружена (${source === 'save' ? 'память браузера' : 'JSON'}): ${st.stations.length} БС · смета ${this.spent()} б. · трафик ${Math.round(trafficScale * 100)}%`, notes.length ? 'warn' : 'ok');
    this.say(`Раскладка загружена: ${st.stations.length} БС, смета ${this.spent()} б., трафик ${Math.round(trafficScale * 100)}%. ${sub}`);
    this.audio.blip(notes.length ? 'warn' : 'ok');
    toast(`Загружено: ${st.stations.length} БС · трафик ${Math.round(trafficScale * 100)}%`, notes.length ? 'warn' : 'ok', sub.slice(0, 140));
    return { stations: st.stations.length, notes, dampsReplaced };
  }

  openSandboxImport() {
    if (!this.state || this.state.missionId !== 'sandbox') return;
    openModal({
      title: 'Импорт раскладки песочницы',
      sub: 'Файл signal_engineer_sandbox.json или его текст · текущий стенд будет заменён',
      narrow: true,
      html: `
        <label class="field-label" for="sb-import-file">1 · Выбрать файл .json</label>
        <input type="file" id="sb-import-file" class="sb-file" accept=".json,application/json">
        <label class="field-label" for="sb-import-text" style="margin-top:10px">2 · Или вставить JSON текстом</label>
        <textarea id="sb-import-text" class="sb-textarea mono" rows="9" spellcheck="false" placeholder='{"kind":"sandbox-layout","v":1,"stations":[…]}'></textarea>
        <div id="sb-import-err" class="info-box warn hidden" style="margin:8px 0 0"></div>
        <div class="cat-note">Проверяются координаты (только суша), лимит до ${SANDBOX_MAX_STATIONS} БС и форматы. Архивные форматы на учебном полигоне заменяются на 4G 1800.</div>`,
      actions: [
        { label: 'Отмена', kind: 'btn-ghost', onClick: () => closeModal() },
        {
          label: '⇪ Загрузить раскладку', kind: 'btn-accent',
          onClick: back => {
            const ta = back.querySelector('#sb-import-text');
            const errBox = back.querySelector('#sb-import-err');
            const txt = ta ? ta.value.trim() : '';
            if (!txt) {
              errBox.textContent = 'Выбери файл .json выше или вставь JSON раскладки в поле.';
              errBox.classList.remove('hidden');
              return;
            }
            try { this.loadSandboxLayout(txt, { source: 'import' }); }
            catch (err) {
              errBox.textContent = String(err && err.message ? err.message : err);
              errBox.classList.remove('hidden');
            }
          },
        },
      ],
      onMount: back => {
        const file = back.querySelector('#sb-import-file');
        const ta = back.querySelector('#sb-import-text');
        const errBox = back.querySelector('#sb-import-err');
        if (file) file.addEventListener('change', async () => {
          const f = file.files && file.files[0];
          if (!f) return;
          try {
            ta.value = await f.text();
            errBox.classList.add('hidden');
          } catch {
            errBox.textContent = 'Не удалось прочитать файл — открой его в текстовом редакторе и вставь содержимое ниже.';
            errBox.classList.remove('hidden');
          }
        });
        if (ta) ta.addEventListener('input', () => errBox.classList.add('hidden'));
      },
    });
  }

  finishSandbox() {
    const st = this.state, ev = st.evalRes;
    const trafficPct = Math.round((st.env.trafficScale || 1) * 100);
    const experiments = (st.sandbox && st.sandbox.touched ? st.sandbox.touched : []).filter(t => t !== 'build').length;
    this._finish({
      noSave: true,
      breakdown: [
        { label: `Покрытие ${ev.covPct}%`, pct: ev.covPct, pts: ev.covPct },
        { label: `Качество ${ev.qualPct}%`, pct: ev.qualPct, pts: ev.qualPct },
        { label: `Ёмкость при трафике ${trafficPct}% (${ev.demandMbps || 0}/${ev.capacityMbps || 0} Мбит/с)`, pct: ev.capOk ? 100 : 30, pts: ev.capOk ? 60 : 15 },
        { label: `Стенд: ${st.stations.length} БС · смета ${this.spent()} б. · опытов ${experiments}`, pct: Math.min(100, 60 + experiments * 15), pts: 70 + Math.min(30, st.stations.length * 4 + experiments * 3) },
      ],
      headline: 'Снимок полигона готов',
      subline: 'Экспериментальный режим — без штрафа к звёздам кампании',
      learnedTitle: 'Главный навык — разделять уровень, чистоту и транспорт',
      learnedText: 'Высокий RSRP не спасает при низком SINR от чужого репитера; исправное радио не спасает при перекрытом радиомосту или обрыве оптики; а без сети 230 В часы жизни узла считают аккумуляторы.',
      careerTitle: 'Дежурный инженер / инженер эксплуатации сети',
      careerText: 'Сопоставляет телеметрию, спектр и профиль линии, чтобы за один выезд привезти именно то, что нужно: фильтр/пеленг, согласование створа, генератор или сварку ВОЛС.',
      careerStudy: '11.02.15 «Инфокоммуникационные сети и системы связи»',
      insight: `Песочница: ${this.state.stations.length} БС, покрытие ${ev.covPct}%, качество ${ev.qualPct}% при трафике ${trafficPct}%.`,
      roleLine: 'Следующий шаг: открыть «🎓 Профессия» и посмотреть профили СПО группы 11.02.00 / 11.02.15.',
      challenge: `соберёшь полигон с покрытием выше ${ev.covPct}%?`,
      nextId: 'm1', nextLabel: 'Пройти 3 смены заново ↺',
    });
  }

  finishM3() {
    const st = this.state, cs = st.caseState, ev = st.evalRes;
    if (st.finished) return;
    st.finished = true;
    const accuracy = Math.max(20, 90 - cs.wrongTries * 18);
    const left = Math.max(0, st.mission.budget - this.spent());
    const economy = clamp(Math.round(left * 1.8), 15, 60);
    const central = st.stations.find(s => s.padId === 'p2');
    const battLeft = central ? Math.round(central.batteryPct) : 50;
    const speed = clamp(Math.round(20 + battLeft * 0.35), 20, 55);
    this._finish({
      breakdown: [
        { label: '3 из 3 дел раскрыты', pct: 100, pts: 210 },
        { label: `Точность диагноза (${cs.wrongTries === 0 ? 'без ложных ходов' : (cs.wrongTries === 1 ? '1 ложный ход' : `${cs.wrongTries} ложных хода`)})`, pct: accuracy, pts: accuracy },
        { label: `Бережный выезд (осталось ${left} б.)`, pct: economy / 0.6, pts: economy },
        { label: `Сохранён резерв АКБ ${battLeft}%`, pct: speed / 0.55, pts: speed },
      ],
      headline: 'Ночная смена выдержана: ни одна причина не укрылась!',
      learnedTitle: 'Диагност приборами быстрее «перезагрузки»',
      learnedText: 'Нелегальный репитер оставляет полные палочки при провале SINR и росте шума на входе БС; автокран режет коридор радиомоста (зону Френеля) при живом BBU; OTDR называет километр обрыва оптики, а телеметрия шкафа — часы резерва АКБ.',
      careerTitle: 'Дежурный инженер центра управления сетью (ЦУС)',
      careerText: 'Читает аварии и измерения, отличает радиопомеху от транспорта и питания, направляет профильные бригады и держит доступность сети.',
      careerStudy: '11.02.15 «Инфокоммуникационные сети и системы связи» · эксплуатация',
      insight: 'Палочки ≠ интернет: репитер ищут по спектру, кран — по RSL и створу, обрыв — по OTDR.',
      roleLine: 'Эта роль в телекоме: дежурный инженер ЦУС / эксплуатации → ведущий инженер сети (старт после СПО 11.02.15).',
      challenge: `3 аварии раскрыты ${cs.wrongTries === 0 ? 'без ложных ходов' : (cs.wrongTries === 1 ? 'с 1 ложным ходом' : `с ${cs.wrongTries} ложными ходами`)} — отличаешь помеху от обрыва?`,
      nextId: 'sandbox', nextLabel: '◮ В песочницу →',
    });
  }

  _finish(opts) {
    const st = this.state;
    const pts = opts.breakdown.reduce((a, b) => a + b.pts, 0);
    const grade = pts >= 360 ? 'S' : (pts >= 300 ? 'A' : (pts >= 235 ? 'B' : 'C'));
    const stars = grade === 'S' || grade === 'A' ? 3 : (grade === 'B' ? 2 : 1);
    const rankTitle = { S: 'Ведущий инженер эфира', A: 'Инженер сети связи', B: 'Инженер-стажёр сети', C: 'Техник полевой группы' }[grade];
    const wasComplete = this._trainingComplete();
    if (!opts.noSave) {
      const prev = this.progress[st.missionId] || { stars: 0, points: 0 };
      this.progress[st.missionId] = { stars: Math.max(prev.stars, stars), points: Math.max(prev.points, pts) };
      storage.set('efir_progress_v1', this.progress);
    }
    const unlockedModes = !opts.noSave && !wasComplete && this._trainingComplete();
    if (unlockedModes) this.log('Обучение завершено: открыты Приморский край и ретро-режим', 'ok');
    const shareText = `Signal Engineer — ${st.mission.title}\nРанг: ${rankTitle} (${grade} · ${pts} баллов)\n${opts.insight}\nВызов: ${opts.challenge}\n#SignalEngineer #Радиосвязь`;
    this.audio.blip('ok');
    const nextMission = opts.nextId ? MISSIONS.find(m => m.id === opts.nextId) : null;
    showDebrief({
      missionId: st.missionId,
      missionTitle: st.mission.title,
      headline: opts.headline || 'Связь работает — смена принята!',
      subline: opts.subline,
      breakdown: opts.breakdown,
      points: pts, grade, stars, rankTitle,
      starsText: '★'.repeat(stars) + '☆'.repeat(3 - stars),
      timeText: fmtTime(st.elapsed),
      learnedTitle: opts.learnedTitle, learnedText: opts.learnedText,
      careerTitle: opts.careerTitle, careerText: opts.careerText, careerStudy: opts.careerStudy,
      insight: opts.insight, challenge: opts.challenge, role: opts.roleLine,
      accent: accentById(this.accentMode).color,
      unlockedModes: this._trainingComplete() && ['m1', 'm2', 'm3'].includes(st.missionId),
      stats: st.missionId === 'm3'
        ? [['Дел раскрыто', `${st.caseState.resolved.length}/3`], ['Ложных ходов', String(st.caseState.wrongTries)], ['Время смены', fmtTime(st.elapsed)]]
        : [['Покрытие', `${st.evalRes.covPct}%`], ['Качество', `${st.evalRes.qualPct}%`], ['Остаток б.', String(Math.max(0, st.mission.budget - this.spent()))]],
      shareText,
      nextLabel: st.missionId === 'm3' ? (this._trainingComplete() ? '🗺 Играть · Приморский край →' : '▶ Продолжить обучение →') : opts.nextLabel,
      onNext: st.missionId === 'm3' ? (this._trainingComplete() ? () => this.openCity() : () => this.startMission(['m1', 'm2', 'm3'].find(id => !(this.progress[id] && this.progress[id].stars > 0)))) : (nextMission ? () => this.startMission(nextMission.id) : null),
      onReplay: () => this.startMission(st.missionId),
      onMissions: () => this.openMissions({ canClose: true }),
      onRetro: () => this.openRetro(),
      onCity: () => this.openCity(),
    });
  }

  giveHint() {
    const st = this.state;
    st.hintsUsed++;
    if (st.missionId === 'm1') {
      const b = st.build;
      if (b.placed.size < BUILD_STEPS.length) {
        const next = BUILD_STEPS.find(s => !b.placed.has(s.id));
        b.selectedStep = next.id;
        this.setStage('mast');
        this.say(`Следующий узел: «${next.title}». Нажми его карточку справа или пунктирный контур «${next.slotLabel}» на мачте. ${st.mission.hint}`);
        this.renderAll();
      } else if (b.cables.size < CABLE_STEPS.length) {
        this.say(`Нажми подсвеченную строку «${CABLE_STEPS[b.nextCableIndex].short}» в правой панели — кабель сам ляжет по трассе.`);
        toast(`Далее: ${CABLE_STEPS[b.nextCableIndex].short}`, 'info', CABLE_STEPS[b.nextCableIndex].why);
      } else if (!b.powerOn) this.say('Всё подключено! Жми «⚡ Проверить и включить» в правом нижнем углу сцены.');
      else this.setStage('map');
    } else if (st.missionId === 'm2') {
      st.hintPads = st.stations.some(s => s.padId === 'p2') ? ['p1', 'p4'] : ['p2', 'p1'];
      this.setStage('map');
      const ev = st.evalRes;
      const ov = ev.stations.find(s => s.overloaded);
      if (ov) {
        st.selectedBsId = ov.id;
        this.say(`${ov.name} перегружена (${ov.loadMbps}/${ov.capMbps} Мбит/с): в «3 · Диапазон» выбери 4G 2600 / 5G 3500 или добавь вторую БС у подсвеченной площадки, чтобы разделить вечерний трафик.`);
      } else this.say(st.mission.hint);
      this.renderAll();
    } else if (st.missionId === 'm3') {
      const cs = st.caseState, c = this.currentCase();
      if (!c) return;
      if (c.id === 'repeater' && !cs.markerOk) {
        this.inspectTool('spectrum');
        this.spectrum.snapToPeak();
        this.say('Я подсветил аномалию и подвёл VFO к ~1809,4 МГц. Осталось нажать «⌖ Это помеха!» слева или справа, а затем выбрать карточку с отключением нелегального репитера через проверку.');
        this.renderTools();
      } else if (c.id === 'crane' && !cs.rrlInspected) this.inspectTool('rrl');
      else if (c.id === 'storm' && (!cs.otdrDone || !cs.powerChecked)) {
        this.inspectTool(!cs.otdrDone ? 'otdr' : 'cabinet');
      } else {
        this.say(`Верный ход — карточка «${c.actions.find(a => a.ok).title}». Остальные варианты не убирают физическую причину: ${KNOWLEDGE[c.fact].text.slice(0, 120)}…`);
        toast('Подсказка в реплике наставника внизу', 'info');
      }
    } else {
      st.hintPads = ['p2', 'p4'];
      this.say(st.mission.hint);
      this.renderAll();
    }
  }

  openWhy() {
    const st = this.state;
    const sel = st.evalRes && st.evalRes.stations.find(s => s.id === st.selectedBsId);
    let pointInfo = null;
    if (st.city) pointInfo = st.cityMeasurement?.links.find(l => l.bsId === sel?.id);
    else if (sel && st.measurePoint) pointInfo = this.terrain.linkAt(sel, { x: st.measurePoint.x, y: st.measurePoint.y, h: Math.max(1.5, this.terrain.height(st.measurePoint.x, st.measurePoint.y)), indoor: 5 }, st.env);
    else if (sel) pointInfo = this.terrain.linkAt(sel, { x: 2.30, y: 2.90, h: Math.max(2, this.terrain.height(2.30, 2.90)), indoor: 6, kind: 'village' }, st.env);
    showWhy({ city: st.city, mission: st.mission, evalRes: st.evalRes, selectedBs: sel, pointInfo: { link: pointInfo } });
  }

  // ---- SDR scenario & meters ----
  getRadioScenario() {
    const scenario=Game.prototype._baseRadioScenario.call(this);
    const st=this.state;
    if(!st||st.monitoredRelayId)return scenario;
    const byId=new Map((st.stations||[]).map(s=>[s.id,formatFor(s)]));
    return {...scenario,signals:addAirActivity(scenario.signals,st.airActivitySeconds||0,{
      centerMHz:this.spectrum.centerMHz,spanMHz:this.spectrum.spanMHz,
      allowed:(source,fc)=>{const fmt=byId.get(source.id);return !fmt||!fmt.broadcast||broadcastFrequencyAllowed(fmt,fc);}
    })};
  }

  _baseRadioScenario() {
    const st = this.state;
    if (!st) return { signals: [], noiseDbm: -105 };
    const c = this.spectrum.centerMHz;
    if((st.retro||st.broadcast||st.fullSandbox) && st.monitoredRelayId) {
      const link=st.infrastructureStatus?.links.find(l=>l.id===st.monitoredRelayId&&l.type==='rrl');
      if(link) {
        const video=link.waveform==='fm-video';
        return {signals:[{id:link.id,kind:video?'tvAnalog':'lte',audioKind:video?'fm-video':link.waveform==='fm-radio'?'fm-radio':'lte',own:true,tag:`${link.service==='mmds'?'MMDS':'РРЛ'} · ${video?'ЧМ-видео':link.waveform==='fm-radio'?'ЧМ-аудио':'данные'}`,label:`Приёмный конец ${link.to} · ${link.status.reason}`,fcMHz:link.ghz*1000,bwMHz:link.width,levelDbm:Number.isFinite(link.status.rx)?link.status.rx:-150}],noiseDbm:-110};
      }
      st.monitoredRelayId=null;
    }
    if (st.city) {
      if (!st.measurePoint) return { signals: [], noiseDbm: -118 };
      const links = st.cityMeasurement?.point === st.measurePoint ? st.cityMeasurement.links : [];
      const signals = st.stations.filter(s => s.online).map((s, index) => {
        const fmt = formatFor(s);
        const link = this.terrain.linkAt(s, st.measurePoint, st.env);
        const kind = fmt.broadcast?(fmt.digital?'lte':fmt.service==='tv'?'tvAnalog':'nmt'):({ wifi868: 'lte', wifi2400: 'lte', wifi5000: 'lte', wibro2300: 'lte', wimax3500: 'lte', nmt450: 'nmt', cdmaone: 'cdma', cdma450: 'cdma', gsm1800: 'gsm', damps: 'damps', dect: 'damps', gsm900: 'gsm', umts2100: 'umts', nr3500: 'nr' })[fmt.id] || 'lte';
        return { id: s.id, kind, audioKind:signalAudioProfile(fmt)||kind, own: true, tag: fmt.short, fcMHz: fmt.rxMHz + (fmt.broadcast?0:(index % 3) * 0.05), bwMHz: fmt.broadcast || fmt.omni || fmt.retroStage != null ? fmt.bwMHz : ({ nmt450: 0.025, cdmaone: 1.25, cdma450: 1.25, gsm1800: 0.2, lte450: 5, lte800: 10, damps: 0.03, dect: 1.728, gsm900: 0.2, umts2100: 5, nr3500: 18 })[fmt.id] || 10, levelDbm: link.rsrp, rdsText:rdsDescription(s),label: `${s.name} · ${fmt.short} · модель в точке замера${link.aircraft?.count?` · самолёт: ${link.aircraft.gainDb.toFixed(1)} дБ, Доплер ${link.aircraft.dopplerHz.toFixed(0)} Гц`:''}${rdsDescription(s)}` };
      });
      const sound=signals.map(p=>tvSoundCarrier(p,st.stations.find(s=>s.id===p.id))).filter(Boolean);
      return { signals:[...signals,...sound], noiseDbm: -118 };
    }
    const signals = [];
    let noiseDbm = -105;
    const env = st.env || {};
    const wxPenalty = env.weather === 'wetsnow' ? 3 : (env.weather === 'rain' ? 1.5 : 0);
    const wxHi = env.weather === 'wetsnow' ? 4 : (env.weather === 'rain' ? 2 : 0);
    const onlineFmt = id => st.stations.some(s => s.online && formatFor(s).id === id);
    const anyOnline = st.stations.some(s => s.online);
    const withRogue = (list, baseNoise) => {
      const rp = env.repeater;
      if (rp && rp.active) {
        const fc = rp.fcMHz || 1809.4;
        if (Math.abs(fc - c) <= Math.max(90, this.spectrum.spanMHz)) {
          const eirp = rp.eirpDbm != null ? rp.eirpDbm : 32;
          list.push({ id: 'rogue', kind: 'rogue', audioKind: 'rogue', own: false, tag: 'REP', fcMHz: fc, bwMHz: rp.bwMHz || 5.0, levelDbm: Math.round((-98 + eirp) * 10) / 10, label: 'Чужой репитер' });
          return { signals: list, noiseDbm: Math.max(baseNoise, -102) };
        }
      }
      return { signals: list, noiseDbm: baseNoise };
    };

    if (c >= 3200) {
      // 5G NR n78: wide own carrier (or regional reference), neighbour block & thin SSB burst marker.
      const on = onlineFmt('nr3500');
      signals.push({ id: 'own5', kind: on ? 'own' : 'neighbor', audioKind: 'nr', own: on, tag: '5G', fcMHz: 3520, bwMHz: 18, levelDbm: on ? -77 - wxHi : -82 - wxHi * 0.6, label: on ? '5G n78 · наша БС' : '5G n78 · сеть района' });
      signals.push({ id: 'ssb5', kind: 'ssb', audioKind: 'beacon', own: false, tag: 'SSB', fcMHz: 3505.0, bwMHz: 0.4, levelDbm: on ? -83 - wxHi * 0.5 : -87, label: '5G SSB · опорный блок' });
      signals.push({ id: 'n5', kind: 'neighbor', audioKind: 'nr', own: false, tag: '5G', fcMHz: 3536, bwMHz: 10, levelDbm: anyOnline ? -88 - wxHi * 0.5 : -90, label: 'сосед n78' });
      return withRogue(signals, noiseDbm);
    }
    if (c >= 2400) {
      // 4G LTE B7: three separated 10–16 MHz blocks so rogue 2649.0 MHz reads between them.
      const on = onlineFmt('lte2600');
      signals.push({ id: 'own7', kind: on ? 'own' : 'neighbor', audioKind: 'lte', own: on, tag: '4G B7', fcMHz: 2638, bwMHz: 16, levelDbm: on ? -78 - wxHi * 0.8 : -82 - wxHi * 0.5, label: on ? '4G B7 · наша БС' : '4G B7 · сеть района' });
      signals.push({ id: 'b7a', kind: 'neighbor', audioKind: 'lte', own: false, tag: 'B7', fcMHz: 2625, bwMHz: 10, levelDbm: -87 - wxHi * 0.4, label: 'LTE B7 · дальний сектор' });
      signals.push({ id: 'n7', kind: 'neighbor', audioKind: 'lte', own: false, tag: 'B7', fcMHz: 2657, bwMHz: 10, levelDbm: anyOnline ? -88 - wxHi * 0.5 : -90, label: 'сосед B7' });
      return withRogue(signals, noiseDbm);
    }
    if (c >= 1950) {
      // 3G UMTS / LTE B1: compact 5 MHz carriers.
      const on = onlineFmt('umts2100');
      signals.push({ id: 'own1', kind: on ? 'own' : 'neighbor', audioKind: 'umts', own: on, tag: '3G', fcMHz: 2135, bwMHz: 5, levelDbm: on ? -79 - wxPenalty : -83 - wxPenalty * 0.5, label: on ? '3G B1 · наша БС' : '3G B1 · сеть района' });
      signals.push({ id: 'u1a', kind: 'neighbor', audioKind: 'umts', own: false, tag: '3G', fcMHz: 2126.5, bwMHz: 5, levelDbm: -88 - wxPenalty * 0.5, label: 'UMTS B1 · дальняя сота' });
      signals.push({ id: 'n1', kind: 'neighbor', audioKind: 'umts', own: false, tag: 'B1', fcMHz: 2145, bwMHz: 5, levelDbm: anyOnline ? -89 : -91, label: 'сосед B1' });
      return { signals, noiseDbm };
    }
    if (c < 1200) {
      if (c >= 910) {
        // 2G GSM 900: comb of narrow 200 kHz carriers; traffic channels show TDMA bursts on the waterfall.
        const on = onlineFmt('gsm900');
        const wxG = wxPenalty * 0.4;
        signals.push({ id: 'bcch900', kind: 'gsm', audioKind: 'gsm', own: on, tag: 'BCCH', fcMHz: 942.2, bwMHz: 0.2, bursts: false, levelDbm: on ? -74 - wxG : -80 - wxG, label: on ? 'GSM BCCH · наша 2G' : 'GSM BCCH · сеть района' });
        signals.push({ id: 'own900', kind: 'gsm', audioKind: 'gsm', own: on, tag: '2G', fcMHz: 944.0, bwMHz: 0.2, bursts: true, levelDbm: on ? -78 - wxG : -84 - wxG, label: on ? '2G TCH · наша БС' : '2G TCH · речевые пачки' });
        signals.push({ id: 'tch900', kind: 'gsm', audioKind: 'gsm', own: false, tag: 'TCH', fcMHz: 946.6, bwMHz: 0.2, bursts: true, levelDbm: on ? -81 - wxG : -87 - wxG, label: 'GSM TCH · соседний канал' });
        signals.push({ id: 'n900', kind: 'gsm', audioKind: 'gsm', own: false, tag: '900', fcMHz: 950.4, bwMHz: 0.2, bursts: false, levelDbm: anyOnline ? -87 : -90, label: 'GSM · дальняя вышка' });
        return { signals, noiseDbm: -105.5 };
      }
      // Archive D-AMPS 800/1900: hidden until all 3 shifts are done (same lock as BS placement).
      const on = onlineFmt('damps');
      if (!st?.retro) return { signals: [], noiseDbm: -106 };
      signals.push({ id: 'da1', kind: 'damps', audioKind: 'damps', own: on, tag: 'D-AMPS', fcMHz: 880.3, bwMHz: 0.06, levelDbm: on ? -75 : -81, label: on ? 'D-AMPS · наша БС' : 'D-AMPS · архивный канал' });
      signals.push({ id: 'da0', kind: 'damps', audioKind: 'damps', own: on, tag: 'DCC', fcMHz: 879.2, bwMHz: 0.06, levelDbm: on ? -79 : -85, label: 'D-AMPS · цифровой контроль' });
      signals.push({ id: 'da2', kind: 'damps', audioKind: 'damps', own: false, tag: 'TDMA', fcMHz: 881.1, bwMHz: 0.06, levelDbm: on ? -81 : -86, label: 'TDMA слот' });
      signals.push({ id: 'da3', kind: 'damps', audioKind: 'damps', own: false, tag: 'VOICE', fcMHz: 884.7, bwMHz: 0.06, levelDbm: on ? -84 : -88, pulsing: true, label: 'TDMA речь' });
      return { signals, noiseDbm: -106 };
    }
    // 1200..1950 МГц: 4G LTE B3 (1800 МГц) + учебные сигналы смены / чужой репитер (campaign baselines unchanged).
    if (st.missionId === 'm1') {
      if (st.build.powerOn) signals.push({ id: 'own', kind: 'own', audioKind: 'lte', own: true, tag: '4G', fcMHz: 1803, bwMHz: 10, levelDbm: -80, label: 'Наша БС' });
      signals.push({ id: 'far', kind: 'neighbor', audioKind: 'lte', own: false, tag: '4G', fcMHz: 1816, bwMHz: 10, levelDbm: st.build.powerOn ? -94 : -101, label: 'Дальняя сота' });
      if (st.build.cables.has('bh')) signals.push({ id: 'beacon', kind: 'tone', audioKind: 'beacon', own: false, tag: 'РРЛ', fcMHz: 1791.5, bwMHz: 0.3, levelDbm: -90, label: 'Опорный маяк' });
      return { signals, noiseDbm };
    }
    const online4 = st.stations.filter(s => s.online && formatFor(s).id === 'lte1800');
    const hasOwn = online4.length > 0;
    const mainLvl = hasOwn ? -82 - wxPenalty - (st.showNest ? 4 : 0) : (st.missionId === 'sandbox' ? -86 : -114);
    signals.push({ id: 'own', kind: 'own', audioKind: 'lte', own: hasOwn, tag: '4G', fcMHz: 1803, bwMHz: 10, levelDbm: mainLvl, label: hasOwn ? '4G B3 · наша сеть' : (st.missionId === 'sandbox' ? '4G B3 · сеть района' : '4G B3 · нет своей БС') });
    const east = st.stations.find(s => s.padId === 'p3');
    signals.push({ id: 'east', kind: 'neighbor', audioKind: 'lte', own: false, tag: '4G', fcMHz: 1816, bwMHz: 10, levelDbm: online4.length > 1 || anyOnline ? -90 - wxPenalty : -100, fading: !!(east && !east.online && st.missionId === 'm3' && st.caseState.index === 1), label: 'Соседняя БС' });
    if (env.repeater && env.repeater.active) {
      const eirp = env.repeater.eirpDbm != null ? env.repeater.eirpDbm : 32;
      signals.push({ id: 'rogue', kind: 'rogue', audioKind: 'rogue', own: false, tag: 'REP', fcMHz: env.repeater.fcMHz || 1809.4, bwMHz: env.repeater.bwMHz || 5.0, levelDbm: Math.round((-98 + eirp) * 10) / 10, label: 'Чужой репитер' });
      noiseDbm = -102;
    }
    return { signals, noiseDbm };
  }

  onVfoChange(vfo, info) {
    const el = document.getElementById('vfo-label');
    if (el) el.innerHTML = `${vfo.toFixed(2)} <small>МГц</small>`;
    const cap = document.getElementById('vfo-caption');
    if (cap) {
      const h = info.hit;
      cap.textContent = info.onRogue ? '⚠ Чужой горб + «звон» репитера'
        : (h ? (h.own ? 'Наша сеть · ' + (h.tag || h.label) : (h.label || 'Несущая сети')) : 'Между сигналами · шум эфира');
      cap.style.color = info.onRogue ? '#dfba73' : '';
      cap.title = h ? `${h.label || ''} · ${h.fcMHz.toFixed(2)} МГц · ${Math.round(h.levelDbm)} dBm` : 'Между несущими';
    }
    const bandwidthInput=document.getElementById('sdr-bandwidth');
    if(bandwidthInput&&document.activeElement!==bandwidthInput)bandwidthInput.value=String(Number((this.spectrum.bwMHz*1000).toFixed(3)));
    const spanInput=typeof document==='undefined'?null:document.getElementById('sdr-span');
    if(spanInput&&document.activeElement!==spanInput)spanInput.value=String(Number(this.spectrum.spanMHz.toFixed(4)));
    document.getElementById('sdr-band-label').textContent = (this.state?.retro||this.state?.broadcast)&&this.state.monitoredRelayId?`РРЛ / MMDS · ${this.spectrum.centerMHz.toFixed(1)} МГц`:this.state?.broadcast ? `${formatFor(this.state.stations.find(s=>s.id===this.state.selectedBsId)||{formatId:this.state.nextFormatId}).label} · ${this.spectrum.centerMHz.toFixed(3)} МГц` : this.state?.retro && this._selectedSdrBand?.centerMHz === this.spectrum.centerMHz && this._sdrBandAllowed(sdrBandById(this._selectedSdrBand.id)) ? sdrBandById(this._selectedSdrBand.id).title : bandLabelAt(this.spectrum.centerMHz);
    const st = this.state;
    const showMark = (st && st.missionId === 'm3' && st.caseState.index === 0 && !st.caseState.markerOk) || (st && st.missionId === 'sandbox' && !st.city);
    document.getElementById('mark-peak-btn').classList.toggle('hidden', !showMark);
    const sub = document.getElementById('case-mark-vfo-sub');
    if (sub && st) {
      const otherBand = st.missionId === 'm3' && st.caseState.index === 0 && !st.caseState.markerOk && sdrBandAt(this.spectrum.centerMHz) !== '1800';
      sub.textContent = `VFO ${vfo.toFixed(2)} МГц · ${st.caseState.markerOk ? 'улика в досье' : (info.onRogue ? 'аномалия в полосе — можно фиксировать' : (otherBand ? 'выбери чип 1800 · горб ~1809,4 МГц' : 'сначала наведись на горб ~1809,4 МГц'))}`;
      const card = sub.closest('.action-card');
      if (card) card.classList.toggle('ready', !st.caseState.markerOk && info.onRogue);
    }
    this._syncSdrChrome();
  }

  updateMeters() {
    const m = this.spectrum.measure;
    const p = m.powerDbm;
    const snr = m.snrDb;
    document.getElementById('smeter-val').textContent = p < -116 ? 'шум' : `${p.toFixed(1)} dBm`;
    document.getElementById('smeter-fill').style.width = `${clamp((p + 120) / 80 * 100, 2, 100)}%`;
    const word = snr >= 20 ? `отлично · ${snr.toFixed(0)} дБ` : (snr >= 10 ? `норма · ${snr.toFixed(0)} дБ` : (snr >= 4 ? `слабо · ${snr.toFixed(0)} дБ` : `${snr.toFixed(0)} дБ`));
    const sv = document.getElementById('snr-val');
    sv.textContent = word;
    sv.className = `val mono ${snr >= 10 ? 'ok-text' : (snr >= 4 ? 'warn-text' : 'err-text')}`;
    document.getElementById('snr-fill').style.width = `${clamp((snr + 5) / 40 * 100, 2, 100)}%`;
    const verdict = document.getElementById('sdr-verdict');
    const info = this.spectrum.inspectVfo();
    if (info.onRogue) { verdict.textContent = '⚠ В полосе VFO — подозрительный чужой сигнал'; verdict.className = 'sdr-verdict bad'; }
    else if (m.jammed) { verdict.textContent = 'В обзоре есть чужой пик — наведись на него'; verdict.className = 'sdr-verdict bad'; }
    else if (info.hit && snr >= 10) { verdict.textContent = '✓ Полезный сигнал заметно выше шума'; verdict.className = 'sdr-verdict good'; }
    else { verdict.textContent = 'Слушаем полосу · тяни по спектру для настройки'; verdict.className = 'sdr-verdict'; }
    this._updateSdrSignals(info, m);
    const note = document.getElementById('sdr-note');
    if (note && this.state) {
      const mid = this.state.missionId;
      const cIdx = this.state.caseState ? this.state.caseState.index : 0;
      const bandId = sdrBandAt(this.spectrum.centerMHz);
      const point = this.state.measurePoint;
      const key = `${this.state.monitoredRelayId||''}:${mid}:${cIdx}:${bandId}:${info.onRogue}:${m.jammed}:${isDampsUnlocked(this.progress) ? 1 : 0}:${this.state.city ? (point ? `${point.x.toFixed(3)},${point.y.toFixed(3)}` : 'no-point') : ''}`;
      if (note.dataset.key !== key) {
        note.dataset.key = key;
        const case1800Away = mid === 'm3' && cIdx === 0 && bandId !== '1800';
        if((this.state.retro||this.state.broadcast||this.state.fullSandbox)&&this.state.monitoredRelayId){note.textContent='Монитор приёмного конца РРЛ/MMDS. ЧМ-видео — синтетический демодулированный растр, не звук телевизионной программы. Возврат: Терминалы / транспорт → Вернуться к абонентскому приёму.';}
        else if (this.state.city) {
          note.innerHTML = point ? `<b>Эфир в точке замера: ${cityGeo(point.x, point.y).lat.toFixed(4)}°, ${cityGeo(point.x, point.y).lon.toFixed(4)}°.</b><br><span class="dim">Учтены рельеф SRTM, направление секторов, дальность и погода. Это модель вашей сети, не реальный эфир.</span>` : '<b>Выберите «Замер» и точку на карте.</b><br><span class="dim">Водопад покажет рассчитанный приём от ваших станций в этой точке, а не реальный эфир.</span>';
        } else if (case1800Away) note.innerHTML = `<b>Сейчас открыт диапазон ${escapeHtml(bandLabelAt(this.spectrum.centerMHz))}.</b><br><span class="dim">По делу у ЖК аномалия ~1809,4 МГц — нажми чип <b>1800</b> у SDR, затем «◎ Навести на пик». Другие диапазоны можно сравнить и прослушать свободно.</span>`;
        else if (m.jammed) note.innerHTML = info.onRogue
          ? '<b>Чужой «горб» с иголкой на краю.</b><br><span class="dim">Дешёвый незаконный репитер усиливает шум и входит в генерацию — вышка «глохнет» на приём. На слух (кнопка «Прослушка») — грубый шум и тихий звон.</span>'
          : `<b>В обзоре виден лишний горб (~${info.rogue ? info.rogue.fcMHz.toFixed(1) : '1809,4'} МГц).</b><br><span class="dim">Широкий ровный блок — сеть. Узкий дрожащий горб с «звоном» — кандидат в помеху.</span>`;
        else if (mid === 'm3' && cIdx === 1 && bandId === '1800') note.innerHTML = '<b>Радиоспектр чистый!</b><br><span class="dim">Значит, дело не в эфире к телефонам: проверяем транспортный радиомост между сопками.</span>';
        else if (mid === 'm3' && cIdx === 2 && bandId === '1800') note.innerHTML = '<b>Сопка ещё вещает от АКБ,</b> а восточная несущая пропадает из-за транспорта.<br><span class="dim">Дистанцию обрыва оптики покажет OTDR.</span>';
        else {
          const byBand = {
            '900': '<b>900 МГц · гребёнка узких каналов GSM (200 кГц).</b> Пунктир на водопаде — пачки TDMA; на слух — мягкое жужжание ~217 Гц. Голос и SMS достают далеко, но полосы для вечернего видео мало.',
            '1800': '<b>Верх — спектр</b> (сейчас), <b>низ — «водопад»</b> (ровно последние 4 с). Ровный блок — полоса LTE B3; чужой горб — повод навести VFO.',
            '2100': '<b>2100 МГц · блоки по 5 МГц (3G UMTS / LTE B1).</b> Голос и умеренные данные: полоса уже, чем у 4G, поэтому одна сота быстрее упирается в вечернюю нагрузку.',
            '2600': '<b>2600 МГц · блоки LTE B7.</b> Больше ресурса для кварталов (~300 Мбит/с на свою БС), но короче плечо через лес и плотную застройку.',
            '3500': '<b>3500 МГц · широкая несущая 5G NR n78 + пунктир SSB.</b> Максимум ёмкости там, куда достаёт луч; дождь и мокрый снег заметнее съедают запас.',
            '450': '<b>NMT-450.</b> Учебная модель узкой аналоговой FM-несущей.',
            '850': '<b>cdmaOne.</b> Учебная модель широкополосной CDMA-несущей.',
            '800': '<b>800 МГц · архив D-AMPS (IS-54/136).</b> Узкие TDMA-каналы 30 кГц: цифровой голос и SMS ранней сотовой эпохи Приморья, без современного мобильного интернета.',
          };
          const extra = (bandId === '800' && !this.state.retro) ? '<b>Ниже 910 МГц — край обзора.</b> Здесь нет доступных современных диапазонов.' : byBand[bandId];
          note.innerHTML = `${extra}<br><span class="dim">Учебная модель эфира и синтез тембра по вашим БС и сетям района — не запись реальной сети оператора. Прослушка VFO при старте замьючена.</span>`;
        }
      }
    }
  }

  _updateSdrSignals(info, m) {
    const box = document.getElementById('sdr-signals');
    if (box) {
      const all = this.spectrum.visibleSignals();
      const show = all.slice(0, 4);
      const structKey = `${this.state?.broadcast?'broadcast':''}|${!!this.state?.measurePoint}|${sdrBandAt(this.spectrum.centerMHz)}|${all.length}|${show.map(s => `${s.id}:${s.fcMHz}:${Math.round(s.levelDbm)}:${s.own ? 1 : 0}:${s.label}`).join(';')}`;
      if (box.dataset.key !== structKey) {
        box.dataset.key = structKey;
        if (!show.length) box.innerHTML = this.state?.broadcast?`<div class="sig-empty dim">${!this.state.measurePoint?'Выберите «Замер» и точку на карте — SDR показывает приём в этой точке.':'В текущей полосе нет передатчиков · настройтесь на нужный передатчик.'}</div>`:'<div class="sig-empty dim">В окне только шум полосы · выбери диапазон выше</div>';
        else box.innerHTML = `<div class="sig-head"><span>Сигналы в полосе</span><span class="dim mono">${all.length > 4 ? `4 из ${all.length}` : all.length} · клик → VFO</span></div>` + show.map(s => {
          const cls = [s.kind === 'rogue' ? 'rogue' : '', s.own ? 'own' : ''].filter(Boolean).join(' ');
          const lvl = s.levelDbm <= -112 ? '≤ −112' : `${Math.round(s.levelDbm)} dBm`;
          return `<button type="button" class="sdr-sig ${cls}" data-sig-fc="${s.fcMHz}" data-sig-id="${escapeHtml(s.id || '')}" aria-pressed="false" title="Навести VFO на ${s.fcMHz.toFixed(2)} МГц · ${escapeHtml(s.label || 'сигнал')}"><span class="sig-f mono">${s.fcMHz.toFixed(1)}</span><span class="sig-n">${escapeHtml(s.label || 'Несущая')}</span><span class="sig-l mono">${lvl}</span></button>`;
        }).join('');
      }
      const hitId = info && info.hit ? info.hit.id : '';
      box.querySelectorAll('[data-sig-id]').forEach(el => {
        const on = !!hitId && el.dataset.sigId === hitId && m.powerDbm > -113;
        el.classList.toggle('tuned', on);
        el.setAttribute('aria-pressed', String(on));
      });
    }
    const sub = document.getElementById('sdr-audio-sub');
    if (sub) {
      const rxSig = info.onRogue ? info.rogue : info.hit;
      const prof = rxProfileOf(rxSig, m.powerDbm, -128);
      const desc = prof==='tv-sound'?`${rxSig.tag} · контрольный тон 400–1000 Гц`:(SIGNAL_AUDIO_TEXT[prof]?.replace('AM-огибающая',this.audio.demodulation==='NFM'?'NFM-дискриминатор':'AM-огибающая')) || (this.state?.broadcast&&rxSig?`${rxSig.tag} · учебный синтез`:RX_PROFILE_TEXT[prof] || RX_PROFILE_TEXT.noise);
      const audible = this.audio.isRxAudible();
      const modalPause = audible && (isModalOpen() || (this.state && this.state.finished));
      const txt = audible ? (modalPause ? `Пауза (окно поверх пульта) · ${desc}` : `Слышно: ${m.powerDbm < -110 && prof!=='noise'?'Слабый след в шуме · ':''}${desc}${rxSig?.rdsText||''}`) : `Мьют · под VFO: ${desc}`;
      if (sub.textContent !== txt) sub.textContent = txt;
      sub.classList.toggle('warn-text', audible && prof === 'rogue');
      sub.title = 'Учебный синтез тембра по типу сигнала под VFO, не запись реальной сети оператора';
    }
  }

  // ---- Canvas input ----
  _bindCanvas() {
    const vp = document.getElementById('viewport');
    const tip = document.getElementById('hover-readout');
    let down = null;
    const pointers = new Map();
    let pinchDistance = 0;
    let suppressClick = false;
    this.canvas.addEventListener('wheel', e => {
      if (!this.state || this.state.stage !== 'map') return;
      e.preventDefault();
      const r = this.canvas.getBoundingClientRect();
      this.mapView.zoomAt(Math.exp(-clamp(e.deltaY, -200, 200) * 0.002), e.clientX - r.left, e.clientY - r.top);
      this._cardPosKey = ''; this.renderMapCard();
    }, { passive: false });
    this.canvas.addEventListener('pointerdown', e => {
      if (!this.state || this.state.stage === 'sdr') return;
      down = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
      if (this.state.stage === 'map') {
        if (this.state.city && !pointers.size) {
          const r = this.canvas.getBoundingClientRect();
          const hit = this.mapView.pick(e.clientX - r.left, e.clientY - r.top, this.state);
          if (hit.type === 'sector' && this.state.mapTool !== 'phone' && !this.state.infraPlacement && !this.state.infraDraft) down.sector = hit;
        }
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.canvas.setPointerCapture(e.pointerId);
        if (pointers.size > 1) { suppressClick = true; down.moved = true; const [a, b] = [...pointers.values()]; pinchDistance = Math.hypot(a.x - b.x, a.y - b.y); }
      }
    });
    this.canvas.addEventListener('pointerup', e => {
      if (!this.state || this.state.stage === 'sdr') return;
      pointers.delete(e.pointerId);
      if (down?.sector) this.canvas.style.cursor = 'grab';
      if (pointers.size === 1 && suppressClick) { const remaining = [...pointers.values()][0]; down = { x: remaining.x, y: remaining.y, lastX: remaining.x, lastY: remaining.y, moved: true }; pinchDistance = 0; }
      if (suppressClick || (down && down.moved)) { if (!pointers.size) { suppressClick = false; down = null; } return; }
      // A small finger movement must not place a new site beside a handle.
      const click = down?.sector ? down : { x: e.clientX, y: e.clientY };
      down = null;
      const r = this.canvas.getBoundingClientRect();
      tip.classList.add('hidden');
      this.handleSceneClick(click.x - r.left, click.y - r.top, r.width, r.height);
    });
    this.canvas.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); down = null; if (!pointers.size) suppressClick = false; });
    this.canvas.addEventListener('pointermove', e => {
      const r = this.canvas.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      if (this.state && this.state.stage === 'map' && pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size >= 2) {
          const [a, b] = [...pointers.values()];
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinchDistance > 0) this.mapView.zoomAt(distance / pinchDistance, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
          pinchDistance = distance; suppressClick = true;
          tip.classList.add('hidden'); this._cardPosKey = ''; this.renderMapCard(); return;
        }
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) down.moved = true;
        if (down?.moved && down.sector) {
          const { station, i } = down.sector;
          const p = this.mapView.toScreen(station.x, station.y);
          tip.classList.add('hidden'); this.canvas.style.cursor = 'grabbing';
          if (Math.hypot(px - p.x, py - p.y) > 10) this.setCityAzimuth(station, bearingDeg(p.x, p.y, px, py) - i * 120);
          return;
        }
        if (down && down.moved) {
          this.mapView.panBy(e.clientX - down.lastX, e.clientY - down.lastY);
          down.lastX = e.clientX; down.lastY = e.clientY;
          tip.classList.add('hidden'); this._cardPosKey = ''; this.renderMapCard(); return;
        }
      }
      if (this.state.stage === 'map') {
        const hit = this.mapView.pick(px, py, this.state);
        this.mapView.hover = this.state.infraDraft?{...hit,wx:this.mapView.toWorld(px,py).x,wy:this.mapView.toWorld(px,py).y}:hit;
        const d = this.mapView.describe(hit, this.state);
        if (d && (hit.type !== 'ground' || d.lines.length > 1)) {
          tip.innerHTML = `<b>${escapeHtml(d.title)}</b>${d.lines.map(l => `<div class="sub">${escapeHtml(l)}</div>`).join('')}`;
          tip.classList.remove('hidden');
          this.positionHoverReadout(tip,px,py,r.width,r.height);
        } else tip.classList.add('hidden');
        this.canvas.style.cursor = this.state.infraDraft ? 'crosshair' : this.state.city && hit.type==='ground' && this.state.mapTool!=='measure' && !isPrimorye(hit.wx,hit.wy) ? FORBIDDEN_BUILD_CURSOR : hit.type === 'sector' ? 'grab' : this.state.mapTool === 'repeater' ? 'cell' : (hit.type === 'ground' ? (this.state.allowPlace && this.state.placeMode ? 'copy' : 'crosshair') : 'pointer');
      } else if (this.state.stage === 'mast') {
        const id = this.mastView.pick(px, py, r.width, r.height,this.state.missionId==='m1'?this.state.build.placed:null);
        const step = BUILD_STEPS.find(s => s.id === id);
        if (step) {
          const done = this.state.build.placed.has(step.id);
          tip.innerHTML = `<b>${escapeHtml(step.title)}</b><div class="sub">${escapeHtml(done ? step.done : `Клик — установить (${step.cost} б.)`)}</div>`;
          tip.classList.remove('hidden');
          this.positionHoverReadout(tip,px,py,r.width,r.height);
        } else tip.classList.add('hidden');
        this.canvas.style.cursor = id ? 'pointer' : 'default';
      } else {
        tip.classList.add('hidden');
      }
    });
    this.canvas.addEventListener('pointerleave', () => tip.classList.add('hidden'));
  }

  positionHoverReadout(tip,x,y,w,h){
    tip.style.width=`${Math.max(0,Math.min(290,w-16))}px`;
    tip.style.maxWidth=tip.style.width;
    const position=floatingBoxPosition(x,y,w,h,tip.offsetWidth,tip.offsetHeight);
    tip.style.left=`${position.left}px`;tip.style.top=`${position.top}px`;
  }

  handleSceneClick(px, py, w, h) {
    const st = this.state;
    if (st.stage === 'map') {
      if(st.infraDraft){this._handleFiberClick(px,py);return;}
      if (st.city) { this._handleCityClick(px, py); return; }
      if (st.missionId === 'sandbox' && st.mapTool === 'repeater') {
        const w = this.mapView.toWorld(px, py);
        if (w.x < 0 || w.y < 0 || w.x > WORLD.w || w.y > WORLD.h) { toast('Установка доступна только на учебном полигоне', 'info'); return; }
        this.placeRepeaterAt(clamp(w.x, 0.05, WORLD.w - 0.05), clamp(w.y, 0.05, WORLD.h - 0.05), { source: 'map' });
        return;
      }
      const hit = this.mapView.pick(px, py, st);
      if (hit.type === 'city') { toast('Это обзор города; установку станций выполняйте на учебном полигоне', 'info'); return; }
      if (hit.type === 'pad') this.placeStationAt(hit.pad.x, hit.pad.y, hit.pad);
      else if (hit.type === 'station') {
        st.selectedBsId = hit.id;
        st.selectedClusterId = null;
        if (st.missionId === 'm2' || st.missionId === 'sandbox') {
          st.mapCardOpen = true;
          if (st.missionId === 'sandbox') st.sandboxTab = 'antenna';
          this._cardPosKey = '';
        }
        this.audio.blip('click');
        this.renderTools();
        this.renderMapCard();
        const d = this.mapView.describe(hit, st);
        if (d) this.say(`${d.title}. Категории справа и в карточке на карте: 1 Установка · 2 Секторы · 3 Диапазон · 4 Канал.`);
      } else if (hit.type === 'cluster') {
        const cl = (st.evalRes ? st.evalRes.clusters : CLUSTERS).find(c => c.id === hit.id) || hit.cluster;
        st.selectedClusterId = cl.id;
        st.measurePoint = { x: cl.x, y: cl.y, label: cl.short };
        const serv = cl.centerRes && cl.centerRes.link ? st.evalRes.stations.find(s => s.id === cl.centerRes.link.bsId) : (st.evalRes && st.evalRes.stations[0]);
        if (serv) st.selectedBsId = serv.id;
        this.say(`${cl.icon} ${cl.name}: ${cl.reason || 'нет данных'}${cl.meanRsrp != null && cl.meanRsrp > -135 ? ` (средний RSRP ${cl.meanRsrp.toFixed(0)} dBm, SINR ${cl.meanSinr.toFixed(0)} дБ).` : '.'} Вкладка «⛰» покажет, что стоит на пути луча.`);
        this.audio.blip('click');
        this.renderTools();
      } else if (hit.type === 'crane') {
        if (st.missionId === 'm3' && st.caseState.index === 1) this.inspectTool('rrl');
        else toast('Автокран работает под коридором радиомоста', 'warn', 'Когда стрела поднята — RSL пролёта падает.');
      } else if (hit.type === 'repeater') {
        if (st.missionId === 'm3' && st.caseState.index === 0) this.inspectTool('spectrum');
        else if (st.missionId === 'sandbox') {
          const rp = st.env.repeater;
          st.sandboxTab = 'scenarios';
          this.spectrum.hintRogue = true;
          this.renderTools();
          this.say(`«Серый» репитер: ${this.describeRepeaterPlace(rp)} · ${rp.freqMHz || 1800} МГц · ${rp.eirpDbm} дБм. Нажми «⌖ Точка на карте…» справа или «⌖! Репитер» над картой, чтобы перенести его.`);
          toast(`Репитер ${rp.freqMHz || 1800} МГц · горб ~${(rp.fcMHz || 1809.4).toFixed(1)} МГц`, 'warn', 'Перенос: «⌖! Репитер» над картой → клик по суше.');
        } else { this.setStage(st.mission.tabs.some(t => t.id === 'sdr') ? 'sdr' : 'map'); this.spectrum.hintRogue = true; toast('Источник помехи у ЖК — ищи горб ~1809,4 МГц на спектре слева', 'warn'); }
      } else if (hit.type === 'core') {
        showFact('rrl');
      } else if (hit.type === 'ground') {
        if (st.allowPlace && st.placeMode) this.placeStationAt(hit.wx, hit.wy, null);
        else {
          st.measurePoint = { x: hit.wx, y: hit.wy, label: 'Точка замера' };
          const d = this.mapView.describe(hit, st);
          if (d) this.say(`${d.title}: ${d.lines.join(' · ')}`);
        }
      }
    } else if (st.stage === 'mast') {
      const id = this.mastView.pick(px, py, w, h,this.state.missionId==='m1'?this.state.build.placed:null);
      if (st.missionId === 'm1') {
        if (id && id !== 'cable') this.placeBuildStep(id);
        else if (id === 'cable') {
          if (st.build.placed.size < BUILD_STEPS.length && st.build.selectedStep) this.placeBuildStep(st.build.selectedStep);
          else this.connectNextCable();
        }
      } else if (st.showNest) showFact('vswr');
    }
  }

  // ---- Main frame ----
  frame(tMs) {
    const tSec = tMs / 1000;
    const dt = this.lastFrame ? clamp(tSec - this.lastFrame, 0, 0.1) : 1 / 60;
    this.lastFrame = tSec;
    const st = this.state;
    if (!st) return;
    const startOpen = !!(this.startScreen && this.startScreen.isOpen);
    const blocked = doesModalPauseGame() || st.finished || startOpen || document.hidden;
    const paused = blocked || !!(st.city && st.clock?.paused);
    const gameHours = st.city ? advanceClock(st.clock,dt,blocked) : 0;
    if(!paused)st.airActivitySeconds=(st.airActivitySeconds||0)+dt;
    if(st.city){st.env.aviationSeconds=(st.airActivitySeconds||0)*20;st.env.aircraft=flightsAt(st.env.aviationSeconds,st.retro);
      if(!this.civilSeaRoutes)this.civilSeaRoutes=CIVIL_PORTS.map(port=>({port,path:buildSeaRoute(port,(x,y)=>this.terrain.isWater(x,y))}));
      st.env.ships=shipsAt(st.env.aviationSeconds,this.civilSeaRoutes,(x,y)=>this.terrain.isWater(x,y));}
    const simDt = st.city ? gameHours * 2 : dt;
    const sceneTime = st.city ? st.elapsed : tSec;
    this._updateWeather();
    if(st.city&&!paused){const damaged=advanceWeatherDamage(st,gameHours),thermalChanged=advanceThermal(st,gameHours);if(damaged||thermalChanged)this.recompute({keepTools:true});}
    this._syncGameClock(blocked);
    this.clockSaveTimer = (this.clockSaveTimer || 0) + dt;
    if (this.clockSaveTimer >= 2) {this.clockSaveTimer=0;this._saveGameClock();}

    if(!startOpen && !this._restoring) {
      this.sessionSaveTimer=(this.sessionSaveTimer||0)+dt;
      if(this.sessionSaveTimer>=180){this.sessionSaveTimer=0;this.autoSave();}
    }
    if (startOpen) {
      this.startScreen.update(dt, tSec);
      this.meterTimer += dt;
      if (this.meterTimer >= 0.25) {
        this.meterTimer = 0;
        this.audio.update({ powerDbm: -108, snrDb: 0, squelch: -128, offTuneHz: 9e6, jammed: false, paused: true, signal: null });
      }
      return;
    }

    if (!paused) {
      st.elapsed += simDt;
      // Battery drain: compressed clock (~3.7 h over ~3.5 min), clamped >= 8% in M3 so no soft-lock.
      if (st.env.mainsFail && st.env.mainsFail.active) {
        const targets = st.stations.filter(s => (st.env.mainsFail.targetId ? s.id === st.env.mainsFail.targetId : (st.env.mainsFail.targetPad ? s.padId === st.env.mainsFail.targetPad : true)));
        let crossedStep = false, crossedZero = false;
        for (const s of targets) {
          const minPct = st.missionId === 'm3' ? 8 : 0;
          const before = s.batteryPct;
          s.batteryPct = Math.max(minPct, s.batteryPct - simDt * (100 / 210));
          s.onBattery = true;
          if (Math.floor(before / 10) !== Math.floor(s.batteryPct / 10)) crossedStep = true;
          if (before > 0 && s.batteryPct <= 0) crossedZero = true;
        }
        if (crossedZero) this.log('АКБ разряжены → узел отключился, трафик перешёл на соседние соты. Верни питание карточкой «Свет»', 'err');
        if (crossedZero || crossedStep) this.recompute();
      }
      // Crane boom cycle in M3 case 2 / sandbox
      if (st.env.crane && st.env.crane.active) {
        if (st.craneHoldUp > 0) st.craneHoldUp = Math.max(0, st.craneHoldUp - simDt);
        const stopped = st.missionId === 'm3' && st.caseState.craneStopped;
        const up = stopped ? false : (st.craneHoldUp > 0 ? true : (Math.sin(sceneTime * 1.05) > -0.15));
        if (up !== st.env.crane.boomUp) {
          st.env.crane.boomUp = up;
          if (st.missionId === 'm3' && st.caseState.index === 1) {
            this.log(up ? 'РРЛ: стрела в створе → RSL −91 dBm, пакетные потери' : 'РРЛ: стрела ушла → RSL −45 dBm, пролёт восстановлен', up ? 'err' : 'ok');
            this.recompute();
          } else if (st.missionId === 'sandbox') this.recompute();
        }
      }
    }

    if (!paused) this.spectrum.update(dt, sceneTime);
    const accent = accentById(this.accentMode).color;
    this.spectrum.draw(this.miniCanvas, { large: false, tSec: sceneTime, accent, paused });

    // Resize & draw main scene
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(100, Math.round(rect.width)), h = Math.max(100, Math.round(rect.height));
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (st.stage === 'map') {
      this.mapView.draw(ctx, w, h, st, sceneTime);
      const anchor = st.evalRes && st.evalRes.stations.find(o => o.id === st.selectedBsId);
      const key = `${w}x${h}|${st.mapCardOpen ? 1 : 0}|${anchor ? `${anchor.id}:${anchor.x.toFixed(3)}:${anchor.y.toFixed(3)}` : 'none'}`;
      if (key !== this._cardPosKey) { this._cardPosKey = key; positionMapStationCard(this); }
    }
    else if (st.stage === 'mast') this.mastView.draw(ctx, w, h, st, sceneTime);
    else if (st.stage === 'sdr') this.spectrum.draw(this.canvas, { large: true, tSec: sceneTime, accent, paused });
    else if (st.stage === 'profile') {
      if (st.instrument === 'otdr') drawOtdrView(ctx, w, h, st, sceneTime);
      else drawProfileView(ctx, w, h, this.terrain, st, sceneTime);
    }

    this.meterTimer += dt;
    if (this.meterTimer >= 0.12) {
      this.meterTimer = 0;
      if(st.city&&st.measurePoint&&!paused)refreshCityMeasurement(this);
      updateInfrastructureLive(this);
      this.updateMeters();
      const m = this.spectrum.measure;
      const info = this.spectrum.inspectVfo();
      const rxSig = info.onRogue ? info.rogue : info.hit;
      const sc = this.getRadioScenario();
      this.audio.update({
        powerDbm: m.powerDbm, snrDb: m.snrDb, squelch: -128,
        offTuneHz: rxSig ? (this.spectrum.vfoMHz - rxSig.fcMHz) * 1e6 : m.offTuneHz,
        jammed: m.jammed, paused:paused||isModalOpen(), signal: rxSig, receiverBandwidthHz:this.spectrum.bwMHz*1e6,
        noiseDbm: sc.noiseDbm != null ? sc.noiseDbm : -105,
      });
    }
    this.slowTimer += dt;
    if (this.slowTimer >= 1) {
      this.slowTimer = 0;
      if (st.env.mainsFail && st.env.mainsFail.active) { this.renderHud(); this._updateCaseBatteryLine(); }
    }
  }
}
