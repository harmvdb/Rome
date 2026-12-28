// Test de rekenkern met een verzonnen plan: node scripts/test_training.mjs
import assert from 'node:assert/strict';
import { resolve, assess, solutions, applySolution, emptyChanges, cleanChanges, diff, hasChanges } from '../assets/js/training-plan.js';

const st = (id, km) => ({ id, km, from: 'A', to: 'B', stay: [{ n: 'Hotel' }], back: 'trein' });
const day = (id, start, km, more) => ({ id, start, days: [km], kind: 'day', title: id, sub: '', ...more });
const plan = {
  weeks: ['2030-03-25', 17], peak: 'mars', goalItem: 'doel', feast: [], hol: [['2030-04-27', '2030-05-05', 1, 'vakantie']],
  tours: [
    { id: 'een', variants: [{ id: 'vol', name: 'Een', stages: ['a', 'b', 'c'] }, { id: 'kort', name: 'Een kort', stages: ['a', 'b'], cut: { b: 20 } }], stages: [st('a', 26), st('b', 33), st('c', 28)] },
    { id: 'twee', variants: [{ id: 'vol', name: 'Twee', stages: ['d', 'e', 'f'] }, { id: 'kort', name: 'Twee kort', stages: ['d', 'e'] }, { id: 'lang', name: 'Twee lang', stages: ['d', 'e', 'f', 'g'] }], stages: [st('d', 36), st('e', 37), st('f', 33), st('g', 27)] },
    { id: 'week', pre: 1, post: 1, variants: [{ id: 'vol', name: 'Week', stages: ['h', 'i', 'j', 'k', 'l'] }], stages: [st('h', 25), st('i', 29), st('j', 19), st('k', 24), st('l', 22)] },
  ],
  items: [day('w0', '2030-03-26', 20), day('w00', '2030-03-30', 20), day('w1', '2030-04-06', 24), { id: 'een', start: '2030-04-18', kind: 'blok', title: 'Een', tour: 'een' }, { id: 'week', start: '2030-05-13', kind: 'trier', title: 'Week', tour: 'week' },
    day('lang', '2030-06-01', 43), { id: 'twee', start: '2030-06-13', kind: 'blok', title: 'Twee', tour: 'twee' }, day('w2', '2030-06-29', 15),
    { id: 'mars', start: '2030-07-06', days: [80, ''], kind: 'ev', title: 'Mars' }, { id: 'doel', start: '2030-07-23', days: [50, 50, 50, 50], kind: 'ev', title: 'Doel' }],
};
const T = '2030-04-01', none = emptyChanges(), block = (from, to, why = 'ziek') => ({ ...emptyChanges(), blocks: [{ id: 'b1', from, to, why }] });

// basis
let live = resolve(plan, none), a = assess(plan, live);
assert.deepEqual(a.goals.map((g) => g.level), ['ok', 'ok']);
assert.equal(live.open.length, 0); assert.equal(a.warnings.length, 0);
assert.equal(live.stages.length, 11); assert.equal(live.stages.find((s) => s.id === 'h').date, '2030-05-14');
assert.equal(live.stages.find((s) => s.id === 'c').stay, null); assert.ok(live.stages.find((s) => s.id === 'l').stay);

// ziek tijdens een tocht: elke oplossing is geldig en lost het conflict op
for (const [from, to, why] of [['2030-06-10', '2030-06-16', 'ziek'], ['2030-04-15', '2030-04-19', 'tijd'], ['2030-05-12', '2030-05-20', 'blessure'], ['2030-05-30', '2030-06-02', 'tijd'], ['2030-04-05', '2030-04-08', 'ziek']]) {
  const ch = block(from, to, why); live = resolve(plan, ch);
  assert.ok(live.open.length, `${from} raakt iets`);
  for (const it of live.open) {
    const list = solutions(plan, ch, it.id, T);
    assert.ok(list.some((s) => s.type === 'skip')); assert.ok(list.every((s, i) => !i || s.score <= list[i - 1].score));
    for (const s of list) {
      const next = applySolution(ch, s), l2 = resolve(plan, next), me = l2.items.find((i) => i.id === it.id);
      assert.ok(!l2.open.some((i) => i.id === it.id), `${it.id} ${s.title} laat conflict staan`);
      if (me.off) continue;
      assert.ok(me.start >= T); assert.ok(me.end < from || me.start > to);
      if (me.tour && me.days.length > 2) assert.ok(me.end < '2030-04-27' || me.start > '2030-05-05', 'niet in vakantie');
      if (me.big) assert.ok(diff(me.end, '2030-07-06') >= 14, 'rust voor de mars');
      for (const o of l2.active) if (o.id !== me.id && !o.hit) assert.ok(me.end < o.start || me.start > o.end, `${me.id} overlapt ${o.id}`);
    }
  }
}

// inkorten rekent met de ingekorte dag
let c = { ...emptyChanges(), items: { een: { variant: 'kort' } } };
assert.deepEqual(resolve(plan, c).items.find((i) => i.id === 'een').days, [26, 20]);

// alles overslaan maakt het doel zwakker
c = { ...emptyChanges(), items: { een: { off: true }, twee: { off: true }, week: { off: true }, lang: { off: true } } };
assert.deepEqual(assess(plan, resolve(plan, c)).goals.map((g) => g.level), ['zwak', 'zwak']);

// waarschuwing bij zelf verzetten
c = { ...emptyChanges(), items: { twee: { start: '2030-06-27' } } };
assert.ok(assess(plan, resolve(plan, c)).warnings.length > 0);

// link: rommel valt weg, geldige wijzigingen blijven
const back = cleanChanges(plan, JSON.parse(JSON.stringify({ blocks: [{ id: 'x', from: '2030-04-01', to: '2030-04-03', why: 'ziek' }, { from: 'a' }], items: { een: { start: '2030-04-11', variant: 'kort' }, w1: { days: ['<b>'] }, vreemd: { off: true } }, add: [{ id: 'y', start: '2030-04-02', days: [12], title: 'Rondje' }, {}] })));
assert.equal(back.blocks.length, 1); assert.equal(back.items.een.start, '2030-04-11'); assert.ok(!back.items.w1.days); assert.ok(!back.items.vreemd); assert.equal(back.add.length, 1);
assert.ok(hasChanges(back)); assert.deepEqual(cleanChanges(plan, null), emptyChanges());
console.log('Alle controles geslaagd');
