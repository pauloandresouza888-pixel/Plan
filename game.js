const $ = (id) => document.getElementById(id),
  canvas = document.querySelector("canvas"),
  sin = Math.sin,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const icon = (id, path) =>
  ($(id).innerHTML =
    `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="${path}"/></svg>`);
icon(
  "help",
  "M6 2H14V4H16V10H14V12H11V14H8V10H11V8H13V5H7V8H4V4H6Z M8 16H11V19H8Z",
);
icon(
  "full",
  "M1 2H8V5H4V9H1Z M12 2H19V9H16V5H12Z M19 12V19H12V16H16V12Z M8 19H1V12H4V16H8Z",
);
icon("menu", "M2 3H18V6H2ZM2 9H18V12H2ZM2 15H18V18H2Z");
icon(
  "album",
  "M1 3H8V4H12V3H19V17H12V18H8V17H1Z M3 5V15H8V6H7V5Z M12 6V15H17V5H13V6Z",
);
icon(
  "weather",
  "M8 1H12V4H8ZM8 16H12V19H8ZM1 8H4V12H1ZM16 8H19V12H16ZM3 3H6V6H3ZM14 3H17V6H14ZM3 14H6V17H3ZM14 14H17V17H14ZM8 5H12V7H15V13H12V15H8V13H5V7H8Z",
);
let audio,
  enabled = false,
  noiseGain;
function soundIcon() {
  icon(
    "sound",
    "M1 7H5L10 2V18L5 13H1Z " +
      (enabled
        ? "M12 6H14V14H12ZM16 3H18V17H16Z"
        : "M12 7H14V9H16V7H18V9H16V11H18V13H16V11H14V13H12V11H14V9H12Z"),
  );
  $("sound").ariaLabel = enabled ? "Desativar som" : "Ativar som";
}
soundIcon();
function toggleSound() {
  if (!audio) {
    audio = new AudioContext();
    let buffer = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate),
      data = buffer.getChannelData(0),
      v = 0;
    for (let i = 0; i < data.length; i++)
      data[i] = v = 0.91 * v + 0.09 * (Math.random() * 2 - 1);
    const stream = audio.createBufferSource();
    stream.buffer = buffer;
    stream.loop = true;
    noiseGain = audio.createGain();
    noiseGain.gain.value = 0.18;
    stream.connect(noiseGain).connect(audio.destination);
    stream.start();
  }
  enabled = !enabled;
  enabled ? audio.resume() : audio.suspend();
  soundIcon();
}
function note(freq, end, len = 0.16, volume = 0.05) {
  if (!enabled) return;
  let o = audio.createOscillator(),
    g = audio.createGain(),
    t = audio.currentTime;
  o.frequency.value = freq;
  o.frequency.exponentialRampToValueAtTime(end, t + len);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(t + len);
}
$("sound").onclick = toggleSound;
$("full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    modal(
      "Tela cheia",
      "<p>Para jogar em tela cheia, abra o jogo em uma nova aba e use a opção de tela cheia do navegador.</p>",
    );
  }
};
const art = {};
for (const name of ["friend", "otter"]) {
  let img = (art[name] = new Image());
  img.src = `assets/${name}.webp`;
}
let save = { parts: 0, records: {}, coins: 0, tank: [] };
try {
  Object.assign(save, JSON.parse(localStorage.getItem("sossego-1")));
} catch {}
function persist() {
  try {
    localStorage.setItem("sossego-1", JSON.stringify(save));
  } catch {}
}
const species = [
  ["Lambari", "#93bfbe", 9, 17],
  ["Acará", "#e8a750", 13, 26],
  ["Pacu", "#92a7b2", 20, 45],
  ["Carpa", "#ea7732", 28, 60],
  ["Tilápia", "#728e75", 15, 38],
  ["Bagre", "#907083", 24, 54],
  ["Dourado", "#f8ad37", 38, 86],
  ["Pintado", "#afaa99", 46, 96],
  ["Tucunaré", "#8fac4c", 24, 52],
  ["Traíra", "#81794d", 25, 55],
];
function fish(i) {
  return `<svg viewBox="0 0 34 18" fill="${species[i][1]}"><path stroke="#442e20" stroke-width="1" d="M2 8H4V6H8V4H12V1H18V4H22V6H25V8H27V6H29V4H32V15H29V13H27V11H24V13H20V15H16V17H12V15H8V13H4V11H2Z"/><path fill="#ffefbd" d="M4 10H12V12H21V13H8V12H4Z M7 6H10V9H7Z"/><path fill="#281e1a" d="M7 7H9V9H7Z"/><path opacity=".4" fill="#42290e" d="M13 5H15V8H13ZM17 5H19V9H17ZM21 6H23V8H21ZM12 10H17V12H12Z"/></svg>`;
}
let stage = "title",
  time = 0,
  age = 0,
  hold = false,
  weather = "sun",
  previous = "sun",
  fade = 1,
  auto = true,
  cycle = 0,
  paused = false,
  locked = false,
  started = false;
function close() {
  if (locked) return;
  $("veil").hidden = true;
  paused = false;
}
function modal(title, html, actions = [], lock = false) {
  boat.rowing = false;
  hold = false;
  paused = true;
  locked = lock;
  $("close").hidden = lock;
  $("veil").hidden = false;
  $("heading").textContent = title;
  let area = $("content");
  area.innerHTML = html;
  let group = document.createElement("div");
  group.className = "pair";
  area.append(group);
  for (let [text, callback] of actions) {
    let el = document.createElement("button");
    el.textContent = text;
    el.onclick = () => {
      locked = false;
      close();
      callback();
    };
    group.append(el);
  }
  document.querySelector("article").scrollTop = 0;
}
$("close").onclick = close;
$("veil").onclick = (e) => {
  if (e.target === $("veil")) close();
};
onkeydown = (e) => {
  if (e.key === "Escape") close();
};
function help() {
  modal(
    "Como pescar",
    `<img src="${art.friend.src}" alt="Capivara com vara de bambu"><label><i>1</i>Segure sobre o rio para preparar a vara. Solte para lançar a linha.</label><label><i>2</i>Espere a boia afundar. Quando o “!” aparecer, toque para fisgar.</label><label><i>3</i>Segure para recolher. Quando o peixe puxar e a vara dobrar, solte até ele descansar.</label><small>Arraste a cena para girar a câmera. Use o controle à esquerda para andar ou remar.</small>`,
    [["Entendi", () => {}]],
  );
}
$("help").onclick = help;
function album() {
  modal(
    "Álbum de peixes",
    `<small>${Object.keys(save.records).length} de 10 espécies • ${save.coins} moedas • Aquário ${save.tank.length}/8</small>` +
      species
        .map(
          ([name], i) =>
            `<div class="row"><span style="${save.records[i] ? "" : "filter:brightness(.32)"}">${fish(i)}</span>${save.records[i] ? name : "???"} <small>${save.records[i] ? save.records[i] + " cm" : "—"}</small></div>`,
        )
        .join(""),
    [["Ver aquário", tank]],
  );
}
function tank() {
  modal(
    "Aquário",
    save.tank.length
      ? save.tank
          .map(
            ({ i, size }, j) =>
              `<div class="row">${fish(i)}${species[i][0]} • ${size} cm<button data-out="${j}">Soltar</button></div>`,
          )
          .join("")
      : "<p>Guarde um peixe na próxima captura para vê-lo aqui.</p>",
    [["Álbum", album]],
  );
  document.querySelectorAll("[data-out]").forEach(
    (b) =>
      (b.onclick = () => {
        save.tank.splice(+b.dataset.out, 1);
        persist();
        tank();
      }),
  );
}
$("album").onclick = album;
function climate(name) {
  if (name !== weather) {
    previous = weather;
    weather = name;
    fade = 0;
  }
}
$("weather").onclick = () =>
  modal(
    "Tempo no rio",
    `<p>${auto ? "O tempo muda sozinho." : "O tempo está fixo."}</p>`,
    [
      ["Sol", "sun"],
      ["Nublado", "mist"],
      ["Chuva", "rain"],
      ["Noite", "night"],
      ["Automático", "auto"],
    ].map(([title, id]) => [
      title,
      () => {
        auto = id === "auto";
        cycle = 0;
        climate(auto ? "sun" : id);
      },
    ]),
  );
function menu() {
  if (scene === "search") return otter();

  let items = [
    ["Continuar", () => {}],
    [atSea() ? "Opções do bote" : "Bote a remo", () => $("boat").click()],
    ["Álbum", album],
    ["Como jogar", help],
  ];
  if (!["idle", "row", "rest", "done"].includes(stage))
    items.push(["Recolher linha", () => set("idle")]);
  items.push([
    "Voltar ao início",
    () => {
      visit("shore");
      set("title");
      $("game").classList.add("opening");
      $("hud").hidden = true;
      $("play").hidden = false;
    },
  ]);
  modal("À beira do rio", "", items);
}
$("menu").onclick = menu;
$("play").onclick = () => {
  if (!started && !enabled && !audio && window.AudioContext) toggleSound();
  started = true;
  $("game").classList.remove("opening");
  $("play").hidden = true;
  $("hud").hidden = false;
  set("idle");
};
function set(next) {
  stage = next;
  age = 0;
  hold = false;
  $("tip").textContent = "";
}
let target,
  end,
  delay,
  index,
  progress,
  tension,
  pulling,
  phase,
  message,
  pointer;
function caught() {
  set("caught");
  note(430, 930, 0.5);
  let [name, , min, max] = species[index],
    size = Math.round(min + Math.random() * (max - min)),
    price = Math.ceil(size / 4),
    best = save.records[index] || 0;
  save.records[index] = Math.max(size, best);
  persist();
  function finish(text) {
    message = text;
    set("done");
  }
  let options = [
    ["Soltar", () => finish("De volta ao rio!")],
    [
      "Vender • " + price,
      () => {
        save.coins += price;
        persist();
        finish(`+${price} moedas`);
      },
    ],
  ];
  if (save.tank.length < 8)
    options.splice(1, 0, [
      "Guardar",
      () => {
        save.tank.push({ i: index, size });
        persist();
        finish("Peixe no aquário!");
      },
    ]);
  modal(
    name,
    `<div style="font-size:2em">${fish(index)}</div><p>${size} cm • ${Math.round(size ** 3 * 0.016)} g</p><small>${!best ? "Nova figurinha!" : size > best ? "Novo recorde!" : "Recorde: " + best + " cm"}${save.tank.length >= 8 ? " • Aquário cheio" : ""}</small>`,
    options,
    true,
  );
}
function miss() {
  message = "Escapou! Vamos tentar de novo?";
  set("done");
}
function pos(e) {
  let r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) * 720) / r.width,
    y: ((e.clientY - r.top) * 405) / r.height,
  };
}
canvas.onpointerdown = (e) => {
  if (paused || stage === "title" || !e.isPrimary) return;
  canvas.setPointerCapture(e.pointerId);
  pointer = e.pointerId;
  const p = pos(e);
  if (scene === "search" && valley.collect(p)) return;
  if (stage === "rest") return boatMenu();
  valley.start(p);
  if (stage === "bite") {
    note(290, 700);
    set("fight");
    progress = 0;
    tension = 0;
    pulling = false;
    phase = 1.9;

    return;
  }
  if (stage === "fight") {
    hold = true;
    return;
  }
  if (stage === "row" || scene === "search") return;
  if (stage === "idle" || stage === "done") {
    target = p;
    set("charge");
  } else if (stage === "wait") {
    valley.twitch();
    note(220, 90);
  }
};
canvas.onpointermove = (e) => {
  if (pointer !== e.pointerId || !e.buttons || paused || stage === "title")
    return;
  if (valley.drag(pos(e))) return;
  if (stage === "charge") target = pos(e);
};
canvas.onpointercancel = () => {
  boat.rowing = false;
  hold = false;
  if (stage === "charge") set("idle");
};
canvas.onpointerup = (e) => {
  if (e.pointerId !== pointer) return;
  boat.rowing = false;
  hold = false;
  if (
    paused ||
    scene === "search" ||
    stage === "fight" ||
    stage === "bite" ||
    valley.rotating
  )
    return;
  if (valley.onPlayer(pos(e)) && stage !== "wait") {
    if (stage === "charge") set("idle");
    if (atSea()) boatMenu();
    else menu();
    return;
  }
  if (stage !== "charge") return;
  let force = clamp(age / 1.2, 0, 1);
  end = force;
  valley.cast(target, force);
  set("cast");
  note(280, 860, 0.23);
};
function update(dt) {
  age += dt;
  if (stage === "title") return;
  cycle += dt;
  if (auto)
    climate(
      ["sun", "mist", "rain", "mist", "sun", "night"][
        Math.floor(cycle / 55) % 6
      ],
    );
  fade = Math.min(1, fade + dt / 3);
  let hint = "";
  valley.move(dt);
  switch (stage) {
    case "search":
      hint =
        save.parts === 1
          ? "Falta o banco à direita do deque"
          : save.parts === 2
            ? "Falta o remo à esquerda do deque"
            : "Encontre o remo e o banco na paisagem";
      break;
    case "rest":
      hint = age < 3 ? "Toque no rio quando quiser voltar" : "";
      break;
    case "row":
      hint =
        age < 9 ? "Use o controle para remar • Toque no bote para pescar" : "";
      break;
    case "idle":
      hint = age < 6 ? "Arraste para olhar • Segure e solte para pescar" : "";
      break;
    case "charge":
      hint = "Solte para lançar";
      break;
    case "cast":
      if (age > 0.64) {
        delay = 10 + Math.random() * 10;
        index = chooseFish();
        set("wait");
        note(540, 72, 0.35);
      }
      break;
    case "wait":
      if (age < 4) hint = "Observe a boia…";
      if (age > delay) {
        set("bite");
        note(800, 1530, 0.3);
      }
      break;
    case "bite":
      hint = "Toque agora para fisgar!";
      if (age > 3.8) miss();
      break;
    case "fight":
      phase -= dt;
      if (phase <= 0) {
        pulling = !pulling;
        phase = pulling ? 1 + index * 0.09 : 1.65 + Math.random() * 0.6;
        if (pulling) note(450, 100, 0.38);
      }
      if (hold) {
        if (pulling) tension += dt;
        else progress += dt / (3.5 + index * 0.35);
      } else tension = Math.max(0, tension - dt * 0.65);
      hint = pulling ? "Solte! Ele está puxando" : "Segure para recolher";
      if (progress >= 1) return caught();
      if (tension > 1.35 - index * 0.07 || age > 40) miss();
      break;
    case "done":
      hint = message;
      if (age > 2.1) set("idle");
      break;
  }
  if ($("tip").textContent !== hint) $("tip").textContent = hint;
}
let prev = performance.now(),
  bird = 6;
function frame(now) {
  const dt = clamp((now - prev) / 1000, 0, 0.1);
  prev = now;
  requestAnimationFrame(frame);
  if (paused) return;
  time += dt;
  update(dt);
  valley.render(dt);
  const opening = stage === "title";
  if (enabled) {
    noiseGain.gain.setTargetAtTime(
      !opening && weather === "rain" ? 0.49 : 0.15 + 0.035 * sin(time * 0.6),
      audio.currentTime,
      0.25,
    );
    bird -= dt;
    if (bird < 0) {
      if (opening || weather === "sun") note(1900, 3200, 0.17, 0.012);
      bird = Math.random() < 0.45 ? 0.22 : 4 + Math.random() * 7;
    }
  }
}
