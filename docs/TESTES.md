# Obra Torta — testes

Duas coisas neste documento: **(1)** o que foi realmente executado e medido, com
números; **(2)** o checklist manual para quando houver navegador e aparelho em
mãos. A separação existe para não haver dúvida sobre o que está comprovado.

## 1. Legenda e aviso importante

| Marca | Significado |
| --- | --- |
| ✅ | **Executado e passou** (automatizado neste repositório) |
| ⏳ | **A executar** — previsto no checklist, não rodou por falta de ambiente |
| ⚠️ | **Passou com problema** — funciona, com ressalva descrita |
| ❌ | **Falhou** |

> **Nenhum item marcado ✅ foi testado em navegador ou em celular real.**
> O que foi executado aqui: `tsc` + build de produção, servidor de
> desenvolvimento (resposta HTTP), a bancada de física em Node, o teste de
> fumaça de interface em Node + jsdom e a bancada de terra escavável em Node. Renderização (WebGL), toque real,
> aceleração de GPU e comportamento de Safari iOS **não** foram verificados.
> Não há dispositivo nem navegador no ambiente onde o jogo foi construído.

## 2. Ambiente da execução

```
Node.js v22.22.3 · Linux (container) · npm 10
vite 8.4.2 (rolldown 1.4.0) · typescript 7.0.2
three 0.187.0 · @dimforge/rapier3d-compat 0.21.0 · jsdom (dev, só nos testes)
```

Comandos disponíveis:

```bash
npm run build          # tsc --noEmit + vite build
npm run check:i18n     # 82 referências de texto conferidas contra pt-BR.ts
npm run check:world    # 25 verificações de terreno/rochas/céu/câmera
npm run check:ui       # 35 verificações da interface/entrada/layout em jsdom
npm run check:physics  # 24 verificações de física em Node (simulação real)
npm run check:earth    # 29 verificações de terra escavável em Node
npm run check:operacao # 26 verificações de operação com o jogo inteiro
npm run check          # todas em sequência (139 verificações)
```

## 3. Bancada de física — 23 verificações ✅

`scripts/physics-check.ts` monta o **mesmo** mundo do jogo (mesmas classes de
máquina, motor, terreno e monitor de juntas), roda o simulador a 60 Hz e mede o
comportamento. É simulação de verdade, não mock. A cada passo também roda
`syncVisuals()` e, no fim, `focusPoint()`/`cabinTransform()` — o mesmo caminho
de código que o navegador usa a cada quadro. Última execução:

### Assentamento

| Verificação | Resultado medido |
| --- | --- |
| Caminhão assenta sem afundar | ✅ chassi y = 1,064 m (esperado ~1,06) |
| Caminhão não tomba | ✅ inclinação = 0,000 rad |
| Pressão hidráulica sobe com motor ligado | ✅ 1,00 |
| Corpos e juntas contados | ✅ 18 corpos, 15 juntas |
| Escavadeira assenta | ✅ base y = 0,450 m (esperado ~0,45) |

### Caminhão

| Verificação | Resultado medido |
| --- | --- |
| Acelera para a frente (−Z) | ✅ z 0,00 → −21,32 m |
| Velocidade plausível | ✅ 39,5 km/h |
| Freia até quase parar | ✅ 0,0 km/h após 2 s de freio |
| Esterçar vira o caminhão | ✅ variação de guinada 91,2° |
| Caçamba sobe com o basculante | ✅ −0,02 → 1,20 rad |
| Caçamba desce de volta | ✅ volta a −0,02 rad |

### Escavadeira

| Verificação | Resultado medido |
| --- | --- |
| Giro da base gira a torre | ✅ guinada 0,00 → 0,81 rad |
| Lança levanta | ✅ altura 2,30 → 3,99 m |
| Braço se move | ✅ z da ponta −1,53 → −1,66 m |
| Caçamba gira | ✅ 0,22 → 0,50 rad |

### Motor

| Verificação | Resultado medido |
| --- | --- |
| Desligado, a pressão cai | ✅ 1,00 → 0,00 |
| Ligado, a pressão volta | ✅ 0,00 → 1,00 |
| Consome combustível com o uso | ✅ 98,97 % → 98,17 % em uso |

### Juntas e ruptura

| Verificação | Resultado medido |
| --- | --- |
| Esforço em uso normal abaixo do limite | ✅ maior razão esforço/limite = 22 % |
| Impacto forte rompe alguma junta | ✅ queda de 8 m rompe 9 vínculos |
| Ponto de foco e cabine finitos (caminhão e escavadeira) | ✅ foco do caminhão (0, 2,4, 0) m, da escavadeira (12, 3,0, 0) m |
| Sem NaN nem explosão | ✅ chassi y = 0,66 m, tudo finito |

Esforços medidos em repouso (última execução, em newtons):

| Vínculo | Esforço | Limite | Folga |
| --- | --- | --- | --- |
| Giro da torre | 14 357 | 220 000 | 15× |
| Dobradiça da lança | 4 057 | 160 000 | 39× |
| Dobradiça do braço | 2 707 | 120 000 | 44× |
| Dobradiça da caçamba | 5 660 | 110 000 | 19× |
| Basculante | 1 471 | 70 000 | 48× |
| Eixo-cubo (roda) | 1 668 | 80 000 | 48× |
| Cubo-roda | 6 546 | 30 000 | 4,6× |
| Munhão/roda traseira | 1 079 | 30 000 | 28× |

Leitura: em uso normal nada chega perto do limite; a roda (que carrega o peso do
caminhão) é o vínculo mais solicitado, com 4,6× de folga — coerente com "só
quebra se bater de verdade".

### Como a bancada roda

```bash
npm run check:physics
```

Por baixo: `rolldown scripts/physics-check.ts --format esm --platform node -o
.tmp/physics-check.mjs && node .tmp/physics-check.mjs`. O script sai com código 1
se qualquer verificação falhar (serve para CI).

## 4. Teste de fumaça do mundo 3D — 25 verificações ✅

`scripts/world-smoke.ts` monta o mundo em memória (sem WebGL) e confere a
topologia do que costuma quebrar o jogo antes do primeiro quadro renderizado.

| Grupo | Verificações | Resultado medido |
| --- | --- | --- |
| Terreno | 4 | heightfield com 1 089 amostras = (células+1)²; alturas finitas de −2,16 m a 3,35 m; malha com 1 089 vértices e 6 144 índices (32×32 células); `heightAt` determinístico |
| Física do mundo | 2 | colisor de heightfield criado; 0,000 m de altura no centro (área plana do canteiro) |
| Rochas | 4 | 8 corpos e 8 malhas no preset baixa; assentam em 0,5 s sem NaN; `dispose()` devolve o mundo ao estado anterior |
| Céu | 3 | sombra 512 no preset baixa; grupo de nuvens adicionado; `followTarget` sem erro |
| Câmera | 9 | órbita a 5,3 m do alvo, arrasto desloca 4,1 m, zoom muda a distância, seguir mantém 13,2 m, modo cabine a 0,00 m do assento, saída volta a orbitar a 4,9 m, y nunca negativo, matriz sem NaN |
| Entrada/config | 3 | `NEUTRAL_CONTROLS` todo zero; bindings inválidos caem no padrão; nenhum atalho perdido |

Rodar: `npm run check:world`.

## 5. Teste de fumaça da interface — 35 verificações ✅

`scripts/ui-smoke.ts` monta o DOM com jsdom, instancia HUD, menu, painel de
debug, tela de carregamento, aviso de paisagem, controles de toque, teclado,
estado de entrada e save. O que ele garante:

| Grupo | Verificações | O que cobre |
| --- | --- | --- |
| Carregamento | 2 | texto e barra de progresso reagem ao `index.html` |
| HUD | 4 | combustível/pressão/velocidade/motor, alerta de junta, mensagem neutra, tanque vazio |
| Menu | 4 | abrir/fechar, dinheiro formatado, botão de qualidade dispara o handler |
| Debug | 2 | abre e mostra FPS, corpos, juntas e ms de física |
| Paisagem | 2 | retrato bloqueia no celular, paisagem libera |
| Toque | 3 | 18 botões montados, todos com rótulo acessível, troca de máquina/ignição |
| Layout mobile (CSS) | 5 | painel direito é coluna flex (sem absolutos sobrepostos), grade de articulações, alvos ≥ 44 px, safe-area + `@container`, HUD compacto |
| Entrada | 8 | W acelera, D esterça, soltar zera, Q gira, I é ação de borda, Esc, joystick, releaseAll |
| Save | 3 | dinheiro inicial, qualidade persiste, reset volta ao padrão do aparelho |

Rodar: `npm run check:ui`.

## 6. Textos (i18n) — 82 referências ✅

`npm run check:i18n` percorre todo `src/` procurando `ptBR.a.b` e confirma que a
chave existe no objeto real de `src/i18n/pt-BR.ts`. Resultado:
**82 referências, 0 faltando.** Pega erro de digitação que apareceria como
"undefined" na tela.

Complementos conferidos por inspeção (grep, não automatizado):

- nenhum `Math.random` no código (só `core/rng.ts` com semente) — determinismo;
- nenhum `TODO`/`FIXME`/`HACK` pendente em `src/` ou `scripts/`;
- todo texto visível vem de `ptBR` (nenhuma string de interface solta).

## 6.1 Operação com o jogo inteiro — 26 verificações ✅ (correção da Etapa 2)

`scripts/operacao-check.ts` é a bancada criada para o teste que reprovou no
celular. Ela monta **o jogo** (mundo, terreno, terra, caminhão, escavadeira) e
entra pelo **joystick e pelos botões de toque** — não por comandos sintéticos.
Cada ciclo roda `update` → `physics.step` → `postStep` → `soil.update` →
`syncVisuals`, como no navegador.

### Causas confirmadas × correção (medidas, não hipóteses)

| Defeito relatado | Causa confirmada (medida) | Correção | Prova |
| --- | --- | --- | --- |
| Escavadeira não anda com o joystick | O colisor vivo da base era um cubo com atrito médio: a força aplicada no centro não vencia o atrito; medido 0,02 m em 2 s | Impulso no ponto de contato de cada esteira + `roundCuboid` + atrito combinado mínimo | `check:operacao` §1: 2,11 m para a frente, 2,20 m de ré, 41° de curva, 98° de giro no lugar em 2 s |
| Caçamba encosta e fica presa | Não era torque: com os colisores da concha desligados (só diagnóstico) ela subia até 4,78 m; com eles, ficava em 0,31 m. Era atrito dos grãos empilhados entre a casca e o chão | Grãos maiores (menos corpos), atrito 0,45, passo de liberação da casca e `shoveGrains` no levantamento | §4: corta 0,203 m³ e sobe de 0,46 m para 5,20 m; §5: 5 ciclos, 0 juntas rompidas |
| Torre gira mas a hidráulica quase não levanta o braço | Limites de curso errados (lança não descia, braço não recolhia) e **motor de velocidade sem efeito no braço**: `arm:+1`/`arm:-1` davam o mesmo movimento (queda) | Cursos −0,95..1,35 / −1,9..0,9 / −1,35..1,0 e **válvula de retenção** (curso bloqueado no ângulo em que a alavanca foi solta) | §2: solta a alavanca e a concha assenta 0,79 m e para; §5: levantou a 4,8 m carregada |
| Caçamba quebrada presa no chão e pistão virou haste cinza | Junta rompia por esforço de **batente** (comando travado) e o pistão continuava desenhado entre peças separadas | Válvula de alívio (sem dano quando travada e sem choque) + pistão com curso medido e `torn` (some ao romper) | §6: desenho = fixação (diferença 0,0 m) e, após ruptura, `torn=true`/invisível |
| Botões sobrepostos | Blocos absolutos independentes (`sys-buttons`, `cam-buttons`, “Trocar”) no mesmo canto | Uma coluna flex à direita + painel “Mais” recolhível + seletor com dois botões | §9: coluna única; auditoria de CSS no `check:ui` |
| Terra dura com torrões grandes | Grãos 0,26 m de raio e atrito 0,58 (bloqueava a concha) | Grãos 0,15–0,19 m, visual 0,38, atrito 0,45, `digRate` 0,8 m³/s | §5: 101 grãos carregados e 94 despejados nos 5 ciclos |

### Números da última execução

| Verificação | Resultado medido |
| --- | --- |
| Joystick para a frente | ✅ 2,11 m em 2 s (1,08 m/s), Δz −2,11 m |
| Joystick para trás | ✅ 2,20 m em 2 s |
| Curva com drive=1, steer=0,8 | ✅ 41° em 2,5 s |
| Giro no próprio lugar | ✅ 98°, deslocamento 0,33 m |
| Soltar o joystick | ✅ comando 0,00/0,00 m/s, 1,04 → 0,00 m/s |
| Soltar a alavanca da lança | ✅ concha 2,51 → 1,72 → 1,71 m (assenta e para) |
| Giro da torre × direção das esteiras | ✅ base variou 0,7°, torre 139° |
| Andar depois de girar a torre | ✅ 1,65 m, componente frente −1,29 m |
| Encosta e corta | ✅ 0,203 m³, dentes a 0,01 m |
| Recua e levanta | ✅ 0,46 → 5,20 m |
| Cinco ciclos | ✅ 0 juntas rompidas, 0,72 m³ manipulados |
| Carga e despejo nos ciclos | ✅ 16 grãos carregados, 16 despejados |
| Volume conservado | ✅ erro 8,2e−6 m³ = 0,0000 % do mapa e 0,00 % do volume manipulado |
| Pistões (8 poses) | ✅ desenho = fixação (diferença 0,0 m), maior comprimento 2,23 m |
| Junta rompida | ✅ `bucket` solto, pistão `torn`, invisível |
| Terra na concha | ✅ 8 grãos; 4 s depois o grão preso continua ativo |
| Controle da conversão | ✅ grão no chão fora das máquinas volta a ser voxel (25 conversões/10 s) |
| Caminhão | ✅ 11,97 m em 2,5 s (sem regressão) |
| NaN | ✅ 0 valores inválidos |
| Multitouch | ✅ drive 0,90 com o dedo no joystick e boom 1,00 no botão ao mesmo tempo; 0 eventos de toque dos controles no canvas; soltar um dedo não solta o outro |

### O que esta bancada **não** prova

- **Nada de navegador ou aparelho real.** Layout de toque foi conferido por
  auditoria do CSS (coluna flex, grade, 44 px, safe-area, `@container`) e por
  jsdom; **não** foi visto em 844×390 nem em 740×360 de verdade.
- FPS de celular. As medições são em Node/x86.
- Que os botões ficam bonitos: isso é olho no aparelho.

## 6.2 Perguntas que a correção deixou em aberto (respondidas com medida)

### 6.2.1 As três escalas do grão (e a contradição "grãos maiores")

"Grão maior" quer dizer **mais volume por corpo**, não bola maior. Comparando o
commit `5e56088` com o atual:

| | antes (`5e56088`) | agora (`773ba96`) |
| --- | --- | --- |
| raio representado | 0,10–0,12 m (média 0,11) | 0,15–0,19 m (média 0,17) |
| volume por grão (4/3πr³) | 0,0042–0,0072 m³ (média 0,0056) | 0,0141–0,0287 m³ (média 0,0206) |
| corpos para 1 m³ | ~179 | ~49 |
| diâmetro do **colisor** (2·0,72·r) | 14,4–17,3 cm | 21,6–27,4 cm |
| diâmetro **desenhado** | 20,0–24,0 cm (r cheio) | 11,4–14,4 cm (0,38·r) |
| desenho ÷ colisor | 1,39 (bola maior que o corpo) | 0,53 (bola menor que o corpo) |

Os três números citados no relatório anterior **não são a mesma grandeza**:
`0,15–0,19` é o raio representado em metros; `0,72` é a fração do raio usada no
colisor esférico; `0,38` é a fração usada no desenho. Logo o desenho **não** é
maior que o colisor: 0,38 < 0,72. Medido em Node, com grãos criados pelo
`SoilParticles`:

```
```
r=0,15 m de config → corpo r=0,108 m · colisor r=0,108 m · desenho r=0,108 m · massa 9,5 kg
r=0,17 m de config → corpo r=0,122 m · colisor r=0,122 m · desenho r=0,122 m · massa 13,8 kg
r=0,19 m de config → corpo r=0,136 m · colisor r=0,136 m · desenho r=0,136 m · massa 19,3 kg
densidade efetiva medida: 1.800 kg/m³ (antes: 560 kg/m³)
```

**Correção da Etapa 2 (rodada seguinte):** o desenho passou a ser **igual ao
colisor** e o volume/massa passaram a sair do **raio físico** (config × 0,72).
Antes o corpo ocupava 37 % do volume que declarava, ou seja, cada grão
"carregava" 8× o próprio corpo — a concha aceitava 1,6 m³ num caixote de 0,6 m³
e o material se comprimia como bloco. As medições desta seção (desenho 0,057 m,
densidade efetiva 560 kg/m³) ficam registradas como **antes**.

### 6.2.2 `shoveGrains` e `slideOut`: atalho, não criação de terra

- **Não cria nem converte nada.** `shoveGrains` percorre os grãos existentes e,
  para os que estão a até `half + 0,25 m` do volume da concha, aplica
  `applyImpulse` na direção `(p − centro da concha)` normalizada, com viés de
  +0,25 m para cima e magnitude `massa · min(0,9; 26·dt)` (≈0,43 m/s por quadro a
  60 Hz). `slideOut` faz o mesmo na direção da boca (+z local) quando o comando é
  despejar. Nenhum dos dois mexe em voxels nem no volume conservado.
- **É física real de corpos rígidos com decisão roteirizada.** O impulso entra no
  solver; o que é script é *quem* recebe e *quanto*. Ou seja: é atalho na
  modelagem do material, não teleporte de corpo.
- **O que substitui:** o escoamento de terra solta que um granulados real tem e
  uma pilha de esferas rígidas não tem. Medido no diagnóstico: com os colisores
  da concha **ligados** ela parava em 0,31 m; desligados (só diagnóstico) subia
  até 4,78 m — era a terra espremida entre a casca e o chão, travando por atrito.
  O atalho faz o papel desse escoamento. Ele não substitui o corte (a resistência
  do solo intacto continua vindo do colisor de voxels) nem o motor.

### 6.2.3 A expansão fixa para baixo (`biteDown`): removida

Removida em `7614d0c`, não justificada como exceção:

- `src/config/terra.ts` perdeu `bucketBiteDown: 0,38` e
  `bucketBiteForward: 0,15`; `src/machines/machine.ts` perdeu `DigTool.bite`;
- o bloco de amostragem em `src/world/soil.ts`
  (`for (let s = 0; s <= 2; ...) { const t = (biteDown * s) / 2; ... }`), que
  esticava o volume de corte 0,38 m **para baixo no eixo do mundo**, saiu
  inteiro;
- no lugar entrou `sweepCut(a, b, cutRadius)`: as células são testadas contra a
  **trajetória dos dentes entre dois passos**, na pose real da concha, com faixa
  de 0,24 m. Concha parada não corta: medido `0,000 m³` com as alavancas soltas
  por 1 s (`check:earth`), e o gesto real tira 0,203 m³ (`check:operacao` §4).

### 6.2.4 Válvula de retenção e válvula de alívio como decisão de projeto

| Decisão | Alternativa realista tentada | Por que não | O que ficou | Custo assumido |
| --- | --- | --- | --- | --- |
| **Retenção**: alavanca no centro bloqueia o curso em ±0,06 rad do ângulo em que foi solta | Servo de posição no motor (`configureMotorPosition`) e motor de velocidade com alvo 0 e força alta | Medido: o motor de velocidade não segurava o braço (`arm:+1` e `arm:-1` davam o mesmo movimento), e o servo de posição oscilou ±0,7 m e voltava puxando para a pose antiga | `setLimits(ângulo − 0,06, ângulo + 0,06)` quando a alavanca está no centro e limites de projeto quando há comando | É **cinemático**, não hidráulico: não escorrega devagar sob carga, não alivia pressão e "trava" de forma mais seca que um cilindro real. Medido: com a alavanca solta a concha assenta 0,31 m e fica parada (antes caía 1,39 m em 1 s) |
| **Alívio**: junta parada e **sem choque** (|Δv| < 2 m/s no passo) não acumula dano | Modelar a válvula de alívio de verdade (limitar a pressão/torque do cilindro) | O esforço que rompia vinha do contato/batente, não do motor: limitar o motor não mudaria o pico medido de 1,97 MN no pino da caçamba (limite 550 kN) | Isenção de **dano** para junta travada, com guarda de choque | Não é limitador de força: o esforço continua sendo calculado e exibido; o que muda é não virar ruptura. Impacto de verdade continua rompendo (queda e dano severo controlado passam em `check:physics`) |

## 7. Build e entrega ✅

| Verificação | Resultado |
| --- | --- |
| `npm run build` (tsc `--noEmit` + vite) | ✅ sem erro de TypeScript |
| Bundle | `dist/assets/index-*.js` 4 941 kB (gzip 1 824 kB), CSS 11,4 kB (gzip 3,1 kB) |
| `npm run dev` | ✅ responde 200 em `/` e `/src/main.ts` |
| Preview hospedado (`*.e2b.app`) | ✅ 200 com `server.allowedHosts` configurado |
| Sem dependência externa no build | ✅ HTML/CSS/JS estáticos, WASM embutido |

Aviso conhecido (não é erro): o Vite reclama de *chunk* maior que 500 kB. É o
WASM do Rapier no mesmo arquivo; melhoria planejada em `docs/ROADMAP.md`.

## 8. Aproximação da força de junta (obrigatório documentar)

O Rapier 0.21 **não expõe a força de reação de uma junta** (`ImpulseJoint` não
tem getter de impulso). A solução adotada — e aprovada na especificação como
caminho aceitável, desde que documentado — é estimar a cada passo:

```
F ≈ m_sub · |a_peça − g|  +  Σ|impulso de contato| / dt
```

- `m_sub`: massa da peça + subárvore pendurada (calculada na montagem);
- `a_peça`: Δv/dt do corpo entre dois passos;
- contato: soma dos impulsos que o solver aplicou aos colisores da peça.

Suavização: ataque 0,55 / decaimento 0,08 (o HUD não pisca; a ruptura usa o
**instantâneo**). Aviso em 75 % do limite, uma vez por episódio.

Comportamento verificado na prática:

| Situação | Estimativa | Esperado |
| --- | --- | --- |
| Peça pendurada parada | tende ao peso da subárvore | correto (a junta segura) |
| Queda livre | ~0 | correto (nada segura) |
| Pancada no chão | dispara | correto (é o que rompe) |
| Peça **apoiada** no chão | superestima (peso + reação do contato) | ⚠️ por isso a folga de 6–10× |
| Torque puro | não enxerga | ⚠️ limitação aceita nesta etapa |

**Erro observado na calibração:** com limite apertado (45 kN), a caçamba
"rompia" apoiada no chão gerando leituras de 47–84 kN para uma carga estática de
~4 kN. Conclusão registrada: limites precisam de margem de 6 a 10× a carga
estática, e o primeiro valor de cada junta foi ajustado a partir da medição
(tabela da seção 3).

## 9. Checklist manual — desktop (a executar)

Ambiente alvo: Chrome/Edge/Firefox atuais, teclado e mouse. `npm run dev` e abrir
`http://localhost:5173`.

| # | Item | Marca |
| --- | --- | --- |
| 1 | Tela de carregamento aparece e avança (WASM → cena → terreno → máquinas) | ⏳ |
| 2 | Cena monta: céu, nuvens, terreno ondulado, rochas, duas máquinas | ⏳ |
| 3 | Câmera orbita com arrasto e dá zoom com a roda | ⏳ |
| 4 | `C` liga/desliga "seguir máquina"; arrastar cancela o modo | ⏳ |
| 5 | `Z` entra/sai da visão de cabine sem atravessar o chão | ⏳ |
| 6 | `I` liga o motor: som/indicação de "Motor ligado", pressão sobe até 100 % | ⏳ |
| 7 | `W`/`S` anda e dá ré; `A`/`D` esterça; `Espaço` freia | ⏳ |
| 8 | Suspensão trabalha visivelmente ao passar nas ondulações | ⏳ |
| 9 | `V`/`B` sobe e desce a caçamba; carga (rochas) escorrega | ⏳ |
| 10 | Trocar para escavadeira no HUD; joystick/painel certo para cada máquina | ⏳ |
| 11 | `Q`/`E` gira a torre; `R`/`F` lança; `T`/`G` braço; `Y`/`H` caçamba | ⏳ |
| 12 | Pistões acompanham o movimento sem tremer | ⏳ |
| 13 | Peso em cima da caçamba/inclinado gera aviso de esforço (75 %) | ⏳ |
| 14 | Bater forte rompe junta: peça cai, alerta "Junta rompida: …" | ⏳ |
| 15 | `X` reboca/conserta a máquina ativa (some o alerta, tudo volta ao lugar) | ⏳ |
| 16 | `Esc` abre o menu e **o mundo continua rodando** (sem pausa) | ⏳ |
| 17 | Menu: trocar qualidade (baixa/média/alta) não quebra a cena | ⏳ |
| 18 | Menu: "Reiniciar canteiro" devolve rochas e máquinas ao lugar | ⏳ |
| 19 | `F3` (ou `` ` ``) abre o debug com FPS, ms de física, corpos, juntas, draws | ⏳ |
| 20 | Tanque vazio: motor morre, pressão cai, HUD mostra "Sem combustível" | ⏳ |
| 21 | Recarregar a página mantém a qualidade escolhida (localStorage) | ⏳ |
| 22 | 2 minutos jogando: sem erro no console, sem travar | ⏳ |

## 10. Checklist manual — celular (a executar)

Ambiente alvo: Android Chrome e iPhone Safari, em paisagem, mesmo Wi-Fi
(`npm run dev -- --host` + endereço *Network*).

| # | Item | Marca |
| --- | --- | --- |
| 1 | Abre pelo endereço de rede do Vite no celular | ⏳ |
| 2 | Em retrato aparece "Gire o celular para jogar"; girar libera | ⏳ |
| 3 | Carrega com qualidade **baixa** por padrão (pixelRatio ≤ 1,5, sombra 512) | ⏳ |
| 4 | Joystick esquerdo acelera/esterça com zona morta confortável | ⏳ |
| 5 | Botões da direita respondem com toque curto e longo (sem "grudar") | ⏳ |
| 6 | Alvos de toque ≥ 44 px, sem sobreposição nos cantos com notch | ⏳ |
| 7 | Multi-toque: joystick + lança ao mesmo tempo | ⏳ |
| 8 | Arrastar a cena gira a câmera sem mover a máquina | ⏳ |
| 9 | Pinça de dois dedos dá zoom | ⏳ |
| 10 | "Seguir máquina" mantém a máquina enquadrada andando | ⏳ |
| 11 | "Visão de cabine" entra/sai sem travar a câmera | ⏳ |
| 12 | Ignição, rebocar, menu e troca de máquina funcionam | ⏳ |
| 13 | Toque triplo no título abre o painel de debug | ⏳ |
| 14 | FPS estável (medir no debug: baixa deve ficar ≥ 30 FPS) | ⏳ |
| 15 | Aquecimento/bateria em 5 minutos de uso | ⏳ |
| 16 | Rotacionar durante o jogo não reinicia a partida | ⏳ |
| 17 | Safari iOS: sem zoom acidental ao tocar duas vezes | ⏳ |
| 18 | iPhone com notch: HUD não fica embaixo do recorte (`viewport-fit=cover`) | ⏳ |


## 11. Etapa 2 — terra escavável (29 verificações ✅)

`scripts/earth-check.ts` monta o mundo do jogo em Node (mesma `Terrain`, mesmo
`Physics` com Rapier de verdade), escava com uma caixa fixa no lugar da concha e
mede. Roda com `npm run check:earth` e sai com código 1 se algo falhar.

### 11.1 Resultado dos nove testes obrigatórios

| # | Teste obrigatório | Resultado medido |
| --- | --- | --- |
| 1 | Escava só dentro da concha | 38 células removidas, **0** fora do volume da ferramenta (pior excesso 0,000 m); taxa **0,52 m³/s** (limite 0,5) |
| 2 | Grão parado vira voxel | 1 grão → **0** após 1,5 s + folga; volume devolvido 0,00305 m³ (esperado 0,00305) |
| 3 | Voxel escavado volta a ser partícula | 38 partículas com 0,313 m³; assentaram (0 ativas, 50 conversões); reescavar gerou 60 partículas novas |
| 4 | Volume conservado em 2 % em 300 passos | 4215,188 → 4215,188 m³ (**erro 0,0000 %**) |
| 5 | Orçamento nunca ultrapassado | 700 grãos criados, pique **600** ativos com orçamento 600 |
| 6 | Torrão quebra só acima do limite | 0 quebras com 0,3 m/s por passo; **3** quebras com 6 m/s; volume conservado |
| 7 | Sem NaN | 0 valores inválidos (posição, velocidade, volume, contadores) |
| 8 | Reconstrução por quadro dentro do limite | máx **2** chunks/quadro (limite 2 na qualidade baixa), pior fila 2 sujos |
| 9 | Nenhuma terra sai do mapa | perdas **0,00e+0 m³** (fora do mapa 0, dentro do quadrado 0) |

Outras 20 verificações da mesma bancada: grade 160×32×160 com célula de 0,25 m,
chunks 10×2×10 de 16³, bordas limpas, terra em volta do buraco continua sólida,
grão de teste nasceu, volume do grão voltou para a grade, escavação cobriu a área,
sem NaN nos contadores, bordas do quadrado sem terra, terra despejada dentro do
quadrado — e o bloco da seção 11.1.1, com a escavadeira de verdade.

### 11.1.1 Escavadeira de verdade (não é caixa de teste)

Os nove testes acima usam uma caixa fixa no lugar da concha, para poder medir.
Este bloco usa a **mesma classe `Excavator` do jogo** (motor diesel, juntas, HUD
de esforço) num mundo próprio, e roda o gesto do jogador:

| Etapa do gesto | Resultado medido |
| --- | --- |
| Alavancas soltas por 1 s | **0,000 m³** escavados (concha parada não come o chão) |
| Sobe, abre, desce, estica o braço, enche | **1,26 m³** escavados em ~7,5 s (0,17 m³/s) |
| Terra no colo da concha | **34 grãos** (0,19 m³) |
| Levanta carregada | concha de 0,22 m para **1,07 m**, 34 grãos, **0 juntas rompidas** |
| Abre para despejar | 34 → **14 grãos** na concha |
| Volume total na manobra | 4215,188 → **4215,188 m³** (0,0000 %) e perdas **0,00 m³** |

Isso corrigiu três defeitos que só apareceram com a máquina real (e que a caixa
de teste escondia): a concha não conseguia chegar em nenhuma célula, ela abria
para o lado errado (a boca ficava longe da máquina, então a terra era empurrada
para fora) e a junta da concha rompia em uso normal (pico medido de 367 kN contra
o limite antigo de 110 kN).

### 11.2 Números de desempenho medidos (Node, x86 — **não é celular**)

| Situação | Partículas ativas | Passo de física |
| --- | --- | --- |
| Parado, tudo convertido em voxel | 0 | 0,26 ms |
| Ciclo 1 s escavando + 2 s parado | 20 – 150 | 1,5 – 5,4 ms (pior quadro 15,8 ms) |
| Carga do preset baixa (600 grãos) | 588 | **4,3 ms** (7,3 µs por partícula) |
| Pilha socada dentro do buraco | ~300 | 9 – 13 ms |

`rebuildAll()` na carga: **125 ms** para 200 chunks. Reconstruir 2 chunks por
quadro: **≤ 1 ms**.

**Leitura honesta:** 600 partículas é o teto do preset baixa e não cabe num
celular a 60 Hz (o aparelho é ~2–4× mais lento que este ambiente). O jogo reduz
o orçamento sozinho quando o FPS cai abaixo de 30 **ou** a física passa de 8 ms,
até o piso de 150, e mostra "orçamento reduzido" no painel de debug. A
recomendação registrada é manter o preset baixa no celular.

### 11.3 Campos para anotar (preencher no aparelho)

| Campo | Desktop | Celular |
| --- | --- | --- |
| Aparelho / navegador / versão | | |
| Qualidade usada | | |
| FPS no painel de debug (parado) | | |
| FPS escavando | | |
| Partículas ativas / orçamento | | |
| Tempo de carregamento até o jogo | | |
| Já apareceu "orçamento reduzido"? | | |

### 11.4 Checklist Etapa 2 — desktop (10 itens)

| # | Item | Marca |
| --- | --- | --- |
| 1 | `Tab` troca caminhão ↔ escavadeira; a máquina que sai **fica parada no lugar** | ⏳ |
| 2 | Câmera passa para a máquina nova sem "voar" pelo mapa | ⏳ |
| 3 | Botão "Trocar" do HUD faz o mesmo e tem 44 px+ de alvo | ⏳ |
| 4 | Escavar com a concha abre buraco no chão (chão não "volta" por cima) | ⏳ |
| 5 | Terra sai da concha como grãos e torrões e forma monte | ⏳ |
| 6 | Levantar e girar com terra na concha: parte da terra cai, parte fica | ⏳ |
| 7 | Despejar em outro lugar: o monte fica e depois assenta no chão | ⏳ |
| 8 | Torrão grande se desfaz quando cai de altura | ⏳ |
| 9 | Debug mostra partículas, torrões, chunks refeitos, conversões, ms de física e FPS | ⏳ |
| 10 | 2 minutos escavando: sem erro no console, sem travamento, FPS ≥ 30 | ⏳ |

### 11.5 Checklist Etapa 2 — celular (8 itens)

| # | Item | Marca |
| --- | --- | --- |
| 1 | Botão "Trocar" visível o tempo todo, sem sobrepor joystick/botões | ⏳ |
| 2 | Trocar de máquina responde ao toque e a outra continua no lugar | ⏳ |
| 3 | Escavar com joystick + lança/braço/caçamba ao mesmo tempo (multi-toque) | ⏳ |
| 4 | Toque triplo no título abre o debug; toque triplo de novo fecha | ⏳ |
| 5 | Escavar 30 s: FPS ≥ 30 no debug (anotar valor real) | ⏳ |
| 6 | Partículas ativas no debug ficam dentro do orçamento mostrado | ⏳ |
| 7 | Terra assenta e o buraco/monte permanecem depois de andar para longe | ⏳ |
| 8 | 5 minutos escavando: sem travamento, telefone não esquenta além do normal | ⏳ |

### 11.6 Checklist — instalar como app no iPhone (PWA)

Instalado por Safari → Compartilhar → **Adicionar à Tela de Início** (ver README).

Endereço de teste: **https://pauloandresouza888-pixel.github.io/Plan/** (Pages com
*Source: GitHub Actions*). A entrega dos arquivos já foi conferida em 11/12/2026:
a página responde com o shell do jogo ("Obra Torta"), e `manifest.webmanifest` e
`sw.js` são servidos a partir de `/Plan/`. O que **não** foi feito é abrir o link
num iPhone de verdade — é exatamente o que os itens abaixo cobrem.

| # | Item | Marca |
| --- | --- | --- |
| 1 | O ícone aparece na tela inicial com a arte da concha e o nome "Obra Torta" | ⏳ |
| 2 | Abre pelo ícone em **tela cheia** (sem barra de endereço do Safari) | ⏳ |
| 3 | Abre em paisagem e mostra o aviso de girar quando na vertical | ⏳ |
| 4 | HUD não fica embaixo do notch/ilha (safe area) | ⏳ |
| 5 | Depois de carregar uma vez, abre com o Wi-Fi desligado (modo offline) | ⏳ |
| 6 | Fecha e reabre pelo ícone: volta a funcionar (sem tela branca) | ⏳ |

## 12. Itens "passou com problema" (ressalvas conhecidas)

| Item | Ressalva | Situação |
| --- | --- | --- |
| Roda do caminhão | colisor é **esfera** (malha continua cilíndrica). Necessário: com cilindro o caminhão parado andava 0,24 m em 10 s | ⚠️ aceito, documentado |
| Tecla de debug | especificação pedia `D`; `D` é "virar à direita", então debug ficou em `F3`/`` ` `` | ⚠️ desvio justificado |
| Estimativa de força | superestima com peça apoiada; limites com folga grande | ⚠️ ver seção 7 |
| Giro da torre | precisou 60 000 N·m e caçamba sem encostar no chão para girar em teste | ⚠️ corrigido no código |
| Reabastecimento | `X` reboca e enche o tanque de graça (atalho de teste) | ⚠️ economia real na Etapa 3 |
| Sem pausa | menu não pausa o mundo (é o especificado) | ⚠️ pode incomodar em jogo real |
| Bundle 5,0 MB | primeiro carregamento em 3G/4G pode demorar | ⚠️ code splitting no roadmap |
| Física da terra | 600 partículas custam 4,3 ms aqui e não cabem em celular a 60 Hz; auto-tune reduz até 150 | ⚠️ medido em Node, a confirmar no aparelho |
| Colisor dos grãos | esfera de 0,72 do raio (0,10–0,12 m) para o empacotamento exigido ser possível | ⚠️ decidido e documentado na SPEC |
| Terra atravessando o chão | partículas rápidas passavam pelo trimesh (sem espessura); resolvido com teto de 6 m/s, CCD ligado por partícula rápida e rede de segurança que devolve o volume | ⚠️ corrigido na bancada |
| Caçamba apoiada no chão | com a concha aberta e mais pesada, o teste de física precisa acionar a caçamba no sentido que tem folga (o batente de 0,5 rad é alcançado apoiada) | ⚠️ teste ajustado, comportamento do jogo normal |
| Concha × chunks de voxel | a concha **não** colide com o chão escavável (senão nunca entra nele); continua colidindo com terra solta, rochas e terreno. Se a junta romper, a colisão volta | ⚠️ decidido e documentado na SPEC §6.1 |
| Volume de escavação | é o volume da concha + mordida dos dentes (0,38 m para baixo no mundo, 0,15 m para a boca), não só o interior: só o interior nunca alcançava uma célula | ⚠️ desvio justificado e medido |
| Escavar exige comando | sem alavanca acionada a concha não remove nada (evita a máquina afundar sozinha com o peso) | ⚠️ regra de projeto |

## 13. Como repetir os testes

```bash
npm install
npm run check          # i18n + mundo + interface + física + terra, tudo em Node
npm run check:earth    # só a bancada de terra escavável (22 verificações)
npm run build          # precisa terminar sem erro de TypeScript
npm run dev -- --host  # abrir no desktop e no celular pela rede
```

Para os checklists manuais: marcar cada linha com ✅ / ⚠️ / ❌ conforme observar,
e anotar aparelho, navegador e versão na linha correspondente.

**Rodada 3 (12/12/2026):** o fator 0,72 foi absorvido no próprio raio. Os dois
fatores (`grainColliderScale`, `grainVisualScale`) passaram a **1** e
`grainRadiusMin/Max` = **0,108 / 0,137 m** é o raio **físico** do corpo. Motivo
medido: na quebra de torrão o raio físico era multiplicado de novo por 0,72, e
cada divisão perdia 1 − 0,72³ = 63 % do volume — origem dos 8–10 % que sumiam
sem constar em `losses`. Medição de bancada depois da correção:

```
r config 0,108 m → corpo r=0,108 · colisor r=0,108 · desenho r=0,108 · 0,0053 m³ · 9,5 kg
r config 0,137 m → corpo r=0,137 · colisor r=0,137 · desenho r=0,137 · 0,0108 m³ · 19,4 kg
densidade efetiva 1.800 kg/m³
```

Detalhes em `docs/RELATORIO-CORRECAO-ETAPA2-RODADA3.md`.

**Rodada 5 (12/12/2026) — textura e relevo.** `npm run check` continua
**139 PASSAM / 0 FALHAM**. `MeshStandardMaterial` com albedo (tom) + normal +
rugosidade gerados do mesmo campo de altura; grão e torrão usam a mesma textura;
o topo do solo deixou de ser grama (pátio de obra). Custo da textura medido:
**~110 ms uma vez por página** (256² × 3 mapas). Vista de bancada:
`CLOSE=1 node .tmp/render.mjs` e `TOP=1 node .tmp/render.mjs`.

**Rodada 4 (11/12/2026) — malha suave e corte parcial.** `npm run check` =
**139 PASSAM / 0 FALHAM**. O que mudou de número, medido:

```
malha (probe)        33 329 vértices · 58 250 triângulos · ~1 ms/chunk em jogo ·
                     0 degenerados · topo média 0,127 m (meia célula)
malha (imagem)       0 fresta de céu entre chunks (era 0,15 m a cada 4 m)
operação · corte      0,790 m³ num gesto (dentes a 0,19 m, concha a 0,54 m)
operação · levanta    concha 0,54 -> 8,39 m (recolher braço + 300 quadros de lança)
operação · 5 ciclos   0,96 m³ manipulados, 0 juntas rompidas
terra · máquina real  0,749 m³ · 48 grãos na concha · sobe 0,61 -> 8,04 m com 47
terra · despeja       47 -> 0 grãos (medido no alto, antes de baixar a concha)
volume                4215,188 m³ invariante nas 4 seções
```

Dois gestos de teste estavam com o **sinal errado** e foram corrigidos medindo, não
afrouxando o critério: `armDown` (braço para fora) empurra a concha **para baixo**
e a prendia no buraco — o gesto de saída é recolher o braço; e a contagem de grãos
"na concha" tem de ser feita com a concha **no alto** (embaixo a caixa de medida
pega o monte: medido 50 → 55 ao baixar).
