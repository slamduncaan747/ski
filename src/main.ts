import './ui/styles.css';
import { App } from './game/app';

function fail(msg: string): void {
  const l = document.getElementById('loading');
  if (l) { l.classList.remove('hidden'); l.innerHTML = `<div style="max-width:80vw;text-align:center">${msg}</div>`; }
}

try {
  const app = new App(document.getElementById('game')!);
  app.boot().catch(e => { console.error(e); fail('Something went wrong loading the mountain. Try reloading the page.'); });
} catch (e) {
  console.error(e);
  fail('Alpine Apex needs WebGL. Try another browser or enable hardware acceleration.');
}
