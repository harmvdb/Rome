// Trainingsplan: kalender met weektotalen, tochten en per etappe kaart, profiel, GPX, slaapplek en reis.
// De inhoud komt uit data/training.enc en opent alleen met de sleutel uit de link.

/* global L */
import { h, km, meters, hours, num, toast, hav, slug, download, parseISO, addDays, fmtDate, MONTHS, MONTHS_LONG } from '../util.js';
import { timeOf } from '../data.js';
import { makeMap, dot, COLORS } from '../mapview.js';
import { profile, statGrid, extLink } from '../components.js';
import { gpxText, shareText } from '../gpx.js';
import { gmapsPlace, bookingName } from '../links.js';
import { openTraining, trainingKey, trainingLink, trainingLine, forgetTraining, readKey, getChanges, setChanges, changesFromLink } from '../training.js';
import { resolve, assess, weekTotals, hasChanges, WHY, LEVEL } from '../training-plan.js';
import { viewChange } from './training-change.js';
import { garminHelp } from './stage.js';

export const sum = (list) => list.reduce((s, x) => s + (Number(x) || 0), 0);
const dayNo = (iso) => parseISO(iso).getDate();
const mon = (iso) => parseISO(iso).getMonth();
const time = (st) => timeOf(st.km, st.up, st.down);
const editHref = (it) => `#/training/wijzig/${it.id}`;
const label = (st) => st.name || `${st.from} → ${st.to}`;
const stageHref = (st) => `#/training/${st.id}`;

export function period(a, b) {
  if (a === b) return fmtDate(a, 'day');
  return mon(a) === mon(b) ? `${dayNo(a)} t/m ${dayNo(b)} ${MONTHS_LONG[mon(b)]}` : `${dayNo(a)} ${MONTHS[mon(a)]} t/m ${dayNo(b)} ${MONTHS[mon(b)]}`;
}

function keyForm(root, wrong) {
  const input = h('input', { type: 'text', placeholder: 'Plak hier de link', 'aria-label': 'Link of code', autocomplete: 'off' });
  const go = () => {
    const key = readKey(input.value), code = (input.value.trim().match(/\/sleutel\/[\w-]{22}\/([\w-]+)$/) || [])[1];
    if (!key) { toast('Dit is geen volledige link of code'); return; }
    location.hash = `#/training/sleutel/${key}${code ? `/${code}` : ''}`;
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  root.append(
    h('header', { class: 'page-head' }, h('h1', null, 'Dit onderdeel is privé'),
      h('p', { class: 'lead' }, 'Open de link die je hebt gekregen, of plak hem hieronder. Dit apparaat onthoudt daarna de toegang.')),
    wrong ? h('p', { class: 'warn-t' }, 'Deze link opent het plan niet. Kopieer hem nog eens in zijn geheel.') : null,
    h('div', { class: 'inline-form' }, input, h('button', { class: 'btn primary', onclick: go }, 'Open')));
}

export async function shareLink(title) {
  const url = trainingLink();
  if (navigator.share) {
    try { await navigator.share({ title, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Link gekopieerd'); } catch (e) { window.prompt('Kopieer deze link', url); }
}

// ---------- kalender ----------

function calendarData(plan, live) {
  const byDay = {}, stageOn = Object.fromEntries(live.stages.map((s) => [s.date, s])), blocks = getChanges().blocks;
  for (const it of live.active) {
    it.days.forEach((v, i) => { byDay[addDays(it.start, i)] = { v, it, first: !i, last: i === it.days.length - 1 }; });
  }
  const holiday = (iso) => plan.hol.find((x) => iso >= x[0] && iso <= x[1]);
  const weeks = weekTotals(plan, live.active);
  for (const w of weeks) w.hol = Array.from({ length: 7 }, (_, j) => addDays(w.from, j)).filter(holiday).length >= 4;
  return { byDay, stageOn, holiday, weeks, blocked: (iso) => blocks.find((b) => iso >= b.from && iso <= b.to) };
}

// Oordeel per doel, met de cijfers erachter.
export function goalCards(a) {
  return h('div', { class: 'tg-goals' }, a.goals.map((g) => h('div', { class: `card tg ${g.off ? 'off' : g.level}` },
    h('strong', null, g.item.title), h('span', { class: `tg-l ${g.off ? 'off' : g.level}` }, g.off ? 'vervalt' : LEVEL[g.level]), h('p', null, g.off ? 'Je hebt dit geschrapt.' : g.why))));
}

function weekChart(weeks) {
  const top = Math.max(...weeks.map((w) => w.km));
  return h('div', { class: 'tc-weeks' }, weeks.map((w) => h('div', { class: w.hol ? 'hol' : '' },
    h('b', null, String(w.km)), h('i', { style: `--v:${(w.km / top).toFixed(3)}` }), h('span', null, `${dayNo(w.from)} ${MONTHS[mon(w.from)]}`))));
}

function monthBlock(plan, live, data, month) {
  const cells = [];
  for (let d = `${month}-01`; d.startsWith(month); d = addDays(d, 1)) {
    const x = data.byDay[d], hol = data.holiday(d), st = data.stageOn[d], out = data.blocked(d);
    const mark = x ? h('a', { class: `mk k-${x.it.kind}${x.first ? ' s' : ''}${x.last ? ' e' : ''}${x.it.hit || x.it.soft ? ' open' : ''}`, href: st ? stageHref(st) : editHref(x.it),
      title: st ? label(st) : x.it.title }, String(x.v)) : null;
    cells.push(h('div', { class: `cell${hol ? ` h${hol[2]}` : ''}${plan.feast.includes(d) ? ' feast' : ''}${out ? ' out' : ''}`, title: out ? WHY[out.why] : null,
      style: cells.length ? null : { gridColumnStart: String((parseISO(d).getDay() + 6) % 7 + 1) } }, h('span', null, String(dayNo(d))), mark));
  }
  const rows = [
    ...live.items.filter((it) => it.start.startsWith(month)).map((it) => [it.start, h('li', { class: it.off ? 'gone' : '' },
      h('time', null, it.days.length > 1 ? `${dayNo(it.start)} t/m ${dayNo(it.end)}` : fmtDate(it.start, 'short').replace(/\s\S+$/, '')),
      h('div', null, h('strong', { class: `k-${it.kind}` }, h('a', { href: it.stages && !it.off ? stageHref(it.stages[0]) : editHref(it) }, it.title)),
        h('small', null, it.off ? 'Vervalt' : it.hit || it.soft ? 'Heeft een oplossing nodig' : it.moved ? `Verplaatst van ${dayNo(it.def.start)} ${MONTHS[mon(it.def.start)]}` : it.sub)),
      h('b', null, !it.off && it.km ? `${it.km} km` : ''))]),
    ...plan.hol.filter((x) => x[0].startsWith(month)).map((x) => [x[0], h('li', { class: 'hol' },
      h('time', null, `${dayNo(x[0])} t/m ${dayNo(x[1])}${mon(x[0]) === mon(x[1]) ? '' : ` ${MONTHS[mon(x[1])]}`}`), h('div', null, h('mark', null, x[3])))]),
  ].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const name = MONTHS_LONG[Number(month.slice(5)) - 1];
  return h('section', null, h('h3', null, name[0].toUpperCase() + name.slice(1)),
    h('div', { class: 'tc-grid' }, ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map((x) => h('em', null, x)), cells),
    h('ul', { class: 'tc-list' }, rows.map((r) => r[1])));
}

// ---------- tochten ----------

const stayNames = (st) => (st.stay || []).map((s) => s.n).join(' of ');

function tourCard(it, i) {
  const t = it.tourRef, moved = it.moved && t.id;
  return h('article', { class: 'card tour', id: `tocht-${t.id}` },
    h('header', { class: 'row-head' },
      h('div', null, h('p', { class: 'eyebrow' }, period(it.stages[0].date, it.stages[it.stages.length - 1].date)),
        h('h3', null, h('span', { class: 'secn', style: { background: COLORS[i % COLORS.length] } }, String(i + 1)), ' ', it.title)),
      h('p', { class: 'figs' }, `${km(sum(it.stages.map((s) => s.walked)))} · ↑ ${num(sum(it.stages.map((s) => s.up)))} m`)),
    it.hit || it.soft ? h('p', { class: 'warn-t' }, `Valt in of vlak na: ${WHY[(it.hit || it.soft).why].toLowerCase()}. `, h('a', { href: editHref(it) }, 'Kies een oplossing')) : null,
    moved ? h('p', { class: 'warn-t' }, 'Verplaatst. Controleer de reistijden en vraag de slaapplekken aan voor de nieuwe data.') : null,
    it.variant.note ? h('p', { class: 'checked' }, it.variant.note) : null,
    h('p', null, t.lead),
    h('div', { class: 'stage-list' }, it.stages.map((s) => h('a', { class: 'stage-row', href: stageHref(s) },
      h('span', { class: 'n' }, String(s.n)),
      h('span', { class: 'name' }, h('strong', null, label(s)),
        h('span', { class: 'sub' }, `${fmtDate(s.date, 'short')} · ${s.trail}${s.stay ? ` · slapen: ${stayNames(s)}` : ''}`)),
      h('span', { class: 'fig' }, km(s.walked)),
      h('span', { class: 'fig updown' }, `↑ ${num(s.up)}  ↓ ${num(s.down)}`),
      h('span', { class: 'fig time' }, hours(time(s).total))))),
    (t.notes || []).map((x) => h('p', { class: 'checked' }, x)),
    h('p', { class: 'actions' }, h('button', { class: 'btn small', onclick: () => tourGPX(it) }, it.stages.length > 1 ? `Download ${it.stages.length} GPX-bestanden` : 'Download GPX'),
      h('a', { class: 'btn small', href: editHref(it) }, 'Wijzig')));
}

const gpxName = (st) => `training-${st.date}-${slug(st.name || `${st.from}-${st.to}`)}.gpx`;
const gpxTitle = (st) => `${dayNo(st.date)} ${MONTHS[mon(st.date)]} ${st.name || `${st.from} - ${st.to}`}`;
const gpxOf = (st) => gpxText(gpxTitle(st), st, trainingLine(st));

async function tourGPX(t) {
  for (const s of t.stages) {
    download(gpxName(s), gpxOf(s), 'application/gpx+xml');
    await new Promise((r) => setTimeout(r, 350));
  }
  toast(t.stages.length > 1 ? `${t.stages.length} GPX-bestanden gedownload` : 'GPX gedownload');
}

function overviewMap(el, live) {
  const map = makeMap(el);
  const all = L.featureGroup().addTo(map);
  const tours = live.active.filter((i) => i.stages);
  live.stages.forEach((s) => {
    const c = COLORS[tours.indexOf(s.item) % COLORS.length];
    L.polyline(trainingLine(s).pts, { color: c, weight: 4, opacity: 0.9 })
      .bindPopup(h('div', null, h('strong', null, label(s)), h('br'), `${fmtDate(s.date, 'day')}, ${km(s.km)}`, h('br'), h('a', { href: stageHref(s) }, 'Open etappe'))).addTo(all);
  });
  if (live.stages.length) map.fitBounds(all.getBounds(), { padding: [16, 16] }); else map.setView([51.5, 6], 7);
}

function viewPlan(root, plan, rerender) {
  const ch = getChanges(), live = resolve(plan, ch), a = assess(plan, live), data = calendarData(plan, live);
  const tours = live.active.filter((i) => i.stages);
  const total = sum(data.weeks.map((w) => w.km));
  const busy = data.weeks.reduce((x, w) => (w.km > x.km ? w : x));
  const first = plan.items[0].start, months = [];
  for (let m = 0; m < 7; m++) months.push(`${first.slice(0, 5)}${String(m + 1).padStart(2, '0')}`);
  const mapEl = h('div', { class: 'map big' });
  const key = (cls, label) => h('span', null, h('i', { class: cls }), label);

  root.append(
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, plan.title), h('h1', null, plan.goal), h('p', { class: 'lead' }, plan.lead)),
    statGrid([
      ['Totaal', `${num(total)} km`, `${dayNo(data.weeks[0].from)} ${MONTHS[mon(data.weeks[0].from)]} t/m ${dayNo(data.weeks[data.weeks.length - 1].to)} ${MONTHS[mon(data.weeks[data.weeks.length - 1].to)]}`],
      ['Gemiddeld', `${Math.round(total / data.weeks.length)} km`, `per week, ${data.weeks.length} weken`],
      ['Drukste week', `${busy.km} km`, period(busy.from, busy.to)],
      ['Vrije werkdagen', String(a.workDays), plan.freeNote],
      ['Etappes', String(live.stages.length), 'met kaart en GPX'],
    ]),
    h('div', { class: 'cta' },
      h('a', { class: 'btn primary', href: '#/training/wijzig' }, 'Het loopt anders'),
      h('button', { class: 'btn', onclick: () => shareLink(plan.title) }, 'Deel dit plan'),
      h('button', { class: 'btn', onclick: () => root.querySelector('#kalender').scrollIntoView({ behavior: 'smooth' }) }, 'Kalender'),
      h('button', { class: 'btn', onclick: () => root.querySelector('#tochten').scrollIntoView({ behavior: 'smooth' }) }, 'Tochten')),
    live.open.length ? h('p', { class: 'warn-t' }, `${live.open.length === 1 ? 'Eén wandeling heeft' : `${live.open.length} wandelingen hebben`} een oplossing nodig. `, h('a', { href: '#/training/wijzig' }, 'Kies de beste oplossing')) : null,
    hasChanges(ch) && !live.open.length ? h('p', { class: 'checked' }, 'Dit plan bevat eigen wijzigingen. ', h('a', { href: '#/training/wijzig' }, 'Bekijk of herstel ze')) : null,
    h('section', null, h('h2', null, 'Lig je op koers?'), goalCards(a), a.warnings.map((x) => h('p', { class: 'warn-t' }, x))),
    mapEl,
    h('section', { id: 'kalender' }, h('h2', null, plan.calTitle),
      h('p', { class: 'muted' }, plan.calNote),
      h('div', { class: 'tc-key' }, plan.legend.map(([cls, text]) => key(cls, text)), h('span', null, h('b', { class: 'feast' }, '6'), 'Feestdag')),
      h('div', { class: 'tc-months' }, months.map((m) => monthBlock(plan, live, data, m)))),
    h('section', null, h('h2', null, 'Kilometers per week'), h('p', { class: 'muted' }, plan.weekNote), weekChart(data.weeks)),
    h('section', null, h('h2', null, 'Zo ziet een week eruit'), h('div', { class: 'two' },
      h('ul', { class: 'tc-list' }, plan.week.map(([d, x]) => h('li', null, h('time', null, d), h('div', null, x)))),
      h('div', null, plan.weekDev.map(([k, x]) => h('p', null, h('strong', null, `${k}. `), x)))), h('p', { class: 'checked' }, plan.weekRule)),
    h('section', { id: 'tochten' }, h('h2', null, 'Tochten en etappes'),
      h('p', { class: 'muted' }, 'Open een etappe voor de kaart, het hoogteprofiel, de beschrijving, de slaapplek en de reis.'),
      h('div', { class: 'tours' }, tours.map(tourCard))),
    h('section', null, h('h2', null, 'Slaapplekken'), h('p', { class: 'muted' }, plan.stayNote), nightTable(live)),
    h('p', { class: 'muted small' }, plan.foot),
    h('p', null, h('button', { class: 'btn small ghost', onclick: () => { forgetTraining(); location.hash = '#/training'; rerender(); } }, 'Verwijder toegang op dit apparaat')));
  requestAnimationFrame(() => overviewMap(mapEl, live));
}

function nightTable(live) {
  const nights = live.active.filter((i) => i.stages).flatMap((it) => [...(it.tourRef.nights || []).map((n) => ({ ...n, date: it.start })), ...it.stages.filter((s) => s.stay).map((s) => ({ date: s.date, place: s.to, stay: s.stay, st: s }))])
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return h('ul', { class: 'tc-list wide' }, nights.map((n) => h('li', null, h('time', null, fmtDate(n.date, 'short')),
    h('div', null, h('strong', null, n.st ? h('a', { href: stageHref(n.st) }, n.place) : n.place), h('small', null, n.stay[0].note || '')),
    h('span', null, n.stay.map((s) => s.n).join(' of ')))));
}

// ---------- etappe ----------

function stayBox(s, st) {
  const open = !s.web && !s.tel && !s.addr;
  return h('article', { class: 'stay' },
    h('h4', null, s.n),
    s.addr ? h('p', { class: 'meta' }, s.addr) : null,
    s.note ? h('p', { class: 'small' }, s.note) : null,
    s.price ? h('p', { class: 'checked' }, s.price) : null,
    h('div', { class: 'actions' },
      s.web ? extLink('Website', s.web, 'btn small') : null,
      s.tel ? h('a', { class: 'btn small', href: `tel:${s.tel.replace(/[^+\d]/g, '')}` }, s.tel) : null,
      s.mail ? h('a', { class: 'btn small', href: `mailto:${s.mail}` }, 'Mail') : null,
      open ? null : extLink('Google Maps', gmapsPlace(s.n, st.to), 'btn small'),
      extLink(open ? 'Zoek op Booking.com' : 'Booking.com', bookingName(open ? 'hotel' : s.n, st.to, st.date, addDays(st.date, 1), s.adults || 1), 'btn small')));
}

function viewTrainingStage(root, plan, live, st) {
  const t = st.tour, it = st.item, i = live.stages.indexOf(st), prev = live.stages[i - 1], next = live.stages[i + 1];
  const ti = it.stages.indexOf(st), tm = time(st);
  const mapEl = h('div', { class: 'map' }), profEl = h('div', { class: 'profile-slot' });
  const before = ti ? [] : (t.nights || []).map((n) => ({ ...n, date: it.start }));
  const travel = [['Heen', st.out], ['Terug', st.back], [/^Met de auto/.test(st.short || '') ? 'Met de auto' : 'Inkorten', st.short]].filter((x) => x[1]);

  root.append(
    h('nav', { class: 'crumbs' }, h('a', { href: '#/training' }, plan.title), ' / ', it.title),
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, `${fmtDate(st.date, 'day')} · ${st.trail}${it.stages.length > 1 ? ` · dag ${ti + 1} van ${it.stages.length}` : ''}`),
      st.name ? h('h1', null, st.name) : h('h1', null, st.from, h('span', { class: 'arrow' }, ' → '), st.to),
      h('p', { class: 'lead' }, st.text)),
    st.walked < st.km ? h('p', { class: 'warn-t' }, `Je loopt vandaag ${km(st.walked)}. ${it.variant.note || ''}`) : null,
    it.moved ? h('p', { class: 'warn-t' }, 'Verplaatst. Controleer de reistijden en vraag de slaapplek aan voor de nieuwe datum.') : null,
    statGrid([['Afstand', km(st.km)], ['Stijgen', meters(st.up)], ['Dalen', meters(st.down)], ['Hoogste punt', meters(Math.max(...st.ele))],
      ['Tijd met pauzes', hours(tm.total), `${hours(tm.walk)} lopen`]]),
    h('div', { class: 'cta' },
      h('button', { class: 'btn primary', onclick: () => shareText(gpxOf(st), gpxName(st), gpxTitle(st)) }, 'Stuur naar Garmin'),
      h('button', { class: 'btn', onclick: () => { download(gpxName(st), gpxOf(st), 'application/gpx+xml'); toast('GPX gedownload'); } }, 'Download GPX'),
      h('a', { class: 'btn', href: editHref(it) }, 'Wijzig')),
    garminHelp(),
    mapEl, profEl,
    st.via && st.via.length ? h('section', null, h('h2', null, 'Onderweg'), h('p', { class: 'muted' }, 'Kilometer waarop je in of langs deze plaats loopt.'),
      h('ul', { class: 'chips' }, st.via.map(([s, n]) => h('li', null, `${n}, km ${Math.round(s)}`)))) : null,
    travel.length ? h('section', null, h('h2', null, 'Reizen'), h('div', { class: 'three' }, travel.map(([k, v]) => h('div', { class: 'card' }, h('h4', null, k), h('p', null, v))))) : null,
    before.map((n) => h('section', null, h('h2', null, `Nacht vooraf in ${n.place}`), h('div', { class: 'stay-list' }, n.stay.map((s) => stayBox(s, { to: n.place, date: n.date }))))),
    st.stay ? h('section', null, h('h2', null, `Overnachten in ${st.to}`), h('div', { class: 'stay-list' }, st.stay.map((s) => stayBox(s, st)))) : null,
    ti ? null : (t.notes || []).map((x) => h('p', { class: 'checked' }, x)),
    h('nav', { class: 'pager' },
      prev ? h('a', { href: stageHref(prev) }, `← ${label(prev)}`) : h('span'),
      next ? h('a', { href: stageHref(next) }, `${label(next)} →`) : h('span')));

  const line = trainingLine(st), map = makeMap(mapEl);
  const poly = L.polyline(line.pts, { color: '#b5482a', weight: 4.5, opacity: 0.95 }).addTo(map);
  map.fitBounds(poly.getBounds(), { padding: [24, 24] });
  dot(line.pts[0], 'start', 'A', st.from).addTo(map);
  dot(line.pts[line.pts.length - 1], 'end', 'B', st.to).addTo(map);
  for (const s of st.stay || []) if (s.ll) L.circleMarker(s.ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#2f5d7c', fillOpacity: 1 }).bindPopup(s.n).addTo(map);

  const cum = [0];
  for (let j = 1; j < line.pts.length; j++) cum.push(cum[j - 1] + hav(line.pts[j - 1], line.pts[j]));
  const scale = (line.prof.length - 1) * line.step / (cum[cum.length - 1] || 1);
  const cursor = L.circleMarker(line.pts[0], { radius: 7, color: '#fff', weight: 2, fillColor: '#1f2a44', fillOpacity: 1 });
  profEl.append(profile(line.prof, line.step, (m) => {
    if (m === null) { cursor.remove(); return; }
    const k = cum.findIndex((c) => c >= m / scale);
    cursor.setLatLng(line.pts[k < 0 ? line.pts.length - 1 : k]).addTo(map);
  }), h('p', { class: 'muted small' }, 'Hoogte in meters, afstand in kilometers. Beweeg over het profiel om de plek op de kaart te zien.'));
}

export async function viewTraining(root, arg, extra, code, rerender) {
  const fromLink = arg === 'sleutel';
  const key = fromLink ? extra : trainingKey();
  if (!key) { keyForm(root, fromLink); return; }
  let plan;
  try { plan = await openTraining(key); } catch (e) {
    if (e.message !== 'sleutel') throw new Error('het plan is niet geladen. Controleer je verbinding.');
    if (!fromLink) forgetTraining();
    keyForm(root, true);
    return;
  }
  // haal de sleutel uit de adresbalk zodra dit apparaat hem heeft bewaard
  if (fromLink) {
    history.replaceState(null, '', '#/training');
    const next = code ? changesFromLink(code) : null, now = getChanges();
    if (next && JSON.stringify(next) !== JSON.stringify(now)) {
      if (hasChanges(now)) { chooseVersion(root, next, rerender); return; }
      setChanges(next); toast('Plan met wijzigingen overgenomen');
    }
  }
  if (!fromLink && arg === 'wijzig') { viewChange(root, plan, extra, rerender); return; }
  const live = resolve(plan, getChanges()), st = !fromLink && arg ? live.stages.find((s) => s.id === arg) : null;
  if (st) viewTrainingStage(root, plan, live, st); else viewPlan(root, plan, rerender);
}

function chooseVersion(root, next, rerender) {
  root.append(h('header', { class: 'page-head' }, h('h1', null, 'Welk plan wil je zien?'),
    h('p', { class: 'lead' }, 'Deze link bevat andere wijzigingen dan het plan op dit apparaat.')),
  h('div', { class: 'cta' },
    h('button', { class: 'btn primary', onclick: () => { setChanges(next); toast('Plan uit de link overgenomen'); rerender(); } }, 'Neem het plan uit de link over'),
    h('button', { class: 'btn', onclick: rerender }, 'Houd mijn eigen plan')),
  h('p', { class: 'muted small' }, 'Neem je het over, dan haal je je eigen plan terug met de knop Stap terug.'));
}
