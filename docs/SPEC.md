# Obra Torta — especificação

Documento de referência do jogo: o que ele é, como está montado, quais números de
física foram escolhidos e onde ficam os limites desta entrega. O que já está no
código vem marcado como **[nesta rodada]**; o que é visão de futuro vem marcado
como **[etapa 2+]** e está detalhado em `docs/ROADMAP.md`.

---

## 1. Visão

**Obra Torta** é um simulador de canteiro de obras em 3D para navegador, com
física rígida realista o suficiente para ser divertida: máquinas pesadas,
terreno irregular, rochas, juntas que aguentam até certo ponto — e a partir daí
arrebentam. A estética é cartoon (cores vivas, formas arredondadas, sombra suave,
céu azul com nuvens simples), mas o comportamento é de simulador: nada de
truques de animação escondendo a física.

Identidade própria: nome, paleta, textos, sons (futuros) e níveis são originais.
Nenhum nome, arte, nível ou texto foi copiado de outro jogo.

Referências de gênero declaradas apenas como inspiração de mecânica: simuladores
de máquina pesada e jogos de "construção com física" (ponte, empilhamento,
demolição). Nada de assets ou conteúdo derivado.

## 2. Escopo desta rodada (Etapas 0 e 1)

### Etapa 0 — base técnica

- [x] Projeto TypeScript + Vite com build de produção (`npm run build`);
- [x] Cena 3D (Three.js) com céu, nuvens, terreno e câmera orbital;
- [x] Tela de carregamento com barra, textos e erro amigável se WebGL faltar;
- [x] Detecção de celular e presets de qualidade (celular começa em baixa);
- [x] Aviso de paisagem obrigatória (“Gire o celular para jogar”);
- [x] Título do jogo na tela e painel de debug (FPS, passo de física, corpos).

### Etapa 1 — máquinas e física

- [x] Caminhão: chassi, 4 rodas com suspensão mola/amortecedor, motor nas rodas
      traseiras, esterço nas dianteiras, caçamba basculante com dobradiça
      motorizada;
- [x] Escavadeira: base/esteiras, torre com giro vertical (revolute), lança,
      braço e caçamba em cadeia motorizada por velocidade-alvo e força máxima,
      com pistões desenhados;
- [x] Motor diesel: ignição, consumo por uso, pressão hidráulica que cai com
      motor desligado ou tanque vazio;
- [x] Juntas com limite de força, aviso antes de romper e peça que se solta;
- [x] Terreno ondulado por semente + rochas para empilhar e bater;
- [x] Controles completos de toque e de teclado/mouse;
- [x] HUD mínimo: combustível, pressão hidráulica, alerta de junta, velocidade,
      estado do motor e troca de máquina;
- [x] Câmera orbital com zoom, seguir máquina e visão de cabine;
- [x] Save em `localStorage` (qualidade, teclas, dinheiro inicial).

### Fora desta rodada (declarado, não "esquecido")

Escavação de terra (partículas/voxels), partículas de poeira/fagulha, contratos,
catálogo de máquinas, reputação, engrenagens/correias/correntes, pá carregadeira,
multiplayer, áudio, tela de remapeamento de teclas, tutorial e enciclopédia.
Ver `docs/ROADMAP.md` com a etapa de cada item.

## 3. Requisitos técnicos

| Item | Decisão |
| --- | --- |
| Linguagem | TypeScript estrito (`strict: true`), alvo ES2020 |
| Bundler | Vite 8 (rolldown) |
| Renderização | Three.js (WebGL2), sem pós-processamento |
| Física | `@dimforge/rapier3d-compat` 0.21 (WASM embutido no bundle) |
| Interface | HTML/CSS puro sobre o canvas, sem framework |
| Texto | todo em `src/i18n/pt-BR.ts` |
| Licenças | Three.js (MIT), Rapier (Apache-2.0), Vite (MIT) |
| Arte | só primitivas desenhadas em código (caixa, cilindro, esfera, plano) |
| Mobile | Android Chrome e iPhone Safari atuais, **paisagem obrigatória** |
| Desktop | Chrome/Edge/Firefox/Safari atuais, teclado + mouse |

## 4. Arquitetura

```
src/core      rng.ts, device.ts, loop.ts, events.ts, gameState.ts
src/physics   physics.ts, collisionGroups.ts, jointMonitor.ts
src/render    renderer.ts, sky.ts, cameraRig.ts, shapes.ts, palette.ts
src/world     terrain.ts, rocks.ts
src/machines  machine.ts, truck.ts, excavator.ts, dieselEngine.ts, piston.ts
src/input     bindings.ts, inputState.ts, keyboard.ts, touch.ts
src/ui        hud.ts, menu.ts, debugPanel.ts, loading.ts, portraitGuard.ts, styles.css
src/save      storage.ts
src/i18n      pt-BR.ts
scripts       physics-check.ts, world-smoke.ts, ui-smoke.ts, i18n-check.ts, dom-env.ts
```

Regras de dependência:

- `core` não importa nada de `render`, `world`, `machines`, `ui`;
- `machines` conhece `physics`, `render/shapes`, `render/palette` e `world/terrain`
  (para achar a altura do chão no nascimento), mas não conhece `ui`;
- `ui` lê estado e eventos, nunca move corpos;
- `main.ts` é o único que amarra tudo (e é onde vive a ordem de inicialização).

### Separação estado × renderização

`core/gameState.ts` guarda dinheiro, semente, máquina ativa, estado do motor
(combustível, pressão, ignição) e juntas rompidas. Nada ali importa Three.js, e
existe um `toSnapshot()` serializável — é a porta para rede/multiplayer no
futuro. A cena apenas copia transformações dos corpos do Rapier para as malhas em
`syncVisuals()`.

### Laço principal

- passo de física **fixo** de 1/60 s, com acumulador (`core/loop.ts`);
- a renderização acontece uma vez por quadro e usa interpolação apenas visual
  (posições aplicadas direto dos corpos, sem interpolar estado de jogo);
- número de subpassos por quadro limitado pelo preset (3 em baixa, 5 em média/alta)
  para o jogo não entrar em espiral de morte se um quadro atrasar;
- **não existe pausa**: com o menu aberto o mundo continua simulado (as entradas
  viram neutras), como pedido na especificação.

## 5. Física

### Mundo

- gravidade `(0, -9.81, 0)`, `world.timestep = 1/60`;
- CCD ligado nos corpos das máquinas (evita atravessar o chão em impacto);
- grupos de colisão por bits: `world = 1`, `truck = 2`, `excavator = 4`; peças da
  mesma máquina não colidem entre si (senão as juntas brigam com o contato);
- `setContactsEnabled(false)` em toda junta entre corpos vizinhos.

### Terreno

- 64 m de lado, `cells` conforme qualidade (32/48/64 → 1 a 2 m de resolução);
- altura analítica = soma de senos com quatro fases sorteadas pela semente, com
  `smoothstep` para deixar o centro do canteiro plano (raio 9 m plano, ondulação
  crescendo até 22 m);
- a **mesma** função alimenta a malha visual e o heightfield do Rapier, então o
  que se vê é exatamente o que se pisa;
- colisor extra de meia-extensão 600 m (na bancada) para nada cair no vazio.

### Rochas

- caixas arredondadas (`RoundedBoxGeometry`) com massa alta, corpos dinâmicos
  comuns, sem juntas; usadas para empilhar, pesar e amassar;
- quantidade por preset: 8 / 12 / 16;
- material e geometria próprios por pedra quando o tamanho muda, descartados em
  `dispose()` (reinício do canteiro e troca de qualidade).

### Motor diesel (`machines/dieselEngine.ts`)

| Constante | Valor |
| --- | --- |
| Tanque | 120 L (representado como 0..1 no estado) |
| Consumo em marcha lenta | 0,02 L/s |
| Consumo sob carga total | 0,09 L/s |
| Subida de pressão hidráulica | 0,9 /s |
| Queda de pressão (motor off) | 1,6 /s |
| Fator de potência | `0,14 + 0,86 · pressão` |

Regras: a ignição só pega com combustível; sem combustível o motor morre e a
pressão cai a zero; com a pressão baixa (motor recém-ligado ou morrendo) os
motores das juntas ficam fracos — é isso que faz a máquina "responder devagar"
logo depois da partida. A carga do motor vem do uso: dirigir, esterçar, subir
caçamba, girar torre, mover lança/braço/caçamba.

### Juntas e limite de força

Tipos usados: `revolute` (dobradiças, giro da torre, cubo das rodas,
esterço), `prismatic` (suspensão). Motores:

- rodas: motor de velocidade + força máxima (tração traseira, frenagem);
- esterço e basculante: motor de velocidade com força máxima;
- suspensão: **motor de posição** (mola/amortecedor de verdade:
  rigidez 52 000 N/m, amortecimento 5 200 N·s/m) dentro de curso −0,16 m a
  +0,26 m — nunca força aplicada à mão;
- lança, braço, caçamba e giro: motor de velocidade alvo com força máxima
  proporcional à potência disponível.

**Como o limite é medido (aproximação documentada).** O Rapier 0.21 não expõe a
força de reação de uma junta, então `physics/jointMonitor.ts` estima a cada passo:

```
F ≈ m_sub · |a_peça − g|  +  Σ|impulso de contato| / dt
```

- `m_sub` = massa da peça + tudo pendurado nela (subárvore), calculada na montagem;
- `a_peça` = Δv/dt do corpo da peça entre dois passos;
- a parcela de contato soma os impulsos do solver nos colisores da peça.

A estimativa acerta o caso "pendurado" (tende ao peso da subárvore), o caso
"queda livre" (tende a zero) e o caso "pancada" (dispara), mas **erra para mais**
quando a peça está apoiada (peso e reação do contato contados duas vezes) e não
enxerga torque puro. Por isso os limites foram calibrados com 6 a 10× de folga
sobre a carga estática medida — detalhes e números em `docs/TESTES.md`.

Quando um vínculo estoura, **toda a junta é removida** e a peça fica livre
(cai, rola, pode ser empurrada). Vínculos que dividem o mesmo grupo de ruptura
soltam juntos para não sobrar peça pendurada por um parafuso. O HUD avisa em 75 %
do limite, uma vez por episódio, e mostra “Junta rompida: peça” ao romper.

## 6. Máquinas

### Caminhão basculante (12 corpos)

| Peça | Colisor | Massa |
| --- | --- | --- |
| Chassi | caixa 1 × 0,35 × 2,3 m | 250 kg |
| Roda (×4) | **esfera** r = 0,55 m (malha cilíndrica) | 80 kg |
| Cubo (×4) | caixa 0,28 m | 60 kg |
| Munhão dianteiro (×2) | caixa 0,2 m | 30 kg |
| Caçamba | caixa 1,05 × 0,3 × 1,7 m | ~150 kg |

- rodas em x = ±1,0, dianteiras em z = −1,5, traseiras em z = +1,55;
- chassi nasce a 1,15 m, assentando em ~1,06 m;
- tração: motor de velocidade nas rodas traseiras (força 6 500 N, ~26 rad/s);
- freio de serviço: 9 000 N nas quatro rodas;
- dianteiras rolam livre (40 N) e **freiam junto** quando o acelerador está solto
  (55 % da força de freio) — sem isso o caminhão deslizava no descanso;
- esterço: ±0,5 rad (~29°), força 9 000 N;
- caçamba: dobradiça em X, curso −0,02 a 1,20 rad, força 22 000, velocidade
  ±0,55 rad/s, amortecimento do motor 60 000.

**Rodas com colisor esférico — decisão de projeto.** Um cilindro deitado usado
como colisor gera impulso tangencial espúrio nos pontos de contato e o caminhão
**parado andava sozinho** ~0,024 m/s (0,24 m em 10 s). Foi reproduzido em bancada
isolada, e CCD, amortecimento, atrito e heightfield não resolviam; esfera resolve
(desvio medido: 0,000 m). A malha continua cilíndrica — a diferença não é visível
e o ganho de estabilidade é grande.

### Escavadeira hidráulica (5 corpos)

| Peça | Colisor | Massa |
| --- | --- | --- |
| Base/esteiras | caixa 2,8 × 0,9 × 3,8 m | ~5 700 kg |
| Torre | caixa 2,5 × 0,7 × 3,0 m | 1 463 kg (com o que pende dela) |
| Lança | caixa 0,56 × 0,64 × 3,2 m | 414 kg |
| Braço | caixa 0,48 × 0,52 × 2,6 m | 276 kg |
| Caçamba | caixa 1,1 × 1,0 × 0,9 m | 198 kg |

| Junta | Curso | Força máx. | Velocidade | Limite de ruptura |
| --- | --- | --- | --- | --- |
| Giro da torre (Y) | livre | 60 000 N·m | 1,25 rad/s | 220 kN |
| Lança (X) | −0,02 a 1,25 rad | 30 000 N·m | 0,85 rad/s | 160 kN |
| Braço (X) | −1,55 a 0,60 rad | 22 000 N·m | 1,05 rad/s | 120 kN |
| Caçamba (X) | −1,80 a 0,50 rad | 15 000 N·m | 1,25 rad/s | 110 kN |

Duas decisões que vieram de teste:

1. **Motores precisam de amortecimento alto** (60 000 a 200 000). Com valores
   baixos tipo 50, o motor de velocidade não segura o peso: a lança despencava
   até o limite em vez de ficar parada.
2. **A caçamba não pode encostar no chão na pose de descanso.** Com o braço todo
   dobrado (limite −2,4 rad) a caçamba raspava no terreno, o atrito travava a
   torre e o giro simplesmente não acontecia. O limite do braço foi para −1,55 rad
   e a caçamba de descanso fica ~0,6 m acima do chão.

## 7. Controles

### Teclado/mouse

`W`/`S` (ou `↑`/`↓`) acelerar/ré · `A`/`D` (ou `←`/`→`) esterço · `Espaço`
freio · `R`/`F` lança · `T`/`G` braço · `Y`/`H` caçamba · `Q`/`E` giro ·
`V`/`B` basculante · `I` ignição · `X` rebocar/consertar · `C` seguir ·
`Z` cabine · `Esc` menu · `F3`/`` ` `` debug · arrastar = órbita · roda = zoom.

Todas as ações passam por `src/input/bindings.ts` (`ActionId` → lista de
`KeyboardEvent.code`), já serializável no save. `normalizeBindings()` completa
teclas faltantes para um save antigo nunca quebrar o jogo.

> Nota de projeto: a especificação citou a tecla `D` para o painel de debug, mas
> `D` é "virar à direita" no WASD. O debug ficou em `F3`/`` ` `` (e no toque
> triplo do título); como o mapa é remapeável, a decisão não fecha nenhuma porta.

### Toque

- joystick virtual à esquerda (acelerar/ré + esterço), com zona morta;
- painel à direita com botões de 44 px+ para lança, braço, caçamba, giro (e
  basculante no caminhão);
- botões de sistema: ignição, rebocar, menu; troca de máquina no HUD;
- arrastar o fundo gira a câmera; pinça de dois dedos dá zoom;
- botões “Seguir máquina” e “Visão de cabine”;
- multi-toque real: dá para acelerar com o joystick e mover a lança ao mesmo tempo.

## 8. Câmera

- órbita em torno da máquina ativa (arrastar/mouse), zoom por roda ou pinça;
- **seguir máquina**: mantém a máquina no centro conforme ela anda; qualquer
  arrasto cancela o modo;
- **visão de cabine**: posição fixa no assento da máquina ativa (sem interiores
  modelados — é um ponto de vista, não um cockpit);
- nunca atravessa o chão: a altura mínima da câmera é limitada acima do terreno.

## 9. Interface

- **HUD**: combustível e pressão hidráulica em barras, estado do motor
  (ligado/desligado/sem combustível), velocidade em km/h, alerta de junta
  (aviso e ruptura), dica contextual (teclado ou toque), troca de máquina;
- **menu** (`Esc`): continuar, qualidade gráfica (automática/baixa/média/alta),
  rebocar máquina ativa, reiniciar canteiro, painel de debug, dinheiro, aviso de
  que o mundo continua rodando;
- **carregamento**: barra com etapas reais (`WASM → cena → terreno → máquinas`);
- **paisagem**: overlay com “Gire o celular para jogar” que bloqueia a entrada
  (mas não o carregamento);
- **debug** (`F3`, `` ` `` ou toque triplo no título): FPS, ms de quadro, ms de
  física, corpos, juntas, draws, qualidade, aparelho e resumo das juntas.

## 10. Desempenho

| Preset | pixelRatio | sombra | nuvens | rochas | células do terreno | antialias | subpassos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| baixa (celular) | 1,5 | 512 | 6 | 8 | 32 | não | 3 |
| média (desktop) | 2 | 1024 | 10 | 12 | 48 | sim | 5 |
| alta | 2 | 2048 | 14 | 16 | 64 | sim | 5 |

Regras de desempenho aplicadas: nada de alocar `Vector3`/`Matrix4` dentro de
`update`/`syncVisuals` (vetores reaproveitados nos campos das classes), física em
passo fixo desacoplada do render, sombra só do sol, sem pós-processamento, sem
`MeshStandardMaterial` (só `MeshLambertMaterial`, mais barato).

## 11. i18n

Todo texto visível vem de `src/i18n/pt-BR.ts` (`ptBR`), com `tFormat(template, vars)`
para interpolação (`{part}`, `{value}`, `{key}`). Nenhuma string solta em
componentes de UI. O arquivo é a única coisa a trocar para outro idioma.

## 12. Save

`localStorage`, chave `obra-torta.save.v1`:

```json
{ "version": 1, "money": 5000,
  "settings": { "quality": "auto|low|medium|high", "bindings": { "...": ["KeyW"] }, "debug": false } }
```

Grava só ajustes e dinheiro inicial. O estado do canteiro **não** é salvo: nesta
etapa reiniciar a página devolve um canteiro novo (de propósito). Leitura
defensiva: JSON inválido, chave faltando ou storage bloqueado (modo privado)
caem no padrão sem quebrar o jogo.

## 13. Fundação para contratos e mapas (visão, não implementado)

A base já preparada: `core/rng.ts` com semente determinística (mesmo canteiro),
terreno com tamanho/ondulação por semente, `GameState` serializável e dinheiro no
save. Em cima disso a Etapa 3 constrói contratos (modelos de serviço com sucesso
obrigatório + bônus de tempo + multa por dano), catálogo, reputação e progressão.
Ver `docs/ROADMAP.md`.

## 14. Critérios de aceite desta rodada

| Critério | Situação |
| --- | --- |
| `npm run build` sem erro de TypeScript | ✅ |
| Verificações automáticas (`npm run check`) | ✅ 78 verificações: 23 física + 25 mundo + 30 interface |
| Caminhão assenta, anda, freia, esterça, bascula | ✅ (bancada de física) |
| Escavadeira gira torre, lança, braço, caçamba | ✅ (bancada de física) |
| Ignição consome combustível e cai a pressão | ✅ (bancada de física) |
| Junta rompe acima do limite e peça cai | ✅ (bancada: queda de 8 m rompe 9 vínculos) |
| Terreno com ondulação por semente | ✅ |
| Controles de teclado e de toque implementados | ✅ (código) / ⚠️ não testado em aparelho real |
| Aviso de paisagem no celular | ✅ (código) / ⚠️ não testado em aparelho real |
| Textos só em pt-BR e num arquivo | ✅ |
| Sem TODO vazio nem stub sem explicação | ✅ (adiamentos em `docs/ROADMAP.md`) |
| README, SPEC, ROADMAP e TESTES | ✅ |

A coluna ⚠️ é honesta: só foi executado o que está descrito em
`docs/TESTES.md` — build, servidor de desenvolvimento e a bancada de física em
Node. Nada foi rodado em celular de verdade.
