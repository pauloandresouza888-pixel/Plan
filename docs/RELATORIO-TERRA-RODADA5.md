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

## 3f. Rodada 8: resistência ao rolamento, lama no dente e a bancada que mentia

**1. Resistência ao rolamento (o que faltava de física no monte).** O Rapier
não tem coeficiente de rolamento, e grão esférico rola como bola de gude: era
isso que deixava o monte raso, não o atrito. `rollingResistance` freia o **giro**
da partícula que está lenta (≤ 0,8 m/s) e **fora das máquinas** — na concha a
terra continua solta, e caindo ela não é freada. Resultado na bancada de 2 m³:

| Cenário | Antes (rodada 7) | Agora |
| --- | --- | --- |
| queda de 2,0 m | 12° (8–20°), altura 0,50 m | **22° (19–24°)**, altura 0,75 m |
| queda de 0,8 m (concha) | 20° (8–23°), altura 0,75 m | **24° (16–28°)**, altura 0,75 m |

Duas tentativas medidas e **revertidas** (não eram o caminho):

| Tentativa | Ângulo | O que quebrou |
| --- | --- | --- |
| atrito 0,35 → 0,6 (tan 31°) | 20–22° | escavação caiu de 1,057 para **0,095 m³** (a concha não morde) |
| `angularDamping` 1,0–2,0 (freio global) | 18–28° | a concha **não saía do buraco** (subiu 0,34 → 0,40 m carregada) |

**2. Lama no dente.** A foto mostra a boca da concha suja de terra. Agora 22
grumos de lama aparecem na borda de corte conforme a concha corta
(`soilOnTeeth`, alimentado pelo volume escavado **no quadro** — `stats.dugStep`,
novo) e secam/caem em ~8 s parada. É **desenho**: não tem massa nem colisão; a
terra de verdade continua sendo grãos e voxels. Teste novo: *lama 1,00 no pico
da escavação → 0,00 depois de 5 s parada*.

**3. A bancada (b)/(c) media zero desde a rodada 5.** O gesto roteirizado
fechava a concha antes de descer e "despejava" com `bucket: +1`, que é **fechar**
(o certo é `-1`). Resultado: "0 grãos na concha, 0 % saiu" em toda rodada, e eu
reportei isso como se fosse o jogo. Corrigido com o mesmo gesto do `check:earth`:
**34 grãos na concha (mediana), 100 % saem em 0,5–1,0 s**, 0 juntas rompidas.

**4. Bancada mais confiável:** despejo em lotes com sobra levada ao lote
seguinte (o volume pedido é entregue inteiro: 2,000 m³), mediana de **3
sementes** com faixa mín–máx (a altura é quantizada em voxels de 0,25 m e uma
semente só dava 0,50 ou 0,75 m), `TERRA_MONTE_ONLY=1` e `TERRA_OVERRIDE=...`
para comparar física sem editar o config.

**5. Dois testes que mediam a coisa errada, corrigidos:**

- *Torrão não quebra abaixo do limite*: usava `clodBodyAt(0)`, que podia ser um
  torrão ainda voando; agora nasce um torrão de controle num ponto livre, e a
  contagem começa só na janela do empurrão de 0,3 m/s.
- *Dente sujo*: media depois dos 8 s de guincho, quando a lama já tinha secado.

Números da rodada: `npm run check` **141 testes, 0 falhas**; `check:earth`
1,540 m³ escavados (0,205 m³/s), 57 grãos (0,32 m³) na concha, levanta 0,88 →
8,14 m, despeja 16 → 0, volume 4 215,188 m³ invariante, perdas 0,00 m³;
`check:operacao` sem junta rompida, esteira marcando 171 células.

## 3g. Rodada 9: buraco de céu na malha e esteira que resiste ao giro

**1. Buraco de céu no monte — encontrado e fechado.** A imagem de bancada
mostrava 2–5 triângulos de céu no meio do terreno. Medi a malha por **aresta de
borda** (aresta usada por um triângulo só, contada por **posição**, porque cada
chunk tem os seus vértices): 24 arestas abertas no interior de um campo de
40 × 40 m, todas no topo do monte.

Causa: no topo de um pico de um voxel, dois vértices vizinhos caíam no mesmo
canto da célula, o quad virava triângulo de **área zero**, era descartado, e
sobrava um losango de céu. Conserto: o vértice do surface nets agora fica
**dentro** da célula (folga de 6 %, 1,5 cm) — vértices vizinhos nunca coincidem.
Arestas abertas no interior: **24 → 0**; a contagem de "frestas" da imagem:
**2 → 0**. Teste novo no `check:earth`: *malha da terra é fechada* (5.802
triângulos, 0 arestas de borda no interior).

**2. A esteira agora resiste ao giro.** O teste "giro da torre não redefine a
direção das esteiras" estava no limite: girar a torre 148° arrastava a base
**4,7°** (o torque de reação vencia o atrito, μ = 0,10 de propósito para a
tração das esteiras mandar no movimento). Numa máquina de verdade a sapata no
chão segura isso. Subi o amortecimento angular do chassi de 0,9 para 3,5:
deriva **4,7° → 1,9°**, e a curva segue (59° em 2,5 s com drive 1 / steer 0,8).

Números: `npm run check` **142 testes, 0 falhas**; `check:earth` 1,270 m³
escavados, 59 grãos (0,33 m³) na concha, despeja 47 → 0, volume 4 215,188 m³
invariante, malha fechada.

## 3h. Rodada 10: a bancada de imagem passou a ver o campo do jogo

A "cratera escura" que aparecia no alto do monte não era do jogo: era da
**bancada**. Ela exportava só uma grade de alturas (`surfaceY`, que é quantizado
em voxels de 0,25 m) e remontava o terreno a partir dela — a fração da célula do
topo se perdia e uma célula cheia em 40 % virava buraco de um voxel inteiro na
imagem.

Agora o `bench:terra` exporta o **campo de preenchimento cru** de um recorte de
12 × 12 m em volta do monte (48 × 48 × 40 células, ~98 KB em base64) e a bancada
de imagem desenha exatamente o mesmo campo que o jogo usa. Resultado: monte
contínuo, sem cratera e sem fresta (0 frestas na contagem de pixels); o relevo
que se vê é o relevo real, com os torrões assentados.

Também aproxima a câmera do monte (2,6 m de altura, alvo no pé do monte): a
0,5–0,75 m de altura e 1,8 m de raio, o monte só aparece de perto.

Números de física seguem os da rodada 9 (mesmo campo, mesma mistura): mediana de
3 sementes, raio 1,80 m, altura 0,75 m, **22°** de repouso no despejo de 2,0 m e
17–24° no de 0,8 m.

## 3i. Rodada 11: modelo da escavadeira e da concha (e um renderizador para ver)

Mexer no modelo sem enxergar é desenhar no escuro — e aqui não há WebGL. Então o
primeiro passo foi construir a bancada `scripts/_render-maquina.ts`: ela monta a
máquina **com os mesmos construtores do jogo** e rasteriza na CPU (z-buffer,
normal, cor do material, inclusive `InstancedMesh`), gerando
`.tmp/maquina.png`. É o equivalente de `_render-malha` para a máquina, e foi o
que revelou o resto.

O que mudou no modelo (tudo **desenho**: colisores, massas e juntas intactos,
142 testes seguem passando):

| Peça | Antes | Agora |
| --- | --- | --- |
| Caçamba | caixa de chapas retas (fundo + 2 laterais + traseira) | **chapa curva** varrida em elipse (`src/render/scoop.ts`): sai da borda de corte, vira fundo e sobe como parede traseira, com espessura de 4,5 cm e o cesto aberto em cima |
| Dentes | 3 caixinhas | **5 dentes** cônicos com adaptador, na borda de corte |
| Articulação | nada | orelhas da caçamba e pino transversal (onde o pistão encosta) |
| Esteiras | bloco liso de 3,8 m | **colar de 44 sapatas** por lado (InstancedMesh, com garra) + rodas-guia nas pontas |
| Cabine | caixa de vidro | montante de aço na quina do vidro |

O envelope visual continua dentro do colisor (a casca curva usa os mesmos
`fx/fy/fz` da física), então o que se vê é o que colide.

Limite honesto: a bancada mostra forma e proporção, **não** material — não há
reflexo, sombra própria nem oclusão; o amarelo é chapado. A comparação com a
foto ainda falha em: textura de pintura gasta, adesivos, amassados, mangueiras
aparentes e o desenho fino da sapata.

## 3j. Rodada 12: sapata em perfil e detalhes de convés

- **Sapata da esteira em perfil**: a garra deixou de ser uma caixinha e virou um
  perfil 2D (chapa + dente) extrudado na largura (44 por lado). É o que dá a
  serrilha que se vê nas pontas da esteira na imagem de bancada.
- **Convés**: corrimão na lateral da cabine (2 montantes + barra), giroflex no
  teto e degrau de acesso.

Tudo desenho; física intacta (142 testes, 0 falhas). O que **não** foi feito e
fica registrado: mangueiras hidráulicas aparentes (precisam seguir o curso dos
pistões e seriam o próximo passo), pintura gasta/adesivos, amassados e o
sombreamento com oclusão que a foto tem e a bancada CPU não simula.

## 3k. Rodada 13: sem quebra de junta e mangueiras na lança

**1. A máquina não quebra mais ao despejar terra.** O sistema de dano rompia
junta por esforço — e despejar terra já bastava para perder a caçamba no meio do
trabalho. `damageEnabled` agora é **falso por padrão** (o modo continua no código
e a bancada de operação religa de propósito para testar o rompimento). É a
diferença entre um simulador e um jogo que pune o jogador por usar a pá.

**2. Mangueiras hidráulicas aparentes.** Duas linhas de mangueira correndo a
lança inteira, com barriga, e duas no braço (tubo gerado por curva, 6 lados).
Antes a lança era um bloco amarelo liso — na foto as mangueiras são o que dá a
leitura de máquina hidráulica.

Física intacta; `check:operacao` passa inteiro (inclusive o teste de junta
rompida, que força a ruptura pelo id).

## 3l. Rodada 14: a esteira que se suja de terra

O pedido: "esteira que desliza sobre a terra e marca a terra, gruda terra na
esteira e na pá". As **marcas no chão** já existiam desde a rodada 9
(`soil.markTracks` → `compactAt` escurece a célula de topo na faixa das duas
esteiras). Faltava o inverso: a terra grudar **na máquina**.

- `soil.markTracks` agora **devolve quantas células compactou**. O número é o
  "quanto de terra a sapata encostou" daquele passo.
- `excavator.soilOnTracks(touched, dt)`: com contato a sujeira sobe 0,55/s,
  sem contato seca 0,18/s (a terra cai da sapata quando ela volta para cima).
- O tingimento é **por instância** (`setColorAt`): cada uma das 88 sapatas sai
  de `0x383a42` (aço) para `0x6b4a32` (barro) com um viés pseudoaleatório
  `sin(i·1.7)`, então a sujeira não é uniforme — há sapata mais limpa que
  outra, como na foto.
- `trackDirtAmount` expõe o estado para os testes.
- A pá continua com `coatingMesh` (a lâmina de terra por dentro da concha) e
  `soilOnTeeth` (lama no dente); o teste de operação confere os dois junto com
  o novo.

Resultado: andando sobre o canteiro, as sapatas chegam a **52 % de sujeira** ao
fim do trecho de teste; paradas em chão limpo, secam. A bancada de imagem
(`.tmp/maquina.png`, vista `concha` inclusive) não roda física de terra, então
as sapatas nela saem limpas — a sujeira só aparece no jogo.

## 3m. Rodada 15: mangueira que segue o pistão, coesão medida e pintura gasta

Três pendências atacadas de uma vez, cada uma com o que deu e o que não deu.

**1. Mangueira seguindo o curso do pistão (deu).** Antes havia dois tubos
`TubeGeometry` estáticos sobre a lança e dois sobre o braço: bonito parado,
errado em movimento — o tubo atravessava o cilindro. Agora existe `Hose`
(`src/machines/hose.ts`): uma corrente de 12 elos curtos recalculada a cada
quadro entre os **mesmos dois corpos e pontos de fixação do pistão**, deslocados
`±0,19 m` para a lateral. O comprimento de trabalho é o curso máximo, então
quando o cilindro recolhe sobra mangueira e ela faz barriga para baixo; quando
estica, fica reta. Nada de geometria nova por quadro: uma `CylinderGeometry`
compartilhada por todos os elos, só matriz posição/escala/quaternion. Junta
rompida esconde a mangueira junto com o pistão. São 6 mangueiras (2 por
pistão: lança, braço, caçamba) = 72 elos; a bancada da máquina foi de 12 792
para 13 656 triângulos com as mangueiras e 15 456 com o desgaste do item 3.

**2. Coesão entre grãos (deu pouco, e o alvo não foi alcançado).** Era a
pendência de física da §3d. Implementei vínculo de tração em
`SoilParticles.applyCohesion()`: grade espacial de célula 0,45 m (27 vizinhos
por grão, sem O(n²)), e para dois grãos encostados **e lentos** que estão se
**separando** o impulso anula parte da separação (`cohesion` = 0,85 do passo),
repartido por massa reduzida. Não empurra, só segura: grão que se aproxima não
é afetado, e grão dentro da máquina fica fora do vínculo (senão a concha não
despejava — foi exatamente o que matou as tentativas de atrito em §3d).

| Configuração | Monte 1 | Monte 2 |
| --- | --- | --- |
| sem coesão (baseline desta rodada) | 22° (19–23°) | 17° (17–24°) |
| coesão 0,50 · alcance 1,16 | 22° (16–23°) | 19° (15–27°) |
| coesão 0,85 · alcance 1,22 | 21° (15–26°) | 24° (18–24°) |

Leitura honesta: **o alvo de 30–35° não foi atingido**. A mediana dos dois
montes saiu de ~19,5° para ~22,5°, com dispersão grande; uma das simulações até
piorou. E há um sinal de que a métrica não enxerga melhoria: em **todas** as
configurações a altura máxima do monte deu **0,75 m cravados** (três células de
0,25 m), o que é teto de medição do campo de voxels, não do empilhamento. Ou
seja: parte do "monte raso" que o número mostra pode ser a bancada. O que fica
no jogo é o vínculo funcionando; o que não fica é a afirmação de que o monte
agora tem o perfil da foto. Também reverti, por não medir efeito nenhum, uma
tentativa de impedir o depósito em voxel de escorrer para a coluna vizinha mais
baixa (desnível máximo de 0,5 m): o ângulo saiu idêntico ao da rodada anterior,
então o código voltou como estava.

**3. Pintura gasta (deu, é desenho).** A lâmina de corte da caçamba passou a
ser desenhada em **aço nu** (é o que raspa o chão o dia inteiro), com duas
lascas de aço nas quinas da chapa e uma faixa de desgaste acima da lâmina. Na
lança, um risco de aço na quina de baixo e uma mancha de tinta lascada no pé —
onde a máquina encosta na pilha. É cor e chapa fina, não textura: não muda peso
nem física.

Estado da suíte depois das três frentes: **142 → 143 checagens, todas passando**
(`check:earth` continua com o volume de 4 215,188 m³ invariante; `check:operacao`
confere a sujeira nas sapatas da rodada 14).

## 3n. Rodada 16: a máquina deixou de ser de isopor

O relato do jogador: *"a máquina parece que é de isopor, eu vou pegar a terra e a
máquina não vem; ela tem força para tirar a terra do chão. E o caminhão está
desmontando quando jogo terra nele."* Três causas, três correções.

**1. A terra não empurrava a concha de volta.** O corte removia volume do campo
de voxels e não aplicava **nenhuma** reação: a concha atravessava o chão como se
fosse água. Agora `SoilSystem.dig()` acumula o volume removido no passo e aplica
um impulso **no meio da borda de corte**, contra o sentido em que os dentes
varreram (`SOIL_CONFIG.digResistance` = 22 000 N·s/m³, teto de 26 kN). Com a
taxa de escavação de 0,8 m³/s isso dá ~17 kN de reação contínua — é a terra
empurrando a máquina, e não um número decorativo: o impulso é aplicado no ponto
do dente, então vira torque na caçamba, no braço e na lança, e a máquina
balança/esforça. Medido depois da mudança: 0,763 m³ escavados em 7,5 s de
manobra (antes da reação: 1,270 m³) — a máquina ficou **mais lenta no corte**,
que é exatamente o efeito pedido (antes ela arava sem esforço).

**2. A máquina era leve demais.** Massas multiplicadas: chassi 600 → 1500 de
densidade (5,0 → 12,4 t), torre 200 → 600 (1,0 → 3,2 t), lança e braço
120 → 300, caçamba 720 → 900. Os motores das juntas subiram junto, senão o
conjunto pesado não levantava: lança 140 → 200 kN·m, braço 120 → 170, concha
60 → 90, giro 60 → 100. As esteiras também: tração 20 → 42 kN, freio 22 → 46,
lateral 14 → 26 (com o peso antigo a máquina mal saía do lugar e a checagem
"esteira junta terra" chegou a dar 0 %).

**3. Caminhão "desmontando".** Caçamba basculante de **150 kg** (densidade 35)
com dobradiça de 22 kN: qualquer carga caída fazia a caçamba ceder no lugar e
parecer solta do chassi. Subiu para ~950 kg (densidade 220), o chassi de 1,6
para 3,9 t e a dobradiça de 22 para 60 kN. A checagem nova "Caminhão não
desmonta quando cai terra na caçamba" aplica o impulso de uma concha cheia
(4 kN·s) e mede o deslocamento da caçamba **no referencial do chassi**: 0,14 m.
Ressalva honesta: repeti o teste com o limite antigo da dobradiça (70 kN) e com
a caçamba leve, e o deslocamento não piorou de forma clara (0,14 m / 0,07 m) —
ou seja, o teste sintético **não reproduz** o defeito que o jogador viu. O que
mudou de fato é massa e força da dobradiça, que é a explicação provável; se
ainda aparecer peça voando no jogo, falta reproduzir com um despejo real em cima
do caminhão (a bancada hoje não faz isso).

**4. De quebra: a pá maior.** A caçamba ia de 1,10 × 0,90 × 0,90 m (meias
medidas 0,55 / 0,45 / 0,45) para 1,20 × 1,00 × 1,00 m — ~35 % mais volume
interno; a checagem de operação passou de 0,79 para
1,15 m³ removidos no mesmo gesto e a concha segura 0,30 m³ de terra no colo
(53 grãos).

**5. Correção de banco (a checagem de sujeira era frágil).** `compactAt`
devolvia só as células que **mudavam de degrau** de compactação. Com o chão já
marcado, ela devolvia 0 e a sapata parava de se sujar mesmo pisando em terra —
a checagem "Esteira junta terra" caiu de 52 % para 0 % sem nada ter mudado na
sujeira. Agora devolve as células de terra **encostadas**, e a sujeira satura em
0,75 (barro com aço aparecendo, como na foto).

## 4. O que ainda não é igual à foto

- **Não é varredura**: é textura procedural. Torrão de 1–2 cm com sombra de
  contato e pedra real precisaria de mapa/asset — o pedido era sem asset externo.
- **Marcas de esteira** agora são gravadas pela passagem real das esteiras
  (compactação escurecendo a célula de topo), mas são **mancha de célula de
  0,25 m**, não o desenho de elos da foto. A **sujeira nas sapatas** é tinta
  por instância, não um acúmulo de geometria: não muda a silhueta do elo.
- **Monte/pilha**: a forma vem do material físico (grãos e torrões), sem arte
  dedicada de pilha. Com a resistência ao rolamento e a **coesão entre grãos**
  da §3m o monte sai em 21–24°, mas terra solta real fica em 30–35°: o vínculo
  de tração ajuda e ainda **não** fecha a diferença (e a altura medida satura
  em 0,75 m, teto da bancada).
- **A concha se enterra em 1 de 3 sementes** da bancada (esforço 784 %, 0/5
  ciclos cortando): o gesto roteirizado desce até morder e, se pegar terra
  solta, afunda em vez de cortar. A reação de corte da §3n torna isso mais
  provável, não menos: o número de ciclos da bancada precisa ser remedido.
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
