# Remanso 🎣

**Um lago enorme, um píer de madeira e nenhuma pressa.**

Remanso é um jogo de pesca indie para navegador: gráficos cartoon desenhados em canvas, ciclo completo de dia (amanhecer → tarde dourada → noite estrelada com vaga-lumes), som 100% procedural (Web Audio, zero arquivos de áudio) e controles pensados para o dedão, em celular na horizontal.

![Amanhecer no píer](screenshots/04-amanhecer-ilha.png)

## Jogar

```bash
node tools/serve.mjs      # http://localhost:8080
```

Abre no navegador. Nada para instalar, nada para compilar — é só `index.html` + ES modules. No celular, abra o mesmo endereço e gire para a horizontal.

## Como se joga

| Momento | O que fazer |
| --- | --- |
| Arremessar | **Segure** para carregar a força e **solte** no ponto que você quiser alcançar |
| Esperar | A boia balança, os peixes passam embaixo. Quando a boia afunda… |
| Fisgar | **Toque** rápido — a janela é generosa |
| Brigar | **Segure** para recolher, **solte** quando a barra de tensão subir. Se ficar vermelha aparece um *SOLTE!* e a linha canta |
| Guardar | Cartão de captura: vender por moedas ou guardar no diário |

Ninguém perde nada. Se a linha arrebentar, o peixe vai embora, você respira e arremessa de novo — sem vidas, sem tempo, sem game over.

## O que tem no lago

- **18 espécies** com horário, profundidade e isca preferida: de lambari a pirarucu, incluindo um peixe-fantasma que só aparece de madrugada.
- **3 lugares**: Píer do Remanso, Barco do Zé e Ilha das Garças — cada um com seu cenário, seus peixes e sua luz.
- **Loja** com 4 varas, 3 linhas, 5 iscas e uma lanterna para pescar de noite.
- **Diário** que preenche sozinho: silhueta, tamanho recorde, peso, hora e isca de cada captura.
- **Ciclo de dia** de ~24 minutos: paleta, sombras, reflexo na água, estrelas, lua e vaga-lumes mudam junto. O relógio do HUD mostra a hora do lago.
- **Câmera lateral com mergulho**: o que está acima da linha d'água e o que está embaixo, com raios de luz, algas, lixo sazonal e cardumes de fundo.
- **Som procedural**: pad ambiente que muda de acorde com a hora, água, fisgada, recolhimento, linha cantando e um *plim* de captura. Tudo sintetizado na hora, com botão de mudo.

## Controles

- **Celular (horizontal)**: botão grande no canto — toque, segure, solte. Arrastar na tela muda o ângulo do arremesso.
- **Desktop**: mouse no botão ou **espaço**; `J` diário, `L` loja, `Esc` menu.
- Botões de diário, loja, som, foto e ajuda ficam na barra de cima.

## Estrutura

```
remanso/
  index.html      casca da página (HUD, telas, modais)
  style.css       interface, tipografia, layout para alturas pequenas
  src/
    main.js       boot, loop, ligação entre simulação, cena e UI
    sim.js        máquina de estados da pescaria (carga, voo, espera, fisga, briga)
    species.js    tabela de peixes, raridade, tamanhos, rolagem de captura
    gear.js       varas, linhas, iscas, lugares e stats derivados
    state.js      save em localStorage, normalização, dinheiro e diário
    scene.js      desenho do mundo: céu, montanhas, água, cenários, pescador
    palette.js    paletas por hora do dia
    fishart.js    peixes vetoriais procedurais
    life.js       cardumes, juncos, algas e vaga-lumes
    fx.js         respingos, bolhas, penas, folhas
    audio.js      sintetizador (pads, água, linha, UI)
    ui.js         HUD, modais, loja, diário, cartão de captura
    util.js       matemática e helpers de canvas
tools/
  serve.mjs       servidor estático sem dependências
  smoke.mjs       teste de lógica headless (7200 rolagens, ciclo completo)
  ui-test.mjs     teste de UI em jsdom
  boot-test.mjs   sobe o jogo inteiro e joga uma pescaria de ponta a ponta
  balance.mjs     mede duração, captura e arrebentamento por peixe e por equipamento
  render.mjs      gera os PNGs de screenshots/ (@napi-rs/canvas)
```

## Testes

```bash
node tools/smoke.mjs        # lógica, 18 espécies, ciclo completo
node tools/ui-test.mjs      # DOM, loja, diário, cartão, botões
node tools/boot-test.mjs    # partida real: arremessa, fisga, briga, vende, salva
node tools/balance.mjs      # curva de dificuldade (use --sloppy para o jogador desatento)
```

O `boot-test` e o `ui-test` precisam de `jsdom`:

```bash
mkdir -p /tmp/cv && cd /tmp/cv && npm i jsdom @napi-rs/canvas
```

## Balanço atual

Com equipamento inicial e um jogador calmo (reação ~0,25 s), a briga dura de **3 s** (lambari) a **17 s** (pirarucu), com 100 % de captura; para quem se distrai, o arrebentamento sobe de 4 % (lambari) a 74 % (pirarucu). Equipamento melhor encurta as brigas em ~30 % e aumenta a margem de tensão. Números completos: `node tools/balance.mjs`.

## Notas

- Zero dependências em runtime, zero requisições externas: fontes do sistema, arte vetorial, áudio sintetizado.
- O save fica em `localStorage` (`remanso.save.v2`) e é tolerante a versões antigas.
- Desenhado para 60 fps com `devicePixelRatio` limitado a 2 e densidade de detalhe reduzida em telas pequenas.
