// Trainingsplan: versleuteld bestand laden en openen met de sleutel uit de link.
// De sleutel staat achter het hekje in de link. Dat deel gaat nooit naar een server.

import { decode } from './data.js';
import { cleanChanges, emptyChanges, hasChanges } from './training-plan.js';

const KEY = 'trier-rome.training', EDITS = 'trier-rome.training.wijzigingen';
let plan = null, planKey = '';

export function trainingKey() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return planKey; } }
export function forgetTraining() { plan = null; planKey = ''; edits = null; try { localStorage.removeItem(KEY); localStorage.removeItem(EDITS); } catch (e) { /* geen opslag */ } }
// De link bevat ook je wijzigingen, zodat een ander hetzelfde plan ziet.
export function trainingLink() {
  const c = getChanges(), url = `${location.origin}${location.pathname}#/training/sleutel/${planKey}`;
  if (!hasChanges(c) && !Object.keys(c.booked).length) return url;
  const bin = Array.from(new TextEncoder().encode(JSON.stringify(c)), (b) => String.fromCharCode(b)).join('');
  return `${url}/${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

// ---------- wijzigingen op dit apparaat ----------

let edits = null;
function loadEdits() {
  if (edits) return edits;
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(EDITS) || '{}'); } catch (e) { /* begin leeg */ }
  edits = { now: cleanChanges(plan, raw.now), past: Array.isArray(raw.past) ? raw.past.slice(-20) : [] };
  return edits;
}
export const getChanges = () => loadEdits().now;
export const canUndo = () => loadEdits().past.length > 0;
function store() { try { localStorage.setItem(EDITS, JSON.stringify(edits)); } catch (e) { /* alleen voor deze sessie */ } }
export function setChanges(next) {
  loadEdits().past.push(edits.now);
  edits.past = edits.past.slice(-20); edits.now = cleanChanges(plan, next); store();
}
export function undoChange() {
  if (loadEdits().past.length) { edits.now = cleanChanges(plan, edits.past.pop()); store(); }
}
export function changesFromLink(code) {
  try { return cleanChanges(plan, JSON.parse(new TextDecoder().decode(bytes(code)))); } catch (e) { return emptyChanges(); }
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// Accepteert de losse sleutel en de hele link.
export const readKey = (text) => ((String(text || '').trim().match(/(?:^|\/sleutel\/)([\w-]{22})(?:\/[\w-]*)?$/) || [])[1] || '');

export async function openTraining(key) {
  if (plan && key === planKey) return plan;
  const raw = readKey(key);
  if (!raw) throw new Error('sleutel');
  const res = await fetch('data/training.enc');
  if (!res.ok) throw new Error('bestand');
  const [iv, data] = (await res.text()).trim().split('.').map(bytes);
  const k = await crypto.subtle.importKey('raw', bytes(raw), 'AES-GCM', false, ['decrypt']).catch(() => { throw new Error('sleutel'); });
  const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, k, data).catch(() => { throw new Error('sleutel'); });
  plan = JSON.parse(new TextDecoder().decode(text));
  planKey = raw;
  try { localStorage.setItem(KEY, raw); } catch (e) { /* alleen voor deze sessie */ }
  for (const t of plan.tours) for (const s of t.stages) s.tour = t;
  return plan;
}

// Zelfde vorm als stageLine in data.js: punten, hoogte per punt en profiel per 100 meter.
export function trainingLine(st) {
  const pts = decode(st.line);
  const ele = st.ls.map((s) => {
    const x = Math.min(st.ele.length - 1, s / 100), i = Math.floor(x), f = x - i;
    return Math.round(i + 1 < st.ele.length ? st.ele[i] * (1 - f) + st.ele[i + 1] * f : st.ele[i]);
  });
  return { pts, ele, prof: st.ele, step: 100 };
}
