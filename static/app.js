const moduleMapEl = document.getElementById("moduleMap");
const detailsEl = document.getElementById("details");
const awardsEl = document.getElementById("awards");
const studentLineEl = document.getElementById("studentLine");
const resultBtn = document.getElementById("resultBtn");
const resultModal = document.getElementById("resultModal");
const resultContent = document.getElementById("resultContent");
const closeResultBtn = document.getElementById("closeResultBtn");
const confettiCanvas = document.getElementById("confettiCanvas");
const ctx = confettiCanvas.getContext("2d");

let state = null;
let selectedModuleId = null;

function badgeText(module) {
  if (module.completed) return ["Completed", "b-done"];
  if (module.unlocked) return ["Unlocked", "b-unlocked"];
  return ["Locked", "b-locked"];
}

function parseModuleNumber(moduleId) {
  const n = Number(moduleId);
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
}

function computeMapLayout(modules) {
  const sorted = [...modules].sort(
    (a, b) => parseModuleNumber(a.id) - parseModuleNumber(b.id),
  );
  const byId = new Map(sorted.map((m) => [m.id, m]));
  const depth = new Map();
  const visit = (id, visiting = new Set()) => {
    if (depth.has(id)) return depth.get(id);
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const node = byId.get(id);
    if (!node || !node.prerequisites.length) {
      depth.set(id, 0);
      visiting.delete(id);
      return 0;
    }
    const d =
      Math.max(
        ...node.prerequisites.map((p) => visit(p, visiting)),
      ) + 1;
    depth.set(id, d);
    visiting.delete(id);
    return d;
  };
  sorted.forEach((m) => visit(m.id));

  const columns = [];
  sorted.forEach((m) => {
    const col = depth.get(m.id) || 0;
    if (!columns[col]) columns[col] = [];
    columns[col].push(m);
  });

  const positions = new Map();
  columns.forEach((colItems, colIndex) => {
    colItems.forEach((m, rowIndex) => {
      positions.set(m.id, { col: colIndex, row: rowIndex });
    });
  });

  return {
    columns,
    positions,
    rows: Math.max(...columns.map((c) => c.length), 1),
  };
}

function renderModules() {
  const layout = computeMapLayout(state.modules);
  const cellW = 200;
  const cellH = 150;
  const padX = 80;
  const padY = 60;
  const mapW = Math.max(layout.columns.length * cellW + padX * 2, 600);
  const mapH = Math.max(layout.rows * cellH + padY * 2, 440);

  moduleMapEl.innerHTML = "";
  moduleMapEl.style.width = `${mapW}px`;
  moduleMapEl.style.height = `${mapH}px`;

  const svgNS = "http://www.w3.org/2000/svg";
  const edges = document.createElementNS(svgNS, "svg");
  edges.setAttribute("class", "map-edges");
  edges.setAttribute("viewBox", `0 0 ${mapW} ${mapH}`);
  edges.setAttribute("width", String(mapW));
  edges.setAttribute("height", String(mapH));

  const nodeCenter = (moduleId) => {
    const p = layout.positions.get(moduleId);
    if (!p) return null;
    return {
      x: padX + p.col * cellW + cellW / 2,
      y: padY + p.row * cellH + cellH / 2,
    };
  };

  state.modules.forEach((module) => {
    const to = nodeCenter(module.id);
    if (!to) return;
    module.prerequisites.forEach((preId) => {
      const from = nodeCenter(preId);
      if (!from) return;
      const line = document.createElementNS(svgNS, "path");
      const c1x = from.x + 70;
      const c2x = to.x - 70;
      line.setAttribute(
        "d",
        `M ${from.x} ${from.y} C ${c1x} ${from.y}, ${c2x} ${to.y}, ${to.x} ${to.y}`,
      );
      line.setAttribute("class", module.unlocked ? "edge unlocked" : "edge locked");
      edges.appendChild(line);
    });
  });
  moduleMapEl.appendChild(edges);

  state.modules.forEach((module) => {
    const p = layout.positions.get(module.id);
    if (!p) return;
    const card = document.createElement("div");
    card.className = `module-card ${module.completed ? "done" : ""} ${module.unlocked ? "" : "locked"} ${selectedModuleId === module.id ? "active" : ""}`;

    const centerX = padX + p.col * cellW + cellW / 2 - 32.5;
    const centerY = padY + p.row * cellH + cellH / 2 - 32.5;

    card.style.left = `${centerX}px`;
    card.style.top = `${centerY}px`;

    let icon = '?';
    let fontSize = '32px';
    let color = '#8b7355';
    if (module.completed) {
      icon = '✓';
      fontSize = '32px';
      color = '#1a4d2e';
    } else if (module.unlocked) {
      const idNum = module.id.replace(/\D/g, '');
      icon = idNum || module.id.substring(0, 3).toUpperCase();
      fontSize = idNum && idNum.length > 2 ? '16px' : '20px';
      color = '#2d1f13';
    } else {
      color = '#5d4a3a';
    }

    card.innerHTML = `<div style="font-size: ${fontSize}; font-weight: bold; line-height: 1; color: ${color};">${icon}</div>`;
    card.title = `${module.id} - ${module.name}`;

    card.addEventListener("click", () => {
      selectedModuleId = module.id;
      renderDetails();
      renderModules();
    });
    moduleMapEl.appendChild(card);
  });
}

function renderDetails() {
  if (!selectedModuleId) {
    detailsEl.innerHTML = "<p>Select a module to see details.</p>";
    return;
  }
  const m = state.modules.find((x) => x.id === selectedModuleId);
  if (!m) return;
  const prereq = m.prerequisites.length ? m.prerequisites.join(", ") : "None";
  const canStudy = m.unlocked && !m.completed;
  detailsEl.innerHTML = `
    <h3>${m.id} - ${m.name}</h3>
    <p><strong>Prerequisite:</strong> ${prereq}</p>
    <p><strong>Status:</strong> ${m.completed ? "Completed" : (m.unlocked ? "Ready to study" : "Locked")}</p>
    <button id="studyBtn" class="btn" ${canStudy ? "" : "disabled"}>Study this module</button>
  `;
  const btn = document.getElementById("studyBtn");
  btn?.addEventListener("click", async () => {
    await studyModule(m.id);
  });
}

function renderAwards() {
  awardsEl.innerHTML = "";
  state.awards.forEach((a) => {
    const div = document.createElement("div");
    div.className = `award ${a.earned ? "earned" : ""}`;
    div.innerHTML = `
      <strong>${a.name}</strong>
      <div>ID: ${a.id}</div>
      <small>Need: ${a.prerequisites.length ? a.prerequisites.join(", ") : "None"}</small>
      <div>${a.earned ? "Unlocked" : "Not yet"}</div>
    `;
    awardsEl.appendChild(div);
  });
}

async function loadState() {
  const res = await fetch("/api/state");
  state = await res.json();
  studentLineEl.textContent =
    `${state.student.name} (${state.student.id}) - Completed ${state.completed_count} modules`;
  renderModules();
  renderDetails();
  renderAwards();
}

async function studyModule(moduleId) {
  const res = await fetch("/api/study", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ module_id: moduleId }),
  });
  const data = await res.json();
  if (!res.ok) {
    alert(data.error || "Failed to study module");
    return;
  }
  state = data.state;
  renderModules();
  renderDetails();
  renderAwards();
  studentLineEl.textContent =
    `${state.student.name} (${state.student.id}) - Completed ${state.completed_count} modules`;
  if (data.newly_earned_awards && data.newly_earned_awards.length > 0) {
    const names = data.newly_earned_awards.map((x) => x.name).join(", ");
    launchConfetti();
    alert(`Award earned: ${names}`);
  }
}

function resizeCanvas() {
  confettiCanvas.width = window.innerWidth;
  confettiCanvas.height = window.innerHeight;
}

function launchConfetti() {
  resizeCanvas();
  const particles = Array.from({ length: 140 }, () => ({
    x: Math.random() * confettiCanvas.width,
    y: -20 - Math.random() * confettiCanvas.height * 0.4,
    s: 4 + Math.random() * 6,
    vy: 2 + Math.random() * 3,
    vx: -2 + Math.random() * 4,
    c: ["#facc15", "#22c55e", "#60a5fa", "#f472b6"][Math.floor(Math.random() * 4)],
    r: Math.random() * Math.PI,
  }));
  let frame = 0;
  function draw() {
    frame += 1;
    ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.r += 0.1;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s);
      ctx.restore();
    }
    if (frame < 140) {
      requestAnimationFrame(draw);
    } else {
      ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    }
  }
  draw();
}

resultBtn.addEventListener("click", async () => {
  const res = await fetch("/api/result");
  const data = await res.json();
  resultContent.innerHTML = `
    <p><strong>Student:</strong> ${data.student.name} (${data.student.id})</p>
    <p><strong>Completed modules (${data.completed_modules.length}):</strong> ${data.completed_modules.map((m) => m.id).join(", ") || "None"}</p>
    <p><strong>Earned awards (${data.earned_awards.length}):</strong> ${data.earned_awards.map((a) => a.name).join(", ") || "None"}</p>
  `;
  resultModal.classList.remove("hidden");
});

closeResultBtn.addEventListener("click", () => {
  resultModal.classList.add("hidden");
});

window.addEventListener("resize", resizeCanvas);

loadState();
