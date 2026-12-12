# Correção da Etapa 2 — rodada 3 (12/12/2026)

> **Estado: `npm run check` verde.** 139 verificações passaram, 0 falharam, nas
> cinco suítes (`check`, `check:physics`, `check:earth`, `check:operacao` e
> testes de UI/entrada). Os números abaixo saíram de execução real em Node +
> Rapier, sem renderização — **bancada** quando a cena é sintética, **jogo
> completo** quando entra a escavadeira/caminhão de verdade.
>
> Nada foi testado em celular, iPhone, navegador ou com toque de verdade. O que
> esta rodada **não** mede está na Parte 6.

Rodar as medições:

```bash
npm run check            # suíte que o Pages roda antes de publicar
npm run check:earth      # conservação de volume e despejo
npm run check:operacao   # gestos do jogador, juntas, pistões
npm run bench:terra      # bancada da terra (monte, despejo, torrões, quique)
```

---

## Parte 1 — O que estava quebrado e o que mudou

### 1.1 Válvula de centro fechado (era "curso bloqueado" cinemático)

Soltar a alavanca com a lança levantada derrubava a concha: motor de velocidade
com alvo zero é amortecedor, não freio. A correção anterior travava o ângulo
por `setLimits` ±0,06 rad — cinemática, não hidráulica. Agora, alavanca solta,
`driveJoint` troca o motor de velocidade por um **servo de posição**
(`configureMotorPosition`) no ângulo em que a alavanca parou, com rigidez
2×10⁷ e amortecimento 2×10⁶, e no máximo a força do cilindro.

Medido com `scripts/_probe-juntas.ts` (sonda descartável, 60 Hz, 2 s):

| Situação | Lança (pitch) | Concha (altura) |
| --- | --- | --- |
| Alavanca solta | 73,0° → 73,1° | 8,22 → 8,23 m (parada) |
| Motor desligado | 73,3° → 11,1° | 8,24 → 3,14 m (desce pelo peso) |
| Comando mínimo 0,02 | 71,2° → 68,4° | volta a mover |

Rigidez 2×10⁶ ced 1,5° com o peso da lança — daí 2×10⁷. `hydraulic` a motor
desligado caiu de 0,12 para 0,05: com 0,12 o servo ainda segurava a lança.

### 1.2 Vazamento de volume de 8–10 % (a conta que não fechava)

`volume().losses` era zero, mas ~9 % do volume escavado desaparecia. Causa
achada e medida: **o fator 0,72 era aplicado duas vezes na quebra de torrão** —
`breakClod` convertia um torrão em dois grãos passando um raio *físico* para
`spawnGrain`, que multiplicava de novo por 0,72 e calculava volume com a escala
visual. Cada divisão perdia 1 − 0,72³ = **63 %** do volume, sem contar em
`losses`.

Correção: o raio da partícula **é** o raio físico. `grainColliderScale` e
`grainVisualScale` passaram a **1**, e `grainRadiusMin/Max` são o raio do corpo
(0,108–0,137 m). Além disso, `breakClod` agora conta em `stats.losses` a metade
que não couber (orçamento/capacidade) em vez de sumir em silêncio.

Resultado medido (5 ciclos, `check:operacao`):

| | antes | agora |
| --- | --- | --- |
| erro absoluto | 1,15×10⁻¹ m³ | **7,2×10⁻⁶ m³** |
| % do mapa | 0,0027 % | **0,0000 %** |
| % do volume manipulado | 9,02 % | **0,00 %** |
| perdas contabilizadas | 0 | 0 (não há mais o que perder) |

### 1.3 Esforço de junta de 6,9 MN (o pino não aguentava a própria estimativa)

Escavando com lança + braço + concha, a estimativa de esforço acusava **6,9 MN**
no giro e 2,4 MN na concha: a parcela de contato inclui o impulso de correção de
penetração do solver, que não é força de pino. Numa máquina real a válvula de
alívio sangra o excesso.

Correção (física, não isenção): `reliefForce` por pino = torque do cilindro ÷
braço de alavanca — giro 15 kN, lança 35 kN, braço 40 kN, concha 60 kN. A
parcela **de contato** é limitada por ele; a parcela inercial fica inteira e o
critério de ruptura continua por tempo (impacto ≥ 2,4× por 0,1 s, sobrecarga
≥ 1,15× por 1,5 s).

| Pino | antes | agora |
| --- | --- | --- |
| Giro | 6,98 MN | 24 kN |
| Concha | 2,44 MN | 63 kN |
| Juntas rompidas no gesto | 1 | **0** |
| Juntas rompidas em 5 ciclos | 10 | **0** |

### 1.4 Gestos dos testes (o teste estava errado, não a máquina)

Com a válvula de centro fechado, o braço **não cai sozinho** até o chão — quem
opera baixa a lança **e** estica o braço. Os gestos de teste foram corrigidos
para o que um operador faz, e cada um foi medido:

- corte: baixa lança + braço até os dentes morderem o chão, golpe de concha,
  fecha a boca para cima, sobe, abre para despejar;
- ciclos: a máquina **avança 0,7 m entre ciclos** (escavar cinco vezes o mesmo
  buraco não corta terra nova — era o que dava 0 grão nos ciclos 2–5);
- testes passaram a usar **máquina nova** quando começam (`seed` própria): a
  pose deformada que o teste anterior deixava contaminava o seguinte;
- os testes rodam com `maxRebuildMs: Infinity` (sem teto de tempo por quadro na
  reconstrução de chunks): no jogo o teto de 2 ms segura o pico, mas num teste
  ele faz o resultado depender da máquina que roda. Antes, duas execuções do
  mesmo gesto davam números diferentes; agora são idênticas.

### 1.5 Duas correções de modelo que apareceram no caminho

- **Grão enterrado continua sendo terra**: `canSettleAt` recusava grão abaixo da
  base do campo, então um grão que caía dentro da vala ficava ativo para sempre.
  Agora ele é absorvido na coluna (`addVolumeNear` sobe a coluna e o volume é
  conservado).
- **`bucketTools`**: `digTools` fica vazio com a alavanca solta (o portão de
  operação) e a medição de "terra dentro da concha" caía num retângulo genérico.
  Agora a medição usa a geometria real da concha o tempo todo.

---

## Parte 2 — Bancada `bench:terra` (números medidos)

```
r 0,108 m → corpo r=0,108 · colisor 0,108 · desenho 0,108 · |dif| 0 m · 0,0053 m³ · 9,5 kg · 1800 kg/m³
r 0,122 m → corpo r=0,1225 · colisor 0,1225 · desenho 0,1225 · |dif| 0 m · 0,0077 m³ · 13,9 kg · 1800 kg/m³
r 0,137 m → corpo r=0,137 · colisor 0,137 · desenho 0,137 · |dif| 0 m · 0,0108 m³ · 19,4 kg · 1800 kg/m³

(a) monte de 2,0 m³: 255 grãos · raio 2,50 m · altura 0,50 m · repouso 9° · erro de volume 0,002 %
(b) concha cheia aberta sobre o monte: 72 grãos · 56 % saiu · metade em 1,73 s · esforço máx 39 % · 0 juntas
(c) ciclos de corte: 5/5, 4/5 e 3/5 ciclos cortaram · maior torrão 0,0045 m³ (20,5 cm) · 0 juntas
(d) grão caindo de 1,2 m: toca em 0,433 s · 0 quiques · maior subida 2,5 cm · vira voxel em 1,97 s
```

O ângulo de repouso medido (9–12°) é baixo para areia seca (30–35°): a terra
deste jogo escorre. Está registrado como está — é consequência do atrito 0,35
com combinador mínimo e do formato esférico dos grãos.

---

## Parte 3 — `check:operacao` (jogo completo)

```
[PASSOU] Concha encosta e corta o terreno — 0,172 m³ removidos; dentes a 0,70 m, concha em 0,66 m
[PASSOU] Recua e levanta a concha depois do corte — concha subiu de 0,66 m para 7,65 m
[PASSOU] Nenhuma junta rompida no gesto de escavação — 0 juntas
[PASSOU] Cinco ciclos sem romper junta — 0 juntas; 0,24 m³ manipulados
[PASSOU] Concha carrega e despeja terra nos ciclos — 18 grãos carregados, 11 despejados
[PASSOU] Volume conservado — erro 7,2×10⁻⁶ m³ = 0,0000 % do mapa e 0,00 % do manipulados
[PASSOU] Desenho do pistão acompanha os pontos de fixação — maior diferença 0,0 m
[PASSOU] Junta rompida solta o vínculo e o pistão correspondente some — bucket
[PASSOU] Terra escavada fica solta dentro da concha — 20 grãos dentro; 13 ainda soltos 1,5 s depois
[PASSOU] Grão parado dentro da concha não vira terreno fixo
[PASSOU] Controle: grão parado no chão volta a ser terreno — 2 conversões em 10 s
[PASSOU] Caminhão continua andando — 14,86 m em 2,5 s
[PASSOU] Nenhum NaN nos corpos e no volume
[PASSOU] Multitouch, rótulos, layout e coluna única do painel
```

`check:earth` (mesma rodada):

```
[PASSOU] Partículas assentaram e voltaram a ser voxels — 0 ativas depois de 5,00 s, 70 conversões
[PASSOU] Concha segura a terra no colo — 47 grãos (0,26 m³)
[PASSOU] Levanta carregada sem quebrar junta — 0,46 m → 2,90 m levando 25 grãos, 0 juntas
[PASSOU] Despeja e a terra fica no chão — 25 → 1 grão na concha depois de abrir
[PASSOU] Volume conservado na manobra completa — 4215,188 → 4215,188 m³
```

---

## Parte 4 — O que **não** passa / o que é fraco (rotulado)

| Item | Número medido | Leitura honesta |
| --- | --- | --- |
| Ciclos que carregam terra | 2 de 5 (#1 com 16 grãos, #4 com 2) | **Fraco.** O ciclo 1 enche, os outros passam raspando; o gesto da bancada não é o do jogador e a máquina não reposiciona a concha como um operador faria. A soma (18 carregados / 11 despejados) passa no critério, mas não é um ciclo de trabalho convincente. |
| Volume manipulado em 5 ciclos | 0,24 m³ | Baixo para 5 ciclos: a caçamba desta máquina é pequena (0,08 m³ de interior útil) e o corte é de 0,24 m de raio. |
| Ângulo de repouso | 9–12° | Terra escorrida, não areia. Consequência de atrito 0,35 + esferas. |
| Esforço de junta | 24 kN (giro), 63 kN (concha) contra limites de 400/550 kN | Com o alívio, o pino **nunca** chega perto do limite escavando: sobrecarga vira estol. Ruptura só por impacto inercial. |
| Massa dos membros | lança 0,14 t, braço 0,08 t | Continuam leves para a escala da máquina; distorce o esforço, não o movimento. Não foi mexido nesta rodada. |
| Desempenho no celular | não medido | `maxRebuilds` 2/4 e `maxRebuildMs` 2/6 ms continuam iguais; sem medição real de FPS/toque. |
| WebGL, iPhone, toque | não medido | Fora do alcance deste ambiente. |

---

## Parte 5 — Arquivos alterados nesta rodada

| Arquivo | O que mudou |
| --- | --- |
| `src/machines/excavator.ts` | servo de posição ao soltar a alavanca (`driveJoint`, `jointAngleX`, `hold`), `reliefForce` por pino, `bucketTools` para medição |
| `src/physics/jointMonitor.ts` | `reliefForce` opcional limita a parcela de contato da estimativa |
| `src/config/terra.ts` | raio do grão é o raio físico (0,108–0,137 m), escalas 1 |
| `src/world/soilParticles.ts` | volume/densidade sem fator duplo, perda contabilizada na quebra de torrão, grão enterrado assenta |
| `src/world/soil.ts` | volume do grão pelo raio físico |
| `scripts/operacao-check.ts` | gestos de jogador, máquinas novas por teste, `maxRebuildMs` infinito, medições de volume/juntas |
| `scripts/earth-check.ts` | despejo com concha fechada na subida, espera de assentamento medida |
| `scripts/physics-check.ts` | `maxRebuildMs` infinito (determinismo) |
| `docs/SPEC.md`, `docs/TESTES.md` | valores vigentes (raio físico, servo, alívio, forças) |

---

## Parte 6 — Limites desta rodada

1. Tudo aqui é **Node + Rapier**, sem renderização. Nenhum número de FPS,
   WebGL ou toque foi medido.
2. A bancada (b) ainda "afunda" a concha no monte (`concha a −0,27 m do chão`)
   porque o gesto sintético desce até o fim do curso; o resultado (56 % de
   despejo) é honesto para esse gesto.
3. Os testes agora são determinísticos **porque** desligam o teto de tempo da
   reconstrução. No jogo o teto existe; um gesto do jogador pode dar resultado
   diferente do medido aqui.
4. O ciclo de trabalho (2 de 5 ciclos carregando) é o ponto mais fraco desta
   rodada e está aberto para a próxima.
