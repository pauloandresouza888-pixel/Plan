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
> desenvolvimento (resposta HTTP), a bancada de física em Node e o teste de
> fumaça de interface em Node + jsdom. Renderização (WebGL), toque real,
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
npm run check:i18n     # 70 referências de texto conferidas contra pt-BR.ts
npm run check:world    # 25 verificações de terreno/rochas/céu/câmera
npm run check:ui       # 30 verificações da interface/entrada em jsdom
npm run check:physics  # 23 verificações de física em Node (simulação real)
npm run check          # as quatro em sequência (78 verificações)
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

## 5. Teste de fumaça da interface — 30 verificações ✅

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
| Toque | 3 | 15 botões montados, todos com rótulo acessível, troca de máquina/ignição |
| Entrada | 8 | W acelera, D esterça, soltar zera, Q gira, I é ação de borda, Esc, joystick, releaseAll |
| Save | 3 | dinheiro inicial, qualidade persiste, reset volta ao padrão do aparelho |

Rodar: `npm run check:ui`.

## 6. Textos (i18n) — 70 referências ✅

`npm run check:i18n` percorre todo `src/` procurando `ptBR.a.b` e confirma que a
chave existe no objeto real de `src/i18n/pt-BR.ts`. Resultado:
**70 referências, 0 faltando.** Pega erro de digitação que apareceria como
"undefined" na tela.

Complementos conferidos por inspeção (grep, não automatizado):

- nenhum `Math.random` no código (só `core/rng.ts` com semente) — determinismo;
- nenhum `TODO`/`FIXME`/`HACK` pendente em `src/` ou `scripts/`;
- todo texto visível vem de `ptBR` (nenhuma string de interface solta).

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

## 11. Itens "passou com problema" (ressalvas conhecidas)

| Item | Ressalva | Situação |
| --- | --- | --- |
| Roda do caminhão | colisor é **esfera** (malha continua cilíndrica). Necessário: com cilindro o caminhão parado andava 0,24 m em 10 s | ⚠️ aceito, documentado |
| Tecla de debug | especificação pedia `D`; `D` é "virar à direita", então debug ficou em `F3`/`` ` `` | ⚠️ desvio justificado |
| Estimativa de força | superestima com peça apoiada; limites com folga grande | ⚠️ ver seção 7 |
| Giro da torre | precisou 60 000 N·m e caçamba sem encostar no chão para girar em teste | ⚠️ corrigido no código |
| Reabastecimento | `X` reboca e enche o tanque de graça (atalho de teste) | ⚠️ economia real na Etapa 3 |
| Sem pausa | menu não pausa o mundo (é o especificado) | ⚠️ pode incomodar em jogo real |
| Bundle 4,9 MB | primeiro carregamento em 3G/4G pode demorar | ⚠️ code splitting no roadmap |

## 12. Como repetir os testes

```bash
npm install
npm run check          # i18n + mundo + interface + física, tudo em Node
npm run build          # precisa terminar sem erro de TypeScript
npm run dev -- --host  # abrir no desktop e no celular pela rede
```

Para os checklists manuais: marcar cada linha com ✅ / ⚠️ / ❌ conforme observar,
e anotar aparelho, navegador e versão na linha correspondente.
