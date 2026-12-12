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

## 2. Escopo (Etapas 0, 1 e 2)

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

### Etapa 2 — terra escavável

- [x] Grade de voxels de 0,25 m como fonte da verdade do chão (40 × 40 m, 8 m de
      profundidade), preenchida pela mesma função de altura da Etapa 1 e
      recortada nas bordas do mapa;
- [x] Cada chunk (16³) com malha visual e colisor trimesh próprios, refeitos só
      quando sujam (limite por quadro no preset);
- [x] Concha aberta escava os voxels que estão **dentro** do volume interno dela,
      com taxa limitada (0,5 m³/s por padrão);
- [x] Terra escavada vira grãos (esferas dinâmicas, `InstancedMesh`) e torrões
      (corpo composto de 3–7 esferas, cor mais escura) que se desfazem em
      impacto;
- [x] Grão/torrão parado vira voxel de novo depois de 1,5 s; terre escavada de
      novo vira partícula;
- [x] Orçamento ativo de partículas por preset, conservação de volume conferida
      e nenhuma terra sai do mapa em uso normal;
- [x] Painel de debug com partículas, torrões, chunks sujos/refeitos, conversões,
      ms de física e FPS; redução automática do orçamento quando o FPS cai.
- [x] Troca de máquina com `Tab`/botão "Trocar" (a outra fica estacionada no
      lugar) e debug por toque triplo no título.

### Fora desta rodada (declarado, não "esquecido")

Caçamba do caminhão recebendo terra, pá carregadeira, contratos, catálogo de
máquinas, dinheiro/reputação, multiplayer, explosivos, editor de canteiro,
partículas de poeira/fagulha, engrenagens/correias/correntes, áudio, tela de
remapeamento de teclas, tutorial e enciclopédia. Ver `docs/ROADMAP.md` com a
etapa de cada item.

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
| Lança (X) | −0,95 a 1,35 rad | 90 000 N·m | 0,85 rad/s | 380 kN |
| Braço (X) | −1,9 a 0,9 rad | 80 000 N·m | 1,05 rad/s | 320 kN |
| Caçamba (X) | −1,35 a 1,0 rad | 45 000 N·m | 1,25 rad/s | 550 kN |

Os cursos atuais vieram de medição (ver `docs/TESTES.md`, seção da correção da
Etapa 2): com os limites antigos a lança não descia o suficiente para apoiar a
concha (0,03 m em 2 s) e o braço não recolhia.

**Válvula de centro fechado (medida).** Soltar a alavanca com a lança levantada
derrubava a concha de 4,44 m para 3,05 m em 1 s: motor de velocidade com alvo
zero é amortecedor fraco, não freio. Agora a alavanca solta troca o motor de
velocidade por um **servo de posição** (`configureMotorPosition`) no ângulo em
que a alavanca parou, com rigidez 2×10⁷ e amortecimento 2×10⁶ — a válvula de
centro fechado de verdade: o óleo não entra nem sai e a junta fica onde estava.
Medido (`scripts/_probe-juntas.ts`, 60 Hz, 2 s): alavanca solta ⇒ lança
73,0 → 73,1°, concha 8,22 → 8,23 m (parada); motor desligado ⇒ lança
73,3° → 11,1°, concha 8,24 → 3,14 m (desce pelo próprio peso, como máquina
morta). Rigidez 2×10⁶ ced 1,5° com o peso da lança — por isso 2×10⁷.

**Válvula de alívio (medida, no pino).** O esforço do pino é uma estimativa:
massa do conjunto × aceleração + carga de contato ÷ passo. A parcela de contato
inclui o impulso de correção de penetração do solver, que não é força de pino —
numa escavação real ela acusava **6,9 MN** no giro e 2,4 MN na concha, num
pino que a máquina não tem força para carregar. Numa máquina de verdade a
válvula de alívio sangra o excesso: o pino vê, no máximo, o que o cilindro
empurra. Por isso a parcela de contato é limitada por `reliefForce` (torque do
cilindro ÷ braço de alavanca: giro 15 kN, lança 35 kN, braço 40 kN, concha
60 kN). Não há isenção de dano: a parcela inercial continua inteira e o critério
de ruptura continua por tempo, nunca por pico de um passo — impacto ≥ 2,4× o
limite por 0,1 s, ou sobrecarga ≥ 1,15× por 1,5 s
(`src/physics/jointMonitor.ts`). Efeito medido: escavando com as duas alavancas
o esforço máximo caiu de 6,9 MN para 24 kN no giro e de 2,4 MN para 63 kN na
concha; 5 ciclos e o gesto de corte terminam com **0 juntas rompidas**.

Duas decisões que vieram de teste:

1. **Motores precisam de amortecimento alto** (60 000 a 200 000). Com valores
   baixos tipo 50, o motor de velocidade não segura o peso: a lança despencava
   até o limite em vez de ficar parada.
2. **A caçamba não pode encostar no chão na pose de descanso.** Com o braço todo
   dobrado (limite −2,4 rad) a caçamba raspava no terreno, o atrito travava a
   torre e o giro simplesmente não acontecia. O limite do braço foi para −1,55 rad
   e a caçamba de descanso fica ~0,6 m acima do chão.


## 6.1 Terra escavável (Etapa 2)

### Grade de voxels — a fonte da verdade do chão

O chão dentro da área escavável deixou de ser o heightfield da Etapa 1 e passou a
ser uma grade de voxels. Heightfield não abre buraco: quando a concha remove uma
célula, o colisor antigo continuaria lá e a terra "voltaria" por cima do buraco.
O anel de terreno ao redor da área escavável continua trimesh estático
(`terrain.buildMesh(scene, holeHalf)`), e as duas coisas se encontram no mesmo
nível, sem costura visível.

| Item | Valor padrão | Onde |
| --- | --- | --- |
| Célula | 0,25 m (0,015625 m³) | `SOIL_CONFIG.cellSize` |
| Área escavável | 40 × 40 m (±20 m do centro) | `areaSize` |
| Fundo da grade | y = −3 m (32 células de profundidade) | `originY`, `depthCells` |
| Chunk | 16³ células (10 × 2 × 10 = 200 chunks) | `chunkCells` |
| Limiar de sólido | 0,5 da célula | `solidThreshold` |
| Preenchimento | `Uint16Array` (fração 0…65535) | `soilField.fill` |

A grade é preenchida a partir de `terrain.heightAt(x, z)` — a mesma função e a
mesma semente da Etapa 1 —, então a superfície visível não mudou. Fora do
quadrado de 40 m não existe célula: as bordas são limpas e a terra não pode
vazar por elas (ver "perdas" abaixo).

### Malha e colisor por chunk

Cada chunk gera uma `BufferGeometry` só com as faces na fronteira sólido/vazio e
um colisor `trimesh` no mesmo corpo fixo. Chunk que suja entra numa fila; o
`SoilSystem` refaz no máximo **2 por quadro** na qualidade baixa e **4** na média/
alta, com orçamento de tempo (1,5 ms / 3 ms / 3 ms). Um chunk que fica totalmente
vazio tem colisor e malha removidos.

Custo medido (Node, x86): `rebuildAll()` completo na carga = **125 ms** para 200
chunks (~0,6 ms por chunk); reconstruir 2 chunks por quadro custa **≤ 1 ms**.

### Malha suave (rodada 4) — chega de cara de Minecraft

A malha deixou de ser "cubo por célula" e passou a ser **surface nets**: um vértice
por par de células com sinal trocado, colocado na interpolação linear do
preenchimento, com os quatro cantos da face recortados pelo mesmo critério. A
célula do topo continua **cheia** (é o que dá sustentação à esteira); o degrau de
0,25 m some porque a malha interpola — antes a fração no topo "prendia" a esteira
e por isso o topo voltou a ser cheio.

| Recurso | O que faz |
| --- | --- |
| Surface nets + recorte da face por `ISO = 0,5` | superfície contínua, sem cubo |
| UV triplanar + `soilTexture` 256 px | albedo (tom) + normal + rugosidade do mesmo campo de altura: torrão, farelo e pedrisco |
| Cor por profundidade + patch de ruído + textura de **tom** | estratos e manchas; a cor vem do vértice, a textura só carrega claro/escuro (pintar os dois deixava a terra escura) |
| Canto = média das 8 células | transforma a escada de 0,25 m em rampa (a média entre vértices foi removida: dependia do chunk e abria fresta) |
| Ruído de ±4 cm ao longo da normal | quebra a regularidade da grade |

Custo medido (`scripts/_probe-malha.ts`, Node, x86): 100 chunks com malha →
**33 329 vértices / 58 250 triângulos** (583 triângulos por chunk), colisor trimesh
idêntico à tela, **~1 ms por chunk em jogo**, 0 triângulos degenerados, 27 538
normais para cima e 0 para baixo. Topo: pior desvio 0,750 m, **média 0,127 m**
(meia célula). A reconstrução por quadro continua em ≤ 2 chunks (`check:earth`:
pior fila 5 sujos).

**Costura entre chunks (achado da rodada 4).** A folga de leitura era 2 células,
mas o vértice da célula de anel precisa do canto seguinte, que por sua vez lê uma
célula duas posições além do chunk — ela vinha **zero** e cada chunk calculava a
borda diferente do vizinho. Resultado: fresta de céu de até 0,15 m a cada 4 m
(vista na imagem de bancada). Com `PAD = 3` as bordas coincidem: 0 fresta na
varredura de imagem e nenhuma linha na emenda. O mesmo teste pegou outra
assimetria: o "fora do campo é sólido" era testado no índice **local** do chunk,
o que levantava uma parede falsa em cada borda.

Imagem de bancada: `node .tmp/render.mjs` (role `npx rolldown scripts/_render-malha.ts
--format esm --platform node -o .tmp/render.mjs`) gera `.tmp/terra.png` — é o
único jeito de ver a malha neste ambiente (sem navegador/GPU).

### Corte parcial e saída da concha (rodada 4)

A remoção deixou de ser tudo-ou-nada por célula: o `cutCoverage` devolve a fração
da célula que a trajetória dos dentes cobriu, então a borda do buraco sai
arredondada. Duas regras acompanham isso, ambas medidas:

- **Folga da casca** (2a): as células dentro do volume interno da concha saem sem
  crédito, com teto de volume (`digRate × dt × 3`). Sem a folga a concha fica
  presa no buraco; sem o teto ela virava broca (2,4 m³ num gesto, dentes a −0,7 m).
- **Só enquanto ela sobe**: a folga é aplicada quando o centro da concha não está
  descendo (`lastToolY`). Descendo, quem abre caminho é o corte por cobertura.
- **Migalhas** (2b): células de 0–35 % em volta da casca saem como terra solta — a
  malha existia, o colisor também, e era isso que encaixava a concha no buraco.

### Escavação

A concha é uma **casca aberta** de 4 colisores (fundo, duas laterais e traseira;
a boca fica livre), com ~198 kg, e a **boca fica do lado da máquina** (+z local),
como numa escavadeira de verdade: é a borda de corte que entra na terra quando o
braço recolhe, e o material entra na concha em vez de ser empurrado para fora.

O que vira partícula são as células cujo **centro** está dentro do volume da
concha, mais a **mordida dos dentes**:

| Peça do volume | Tamanho |
| --- | --- |
| Concha (casca + interior) | 1,10 × 0,90 × 0,90 m, menos `bucketMargin` (0,05 m) |
| Mordida para baixo | 0,38 m **no mundo** (não no eixo da concha: inclinada, uma extensão local quase não desce) |
| Mordida para a boca | 0,15 m no eixo local +z |

Três decisões de projeto, todas medidas na bancada (e não deduzidas):

1. **Volume interno sozinho não escava.** A casca tem 6–12 cm de espessura; ela
   para na terra antes de o interior chegar numa célula. Com só o interior, a
   concha raspava o chão e o contador ficava em 0,000 m³ para sempre. O volume
   passou a ser a concha inteira + mordida.
2. **A mordida é aplicada para baixo no eixo do mundo.** Aplicada no eixo local,
   ela girava junto com a concha e, inclinada, quase não descia (testado).
3. **A concha não colide com os chunks de voxel** (`GROUP_VOXEL` × `GROUP_BUCKET`
   em `collisionGroups.ts`). Se a casca colidisse, ela nunca entraria no chão —
   terra estática não cede — e a escavadeira só conseguiria raspar a superfície.
   A concha continua colidindo com a terra solta (é o que faz ela segurar o
   material), com as rochas e com o anel de terreno. Se a junta da concha romper,
   a máscara volta ao normal para a concha não cair atravessando o chão.

Escavar exige **comando ativo**: com as alavancas soltas a concha não come o chão
parada (só com o peso apoiado), que era o que afundava a máquina sozinha.

Taxa: crédito de escavação de `digRate` = 0,5 m³/s, com teto de dois passos (uma
concha fora do chão não acumula crédito para despejar 1 m³ no primeiro toque).
Na manobra medida na bancada a taxa média fica em 0,17 m³/s: quem limita é o
movimento da máquina, não o teto.

Forças e limites da escavadeira (mudaram na Etapa 2 para caber terra na concha):

| Junta | Força do motor | Limite de ruptura |
| --- | --- | --- |
| Giro (torre) | 60 000 N·m | 400 000 N |
| Lança | 140 000 N·m | 380 000 N |
| Braço | 120 000 N·m | 320 000 N |
| Caçamba | 60 000 N·m | 550 000 N |

Motivo: uma concha cheia (0,4 m³ de solo) pesa ~700 kg a 6 m da torre (~50 kN·m);
com as forças antigas (30/22/15 kN·m) a máquina não levantava a concha cheia e
afundava escavando. Os limites de pino (400/380/320/550 kN) ficam acima do que a
hidráulica consegue entregar no pino: sobrecarga vira **estol**, não ruptura —
medido, 5 ciclos de escavação terminam com 0 juntas rompidas e esforço máximo de
63 kN na concha. A junta só rompe por **impacto inercial** (queda, batida), que
é o caminho exercitado em `check:physics`.
Máquina com junta rompida **para de escavar**.

### Partículas (grãos)

| Item | Valor padrão |
| --- | --- |
| Raio do grão = raio **físico** | 0,108 – 0,137 m (`grainRadiusMin` / `grainRadiusMax`) |
| Fatores de escala | `grainColliderScale` = `grainVisualScale` = **1** — não existe raio de desenho diferente do raio do corpo |
| Corpo | esfera dinâmica, rotação travada (`lockGrainRotation`) |
| Densidade | 1.800 kg/m³ — massa = densidade × volume do corpo (9,5–19,3 kg por grão) |
| Atrito / restituição | 0,35 (regra de combinação **mínimo**) / 0 |
| Amortecimento | 0,12 linear / 0,5 angular |
| Velocidade máxima | 6 m/s (`maxParticleSpeed`) |
| Iterações do solver | 3 (`solverIterations`) |
| Desenho | `InstancedMesh` (um por grão e um por torrão, sem alocação por quadro) |

**Desenho = colisor = volume = massa.** O raio que aparece na tela é o mesmo do
colisor, e o volume (e portanto a massa, na densidade da config) sai desse mesmo
raio. Antes havia três números diferentes — raio 0,15–0,19, colisor 0,72 × raio e
desenho 0,38 × raio — e o corpo ocupava 1/8 do volume que dizia carregar: a
concha aceitava 1,6 m³ de terra num caixote de 0,6 m³ e o material virava bloco.
Na rodada 3 o fator 0,72 foi **absorvido no próprio raio**: os dois fatores são 1
e o raio da config (0,108–0,137 m) é o raio do corpo. Motivo medido: o fator era
aplicado duas vezes na quebra de torrão (o volume caía para 0,72³ = 37 % a cada
divisão), e essa era a origem dos 8–10 % de volume que sumiam sem constar em
`losses`.

### Torrões

Um torrão é **um** corpo rígido com 3 a 4 esferas (compound), volume de 0,003 m³
até 0,0045 m³ (≈ 16–20 cm de diâmetro equivalente), cor mais escura que o grão
(`darken(COLORS.dirt, 0.72)`). Por padrão **18 %** do volume escavado vira torrão
(`clodFraction`); o resto vira grão. Antes o teto era 0,03 m³ e o medido chegava
a 0,0084 m³ (25 cm) — o que parecia bloco.

Quebra: a cada passo compara-se a velocidade do corpo com a do passo anterior
(`dv = |v − v_anterior|`). Se `dv > clodBreakSpeed` (1,5 m/s), o torrão é dividido
em dois corpos menores com metade do volume cada; abaixo de `clodMinVolume * 0,5`
o material volta a ser grão. O volume é conservado na divisão (teste 6 confere).

### Assentamento, orçamento e conservação

- Grão/torrão com velocidade < 0,12 m/s por 1,5 s (`settleTime`) vira volume de
  voxel e o corpo é removido — até 8 conversões por quadro (`maxConversions`).
- Corpo que fica com velocidade baixa por 0,4 s recebe `sleep()`: um monte parado
  custa quase nada e o assentamento chega mais rápido.
- Orçamento ativo: **600** (baixa) / **1500** (média) / **3000** (alta). Acima do
  orçamento, as partículas mais longe da câmera convertem na hora; o número de
  ativos nunca passa do orçamento (teste 5).
- Redução automática: FPS < 30 **ou** passo de física > 8 ms por 1 s → orçamento
  cai 25 %, até o piso de 150 (`minBudget`), e o painel de debug mostra
  "orçamento reduzido".
- Volume total = voxels + esferas dos grãos + esferas dos torrões + material em
  trânsito (escavado e ainda não emitido). Erro medido em 300 passos de
  escavar/despejar/assentar: **0,0000 %** (limite 2 %).
- Perdas: partícula fora do mapa é contada como perda (`stats.losses`), separada
  em "fora do mapa" e "sem espaço". Em uso normal o valor medido é **0,00 m³**.

### Interação com as máquinas

As máquinas não mudaram de comportamento por causa da terra: os mesmos corpos,
juntas, motores e limites de força. A única diferença é que a concha ganhou
colisores compatíveis com a terra (`GROUP_SOIL`) e a terra colide com ela — é o
que faz a concha segurar o material em vez de deixá-lo cair atravessando as
paredes. Junta que passar do limite continua rompendo (ver seção 5).

### Desempenho medido (Node, x86; não é celular)

| Situação | Partículas ativas | Passo de física |
| --- | --- | --- |
| Parado, tudo convertido | 0 | 0,26 ms |
| Escavando em ciclo (1 s cava, 2 s parado) | 20 – 150 | 1,5 – 5 ms (pico 15 ms) |
| Carga do preset baixa (600 grãos) | 588 | 4,3 ms (7,3 µs por partícula) |
| Pilha grande socada em buraco | ~300 | 9 – 13 ms |

Conclusão honesta: 600 partículas simultâneas é o **teto** do preset baixa e não
cabe em celular a 60 Hz. O jogo se ajusta sozinho (orçamento cai para ~150–250
com FPS/ms de física) e o painel de debug mostra o número real. Isso está
registrado em `docs/TESTES.md` (seção "Etapa 2") e no resumo da entrega.

## 7. Controles

### Teclado/mouse

`W`/`S` (ou `↑`/`↓`) acelerar/ré · `A`/`D` (ou `←`/`→`) esterço · `Espaço`
freio · `R`/`F` lança · `T`/`G` braço · `Y`/`H` caçamba · `Q`/`E` giro ·
`V`/`B` basculante · `I` ignição · `X` rebocar/consertar · `C` seguir ·
`Z` cabine · `Tab` trocar de máquina · `Esc` menu · `F3`/`` ` `` debug ·
arrastar = órbita · roda = zoom.

Todas as ações passam por `src/input/bindings.ts` (`ActionId` → lista de
`KeyboardEvent.code`), já serializável no save. `normalizeBindings()` completa
teclas faltantes para um save antigo nunca quebrar o jogo.

> Nota de projeto: a especificação citou a tecla `D` para o painel de debug, mas
> `D` é "virar à direita" no WASD. O debug ficou em `F3`/`` ` `` (e no toque
> triplo do título); como o mapa é remapeável, a decisão não fecha nenhuma porta.

### Toque

- joystick virtual à esquerda (acelerar/ré + esterço), com zona morta;
- à direita, **uma coluna flex** (nunca blocos absolutos soltos): seletor de
  máquina → ações secundárias recolhíveis → painel de articulações. Assim dois
  controles não podem ocupar o mesmo lugar — era o defeito do “Trocar” cobrindo
  o seletor e da câmera cobrindo a caçamba;
- seletor de máquina com dois botões (Caminhão / Escavadeira), 44 px+, sem botão
  “Trocar” por cima;
- ações secundárias (ignição, rebocar, seguir, cabine, menu) no painel “Mais”,
  recolhido por padrão;
- painel de articulações em grade 4×2 com **texto em cada botão**: Lança ▲/▼,
  Braço ▲/▼, Caçamba **Fechar** (⟲) / **Abrir** (⟳), Giro ◀/▶; no caminhão,
  basculante Subir/Baixar;
- tamanho pelo **contêiner** do jogo (`@container game`), não pela tela do
  aparelho, com piso de 44 px; `env(safe-area-inset-*)` respeitado;
- HUD compacto em contêiner baixo (título sem subtítulo, barras menores) e o
  seletor de máquina do HUD some no celular (o painel de toque já o tem);
- **toque triplo no título** abre/fecha o painel de debug (no desktop, `F3` ou
  `` ` ``);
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
- **debug**: FPS, ms de física, corpos, juntas, draws **e** (Etapa 2) partículas
  ativas/orçamento, grãos, torrões, chunks sujos, chunks refeitos no quadro,
  conversões e volume de terra;
- **carregamento**: barra com etapas reais
  (`WASM → cena → terreno → máquinas → terra`);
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

Terra: orçamento de 600/1500/3000 partículas, 2/4/4 reconstruções de chunk por
quadro, terra dormindo quando para, e redução automática do orçamento com FPS
< 30 ou física > 8 ms (seção 6.1). Custo medido em Node: 7,3 µs por partícula
ativa no passo de física.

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
| Verificações automáticas (`npm run check`) | ✅ 107 verificações: 23 física + 25 mundo + 30 interface + 29 terra (+ i18n) |
| Caminhão assenta, anda, freia, esterça, bascula | ✅ (bancada de física) |
| Escavadeira gira torre, lança, braço, caçamba | ✅ (bancada de física) |
| Ignição consome combustível e cai a pressão | ✅ (bancada de física) |
| Junta rompe acima do limite e peça cai | ✅ (bancada: queda de 8 m rompe 9 vínculos) |
| Terreno com ondulação por semente | ✅ |
| Controles de teclado e de toque implementados | ✅ (código) / ⚠️ não testado em aparelho real |
| Aviso de paisagem no celular | ✅ (código) / ⚠️ não testado em aparelho real |
| Textos só em pt-BR e num arquivo | ✅ |
| Sem TODO vazio nem stub sem explicação | ✅ (adiamentos em `docs/ROADMAP.md`) |
| Terra: escavar só dentro do volume da concha, taxa limitada | ✅ (bancada: 0,53 m³/s, 0 células fora) |
| Terra: grão/torrão viram voxel e voltam a ser partícula | ✅ (bancada: 1,5 s, conversões contadas) |
| Terra: volume conservado em 2 % | ✅ (bancada: 0,0000 % em 300 passos) |
| Terra: orçamento nunca ultrapassado, sem perda no mapa | ✅ (bancada: pique 600/600, perda 0) |
| Terra: torrão quebra só acima do limite | ✅ (bancada: 0 quebras a 0,3 m/s, 3 a 6 m/s) |
| Troca de máquina (`Tab`/botão) e debug no toque triplo | ✅ (código) / ⚠️ não testado em aparelho real |
| Escavadeira de verdade escava, segura e despeja | ✅ (bancada: 1,26 m³, 34 grãos na concha, 0 juntas rompidas) |
| Terra jogável a 60 Hz em celular | ⚠️ medida em Node; auto-tune reduz o orçamento |
| README, SPEC, ROADMAP e TESTES | ✅ |

A coluna ⚠️ é honesta: só foi executado o que está descrito em
`docs/TESTES.md` — build, servidor de desenvolvimento e a bancada de física em
Node. Nada foi rodado em celular de verdade.
