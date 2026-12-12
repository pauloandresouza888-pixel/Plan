# Terra de obra — rodada 5 (textura, relevo e pátio sem grama)

**Data:** 12/12/2026 · **branch:** `arena/6997f368-plan` · **suíte:** 139 PASSAM / 0 FALHAM

Referência do pedido: fotos de escavadeira trabalhando em pátio de terra — chão
**de terra batida**, torrões soltos, marcas de esteira, concha cheia de torrão e
despejo em penca. O que existia antes era cor lisa com uma textura de 128 px
quase sem relevo: a malha era suave, mas o chão continuava com cara de massinha.

## 1. O que mudou

| Antes | Agora |
| --- | --- |
| `MeshLambertMaterial` (não aceita relevo) | `MeshStandardMaterial` com **normal map** e mapa de rugosidade |
| textura 128 px, tom quase liso | textura **256 px** por campo de altura, com torrões, farelo, pedrisco e marcas de esteira |
| cor da terra vinha só do vértice | textura é **tom** (claro/escuro) e a cor vem do vértice (topo seco × fundo úmido) — sem pintar duas vezes |
| topo do solo era **grama** (`0x8fc15c`) | topo é **terra batida** (`0xb98a60` → `0x97703f` com a profundidade). A área escavável virou o pátio de obra; a grama continua no anel de terreno em volta |
| grão/torrão com cor chapada | grão e torrão usam **a mesma textura** da malha (`getSoilTextures`) |

## 2. Como a textura é feita

Campo de altura em 256², repetível, com três camadas de torrão
(`clodField`: grade de células com centro, raio e tom sorteados), farelo fino,
pedrisco e uma mancha de baixa frequência que diz onde há torrão e onde a terra
foi raspada. Desse campo saem três mapas:

- **albedo**: só valor (cinza quente, média ~0,62) com uma pitada da luz do relevo;
- **normal**: estilete de 2 px sobre o campo de altura;
- **rugosidade**: seco (rugoso) × úmido (menos rugoso).

Custo medido (Node, x86): **~110 ms** para gerar os três mapas uma vez por página
(`scripts/_bench-textura.ts`). É carga, não é por quadro.

Duas decisões que vieram da bancada de imagem, não de palpite:

1. Grão fino e farelo **fora** da altura. Em 256 px eles viram ruído de normal e
   a terra ficava granulada como areia de filtro.
2. Assar a sombra do torrão no albedo deixava a terra com cara de **feijão**.
   Quem mostra o torrão é o normal map com a luz da cena; o albedo só carrega tom.

## 3. Bancada de imagem (`scripts/_render-malha.ts`)

Renderiza a malha e a textura em PNG com z-buffer — sem navegador aqui, é o único
jeito de olhar. Três vistas: `TOP=1` (de cima, mede fresta), `CLOSE=1` (perto, na
distância do jogador) e a padrão.

![Pátio de terra, vista larga](img/terra-rodada5-largo.png)

![Perto do buraco](img/terra-rodada5-perto.png)

![Textura 2×2 (costura)](img/terra-rodada5-textura.png)

## 3b. Segunda passada (mesmo dia): grão vira fragmento

Retorno do usuário: "continue até chegar nessa foto". O que mudou depois de olhar
a bancada com a **cor real do vértice** (antes o renderizador usava cor fixa e
enganava o julgamento):

- **Grão e torrão deixaram de ser esfera**: `IcosahedronGeometry` com vértices
  deslocados (mesmo deslocamento por posição, senão a face abre) e achatamento no
  eixo y. Bolinha perfeita lê como bolha; pedaço de terra tem quina.
- **Cada grão tem achatamento e tom próprios** (`sx/sy/sz/tint` sorteados no
  nascimento) e o tom vai por instância (`setColorAt`). A carga da concha parava
  de parecer um bloco de cor única.
- **Textura aterrada**: torrão grande virou exceção (camadas 30/68 em vez de
  11/26), farelo domina, relevo mais suave (`normalScale` 0,55) e o albedo passou
  para média ~0,8 — com a cor do vértice por cima, a terra ficou marrom de obra em
  vez de areia clara.
- **Cor**: topo `0xac8563`, fundo `0x71503a`.
- O renderizador da bancada agora interpola a **cor do vértice de verdade**
  (barycêntrica) em vez de uma aproximação fixa — foi o que revelou que a
  primeira versão estava clara demais.

## 3c. Terceira passada: poeira e sombra de contato

Duas coisas que a foto tem e o jogo não tinha:

- **Poeira** (`src/world/dust.ts`): nuvem de esferas de baixa contagem, nascida
  quando a terra cai/assenta. Medido na bancada: **44 nuvens** no despejo de
  2 m³, **pico de 21 vivas** com teto de 26 (não vira fumaça).
- **Sombra de contato**: disco com alfa radial embaixo de cada grão/torrão que
  está perto do chão (o projeto não tem SSAO). Medido: **pico de 237 sombras**
  no mesmo despejo.

O sorteio do desenho usa gerador **próprio** (`nextRandom`): se ele consumisse o
RNG da terra, mudaria o resultado da física — foi o que aconteceu na primeira
tentativa (1 quebra de torrão "do nada" no teste).

## 3d. Experimento: monte com perfil de monte (não deu)

A foto mostra pilha cônica. Medido no projeto, 2 m³ despejados viram uma lâmina
de **0,50 m de altura, raio 2,50 m, ângulo de repouso 7°**. Tentei quatro
caminhos, todos medidos, todos revertidos:

| Tentativa | Ângulo | Efeito colateral medido |
| --- | --- | --- |
| atrito do grão 0,35 → 0,9 (média) | 6° | concha parava de despejar (91 → 118 grãos) |
| atrito 0,6 | — | despejo parcial (159 → 98), concha não subia |
| assentamento mais rápido (1,5 → 0,8 s) | 8° | despejo pior (0 grãos) |
| grão que bate no chão vira voxel na hora | 1° | monte ainda mais raso |

Conclusão honesta: com grãos esféricos e sem **coesão** (o Rapier não tem
coesão entre corpos), terra solta escorre. Para chegar ao perfil da foto o
caminho é torrão maior e menos grão fino (`clodFraction` para cima) ou corpos
compostos com juntas — não é ajuste de constante. Fica registrado como
diferença conhecida, não como "resolvido".

## 3e. Rodada 7: mistura de torrão, terra voando do dente e — o principal — o monte era artefato

Três mudanças de física e uma descoberta que muda a leitura de tudo o que foi
medido antes.

**1. Mistura mais grossa.** `clodFraction` de 0,18 para **0,45**: quase metade
dos corpos que a pá solta é torrão (corpo composto de 2–6 esferas), não grão
redondo. Mesma bancada de 2 m³: **330 corpos, 166 torrões** (antes 255 corpos).

**2. Terra voando do dente para a concha.** `digFlyShare = 0,15`: 15 % do
volume cortado nasce **no dente** com velocidade rumo ao centro da concha, em vez
de nascer dentro do volume da concha. É o que a foto mostra: a terra não
"aparece" na colher, ela é arrancada e jogada para dentro.

**3. Marca de esteira gravada no chão.** `soilField.compactAt` grava
compactação (0–255) na célula de topo por onde a esteira passou;
`soilMesh` escurece a célula em até 22 %. `soil.markTracks` roda no laço do
jogo com os contatos reais das esteiras. Teste novo na bancada de operação:
**171 células marcadas, marca máxima 255/255** ao andar e girar.

**4. O monte de 0,5 m / 5° era artefato da bancada, não do jogo.** A bancada
`(a)` despejava os ~330 corpos **num único quadro**, no mesmo ponto: o solver
resolvia centenas de interpenetrações e explodia o material para os lados. O
ângulo de repouso medido (5°) e a "lâmina" de 0,50 m não descreviam a física.
Corrigido em três frentes:

| Correção | O que estava errado | Medida depois |
| --- | --- | --- |
| despejo em lotes de 1/60 s, boca espalhando 0,9 m | 330 corpos no mesmo quadro | 2,000 m³ entregues (antes 0,763 m³: o corpo que não cabia no lote era perdido) |
| `addVolumeNear` escorrega para o vizinho mais baixo antes de subir | grão que assentava em célula cheia era empurrado 1 voxel para cima → **agulhas de 5 m** com 2 m³ | altura 0,50 m, sem agulha; perfil de monte, não de torre |
| câmera da bancada de imagem aproximada no monte | a 11 m de distância um monte de 0,5 m sumia | `.tmp/monte.png` mostra o monte |

Perfil medido agora (2 m³, mesma mistura de torrão):

| Altura da queda | Raio | Altura | Ângulo de repouso |
| --- | --- | --- | --- |
| 2,0 m (bancada antiga) | 2,00 m | 0,50 m | **9°** |
| 0,8 m (altura de concha basculhando) | 1,70 m | 0,75 m | **22°** |

A diferença entre as duas linhas é física e faz sentido: cair de 2 m chega ao
chão a 6,3 m/s e espalha; de 0,8 m, a 4 m/s, o material empilha. Mesmo assim
**22° ainda é menos que os ~30–35° de terra solta real**: grão esférico sem
coesão e sem resistência ao rolamento escorre. Fica como diferença conhecida.

Números da rodada: `npm run check` **140 testes, 0 falhas**; `check:earth`
1,057 m³ escavados, 70 grãos (0,39 m³) na concha, sobe 0,51 → 7,87 m com 67
grãos, despeja 67 → 0, volume 4 215,188 m³ invariante, perdas 0,00 m³;
`check:operacao` sem junta rompida; 0 NaN.

## 4. O que ainda não é igual à foto

- **Não é varredura**: é textura procedural. Torrão de 1–2 cm com sombra de
  contato e pedra real precisaria de mapa/asset — o pedido era sem asset externo.
- **Marcas de esteira** agora são gravadas pela passagem real das esteiras
  (compactação escurecendo a célula de topo), mas são **mancha de célula de
  0,25 m**, não o desenho de elos da foto.
- **Monte/pilha**: a forma vem do material físico (grãos e torrões), sem arte
  dedicada de pilha.
- WebGL, FPS e toque reais continuam **sem medição** neste ambiente: o que há é
  CPU da textura (~110 ms uma vez) e da malha (~1 ms por chunk).
- A foto tem **sombra de contato** de torrão (contato do grão com o chão) e
  oclusão; sem SSAO/contato por partícula, o grão fica "colado" no chão.
- Despejo em **penca contínua**: hoje sai como grãos independentes (com poeira
  por cima), não como um fluxo coeso.

## 5. Números da rodada (mantidos)

```
terra · máquina real  0,749 m³ · 48 grãos na concha · sobe 0,61 -> 8,04 m com 47
terra · despeja       47 -> 0 grãos
operação · corte      0,790 m³ · sobe 0,54 -> 8,39 m · 5 ciclos, 0 juntas rompidas
volume                4 215,188 m³ invariante
malha                 33 329 vértices · 58 250 triângulos · 0 fresta entre chunks
```
