// music2sid – renderer (UI)
// (c) IT-DUMMKOPFEN, GPL-3.0
import { buildModule, analyzeMusic, convertMusic, SID_CHOICES } from '../core/music.js';
import { setModel, modelInfo } from '../core/classifier.js';
import { PRESETS, PRESET_BY_ID, CATEGORIES, CLASS_PRESETS, presetName } from '../core/library.js';
import { fitADSR } from '../core/analyze.js';
import { auditionSID } from '../core/audition.js';
import { SMP_RATE } from '../core/audio/transcribe.js';
import { MODELS } from '../core/models.js';
import { kiTargets, applyKi } from '../core/kiinstr.js';
import { T, CLASS_NAMES, HELP } from './i18n.js';

const $ = (s) => document.querySelector(s);
const api = window.m2s || {};
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('m2s.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('m2s.' + k, JSON.stringify(v)); } catch { /* ignore */ } },
};
const S = {
  lang: LS.get('lang', (navigator.language || 'de').startsWith('de') ? 'de' : 'en'),
  theme: LS.get('theme', 'dark'),
  ai: null, ctx: null, analysis: null, result: null, file: null, seed: 1, variant: 1, bpm: 0,
  assign: {}, manual: new Set(),
  mode: 'sid', playing: false, frame: 0, mute: new Array(24).fill(false), solo: -1,
  audio: null, node: null, gain: null, origBuf: null, src: null, srcStart: 0, origOffset: 0, stemSolo: null, stemBufs: {},
  loaded: 'none', savedDir: LS.get('savedDir', ''),
  use: { stems: null, drums: null }, roleAssign: {},
  models: {}, aiOpts: Object.assign({ separate: 'htdemucs_6s', vocals: 'none', drums: 'dsp' }, LS.get('aiOpts', {})), dl: null,
};
const t = (k, ...a) => { const v = T[S.lang][k]; return typeof v === 'function' ? v(...a) : (v ?? k); };
const cname = (c) => CLASS_NAMES[S.lang][c] || c;
const rname = (r) => (T[S.lang].roles[r] || r);
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const setStatus = (m) => { $('#status').textContent = m || ''; };
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FPS = 50.1245;
const STEMS = ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'];
const STEM_COL = { drums: '#ff9a3c', bass: '#6ee4ff', vocals: '#ff6f9f', guitar: '#7fe08a', piano: '#f5e06b', other: '#b78cff' };

// ------------------------------------------------------------------ i18n / theme
function applyLang() {
  document.documentElement.lang = S.lang;
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  document.querySelectorAll('[data-tt]').forEach(el => { el.title = t(el.dataset.tt); });
  $('#btnLang').textContent = S.lang === 'de' ? 'EN' : 'DE';
  if (!S.ctx) $('#songInfo').textContent = t('notLoaded');
  renderKiInfo(); renderVoiceBtns(); renderLibrary(); renderAiSelects();
  if (S.ai) renderStems();
  if (S.ctx) { renderSongInfo(); renderSamples(); renderArrangement(); renderStats(); }
}
function applyTheme() { document.body.classList.toggle('light', S.theme === 'light'); document.documentElement.classList.toggle('light', S.theme === 'light'); }

// ------------------------------------------------------------------ volume (0-100 %, default 80 %)
S.volume = Math.max(0, Math.min(100, +LS.get('volume', 80) || 0)); S.volMuted = false;
function volGain() { return S.volMuted ? 0 : 1.4 * Math.pow(S.volume / 100, 2); }
function applyVolume() {
  if (S.gain) S.gain.gain.setTargetAtTime(volGain(), S.audio.currentTime, 0.02);
  const v = $('#volume'); if (v) v.value = S.volume;
  const t2 = $('#volVal'); if (t2) t2.textContent = S.volMuted ? '—' : `${S.volume} %`;
  const ic = $('#volIcon'); if (ic) ic.textContent = (S.volMuted || S.volume === 0) ? '🔇' : S.volume < 40 ? '🔈' : S.volume < 75 ? '🔉' : '🔊';
}

// ------------------------------------------------------------------ audio
async function ensureAudio() {
  if (S.audio) { if (S.audio.state === 'suspended') await S.audio.resume(); return; }
  S.audio = new AudioContext({ sampleRate: 44100, latencyHint: 'playback' });
  await S.audio.audioWorklet.addModule('sid-worklet.js');
  S.node = new AudioWorkletNode(S.audio, 'sid-player', { outputChannelCount: [2] });
  S.gain = S.audio.createGain(); applyVolume();
  S.node.connect(S.gain).connect(S.audio.destination);
  S.node.port.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'pos') { if (S.loaded === 'song') { S.frame = m.frame; updatePos(); } if (m.scope) drawScope(m.scope); }
    else if (m.type === 'ended') { document.querySelectorAll('.pbtn.on').forEach(b => { b.classList.remove('on'); b.textContent = '▶'; }); }
    else if (m.type === 'error') setStatus('SID: ' + m.message);
  };
}
function sidMsg(m) { if (S.node) S.node.port.postMessage(m); }
const sidCount = () => +$('#optSids').value || 4;
const nVoices = () => (S.result ? S.result.voices : sidCount() * 3);
function muteMask() { return Array.from({ length: 24 }, (_, v) => S.solo >= 0 ? v !== S.solo : S.mute[v]); }
async function loadSongIntoPlayer(autoplay, frame = 0) {
  await ensureAudio();
  sidMsg({ type: 'load', psid: S.result.sid, model: $('#optModel').value, mute: muteMask(), autoplay, frame });
  S.loaded = 'song';
}
// SID time <-> original time (the SID plays whole frames per row)
function sidRowSec() {
  if (!S.ctx) return 0.125;
  // same rounding as the arranger (arrange.js tempoCmd): x.5 frames via funktempo, else whole frames
  const f = S.ctx.grid.rowSec * 50, fl = Math.floor(f), frac = f - fl;
  const fpr = (frac > 0.3 && frac < 0.7 && fl >= 2) ? fl + 0.5 : Math.max(2, Math.round(f));
  return fpr / FPS;
}
const sidToOrig = (sec) => S.ctx ? S.ctx.startTime + sec / sidRowSec() * S.ctx.grid.rowSec : sec;
const origToSid = (sec) => S.ctx ? Math.max(0, (sec - S.ctx.startTime) / S.ctx.grid.rowSec * sidRowSec()) : sec;
function songSeconds() { return S.mode === 'sid' ? (S.result ? S.result.seconds || 0 : 0) : (S.origBuf ? S.origBuf.duration : 0); }
async function play() {
  if (!S.result) return;
  await ensureAudio();
  stopAudition();
  if (S.mode === 'sid') {
    if (S.loaded !== 'song') await loadSongIntoPlayer(true, S.frame); else sidMsg({ type: 'play' });
  } else startOrig(S.origOffset);
  S.playing = true; $('#btnPlay').textContent = '❚❚';
}
function pause() {
  if (S.mode === 'sid') sidMsg({ type: 'pause' });
  else { S.origOffset = origPos(); stopSrc(); }
  S.playing = false; $('#btnPlay').textContent = '▶';
}
function stopAll() {
  sidMsg({ type: 'stop' }); S.frame = 0; S.origOffset = 0; stopSrc();
  S.playing = false; $('#btnPlay').textContent = '▶'; updatePos();
}
function stemBuffer(name) {
  if (S.stemBufs[name]) return S.stemBufs[name];
  const d = name.startsWith('d:') ? S.ai.drumStems[name.slice(2)] : S.ai.stems[name]; const b = S.audio.createBuffer(1, Math.max(1, d.length), S.ai.rate);
  b.copyToChannel(d, 0); S.stemBufs[name] = b; return b;
}
function startOrig(off) {
  stopSrc();
  const buf = S.stemSolo ? stemBuffer(S.stemSolo) : S.origBuf;
  const src = S.audio.createBufferSource(); src.buffer = buf; src.connect(S.gain);
  src.start(0, Math.max(0, Math.min(off, buf.duration - 0.01)));
  src.onended = () => { if (S.src === src && S.playing) { S.playing = false; $('#btnPlay').textContent = '▶'; } };
  S.src = src; S.srcStart = S.audio.currentTime - off;
  tickOrig();
}
function stopSrc() { if (S.src) { try { S.src.onended = null; S.src.stop(); } catch { /* */ } S.src = null; } }
function origPos() { return S.src ? S.audio.currentTime - S.srcStart : S.origOffset; }
function tickOrig() { if (S.mode !== 'orig' || !S.src) return; updatePos(); requestAnimationFrame(tickOrig); }
function curSeconds() { return S.mode === 'sid' ? S.frame / FPS : origPos(); }
function updatePos() {
  const len = songSeconds(); const now = curSeconds();
  $('#tNow').textContent = fmtTime(len ? Math.min(now, len) : 0);
  $('#tLen').textContent = fmtTime(len);
  if (!S.seeking) $('#seek').value = len ? Math.round((Math.min(now, len) / len) * 1000) : 0;
  const origNow = S.mode === 'sid' ? sidToOrig(now) : now;
  highlightSegment(origNow); drawRollCursor(origNow);
}
async function seekTo(sec) {
  if (S.mode === 'sid') {
    S.frame = Math.round(sec * FPS);
    if (S.loaded !== 'song') await loadSongIntoPlayer(S.playing, S.frame); else sidMsg({ type: 'seek', frame: S.frame });
  } else { S.origOffset = sec; if (S.playing) startOrig(sec); }
  updatePos();
}
const seekOrigTime = (o) => seekTo(S.mode === 'sid' ? origToSid(o) : o);
function drawScope(d) {
  const c = $('#scope'), g = c.getContext('2d');
  const W = c.width = c.clientWidth * devicePixelRatio, H = c.height = 90 * devicePixelRatio;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = getComputedStyle(document.body).getPropertyValue('--accent2'); g.lineWidth = 1.5 * devicePixelRatio;
  g.beginPath();
  for (let i = 0; i < d.length; i++) { const x = i / (d.length - 1) * W, y = H / 2 - Math.max(-0.5, Math.min(0.5, d[i] * 2.5)) * H * 0.9; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();
}

// ------------------------------------------------------------------ audition
let auditionBtn = null;
function stopAudition() {
  if (auditionBtn) { auditionBtn.classList.remove('on'); auditionBtn.textContent = '▶'; auditionBtn = null; }
  if (S.smpSrc) { try { S.smpSrc.stop(); } catch { /* */ } S.smpSrc = null; }
  if (S.loaded === 'audition') { sidMsg({ type: 'pause' }); S.loaded = 'none'; }
}
async function auditionSample(a, btn) {
  await ensureAudio();
  const was = btn.classList.contains('on'); if (S.playing) pause(); stopAudition(); if (was) return;
  const s = S.ctx.mod.samples[a.index - 1];
  const len = s.looped ? Math.max(s.data.length, Math.round(SMP_RATE * 1.5)) : s.data.length;
  const buf = S.audio.createBuffer(1, Math.max(1, len), SMP_RATE);
  const ch = buf.getChannelData(0);
  const lend = s.looped ? s.loopStart + s.loopLength : s.data.length;
  for (let i = 0; i < len; i++) { let k = i; if (s.looped && k >= lend) k = s.loopStart + ((k - s.loopStart) % s.loopLength); ch[i] = s.data[k] / 128 * 0.8; }
  const src = S.audio.createBufferSource(); src.buffer = buf; src.connect(S.gain); src.start();
  src.onended = () => { if (auditionBtn === btn) stopAudition(); };
  S.smpSrc = src; auditionBtn = btn; btn.classList.add('on'); btn.textContent = '■';
}
async function auditionPreset(presetId, a, btn) {
  await ensureAudio();
  const was = btn.classList.contains('on'); if (S.playing) pause(); stopAudition(); if (was) return;
  const pr = PRESET_BY_ID[presetId];
  let note = 48, env = null;
  if (a) {
    note = pr.drum ? 48 : Math.max(12, Math.min(84, Math.round((a.medianNote ?? 48) + (a.noteShift || 0))));
    if ($('#optFitEnv').checked) env = fitADSR(pr, a.info, S.ctx.mod.samples[a.index - 1], a.cls);
  } else if (pr.cat === 'bass') note = 28; else if (pr.cat === 'drums') note = 48; else note = 52;
  const psid = auditionSID(pr, { note, env, model: $('#optModel').value });
  sidMsg({ type: 'load', psid, model: $('#optModel').value, mute: [false, false, false], autoplay: true, stopAfter: 4.5 });
  S.loaded = 'audition'; auditionBtn = btn; btn.classList.add('on'); btn.textContent = '■';
}

// ------------------------------------------------------------------ busy overlay
const STAGE_T = { models: 'stModels', separate: 'stSeparate', separate2: 'stSeparate2', vocals: 'stVocals', notes: 'stNotes', drums: 'stDrums', tempo: 'stTempo', build: 'stBuild' };
let STAGES = ['models', 'separate', 'notes', 'drums', 'tempo', 'build'];
let STAGE_W = {};
function planStages() {
  // weights roughly by the time every step takes with the chosen models
  const o = S.aiOpts, st = ['models', 'separate'], w = { models: 1, separate: 30 };
  if (o.separate !== 'htdemucs_6s') { st.push('separate2'); w.separate2 = 30 * (MODELS[o.separate].speed || 1); }
  if (o.vocals !== 'none') { st.push('vocals'); w.vocals = 30 * (MODELS[o.vocals].speed || 1); }
  st.push('notes', 'drums', 'tempo', 'build'); Object.assign(w, { notes: 8, drums: o.drums === 'dsp' ? 1 : 15, tempo: 1, build: 1 });
  const tot = st.reduce((a, k) => a + w[k], 0); let acc = 0;
  STAGES = st; STAGE_W = {};
  for (const k of st) { STAGE_W[k] = [acc / tot * 100, (acc + w[k]) / tot * 100]; acc += w[k]; }
}
function busy(on, stage = null, p = 0, detail = '') {
  $('#busy').classList.toggle('hidden', !on);
  if (!on) return;
  $('#busyTitle').textContent = t('busyTitle');
  const k = STAGES.indexOf(stage);
  const dname = (d) => (MODELS[d] ? MODELS[d].name : (T[S.lang].stemNames[d] || d));
  $('#busySteps').innerHTML = STAGES.map((s, i) => `<div class="${i < k ? 'done' : i === k ? 'on' : ''}">${i < k ? '✓' : i === k ? '▸' : '·'} ${esc(t(STAGE_T[s]))}${i === k && detail && detail !== 'dsp' ? ` – ${esc(dname(detail))}` : ''}${i === k && ['separate', 'separate2', 'vocals', 'drums'].includes(s) && p > 0 && p < 1 ? ` – ${Math.round(p * 100)} %` : ''}</div>`).join('');
  const w = STAGE_W[stage] || [0, 0];
  $('#busyBar').style.width = (w[0] + (w[1] - w[0]) * p) + '%';
}

// ------------------------------------------------------------------ load / analyse / convert
async function decodeAudio(bytes) {
  await ensureAudio();
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return await S.audio.decodeAudioData(ab);
}
async function openFile(f) {
  try {
    if (S.playing) pause();
    setStatus(t('decoding'));
    const buf = await decodeAudio(new Uint8Array(f.data));
    S.file = f;
    await analyseBuffer(buf);
  } catch (e) {
    console.error(e); setStatus(t('errLoad') + ': ' + (e.message || e).toString().split('\n')[0]);
  }
}
async function analyseBuffer(buf) {
  try {
    if (S.playing) pause();
    if (!(await ensureModels())) return;
    planStages(); busy(true, 'models', 0);
    const channels = [];
    for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) channels.push(buf.getChannelData(c).slice());
    const ai = await api.analyze({ rate: buf.sampleRate, channels, ai: { ...S.aiOpts } });
    busy(true, 'build', 0.5);
    const sameSong = S.origBuf === buf;
    S.ai = ai; S.origBuf = buf; S.stemBufs = {}; S.stemSolo = null;
    if (!sameSong) { S.use = { stems: null, drums: null }; S.roleAssign = {}; S.wavSel = {}; }
    stopKi(); KI.cache = {};
    S.seed = 1; S.variant = 1; S.assign = {}; S.manual = new Set(); S.frame = 0; S.origOffset = 0; S.loaded = 'none';
    S.bpm = Math.round(ai.grid.bpm * 100) / 100;
    $('#optBpm').value = S.bpm; ['#optBpm', '#btnHalf', '#btnDouble', '#btnReanalyze'].forEach(s => { $(s).disabled = false; });
    rebuild();
    $('#drop').classList.add('hidden2');
    ['#btnReconvert', '#btnSave', '#btnPlay', '#btnStop', '#seek'].forEach(s => { $(s).disabled = false; });
    renderStems(); renderRoll(); renderAiInfo();
    setStatus(t('ready'));
  } catch (e) {
    console.error(e); setStatus(t('errLoad') + ': ' + (e.message || e).toString().split('\n')[0]);
  } finally { busy(false); }
}

// ------------------------------------------------------------------ AI models (choice, download)
async function refreshModels() { if (api.modelsStatus) S.models = await api.modelsStatus(); renderAiSelects(); }
const installed = (id) => id === 'none' || id === 'dsp' || (S.models[id] && S.models[id].installed);
function optLabel(id) {
  const m = MODELS[id];
  let l = m.short || m.name;
  if ((m.speed || 1) >= 10) l += ` (${t('slow')})`;
  if (!installed(id)) l += ` ${t('dlSize', m.sizeMB)}`;
  return l;
}
function renderAiSelects() {
  const fill = (sel, items, val) => { $(sel).innerHTML = items.map(([v, l]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${esc(l)}</option>`).join(''); };
  fill('#aiSep', ['htdemucs_6s', 'htdemucs_ft', 'bs_roformer'].map(id => [id, optLabel(id)]), S.aiOpts.separate);
  fill('#aiVocals', [['none', t('optVocalsStd')], ['melband_kim', optLabel('melband_kim')]], S.aiOpts.vocals);
  fill('#aiDrums', [['dsp', t('optDsp')], ['drumsep', optLabel('drumsep')], ['larsnet', optLabel('larsnet')]], S.aiOpts.drums);
  renderAiInfo();
}
function renderAiInfo() {
  const o = S.aiOpts, ids = [o.separate === 'htdemucs_6s' ? 'htdemucs_6s' : o.separate, o.vocals, o.drums].filter(x => MODELS[x]);
  const lines = ids.map(id => `${esc(MODELS[id].name)} · <span class="lic ${MODELS[id].nc ? 'nc' : ''}">${esc(MODELS[id].license)}</span>`);
  if (ids.some(id => MODELS[id].nc)) lines.push(`<span class="warn">${esc(t('ncNote'))}</span>`);
  if (ids.some(id => (MODELS[id].speed || 1) >= 10)) lines.push(`<span class="warn">${esc(t('slowNote'))}</span>`);
  if (S.ai && S.ai.used) lines.push(`${t('usedModels')}: ${[S.ai.used.separate, S.ai.used.vocals, S.ai.used.drums].filter(x => MODELS[x]).map(x => esc(MODELS[x].name)).join(', ') || '—'}`);
  $('#aiInfo').innerHTML = lines.join('<br>');
}
// every chosen model must be on disk before the analysis starts
async function ensureModels() {
  const need = [S.aiOpts.separate, S.aiOpts.vocals, S.aiOpts.drums].filter(id => MODELS[id] && !installed(id));
  if (!need.length) return true;
  showModels(need);
  return false;
}
function showModels(highlight = []) {
  const de = S.lang === 'de';
  const rows = Object.entries(MODELS).filter(([, m]) => m.task !== 'notes').map(([id, m]) => {
    const st = S.models[id] || {}, mark = highlight.includes(id) ? ' style="outline:2px solid var(--accent);border-radius:6px"' : '';
    const act = m.builtin ? `<span class="muted">${t('builtin')}</span>` : st.installed ? `<span class="muted">${t('installed')}</span> <button class="btn mini" data-del="${id}">${t('remove')}</button>`
      : `<button class="btn mini accent" data-dl="${id}">${t('download')}</button><div class="dlbar hidden" id="dl-${id}"><b></b></div>`;
    return `<tr${mark}><td><b>${esc(m.name)}</b><br><span class="small muted">${esc(m.by)}</span><br><span class="small">${esc(de ? m.de : m.en)}</span></td>` +
      `<td>${esc(t('tasks')[m.task] || m.task)}</td><td><span class="lic ${m.nc ? 'nc' : ''}">${esc(m.license)}</span></td><td>${m.sizeMB >= 1000 ? (m.sizeMB / 1000).toFixed(1) + ' GB' : m.sizeMB + ' MB'}</td><td>${act}</td></tr>`;
  }).join('');
  modal(`<h2>${t('modelsHead')}</h2>${highlight.length ? `<p class="warn">${esc(t('needDownload', highlight.map(id => MODELS[id].name).join(', ')))}</p>` : ''}<p class="small muted">${esc(t('modelsIntro'))}</p>
    <table class="mtable"><thead><tr><th>${t('colModel')}</th><th>${t('colTask')}</th><th>${t('colLic')}</th><th>${t('colSize')}</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <p class="small muted">${esc(t('ncNote'))} ${esc(t('slowNote'))}</p>`);
  document.querySelectorAll('[data-dl]').forEach(b => { b.onclick = () => downloadModel(b.dataset.dl, b); });
  document.querySelectorAll('[data-del]').forEach(b => { b.onclick = async () => { await api.modelsDelete(b.dataset.del); await refreshModels(); showModels(); }; });
}
async function downloadModel(id, btn) {
  if (S.dl) return;
  S.dl = id; btn.disabled = true;
  const bar = $('#dl-' + id); if (bar) bar.classList.remove('hidden');
  try { await api.modelsDownload(id); await refreshModels(); setStatus(`${MODELS[id].name}: ${t('installed')}`); }
  catch (e) { setStatus(t('errLoad') + ': ' + e.message); }
  finally { S.dl = null; if (!$('#modal').classList.contains('hidden')) showModels(); }
}
function setAiOpt(key, val) {
  S.aiOpts[key] = val; LS.set('aiOpts', S.aiOpts); renderAiInfo();
  if (MODELS[val] && !installed(val)) showModels([val]);
}

function polyCount() { const v = +$('#optPoly').value; if (v) return v; const n = sidCount(); return n >= 8 ? 4 : n >= 4 ? 3 : 2; }
function aiInput() {
  const a = S.ai, stems = {};
  for (const [k, v] of Object.entries(a.stems)) stems[k] = [v];
  return { rate: a.rate, mix: [a.mix], stems, notes: a.notes, drums: a.drums, grid: a.grid, duration: a.duration };
}
// virtual module + instrument analysis (again after tempo or polyphony changes)
function rebuild() {
  const title = S.file ? S.file.name.replace(/\.[^.]*$/, '') : 'music2sid';
  S.ctx = buildModule(aiInput(), { title, bpm: S.bpm, maxPoly: polyCount(), use: S.use });
  // manual instrument choices belong to a part (sample numbers change when parts are left out)
  S.assign = {}; S.manual = new Set();
  reanalyze(false);
  renderSongInfo(); renderSamples();
}
function analysisOpts() {
  return { seed: S.seed, creativity: S.variant > 1 ? +$('#optCreativity').value / 100 : 0, memory: LS.get('memory', []), cleanGuitar: $('#optCleanGuitar').checked };
}
function runConvert(keepPos = false) {
  setStatus(t('converting'));
  const assignments = {};
  const noVoc = $('#optNoVocals').checked;
  for (const a of S.analysis.samples) if (a.used) assignments[a.index] = (noVoc && /^vocal/.test(a.role)) ? 'mute' : (S.assign[a.index] || a.presetId);
  try {
    S.result = convertMusic(S.ctx, S.analysis, {
      seed: S.seed, creativity: S.variant > 1 ? +$('#optCreativity').value / 100 : 0, assignments, lang: S.lang,
      fitEnvelope: $('#optFitEnv').checked, useFilter: $('#optFilter').checked, model: $('#optModel').value, sids: sidCount(),
      slides: 'off', vibrato: 'orig', soundMatch: $('#optSoundMatch').checked, ki: $('#optKi').checked, noDrums: $('#optNoDrums').checked,
      title: S.ctx.mod.title,
    });
    S.result.seconds = S.ctx.replay.rows.length * sidRowSec();
  } catch (e) { console.error(e); setStatus(t('errLoad') + ': ' + e.message); return; }
  renderArrangement(); renderStats(); renderVoiceBtns();
  if (S.loaded === 'song' || keepPos) loadSongIntoPlayer(S.playing && S.mode === 'sid', keepPos ? S.frame : 0);
  else S.loaded = 'none';
  updatePos(); setStatus(t('ready'));
}
function reanalyze(keep = true) {
  if (!S.ctx) return;
  S.analysis = analyzeMusic(S.ctx, analysisOpts());
  for (const a of S.analysis.samples) if (a.used && S.roleAssign[a.role]) { S.assign[a.index] = S.roleAssign[a.role]; S.manual.add(a.index); }
  for (const a of S.analysis.samples) if (S.manual.has(a.index)) a.presetId = S.assign[a.index];
  for (const k of Object.keys(S.assign)) if (!S.manual.has(+k)) delete S.assign[k];
  applyKiCache();
  runConvert(keep); renderSamples();
  kickKi();
}

// ------------------------------------------------------------------ instrument AI (sound matching in workers)
const KI = { cache: {}, job: 0, workers: [], left: 0, total: 0, timer: null };
const kiOn = () => $('#optKi').checked;
const kiModel = () => $('#optModel').value;
function applyKiCache() {
  if (!kiOn() || !S.analysis) return;
  const c = KI.cache[kiModel()] || {};
  const res = S.analysis.samples.filter(a => a.used && c[a.role]).map(a => ({ ...c[a.role], index: a.index, role: a.role }));
  applyKi(S.analysis, res, { manual: S.manual });
}
function stopKi() { KI.job++; for (const w of KI.workers) w.terminate(); KI.workers = []; KI.left = 0; renderKiStatus(); }
function kickKi() {
  if (!kiOn() || !S.ctx || !S.ai) { renderKiStatus(); return; }
  const model = kiModel(), c = (KI.cache[model] ||= {});
  const targets = kiTargets(S.ctx, S.analysis, S.ai).filter(t => !c[t.role]);
  stopKi();
  if (!targets.length) return;
  const job = KI.job, n = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2), targets.length));
  KI.left = targets.length; KI.total = targets.length; KI.prog = new Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    const w = new Worker(new URL('match-worker.js', import.meta.url), { type: 'module' });
    KI.workers.push(w);
    const mine = targets.filter((_, i) => i % n === k);
    w.onmessage = (e) => {
      const m = e.data; if (job !== KI.job) return;
      if (m.type === 'progress') { KI.prog[k] = m.p * mine.length; renderKiStatus(); return; }
      if (m.type === 'part') {
        c[m.result.role] = m.result; KI.left--;
        if (S.analysis) {
          const a = S.analysis.samples.find(x => x.used && x.role === m.result.role);
          if (a) { applyKi(S.analysis, [{ ...m.result, index: a.index }], { manual: S.manual }); }
          // rebuild the song a moment later (several parts may finish together)
          clearTimeout(KI.timer); KI.timer = setTimeout(() => { runConvert(true); renderSamples(); }, 300);
        }
        renderKiStatus();
      }
      if (m.type === 'done') w.terminate();
    };
    w.onerror = (e) => { console.error('KI worker', e.message); KI.left = 0; renderKiStatus(); };
    w.postMessage({ id: job, targets: mine, model, budget: 320 });
  }
  renderKiStatus();
}
function renderKiStatus() {
  const el = $('#kiStatus'); if (!el) return;
  if (KI.left > 0) { const done = (KI.prog || []).reduce((a, b) => a + b, 0); el.textContent = t('kiRunning', Math.min(KI.total, Math.floor(done)), KI.total); }
  else el.textContent = '';
}
function reconvert() {
  if (!S.ctx) return;
  S.seed += 1; S.variant += 1;
  reanalyze(true);
  setStatus(t('variant', S.variant));
}
function setInstrument(a, presetId) {
  S.assign[a.index] = presetId; S.manual.add(a.index); S.roleAssign[a.role] = presetId;
  const pr = PRESET_BY_ID[presetId];
  const cls = Object.keys(CLASS_PRESETS).find(c => CLASS_PRESETS[c][0] === presetId) || Object.keys(CLASS_PRESETS).find(c => CLASS_PRESETS[c].includes(presetId)) || a.cls;
  const mem = LS.get('memory', []).filter(m => !(m.f && a.features && m.f.every((v, i) => Math.abs(v - a.features[i]) < 1e-6)));
  mem.push({ f: a.features, cls: pr.id === 'mute' ? a.cls : cls, preset: presetId });
  LS.set('memory', mem.slice(-400));
  runConvert(true); renderSamples();
}
function setTempo(bpm) {
  if (!S.ai || !(bpm >= 30 && bpm <= 300)) return;
  S.bpm = Math.round(bpm * 100) / 100; $('#optBpm').value = S.bpm;
  const was = S.playing; if (was) pause();
  S.frame = 0; S.loaded = 'none';
  rebuild(); renderRoll();
}

// ------------------------------------------------------------------ save
function wavBytes(chans, rate) {
  const n = chans[0].length, c = chans.length, b = new DataView(new ArrayBuffer(44 + n * c * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); b.setUint32(4, 36 + n * c * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true);
  b.setUint16(22, c, true); b.setUint32(24, rate, true); b.setUint32(28, rate * c * 2, true); b.setUint16(32, c * 2, true); b.setUint16(34, 16, true);
  w(36, 'data'); b.setUint32(40, n * c * 2, true);
  let o = 44; for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) { b.setInt16(o, Math.max(-32768, Math.min(32767, Math.round(chans[k][i] * 32767))), true); o += 2; }
  return new Uint8Array(b.buffer);
}
function baseName() {
  return ((S.file && S.file.name) || 'tune').replace(/\.[^.]{1,5}$/, '').replace(/[^\w\- .()]+/g, '_').trim() || 'tune';
}
async function save() {
  if (!S.result) return;
  const r0 = S.result, tag = `_${r0.sids}sid`;
  const files = [{ suffix: tag, ext: 'sid', data: r0.sid }, ...r0.songs.map(x => ({ suffix: tag, ext: x.ext, data: x.data }))];
  const dir = S.file && S.file.path ? S.file.path.replace(/[\\/][^\\/]*$/, '') : S.savedDir;
  const r = await api.saveOutput({ baseName: baseName(), files, defaultDir: dir });
  if (r) {
    setStatus(t('saved'));
    $('#warnings').innerHTML = `${t('savedTo')}<br>${r.files.map(esc).join('<br>')}<br><a href="#" id="revealLink">${t('reveal')}</a>`;
    $('#revealLink').onclick = (e) => { e.preventDefault(); api.reveal(r.files[0]); };
  }
}
// WAV export of the separated parts (44.1 kHz stereo, written by the AI process)
async function saveStems(names) {
  if (!S.ai || !names.length) { if (S.ai) setStatus(t('wavNone')); return; }
  const dir = S.file && S.file.path ? S.file.path.replace(/[\\/][^\\/]*$/, '') : S.savedDir;
  try {
    const r = await api.saveStems({ baseName: baseName(), names, defaultDir: dir });
    if (r) {
      setStatus(t('saved'));
      $('#warnings').innerHTML = `${t('savedTo')}<br>${r.files.map(esc).join('<br>')}<br><a href="#" id="revealLink">${t('reveal')}</a>`;
      $('#revealLink').onclick = (e) => { e.preventDefault(); api.reveal(r.files[0]); };
    }
  } catch (e) { setStatus(t('errLoad') + ': ' + e.message); }
}
const wavNames = () => [...document.querySelectorAll('[data-wav]')].filter(c => c.checked).map(c => c.dataset.wav);
function renderWavBtn() {
  const n = wavNames().length, b = $('#btnSaveStems');
  b.textContent = t('saveSel', n); b.disabled = !S.ai || !n;
  $('#btnSaveDrums').disabled = !S.ai;
}
function saveAllDrums() {
  const ds = Object.keys((S.ai && S.ai.drumStems) || {});
  if (!ds.length) { setStatus(t('drumsNeedModel')); showModels(); return; }
  saveStems(ds.map(k => 'd:' + k));
}

// ------------------------------------------------------------------ rendering
function renderSongInfo() {
  const m = S.ctx.mod;
  const used = S.analysis ? S.analysis.samples.filter(s => s.used).length : 0;
  $('#songInfo').innerHTML = [
    [t('title'), esc(m.title || '-')], [t('length'), fmtTime(S.ai.duration)], [t('parts'), used], [t('channels'), m.channels],
  ].map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('');
}
function renderKiInfo() {
  const i = modelInfo();
  $('#kiInfo').innerHTML = `<div><span>Demucs v4 (htdemucs_6s)</span><span>MIT</span></div><div><span>Basic Pitch</span><span>Apache-2.0</span></div>` +
    (i ? `<div><span>${t('kiAcc')}</span><span>${Math.round(i.loo_acc * 100)} % / ${Math.round(i.loo_family_acc * 100)} %</span></div>` : '');
}
function renderStats() {
  if (!S.result) return;
  const r = S.result;
  $('#outStats').textContent = t('stats', { sids: r.sids === 1 ? '1 SID ($D400)' : `${r.sids} SIDs ($D400…$${(0xD400 + (r.sids - 1) * 32).toString(16).toUpperCase()})`, patterns: r.song.patterns.length, instr: r.song.instr.length, size: r.sidInfo.size });
  const w = [t('ggtNote', r.sids)];
  if (r.truncated) w.push(t('trunc'));
  if (r.overflow) w.push(t('ovf'));
  $('#warnings').textContent = w.join(' ');
}
// which separated parts go into the SID (checkboxes in the stems card)
const DRUM_ROLES = { kick: ['kick'], bombo: ['kick'], snare: ['snare'], redoblante: ['snare'], toms: ['tom'], hihat: ['hihat'], cymbals: ['cymbal'], platillos: ['hihat', 'cymbal'] };
const ALL_DRUM_ROLES = ['kick', 'snare', 'tom', 'hihat', 'cymbal'];
const stemOn = (s) => !S.use.stems || S.use.stems.includes(s);
const drumOn = (k) => (DRUM_ROLES[k] || []).every(r => !S.use.drums || S.use.drums.includes(r));
function setUse(kind, key, on) {
  if (kind === 'stem') {
    const cur = new Set(S.use.stems || STEMS);
    on ? cur.add(key) : cur.delete(key);
    S.use.stems = cur.size === STEMS.length ? null : [...cur];
  } else {
    const cur = new Set(S.use.drums || ALL_DRUM_ROLES);
    for (const r of DRUM_ROLES[key] || []) on ? cur.add(r) : cur.delete(r);
    S.use.drums = cur.size === ALL_DRUM_ROLES.length ? null : [...cur];
    // a drum ticked on means the drum part as a whole is used
    if (on && S.use.stems && !S.use.stems.includes('drums')) S.use.stems = [...S.use.stems, 'drums'];
  }
  const nothing = (S.use.stems && !S.use.stems.length) || (S.use.stems && S.use.stems.length === 1 && S.use.stems[0] === 'drums' && S.use.drums && !S.use.drums.length);
  if (nothing) { setStatus(t('useNone')); renderStems(); return; }
  const was = S.playing && S.mode === 'sid'; if (was) pause();
  S.frame = 0; S.loaded = 'none';
  rebuild(); renderStems();
  if (was) play();
}
function renderStems() {
  const box = $('#stemView');
  if (!S.ai) { box.textContent = t('stemsEmpty'); return; }
  const lv = S.ctx ? S.ctx.levels : {};
  box.classList.remove('muted');
  const cb = (kind, key, on) => `<label class="use" title="${esc(t('useTip'))}"><input type="checkbox" data-use="${kind}:${key}" ${on ? 'checked' : ''}>SID</label>`;
  S.wavSel ||= {};
  const wv = (name) => `<label class="use" title="${esc(t('wavTip'))}"><input type="checkbox" data-wav="${name}" ${S.wavSel[name] !== false ? 'checked' : ''}>WAV</label>`;
  box.innerHTML = STEMS.filter(s => S.ai.stems[s]).map(s => {
    const db = lv[s] ?? -60, w = Math.max(0, Math.min(100, (db + 40) * 2.5));
    return `<div class="stem ${db < -32 ? 'off' : ''} ${stemOn(s) ? '' : 'unused'}" title="${db.toFixed(1)} dB"><button class="pbtn ${S.stemSolo === s && S.playing && S.mode === 'orig' ? 'on' : ''}" data-stem="${s}">▶</button>` +
      `<i style="width:10px;height:10px;border-radius:3px;background:${STEM_COL[s]}"></i><span class="nm">${esc(T[S.lang].stemNames[s])}</span><span class="lv"><b style="width:${w}%"></b></span>${cb('stem', s, stemOn(s))}${wv(s)}</div>`;
  }).join('');
  const ds = S.ai.drumStems || {};
  box.innerHTML += Object.keys(ds).map(k => `<div class="stem sub ${stemOn('drums') && drumOn(k) ? '' : 'unused'}"><button class="pbtn ${S.stemSolo === 'd:' + k && S.playing && S.mode === 'orig' ? 'on' : ''}" data-stem="d:${k}">▶</button>` +
    `<i style="width:10px;height:10px;border-radius:3px;background:${STEM_COL.drums};opacity:.6"></i><span class="nm">${esc(T[S.lang].stemNames.drums)} · ${esc(T[S.lang].drumStemNames[k] || k)}</span>${cb('drum', k, stemOn('drums') && drumOn(k))}${wv('d:' + k)}</div>`).join('');
  box.innerHTML += `<div class="small muted useHint">${esc(t('useHint'))}</div>`;
  box.querySelectorAll('[data-wav]').forEach(c => { c.onchange = () => { S.wavSel[c.dataset.wav] = c.checked; renderWavBtn(); }; });
  renderWavBtn();
  box.querySelectorAll('[data-use]').forEach(c => { c.onchange = () => { const [kind, key] = c.dataset.use.split(':'); setUse(kind, key, c.checked); }; });
  box.querySelectorAll('[data-stem]').forEach(b => { b.onclick = async () => {
    const s = b.dataset.stem;
    await ensureAudio(); stopAudition();
    if (S.mode === 'orig' && S.playing && S.stemSolo === s) { pause(); S.stemSolo = null; renderStems(); return; }
    const pos = S.mode === 'sid' ? sidToOrig(curSeconds()) : origPos();
    if (S.playing) pause();
    S.stemSolo = s; setMode('orig'); S.origOffset = pos; await play(); renderStems();
  }; });
}
function renderVoiceBtns() {
  const box = $('#voiceBtns'); box.innerHTML = '';
  const nv = nVoices();
  for (let v = 0; v < nv; v++) {
    const b = document.createElement('button'); b.className = 'vbtn';
    b.innerHTML = `<i style="background:var(--c${v % 6})"></i>${'ABCDEFGH'[Math.floor(v / 3)]}${(v % 3) + 1}`;
    b.title = `${t('mute')} (Klick) · ${t('solo')} (Doppelklick / double click)`;
    if (S.solo >= 0 ? S.solo !== v : S.mute[v]) b.classList.add('off');
    if (S.solo === v) b.classList.add('solo');
    b.onclick = () => { S.mute[v] = !S.mute[v]; S.solo = -1; sidMsg({ type: 'mute', mute: muteMask() }); renderVoiceBtns(); };
    b.ondblclick = () => { S.solo = S.solo === v ? -1 : v; sidMsg({ type: 'mute', mute: muteMask() }); renderVoiceBtns(); };
    box.appendChild(b);
  }
}
function presetOptions(selected, cls, kiId = null) {
  const rec = new Set(CLASS_PRESETS[cls] || []);
  let h = '';
  if (kiId && PRESET_BY_ID[kiId]) h += `<optgroup label="${esc(t('kiGroup'))}"><option value="${kiId}" ${kiId === selected ? 'selected' : ''}>${esc(presetName(PRESET_BY_ID[kiId], S.lang))}</option></optgroup>`;
  if (rec.size) h += `<optgroup label="★ ${esc(cname(cls))}">` + [...rec].map(id => `<option value="${id}" ${id === selected ? 'selected' : ''}>${esc(presetName(PRESET_BY_ID[id], S.lang))}</option>`).join('') + '</optgroup>';
  for (const [cat, de, en] of CATEGORIES) {
    const items = PRESETS.filter(p => p.cat === cat && !rec.has(p.id));
    if (!items.length) continue;
    h += `<optgroup label="${esc(S.lang === 'de' ? de : en)}">` + items.map(p => `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${esc(presetName(p, S.lang))}</option>`).join('') + '</optgroup>';
  }
  return h;
}
function renderSamples() {
  const body = $('#smpBody'); body.innerHTML = '';
  if (!S.analysis) return;
  for (const a of S.analysis.samples) {
    if (!a.used) continue;
    const tr = document.createElement('tr');
    const sel = S.assign[a.index] || a.presetId;
    const p = a.part || {};
    const tags = `<span class="tag main">${esc(cname(a.cls))}</span>` +
      (a.kiId ? `<span class="tag ki" title="${esc(t('kiTip'))}">${esc(t('kiCloser', Math.round(Math.max(0, a.kiGain) * 100)))}</span>` : '') +
      (p.channels > 1 ? `<span class="tag">${p.channels}× ${S.lang === 'de' ? 'Stimmen' : 'voices'}</span>` : '') +
      (S.manual.has(a.index) ? `<span class="tag manual">${t('manual')}</span>` : a.learned ? `<span class="tag manual">${t('learned')}</span>` : '') +
      (a.distGuitar ? `<span class="tag" title="${esc(t('distGuitarTip'))}">${t(a.cleanGuitar ? 'distGuitarClean' : 'distGuitar')}</span>` : '');
    tr.innerHTML = `<td><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${STEM_COL[p.stem] || '#888'}"></i> ${a.index}</td><td>${esc(rname(a.role))}</td><td>${tags}</td>` +
      `<td><select>${presetOptions(sel, a.cls, a.kiId)}</select></td><td><button class="pbtn" data-a="orig">▶</button></td>` +
      `<td><button class="pbtn" data-a="sid">▶</button></td><td class="muted">${p.notes ?? a.hits}</td>`;
    tr.querySelector('select').onchange = (e) => setInstrument(a, e.target.value);
    tr.querySelector('[data-a=orig]').onclick = (e) => auditionSample(a, e.currentTarget);
    tr.querySelector('[data-a=sid]').onclick = (e) => auditionPreset(tr.querySelector('select').value, a, e.currentTarget);
    body.appendChild(tr);
  }
}
function chanLabel(c) {
  const role = S.ctx.chanParts[c];
  const short = { kick: 'BD', snare: 'SN', tom: 'TOM', hihat: 'HH', cymbal: 'CY', bass: 'BASS', vocal_lead: 'VOX', vocal_choir: 'CHOR', guitar_lead: 'GTR', guitar_chords: 'GTR♪', piano_lead: 'PNO', piano_chords: 'PNO♪', other_lead: 'LEAD', other_chords: 'PAD' }[role] || 'K' + (c + 1);
  const same = S.ctx.chanParts.slice(0, c).filter(r => r === role).length;
  return short + (S.ctx.chanParts.filter(r => r === role).length > 1 ? same + 1 : '');
}
function renderArrangement() {
  const box = $('#arrView'); if (!S.result) { box.innerHTML = ''; return; }
  const segs = S.result.segments;
  const px = 3;
  const chCol = (c) => `hsl(${(c * 47) % 360} 65% 55%)`;
  let h = '';
  const nv = S.result.voices || 6;
  const nch = S.ctx.mod.channels;
  for (let v = 0; v < nv; v++) {
    h += `<div class="arrRow"><div class="arrLabel"><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--c${v % 6});margin-right:6px"></i>SID${Math.floor(v / 3) + 1}·${(v % 3) + 1}</div>`;
    segs.forEach((s, k) => {
      const grp = s.voices[v]; const w = Math.max(6, (s.end - s.start) * px);
      const inner = grp.length ? grp.map(c => `<div style="background:${chCol(c)}">${chanLabel(c)}</div>`).join('') : (s.spare && s.spare[v - nch] ? `<div style="background:var(--c${v % 6})">${S.lang === 'de' ? 'Akkord/Drum' : 'chord/drum'}</div>` : '<div class="empty"></div>');
      h += `<div class="arrSeg" data-k="${k}" style="width:${w}px" title="Pattern ${s.pat} · ${grp.map(chanLabel).join('+') || '-'}${grp.length > 1 ? ' (' + t('merged') + ')' : ''}">${inner}</div>`;
    });
    h += '</div>';
  }
  h += `<div class="arrRow" style="height:18px"><div class="arrLabel">${t('dropped')}</div>`;
  segs.forEach((s, k) => { const w = Math.max(6, (s.end - s.start) * px); h += `<div class="arrSeg" data-k="${k}" style="width:${w}px">${s.dropped.map(c => `<div style="background:${chCol(c)};opacity:.6">${chanLabel(c)}</div>`).join('')}</div>`; });
  h += '</div>';
  h += `<div class="legend">${Array.from({ length: nch }, (_, c) => c).map(c => `<span><i style="background:${chCol(c)}"></i>${chanLabel(c)} = ${esc(rname(S.ctx.chanParts[c]))}</span>`).join('')}</div>`;
  box.innerHTML = h;
  box.querySelectorAll('.arrSeg').forEach(el => { el.onclick = () => { const s = segs[+el.dataset.k]; seekOrigTime(S.ctx.startTime + s.start * S.ctx.grid.rowSec); }; });
}
let lastSeg = -1;
function highlightSegment(origSec) {
  if (!S.result) return;
  const row = (origSec - S.ctx.startTime) / S.ctx.grid.rowSec;
  const k = S.result.segments.findIndex(s => s.end > row);
  if (k === lastSeg) return; lastSeg = k;
  document.querySelectorAll('.arrSeg.now').forEach(e => e.classList.remove('now'));
  document.querySelectorAll(`.arrSeg[data-k="${k}"]`).forEach(e => e.classList.add('now'));
}
// piano roll of the detected notes
const ROLL = { pxs: 40, lo: 24, hi: 96 };
function renderRoll() {
  const c = $('#roll'); if (!S.ai || !c) return;
  const W = Math.max(c.clientWidth, Math.ceil(S.ai.duration * ROLL.pxs)), H = 300;
  c.width = W; c.height = H; c.style.width = W + 'px';
  c.parentElement.style.overflowX = 'auto';
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  const ny = (m) => H - 30 - (m - ROLL.lo) / (ROLL.hi - ROLL.lo) * (H - 40);
  g.strokeStyle = 'rgba(128,128,160,.25)';
  if (S.ctx) for (let b = 0; S.ctx.grid.t0 + b * S.ctx.grid.beatSec < S.ai.duration; b++) {
    const x = (S.ctx.grid.t0 + b * S.ctx.grid.beatSec) * ROLL.pxs; if (x < 0) continue;
    g.lineWidth = b % 4 === 0 ? 1.5 : 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
  }
  for (const s of ['other', 'piano', 'guitar', 'vocals', 'bass']) {
    const ns = S.ai.notes[s] || []; g.fillStyle = STEM_COL[s];
    for (const n of ns) { const y = ny(n.midi); g.globalAlpha = 0.35 + 0.65 * Math.min(1, n.amp * 1.4); g.fillRect(n.start * ROLL.pxs, y - 2, Math.max(2, (n.end - n.start) * ROLL.pxs), 4); }
  }
  g.globalAlpha = 1; g.fillStyle = STEM_COL.drums;
  const dy = { kick: H - 8, snare: H - 15, tom: H - 15, hihat: H - 22, hihat_open: H - 22, cymbal: H - 26 };
  for (const h of S.ai.drums) g.fillRect(h.t * ROLL.pxs, dy[h.type] || H - 20, 2, 5);
  S.rollImg = g.getImageData(0, 0, W, H);
}
function drawRollCursor(origSec) {
  const c = $('#roll'); if (!S.rollImg || !c || $('#pane-roll').classList.contains('hidden')) return;
  const g = c.getContext('2d'); g.putImageData(S.rollImg, 0, 0);
  const x = origSec * ROLL.pxs; g.fillStyle = '#fff'; g.fillRect(x, 0, 1.5, c.height);
}
function renderLibrary() {
  const box = $('#libView'); let h = '';
  for (const [cat, de, en] of CATEGORIES) {
    if (cat === 'mute') continue;
    const items = PRESETS.filter(p => p.cat === cat);
    h += `<div class="libCat"><h4>${esc(S.lang === 'de' ? de : en)}</h4>` + items.map(p => `<div class="libItem"><button class="pbtn" data-p="${p.id}">▶</button>${esc(presetName(p, S.lang))}</div>`).join('') + '</div>';
  }
  box.innerHTML = h;
  box.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => auditionPreset(b.dataset.p, null, b); });
}
function modal(html) { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); }
async function showInfo() {
  const i = api.appInfo ? await api.appInfo() : { version: '?' };
  const de = S.lang === 'de';
  modal(`<img class="infoLogo" src="icon.png"><h2>music2sid ${esc(i.version)}</h2>
  <p>${de ? 'Wandelt Musik (MP3, FLAC, WAV) mit KI in C64-SID-Musik um: Spuren trennen, Noten erkennen, SID-Instrumente zuordnen – mit 2 bis 16 SIDs.' : 'Turns music (MP3, FLAC, WAV) into C64 SID music with AI: separates parts, detects notes, assigns SID instruments – with 2 to 16 SIDs.'}</p>
  <p><b>Done by IT-DUMMKOPFEN</b><br><a href="#" data-url="https://github.com/IT-DUMMKOPFEN/music2sid">github.com/IT-DUMMKOPFEN/music2sid</a></p>
  <h3>${de ? 'Lizenz' : 'License'}</h3>
  <p>GNU General Public License v3.0 (GPL-3.0).</p>
  <h3>Credits</h3>
  <ul>
    <li>Demucs v4 / htdemucs_6s – Meta Platforms, ${de ? 'MIT-Lizenz (Code und Modell)' : 'MIT licence (code and model)'}</li>
    <li>Basic Pitch – Spotify AB, Apache-2.0</li>
    <li>${de ? 'Zusatzmodelle' : 'Optional models'}: htdemucs_ft (Meta, MIT) · BS-RoFormer (ZFTurbo, MIT) · Mel-Band RoFormer Vocals (Kimberley Jensen, MIT/GPL-3.0) · DrumSep (Iñaki Goyeneche, MIT) · LarsNet (A. I. Mezza et al., Politecnico di Milano, CC BY-NC 4.0)</li>
    <li>ONNX Runtime – Microsoft, MIT</li>
    <li>${de ? 'SID-Teil aus' : 'SID part from'} <a href="#" data-url="https://github.com/IT-DUMMKOPFEN/mod2sid">mod2sid</a> (IT-DUMMKOPFEN, GPL-3.0): ${de ? 'Klassifizierer, Instrumenten-Bibliothek, Arranger, 6502-Player, SID-Emulation' : 'classifier, instrument library, arranger, 6502 player, SID emulation'}</li>
    <li>${de ? 'SNG-Format: GoatTracker 2 von Lasse Öörni (Cadaver), GGT-Format: C64 GrooveGoat' : 'SNG format: GoatTracker 2 by Lasse Öörni (Cadaver), GGT format: C64 GrooveGoat'}</li>
    <li>Electron (MIT) · electron-builder (MIT)</li>
  </ul>
  <p class="small muted">Electron ${esc(i.electron || '')} · ${esc(i.platform || '')} ${esc(i.arch || '')}</p>`);
  document.querySelectorAll('[data-url]').forEach(a => { a.onclick = (e) => { e.preventDefault(); api.openUrl(a.dataset.url); }; });
}

// ------------------------------------------------------------------ wiring
function setMode(m) {
  S.mode = m;
  $('#srcSid').classList.toggle('active', m === 'sid'); $('#srcOrig').classList.toggle('active', m === 'orig');
}
async function switchSrc(m) {
  if (m === S.mode && !(m === 'orig' && S.stemSolo)) return;
  const sec = curSeconds(); const was = S.playing;
  if (S.playing) pause();
  const orig = S.mode === 'sid' ? sidToOrig(sec) : sec;
  if (m === 'orig') S.stemSolo = null;
  setMode(m);
  if (m === 'sid') { S.frame = Math.round(origToSid(orig) * FPS); S.loaded = 'none'; } else S.origOffset = orig;
  renderStems();
  if (was) play();
}
async function init() {
  applyTheme();
  try { setModel(await (await fetch('../core/model.json')).json()); } catch (e) { console.warn('model', e); }
  const saved = LS.get('opts', {});
  if (saved.model) $('#optModel').value = saved.model;
  if (saved.creativity !== undefined) $('#optCreativity').value = saved.creativity;
  for (const [k, id] of [['ki', '#optKi'], ['fitEnv', '#optFitEnv'], ['filter', '#optFilter'], ['soundMatch', '#optSoundMatch'], ['noDrums', '#optNoDrums'], ['noVocals', '#optNoVocals'], ['cleanGuitar', '#optCleanGuitar']]) if (saved[k] !== undefined) $(id).checked = saved[k];
  $('#optSids').value = SID_CHOICES.includes(+saved.sids) ? saved.sids : 4;
  if (saved.poly !== undefined) $('#optPoly').value = saved.poly;
  applyLang();
  if (api.appInfo) api.appInfo().then(i => { $('#ver').textContent = 'v' + i.version; document.body.classList.add('os-' + i.platform); });
  if (api.onOpenPath) api.onOpenPath(async (p) => { const r = await api.readFile(p); if (r) openFile(r); });
  if (api.onProgress) api.onProgress((m) => busy(true, m.stage === 'done' ? 'build' : m.stage, m.p || 0, m.detail || ''));
  const saveOpts = () => LS.set('opts', { sids: +$('#optSids').value, model: $('#optModel').value, creativity: +$('#optCreativity').value, fitEnv: $('#optFitEnv').checked, filter: $('#optFilter').checked,
    soundMatch: $('#optSoundMatch').checked, ki: $('#optKi').checked, noDrums: $('#optNoDrums').checked, noVocals: $('#optNoVocals').checked, cleanGuitar: $('#optCleanGuitar').checked, poly: +$('#optPoly').value });
  $('#btnOpen').onclick = async () => { const f = await api.openAudio(); if (f) openFile(f); };
  $('#aiSep').onchange = (e) => setAiOpt('separate', e.target.value);
  $('#aiVocals').onchange = (e) => setAiOpt('vocals', e.target.value);
  $('#aiDrums').onchange = (e) => setAiOpt('drums', e.target.value);
  $('#btnModels').onclick = () => showModels();
  $('#btnReanalyze').onclick = () => { if (S.origBuf) analyseBuffer(S.origBuf); };
  if (api.onModelProgress) api.onModelProgress((m) => { const b = document.querySelector('#dl-' + m.id + ' b'); if (b) b.style.width = Math.round(m.p * 100) + '%'; if (!m.done) setStatus(`${MODELS[m.id].name}: ${Math.round(m.p * 100)} %`); });
  refreshModels();
  $('#btnReconvert').onclick = reconvert;
  $('#btnSave').onclick = save;
  $('#btnSaveStems').onclick = () => saveStems(wavNames());
  $('#btnSaveDrums').onclick = saveAllDrums;
  $('#btnCancel').onclick = async () => { await api.cancel(); busy(false); setStatus(''); };
  $('#btnLang').onclick = () => { S.lang = S.lang === 'de' ? 'en' : 'de'; LS.set('lang', S.lang); applyLang(); };
  $('#btnTheme').onclick = () => { S.theme = S.theme === 'light' ? 'dark' : 'light'; LS.set('theme', S.theme); applyTheme(); };
  $('#btnHelp').onclick = () => modal(HELP[S.lang]);
  $('#btnInfo').onclick = showInfo;
  $('#modalClose').onclick = () => $('#modal').classList.add('hidden');
  $('#modal').onclick = (e) => { if (e.target.id === 'modal') $('#modal').classList.add('hidden'); };
  $('#btnPlay').onclick = () => (S.playing ? pause() : play());
  $('#btnStop').onclick = stopAll;
  $('#volume').oninput = (e) => { S.volume = +e.target.value; S.volMuted = false; LS.set('volume', S.volume); applyVolume(); };
  $('#volIcon').onclick = () => { S.volMuted = !S.volMuted; applyVolume(); };
  applyVolume();
  $('#srcSid').onclick = () => switchSrc('sid');
  $('#srcOrig').onclick = () => switchSrc('orig');
  $('#seek').oninput = () => { S.seeking = true; };
  $('#seek').onchange = () => { S.seeking = false; seekTo(+$('#seek').value / 1000 * songSeconds()); };
  $('#optBpm').onchange = () => setTempo(+$('#optBpm').value);
  $('#btnHalf').onclick = () => setTempo(S.bpm / 2);
  $('#btnDouble').onclick = () => setTempo(S.bpm * 2);
  $('#optModel').onchange = () => { saveOpts(); sidMsg({ type: 'model', model: $('#optModel').value }); if (S.ctx) reanalyze(true); };
  $('#optKi').onchange = () => { saveOpts(); if (!kiOn()) stopKi(); if (S.ctx) reanalyze(true); };
  $('#optCreativity').onchange = saveOpts;
  $('#optSids').onchange = () => { saveOpts(); S.solo = -1; if (S.ctx) { if (+$('#optPoly').value === 0) rebuild(); else runConvert(true); } else renderVoiceBtns(); };
  $('#optPoly').onchange = () => { saveOpts(); if (S.ctx) rebuild(); };
  $('#optCleanGuitar').onchange = () => { saveOpts(); S.solo = -1; reanalyze(); };
  for (const id of ['#optFitEnv', '#optFilter', '#optSoundMatch', '#optNoDrums', '#optNoVocals']) $(id).onchange = () => { saveOpts(); S.solo = -1; if (S.ctx) runConvert(true); };
  document.querySelectorAll('.tab').forEach(b => { b.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    for (const p of ['arr', 'roll', 'lib']) $('#pane-' + p).classList.toggle('hidden', b.dataset.tab !== p);
    if (b.dataset.tab === 'roll') renderRoll();
  }; });
  $('#roll').onclick = (e) => { if (S.ai) seekOrigTime((e.offsetX) / ROLL.pxs); };
  // drag & drop
  const main = document.body;
  main.addEventListener('dragover', (e) => { e.preventDefault(); $('#drop').classList.add('over'); });
  main.addEventListener('dragleave', () => $('#drop').classList.remove('over'));
  main.addEventListener('drop', async (e) => {
    e.preventDefault(); $('#drop').classList.remove('over');
    const f = e.dataTransfer.files[0]; if (!f) return;
    const p = api.pathForFile ? api.pathForFile(f) : null;
    if (p && api.readFile) { const r = await api.readFile(p); if (r) return openFile(r); }
    openFile({ name: f.name, path: null, data: new Uint8Array(await f.arrayBuffer()) });
  });
  if (api.onMenu) api.onMenu((a) => { if (a === 'open') $('#btnOpen').click(); if (a === 'save' && S.result) save(); });
  document.addEventListener('keydown', (e) => { if (e.code === 'Space' && e.target.tagName !== 'SELECT' && e.target.tagName !== 'INPUT' && S.result) { e.preventDefault(); $('#btnPlay').click(); } });
}
init();
