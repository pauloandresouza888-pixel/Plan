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

## 4. O que ainda não é igual à foto

- **Não é varredura**: é textura procedural. Torrão de 1–2 cm com sombra de
  contato e pedra real precisaria de mapa/asset — o pedido era sem asset externo.
- **Marcas de esteira** existem como ruído esticado na textura, não são gravadas
  pelo movimento das esteiras.
- **Monte/pilha**: a forma vem do material físico (grãos e torrões), sem arte
  dedicada de pilha.
- WebGL, FPS e toque reais continuam **sem medição** neste ambiente: o que há é
  CPU da textura (110 ms uma vez) e da malha (~1 ms por chunk).

## 5. Números da rodada (mantidos)

```
terra · máquina real  0,749 m³ · 48 grãos na concha · sobe 0,61 -> 8,04 m com 47
terra · despeja       47 -> 0 grãos
operação · corte      0,790 m³ · sobe 0,54 -> 8,39 m · 5 ciclos, 0 juntas rompidas
volume                4 215,188 m³ invariante
malha                 33 329 vértices · 58 250 triângulos · 0 fresta entre chunks
```
