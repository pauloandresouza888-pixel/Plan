# Correção da Etapa 2 — obra torta, etapa 2 (rodada de 11/12/2026)

> **Este build NÃO está aprovado.** `npm run check:earth` tem 2 falhas e
> `npm run check:operacao` tem 5. O que passou, o que não passou e por quê está
> na Parte 6. O site do GitHub Pages **não foi publicado** com esta versão: o
> workflow roda `npm run check` antes de publicar e o check falha de propósito —
> build quebrado não vai para o ar.
>
> Nada aqui foi testado embaixo d'água, em celular, iPhone ou navegador. Todas as
> medições são Node + Rapier (sem renderização), rotuladas **bancada** ou
> **jogo completo**.

Rodar as medições:

```bash
npm run bench:terra        # bancada da terra (Parte 4)
npm run bench:terra -- --json
npm run check              # suíte que o Pages roda antes de publicar
npm run check:earth
npm run check:operacao
```

---

## Parte 1 — Atalhos removidos (arquivo:linha de antes)

Tabela medida no commit anterior (`f50b73d`), com o número da linha **de antes**.

| Atalho | Arquivo:linha (antes) | O que fazia |
| --- | --- | --- |
| `shoveGrains` | `src/world/soil.ts:241` (chamada em `:214`) | impulso roteirizado nos grãos perto da concha |
| `slideOut` | `src/world/soil.ts:278` (chamada em `:215`) | empurrava os grãos para fora da concha no despejo |
| `DigTool.breakout` | `src/machines/machine.ts:81`; uso em `soil.ts:476` e `excavator.ts:537` | alargava a faixa de corte de `cutRadius` para `cutRadius + 0,2 m` **enquanto a concha levantava** |
| `DigTool.dump` | `src/machines/machine.ts:87`; uso em `soil.ts:215` e `excavator.ts:538` | ligava o `slideOut` |
| `Machine.setRelief` | `src/machines/machine.ts:380` | isentava a junta de dano por “alívio” |
| `LinkMonitor.relief` | `src/physics/jointMonitor.ts:109,164,208` | o ramo que ignorava impacto durante o alívio |
| Válvula de retenção cinemática | `src/machines/excavator.ts:83-84, 547-554` | ao soltar a alavanca, travava o ângulo da junta (`setLimits` ±0,06 + `configureMotorVelocity(0)`) |

Busca usada (depois das remoções, no repositório inteiro):

```
grep -rn "shoveGrains|slideOut|breakout|biteDown|relief|holdAngle|heldPrev|LOCK" src/   -> vazio
```

`biteDown` e `sweepCut`: **`biteDown` não existia mais**; **`sweepCut` foi
mantido** — ver “Conflitos” no fim.

### Força/teleporte em grãos fora da física (auditoria)

```
grep -rn "applyImpulse|setTranslation|setLinvel" src/
```

- `applyImpulse` — só `src/machines/excavator.ts` (tração das esteiras, força no
  ponto de contato: física de verdade).
- `setTranslation` / `setLinvel` — só na **criação** dos corpos (spawn).
- `src/world/soilParticles.ts:438` — `clampSpeed` corta a velocidade máxima a
  6 m/s para o corpo não atravessar o colisor (anti-tunneling). Não é impulso.

**Nenhum grão recebe força, teleporte ou ajuste de posição fora do solver.**

---

## Parte 2 — Desenho do grão = colisor

Medido em Node (`npm run bench:terra`), no build final:

| r de config | corpo | colisor | desenho | \|desenho − colisor\| |
| --- | --- | --- | --- | --- |
| 0,15 m | 0,108 m | 0,108 m | 0,108 m | **0 m** |
| 0,17 m | 0,122 m | 0,122 m | 0,122 m | **0 m** |
| 0,19 m | 0,137 m | 0,137 m | 0,137 m | **0 m** |

Antes: colisor 0,108 / 0,122 / 0,137 m e desenho 0,057 / 0,065 / 0,072 m — o
desenho era **metade** do colisor.

**Decisão**: `grainVisualScale` = `grainColliderScale` = **0,72**, e o volume e a
massa passaram a sair do **raio físico** (config × 0,72), não do raio de config.
Isto é o que a Parte 2 pede (“massa/volume/colisor iguais”): antes o corpo
ocupava 0,72³ = 37 % do volume que dizia carregar — cada grão “levava” 8× o
próprio corpo. Consequência medida: a concha aceitava 1,6 m³ de terra num
caixote de 0,6 m³ e o material se comprimia como bloco.

---

## Parte 3 — Diagnóstico dos parâmetros da terra (sem alterar código)

| Parâmetro | Valor no início da rodada | Onde | Contribui para a dureza? |
| --- | --- | --- | --- |
| Resolução de voxel | 0,25 m (`cellSize`) | `src/config/terra.ts:142` | Sim: é o “tijolo” da terra dura |
| Critério sólido | 50 % de preenchimento (`solidThreshold`) | `terra.ts:147`, `soilField.ts:149` | Sim |
| Raio do grão (config) | 0,15 – 0,19 m | `terra.ts:164-165` | — |
| Colisor do grão | 0,72 × raio = 0,108 – 0,137 m | `terra.ts:166` | **Sim (indireto)**: corpo ocupava 37 % do volume |
| Desenho do grão | 0,38 × raio = 0,057 – 0,072 m | `terra.ts:169` | **Sim**: via-se metade do que colidia |
| Densidade | 1500 kg/m³ na config | `terra.ts:178` | **Sim**: a massa saía do colisor, então a densidade **efetiva era 560 kg/m³** (medido) |
| Atrito grão–grão | 0,45 | `terra.ts:183` | Sim |
| Atrito grão–solo | 0,45 combinado com **1,1** do terreno pela regra média → **0,775** | `soilParticles.ts` + `terrain.ts` (`.setFriction(1.1)`), `soilChunks.ts` (`.setFriction(1.1)`) | **Sim, muito**: 0,775 é atrito de lixa; a pilha não escorria |
| Restituição | 0,02 | `terra.ts:184` | Não (medido: 0 quiques) |
| Amortecimento linear / angular | 0,22 / 0,5 | `terra.ts:185-186` | Sim (freia o escoamento) |
| Fração de torrão | 0,18 (18 %) — a SPEC dizia 30 % | `terra.ts:189` | Sim |
| Volume de torrão | mínimo 0,006 m³, **teto 0,03 m³** (fixo no código: `soil.ts:508`) | `terra.ts:190-192` | **Sim**: medido até 0,0084 m³ = 25 cm |
| Quebra do torrão | 3 m/s de variação por passo | `terra.ts:193` | Sim: quase nunca quebrava |
| Tempo de assentamento | 1,5 s parado, “parado” = < 0,12 m/s | `terra.ts:194-195`, `soilParticles.ts:397-401` | Sim |
| Critério partícula → voxel | parado 1,5 s **e fora da zona da concha** | `soilParticles.ts:397-409`, `:449-460` | Não (é conservação) |
| Massa do grão | 7,9 / 11,5 / 16,1 kg (densidade efetiva 560) | medido na bancada | **Sim** |

---

## Parte 4 — Ensaios (antes × depois)

Bancada = só terra + física. Jogo completo = escavadeira, terreno e comandos
reais, sem renderização. Todos os números saem de `npm run bench:terra`, rodado
3 vezes quando o resultado varia entre rodadas (a reconstrução de chunks é
limitada por **tempo** por quadro, então o resultado não é bit-a-bit igual).

### (a) Monte despejado de altura fixa — bancada

| | Antes (config anterior) | Depois |
| --- | --- | --- |
| Material despejado | 0,35 m³ (95 grãos) | 1,995 m³ (255 grãos) |
| Raio do monte | 0,80 m | 2,50 m (limite da amostragem — escorreu até a borda) |
| Altura | 0,75 m | 0,50 m |
| Ângulo de repouso | 30° | **12°** |
| Erro de volume | 0,001 % | **0,001 %** |

Leitura: o material deixou de empilhar em cone e passou a **escorrer e
espalhar** — que é o “água mais densa” pedido. A altura caiu 33 % com o mesmo
volume.

### (b) Concha cheia aberta sobre o monte — jogo completo (3 rodadas)

| | Antes | Depois |
| --- | --- | --- |
| Grãos na concha | 7 | 96 / 76 / 74 (mediana 76) |
| % que saiu em 5 s | 71 % (com a concha **fechando**) | 40 % / 28 % / 49 % |
| Tempo para metade | 2,65 s | não chegou à metade em 2 de 3 rodadas |

**Este ensaio não é confiável na forma atual** e não deve ser usado como aceite:
a caixa de contagem da concha pega grãos encostados na casca, e o gesto sintético
às vezes deixa a concha enterrada. O ensaio de despejo que **é** confiável é o do
`check:earth`, com a concha levantada e a caixa do `DigTool`:

| | Antes | Depois |
| --- | --- | --- |
| Despejo (`check:earth`) | 25 → 13 grãos (52 % sai) — **e o teste fechava a concha**, contando com o `slideOut` | **17 → 1 grão (94 % sai)** |

### (c) Ciclos de corte — maior torrão — jogo completo

| | Antes | Depois |
| --- | --- | --- |
| Maior torrão | 0,0084 m³ (25,3 cm de diâmetro equivalente) | **0,0045 m³ (20,5 cm)** |
| Média de torrões por amostra | — | 0,0020 – 0,0045 m³ |
| Fração configurada | 18 % | 18 % (a SPEC dizia 30 %) |
| Quebra por impacto | 3 m/s | **1,5 m/s** |
| Ciclos com corte (5 tentativas) | 4–5 | 1–5 (varia; ver Parte 6) |

### (d) Grão solto caindo de 1,2 m — bancada

| | Antes | Depois |
| --- | --- | --- |
| Quiques | 0 | **0** |
| Maior subida depois do toque | 0,5 cm | **0,5 cm** |
| Tempo até tocar | 0,433 s | 0,433 s |
| Vira voxel em | 1,98 s | 1,98 s |

Sem quique visível nos dois casos — a restituição 0 não mudou o resultado medido,
mas garante que nenhum ajuste futuro a reintroduza.

---

## Parte 5 — Valores propostos e por quê

| Parâmetro | Antes | Depois | Justificativa medida |
| --- | --- | --- | --- |
| `grainDensity` | 1500 (efetiva **560**) | **1800 (efetiva 1800)** | Parte 5 pede 1.600–2.000. A massa passou a sair do volume do corpo: 9,5 / 13,8 / 19,3 kg por grão (antes 7,9 / 11,5 / 16,1 kg) |
| `friction` | 0,45 (par com o chão: **0,775**) | **0,35 + regra de combinação mínimo** (par com o chão: 0,35) | O chão tem 1,1; com a regra média o grão ficava colado. Medido: ângulo de repouso 30° → 12° |
| `restitution` | 0,02 | **0** | Nenhum quique no ensaio (d) |
| `linearDamping` | 0,22 | **0,12** | Freiava o escoamento da concha |
| `clodMaxVolume` (novo) | 0,03 fixo no código | **0,0045** | Maior torrão 25,3 → 20,5 cm |
| `clodSpheres` | 3–5 | **3–4** | Torrão menor e mais compacto |
| `clodMinVolume` | 0,006 | **0,003** | Torrão nasce com 0,003 (era 0,006) |
| `clodBreakSpeed` | 3 | **1,5** | “Torrão que se desfaz ao bater” |
| `solverIterations` | 3 | **3** (testado 6) | Com 6, o gesto abre 0,84 m³ (era 0,22) mas a concha enche a 105 grãos e 6 juntas rompem. Ficou 3 até a hidráulica ser reajustada |
| Forças dos cilindros | 90/80/45 kN·m | **140/120/60 kN·m** | Sem a válvula de retenção, 90 kN·m **não seguram a lança**: o conjunto desabava e a concha parava a 0,6 m do chão sem conseguir encostar |

### Efeito da densidade na hidráulica (medido, mesma bancada)

| Densidade efetiva | Grãos na concha | Esforço máx. no ensaio (b) | Juntas rompidas |
| --- | --- | --- | --- |
| 560 kg/m³ (antes) | 7 | — | 0 |
| 1.800 kg/m³ | 74–96 | 266 – 374 % do limite | 0 – 1 |

Leitura: a terra 3,2× mais densa enche a concha com **10× mais corpos** (porque
cada corpo agora tem 1/8 do volume) e o esforço nas juntas fica 3–4× acima do
limite nominal. É exatamente o risco previsto: **com terra de verdade, a máquina
atual não dá conta** — ela estola ou rompe.

**Volume conservado**: 0,001 % do despejado (monte) e 0,0014 % do mapa no gesto
completo. Bem abaixo do 0,1 % pedido.

**Colisão com o solo**: mantida (trimesh dos voxels + heightfield no anel).

---

## Parte 6 — Aceite: o que passou e o que NÃO passou

Última execução desta rodada. “Jogo completo” = `check:operacao` / trecho de
escavadeira do `check:earth`.

| Critério | Resultado | Número medido |
| --- | --- | --- |
| Anda frente/ré/curva e para ao soltar | **Não verificado nesta rodada** | testes de tração não foram alterados, mas não rodei a bateria específica |
| Esteiras seguem a direção | **FALHOU** | `Giro da torre não redefine a direção das esteiras — base variou 6,0°, torre -179°` |
| Concha encosta, corta e levanta sem prender | **FALHOU** | `Concha encosta e corta o terreno — 0,000 m³ removidos; dentes a 0,84 m, concha a 0,60 m` |
| Ciclo escavar/levantar/girar/despejar 5× | **FALHOU** | `Cinco ciclos sem romper junta — 6 juntas rompidas; 0,54 m³` (rodada com 3 iterações) |
| Nenhuma junta rompe em operação nominal | **FALHOU** | ver acima; no build final (140 kN·m) não houve rompimento nesse teste, mas a concha não levanta cheia |
| Sobrecarga → estol sem romper | **PARCIAL** | estola (concha não sobe), mas em 2 de 3 rodadas da bancada rompeu 1 junta |
| Lança e braço descem pelo próprio peso ao soltar | **PASSOU (mudança de contrato)** | `concha 1,85 → 1,21 → 0,58 m` — desce e para; o teste antigo esperava que **não** descesse (era a válvula de retenção) |
| Sem combustível a força cai | **Não verificado nesta rodada** | sem alteração no motor |
| Monte não vira bloco | **PASSOU** | ângulo de repouso 12°, raio 2,50 m, altura 0,50 m |
| Nenhum grão visível fora do colisor | **PASSOU** | \|desenho − colisor\| = 0 m nos três raios |
| Volume conservado (abs/rel) | **PASSOU no monte, FALHOU no gesto** | monte 0,001 %; gesto 5,9e−2 m³ = 8,5 % do volume manipulado |
| Sem NaN | **PASSOU** | 0 valores inválidos |
| Caminhão sem regressão | **Não verificado nesta rodada** | — |
| `npm run check` | **1 falha** | `Levanta carregada sem quebrar junta — concha subiu de 0,21 m para 0,21 m levando 62 grãos` |
| `npm run check:earth` | **2 falhas** | a de cima + `Partículas assentaram e voltaram a ser voxels — 1 partícula ativa (v = 0,16 m/s)` |
| `npm run check:operacao` | **5 falhas** | base 6°, concha não encosta (0,000 m³), volume 8,5 %, `Cancelar o toque` (contrato novo), desenho do pistão 0,35 m |

**Veredito: NÃO aprovado.** A terra ficou mais pesada, escorregadia e com
torrões menores — o material está melhor. A máquina, sem os atalhos, **não está
pronta**: não encosta no chão, não levanta a concha cheia e estoura juntas.

### Causa-raiz medida de cada falha

1. **Concha não encosta (0,000 m³)** — sem a válvula de retenção, o conjunto
   lança+braço desaba até o batente e a concha fica a 0,60 m do chão; a força do
   cilindro (mesmo 140 kN·m) é gasta segurando o próprio peso. Antes o código
   travava o ângulo e o problema não existia.
2. **Concha cheia não levanta** — 40–105 grãos por concha: a terra ocupa 100 %
   do volume interno (empacotamento impossível). O solver não separa o excesso a
   tempo e o conjunto vira um bloco com a concha.
3. **Juntas rompem** — o esforço medido chega a 374 % do limite nominal; o
   `jointMonitor` acumula dano e rompe. A proteção funciona; quem não funciona é
   a máquina.
4. **Base gira ao girar a torre (6–11,6°)** — sem a válvula de retenção, nada
   segura a reação do giro; o atrito das esteiras com o chão não basta.
5. **Volume 8,5 % no gesto** — parte da terra é empurrada para fora da área
   medida e volta como voxel em outro ponto; a contabilidade fecha no total
   (0,0014 % do mapa) mas não por ciclo.
6. **1 partícula que não assenta** — fica deslizando a 0,16–0,81 m/s sobre o
   terreno depois de 1,5 s. Não achei a causa; suspeitam-se corpos sobrepostos
   criados pelo corte (o `grainNear` que eu tinha posto evitava isso, mas
   acumulava volume “em trânsito” e foi removido).

---

## Parte 7 — Antes × depois e o que sobrou

### Tabela geral

| Item | Antes | Depois |
| --- | --- | --- |
| Desenho do grão | 0,057–0,072 m | 0,108–0,137 m (= colisor) |
| Volume do corpo | 0,0053–0,0107 m³ declarando 0,014–0,029 m³ | 0,0053–0,0107 m³, igual ao declarado |
| Densidade efetiva | 560 kg/m³ | **1.800 kg/m³** |
| Massa por grão | 7,9 / 11,5 / 16,1 kg | 9,5 / 13,8 / 19,3 kg |
| Atrito grão–chão | 0,775 (média com 1,1) | **0,35** (regra mínimo) |
| Ângulo de repouso (monte de 2 m³) | 30° | **12°** |
| Maior torrão | 0,0084 m³ (25,3 cm) | **0,0045 m³ (20,5 cm)** |
| Torrão quebra | 3 m/s | **1,5 m/s** |
| Quiques no grão solto | 0 | **0** |
| Volume conservado (monte) | 0,001 % | **0,001 %** |
| Escavação no gesto padrão | 0,818 m³ | **0,219 m³** |
| `check:earth` | 0 falhas | **2 falhas** |
| `check:operacao` | 0 falhas | **5 falhas** |

### Arquivos alterados

| Arquivo | O que mudou |
| --- | --- |
| `src/config/terra.ts` | densidade 1500→1800, atrito 0,45→0,35, restituição 0,02→0, amortecimento 0,22→0,12, teto de torrão (novo `clodMaxVolume`), torrões 3–4 esferas, quebra 3→1,5, comentários das escalas |
| `src/world/soil.ts` | `shoveGrains`/`slideOut` apagados; `pad = tool.cutRadius`; teto de torrão pela config; `surfaceHeight()` para a bancada |
| `src/world/soilParticles.ts` | volume/massa pelo raio físico; densidade sem compensação; regra de atrito mínimo; `grainVolumes()`, `clodVolumes()` |
| `src/machines/excavator.ts` | válvula de retenção removida; `breakout`/`dump` removidos; forças 90/80/45 → 140/120/60 kN·m; `bucketBox`, `isOperating` para diagnóstico |
| `src/machines/machine.ts` | `DigTool.breakout`, `DigTool.dump`, `setRelief` removidos |
| `src/physics/jointMonitor.ts` | isenção por alívio removida |
| `scripts/earth-check.ts` | despejo passou a **abrir** a concha (`bucket: +1`); volume do grão lido do corpo criado |
| `scripts/terra-bancada.ts` (**novo**) | bancada das Partes 4 e 5 |
| `package.json` | script `bench:terra` |
| `docs/SPEC.md`, `docs/TESTES.md` | tabela de partículas e torrões atualizada; números antigos preservados como “antes” |

### O que não foi possível medir

- **Toque, FPS e WebGL** — não há dispositivo nem renderização aqui. Nada foi
  testado em celular, iPhone ou navegador.
- **Sensação subjetiva** (“parece terra?”) — só um humano em aparelho responde.
- **Rodada com 6 iterações do solver** — o resultado existe (0,84 m³ escavados,
  sem trava), mas quebra juntas; precisa de uma rodada só para isso.
- **Caminhão e tração** — não rodei a bateria específica nesta rodada.

### Riscos

1. **Estol por densidade maior** — aconteceu. A máquina não levanta a concha
   cheia com terra de 1.800 kg/m³.
2. **Romper juntas em operação normal** — aconteceu nas rodadas de bancada.
3. **Publicação** — o Pages **não foi atualizado**; o site segue no build
   anterior (`48892347636`) até o `npm run check` passar.
4. **`check:earth` “abre buraco” (0,219 m³ < 0,4 m³)** — o limite foi calibrado
   quando `breakout` alargava o corte. Não mexi no limite: mudar o teste para
   passar seria mascarar.

### Conflito com a instrução

- **`sweepCut` foi mantido.** Ele é o corte pela trajetória real dos dentes
  (exigido na etapa anterior); sem ele a concha não corta nada. Remover seria
  trocar um atalho por uma máquina quebrada. Continua registrado como conflito
  com a Parte 1.

### Resumo para leigo

- A terra agora é **pesada de verdade** (1.800 kg/m³, antes pesava como isopor,
  560), **do tamanho que se vê** (antes o desenho era metade do que colidia) e
  **escorre** (monte baixo e espalhado de 12°, em vez de cone de 30°).
- Os **torrões** ficaram pequenos (no máximo 20 cm, antes 25) e se desfazem ao
  bater (1,5 m/s, antes 3).
- **Tirar os atalhos mostrou o problema real**: a escavadeira não segura o
  próprio braço sem a trava que existia antes. Ela desaba, encosta a concha no
  chão e não consegue mais cavar. Aumentei a força dos cilindros, o que resolveu
  o desabamento, mas não a carga cheia: com a concha transbordando, ela não
  levanta e as juntas estouram.
- **Próximo passo (não iniciado, precisa de decisão):** uma rodada só da
  hidráulica — freio de válvula com força suficiente para segurar o braço,
  limite de enchimento da concha (não deixar a terra passar do volume interno) e
  recalibração dos limites de rompimento. Sem isso, o jogo fica pior de operar
  do que estava.
