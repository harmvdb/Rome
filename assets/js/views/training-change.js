// Scherm om het trainingsplan te wijzigen: periode opgeven, oplossingen vergelijken, zelf verzetten en terugdraaien.

import { h, toast, fmtDate, addDays, todayISO, uid, MONTHS, parseISO } from '../util.js';
import { getChanges, setChanges, undoChange, canUndo } from '../training.js';
import { resolve, assess, solutions, applySolution, emptyChanges, hasChanges, WHY, LEVEL } from '../training-plan.js';
import { goalCards, period, shareLink } from './training.js';

const short = (iso) => `${parseISO(iso).getDate()} ${MONTHS[parseISO(iso).getMonth()]}`;
const span = (it) => (it.days.length > 1 ? period(it.start, it.end) : fmtDate(it.start, 'day'));
const lock = (it) => it.kind === 'note';

function solutionList(plan, item, done) {
  const list = solutions(plan, getChanges(), item.id, todayISO());
  const now = resolve(plan, getChanges()).items.find((i) => i.id === item.id);
  const shown = list.filter((s) => now.hit || now.soft || s.type !== 'keep');
  if (!shown.length) return h('p', { class: 'muted' }, 'Geen passende oplossing gevonden.');
  return h('ol', { class: 'sol' }, shown.slice(0, 6).map((s, i) => h('li', { class: i ? '' : 'best' },
    h('div', null,
      i ? null : h('span', { class: 'tg-l ok' }, 'Beste keuze'),
      h('h4', null, s.title),
      s.item.off ? null : h('p', null, `${span(s.item)}, ${s.item.km} km`),
      h('p', null, s.assess.goals.filter((g) => !g.off).map((g) => h('span', { class: `tg-l ${g.level}` }, `${g.item.title}: ${LEVEL[g.level]}`))),
      h('ul', null, h('li', null, `Totaal ${s.assess.total} km, langste dag ${s.assess.longest} km, zwaarste drie dagen op rij ${s.assess.row} km.`), s.notes.map((n) => h('li', null, n)))),
    h('button', { class: `btn${i ? '' : ' primary'}`, onclick: () => { setChanges(applySolution(getChanges(), s)); done(s.title); } }, 'Kies dit'))));
}

function periodForm(done) {
  const today = todayISO();
  const why = h('select', null, Object.entries(WHY).map(([k, v]) => h('option', { value: k }, v)));
  const from = h('input', { type: 'date', value: today }), to = h('input', { type: 'date', value: today });
  from.addEventListener('change', () => { if (to.value < from.value) to.value = from.value; });
  const go = () => {
    if (!from.value || !to.value || to.value < from.value) { toast('Kies een begin en een eind'); return; }
    const c = getChanges();
    setChanges({ ...c, blocks: [...c.blocks, { id: uid(), from: from.value, to: to.value, why: why.value }] });
    done('Periode toegevoegd');
  };
  return h('div', { class: 'card' }, h('h2', null, 'Wat is er aan de hand?'),
    h('p', { class: 'muted' }, 'Geef de dagen op waarop je niet loopt. Weet je het einde nog niet, schat het dan. Je past de laatste dag later aan.'),
    h('div', { class: 'grid-form' }, h('label', null, 'Reden', why), h('label', null, 'Eerste dag', from), h('label', null, 'Laatste dag', to)),
    h('button', { class: 'btn primary', onclick: go }, 'Zoek de beste oplossing'));
}

function manual(plan, it, done) {
  const date = h('input', { type: 'date', value: it.start });
  const dist = it.def.tour || it.own ? null : h('input', { type: 'number', min: '1', max: '60', value: String(it.km) });
  const save = () => {
    const c = getChanges(), prev = c.items[it.id] || {}, n = { ...prev, off: false, ok: c.blocks.map((b) => b.id) };
    if (!date.value) { toast('Kies een datum'); return; }
    if (it.own) { setChanges({ ...c, add: c.add.map((a) => (a.id === it.id ? { ...a, start: date.value } : a)) }); done('Verplaatst'); return; }
    delete n.start; delete n.off;
    if (date.value !== it.def.start) n.start = date.value;
    if (dist && Number(dist.value) > 0) { delete n.days; if (Number(dist.value) !== it.def.days[0]) n.days = [Math.round(Number(dist.value))]; }
    setChanges({ ...c, items: { ...c.items, [it.id]: n } }); done('Wijziging opgeslagen');
  };
  return h('section', null, h('h2', null, 'Of kies zelf'), h('div', { class: 'grid-form' },
    h('label', null, it.days.length > 1 ? 'Nieuwe begindatum' : 'Nieuwe datum', date), dist ? h('label', null, 'Afstand in km', dist) : null),
  h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: save }, 'Sla op')));
}

function addForm(done) {
  const date = h('input', { type: 'date', value: todayISO() }), dist = h('input', { type: 'number', min: '1', max: '60', value: '15' }), name = h('input', { type: 'text', value: 'Ronde vanaf huis', maxlength: '60' });
  return h('details', { class: 'help' }, h('summary', null, 'Voeg zelf een wandeling toe'),
    h('div', { class: 'grid-form' }, h('label', null, 'Datum', date), h('label', null, 'Afstand in km', dist), h('label', null, 'Naam', name)),
    h('button', { class: 'btn', onclick: () => {
      const n = Math.round(Number(dist.value)), c = getChanges();
      if (!date.value || !(n > 0 && n <= 60)) { toast('Vul een datum en een afstand tot 60 km in'); return; }
      setChanges({ ...c, add: [...c.add, { id: uid(), start: date.value, days: [n], title: name.value.trim() || 'Eigen wandeling' }] }); done('Wandeling toegevoegd');
    } }, 'Voeg toe'));
}

function changeList(plan, live, done) {
  const c = getChanges(), drop = (next, msg) => () => { setChanges(next); done(msg); };
  const rows = [
    ...c.blocks.map((b) => {
      // een nieuw id zorgt dat de app ook eerder gekozen oplossingen opnieuw toetst
      const end = h('input', { type: 'date', value: b.to, min: b.from, 'aria-label': 'Laatste dag', onchange: (e) => {
        if (e.target.value >= b.from) { setChanges({ ...c, blocks: c.blocks.map((x) => (x === b ? { ...b, id: uid(), to: e.target.value } : x)) }); done('Periode aangepast'); }
      } });
      return [h('label', { class: 'inline' }, `${WHY[b.why]}: ${short(b.from)} t/m`, end), drop({ ...c, blocks: c.blocks.filter((x) => x !== b) }, 'Periode verwijderd'), 'Verwijder'];
    }),
    ...live.items.filter((i) => i.changed).map((i) => {
      const items = { ...c.items }; delete items[i.id];
      return [`${i.def.title}: ${i.off ? 'vervalt' : [i.def.title !== i.title ? i.title.toLowerCase() === 'lange dag vanaf huis' ? 'lange dag vanaf huis' : i.title : '', i.moved ? `naar ${short(i.start)}` : '', `${i.km} km`].filter(Boolean).join(', ')}`, drop({ ...c, items }, 'Hersteld')];
    }),
    ...c.add.map((a) => [`Toegevoegd: ${a.title}, ${short(a.start)}, ${a.days[0]} km`, drop({ ...c, add: c.add.filter((x) => x !== a) }, 'Verwijderd'), 'Verwijder']),
  ];
  if (!rows.length && !canUndo()) return null;
  return h('section', null, h('h2', null, 'Je wijzigingen'),
    rows.length ? h('ul', { class: 'edit-list' }, rows.map(([t, fn, label]) => h('li', null, h('span', null, t), h('button', { class: 'btn small', onclick: fn }, label || 'Zet terug')))) : h('p', { class: 'muted' }, 'Je volgt het basisplan.'),
    h('div', { class: 'actions' },
      canUndo() ? h('button', { class: 'btn small', onclick: () => { undoChange(); done('Stap teruggezet'); } }, 'Stap terug') : null,
      hasChanges(c) ? h('button', { class: 'btn small', onclick: drop({ ...emptyChanges(), booked: c.booked }, 'Terug naar het basisplan') }, 'Terug naar het basisplan') : null,
      hasChanges(c) ? h('button', { class: 'btn small', onclick: () => shareLink(plan.title) }, 'Deel het gewijzigde plan') : null));
}

export function viewChange(root, plan, id, rerender) {
  const c = getChanges(), live = resolve(plan, c), a = assess(plan, live);
  const it = id && live.items.find((i) => i.id === id && !lock(i));
  const done = (msg) => { toast(msg); if (location.hash === '#/training/wijzig') rerender(); else location.hash = '#/training/wijzig'; };
  root.append(h('nav', { class: 'crumbs' }, h('a', { href: '#/training' }, plan.title), ' / ', it ? h('a', { href: '#/training/wijzig' }, 'Wijzigen') : 'Wijzigen', it ? ` / ${it.title}` : null));

  if (it) {
    const booked = h('input', { type: 'checkbox', checked: !!c.booked[it.id], onchange: (e) => {
      const b = { ...getChanges().booked }; if (e.target.checked) b[it.id] = true; else delete b[it.id];
      setChanges({ ...getChanges(), booked: b }); rerender();
    } });
    root.append(
      h('header', { class: 'page-head' }, h('p', { class: 'eyebrow' }, it.off ? 'Vervalt nu' : `${span(it)}, ${it.km} km`), h('h1', null, it.title)),
      it.def.tour && it.days.length > 1 ? h('p', null, h('label', { class: 'check' }, booked, 'De slaapplekken zijn al geboekt')) : null,
      it.own ? h('div', { class: 'cta' }, h('button', { class: 'btn', onclick: () => { setChanges({ ...c, add: c.add.filter((x) => x.id !== it.id) }); done('Verwijderd'); } }, 'Verwijder deze wandeling'))
        : h('section', null, h('h2', null, 'Mogelijke oplossingen'), h('p', { class: 'muted' }, 'De beste staat bovenaan. Je ziet per keuze wat het met je doelen doet.'), solutionList(plan, it, done)),
      it.kind === 'ev' ? null : manual(plan, it, done),
      it.changed ? h('p', null, h('button', { class: 'btn small', onclick: () => { const items = { ...c.items }; delete items[it.id]; setChanges({ ...c, items }); done('Hersteld'); } }, 'Zet terug zoals in het basisplan')) : null);
    return;
  }

  root.append(
    h('header', { class: 'page-head' }, h('h1', null, 'Het loopt anders'),
      h('p', { class: 'lead' }, 'Geef op wat er misgaat. De app rekent door welke oplossing je training het minst raakt.')),
    live.open.length ? h('section', null, h('h2', null, 'Kies een oplossing'), live.open.map((x) => {
      const b = x.hit || x.soft;
      return h('div', { class: 'card', style: { marginBottom: '14px' } }, h('h3', null, x.title),
        h('p', { class: 'muted' }, `${span(x)}, ${x.km} km. ${x.hit ? `Valt samen met: ${WHY[b.why].toLowerCase()}, ${short(b.from)} t/m ${short(b.to)}.` : `Valt vlak na ${b.why === 'ziek' ? 'je ziekte' : 'je blessure'}. Bouw rustig op.`}`),
        solutionList(plan, x, done));
    })) : periodForm(done),
    live.open.length ? null : c.blocks.length ? h('p', { class: 'checked' }, 'Alles in en na de opgegeven periode is opgelost. Gemiste hardloop- en krachttraining haal je niet in.') : null,
    h('section', null, h('h2', null, 'Lig je op koers?'), goalCards(a), a.warnings.map((x) => h('p', { class: 'warn-t' }, x))),
    changeList(plan, live, done),
    live.open.length ? h('details', { class: 'help' }, h('summary', null, 'Nog een periode opgeven'), periodForm(done)) : null,
    addForm(done),
    h('section', null, h('h2', null, 'Wijzig één wandeling'), h('ul', { class: 'edit-list' }, live.items.filter((x) => !lock(x) && !x.off && x.end >= todayISO()).map((x) =>
      h('li', null, h('span', null, `${short(x.start)}: ${x.title}, ${x.km} km`), h('a', { class: 'btn small', href: `#/training/wijzig/${x.id}` }, 'Wijzig'))))),
    h('details', { class: 'help' }, h('summary', null, 'Zo beoordeelt de app een oplossing'),
      h('ul', null,
        h('li', null, 'Voor de lange mars: op koers vanaf een langste dag van 40 km en 380 km vooraf. Te weinig onder 33 km of 300 km.'),
        h('li', null, 'Voor de vierdaagse mars: op koers vanaf 85 km in drie dagen op rij en 430 km vooraf. Te weinig onder 65 km of 340 km.'),
        h('li', null, 'Tochten vallen nooit in de schoolvakantie van je eigen regio en eindigen minstens twee weken voor de lange mars.'),
        h('li', null, 'Extra vrije dagen, een krappe herstelperiode en omboeken tellen als nadeel.'),
        h('li', null, 'Na ziekte of blessure rekent de app met evenveel rustige dagen als je uitviel, met een minimum van 3 en een maximum van 14.')),
      h('p', { class: 'muted small' }, 'Dit zijn vuistregels, geen medisch advies. Je wijzigingen staan alleen op dit apparaat, tot je het plan deelt.')));
}
