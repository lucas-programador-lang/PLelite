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
