# Remanso 🎣

**Um lago enorme, um barco de madeira e nenhuma pressa.**

Remanso é um jogo de pesca indie para navegador, agora em **2,5D**: os modelos são 3D de verdade (casco, ilhas, pinheiros, pedras, peixes), mas tudo é desenhado num canvas 2D com uma câmera de perseguição — o charme do traço à mão com a profundidade de um mundo 3D.

![Amanhecer no píer](screenshots/3d-01-manha.png)

![O mapa do lago](screenshots/mapa.png)

## Jogar

```bash
node tools/serve.mjs      # http://localhost:8080
```

Abre no navegador, sem instalar nada. No celular, gire para a horizontal.

## Como se joga

| Momento | O que fazer |
| --- | --- |
| Navegar | **Arraste a tela** (ou setas/WASD no desktop) para remar e virar. O barco desliza, o casco bate na água e o som acompanha a velocidade |
| Arremessar | **Segure o botão** para carregar a força e **solte** onde quiser que a boia caia |
| Esperar | A boia balança, os peixes passam lá embaixo. Quando ela afunda… |
| Fisgar | **Toque** rápido — a janela é generosa |
| Brigar | **Segure** para recolher, **solte** quando a barra de tensão subir. Se ficar vermelha aparece um *SOLTE!* |
| Guardar | Cartão de captura: vender por moedas ou guardar no diário |

Ninguém perde nada: se a linha arrebentar, o peixe vai embora, você respira e arremessa de novo.

## O lago

- **~840 m de diâmetro** de água para percorrer: píer, ilhas com pinheiros, banco de juncos, águas abertas. A posição onde você para muda os peixes que aparecem.
- **Cardumes visíveis**: manchas claras na água, peixes que sobem, deixam anéis e pulam. Arremessar em cima de um cardume dá sorte naquele arremesso.
- **Mapa do lago** no menu: ilhas, píer, cardumes e onde você está — com escala e norte.
- **18 espécies** com horário, profundidade e isca preferida: de lambari a pirarucu, incluindo um peixe-fantasma que só aparece de madrugada.
- **Loja** com 4 varas, 3 linhas, 5 iscas, 3 lugares e uma lanterna para pescar de noite.
- **Diário** que preenche sozinho: silhueta, recorde, peso, hora e isca de cada captura.
- **Ciclo de dia** de ~8 minutos: paleta, sombras, reflexo, estrelas, lua e vaga-lumes mudam junto.
- **Som procedural**: pads, água, remada, casco, linha cantando, fisgada. Tudo sintetizado, zero arquivos.

## 2,5D de verdade (e a câmera clássica)

O mundo é 3D: `src/g3d.js` projeta vértices com perspectiva, ordena faces por profundidade, aplica luz plana por face e névoa por distância. `src/models3d.js` monta os modelos low-poly (casco, ilha, pinheiro, pedra, junco, peixe, cabana) e `src/scene3d.js` compõe o céu, as serras, a água em anéis, os reflexos e o barco.

O pescador é desenhado à mão por cima do barco — um personagem ilustrado num mundo 3D, como nos indies de que a gente gosta.

No menu (**⋮ → Câmera**) você alterna entre a **2,5D** (padrão, com barco e lago navegável) e a **clássica** de lado, com o píer fixo.

## Controles

- **Celular (horizontal)**: arraste para navegar; botão grande no canto para arremessar/recolher.
- **Desktop**: setas ou WASD para remar, espaço/mouse no botão para pescar; `J` diário, `L` loja, `Esc` menu.

## Estrutura

```
remanso/
  index.html      casca da página (HUD, telas, modais)
  style.css       interface, tipografia, layout para telas baixas
  src/
    main.js       boot, loop, entrada (arrasto/setas), ligação entre sim, cena e UI
    g3d.js        mini pipeline 3D: câmera, projeção, faces, névoa, ordenação
    models3d.js   modelos low-poly (barco, ilha, pinheiro, pedra, peixe, cabana)
    scene3d.js    mundo 2,5D: céu, serras, água, ilhas, barco, pescador, linha
    scene.js      cena clássica 2D (alternativa no menu)
    sail.js       física do barco, leme, colisão com ilhas, lugares do lago
    life3d.js     cardumes 3D, peixes que sobem, anéis e pulos na superfície
    map.js        desenho do mapa do lago (ilhas, píer, cardumes, barco)
    sim.js        máquina de estados da pescaria (carga, voo, espera, fisga, briga)
    species.js    tabela de peixes, raridade, tamanhos, rolagem de captura
    gear.js       varas, linhas, iscas, lugares e stats derivados
    state.js      save em localStorage, normalização, dinheiro, diário e barco
    palette.js    paletas por hora do dia
    fishart.js    peixes vetoriais (cartão do diário e cena clássica)
    life.js       vida da cena clássica
    fx.js         respingos, bolhas, penas, folhas
    audio.js      sintetizador (pads, água, linha, UI)
    ui.js         HUD, modais, loja, diário, cartão de captura
tools/
  serve.mjs       servidor estático sem dependências
  smoke.mjs       teste de lógica headless (7200 rolagens, ciclo completo)
  ui-test.mjs     teste de UI em jsdom
  boot-test.mjs   sobe o jogo inteiro: navega, arremessa, briga, vende e salva
  balance.mjs     duração, captura e arrebentamento por peixe e por equipamento
  render.mjs      PNGs da cena clássica
  render3d.mjs    PNGs da cena 2,5D
```

## Testes

```bash
node tools/smoke.mjs        # lógica, 18 espécies, ciclo completo
node tools/ui-test.mjs      # DOM, loja, diário, cartão, botões
node tools/boot-test.mjs    # partida real: navegar, pescar, vender, mapa e save
node tools/balance.mjs      # curva de dificuldade (--sloppy para o desatento)
```

`ui-test`, `boot-test` e os renderizadores precisam de `jsdom` e `@napi-rs/canvas`:

```bash
mkdir -p /tmp/cv && cd /tmp/cv && npm i jsdom @napi-rs/canvas
```

## Balanço atual

Com equipamento inicial e um jogador calmo (reação ~0,25 s): de **3 s** (lambari) a **17 s** (pirarucu), 100 % de captura. Para quem se distrai, o arrebentamento sobe de 4 % a 74 %. Equipamento melhor encurta as brigas em ~30 %.

## Notas

- Zero dependências em runtime e zero requisições externas.
- O save fica em `localStorage` (`remanso.save.v2`) e inclui a posição do barco.
- A grade de água e os cardumes ficam mais leves em telas pequenas.
