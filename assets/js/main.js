// Start van de app: data laden en het juiste scherm tonen op basis van de hash in de adresbalk.

import { h } from './util.js';
import { init } from './data.js';
import { viewRoute, viewSection, viewStages, viewWhen, viewSettings } from './views/route.js';
import { viewStage } from './views/stage.js';
import { viewTraining } from './views/training.js';
import { trainingKey } from './training.js';
import { viewTrips, viewTrip, viewImport } from './views/trips.js';

const app = document.getElementById('app');
let token = 0;

async function render(keepScroll) {
  const my = ++token;
  const y = window.scrollY;
  const [, name, arg, extra, code] = (location.hash || '#/').split('/');
  const root = h('div', { class: 'view' });
  // append negeert lege waarden, zodat schermen voorwaardelijke onderdelen kunnen meegeven
  root.append = (...kids) => Element.prototype.append.call(root, ...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));
  const rerender = () => render(true);
  let tab = 'route';
  app.replaceChildren(root);
  try {
    if (name === 'sectie') { await viewSection(root, arg, rerender); }
    else if (name === 'etappes') { tab = 'etappes'; viewStages(root); }
    else if (name === 'etappe') { tab = 'etappes'; await viewStage(root, arg, rerender); }
    else if (name === 'reizen') { tab = 'reizen'; viewTrips(root, rerender); }
    else if (name === 'import') { tab = 'reizen'; viewImport(root, arg); }
    else if (name === 'reis') { tab = 'reizen'; viewTrip(root, arg, rerender); }
    else if (name === 'training') { tab = 'training'; await viewTraining(root, arg, extra, code, rerender); }
    else if (name === 'wanneer') { tab = 'wanneer'; await viewWhen(root, rerender); }
    else if (name === 'instellingen') { tab = 'instellingen'; viewSettings(root, rerender); }
    else { viewRoute(root, rerender); }
  } catch (e) {
    console.error(e);
    root.append(h('p', { class: 'warn-t' }, 'Er ging iets mis bij het tonen van dit scherm: ' + e.message));
  }
  if (my !== token) return;
  // de tab Training verschijnt pas als dit apparaat de link met de sleutel heeft geopend
  document.querySelector('.tabs [data-tab=training]').hidden = !trainingKey();
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  const bar = document.querySelector('.tabs'), on = bar.querySelector('.on');
  if (on) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
}

init().then(() => {
  window.addEventListener('hashchange', () => render(false));
  render(false);
}).catch((e) => {
  console.error(e);
  app.replaceChildren(h('p', { class: 'warn-t' }, 'De routedata kon niet geladen worden. Ververs de pagina.'));
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
