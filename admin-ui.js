// Visual do painel admin: saudação, atalhos, grupos do menu e botão flutuante.
// Só usa os botões que já existem; a lógica continua toda no admin.js.
const $ = (s) => document.querySelector(s);
const icon = (n) => `<svg class="icon" aria-hidden="true"><use href="#icon-${n}"></use></svg>`;
const overview = $("#tab-overview");

overview.insertAdjacentHTML("afterbegin", `
  <div class="rosa-hero">
    <div><h1 id="rosaOla">Olá</h1><p>Visão geral do painel administrativo</p></div>
    <button type="button" data-ir="campaigns">Nova campanha</button>
  </div>`);

const fila = [["validations", "check-circle", "Validações", "Conferir comprovantes enviados"],
  ["campaigns", "megaphone", "Campanhas", "Acompanhar vagas e andamento"],
  ["financeiro", "coins", "Financeiro", "Ver recompensas e fundo"]];
const criar = [["campaigns", "megaphone", "Campanha"], ["posts", "list", "Publicação"],
  ["notifications", "bell", "Aviso"], ["tutorials", "play", "Tutorial"]];

overview.insertAdjacentHTML("beforeend", `
  <div class="rosa-grid">
    <section class="rosa-card rosa-fila"><h2>Fila de trabalho</h2>${fila.map(([t, i, n, d]) =>
      `<button type="button" data-ir="${t}">${icon(i)}<span>${n}<small>${d}</small></span></button>`).join("")}</section>
    <section class="rosa-card"><h2>Criar agora</h2><div class="rosa-tiles">${criar.map(([t, i, n]) =>
      `<button type="button" data-ir="${t}">${icon(i)}${n}</button>`).join("")}</div></section>
  </div>`);

overview.addEventListener("click", (e) => {
  const alvo = e.target.closest("[data-ir]");
  if (!alvo) return;
  $(`.admin-tab[data-tab="${alvo.dataset.ir}"]`).click();
  window.scrollTo(0, 0);
});

[["overview", "Geral"], ["campaigns", "Conteúdo"], ["validations", "Controle"]].forEach(([tab, nome]) => {
  $(`.admin-tab[data-tab="${tab}"]`).insertAdjacentHTML("beforebegin", `<p class="rosa-grupo">${nome}</p>`);
});

document.body.insertAdjacentHTML("beforeend",
  `<button type="button" class="rosa-fab" aria-label="Abrir menu">${icon("menu")}Menu</button>`);
$(".rosa-fab").addEventListener("click", () => $("#sidebarToggle").click());

const nome = $("#sidebarUserName");
const saudar = () => {
  const primeiro = nome.textContent.trim().split(/\s+/)[0];
  $("#rosaOla").textContent = primeiro && primeiro !== "—" ? `Olá, ${primeiro}` : "Olá";
};
new MutationObserver(saudar).observe(nome, { childList: true });
saudar();

// ----- Financeiro -----
const fin = $("#tab-financeiro");
const caminhos = {
  fTotalPago: "M12 2v20M17 6H9a3 3 0 000 6h6a3 3 0 010 6H6",
  fTotalSorteios: "M4 10h16v11H4zM3 7h18v3H3zM12 7v14",
  fTotalParticipantes: "M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c1-8 13-8 14 0M17 5a3 3 0 010 6",
  fTotalOportunidades: "M12 3l3 6 6 1-4 4 1 7-6-3-6 3 1-7-4-4 6-1z",
  fFinalizadas: "M4 12l5 5L20 6",
  fAndamento: "M12 7v5l4 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
};
Object.entries(caminhos).forEach(([id, d]) => {
  const card = document.getElementById(id).closest(".metric-card");
  card.classList.add("fin-card", `fin-${id}`);
  card.insertAdjacentHTML("afterbegin", `<svg class="fin-icone" aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>`);
});
fin.querySelector("h3").insertAdjacentHTML("afterend",
  `<div class="fin-topo"><p>Valores e oportunidades da plataforma</p><button type="button" class="btn-ghost">Ver campanhas</button></div>`);
fin.querySelector(".fin-topo button").addEventListener("click", () => $('.admin-tab[data-tab="campaigns"]').click());
fin.insertAdjacentHTML("beforeend", `
  <section class="rosa-card fin-andamento">
    <h2>Andamento das oportunidades</h2>
    <div class="fin-barra" aria-hidden="true"><i></i><b></b></div>
    <p class="fin-legenda"></p>
  </section>`);

function barra() {
  const feitas = Number($("#fFinalizadas").textContent) || 0;
  const abertas = Number($("#fAndamento").textContent) || 0;
  const total = feitas + abertas;
  fin.querySelector(".fin-barra i").style.width = `${total ? (feitas / total) * 100 : 0}%`;
  fin.querySelector(".fin-barra b").style.width = `${total ? (abertas / total) * 100 : 0}%`;
  fin.querySelector(".fin-legenda").textContent = total
    ? `Finalizadas: ${feitas} · Em andamento: ${abertas}`
    : "A barra se preenche quando houver oportunidades.";
}
["fFinalizadas", "fAndamento"].forEach((id) =>
  new MutationObserver(barra).observe(document.getElementById(id), { childList: true, characterData: true, subtree: true }));
barra();

// ----- Nova campanha: prévia ao vivo e "Quem pode ver" -----
const campanha = $("#campaignForm");
const seletor = $("#cVisibleTo");
const pessoas = $("#cpPessoas");
const marcados = new Set(); // mantém a seleção quando a lista de usuários atualiza
let fotoUrl = null;

const dataBr = (v) => (v ? v.split("-").reverse().join("/") : "—");

function previa() {
  $("#cpNome").textContent = $("#cTitle").value.trim() || "Nome da campanha";
  $("#cpInfo").textContent =
    `Plano: ${$("#cPlan").value.trim() || "—"} · ${$("#cMaxSlots").value || 3} vagas · ${dataBr($("#cStart").value)} a ${dataBr($("#cEnd").value)}`;
  $("#cpDesc").textContent = $("#cDesc").value.trim();
  const invalida = $("#cStart").value && $("#cEnd").value && $("#cEnd").value < $("#cStart").value;
  $("#cEnd").setCustomValidity(invalida ? "A data de término deve ser igual ou depois do início." : "");
}

function fotoPrevia() {
  if (fotoUrl) URL.revokeObjectURL(fotoUrl);
  const arquivo = $("#cImages").files[0];
  fotoUrl = arquivo ? URL.createObjectURL(arquivo) : null;
  $("#cpFoto").textContent = arquivo ? "" : "Sem foto";
  $("#cpFoto").style.backgroundImage = fotoUrl ? `url("${fotoUrl}")` : "";
}

function contar() {
  const n = marcados.size;
  $("#cpContagem").textContent = n === 0 ? "Todos os autorizados" : n === 1 ? "1 usuário selecionado" : `${n} usuários selecionados`;
}

function filtrarPessoas() {
  const termo = $("#cpBusca").value.trim().toLowerCase();
  pessoas.querySelectorAll("label").forEach((l) => { l.hidden = !l.textContent.toLowerCase().includes(termo); });
}

// O <select> escondido continua sendo o que o admin.js preenche e lê.
function listarPessoas() {
  const existentes = new Set([...seletor.options].map((o) => o.value));
  marcados.forEach((id) => { if (!existentes.has(id)) marcados.delete(id); });
  pessoas.replaceChildren(...[...seletor.options].map((opcao) => {
    const linha = document.createElement("label");
    const caixa = document.createElement("input");
    caixa.type = "checkbox";
    caixa.checked = opcao.selected = marcados.has(opcao.value);
    caixa.addEventListener("change", () => {
      opcao.selected = caixa.checked;
      if (caixa.checked) marcados.add(opcao.value);
      else marcados.delete(opcao.value);
      contar();
    });
    linha.append(caixa, opcao.textContent);
    return linha;
  }));
  filtrarPessoas();
  contar();
}

campanha.addEventListener("input", previa);
campanha.addEventListener("reset", () => setTimeout(() => {
  marcados.clear();
  listarPessoas();
  previa();
  fotoPrevia();
}));
$("#cpBusca").addEventListener("input", filtrarPessoas);
$("#cpBusca").addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
$("#cWhats").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, ""); });
$("#cImages").addEventListener("change", fotoPrevia);
new MutationObserver(fotoPrevia).observe($("#cImagesPreview"), { childList: true });
new MutationObserver(listarPessoas).observe(seletor, { childList: true });
listarPessoas();
previa();

// ----- Publicações: filtros, status e painel "Nova publicação" -----
const painel = $("#pbPainel");
const statusPost = $("#pStatus");

function pintarStatus() {
  const v = statusPost.value;
  document.querySelectorAll("#pbStatus button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.valor === v)));
  $("#pbNota").textContent = v === "publicado" ? "Os usuários vão ver esta publicação." : "Não aparece para os usuários.";
  $("#postSubmit .btn-label").textContent = v === "publicado" ? "Publicar" : v === "rascunho" ? "Salvar rascunho" : "Salvar arquivada";
}

function abrirPainel(abrir) {
  painel.classList.toggle("is-open", abrir);
  if (abrir) $("#pTitle").focus();
}

$("#pbStatus").addEventListener("click", (e) => {
  const b = e.target.closest("[data-valor]");
  if (!b) return;
  statusPost.value = b.dataset.valor;
  pintarStatus();
});

$("#pbFiltros").addEventListener("click", (e) => {
  const b = e.target.closest("[data-status]");
  if (!b) return;
  $("#postStatusFilter").value = b.dataset.status;
  $("#postStatusFilter").dispatchEvent(new Event("change"));
});

$("#pbNova").addEventListener("click", () => abrirPainel(true));
$("#pbFechar").addEventListener("click", () => { abrirPainel(false); $("#pbNova").focus(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && painel.classList.contains("is-open") && !document.querySelector(".modal-overlay:not(.is-hidden)")) abrirPainel(false);
});

$("#pLink").addEventListener("change", (e) => {
  const v = e.target.value.trim();
  if (v && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(v)) e.target.value = `https://${v}`;
});

// O reset só acontece quando a publicação é salva com sucesso.
$("#postForm").addEventListener("reset", () => setTimeout(() => { pintarStatus(); abrirPainel(false); }));
pintarStatus();

// ----- Tutoriais: prévia do vídeo, "Quem vê" e abas do celular -----
const formTutorial = $("#tutorialForm");
const statusTutorial = $("#tStatus");

function pintarTutorial() {
  const link = $("#tLink").value.trim();
  const id = link.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/)?.[1];
  $("#tuVideo").style.backgroundImage = id ? `url(https://i.ytimg.com/vi/${id}/hqdefault.jpg)` : "";
  $("#tuLinkNota").textContent = !link ? "A miniatura aparece na prévia." : id ? "✓ Link reconhecido." : "Link não reconhecido. Use um link do YouTube.";
  $("#tuNome").textContent = $("#tTitle").value.trim() || "Título do tutorial";
  $("#tuTexto").textContent = $("#tDesc").value.trim();
  document.querySelectorAll("#tuVis button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.valor === statusTutorial.value)));
}

function abaTutorial(aba) {
  $("#tuCorpo").dataset.aba = aba;
  document.querySelectorAll("#tuAbas button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.aba === aba)));
}

formTutorial.addEventListener("input", pintarTutorial);
formTutorial.addEventListener("reset", () => setTimeout(pintarTutorial));
formTutorial.addEventListener("tutorial:editar", () => { abaTutorial("novo"); pintarTutorial(); });
$("#tuVis").addEventListener("click", (e) => {
  const b = e.target.closest("[data-valor]");
  if (!b) return;
  statusTutorial.value = b.dataset.valor;
  pintarTutorial();
});
$("#tuAbas").addEventListener("click", (e) => {
  const b = e.target.closest("[data-aba]");
  if (b) abaTutorial(b.dataset.aba);
});
pintarTutorial();
