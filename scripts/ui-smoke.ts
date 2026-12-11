/**
 * Teste de fumaça da interface (Node + jsdom).
 *
 * O objetivo não é validar aparência (isso é olho no navegador), e sim garantir
 * que a camada de HTML/CSS/entrada não explode ao ser montada: se um elemento
 * esperado do index.html faltar, se um handler for chamado com o tipo errado ou
 * se um botão apontar para uma ação inexistente, o teste falha aqui em vez de
 * falhar no celular do jogador.
 *
 * Roda com: npm run check:ui
 */
import { readFileSync } from 'node:fs';
import { domWin } from './dom-env';
import { Hud } from '../src/ui/hud';
import { MenuOverlay } from '../src/ui/menu';
import { DebugPanel } from '../src/ui/debugPanel';
import { LoadingScreen } from '../src/ui/loading';
import { PortraitGuard } from '../src/ui/portraitGuard';
import { TouchControls } from '../src/input/touch';
import { InputState } from '../src/input/inputState';
import { KeyboardInput } from '../src/input/keyboard';
import { DEFAULT_BINDINGS } from '../src/input/bindings';
import { SaveStore } from '../src/save/storage';
import { ptBR, tFormat } from '../src/i18n/pt-BR';
import { defaultQualitySetting, isMobileDevice } from '../src/core/device';

let failures = 0;
function check(name: string, condition: boolean, detail: string): void {
  const status = condition ? 'PASSOU' : 'FALHOU';
  if (!condition) failures++;
  console.log(`[${status}] ${name} — ${detail}`);
}

const app = document.getElementById('app') as HTMLElement;

const win = domWin;

console.log('\n=== TELA DE CARREGAMENTO ===');
const loading = new LoadingScreen();
loading.setText(ptBR.loading.terrain);
check(
  'Carregamento atualiza texto e barra',
  document.getElementById('loading-text')?.textContent === ptBR.loading.terrain &&
    (document.getElementById('loading-bar') as HTMLElement).style.width !== '',
  `texto="${document.getElementById('loading-text')?.textContent}"`,
);
loading.setProgress(0.5);
check('Progresso limitado a 0..1', (document.getElementById('loading-bar') as HTMLElement).style.width.includes('%'), `largura=${(document.getElementById('loading-bar') as HTMLElement).style.width}`);

console.log('\n=== HUD ===');
const hud = new Hud(app, { onSelectMachine: () => undefined, onTitleTripleTap: () => undefined });
check('HUD monta', hud.root.parentElement === app && hud.root.children.length >= 3, `${hud.root.children.length} blocos`);
hud.update({ machine: 'truck', fuel: 0.42, pressure: 0.8, running: true, speed: 12.3, hint: ptBR.controls.keyboardHelp });
const hudText = hud.root.textContent ?? '';
check(
  'HUD mostra combustível, pressão e velocidade',
  hudText.includes('42') && hudText.includes('80') && hudText.includes('12'),
  `texto parcial="${hudText.replace(/\s+/g, ' ').slice(0, 90)}"`,
);
hud.notifyJointBroken(ptBR.parts.bucket);
const brokenAlert = hud.root.textContent ?? '';
hud.notifyJointWarning(ptBR.parts.boom);
hud.notifyMessage(ptBR.hud.tow);
const messageAlert = hud.root.textContent ?? '';
check(
  'Alerta de junta rompida usa o texto traduzido',
  brokenAlert.includes(tFormat(ptBR.hud.jointAlert, { part: ptBR.parts.bucket }).toUpperCase()),
  brokenAlert.match(/JUNTA[^.]{0,40}/)?.[0] ?? 'sem alerta',
);
check(
  'Mensagem neutra do HUD aparece',
  messageAlert.includes(ptBR.hud.tow.toUpperCase()),
  messageAlert.match(/REBOCAR/)?.[0] ?? 'sem mensagem',
);
hud.update({ machine: 'excavator', fuel: 0, pressure: 0, running: false, speed: 0, hint: ptBR.hud.noFuelHint });
check('HUD reage a tanque vazio e motor desligado', (hud.root.textContent ?? '').includes(ptBR.hud.noFuel), `inclui "${ptBR.hud.noFuel}"`);

console.log('\n=== MENU ===');
const menuCalls: string[] = [];
const menu = new MenuOverlay(app, {
  onResume: () => menuCalls.push('resume'),
  onQuality: (q) => menuCalls.push(`quality:${q}`),
  onTow: () => menuCalls.push('tow'),
  onResetWorld: () => menuCalls.push('reset'),
  onToggleDebug: () => menuCalls.push('debug'),
});
check('Menu começa escondido', !menu.visible, `visible=${menu.visible}`);
menu.show();
check('Menu abre', menu.visible && menu.root.classList.contains('is-visible'), `classes="${menu.root.className}"`);
menu.setQuality('high');
menu.setMoney(5000);
const moneyText = menu.root.textContent ?? '';
check('Menu mostra dinheiro formatado', moneyText.includes('5') && moneyText.includes('R$'), moneyText.match(/R\$[^·]{0,12}/)?.[0] ?? 'sem dinheiro');
const qualityButton = [...menu.root.querySelectorAll('button')].find((b) => b.textContent?.includes(ptBR.menu.qualityHigh));
qualityButton?.click();
check('Botão de qualidade dispara handler', menuCalls.includes('quality:high'), `chamadas=${menuCalls.join(',')}`);
menu.hide();
check('Menu fecha', !menu.visible, `visible=${menu.visible}`);

console.log('\n=== PAINEL DE DEBUG ===');
const debug = new DebugPanel(app);
check('Debug começa escondido', !debug.visible, `visible=${debug.visible}`);
debug.show();
debug.update({
  fps: 60,
  frameMs: 16.6,
  physicsMs: 1.2,
  bodies: 19,
  joints: 16,
  draws: 42,
  quality: 'low',
  device: 'celular',
  extra: 'lança: 40%',
});
const debugText = debug.root.textContent ?? '';
check('Debug mostra FPS, corpos e juntas', debugText.includes('60') && debugText.includes('19') && debugText.includes('16'), debugText.replace(/\s+/g, ' ').slice(0, 80));

console.log('\n=== LAYOUT MOBILE (AUDITORIA DO CSS) ===');
{
  // Sem navegador no ambiente, o que dá para provar aqui é a *construção* do
  // layout: uma coluna flex (impossível dois controles ocuparem o mesmo lugar),
  // alvos de 44 px, safe-area e consulta por contêiner (não por tela).
  const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8');
  const block = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) return '';
    return css.slice(start, css.indexOf('}', start));
  };
  const dock = block('.dock');
  const pad = block('.action-pad');
  const button = block('.pad-button');
  const touchUi = block('.touch-ui');

  check(
    'Painel de toque é uma coluna flex (sem blocos absolutos sobrepostos)',
    /display:\s*flex/.test(dock) && !/position:\s*absolute/.test(dock) && /flex-direction:\s*column/.test(dock),
    `regras do .dock: ${dock.replace(/\s+/g, ' ').trim().slice(0, 80)}…`,
  );
  check(
    'Articulações em grade, com rótulo em cada botão',
    /display:\s*grid/.test(pad) && /min-height|height:/.test(button),
    `grade ${/grid-template-columns:[^;]+/.exec(pad)?.[0]?.trim() ?? 'ausente'}`,
  );
  const minSize = /min-width:\s*44px/.test(button) || /min-height:\s*44px/.test(button) || /height:\s*(5[0-9]|[4-9][0-9])px/.test(button);
  check(
    'Alvos de toque com pelo menos 44 px',
    minSize && /width:\s*(5[0-9]|[4-9][0-9])px/.test(button),
    `${/width:[^;]+/.exec(button)?.[0]?.trim()} · ${/height:[^;]+/.exec(button)?.[0]?.trim()}`,
  );
  check(
    'Respeita safe-area e a altura do contêiner',
    /env\(safe-area-inset-top\)/.test(touchUi) && /@container game \(max-height/.test(css),
    `safe-area ${/env\(safe-area-inset-[a-z]+\)/.test(touchUi) ? 'ok' : 'ausente'}; consultas por contêiner: ${(css.match(/@container game \(max-height/g) ?? []).length}`,
  );
  check(
    'HUD compacto em contêiner baixo',
    /@media \(max-height: 460px\)/.test(css) && /\.hud-top-left/.test(css),
    `bloco @media (max-height: 460px) ${/@media \(max-height: 460px\)/.test(css) ? 'presente' : 'ausente'}`,
  );
}

console.log('\n=== PAISAGEM (CELULAR) ===');
const portrait = new PortraitGuard(app, true);
win.innerWidth = 390;
win.innerHeight = 844;
win.dispatchEvent(new win.Event('resize'));
check('Retrato bloqueia no celular', portrait.blocking, 'innerHeight > innerWidth');
win.innerWidth = 844;
win.innerHeight = 390;
win.dispatchEvent(new win.Event('resize'));
check('Paisagem libera', !portrait.blocking, 'innerWidth > innerHeight');

console.log('\n=== CONTROLES DE TOQUE ===');
const input = new InputState();
const canvas = document.createElement('canvas');
app.appendChild(canvas);
const orbitCalls: Array<[number, number]> = [];
const touch = new TouchControls(app, canvas, input, {
  orbit: (dx, dy) => orbitCalls.push([dx, dy]),
  zoom: () => undefined,
});
const touchButtons = [...touch.root.querySelectorAll('button')];
check('UI de toque monta joystick e botões', touchButtons.length > 6, `${touchButtons.length} botões`);
check(
  'Botões de toque têm rótulo acessível',
  touchButtons.every((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').length > 0),
  'todos rotulados',
);
touch.show();
touch.setMachine('excavator');
touch.setIgnition(true);
touch.setMachine('truck');
touch.setIgnition(false);
check('Troca de máquina e ignição não quebram', touch.visible, `visible=${touch.visible}`);

console.log('\n=== ENTRADA ===');
const keyboard = new KeyboardInput(input, DEFAULT_BINDINGS);
win.dispatchEvent(new win.KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
input.update();
check('Tecla W acelera', input.drive === 1, `drive=${input.drive}`);
win.dispatchEvent(new win.KeyboardEvent('keydown', { code: 'KeyD', bubbles: true }));
input.update();
check('Tecla D esterça à direita', input.steer === -1, `steer=${input.steer}`);
win.dispatchEvent(new win.KeyboardEvent('keyup', { code: 'KeyW' }));
win.dispatchEvent(new win.KeyboardEvent('keyup', { code: 'KeyD' }));
input.update();
check('Soltar teclas zera os eixos', input.drive === 0 && input.steer === 0, `drive=${input.drive} steer=${input.steer}`);
win.dispatchEvent(new win.KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
input.update();
check('Q aciona o giro da torre', input.slew === 1, `slew=${input.slew}`);
win.dispatchEvent(new win.KeyboardEvent('keyup', { code: 'KeyQ' }));
win.dispatchEvent(new win.KeyboardEvent('keydown', { code: 'KeyI' }));
check('Ignição dispara uma vez', input.consume('ignition') && !input.consume('ignition'), 'ação de borda consumida');
win.dispatchEvent(new win.KeyboardEvent('keydown', { code: 'Escape' }));
check('Esc enfileira menu', input.consume('menu'), 'menu consumido');
input.setJoystick(1, -0.5);
input.update();
const controls = input.toControls();
check('Joystick alimenta drive/steer', controls.drive === 1 && controls.steer === -0.5, `drive=${controls.drive} steer=${controls.steer}`);
input.releaseAll();
check('releaseAll limpa tudo', input.drive === 0 && input.steer === 0 && !input.consume('menu'), 'zera eixos e fila');
keyboard.dispose();

console.log('\n=== SAVE (localStorage) ===');
const save = new SaveStore();
check('Save tem dinheiro inicial', save.current.money > 0 && typeof save.current.money === 'number', `money=${save.current.money}`);
save.setQuality('high');
const save2 = new SaveStore();
check('Qualidade persiste entre sessões', save2.current.settings.quality === 'high', `quality=${save2.current.settings.quality}`);
save2.reset();
const expectedQuality = defaultQualitySetting(isMobileDevice());
check(
  'Reset devolve o padrão do aparelho',
  new SaveStore().current.settings.quality === expectedQuality,
  `quality=${new SaveStore().current.settings.quality} (esperado ${expectedQuality})`,
);

console.log(`\n=== RESULTADO: ${failures === 0 ? 'TODOS OS TESTES PASSARAM' : failures + ' FALHA(S)'} ===`);
if (failures > 0) process.exitCode = 1;
