// River coordinates for currents and fishing zones.
const boat = {
  x: 184,
  y: 252,
  dir: 1,
  anchor: false,
  zoom: 1,
  rowing: false,
  drift: 0,
};
let scene = "shore";
const atSea = () => scene === "boat";
const pieces = [
  { x: 160, y: 147, bit: 1, name: "Remo" },
  { x: 613, y: 175, bit: 2, name: "Banco" },
];
icon(
  "boat",
  "M9 1h2v2h3v2h2v2h2v2h-7v2h8v3h-2v2H3v-2H1v-3h8ZM1 17h6v1h6v-1h6v2H1Z",
);
icon(
  "zoom",
  "M4 1h9v2h2v10h-1v1h2v1h2v2h1v2h-4v-2h-2v-2H4v-2H2V3h2ZM5 4v8h7V4Z",
);
$("zoom").onclick = () => {
  boat.zoom = boat.zoom === 1 ? 1.6 : 1;
  $("zoom").ariaLabel = boat.zoom === 1 ? "Aproximar câmera" : "Afastar câmera";
};
function visit(next) {
  scene = next;
  boat.rowing = false;
  boat.zoom = 1;
  boat.anchor = false;
  boat.drift = 0;
  $("zoom").hidden = false;
  $("zoom").ariaLabel = "Aproximar câmera";
  $("boat").classList.toggle("found", atSea());
  set(atSea() ? "row" : scene === "search" ? "search" : "idle");
}
function otter() {
  modal(
    "O desenho da lontra",
    `<img class="clue" src="${art.otter.src}" alt="Remo junto ao cais e banco ao pé do balanço"><p>Faltam um remo e um banco no bote. Toque nas peças que a lontra desenhou.</p>`,
    [
      ["Procurar na margem", () => visit("search")],
      ["Voltar", () => visit("shore")],
    ],
  );
}
function launch() {
  boat.x = 184;
  boat.y = 252;
  boat.dir = 1;
  visit("boat");
}
function boarding() {
  modal(
    "Bote a remo",
    `<p>${save.parts === 3 ? "Bote consertado!" : "O bote verde precisa de duas peças."}</p><small>Pesque no rio aberto e descubra novas espécies.</small>`,
    [
      [
        save.parts === 3 ? "Embarcar" : "Ver pistas da lontra",
        save.parts === 3 ? launch : otter,
      ],
    ],
  );
}
function boatMenu() {
  const row = stage === "row";
  let actions = [
    [
      row ? "Pescar" : "Remar",
      () => {
        boat.anchor = false;
        set(row ? "idle" : "row");
      },
    ],
    [
      boat.anchor ? "Levantar âncora" : "Ancorar",
      () => {
        boat.anchor = !boat.anchor;
        boat.rowing = false;
        boat.drift = 0;
        if (row) set("idle");
      },
    ],
    [
      "Descansar",
      () => {
        boat.anchor = true;
        set("rest");
      },
    ],
    ["Voltar à margem", () => visit("shore")],
  ];
  if (stage === "rest") actions[0] = ["Pescar", () => set("idle")];
  modal(
    boat.anchor ? "Bote ancorado" : "Bote no rio",
    `<p>${row ? "Use o controle à esquerda para remar." : "Toque no bote para trocar de atividade."}</p><small>${boat.x > 450 ? "Perto da cerca, procure peixes entre as pedras." : boat.y > 277 ? "Água funda. Experimente lançar à noite." : "A corrente leva o bote e a boia. Ancore para ficar aqui."}</small>`,
    actions,
  );
}
$("boat").onclick = () => {
  if (atSea()) boatMenu();
  else if (scene === "search") otter();
  else if (["idle", "done"].includes(stage))
    save.parts === 3 ? launch() : otter();
  else
    modal("Linha na água", "<p>Recolher a linha para ir ao cais?</p>", [
      [
        "Recolher",
        () => {
          set("idle");
          boarding();
        },
      ],
    ]);
};
function collect(p) {
  for (const piece of pieces) {
    if (save.parts & piece.bit || Math.hypot(p.x - piece.x, p.y - piece.y) > 40)
      continue;
    save.parts |= piece.bit;
    persist();
    note(450, 990, 0.45);
    if (save.parts === 3) {
      visit("shore");
      boarding();
    }
    return;
  }
}
function current() {
  return Math.max(0, 1 - Math.abs(boat.y - 265) / 77) * 5;
}
function chooseFish() {
  if (atSea()) {
    if (weather === "rain" && Math.random() < 0.65) return 9;
    if (boat.x > 450) return Math.random() < 0.7 ? 8 : 6;
    if (boat.y > 278 || weather === "night")
      return Math.random() < 0.72 ? 7 : 5;
    return Math.random() < 0.7 ? 6 : 5;
  }
  return Math.floor(Math.random() * 3) + (end > 0.48 ? 2 : 0);
}
