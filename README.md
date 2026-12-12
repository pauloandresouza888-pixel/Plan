# PONTO ZERO — Operação ao Anoitecer

FPS militar **original** para navegador, inspirado no ritmo dos shooters militares arcade
(como a franquia Call of Duty), criado 100% do zero com **Three.js** — sem nenhum asset,
código ou conteúdo de terceiros. Os sons são sintetizados em tempo real (WebAudio), as
texturas são procedurais e todo o código é autoral.

## Como jogar

```bash
npm install   # apenas o Three.js (já vendorizado em vendor/, opcional)
npm start     # sobe em http://localhost:8000
```

Abra `http://localhost:8000` em um navegador desktop (Chrome, Edge ou Firefox) e clique
em **ENTRAR EM COMBATE**. É necessário **teclado e mouse** (o jogo usa pointer lock).

## Controles

| Tecla | Ação |
|---|---|
| `W A S D` | mover |
| Mouse | olhar |
| Clique esquerdo | atirar |
| Clique direito | mirar (ADS) / luneta |
| `R` | recarregar |
| `1` `2` `3` | trocar arma (fuzil / sniper / pistola) |
| `Shift` | correr |
| `Espaço` | pular |
| `Esc` | pausar |

## Recursos

- 🗺️ Mapa militar completo ao anoitecer: quartel, galpão, bunker, torres de vigia,
  containers, cobertura e iluminação dinâmica.
- 👾 Inimigos com IA: patrulha, perseguição, linha de visão real, strafe em combate,
  dificuldade crescente por onda.
- 🔫 3 armas com recarga, recuo, dispersão em movimento, ADS e mira dinâmica.
- 🩸 Headshots (2x de dano), marcador de acerto, feed de abates, minimapa tático,
  regeneração de vida e estatísticas finais.
- 🔊 Trilha sonora e efeitos 100% procedurais via WebAudio.

## Estrutura

```
index.html        # página, HUD e menus
css/style.css     # interface
js/main.js        # loop do jogo, jogador, tiros, ondas, HUD
js/map.js         # mapa procedural + colisão AABB
js/enemy.js       # IA dos inimigos + ondas
js/weapons.js     # armas, modelos 3D, recuo, ADS
js/audio.js       # síntese de áudio
vendor/           # Three.js local
assets/           # imagem de fundo do menu (gerada por IA)
```

> ⚖️ Este é um jogo original feito para fins educacionais/de projeto. Não reproduz nem
> distribui conteúdo protegido de Call of Duty, Activision ou Treyarch.
