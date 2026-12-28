// Trainingsplan: versleuteld bestand laden en openen met de sleutel uit de link.
// De sleutel staat achter het hekje in de link. Dat deel gaat nooit naar een server.

import { decode } from './data.js';

const KEY = 'trier-rome.training';
let plan = null, planKey = '';

export function trainingKey() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return planKey; } }
export function forgetTraining() { plan = null; planKey = ''; try { localStorage.removeItem(KEY); } catch (e) { /* geen opslag */ } }
export const trainingLink = () => `${location.origin}${location.pathname}#/training/sleutel/${planKey}`;

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// Accepteert de losse sleutel en de hele link.
export const readKey = (text) => ((String(text || '').trim().match(/([\w-]{22})$/) || [])[1] || '');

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
  let n = 0;
  plan.stages = plan.tours.flatMap((t) => t.stages.map((s) => Object.assign(s, { tour: t, n: ++n })));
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
