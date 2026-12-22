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
