/**
 * Todos os textos do jogo ficam aqui (pt-BR). Nenhum texto visível ao jogador
 * deve ser escrito diretamente nos outros módulos.
 */

export const ptBR = {
  game: {
    title: 'Obra Torta',
    subtitle: 'Simulador de obra com física de verdade',
    tagline: 'Se quebrar, foi de propósito.',
  },

  loading: {
    title: 'Obra Torta',
    wasm: 'Carregando a física (Rapier WASM)...',
    terrain: 'Gerando o terreno...',
    machines: 'Montando as máquinas...',
    scene: 'Preparando o canteiro...',
    soil: 'Preparando a terra escavável...',
    ready: 'Pronto!',
  },

  machines: {
    truck: 'Caminhão',
    truckShort: 'Caminhão',
    excavator: 'Escavadeira',
    excavatorShort: 'Escavadeira',
    active: 'Máquina ativa',
    switchTo: 'Trocar para',
  },

  hud: {
    fuel: 'Combustível',
    pressure: 'Pressão hidráulica',
    engineOn: 'Motor ligado',
    engineOff: 'Motor desligado',
    noFuel: 'Sem combustível',
    ignitionHint: 'I para dar a partida',
    speed: 'km/h',
    jointAlert: 'Junta rompida: {part}',
    jointWarning: 'Esforço alto: {part}',
    jointAlertShort: 'JUNTA ROMPIDA',
    tow: 'Rebocar',
    menu: 'Menu',
    ignition: 'Ignição',
    switchMachine: 'Trocar',
    switched: 'Máquina ativa: {machine}',
    follow: 'Seguir máquina',
    cabin: 'Visão de cabine',
    bed: 'Basculante',
    bedUp: 'Subir caçamba',
    bedDown: 'Baixar caçamba',
    boom: 'Lança',
    arm: 'Braço',
    bucket: 'Caçamba',
    slew: 'Giro da base',
    noFuelHint: 'Reabasteça rebocando a máquina (X)',
    brokenHint: 'Reboque a máquina (X) para consertar',
    cameraHint: 'Arraste para girar a câmera',
    help: 'I liga o motor · X reboça e conserta',
    digHint: 'Abaixe a concha até o chão e puxe o braço para escavar',
  },

  controls: {
    drive: 'Dirigir',
    steer: 'Direção',
    boom: 'Lança',
    arm: 'Braço',
    bucket: 'Caçamba',
    slew: 'Giro da base',
    bed: 'Basculante',
    bedUp: 'Subir',
    bedDown: 'Baixar',
    more: 'Mais',
    bucketClose: 'Fechar',
    bucketOpen: 'Abrir',
    ignition: 'Ignição',
    tow: 'Rebocar / consertar',
    menu: 'Menu',
    follow: 'Seguir máquina',
    cabin: 'Visão de cabine',
    switchMachine: 'Trocar máquina',
    debug: 'Painel de debug',
    orbit: 'Orbitar câmera',
    zoom: 'Zoom',
    keyboardHelp: 'Teclado: WASD dirigir · Tab trocar máquina · R/F lança · T/G braço · Y/H caçamba · Q/E giro · V/B basculante · I ignição · X reboque · Esc menu · F3 debug',
    touchHelp: 'Toque: joystick à esquerda · painel à direita · arraste a cena para girar a câmera',
  },

  menu: {
    title: 'Menu',
    resume: 'Continuar',
    quality: 'Qualidade gráfica',
    qualityAuto: 'Automática',
    qualityLow: 'Baixa',
    qualityMedium: 'Média',
    qualityHigh: 'Alta',
    qualityHint: 'No celular, a qualidade baixa é a mais indicada.',
    towActive: 'Rebocar máquina ativa',
    resetWorld: 'Reiniciar canteiro',
    debug: 'Painel de debug',
    maps: 'Controles',
    close: 'Fechar',
    simulationNote: 'O mundo continua rodando com o menu aberto.',
    money: 'Dinheiro',
    moneyValue: 'R$ {value}',
    savedLocally: 'Progresso salvo neste navegador.',
  },

  debug: {
    title: 'Debug',
    fps: 'FPS',
    frameTime: 'Quadro',
    physicsTime: 'Passo de física',
    bodies: 'Corpos',
    joints: 'Juntas',
    draws: 'Chamadas de desenho',
    quality: 'Qualidade',
    device: 'Dispositivo',
    desktop: 'computador',
    mobile: 'celular',
    particles: 'Partículas',
    clods: 'Torrões',
    dirtyChunks: 'Voxels sujos',
    rebuilt: 'Chunks no quadro',
    conversions: 'Conversões',
    soilVolume: 'Terra (m³)',
    budget: 'Orçamento',
    hide: 'Tocar no título 3× para fechar',
  },

  loadingScreen: {
    webglError: 'Seu navegador não conseguiu iniciar o WebGL. Tente atualizar o Chrome ou o Safari.',
  },

  portrait: {
    title: 'Gire o celular',
    text: 'Obra Torta é jogado na horizontal. Vire o aparelho para continuar.',
  },

  parts: {
    chassis: 'chassi',
    wheelFL: 'roda dianteira esquerda',
    wheelFR: 'roda dianteira direita',
    wheelRL: 'roda traseira esquerda',
    wheelRR: 'roda traseira direita',
    suspensionFL: 'suspensão dianteira esquerda',
    suspensionFR: 'suspensão dianteira direita',
    suspensionRL: 'suspensão traseira esquerda',
    suspensionRR: 'suspensão traseira direita',
    steeringFL: 'direção dianteira esquerda',
    steeringFR: 'direção dianteira direita',
    bed: 'caçamba basculante',
    bedHinge: 'dobradiça da caçamba',
    bedActuator: 'atuador da caçamba',
    base: 'esteira',
    upper: 'torre',
    slew: 'giro da base',
    boom: 'lança',
    arm: 'braço',
    bucket: 'caçamba',
    bucketHinge: 'dobradiça da caçamba',
    armHinge: 'dobradiça do braço',
    boomHinge: 'dobradiça da lança',
  },

  tooltips: {
    fuel: 'Combustível do motor diesel. O consumo cresce com o uso.',
    pressure: 'Sem motor ligado ou sem combustível, a pressão cai e os pistões perdem força.',
    joint: 'Cada junta tem um limite de força. Ao estourar, a peça se solta.',
  },

  aria: {
    joystick: 'Joystick de direção',
    camera: 'Área de câmera',
  },
} as const;

/** Troca {chave} por valores. Usado pelo HUD e pelos alertas. */
export function tFormat(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (full, key: string) => {
    const value = vars[key];
    return value === undefined ? full : String(value);
  });
}
