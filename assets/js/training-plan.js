// Rekenkern van het trainingsplan: wijzigingen toepassen, haalbaarheid beoordelen en oplossingen vergelijken.
// Geen schermcode, zodat scripts/test_training.mjs dit los kan testen.

import { addDays, parseISO } from './util.js';

export const WHY = { ziek: 'Ziek', blessure: 'Blessure', tijd: 'Geen tijd' };
export const LEVEL = { ok: 'op koers', krap: 'krap', zwak: 'te weinig' };

// Grenzen in kilometers. Vuistregels, geen norm.
const LIMIT = {
  longest: [40, 33], beforePeak: [380, 300],   // voor de lange mars
  row: [85, 65], total: [430, 340],            // voor de meerdaagse
};
const BIG_TOUR = 60, BIG_DAY = 35;

const sum = (list) => list.reduce((s, x) => s + (Number(x) || 0), 0);
export const diff = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
export const emptyChanges = () => ({ blocks: [], items: {}, add: [], booked: {} });
export const hasChanges = (c) => !!(c.blocks.length || c.add.length || Object.keys(c.items).length);

// ---------- wijzigingen toepassen ----------

const restDays = (b) => (b.why === 'tijd' ? 0 : Math.min(14, Math.max(3, diff(b.from, b.to) + 1)));

function build(plan, def, ch) {
  const c = ch.items[def.id] || {};
  const it = { ...def, start: c.start || def.start, off: !!c.off, def };
  if (def.tour && !c.single) {
    const tour = plan.tours.find((t) => t.id === def.tour);
    const v = tour.variants.find((x) => x.id === c.variant) || tour.variants[0];
    const pre = tour.pre || 0, post = tour.post || 0;
    it.tourRef = tour; it.variant = v; it.title = v.name;
    it.stages = v.stages.map((id, i) => {
      const s = tour.stages.find((x) => x.id === id), last = i === v.stages.length - 1;
      return { ...s, date: addDays(it.start, pre + i), walked: (v.cut || {})[id] || s.km, first: !i, last,
        stay: last && !post ? null : s.stay, back: last ? s.back : null, out: i ? null : s.out, item: it };
    });
    it.days = [...Array(pre).fill('reis'), ...it.stages.map((s) => Math.floor(s.walked + 0.5)), ...Array(post).fill('reis')];
  } else if (c.single) {
    Object.assign(it, { days: [c.single], tour: null, kind: 'day', title: 'Lange dag vanaf huis', sub: `In plaats van ${def.title}` });
  } else it.days = c.days || def.days;
  it.end = addDays(it.start, it.days.length - 1);
  it.km = sum(it.days);
  it.max = Math.max(0, ...it.days.map((d) => Number(d) || 0));
  it.big = it.kind !== 'ev' && (it.km >= BIG_TOUR || it.max >= BIG_DAY);
  it.changed = !!(c.off || c.start || c.variant || c.days || c.single);
  it.moved = it.start !== def.start;
  if (!it.off && def.kind !== 'note') {
    it.hit = ch.blocks.find((b) => it.start <= b.to && it.end >= b.from) || null;
    it.soft = it.hit ? null : ch.blocks.find((b) => it.start > b.to && diff(b.to, it.start) <= restDays(b) && !(c.ok || []).includes(b.id)) || null;
    if (it.kind === 'ev') it.soft = null;
  }
  return it;
}

export function resolve(plan, ch) {
  const own = ch.add.map((a) => ({ id: a.id, start: a.start, days: a.days, kind: 'day', title: a.title, sub: 'Zelf toegevoegd', own: true }));
  const items = [...plan.items, ...own].map((d) => build(plan, d, ch)).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const active = items.filter((i) => !i.off);
  const stages = active.flatMap((i) => i.stages || []);
  stages.forEach((s, i) => { s.n = i + 1; });
  return { items, active, stages, open: active.filter((i) => i.hit || i.soft) };
}

export function weekTotals(plan, items) {
  const [w0, n] = plan.weeks, out = Array.from({ length: n }, (_, i) => ({ from: addDays(w0, i * 7), to: addDays(w0, i * 7 + 6), km: 0 }));
  for (const it of items) it.days.forEach((v, i) => { const w = out[Math.floor(diff(w0, addDays(it.start, i)) / 7)]; if (w) w.km += Number(v) || 0; });
  return out;
}

const holidayIn = (plan, it) => Math.min(9, ...plan.hol.filter((x) => it.start <= x[1] && it.end >= x[0]).map((x) => x[2]));
export function workDays(plan, items) {
  return items.filter((i) => i.tour && i.days.length > 2).reduce((n, it) => n + it.days.filter((_, i) => {
    const d = addDays(it.start, i), wd = parseISO(d).getDay();
    return wd && wd < 6 && !plan.feast.includes(d);
  }).length, 0);
}

// ---------- haalbaarheid ----------

const level = (v, [ok, low]) => (v >= ok ? 'ok' : v >= low ? 'krap' : 'zwak');
const worst = (...l) => (l.includes('zwak') ? 'zwak' : l.includes('krap') ? 'krap' : 'ok');

export function assess(plan, live) {
  const peak = live.items.find((i) => i.id === plan.peak), goal = live.items.find((i) => i.id === plan.goalItem);
  const walks = live.active.filter((i) => i.kind !== 'ev' && i.kind !== 'note' && !i.hit && i.start >= plan.weeks[0]);
  const day = {};
  for (const it of walks) it.days.forEach((v, i) => { const d = addDays(it.start, i); day[d] = (day[d] || 0) + (Number(v) || 0); });
  const list = Object.entries(day);
  const between = (from, to) => list.filter(([d]) => d >= from && d <= to);
  const longest = Math.max(0, ...between(addDays(peak.start, -70), addDays(peak.start, -10)).map((x) => x[1]));
  const beforePeak = sum(list.filter(([d]) => d < peak.start).map((x) => x[1]));
  const row = Math.max(0, ...between(addDays(goal.start, -90), addDays(goal.start, -10)).map(([d]) => sum([0, 1, 2].map((k) => day[addDays(d, k)]))));
  const total = sum(list.filter(([d]) => d < goal.start).map((x) => x[1]));
  const goals = [
    { item: peak, off: peak.off, level: worst(level(longest, LIMIT.longest), level(beforePeak, LIMIT.beforePeak)),
      why: `Langste dag ${longest} km. Vooraf ${beforePeak} km gewandeld.` },
    { item: goal, off: goal.off, level: worst(level(row, LIMIT.row), level(total, LIMIT.total)),
      why: `Zwaarste drie dagen op rij ${row} km. Vooraf ${total} km gewandeld${peak.off || peak.hit ? '' : `, plus de ${peak.km} km van de ${peak.title}`}.` },
  ];
  return { goals, longest, row, total, beforePeak, workDays: workDays(plan, live.active), warnings: warnings(plan, live, peak) };
}

function warnings(plan, live, peak) {
  const out = [], w = live.active.filter((i) => i.kind !== 'note' && !i.hit);
  w.forEach((a, i) => {
    const b = w[i + 1];
    if (b && b.start <= a.end) out.push(`${a.title} en ${b.title} vallen samen.`);
    else if (b && a.big && b.big && diff(a.end, b.start) < 7) out.push(`Tussen ${a.title} en ${b.title} zit minder dan een week.`);
    if (a.tour && a.days.length > 2 && holidayIn(plan, a) === 1) out.push(`${a.title} valt in de schoolvakantie.`);
    if (!peak.off && a.big && a.start < peak.start && diff(a.end, peak.start) < 14) out.push(`${a.title} zit te dicht op de ${peak.title}.`);
  });
  return out;
}

// ---------- oplossingen ----------

const merge = (ch, patches) => {
  const items = { ...ch.items };
  for (const [id, p] of Object.entries(patches)) items[id] = { ...p, ok: ch.blocks.map((b) => b.id) };
  return { ...ch, items };
};

// null als de datum niet kan, anders strafpunten met uitleg
function fit(plan, live, it, today) {
  let cost = 0; const notes = [];
  if (it.hit || it.start < today) return null;
  const peak = live.items.find((i) => i.id === plan.peak), goal = live.items.find((i) => i.id === plan.goalItem);
  for (const e of [peak, goal]) {
    if (e.off || e.hit) continue;
    if (it.start <= e.end && it.end >= e.start) return null;
    if (it.end < e.start && diff(it.end, e.start) < (it.big ? 14 : it.max > 20 ? 10 : 3)) return null;
  }
  if (!peak.off && !peak.hit && it.start > peak.end && (it.max > 12 || diff(peak.end, it.start) < 5)) return null;
  if (it.start > goal.start) return null;
  if (!peak.off && it.big && it.end < peak.start && diff(it.end, peak.start) < 19) { cost += 5; notes.push(`Kort voor de ${peak.title}: ${diff(it.end, peak.start)} dagen rust.`); }
  for (const o of live.active) {
    if (o.id === it.id || o.kind === 'note' || o.hit || o.id === peak.id || o.id === goal.id) continue;
    const gap = o.start > it.end ? diff(it.end, o.start) : it.start > o.end ? diff(o.end, it.start) : 0;
    const tours = it.days.length > 2 && o.days.length > 2;
    if (gap < (it.big && o.big ? (tours ? 7 : 5) : it.big || o.big ? 4 : 3)) return null;
    if (it.big && o.big && gap < 11) { cost += gap < 7 ? 14 : 6; notes.push(`${gap - 1} dagen tussen deze tocht en ${o.title}.`); }
  }
  if (it.tour && it.days.length > 2) {
    const hol = holidayIn(plan, it);
    if (hol === 1) return null;
    if (hol === 2) { cost += 8; notes.push('Valt in de vakantie van een andere regio of in de adviesweek.'); }
  }
  if (it.soft || (live.softOf || {})[it.id]) {
    const b = it.soft || live.softOf[it.id];
    if (it.max > (it.def.days ? Math.max(...it.def.days.map(Number)) / 2 + 1 : 0)) {
      cost += it.big || it.days.length > 2 ? 22 : 9;
      notes.push(`Begint ${diff(b.to, it.start)} dagen na ${b.why === 'ziek' ? 'je ziekte' : 'je blessure'}. Dat is vroeg.`);
    }
  }
  return { cost, notes };
}

const softBlock = (ch, it) => ch.blocks.find((b) => it.start > b.to && diff(b.to, it.start) <= restDays(b)) || null;

export function solutions(plan, ch, id, today) {
  const before = resolve(plan, ch), cur = before.items.find((i) => i.id === id);
  if (!cur) return [];
  const def = cur.def, prev = ch.items[id] || {}, base = assess(plan, resolve(plan, emptyChanges()));
  const found = [];
  // na ziekte of blessure heeft een datum van voor die periode geen zin
  const sick = [cur.hit, cur.soft].find((b) => b && b.why !== 'tijd');
  const from = sick && sick.from > today ? sick.from : today;
  const add = (type, patches, title) => {
    let live = resolve(plan, merge(ch, patches));
    const me = live.items.find((i) => i.id === id), gone = [];
    // een korte ronde vlak voor of na een grote tocht maakt plaats
    if (!me.off && (me.big || me.days.length > 2)) {
      for (const o of live.active) {
        if (o.id === id || o.tour || o.own || o.kind !== 'day' || o.max > 20 || o.hit) continue;
        const gap = o.start > me.end ? diff(me.end, o.start) : me.start > o.end ? diff(o.end, me.start) : 0;
        if (gap < 4) gone.push(o);
      }
      if (gone.length) patches = { ...patches, ...Object.fromEntries(gone.map((o) => [o.id, { off: true }])) };
    }
    const next = merge(ch, patches);
    live = resolve(plan, next);
    live.softOf = Object.fromEntries(Object.keys(patches).map((k) => [k, softBlock(ch, live.items.find((i) => i.id === k))]).filter((x) => x[1]));
    let cost = 0; const notes = gone.map((o) => `${o.title} op ${Number(o.start.slice(8))}/${Number(o.start.slice(5, 7))} vervalt daarvoor.`);
    for (const k of Object.keys(patches)) {
      const it = live.items.find((i) => i.id === k);
      if (it.off) continue;
      const f = fit(plan, live, it, from);
      if (!f) return;
      cost += f.cost; notes.push(...f.notes);
      if (it.variant && it.variant.note) notes.push(it.variant.note);
      if (ch.booked[k] && (it.moved || it.variant !== cur.variant)) { cost += 8; notes.push('Je hebt al geboekt: annuleren of omboeken.'); }
      if (k === id) cost += Math.abs(diff(def.start, it.start)) / 7;
    }
    if (def.skipNote && live.items.find((i) => i.id === id).off) notes.push(def.skipNote);
    if (ch.booked[id] && live.items.find((i) => i.id === id).off) notes.push('Je hebt al geboekt: annuleren.');
    const a = assess(plan, live), extra = a.workDays - base.workDays;
    if (extra > 0) { cost += extra * 4; notes.push(`Kost ${extra} vrije ${extra === 1 ? 'dag' : 'dagen'} meer dan het basisplan.`); }
    const goalCost = sum(a.goals.map((g) => (g.off ? 0 : { ok: 0, krap: 20, zwak: 50 }[g.level])));
    found.push({ type, title, patches, item: live.items.find((i) => i.id === id), assess: a, notes: [...new Set(notes)], score: a.total * 0.03 - cost - goalCost });
  };

  if (def.kind === 'ev') {
    add('skip', { [id]: { off: true } }, 'Laat vervallen');
  } else if (def.tour && (def.kind === 'blok' || def.kind === 'trier')) {
    const short = plan.tours.find((t) => t.id === def.tour).variants.some((v) => v.id === 'kort');
    // zelfde weekdagen, en bij een blok ook een dag later: vrijdag tot en met zondag
    for (let w = -42; w <= 63; w++) {
      if (((w % 7) + 7) % 7 > (def.kind === 'blok' ? 1 : 0)) continue;
      const start = addDays(def.start, w), same = start === cur.start, at = w ? { start } : {};
      add(same ? 'keep' : 'move', { [id]: at }, same ? 'Loop volgens plan' : 'Verplaats de hele tocht');
      if (short) add('short', { [id]: { ...at, variant: 'kort' } }, same ? 'Kort de tocht in' : 'Verplaats en kort in');
    }
    for (let k = -14; k <= 56; k++) {
      const start = addDays(def.start, k), wd = parseISO(start).getDay();
      if (wd === 6) add('single', { [id]: { start, single: 35 } }, 'Vervang door één lange dag vanaf huis');
    }
    for (const o of before.active) {
      if (o.id !== id && o.tourRef && o.start > cur.start && !o.hit && o.variant.id === 'vol' && o.tourRef.variants.some((v) => v.id === 'lang')) {
        add('extend', { [id]: { off: true }, [o.id]: { ...(ch.items[o.id] || {}), variant: 'lang' } }, `Sla over en loop ${o.title} een dag langer`);
      }
    }
    add('skip', { [id]: { off: true } }, 'Sla over');
  } else {
    const days = def.days || cur.def.tour && build(plan, def, emptyChanges()).days;
    const weekend = days.length > 1, half = !def.tour && days.map((d) => Math.max(5, Math.round(d / 2)));
    for (let k = -14; k <= 28; k++) {
      const start = addDays(def.start, k), wd = parseISO(start).getDay(), same = start === cur.start;
      if (!same && wd !== 6 && (weekend || wd !== 0)) continue;
      const at = k ? { start } : {}, extra = prev.days && !def.tour ? { days: prev.days } : {};
      add(same ? 'keep' : 'move', { [id]: { ...at, ...extra } }, same ? 'Loop volgens plan' : 'Verplaats');
      if (def.tour && cur.def.tour && Math.max(...days) >= BIG_DAY) add('single', { [id]: { start, single: 30 } }, 'Vervang door 30 km vanaf huis');
      if (def.tour && Math.max(...days) >= 20) add('half', { [id]: { start, single: Math.round(Math.max(...days) / 2) } }, 'Vervang door een korte ronde vanaf huis');
      if (half) add('half', { [id]: { ...at, days: half } }, same ? 'Loop de helft' : 'Verplaats en loop de helft');
    }
    add('skip', { [id]: { off: true } }, 'Sla over');
  }

  const max = { move: 2 }, count = {};
  found.sort((a, b) => b.score - a.score);
  return found.filter((o) => { count[o.type] = (count[o.type] || 0) + 1; return count[o.type] <= (max[o.type] || 1); });
}

// Kies je oplossing: geeft de nieuwe wijzigingen terug.
export const applySolution = (ch, sol) => merge(ch, sol.patches);

// ---------- wijzigingen uit een link ----------

export function cleanChanges(plan, raw) {
  const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null), num = (v) => (Number(v) > 0 && Number(v) <= 100 ? Math.round(Number(v)) : null);
  const str = (v, n) => String(v || '').slice(0, n), arr = (v) => (Array.isArray(v) ? v.slice(0, 60) : []);
  const out = emptyChanges(), r = raw && typeof raw === 'object' ? raw : {};
  out.blocks = arr(r.blocks).filter((b) => b && date(b.from) && date(b.to) && b.from <= b.to && WHY[b.why]).map((b) => ({ id: str(b.id, 12), from: b.from, to: b.to, why: b.why }));
  out.add = arr(r.add).filter((a) => a && date(a.start) && num((a.days || [])[0])).map((a) => ({ id: str(a.id, 12), start: a.start, days: [num(a.days[0])], title: str(a.title, 60) || 'Eigen wandeling' }));
  for (const d of plan.items) {
    const c = (r.items || {})[d.id];
    if (!c || typeof c !== 'object') continue;
    const tour = d.tour && plan.tours.find((t) => t.id === d.tour), n = {};
    if (c.off) n.off = true;
    if (date(c.start)) n.start = c.start;
    if (tour && tour.variants.some((v) => v.id === c.variant)) n.variant = c.variant;
    if (tour && num(c.single)) n.single = num(c.single);
    if (!tour && arr(c.days).length && arr(c.days).every(num)) n.days = arr(c.days).map(num);
    n.ok = arr(c.ok).map((x) => str(x, 12));
    out.items[d.id] = n;
    if ((r.booked || {})[d.id]) out.booked[d.id] = true;
  }
  for (const d of plan.items) if ((r.booked || {})[d.id]) out.booked[d.id] = true;
  return out;
}
