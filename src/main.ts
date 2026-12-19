import './ui/styles.css';
import { App } from './game/app';

const app = new App(document.getElementById('game')!, document.getElementById('ui')!);
void app.start();
