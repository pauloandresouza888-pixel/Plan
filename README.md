# Obra Torta

Simulador de canteiro de obras em 3D para navegador, com física rígida de verdade
(Rapier) e pegada cartoon. Nesta primeira entrega o canteiro tem **duas máquinas
dirigíveis**: um caminhão basculante e uma escavadeira hidráulica. Todas as juntas
têm limite de força: se você abusar, a peça **arrebenta e cai**.

- Motor diesel com ignição, combustível e pressão hidráulica;
- suspensão com mola/amortecedor nas quatro rodas do caminhão;
- caçamba basculante motorizada e lança/braço/caçamba com giro da torre;
- terreno ondulado gerado por semente e rochas para empilhar e bater;
- controles de toque (celular) e teclado/mouse (desktop);
- todo o texto em português do Brasil, em um único arquivo.

> Escopo desta rodada: **Etapas 0 e 1** (ver `docs/SPEC.md`). Terra escavável,
> partículas, contratos, catálogo, reputação, engrenagens e multiplayer estão
> fora desta entrega e descritos em `docs/ROADMAP.md`.

## Requisitos

- Node.js 20 ou superior (testado com Node 22);
- navegador moderno com WebAssembly e WebGL2 (Chrome/Edge/Firefox/Safari atuais).

## Instalar e rodar

```bash
npm install
npm run dev
```

O Vite sobe em `http://localhost:5173`. Para jogar no computador é isso: abra o
endereço, clique na tela uma vez (o navegador só entrega teclado depois de um
primeiro clique) e comece pela ignição (`I`).

### No celular, pela mesma rede Wi-Fi

O servidor já está configurado para escutar em todas as interfaces
(`server.host = true` no `vite.config.ts`), então basta:

```bash
npm run dev -- --host
```

O terminal mostra duas linhas, por exemplo:

```
➜  Local:   http://localhost:5173/
➜  Network: http://192.168.0.23:5173/
```

1. Deixe o computador e o celular na **mesma rede Wi-Fi**;
2. abra no celular o endereço de **Network** (o `192.168.x.x:5173`);
3. gire o aparelho para **paisagem** — em pé o jogo mostra o aviso
   “Gire o celular para jogar” e congela a entrada.

Se o endereço de rede não abrir, quase sempre é o firewall do computador
bloqueando a porta 5173 (ou uma rede de convidados que isola os dispositivos).

> Já na versão publicada (HTTPS), o link de preview do Arena também funciona: o
> `vite.config.ts` libera os domínios `*.e2b.app` em `server.allowedHosts`.

## Escavar terra (Etapa 2)

1. Ligue o motor com `I` e troque para a escavadeira com `Tab` (ou o botão
   **Trocar** no HUD do celular).
2. Desça a concha até encostar no chão (lança `R`/`F` e braço `T`/`G`) e feche a
   caçamba com `Y`: a terra vira grãos e torrões dentro da concha, a 0,5 m³/s.
   Escavar exige comando — concha parada não come o chão.
3. Levante, gire com `Q`/`E` e abra a caçamba com `Y`/`H` para despejar. O monte
   fica no chão e assenta (vira voxel) depois de 1,5 s parado.
4. Escavar de novo no mesmo lugar funciona: a terra assentada volta a ser
   partícula.

Atalhos úteis: `F3`/`` ` `` (desktop) ou **toque triplo no título** (celular) abre
o painel de debug, que mostra partículas ativas/orçamento, torrões, chunks
refeitos no quadro, conversões, ms de física e FPS.

## Build de produção

```bash
npm run build     # gera dist/ (HTML + JS + CSS, sem dependências externas)
npm run preview   # serve dist/ em http://localhost:4173 para conferir
```

`dist/` é estático e autocontido (o WASM do Rapier vem embutido no bundle).

- **Netlify:** *Add new site → Import from Git*, comando `npm run build`,
  diretório de publicação `dist`.
- **Vercel:** *Add New Project*, *Framework preset* = Vite, e o resto é
  automático (`npm run build`, saída `dist`).

## Rodar como app no iPhone (sem App Store)

O jogo é um **PWA**: dá para instalar o ícone na tela inicial do iPhone e abrir em
tela cheia, em paisagem, sem barra de endereço — e depois do primeiro
carregamento ele abre sem internet. Não precisa de Mac, Xcode, conta de
desenvolvedor nem App Store.

O link público é publicado pelo GitHub Pages a cada push (workflow
`.github/workflows/pages.yml`): **https://pauloandresouza888-pixel.github.io/Plan/**
— esse endereço não expira junto com a sessão, então é o que vale para instalar no
celular.

No repositório, o Pages precisa estar em **Settings → Pages → Source: GitHub
Actions** (e não "Deploy from a branch", que publicaria o código-fonte, não o
jogo). Com isso o commit vai para o ar em ~30 s; `index.html`,
`manifest.webmanifest` e `sw.js` são regravados pelo job "Publicar".

Para rodar localmente (Safari exige HTTPS para instalar; em `localhost` o iPhone
não alcança):

   ```bash
   npm install
   npm run build
   npm run preview -- --host 0.0.0.0 --port 4173
   ```

2. **No iPhone, abra o link no Safari** (não no Instagram/WhatsApp: o navegador
   embutido deles não instala).
3. Toque em **Compartilhar** (quadrado com seta) → **Adicionar à Tela de
   Início** → **Adicionar**.
4. Abra pelo ícone **Obra Torta**. Ele entra em tela cheia; gire o celular para
   paisagem (em retrato aparece "Gire o celular para jogar").

O que está no app: `manifest.webmanifest` (nome, ícones 180/192/512 e versão
*maskable*, tela cheia, paisagem, cores), meta tags do iOS
(`apple-mobile-web-app-*`, `apple-touch-icon`) e um service worker (`public/sw.js`)
que guarda o jogo em cache para abrir offline. Os ícones são desenhados por
código (`python3 scripts/make-icons.py`), sem imagem de terceiros.

Limites honestos do PWA no iOS:

- o iOS pode **encerrar** o app quando você troca de aplicativo (o jogo não salva
  o canteiro, só as preferências: volta um canteiro novo);
- não há áudio ainda (nada implementado), então não há o que comparar;
- para app nativo de verdade (App Store/TestFlight) seria preciso Mac + Xcode +
  conta Apple: fora do que este projeto entrega.

## Controles

### Teclado e mouse (desktop)

| Ação | Tecla |
| --- | --- |
| Acelerar / ré | `W` `S` (ou `↑` `↓`) |
| Esterçar | `A` `D` (ou `←` `→`) |
| Freio de serviço | `Espaço` |
| Lança (sobe/desce) | `R` / `F` |
| Braço (dobra/estica) | `T` / `G` |
| Caçamba (enche/despeja) | `Y` / `H` |
| Giro da torre | `Q` / `E` |
| Basculante (sobe/desce) | `V` / `B` |
| Ignição | `I` |
| Rebocar / consertar máquina ativa | `X` |
| Seguir máquina (liga/desliga) | `C` |
| Visão de cabine | `Z` |
| Trocar de máquina (caminhão ↔ escavadeira) | `Tab` |
| Menu | `Esc` |
| Painel de debug | `F3` ou `` ` `` |
| Órbita da câmera | arrastar com o mouse |
| Zoom | roda do mouse |

As teclas ficam em `src/input/bindings.ts` e já são gravadas no save; a tela de
remapeamento é a próxima rodada (ver `docs/ROADMAP.md`).

### Toque (celular, paisagem)

- **joystick virtual à esquerda**: acelerar/ré e esterço;
- **painel à direita**: lança, braço, caçamba e giro (escavadeira) ou subir/descer
  a caçamba (caminhão) — botões grandes, alvo mínimo de 44 px;
- **botões de sistema**: ignição, rebocar, menu e **Trocar** (sempre visível);
- **toque triplo no título** abre/fecha o painel de debug;
- **arrastar a cena** gira a câmera; **pinça de dois dedos** dá zoom;
- **“Seguir máquina”** e **“Visão de cabine”** ficam no canto superior da tela.

## Estrutura do projeto

```
src/
  core/      rng, detecção de celular/qualidade, laço fixo, eventos, estado do jogo
  physics/   mundo Rapier, grupos de colisão, monitor de esforço/ruptura de juntas
  render/    renderizador, céu/nuvens, câmera orbital, formas básicas, paleta
  world/     terreno com semente, rochas, terra escavável (voxels, chunks, partículas)
  config/    terra.ts: todos os números da terra escavável num lugar
  machines/  base comum, caminhão, escavadeira, motor diesel, pistões visuais
  input/     mapa de teclas, teclado, controles de toque
  ui/        HUD, menu, painel de debug, tela de carregamento, aviso de paisagem
  save/      localStorage (qualidade, teclas, dinheiro inicial)
  i18n/      todo o texto do jogo (pt-BR)
public/
  manifest.webmanifest, sw.js, icon-*.png  app instalável (PWA) e ícones
scripts/
  physics-check.ts   bancada de física em Node (simula o mundo de verdade)
  world-smoke.ts     terreno/colisor/rochas/céu/câmera sem WebGL
  ui-smoke.ts        teste de fumaça da interface em jsdom
  i18n-check.ts      confere se todo texto usado existe em pt-BR.ts
  earth-check.ts     bancada da terra (9 testes obrigatórios da Etapa 2 + máquina real)
  operacao-check.ts  operação com o jogo inteiro: joystick, ciclos, pistões, multitouch
  make-icons.py      desenha os ícones do app (Python puro, sem editor de imagem)
  dom-env.ts         ambiente de navegador mínimo para os testes de interface
docs/
  SPEC.md    especificação completa
  ROADMAP.md etapas 3 a 5 e itens adiados
  TESTES.md  checklist de testes e como rodar a bancada
```

O estado do jogo (`core/gameState.ts`) não conhece Three.js: a renderização
apenas copia a transformação dos corpos do Rapier para as malhas. Isso é o que
mantém a porta aberta para rede/multiplayer mais adiante.

## Verificações automáticas (sem navegador)

Seis bancadas rodam em Node, sem abrir o jogo:

```bash
npm run check            # roda todas em sequência (139 verificações)
npm run check:physics    # 24 verificações de física (simulação real a 60 Hz)
npm run check:world      # 25 verificações de terreno, rochas, céu e câmera
npm run check:ui         # 35 verificações de interface/entrada/save (jsdom)
npm run check:earth      # 29 verificações de terra escavável (voxels/partículas/máquina)
npm run check:operacao   # 26 verificações de operação com o jogo inteiro
npm run check:i18n       # 82 referências de texto conferidas contra pt-BR.ts
```

`check:operacao` é a bancada da correção da Etapa 2: monta o mundo real do jogo,
entra pelo **joystick e pelos botões de toque** (não por comandos sintéticos) e
mede frente/ré/curva/giro no lugar, soltura dos comandos, giro da torre sem
mudar a direção das esteiras, concha que encosta/corta/recua/levanta, cinco
ciclos escavar → levantar → despejar sem romper junta, coerência dos pistões
(inclusive depois de uma ruptura) e multitouch com a câmera não capturando os
toques dos controles.

A bancada de física monta o **mesmo** mundo do jogo (mesmas classes, mesmo
terreno, mesmo monitor de juntas), roda o simulador e mede: assentamento,
aceleração, frenagem, esterço, basculante, giro da torre, lança/braço/caçamba,
combustível, pressão hidráulica, esforço das juntas, ruptura por impacto e
estabilidade numérica. Sai com código 1 se algo falhar (dá para usar em CI).

Resultados da última execução, com os números medidos, estão em
`docs/TESTES.md` — junto com o checklist manual de desktop e de celular e a
explicação de como a força das juntas é estimada.

## Limitações conhecidas

- **Não houve teste em aparelho real nem em navegador.** O que foi executado
  está listado em `docs/TESTES.md`; desempenho e toque em celular são
  estimativas, não medições. O layout de toque foi verificado por auditoria do
  CSS + jsdom (estrutura, alvos de 44 px, uma coluna flex, safe-area e consultas
  por contêiner), mas **não** foi visto em 844×390 nem em 740×360 de verdade —
  não há navegador no ambiente.
- O bundle tem ~4,9 MB (1,8 MB gzip) porque o WASM do Rapier vai embutido num
  único arquivo — é o primeiro carregamento, depois fica em cache.
- A força de reação das juntas é **estimada** (o Rapier 0.21 não expõe esse
  valor); a fórmula e o erro esperado estão documentados em `docs/TESTES.md`.
- A terra escavável é simulada com corpos rígidos de verdade: **600 partículas**
  (preset baixa) custam ~4,3 ms de física por quadro aqui e não cabem num celular
  a 60 Hz. O jogo reduz o orçamento sozinho quando o FPS cai (até 150) e o painel
  de debug mostra o número real. Em celular, use a qualidade baixa.
- A caçamba do caminhão ainda **não** recebe terra; a terra despejada fica no
  chão como monte. Ver `docs/ROADMAP.md`.
- A câmera de cabine é um ponto de vista fixo no assento, sem interiores
  modelados.

## Licenças

Código do projeto sob MIT. Dependências: Three.js (MIT), Rapier
(Apache-2.0), Vite (MIT). Nenhum nome, arte, nível ou texto foi copiado de outro
jogo; formas são primitivas desenhadas em código e a identidade visual é própria.
