# Obra Torta — roteiro (roadmap)

O que falta, em que ordem e por quê. Cada item tem uma razão técnica ou de
produto; nada aqui é enfeite. A entrega atual cobre **Etapas 0, 1 e 2** (ver
`docs/SPEC.md`).

---

## Etapa 2 — Terra e reação ao terreno ✅ (entregue)

Objetivo: o canteiro deixou de ser um chão sólido e passou a reagir ao trabalho.

Entregue: grade de voxels de 0,25 m com chunks de 16³ e colisor trimesh por
chunk; escavação pela concha (volume interno, 0,5 m³/s); grãos e torrões
(compostos de 3–7 esferas) com assentamento de volta para voxel; orçamento de
partículas por preset com auto-tune; conservação de volume conferida em bancada;
painel de debug da terra; troca de máquina (`Tab`/botão) e debug por toque
triplo. Detalhes e números em `docs/SPEC.md` §6.1 e `docs/TESTES.md` §11.

### Adiado (declarado, fora desta entrega)

| Item | Por que ficou para depois |
| --- | --- |
| **Caçamba do caminhão recebendo terra** | precisa de “recipiente” com volume próprio e de regra de descarga; o caminhão hoje só carrega rochas |
| **Pá carregadeira** | máquina nova (garfo/concha frontal) — melhor depois do caminhão carregar terra |
| **Contratos** | dependem de dinheiro/reputação e de um serviço medível (mover X m³) |
| **Dinheiro** | hoje só existe o valor inicial no save; sem contratos não há o que comprar |
| **Multiplayer** | exigiria servidor e física autoritativa; nada disso cabe na stack atual |
| **Explosivos** | precisa de voxels com remoção em raio + dano em juntas; a base já permite |
| **Editor de canteiro** | ferramenta grande; o mundo já é determinístico por semente |

### Melhorias que ficam para depois (mesma etapa, não bloqueiam)

1. **Tração real por tipo de solo** (asfalto, barro, cascalho): tabela de atrito
   por célula, aplicada como ajuste do atrito do colisor sob cada roda.
2. **Partículas de poeira/fagulha** e **escala de intensidade de falha**:
   pequena = poeira/faísca; grande = peças voando + fumaça. Partículas
   instanciadas com orçamento fixo por quadro (sem alocar).
3. **Squash-and-stretch leve no impacto** (só visual, aplicado na malha, nunca no
   colisor).
4. **Tanque de combustível e reabastecimento** com custo em dinheiro; hoje `X`
   reboca/conserta de graça como atalho de teste.
5. **Terra com LOD**: hoje o chunk distante continua com colisor trimesh; um LOD
   de colisor (caixa por chunk cheio) cortaria custo no celular.

## Etapa 3 — Contratos, catálogo e progressão

Objetivo: dar objetivo ao jogo.

1. **Contratos** como modelos de serviço com: meta obrigatória, prazo com bônus de
   tempo, multa por dano em máquina/predio e pagamento ao concluir.
2. **15 modelos de serviço em 3 níveis de dificuldade**, entre eles:
   - ponte sobre rio (entregar vigas, apoiar, nivelar);
   - pedreira (carregar caminhão com rochas, britar);
   - vala de tubulação (abrir vala, descer tubo, fechar);
   - terraplenagem (aterro e corte com conferência de cota);
   - demolição controlada;
   - empilhamento de blocos em altura, rampa com inclinação máxima, drenagem de
     lago, muro de contenção, aterro de pátio, nível de laje, remoção de entulho,
     abertura de acesso, compactação, carga de brita, resgate de máquina atolada.
3. **Catálogo de máquinas** com compra/aluguel e dinheiro (o save já guarda
   dinheiro inicial; falta a loja e o balanceamento).
4. **Reputação** por serviço concluído, dano causado e prazo; afeta os contratos
   oferecidos.
5. **Tutorial curto** (5 passos: ligar, andar, usar implemento, carregar, descarregar)
   e **dicas contextuais** por estado do jogo (sem combustível, junta rompida,
   carga torta, máquina atolada).
6. **Enciclopédia sempre disponível**: peças, juntas, limites de força, máquinas.
7. **Dois modos**: Contrato (principal) e Canteiro livre (sandbox com tudo liberado).

## Etapa 4 — Mais física e mais máquinas

1. **Engrenagens, correias e correntes** como restrições próprias (não são juntas
   do Rapier): razão de transmissão resolvida por cinemática acoplada ao motor,
   com escorregamento opcional. Necessário para esteira motorizada de verdade e
   para acessórios.
2. **Pá carregadeira** e **retroescavadeira**; esteiras com rolagem simulada
   (rodas internas + correia visual).
3. **Cabos e tirantes** (guincho, reboque real, içamento de viga).
4. **Implementos trocáveis** (caçamba, rompedor, garra, compactador) com limite de
   força próprio.
5. **Dano acumulado por peça** (fadiga): vários impactos pequenos somam e abaixam
   o limite — hoje a ruptura é por episódio, não por acúmulo.
6. **Torque real nas juntas**: trocar a estimativa de esforço por um integrador
   próprio de reação da junta (ver dívida técnica abaixo).

## Etapa 5 — Mundo, áudio e rede

1. **Mapas procedurais por semente** com tamanho, solo e inclinação variáveis, e
   biomas visuais (canteiro urbano, beira de rio, pedreira, estrada).
2. **Áudio**: motor diesel por RPM, hidráulica, impacto, ruptura, ambiente. Tudo
   sintetizado/gravado próprio (sem assets de terceiros).
3. **Multiplayer** (fora do MVP): o `GameState` já é serializável e a simulação é
   determinística por semente; falta transporte (WebSocket), autoridade do host e
   reconciliação. Física de rede é o item de risco do projeto.
4. **Publicação e analytics de desempenho**: medir FPS real por aparelho para
   calibrar os presets de qualidade.

## Dívidas técnicas conhecidas (com plano)

| Dívida | Por que existe | Plano |
| --- | --- | --- |
| Força de junta **estimada** | Rapier 0.21 não expõe reação de junta | Etapa 4: integrar impulso da junta por solver próprio ou migrar quando o Rapier expuser |
| Limites com 6–10× de folga | A estimativa erra para mais quando a peça está apoiada | Refinar a estimativa (descontar reação do contato já contada no peso) e apertar limites |
| Roda com colisor esférico | Cilindro deitado gerava deriva do caminhão parado | Manter; se aparecer necessidade de “travar” a roda, usar restrição de esterço em vez de mudar o colisor |
| Sem pausa (por especificação) | Menu não pausa o mundo | Se virar problema de usabilidade, oferecer “pausar” como opção no menu (fora da especificação atual) |
| Bundle único de 4,9 MB | WASM do Rapier embutido | Code splitting do Rapier + `preload` do chunk na tela de carregamento |
| Sem teste em aparelho real | Não há dispositivo no ambiente de desenvolvimento | Checklist de `docs/TESTES.md` para rodar no primeiro aparelho disponível |
| Sem áudio | Não estava no escopo desta rodada | Etapa 5 |
| Sem tela de remapeamento | Estrutura pronta, UI adiada | Etapa 3 (junto com acessibilidade) |
