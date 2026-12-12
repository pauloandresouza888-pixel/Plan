# Terra suave e mordida contínua — rodada 4

**Data:** 11/12/2026 · **branch:** `arena/6997f368-plan` · **suíte:** 139 PASSAM / 0 FALHAM

Pedido: a terra estava com cara de Minecraft (cubo por célula) e a pá precisava
**tirar terra na hora**, abrir buraco de verdade e levar o material para dentro da
concha. Este relatório registra o que foi medido, o que mudou e o que continua
sem medição neste ambiente.

---

## 1. Aparência: saiu do cubo, virou superfície

| Antes | Agora |
| --- | --- |
| Uma face por célula de 0,25 m (escada de cubos) | **Surface nets**: um vértice por par de células com sinal trocado, na interpolação do preenchimento; face recortada por `ISO = 0,5` |
| Cor chapada, sem textura | UV **triplanar** com textura procedural de terra (128 px, mipmaps, sRGB) |
| Contorno serrilhado | canto = média das 8 células (rampa) + ruído de ±4 cm na normal; a média entre vértices foi **removida** (ver §2) |
| Topo com fração (prendia a esteira) | Célula do topo **cheia**; o degrau de 0,25 m é resolvido pela malha, não pela fração |

Medição (`scripts/_probe-malha.ts`, Node x86, 100 chunks com malha):

```
vértices 33 329 · triângulos 58 250 (583 por chunk)
colisor trimesh = a mesma malha da tela (58 250 triângulos)
~1 ms por chunk em jogo · 0 triângulos degenerados · 205 arestas de borda
normais para cima 27 538 · para baixo 0
topo: pior desvio 0,750 m · média 0,127 m (meia célula de 0,25 m)
bola de 6 m para em y = 0,620 (terreno 0,350) — colisor acompanha a tela
```

Carga: ~130 ms para montar os 200 chunks (era 125 ms). Reconstrução em jogo:
máximo **2 chunks por quadro**, pior fila 5 sujos (`check:earth`).

### Como isso foi visto (não havia navegador)

`scripts/_render-malha.ts` monta a malha, carca uma tigela com corte parcial e
escreve um **PNG** com z-buffer e sombreamento plano (900×560). Foi essa imagem
que mostrou três defeitos que nenhum teste numérico pegava: fresta de céu a cada
4 m, vinco na emenda e degrau de célula. Duas correções vieram dela:

1. **Folga de leitura 2 → 3 células.** O vértice da célula de anel usa o canto
   seguinte, que lê uma célula duas posições além do chunk; ela vinha zero e cada
   chunk calculava a borda diferente do vizinho → fresta de 0,15 m a cada 4 m.
2. **"Fora do campo é sólido" testado no índice global.** Era testado no índice
   local do chunk, ou seja, cada chunk levantava uma parede falsa na própria
   borda; era o degrau de ~3 cm na linha da emenda.

A média entre vértices (`relaxHeights`) foi **removida**: ela depende dos vizinhos
do chunk e, na fronteira, cada lado relaxava diferente (fresta de 0,15 m); congelar
a borda para compensar trocava a fresta por um vinco visível. Quem tira o degrau é
a interpolação do surface nets — o canto é a média das 8 células.

Medição depois das correções: **0 fresta** na varredura de imagem, nenhuma linha
na emenda, colisor igual à tela (58 250 triângulos).

![Terra suave em perspectiva](img/terra-rodada4-3d.png)

![Terra suave visto de cima](img/terra-rodada4-topo.png)

## 2. Escavação: a pá morde e abre buraco

O corte deixou de ser tudo-ou-nada por célula. `cutCoverage` devolve a **fração**
da célula coberta pela trajetória real dos dentes (do passo anterior ao atual),
então a borda do buraco sai arredondada e a taxa de remoção respeita o limite da
máquina (`digRate`). Para a concha não ficar presa no próprio buraco — o defeito
que apareceu com o corte parcial —, entraram três regras, todas medidas:

1. **Folga da casca (2a)** — o que está dentro do volume interno da concha sai sem
   crédito, com teto de volume `digRate × dt × 3`.
2. **Só na subida** — a folga vale enquanto o centro da concha **não desce**
   (`lastToolY`). Descendo, quem abre caminho é o corte por cobertura; sem essa
   trava a concha virava broca (medido: 2,4 m³ num gesto, dentes a −0,7 m).
3. **Migalhas (2b)** — células de 0–35 % em volta da casca saem como terra solta:
   a malha e o colisor existiam, e era isso que encaixava a concha no buraco.

Números do gesto de verdade (`check:operacao`, teste 4):

```
corte      0,790 m³ num gesto · dentes a 0,19 m · concha a 0,54 m
saída      concha 0,54 -> 8,39 m (recolher o braço + 300 quadros de lança)
5 ciclos   0,96 m³ manipulados · 0 juntas rompidas · 85 grãos carregados, 15 despejados
```

E com a máquina do `check:earth` (outra posição, mesmo código):

```
0,749 m³ escavados · 48 grãos dentro da concha (0,27 m³)
sobe de 0,61 m para 8,04 m levando 47 grãos · despeja 47 -> 0
volume 4215,188 -> 4215,188 m³ (invariante) · perdas 0,00 m³
```

## 3. Dois gestos de teste estavam simplesmente errados

Não foram afrouxados — foram corrigidos depois de **medir** o que cada alavanca faz
nesta pose:

- `armDown` (braço para fora) **empurra a concha para baixo**: era o que a prendia
  no buraco ("concha subiu de 0,29 para -0,05 m"). O gesto de saída é **recolher**
  o braço e subir a lança. A saída é lenta de propósito: a concha arrasta terra até
  desencaixar (medido 0,06 → 0,12 → 0,44 → 1,04 → 2,50 m em 5 s).
- A contagem de grãos "na concha" tem de ser feita com a concha **no alto**: lá
  embaixo a caixa de medida pega o monte (medido: 50 → 55 grãos ao baixar).

## 4. O que não foi medido aqui

- WebGL, FPS e toque reais: este ambiente não tem navegador nem GPU. O que existe é
  a medição de CPU da malha (1,21 ms/chunk) e o orçamento por quadro.
- Aparência final na tela: a malha foi verificada em números (vértices, normais,
  degenerados, desvio de topo), não em pixel.

## 5. Arquivos

- `src/world/soilMesh.ts` (novo) — surface nets, recorte por ISO, relaxamento, ruído.
- `src/render/soilTexture.ts` (novo) — textura procedural de terra.
- `src/world/soilChunks.ts` — mesher novo + material triplanar; colisor = malha.
- `src/world/soil.ts` — corte parcial, folga da casca com teto, trava de descida,
  migalhas.
- `src/world/soilField.ts` — topo de célula cheio (comentado).
- `scripts/_probe-malha.ts`, `scripts/_probe-superficie.ts` — bancada da malha.
- `scripts/earth-check.ts`, `scripts/operacao-check.ts` — gestos corrigidos.
- `scripts/_render-malha.ts` (novo) — renderizador de bancada em PNG.
- `src/world/soilParticles.ts` — quebra de torrão exige que ele **estivesse**
  rápido (encostado no chão ele levava tranco do contato e quebrava com empurrão
  de 0,3 m/s).
