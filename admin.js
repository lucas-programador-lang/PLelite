// ===================================================================
// PL ELITE — admin.js
// Usado apenas por admin.html.
// Protege a rota (role === "admin") e implementa o CRUD do painel:
// usuários, campanhas, publicações, validações e bonificação/sorteio.
// Tudo em tempo real via onValue() — a tela atualiza sozinha assim
// que o dado muda no banco, sem precisar recarregar a página.
// ===================================================================

import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  ref, onValue, get, set, update, remove, push
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const WORKER_URL = "https://apidaplielite.lucas-dev-programador.workers.dev";

const sidebarUserNameEl = document.getElementById("sidebarUserName");
const sidebarAvatarEl = document.getElementById("sidebarAvatar");
const logoutBtn = document.getElementById("logoutBtn");
const gateDenied = document.getElementById("gateDenied");
const adminContent = document.getElementById("adminContent");

logoutBtn.addEventListener("click", () => signOut(auth));

let currentAdminName = "";
let listenersAttached = false;
let raffleFormPrefilled = false;

// Caches locais alimentados pelos listeners onValue.
let usersCache = {};
let campaignsCache = {};
let metricsCache = {};
let postsCache = {};
let tutorialsCache = {};
let validationsCache = {};
let raffleCache = {};
let raffleEntriesCache = {};
let notifsCache = {};
let auditCache = {};

let editingUid = null;
let editingCampaignId = null;
let editingPostId = null;
let editingTutorialId = null;

/* ---------- Guarda de rota (somente admin, em tempo real) ---------- */

onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "/login";
    return;
  }

  onValue(ref(db, `users/${user.uid}`), (snap) => {
    const userData = snap.exists() ? snap.val() : null;

    if (!userData || userData.role !== "admin") {
      gateDenied.classList.remove("is-hidden");
      adminContent.classList.add("is-hidden");
      return;
    }

    currentAdminName = userData.name || user.email;
    sidebarUserNameEl.textContent = currentAdminName;
    sidebarAvatarEl.textContent = currentAdminName.trim().charAt(0).toUpperCase();
    gateDenied.classList.add("is-hidden");
    adminContent.classList.remove("is-hidden");

    if (!listenersAttached) {
      initTabs();
      bindUserSearch();
      bindEditUserModal();
      bindEditCampaignModal();
      bindEditPostModal();
      bindCampaignFilters();
      bindPostFilters();
      bindValidationFilters();
      attachRealtimeListeners();
      listenersAttached = true;
    }
  });
});

/* ---------- Abas ---------- */

/* ---------- Roteamento do navegador (History API) ----------
 * Cada aba tem uma URL limpa: /admin (visão geral), /admin/users, /admin/tutorials...
 * Voltar/Avançar do navegador troca de aba, F5 continua na mesma aba e o link
 * pode ser copiado. Requer o rewrite de /admin/* no _redirects (Cloudflare Pages).
 * Links antigos no formato /admin#/users continuam funcionando. */
const DEFAULT_TAB = "overview";
const ADMIN_BASE = "/admin";
let tabsInitialized = false;

function initTabs() {
  if (tabsInitialized) return;
  tabsInitialized = true;

  const tabs = document.querySelectorAll(".admin-tab");
  const validTabs = new Set([...tabs].map((t) => t.dataset.tab));

  // Rota guardada pelo 404.html (hospedagem sem rewrite): restaura a URL pedida.
  try {
    const saved = sessionStorage.getItem("plelite:redirect");
    if (saved) {
      sessionStorage.removeItem("plelite:redirect");
      if (/^\/admin(\.html)?\/?$/.test(location.pathname)) {
        history.replaceState(null, "", saved);
      }
    }
  } catch (e) {}

  function pathForTab(name) {
    return name === DEFAULT_TAB ? ADMIN_BASE : `${ADMIN_BASE}/${name}`;
  }

  function tabFromLocation() {
    let name = "";
    try {
      name = decodeURIComponent(
        location.pathname.replace(/^\/admin(\.html)?/, "").replace(/^\/+|\/+$/g, "")
      );
    } catch {
      name = "";
    }
    // Compatibilidade com links antigos: /admin#/users
    if (!name) {
      try {
        name = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
      } catch {
        name = "";
      }
    }
    return validTabs.has(name) ? name : DEFAULT_TAB;
  }

  function showTab(name) {
    tabs.forEach((t) => t.classList.toggle("is-active", t.dataset.tab === name));
    document.querySelectorAll(".admin-section").forEach((s) => {
      s.classList.toggle("is-active", s.id === `tab-${name}`);
    });
    window.scrollTo(0, 0);
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = pathForTab(tab.dataset.tab);
      if (location.pathname !== target || location.hash) {
        history.pushState({ tab: tab.dataset.tab }, "", target + location.search);
      }
      showTab(tab.dataset.tab);
      closeSidebar();
    });
  });

  window.addEventListener("popstate", () => {
    showTab(tabFromLocation());
    closeSidebar();
  });

  // Normaliza a URL inicial (ex.: /admin#/users -> /admin/users, aba inválida -> /admin).
  const initial = tabFromLocation();
  const canonical = pathForTab(initial);
  if (location.pathname !== canonical || location.hash) {
    history.replaceState({ tab: initial }, "", canonical + location.search);
  }
  showTab(initial);
}

/* ---------- Sidebar (gaveta no mobile) ---------- */

const sidebarEl = document.getElementById("sidebar");
const sidebarOverlayEl = document.getElementById("sidebarOverlay");
const sidebarToggleEl = document.getElementById("sidebarToggle");
const sidebarCloseEl = document.getElementById("sidebarClose");

function openSidebar() {
  sidebarEl.classList.add("is-open");
  sidebarOverlayEl.classList.add("is-open");
}

function closeSidebar() {
  sidebarEl.classList.remove("is-open");
  sidebarOverlayEl.classList.remove("is-open");
}

sidebarToggleEl.addEventListener("click", openSidebar);
sidebarCloseEl.addEventListener("click", closeSidebar);
sidebarOverlayEl.addEventListener("click", closeSidebar);

/* ---------- Listeners em tempo real ---------- */

function attachRealtimeListeners() {
  onValue(ref(db, "users"), (snap) => {
    usersCache = snap.exists() ? snap.val() : {};
    renderUsersTable();
    renderRaffleAdmin();
    populateNotifTargets();
    populateVisibilityOptions();
    renderOverview();
    renderFinanceiro();
    renderHistoryTable();
  });

  onValue(ref(db, "campaigns"), (snap) => {
    campaignsCache = snap.exists() ? snap.val() : {};
    renderCampaignsTable();
    renderValidationsTable();
    renderOverview();
    renderFinanceiro();
    renderHistoryTable();
  });

  onValue(ref(db, "metrics"), (snap) => {
    metricsCache = snap.exists() ? snap.val() : {};
    renderOverview();
  });

  onValue(ref(db, "posts"), (snap) => {
    postsCache = snap.exists() ? snap.val() : {};
    renderPostsTable();
  });

  onValue(ref(db, "tutorials"), (snap) => {
    tutorialsCache = snap.exists() ? snap.val() : {};
    renderTutorialsTable();
  }, (err) => {
    console.error("Erro ao ler tutoriais:", err);
    const body = document.getElementById("tutorialsTableBody");
    if (body) body.innerHTML = `<tr><td colspan="5">Não foi possível carregar os tutoriais (verifique as regras do Firebase).</td></tr>`;
  });

  onValue(ref(db, "validations"), (snap) => {
    validationsCache = snap.exists() ? snap.val() : {};
    renderValidationsTable();
    renderHistoryTable();
  });

  onValue(ref(db, "raffle"), (snap) => {
    raffleCache = snap.exists() ? snap.val() : {};
    renderRaffleAdmin();
    renderFinanceiro();
  });

  onValue(ref(db, "raffleEntries"), (snap) => {
    raffleEntriesCache = snap.exists() ? snap.val() : {};
    renderRaffleAdmin();
  });

  onValue(ref(db, "notifications"), (snap) => {
    notifsCache = snap.exists() ? snap.val() : {};
    renderNotifsTable();
  });

  onValue(ref(db, "auditLog"), (snap) => {
    auditCache = snap.exists() ? snap.val() : {};
    renderAuditTable();
  });
}

/* ---------- Visão geral ---------- */

function renderOverview() {
  const users = Object.values(usersCache);
  const campaigns = Object.values(campaignsCache);

  const activeUsers = users.filter((u) => u.isAuthorized && !u.isBlocked).length;
  const finished = campaigns.filter((c) => c.status === "concluida" || c.status === "cancelada");
  const successRate = finished.length
    ? Math.round((finished.filter((c) => c.status === "concluida").length / finished.length) * 100)
    : 0;

  document.getElementById("ovRewards").textContent = formatCurrency(metricsCache.totalRewardsDistributed || 0);
  document.getElementById("ovBonusFund").textContent = formatCurrency(metricsCache.bonusFund || 0);
  document.getElementById("ovActiveUsers").textContent = activeUsers;
  document.getElementById("ovCompletionRate").textContent = `${successRate}%`;
}

/**
 * Dashboard financeiro separado, com os números que o briefing pede:
 * total pago em patrocínios, total arrecadado pra sorteios, total de
 * participantes, total de oportunidades e a contagem por status.
 */
function renderFinanceiro() {
  const campaigns = Object.values(campaignsCache);

  const totalPago = campaigns
    .filter((c) => c.result)
    .reduce((sum, c) => sum + (c.budget || 0), 0);

  const participantUids = new Set();
  campaigns.forEach((c) => {
    if (c.participants) Object.keys(c.participants).forEach((uid) => participantUids.add(uid));
  });

  const finalizadas = campaigns.filter((c) => c.status === "concluida" || c.status === "cancelada").length;
  const andamento = campaigns.filter((c) => c.status === "ativa" || c.status === "andamento").length;

  document.getElementById("fTotalPago").textContent = formatCurrency(totalPago);
  document.getElementById("fTotalSorteios").textContent = formatCurrency(raffleCache.fund || 0);
  document.getElementById("fTotalParticipantes").textContent = participantUids.size;
  document.getElementById("fTotalOportunidades").textContent = campaigns.length;
  document.getElementById("fFinalizadas").textContent = finalizadas;
  document.getElementById("fAndamento").textContent = andamento;
}

/* ---------- Usuários ---------- */

function bindUserSearch() {
  document.getElementById("userSearch").addEventListener("input", renderUsersTable);
}

/**
 * Popula os <select multiple> de "visível só para" (criar e editar
 * campanha) com os usuários autorizados e não bloqueados.
 */
function populateVisibilityOptions() {
  const authorizedUsers = Object.entries(usersCache).filter(([, u]) => u.isAuthorized && !u.isBlocked);
  const optionsHtml = authorizedUsers
    .map(([uid, u]) => `<option value="${uid}">${escapeHtml(u.name || u.email)}</option>`)
    .join("");
  const cSelect = document.getElementById("cVisibleTo");
  const ecSelect = document.getElementById("ecVisibleTo");
  if (cSelect) cSelect.innerHTML = optionsHtml;
  if (ecSelect) ecSelect.innerHTML = optionsHtml;
}

function readVisibleTo(selectEl) {
  const selected = Array.from(selectEl.selectedOptions).map((o) => o.value);
  if (selected.length === 0) return null;
  const obj = {};
  selected.forEach((uid) => { obj[uid] = true; });
  return obj;
}

let userFilter = "todos";
let openUid = null;      // usuário mostrado na ficha
let sheetOpen = false;   // no celular a ficha só abre ao tocar

const userFilterTests = {
  todos: () => true,
  elegiveis: (u) => Boolean(u.referredBy),
  bloqueados: (u) => Boolean(u.isBlocked || u.isBanned)
};

function userInitials(u) {
  const parts = String(u.name || u.email || "?").trim().split(/\s+/);
  return escapeHtml(((parts[0]?.[0] || "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase());
}

function userStatusTag(u) {
  const [cls, text] = u.isBanned ? ["cancelada", "Banido"]
    : u.isBlocked ? ["cancelada", "Bloqueado"]
    : u.isAuthorized ? ["ativa", "Autorizado"]
    : ["andamento", "Pendente"];
  return `<span class="status-tag status-${cls}">${text}</span>`;
}

function userEligibleTag(u) {
  return u.referredBy
    ? `<span class="status-tag status-ativa">Elegível</span>`
    : `<span class="status-tag status-cancelada">Não elegível</span>`;
}

const userRole = (u) => (u.role === "admin" ? "Administrador" : "Usuário");

function renderUsersTable() {
  const term = document.getElementById("userSearch").value.trim().toLowerCase();
  const all = Object.entries(usersCache);

  document.querySelectorAll("#userFilters button").forEach((b) => {
    b.querySelector("b").textContent = all.filter(([, u]) => userFilterTests[b.dataset.filtro](u)).length;
    b.setAttribute("aria-pressed", String(b.dataset.filtro === userFilter));
  });

  const entries = all
    .filter(([, u]) => userFilterTests[userFilter](u))
    .filter(([, u]) => !term || (u.name || "").toLowerCase().includes(term) || (u.email || "").toLowerCase().includes(term))
    .sort(([, a], [, b]) => (a.name || a.email || "").localeCompare(b.name || b.email || "", "pt-BR"));

  if (!entries.some(([uid]) => uid === openUid)) {
    openUid = entries[0]?.[0] || null;
    sheetOpen = false;
  }

  document.getElementById("usersList").innerHTML = entries.length
    ? entries.map(([uid, u]) => `
      <li class="${uid === openUid ? "is-open" : ""}">
        <input type="checkbox" class="user-select" data-uid="${uid}" aria-label="Selecionar ${escapeHtml(u.name || u.email || uid)}" ${selectedUsers.has(uid) ? "checked" : ""}>
        <button type="button" data-open="${uid}">
          <span class="us-avatar">${userInitials(u)}</span>
          <span class="us-quem"><b>${escapeHtml(u.name || "—")}</b><small>${escapeHtml(u.email || "—")}</small></span>
          <span class="us-tags"><small>${userRole(u)}</small>${userStatusTag(u)}${userEligibleTag(u)}</span>
        </button>
      </li>`).join("")
    : `<li class="us-vazio">Nenhum usuário encontrado.</li>`;

  renderUserDetail();
  updateEligibilityBar();
}

function renderUserDetail() {
  const box = document.getElementById("userDetail");
  const uid = openUid;
  const u = uid && usersCache[uid];
  box.hidden = !u;
  box.classList.toggle("is-open", Boolean(u) && sheetOpen);
  if (!u) { box.innerHTML = ""; return; }

  const btn = (action, text, cls = "") =>
    `<button type="button" class="btn-mini ${cls}" data-action="${action}" data-uid="${uid}">${text}</button>`;
  const field = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;

  box.innerHTML = `
    <header>
      <span class="us-avatar">${userInitials(u)}</span>
      <span class="us-quem"><b>${escapeHtml(u.name || "—")}</b><small>${escapeHtml(u.email || "—")}</small></span>
      <button type="button" class="us-fechar" aria-label="Fechar ficha">×</button>
    </header>
    <div class="us-tags">${userStatusTag(u)}${userEligibleTag(u)}</div>
    ${u.referredBy
      ? `<p class="us-aviso ok">Elegível para sorteios (via: ${escapeHtml(u.referredBy)}).</p>${btn("make-not-eligible", "Tirar elegibilidade")}`
      : `<p class="us-aviso">Este usuário ainda não é elegível. Revise o cadastro antes de liberar.</p>${btn("make-eligible", "Tornar elegível", "us-principal")}`}
    <dl>
      ${field("Função", userRole(u))}
      ${field("Cadastro", u.createdAt ? new Date(u.createdAt).toLocaleDateString("pt-BR") : "—")}
    </dl>
    <div class="us-acoes">
      ${btn("edit", "Editar cadastro")}
      ${u.isAuthorized ? btn("deauthorize", "Remover autorização") : btn("authorize", "Autorizar acesso", "success")}
      ${u.isBlocked ? btn("unblock", "Desbloquear acesso", "success") : btn("block", "Bloquear acesso", "danger")}
      ${u.isBanned ? btn("unban", "Desbanir", "success") : btn("ban", "Banir", "danger")}
      ${btn("delete-user", "Excluir usuário", "danger us-excluir")}
    </div>`;
}

function closeUserSheet() {
  sheetOpen = false;
  document.getElementById("userDetail").classList.remove("is-open");
  document.querySelector(`#usersList [data-open="${openUid}"]`)?.focus();
}

document.getElementById("usersList").addEventListener("click", (e) => {
  const row = e.target.closest("[data-open]");
  if (!row) return;
  openUid = row.dataset.open;
  sheetOpen = true;
  renderUsersTable();
  if (window.matchMedia("(max-width: 900px)").matches) document.querySelector("#userDetail .us-fechar").focus();
});

document.getElementById("usersList").addEventListener("change", (e) => {
  const cb = e.target.closest(".user-select");
  if (!cb) return;
  if (cb.checked) selectedUsers.add(cb.dataset.uid);
  else selectedUsers.delete(cb.dataset.uid);
  updateEligibilityBar();
});

document.getElementById("userDetail").addEventListener("click", (e) => {
  if (e.target.closest(".us-fechar")) return closeUserSheet();
  const b = e.target.closest("[data-action]");
  if (b) handleUserAction(b.dataset.action, b.dataset.uid);
});

document.getElementById("userFilters").addEventListener("click", (e) => {
  const b = e.target.closest("[data-filtro]");
  if (!b) return;
  userFilter = b.dataset.filtro;
  selectedUsers.clear(); // evita agir em usuários que saíram da lista
  renderUsersTable();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && sheetOpen && !document.querySelector(".modal-overlay:not(.is-hidden)")) closeUserSheet();
});

/* ---------- Elegibilidade do sorteio (seleção em lote) ----------
 * "Elegível" = usuário com /users/{uid}/referredBy preenchido (é isso que a
 * tela de Sorteios do usuário verifica). Estes botões preenchem ou limpam
 * esse campo nos usuários selecionados. */
const selectedUsers = new Set();

function visibleUserIds() {
  return [...document.querySelectorAll("#usersList .user-select")].map((cb) => cb.dataset.uid);
}

function updateEligibilityBar() {
  const n = selectedUsers.size;
  document.getElementById("selectedUsersCount").textContent =
    n === 1 ? "1 selecionado" : `${n} selecionados`;
  document.getElementById("makeEligibleBtn").disabled = n === 0;
  document.getElementById("removeEligibleBtn").disabled = n === 0;
  const all = document.getElementById("selectAllUsers");
  const ids = visibleUserIds();
  all.checked = ids.length > 0 && ids.every((id) => selectedUsers.has(id));
}

document.getElementById("selectAllUsers").addEventListener("change", (e) => {
  visibleUserIds().forEach((id) => (e.target.checked ? selectedUsers.add(id) : selectedUsers.delete(id)));
  renderUsersTable();
});

async function setEligibility(eligible) {
  const uids = [...selectedUsers];
  if (uids.length === 0) return;
  const btns = [document.getElementById("makeEligibleBtn"), document.getElementById("removeEligibleBtn")];
  btns.forEach((b) => (b.disabled = true));
  try {
    const updates = {};
    uids.forEach((uid) => {
      updates[`users/${uid}/referredBy`] = eligible ? (usersCache[uid]?.referredBy || "admin") : null;
      // Sem elegibilidade, sai também da lista do sorteio.
      if (!eligible) updates[`raffleEntries/${uid}`] = null;
    });
    await update(ref(db), updates);
    logAction(`${eligible ? "Tornou elegível(is)" : "Removeu a elegibilidade de"} ${uids.length} usuário(s) no sorteio`);
    showToast(
      eligible ? `${uids.length} usuário(s) agora estão elegíveis.` : `Elegibilidade removida de ${uids.length} usuário(s).`,
      "success"
    );
    selectedUsers.clear();
  } catch (err) {
    console.error("Erro ao alterar elegibilidade:", err);
    showToast("Não foi possível alterar a elegibilidade.", "error");
  } finally {
    renderUsersTable();
  }
}

document.getElementById("makeEligibleBtn").addEventListener("click", () => setEligibility(true));
document.getElementById("removeEligibleBtn").addEventListener("click", () => setEligibility(false));

async function handleUserAction(action, uid) {
  if (action === "edit") {
    openEditUserModal(uid);
    return;
  }
  if (action === "make-eligible" || action === "make-not-eligible") {
    selectedUsers.clear();
    selectedUsers.add(uid);
    await setEligibility(action === "make-eligible");
    return;
  }
  const u = usersCache[uid];
  const label = (u && (u.name || u.email)) || uid;

  try {
    if (action === "authorize") {
      await update(ref(db, `users/${uid}`), { isAuthorized: true });
      logAction(`Autorizou o usuário ${label}`);
      showToast(`${label} foi autorizado.`, "success");
    }
    if (action === "deauthorize") {
      await update(ref(db, `users/${uid}`), { isAuthorized: false });
      logAction(`Removeu a autorização de ${label}`);
      showToast(`Autorização de ${label} removida.`, "success");
    }
    if (action === "block") {
      if (!(await showConfirm(`Bloquear o acesso de ${label}?`))) return;
      await update(ref(db, `users/${uid}`), { isBlocked: true });
      logAction(`Bloqueou o usuário ${label}`);
      showToast(`${label} foi bloqueado.`, "success");
    }
    if (action === "unblock") {
      await update(ref(db, `users/${uid}`), { isBlocked: false });
      logAction(`Desbloqueou o usuário ${label}`);
      showToast(`${label} foi desbloqueado.`, "success");
    }
    if (action === "ban") {
      if (!(await showConfirm(`Banir ${label}? A conta fica bloqueada e marcada como banida, mas o histórico é mantido.`))) return;
      await update(ref(db, `users/${uid}`), { isBlocked: true, isBanned: true });
      logAction(`Baniu o usuário ${label}`);
      showToast(`${label} foi banido.`, "success");
    }
    if (action === "unban") {
      await update(ref(db, `users/${uid}`), { isBlocked: false, isBanned: false });
      logAction(`Desbaniu o usuário ${label}`);
      showToast(`${label} foi desbanido.`, "success");
    }
    if (action === "delete-user") {
      if (!(await showConfirm(`Excluir ${label} de vez? Isso remove o cadastro, os comprovantes enviados por ele e as participações em campanhas. Não dá pra desfazer.`))) return;
      await deleteUserCompletely(uid, label);
      showToast(`${label} foi excluído.`, "success");
    }
  } catch (err) {
    showToast("Não foi possível concluir a ação. Tente novamente.", "error");
  }
}

/**
 * Remove o registro do usuário e todo o rastro dele no banco:
 * comprovantes enviados, participações e vagas extras em campanhas.
 * Não apaga a conta de login no Firebase Auth (isso exige Admin SDK
 * via backend/Worker, fora do alcance do client SDK).
 */
async function deleteUserCompletely(uid, label) {
  const [validationsSnap, campaignsSnap] = await Promise.all([
    get(ref(db, "validations")),
    get(ref(db, "campaigns"))
  ]);

  const updates = {};

  if (validationsSnap.exists()) {
    Object.entries(validationsSnap.val()).forEach(([id, v]) => {
      if (v.userId === uid) updates[`validations/${id}`] = null;
    });
  }

  if (campaignsSnap.exists()) {
    Object.keys(campaignsSnap.val()).forEach((campaignId) => {
      updates[`campaigns/${campaignId}/participants/${uid}`] = null;
      updates[`campaigns/${campaignId}/extraSlots/${uid}`] = null;
    });
  }

  updates[`users/${uid}`] = null;

  await update(ref(db), updates);
  logAction(`Excluiu o usuário ${label} e todos os dados relacionados`);
}

/* ---------- Modal: editar usuário ---------- */

const editUserModal = document.getElementById("editUserModal");
const editUserForm = document.getElementById("editUserForm");
const editUserFeedback = document.getElementById("editUserFeedback");

function openEditUserModal(uid) {
  const u = usersCache[uid];
  if (!u) return;
  editingUid = uid;
  document.getElementById("euName").value = u.name || "";
  document.getElementById("euEmail").value = u.email || "";
  hideFeedback(editUserFeedback);
  editUserModal.classList.remove("is-hidden");
}

function bindEditUserModal() {
  document.getElementById("euCancel").addEventListener("click", () => {
    editUserModal.classList.add("is-hidden");
  });

  editUserForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editingUid) return;

    const submitBtn = document.getElementById("euSubmit");
    submitBtn.disabled = true;

    try {
      await update(ref(db, `users/${editingUid}`), {
        name: document.getElementById("euName").value.trim(),
        email: document.getElementById("euEmail").value.trim()
      });
      editUserModal.classList.add("is-hidden");
      showToast("Usuário atualizado!", "success");
    } catch (err) {
      showToast("Não foi possível salvar. Tente novamente.", "error");
    } finally {
      submitBtn.disabled = false;
    }
  });
}

/* ---------- Campanhas ---------- */

document.getElementById("campaignForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById("campaignSubmit");
  submitBtn.disabled = true;

  try {
    const newRef = push(ref(db, "campaigns"));
    const titleValue = document.getElementById("cTitle").value.trim();
    const images = await filesToBase64Array(document.getElementById("cImages").files);
    await set(newRef, {
      title: titleValue,
      requiredPlan: document.getElementById("cPlan").value.trim(),
      machines: document.getElementById("cMachines").value.trim(),
      description: document.getElementById("cDesc").value.trim(),
      images,
      budget: Number(document.getElementById("cBudget").value) || 0,
      maxSlots: Number(document.getElementById("cMaxSlots").value) || 3,
      filledSlots: 0,
      startDate: document.getElementById("cStart").value,
      endDate: document.getElementById("cEnd").value,
      whatsappNumber: document.getElementById("cWhats").value.trim(),
      whatsappMessage: document.getElementById("cWhatsMsg").value.trim(),
      visibleTo: readVisibleTo(document.getElementById("cVisibleTo")),
      status: "ativa",
      createdAt: Date.now()
    });
    logAction(`Criou a campanha "${titleValue}"`);
    showToast("Campanha criada!", "success");
    e.target.reset();
    document.getElementById("cImagesPreview").innerHTML = "";
  } catch (err) {
    console.error("Erro ao criar campanha:", err);
    showToast("Não foi possível criar a campanha. Tente novamente.", "error");
  } finally {
    submitBtn.disabled = false;
  }
});

function bindCampaignFilters() {
  document.getElementById("campaignSearch").addEventListener("input", renderCampaignsTable);
  document.getElementById("campaignStatusFilter").addEventListener("change", renderCampaignsTable);
}

function renderCampaignsTable() {
  const body = document.getElementById("campaignsTableBody");
  const term = document.getElementById("campaignSearch").value.trim().toLowerCase();
  const statusFilter = document.getElementById("campaignStatusFilter").value;
  const entries = Object.entries(campaignsCache).filter(([, c]) => {
    const matchesTerm = !term || (c.title || "").toLowerCase().includes(term);
    const matchesStatus = !statusFilter || c.status === statusFilter;
    return matchesTerm && matchesStatus;
  });

  if (entries.length === 0) {
    body.innerHTML = `<tr><td colspan="6">Nenhuma campanha encontrada.</td></tr>`;
    return;
  }

  body.innerHTML = entries.map(([id, c]) => {
    const extraNames = c.extraSlots ? Object.values(c.extraSlots).map((n) => escapeHtml(n)).join(", ") : "";
    const authorizedUsers = Object.entries(usersCache).filter(([, u]) => u.isAuthorized && !u.isBlocked);
    const participants = c.participants || {};
    const filledCount = Object.keys(participants).length || c.filledSlots || 0;

    const participantChips = Object.entries(participants).map(([uid, name]) => `
      <span class="status-tag status-ativa" style="display:inline-flex;align-items:center;gap:6px;margin:2px 4px 2px 0;">
        ${escapeHtml(name)}
        <button type="button" data-action="remove-participant" data-id="${id}" data-uid="${uid}" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:700;padding:0;">×</button>
      </span>`).join("");

    return `
    <tr>
      <td>${escapeHtml(c.title || "—")}${c.machines ? `<div style="font-size:10.5px;color:var(--text-muted);margin-top:4px;">🛠️ ${escapeHtml(c.machines)}</div>` : ""}${c.visibleTo ? `<div style="font-size:10.5px;color:var(--gold);margin-top:4px;">🔒 Visível só p/ ${Object.keys(c.visibleTo).length} usuário(s)</div>` : ""}</td>
      <td>
        ${filledCount}/${c.maxSlots || 3}
        ${extraNames ? `<div style="font-size:10.5px;color:var(--text-muted);margin-top:4px;">Vaga extra: ${extraNames}</div>` : ""}
        ${participantChips ? `<div style="margin-top:6px;">${participantChips}</div>` : ""}
        <select class="btn-mini" data-action="add-participant" data-id="${id}" style="margin-top:6px;">
          <option value="">Adicionar participante…</option>
          ${authorizedUsers.filter(([uid]) => !participants[uid]).map(([uid, u]) => `<option value="${uid}">${escapeHtml(u.name || u.email)}</option>`).join("")}
        </select>
      </td>
      <td>
        <select class="btn-mini" data-action="status" data-id="${id}">
          ${["ativa", "andamento", "concluida", "cancelada"].map(
            (s) => `<option value="${s}" ${c.status === s ? "selected" : ""}>${s}</option>`
          ).join("")}
        </select>
      </td>
      <td>
        <select class="btn-mini" data-action="result" data-id="${id}">
          <option value="" ${!c.result ? "selected" : ""}>—</option>
          <option value="sucesso" ${c.result === "sucesso" ? "selected" : ""}>🟢 Sucesso</option>
          <option value="prejuizo" ${c.result === "prejuizo" ? "selected" : ""}>🔴 Prejuízo</option>
        </select>
      </td>
      <td>${formatDateRange(c.startDate, c.endDate)}</td>
      <td>
        <div class="row-actions">
          <button class="btn-mini" data-action="edit-campaign" data-id="${id}">Editar</button>
          <button class="btn-mini" data-action="expand" data-id="${id}">+1 vaga</button>
          <select class="btn-mini" data-action="extra-slot-user" data-id="${id}">
            <option value="">Vaga extra p/…</option>
            ${authorizedUsers.map(([uid, u]) => `<option value="${uid}">${escapeHtml(u.name || u.email)}</option>`).join("")}
          </select>
          <button class="btn-mini danger" data-action="delete" data-id="${id}">Excluir</button>
        </div>
      </td>
    </tr>
  `;
  }).join("");

  body.querySelectorAll("select[data-action='status']").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const c = campaignsCache[sel.dataset.id];
      await update(ref(db, `campaigns/${sel.dataset.id}`), { status: sel.value });
      logAction(`Mudou status da campanha "${c.title}" para "${sel.value}"`);
      showToast("Status atualizado.", "success");
    });
  });

  body.querySelectorAll("select[data-action='result']").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const c = campaignsCache[sel.dataset.id];
      const updates = { result: sel.value };
      // Registrar um resultado significa que a campanha acabou — move ela
      // pra "concluída" automaticamente, senão o Resultado fica "preso"
      // numa campanha que continua marcada como ativa/andamento.
      if (sel.value && c.status !== "concluida" && c.status !== "cancelada") {
        updates.status = "concluida";
      }
      await update(ref(db, `campaigns/${sel.dataset.id}`), updates);
      if (sel.value) await finalizeParticipants(sel.dataset.id);
      logAction(`Registrou resultado da campanha "${c.title}": ${sel.value || "—"}`);
      showToast("Resultado registrado — campanha movida para Concluídas.", "success");
    });
  });

  body.querySelectorAll("button[data-action='edit-campaign']").forEach((btn) => {
    btn.addEventListener("click", () => openEditCampaignModal(btn.dataset.id));
  });

  body.querySelectorAll("button[data-action='expand']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const c = campaignsCache[btn.dataset.id];
      await update(ref(db, `campaigns/${btn.dataset.id}`), { maxSlots: (c.maxSlots || 3) + 1 });
      showToast("Vaga adicionada.", "success");
    });
  });

  body.querySelectorAll("select[data-action='extra-slot-user']").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const uid = sel.value;
      if (!uid) return;
      const c = campaignsCache[sel.dataset.id];
      const u = usersCache[uid];
      await update(ref(db, `campaigns/${sel.dataset.id}`), {
        maxSlots: (c.maxSlots || 3) + 1,
        [`extraSlots/${uid}`]: u.name || u.email
      });
      showToast(`Vaga extra concedida a ${u.name || u.email}.`, "success");
    });
  });

  body.querySelectorAll("select[data-action='add-participant']").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const uid = sel.value;
      if (!uid) return;
      const u = usersCache[uid];
      await update(ref(db, `campaigns/${sel.dataset.id}`), {
        [`participants/${uid}`]: u.name || u.email
      });
      showToast(`${u.name || u.email} adicionado como participante.`, "success");
    });
  });

  body.querySelectorAll("button[data-action='remove-participant']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await remove(ref(db, `campaigns/${btn.dataset.id}/participants/${btn.dataset.uid}`));
      showToast("Participante removido.", "success");
    });
  });

  body.querySelectorAll("button[data-action='delete']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!(await showConfirm("Excluir esta campanha?"))) return;
      const c = campaignsCache[btn.dataset.id];
      await remove(ref(db, `campaigns/${btn.dataset.id}`));
      logAction(`Excluiu a campanha "${c.title}"`);
      showToast("Campanha excluída.", "success");
    });
  });
}

/**
 * Marca como FINALIZADO (participantFinalized: true) todos os comprovantes
 * aprovados vinculados a uma campanha, assim que o admin registra o
 * resultado (sucesso ou prejuízo) dela.
 */
async function finalizeParticipants(campaignId) {
  const snap = await get(ref(db, "validations"));
  const validations = snap.exists() ? snap.val() : {};

  const updates = {};
  Object.entries(validations).forEach(([id, v]) => {
    if (v.campaignId === campaignId && v.status === "aprovado") {
      updates[`validations/${id}/participantFinalized`] = true;
      if (v.userId) updates[`users/${v.userId}/myValidations/${id}/participantFinalized`] = true;
    }
  });

  if (Object.keys(updates).length > 0) {
    await update(ref(db), updates);
  }
}

/* ---------- Modal: editar campanha ---------- */

const editCampaignModal = document.getElementById("editCampaignModal");
const editCampaignForm = document.getElementById("editCampaignForm");
const editCampaignFeedback = document.getElementById("editCampaignFeedback");

function openEditCampaignModal(id) {
  const c = campaignsCache[id];
  if (!c) return;
  editingCampaignId = id;
  document.getElementById("ecTitle").value = c.title || "";
  document.getElementById("ecPlan").value = c.requiredPlan || "";
  document.getElementById("ecMachines").value = c.machines || "";
  document.getElementById("ecDesc").value = c.description || "";
  document.getElementById("ecImages").value = "";
  document.getElementById("ecImagesPreview").innerHTML = "";
  const ecCount = c.images && c.images.length ? c.images.length : 0;
  document.getElementById("ecImagesCount").textContent = ecCount ? `(${ecCount} foto${ecCount === 1 ? "" : "s"} atual${ecCount === 1 ? "" : "is"})` : "(nenhuma foto ainda)";
  document.getElementById("ecBudget").value = c.budget || 0;
  document.getElementById("ecMaxSlots").value = c.maxSlots || 3;
  document.getElementById("ecStart").value = c.startDate || "";
  document.getElementById("ecEnd").value = c.endDate || "";
  document.getElementById("ecWhats").value = c.whatsappNumber || "";
  document.getElementById("ecWhatsMsg").value = c.whatsappMessage || "";

  const ecSelect = document.getElementById("ecVisibleTo");
  Array.from(ecSelect.options).forEach((opt) => {
    opt.selected = !!(c.visibleTo && c.visibleTo[opt.value]);
  });

  hideFeedback(editCampaignFeedback);
  editCampaignModal.classList.remove("is-hidden");
}

function bindEditCampaignModal() {
  document.getElementById("ecCancel").addEventListener("click", () => {
    editCampaignModal.classList.add("is-hidden");
  });

  editCampaignForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editingCampaignId) return;

    const submitBtn = document.getElementById("ecSubmit");
    submitBtn.disabled = true;

    try {
      const titleValue = document.getElementById("ecTitle").value.trim();
      const ecFiles = document.getElementById("ecImages").files;
      const payload = {
        title: titleValue,
        requiredPlan: document.getElementById("ecPlan").value.trim(),
        machines: document.getElementById("ecMachines").value.trim(),
        description: document.getElementById("ecDesc").value.trim(),
        budget: Number(document.getElementById("ecBudget").value) || 0,
        maxSlots: Number(document.getElementById("ecMaxSlots").value) || 3,
        startDate: document.getElementById("ecStart").value,
        endDate: document.getElementById("ecEnd").value,
        whatsappNumber: document.getElementById("ecWhats").value.trim(),
        whatsappMessage: document.getElementById("ecWhatsMsg").value.trim(),
        visibleTo: readVisibleTo(document.getElementById("ecVisibleTo"))
      };
      // Só troca as fotos se o admin selecionou arquivos novos — senão
      // mantém as que já estavam salvas na campanha.
      if (ecFiles && ecFiles.length > 0) {
        payload.images = await filesToBase64Array(ecFiles);
      }
      await update(ref(db, `campaigns/${editingCampaignId}`), payload);
      logAction(`Editou a campanha "${titleValue}"`);
      editCampaignModal.classList.add("is-hidden");
      showToast("Campanha atualizada!", "success");
    } catch (err) {
      showToast("Não foi possível salvar. Tente novamente.", "error");
    } finally {
      submitBtn.disabled = false;
    }
  });
}

/* ---------- Publicações ---------- */

document.getElementById("postForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById("postSubmit");
  submitBtn.disabled = true;

  try {
    const newRef = push(ref(db, "posts"));
    const images = await filesToBase64Array(document.getElementById("pImages").files);
    await set(newRef, {
      title: document.getElementById("pTitle").value.trim(),
      category: document.getElementById("pCategory").value.trim(),
      description: document.getElementById("pDesc").value.trim(),
      images,
      redirectLink: document.getElementById("pLink").value.trim(),
      date: Date.now(),
      status: document.getElementById("pStatus").value
    });
    e.target.reset();
    document.getElementById("pImagesPreview").innerHTML = "";
    showToast("Publicação salva!", "success");
  } catch (err) {
    console.error("Erro ao salvar publicação:", err);
    showToast("Não foi possível salvar a publicação. Tente novamente.", "error");
  } finally {
    submitBtn.disabled = false;
  }
});

function bindPostFilters() {
  document.getElementById("postSearch").addEventListener("input", renderPostsTable);
  document.getElementById("postStatusFilter").addEventListener("change", renderPostsTable);
}

function renderPostsTable() {
  const list = document.getElementById("postsList");
  const term = document.getElementById("postSearch").value.trim().toLowerCase();
  const statusFilter = document.getElementById("postStatusFilter").value;
  const all = Object.entries(postsCache);
  const statusOf = (p) => p.status || "publicado";

  document.querySelectorAll("#pbFiltros button").forEach((b) => {
    const v = b.dataset.status;
    b.querySelector("b").textContent = all.filter(([, p]) => !v || statusOf(p) === v).length;
    b.setAttribute("aria-pressed", String(v === statusFilter));
  });

  const entries = all
    .filter(([, p]) => {
      const matchesTerm = !term
        || (p.title || "").toLowerCase().includes(term)
        || (p.category || "").toLowerCase().includes(term);
      return matchesTerm && (!statusFilter || statusOf(p) === statusFilter);
    })
    .sort((a, b) => (b[1].date || 0) - (a[1].date || 0));

  if (entries.length === 0) {
    list.innerHTML = `<li class="pb-vazio">Nenhuma publicação encontrada.</li>`;
    return;
  }

  const STATUS = {
    publicado: ["ativa", "Publicado"],
    rascunho: ["andamento", "Rascunho"],
    arquivado: ["cancelada", "Arquivado"]
  };

  list.innerHTML = entries.map(([id, p]) => {
    const image = p.images?.[0] || p.imageUrl;
    const [cls, label] = STATUS[statusOf(p)] || STATUS.publicado;
    return `
    <li>
      ${image ? `<img class="pb-foto" src="${escapeHtml(image)}" alt="" loading="lazy">` : `<span class="pb-foto">Sem foto</span>`}
      <div class="pb-info">
        <b>${escapeHtml(p.title || "—")}</b>
        <small>${escapeHtml(p.category || "—")} · ${p.date ? new Date(p.date).toLocaleDateString("pt-BR") : "—"}</small>
        <span class="status-tag status-${cls}">${label}</span>
      </div>
      <div class="pb-acoes">
        <button type="button" class="btn-mini" data-action="edit-post" data-id="${id}">Editar</button>
        <button type="button" class="btn-mini danger" data-action="delete-post" data-id="${id}">Excluir</button>
      </div>
    </li>`;
  }).join("");

  list.querySelectorAll("button[data-action='edit-post']").forEach((btn) => {
    btn.addEventListener("click", () => openEditPostModal(btn.dataset.id));
  });

  list.querySelectorAll("button[data-action='delete-post']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const title = postsCache[btn.dataset.id]?.title || "sem título";
      if (!(await showConfirm(`Excluir a publicação "${title}"? Não dá pra desfazer.`))) return;
      try {
        await remove(ref(db, `posts/${btn.dataset.id}`));
        showToast("Publicação excluída.", "success");
      } catch (err) {
        showToast("Não foi possível excluir. Tente novamente.", "error");
      }
    });
  });
}

/* ---------- Modal: editar publicação ---------- */

const editPostModal = document.getElementById("editPostModal");
const editPostForm = document.getElementById("editPostForm");
const editPostFeedback = document.getElementById("editPostFeedback");

function openEditPostModal(id) {
  const p = postsCache[id];
  if (!p) return;
  editingPostId = id;
  document.getElementById("epTitle").value = p.title || "";
  document.getElementById("epCategory").value = p.category || "";
  document.getElementById("epDesc").value = p.description || "";
  document.getElementById("epImages").value = "";
  document.getElementById("epImagesPreview").innerHTML = "";
  const images = p.images || (p.imageUrl ? [p.imageUrl] : []);
  const epCount = images.length;
  document.getElementById("epImagesCount").textContent = epCount ? `(${epCount} foto${epCount === 1 ? "" : "s"} atual${epCount === 1 ? "" : "is"})` : "(nenhuma foto ainda)";
  document.getElementById("epLink").value = p.redirectLink || "";
  document.getElementById("epStatus").value = p.status || "publicado";
  hideFeedback(editPostFeedback);
  editPostModal.classList.remove("is-hidden");
}

function bindEditPostModal() {
  document.getElementById("epCancel").addEventListener("click", () => {
    editPostModal.classList.add("is-hidden");
  });

  editPostForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editingPostId) return;

    const submitBtn = document.getElementById("epSubmit");
    submitBtn.disabled = true;

    try {
      const epFiles = document.getElementById("epImages").files;
      const payload = {
        title: document.getElementById("epTitle").value.trim(),
        category: document.getElementById("epCategory").value.trim(),
        description: document.getElementById("epDesc").value.trim(),
        redirectLink: document.getElementById("epLink").value.trim(),
        status: document.getElementById("epStatus").value
      };
      // Só troca as fotos se o admin selecionou arquivos novos — senão
      // mantém as que já estavam salvas na publicação.
      if (epFiles && epFiles.length > 0) {
        payload.images = await filesToBase64Array(epFiles);
      }
      await update(ref(db, `posts/${editingPostId}`), payload);
      editPostModal.classList.add("is-hidden");
      showToast("Publicação atualizada!", "success");
    } catch (err) {
      showToast("Não foi possível salvar. Tente novamente.", "error");
    } finally {
      submitBtn.disabled = false;
    }
  });
}

/* ---------- Tutoriais (YouTube) ---------- */

function youtubeId(url) {
  const m = String(url || "").match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

const tutorialForm = document.getElementById("tutorialForm");
const tutorialCancelBtn = document.getElementById("tutorialCancel");

function resetTutorialForm() {
  editingTutorialId = null;
  tutorialForm.reset();
  document.getElementById("tutorialFormTitle").textContent = "Novo tutorial";
  document.querySelector("#tutorialSubmit .btn-label").textContent = "Publicar tutorial";
  tutorialCancelBtn.classList.add("is-hidden");
}

tutorialCancelBtn.addEventListener("click", resetTutorialForm);

tutorialForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById("tutorialSubmit");

  const title = document.getElementById("tTitle").value.trim();
  const vid = youtubeId(document.getElementById("tLink").value.trim());

  if (!vid) {
    showToast("Link inválido. Cole um link do YouTube (youtube.com ou youtu.be).", "error");
    return;
  }

  submitBtn.disabled = true;

  const payload = {
    title,
    // Guarda sempre o link no formato padrão — vale pra links curtos, shorts e lives.
    link: `https://www.youtube.com/watch?v=${vid}`,
    videoId: vid,
    description: document.getElementById("tDesc").value.trim(),
    status: document.getElementById("tStatus").value
  };

  try {
    if (editingTutorialId) {
      await update(ref(db, `tutorials/${editingTutorialId}`), payload);
      logAction(`Editou o tutorial "${title}"`);
      showToast("Tutorial atualizado!", "success");
    } else {
      await set(push(ref(db, "tutorials")), { ...payload, date: Date.now() });
      logAction(`Publicou o tutorial "${title}"`);
      showToast("Tutorial publicado!", "success");
    }
    resetTutorialForm();
  } catch (err) {
    console.error("Erro ao salvar tutorial:", err);
    showToast("Não foi possível salvar o tutorial. Tente novamente.", "error");
  } finally {
    submitBtn.disabled = false;
  }
});

function renderTutorialsTable() {
  const body = document.getElementById("tutorialsList");
  const entries = Object.entries(tutorialsCache)
    .sort((a, b) => (b[1].date || 0) - (a[1].date || 0));
  document.getElementById("tuTotal").textContent = entries.length;

  if (entries.length === 0) {
    body.innerHTML = `<li>Nenhum tutorial cadastrado ainda.</li>`;
    return;
  }

  body.innerHTML = entries.map(([id, t]) => {
    const vid = /^[A-Za-z0-9_-]{11}$/.test(t.videoId || "") ? t.videoId : youtubeId(t.link);
    const hidden = t.status === "oculto";
    return `
      <li>
        ${vid ? `<a class="tu-mini" href="https://www.youtube.com/watch?v=${vid}" target="_blank" rel="noopener noreferrer" aria-label="Abrir vídeo ${escapeHtml(t.title || "")}" style="background-image:url(https://i.ytimg.com/vi/${vid}/mqdefault.jpg)"><span>▶︎</span></a>` : `<span class="tu-mini">Sem vídeo</span>`}
        <div class="tu-info">
          <b>${escapeHtml(t.title || "—")}</b>
          <small>${t.date ? new Date(t.date).toLocaleDateString("pt-BR") : "—"}</small>
          ${hidden
            ? `<span class="status-tag status-andamento">Oculto</span>`
            : `<span class="status-tag status-ativa">Publicado</span>`}
        </div>
        <div class="tu-acoes">
          <button type="button" class="btn-mini" data-action="edit-tutorial" data-id="${escapeHtml(id)}">Editar</button>
          <button type="button" class="btn-mini" data-action="toggle-tutorial" data-id="${escapeHtml(id)}">${hidden ? "Publicar" : "Ocultar"}</button>
          <button type="button" class="btn-mini danger" data-action="delete-tutorial" data-id="${escapeHtml(id)}">Excluir</button>
        </div>
      </li>`;
  }).join("");

  body.querySelectorAll("button[data-action='edit-tutorial']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = tutorialsCache[btn.dataset.id];
      if (!t) return;
      editingTutorialId = btn.dataset.id;
      document.getElementById("tTitle").value = t.title || "";
      document.getElementById("tLink").value = t.link || "";
      document.getElementById("tDesc").value = t.description || "";
      document.getElementById("tStatus").value = t.status || "publicado";
      document.getElementById("tutorialFormTitle").textContent = "Editar tutorial";
      document.querySelector("#tutorialSubmit .btn-label").textContent = "Salvar alterações";
      tutorialCancelBtn.classList.remove("is-hidden");
      tutorialForm.dispatchEvent(new Event("tutorial:editar"));
      tutorialForm.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  body.querySelectorAll("button[data-action='toggle-tutorial']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const t = tutorialsCache[btn.dataset.id];
      if (!t) return;
      const next = t.status === "oculto" ? "publicado" : "oculto";
      try {
        await update(ref(db, `tutorials/${btn.dataset.id}`), { status: next });
        logAction(`${next === "oculto" ? "Ocultou" : "Publicou"} o tutorial "${t.title}"`);
        showToast(next === "oculto" ? "Tutorial ocultado." : "Tutorial publicado.", "success");
      } catch (err) {
        console.error("Erro ao alterar status do tutorial:", err);
        showToast("Não foi possível alterar o status.", "error");
      }
    });
  });

  body.querySelectorAll("button[data-action='delete-tutorial']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const t = tutorialsCache[btn.dataset.id];
      if (!t) return;
      if (!(await showConfirm(`Excluir o tutorial "${t.title || "sem título"}"? Não dá pra desfazer.`))) return;
      try {
        await remove(ref(db, `tutorials/${btn.dataset.id}`));
        if (editingTutorialId === btn.dataset.id) resetTutorialForm();
        logAction(`Excluiu o tutorial "${t.title}"`);
        showToast("Tutorial excluído.", "success");
      } catch (err) {
        console.error("Erro ao excluir tutorial:", err);
        showToast("Não foi possível excluir.", "error");
      }
    });
  });
}

/* ---------- Validações (comprovantes) ---------- */

/* ---------- Modal: visualizar print (com zoom, arraste e download) ---------- */

const imageModal = document.getElementById("imageModal");
const imageModalImg = document.getElementById("imageModalImg");
const proofModalViewer = document.getElementById("proofModalViewer");
const imageModalDownload = document.getElementById("imageModalDownload");
const imageModalZoomIn = document.getElementById("imageModalZoomIn");
const imageModalZoomOut = document.getElementById("imageModalZoomOut");

let proofZoomLevel = 1;

function setProofZoom(level) {
  proofZoomLevel = Math.min(3, Math.max(1, Math.round(level * 4) / 4));
  if (proofZoomLevel <= 1) {
    imageModalImg.style.width = "";
    imageModalImg.classList.remove("is-zoomed");
  } else {
    imageModalImg.style.width = `${proofZoomLevel * 100}%`;
    imageModalImg.classList.add("is-zoomed");
  }
  imageModalZoomOut.disabled = proofZoomLevel <= 1;
  imageModalZoomIn.disabled = proofZoomLevel >= 3;
}

function openImageModal(src) {
  imageModalImg.src = src;
  imageModalDownload.href = src;
  proofModalViewer.scrollTop = 0;
  proofModalViewer.scrollLeft = 0;
  setProofZoom(1);
  imageModal.classList.remove("is-hidden");
}

document.getElementById("imageModalClose").addEventListener("click", () => {
  imageModal.classList.add("is-hidden");
  imageModalImg.src = "";
});

imageModalZoomIn.addEventListener("click", () => setProofZoom(proofZoomLevel + 0.5));
imageModalZoomOut.addEventListener("click", () => setProofZoom(proofZoomLevel - 0.5));

// Clique/toque na imagem alterna entre normal e ampliado — jeito rápido
// de ler letra miúda no comprovante sem precisar dos botões.
imageModalImg.addEventListener("click", () => setProofZoom(proofZoomLevel > 1 ? 1 : 2));

// Roda do mouse dá zoom (desktop); dentro do modal, não rola a página.
proofModalViewer.addEventListener("wheel", (e) => {
  e.preventDefault();
  setProofZoom(proofZoomLevel + (e.deltaY < 0 ? 0.25 : -0.25));
}, { passive: false });

// Arrastar com o mouse pra passear pela imagem ampliada (no celular o
// próprio touch-scroll do navegador já resolve isso).
let isDraggingProof = false;
let dragStartX = 0;
let dragStartY = 0;
let dragScrollX = 0;
let dragScrollY = 0;

proofModalViewer.addEventListener("mousedown", (e) => {
  if (proofZoomLevel <= 1) return;
  isDraggingProof = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragScrollX = proofModalViewer.scrollLeft;
  dragScrollY = proofModalViewer.scrollTop;
  proofModalViewer.style.cursor = "grabbing";
});

window.addEventListener("mousemove", (e) => {
  if (!isDraggingProof) return;
  proofModalViewer.scrollLeft = dragScrollX - (e.clientX - dragStartX);
  proofModalViewer.scrollTop = dragScrollY - (e.clientY - dragStartY);
});

window.addEventListener("mouseup", () => {
  isDraggingProof = false;
  proofModalViewer.style.cursor = "";
});

// Campanhas que o admin abriu ou fechou à mão (vale até recarregar a página).
const vlAbertas = new Map();

function bindValidationFilters() {
  document.getElementById("validationSearch").addEventListener("input", renderValidationsTable);
  document.getElementById("validationStatusFilter").addEventListener("change", renderValidationsTable);
  document.getElementById("validationGroups").addEventListener("click", (e) => {
    const summary = e.target.closest("summary");
    if (summary) vlAbertas.set(summary.parentElement.dataset.key, !summary.parentElement.open);
  });
}

function validationStatus(v) {
  return v.status === "aprovado" || v.status === "rejeitado" ? v.status : "pendente";
}

// escapeHtml não troca aspas, então atributos precisam deste.
function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, "&quot;");
}

function validationCard(id, v) {
  const status = validationStatus(v);
  const label = { pendente: "Pendente", aprovado: "Aprovado", rejeitado: "Rejeitado" }[status];
  const name = v.userName || v.userId || "—";
  const data = `data-id="${escapeAttr(id)}" data-name="${escapeAttr(name)}" data-uid="${escapeAttr(v.userId || "")}" data-campaign="${escapeAttr(v.campaignId || "")}"`;
  const print = v.imageBase64
    ? `<button type="button" class="vl-print" data-action="view-print" data-id="${escapeAttr(id)}" aria-label="Ver print de ${escapeAttr(name)}"><img src="${escapeAttr(v.imageBase64)}" alt="" loading="lazy"><span>Ver print</span></button>`
    : `<div class="vl-print vl-sem-print">Sem print</div>`;
  // Quem já foi analisado continua podendo ser corrigido.
  const reject = status !== "rejeitado" ? `<button type="button" class="vl-btn vl-rejeitar" data-action="reject" ${data}>Rejeitar</button>` : "";
  const approve = status !== "aprovado" ? `<button type="button" class="vl-btn vl-aprovar" data-action="approve" ${data}>Aprovar</button>` : "";

  return `
    <article class="vl-card is-${status}">
      <div class="vl-cab">
        <div><strong>${escapeHtml(name)}</strong><small>${escapeHtml(formatDateRange(v.startDate, v.endDate))}</small></div>
        <span class="vl-status">${label}</span>
      </div>
      ${print}
      <p class="vl-obs">${escapeHtml(v.notes || "Sem observações")}</p>
      <div class="vl-acoes">${reject}${approve}</div>
    </article>`;
}

function renderValidationsTable() {
  const body = document.getElementById("validationGroups");
  const term = document.getElementById("validationSearch").value.trim().toLowerCase();
  const statusFilter = document.getElementById("validationStatusFilter").value;
  const all = Object.entries(validationsCache);

  document.querySelectorAll("#validationSummary [data-total]").forEach((el) => {
    el.textContent = all.filter(([, v]) => validationStatus(v) === el.dataset.total).length;
  });

  const entries = all.filter(([, v]) => {
    const matchesTerm = !term
      || (v.userName || "").toLowerCase().includes(term)
      || (v.campaignTitle || "").toLowerCase().includes(term);
    const matchesStatus = !statusFilter || validationStatus(v) === statusFilter;
    return matchesTerm && matchesStatus;
  });

  if (entries.length === 0) {
    body.innerHTML = `<div class="vl-vazio">${term || statusFilter ? "" : "<strong>Tudo em dia</strong>"}<span>Nenhum comprovante encontrado.</span></div>`;
    return;
  }

  const groups = new Map();
  entries.forEach(([id, v]) => {
    const key = v.campaignId || v.campaignTitle || "sem-campanha";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push([id, v]);
  });

  const pendingCount = (list) => list.filter(([, v]) => validationStatus(v) === "pendente").length;
  const newest = (list) => Math.max(...list.map(([, v]) => v.submittedAt || 0));

  body.innerHTML = [...groups]
    .sort(([, a], [, b]) => (pendingCount(b) > 0) - (pendingCount(a) > 0) || newest(b) - newest(a))
    .map(([key, list]) => {
      const campaign = campaignsCache[key];
      const title = campaign?.title || list[0][1].campaignTitle || "Sem campanha";
      const pending = pendingCount(list);
      const filled = Object.keys(campaign?.participants || {}).length;
      const max = Number(campaign?.maxSlots) || 3;
      const slots = campaign
        ? `<span class="vl-vagas"><i><b style="width:${Math.min(100, (filled / max) * 100)}%"></b></i>${filled} de ${max} vagas</span>`
        : "";
      const open = term || statusFilter ? true : (vlAbertas.get(key) ?? pending > 0);
      list.sort(([, a], [, b]) => (validationStatus(b) === "pendente") - (validationStatus(a) === "pendente") || (b.submittedAt || 0) - (a.submittedAt || 0));

      return `
        <details class="vl-grupo" data-key="${escapeAttr(key)}" ${open ? "open" : ""}>
          <summary>
            <span class="vl-letra" aria-hidden="true">${escapeHtml([...title.trim()][0]?.toUpperCase() || "?")}</span>
            <span class="vl-titulo"><strong>${escapeHtml(title)}</strong>${slots}</span>
            <span class="vl-contagem${pending ? " is-pendente" : ""}">${pending ? `${pending} pendente${pending > 1 ? "s" : ""}` : "Tudo analisado"}</span>
            <svg class="vl-seta" aria-hidden="true" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>
          </summary>
          <div class="vl-cards">${list.map(([id, v]) => validationCard(id, v)).join("")}</div>
        </details>`;
    }).join("");

  body.querySelectorAll("button[data-action='view-print']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = validationsCache[btn.dataset.id];
      if (v && v.imageBase64) openImageModal(v.imageBase64);
    });
  });

  body.querySelectorAll("button[data-action='approve']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const { id, uid, campaign, name } = btn.dataset;

      // Avisa (sem bloquear) se aprovar vai estourar o número de vagas da
      // campanha — antes disso o admin não tinha nenhum sinal de lotação.
      if (uid && campaign) {
        const c = campaignsCache[campaign];
        if (c) {
          const participants = c.participants || {};
          const alreadyIn = !!participants[uid];
          const filledCount = Object.keys(participants).length;
          const maxSlots = c.maxSlots || 3;
          if (!alreadyIn && filledCount >= maxSlots) {
            const proceed = await showConfirm(
              `A campanha "${c.title}" já está com todas as ${maxSlots} vagas preenchidas. Aprovar mesmo assim e adicionar mais uma vaga?`
            );
            if (!proceed) return;
          }
        }
      }

      const updates = { [`validations/${id}/status`]: "aprovado" };
      if (uid) updates[`users/${uid}/myValidations/${id}/status`] = "aprovado";
      // Aprovar o comprovante ocupa a vaga na campanha de verdade.
      if (uid && campaign) updates[`campaigns/${campaign}/participants/${uid}`] = name;
      await update(ref(db), updates);
      logAction(`Aprovou o comprovante de ${name}`);
      showToast("Comprovante aprovado! Vaga preenchida na campanha.", "success");
    });
  });

  body.querySelectorAll("button[data-action='reject']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const { id, uid, campaign, name } = btn.dataset;
      const updates = { [`validations/${id}/status`]: "rejeitado" };
      if (uid) updates[`users/${uid}/myValidations/${id}/status`] = "rejeitado";
      // Se essa pessoa já tinha sido aprovada antes (admin corrigindo), libera a vaga de volta.
      if (uid && campaign) updates[`campaigns/${campaign}/participants/${uid}`] = null;
      await update(ref(db), updates);
      logAction(`Rejeitou o comprovante de ${name}`);
      showToast("Comprovante rejeitado.", "success");
    });
  });
}

/* ---------- Histórico de participantes ---------- */

function renderHistoryTable() {
  const list = document.getElementById("historyList");
  const summary = document.getElementById("historySummary");
  const filter = document.querySelector("#historyFilters [aria-pressed='true']").dataset.filter;

  const entries = Object.entries(validationsCache)
    .map(([id, v]) => ({ id, ...v }))
    .filter((v) => v.status === "aprovado")
    .sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0));

  // Conta quantas vezes cada userId aparece no histórico aprovado
  const countByUser = {};
  entries.forEach((v) => {
    countByUser[v.userId] = (countByUser[v.userId] || 0) + 1;
  });

  const done = entries.filter((v) => v.withdrawalDone).length;
  const pending = entries.length - done;
  summary.hidden = entries.length === 0;
  summary.innerHTML = `
    <div><span>Saques a marcar</span><b>${pending}</b></div>
    <div><span>Saques feitos</span><b>${done}</b></div>
    <div class="hs-progresso"><span>${done} de ${entries.length} saques feitos</span>
      <div class="hs-barra"><i style="width:${entries.length ? (done / entries.length) * 100 : 0}%"></i></div></div>`;

  const visible = entries.filter((v) =>
    filter === "todos" || (filter === "feito") === Boolean(v.withdrawalDone));

  if (visible.length === 0) {
    list.innerHTML = `<p class="hs-vazio">${entries.length === 0
      ? "Nenhuma participação aprovada ainda."
      : "Nenhuma participação neste filtro."}</p>`;
    return;
  }

  const step = (ok, title, detail) =>
    `<li class="${ok ? "is-ok" : ""}"><i>${ok ? "✓" : ""}</i><b>${title}</b><span>${detail}</span></li>`;

  list.innerHTML = visible.map((v) => {
    const u = usersCache[v.userId];
    const c = campaignsCache[v.campaignId];
    const userName = (u && u.name) || v.userName || "—";
    const value = c && c.budget ? formatCurrency(c.budget) : "—";
    const initials = userName.trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0)).join("").toUpperCase();
    const result = !c || !c.result
      ? `<span class="hs-resultado">Resultado: —</span>`
      : c.result === "sucesso"
      ? `<span class="hs-resultado is-sucesso">Resultado: sucesso</span>`
      : `<span class="hs-resultado is-prejuizo">Resultado: prejuízo</span>`;

    return `
      <article class="hs-card${v.withdrawalDone ? " is-done" : ""}">
        <header>
          <span class="hs-avatar" aria-hidden="true">${escapeHtml(initials)}</span>
          <div><h4>${escapeHtml(userName)}</h4><small>${escapeHtml(v.campaignTitle || "—")} · ${countByUser[v.userId] || 1}x</small></div>
          <span class="hs-selo">${v.withdrawalDone ? "Concluído" : "Saque pendente"}</span>
        </header>
        <div class="hs-valor"><strong>${value}</strong>${result}</div>
        <ol class="hs-etapas">
          ${step(true, "Entrada", v.startDate ? formatDateOnly(v.startDate) : "—")}
          ${step(Boolean(v.participantFinalized), v.participantFinalized ? "Finalizado" : "Finalização", v.endDate ? formatDateOnly(v.endDate) : "—")}
          ${step(Boolean(v.withdrawalDone), "Saque", v.withdrawalDone ? "feito" : "a marcar")}
        </ol>
        ${v.withdrawalDone
          ? `<p class="hs-feito">✓ Saque feito</p>`
          : `<button type="button" class="hs-marcar" data-action="toggle-withdrawal" data-id="${v.id}" data-uid="${v.userId || ""}">Marcar saque</button>`}
      </article>`;
  }).join("");

  list.querySelectorAll("button[data-action='toggle-withdrawal']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await update(ref(db, `validations/${btn.dataset.id}`), { withdrawalDone: true });
      if (btn.dataset.uid) {
        await update(ref(db, `users/${btn.dataset.uid}/myValidations/${btn.dataset.id}`), { withdrawalDone: true });
      }
    });
  });
}

document.getElementById("historyFilters").addEventListener("click", (e) => {
  const chosen = e.target.closest("button[data-filter]");
  if (!chosen) return;
  chosen.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === chosen)));
  renderHistoryTable();
});

/* ---------- Bonificação / sorteio ---------- */

document.getElementById("raffleForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  await update(ref(db, "raffle"), {
    fund: Number(document.getElementById("rFund").value) || 0,
    date: document.getElementById("rDate").value,
    winner: document.getElementById("rWinner").value.trim(),
    rules: document.getElementById("rRules").value.trim()
  });
  await update(ref(db, "metrics"), { bonusFund: Number(document.getElementById("rFund").value) || 0 });
  showToast("Sorteio atualizado!", "success");
});

document.getElementById("bfIrUsuarios").addEventListener("click", () => {
  document.querySelector('.admin-tab[data-tab="users"]').click();
});

function renderRaffleAdmin() {
  // Só preenche o formulário na primeira vez, pra não apagar o que o
  // admin está digitando se o valor mudar em tempo real vindo de outro lugar.
  if (!raffleFormPrefilled) {
    document.getElementById("rFund").value = raffleCache.fund || "";
    document.getElementById("rDate").value = raffleCache.date || "";
    document.getElementById("rWinner").value = raffleCache.winner || "";
    document.getElementById("rRules").value = raffleCache.rules || "";
    // Só trava depois que os dados do sorteio chegaram do banco.
    raffleFormPrefilled = Object.keys(raffleCache).length > 0;
  }

  renderEligibleTable();

  // Resumo do topo: mostra sempre o que está salvo no banco.
  document.getElementById("bfFund").textContent = formatCurrency(raffleCache.fund || 0);
  document.getElementById("bfDate").textContent = raffleCache.date
    ? raffleCache.date.split("-").reverse().join("/")
    : "A definir";
  document.getElementById("bfCount").textContent = Object.keys(raffleEntriesCache).length;
  document.getElementById("bfStatus").textContent = raffleCache.winner ? "Sorteio realizado" : "Aguardando sorteio";

  const body = document.getElementById("raffleTableBody");
  const list = Object.entries(raffleEntriesCache);

  if (list.length === 0) {
    body.innerHTML = `<tr><td colspan="3">Nenhum usuário qualificado ainda.</td></tr>`;
    return;
  }

  body.innerHTML = list.map(([id, u]) => `
    <tr>
      <td>${escapeHtml(u.name || "—")}</td>
      <td>${escapeHtml(u.email || (usersCache[id] && usersCache[id].email) || "—")}</td>
      <td><button class="btn-mini danger" data-action="remove-entry" data-id="${id}">Remover</button></td>
    </tr>
  `).join("");

  body.querySelectorAll("button[data-action='remove-entry']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await remove(ref(db, `raffleEntries/${btn.dataset.id}`));
    });
  });
}

/* Usuários elegíveis (têm referredBy) — o admin pode qualificar direto no sorteio
 * (grava /raffleEntries/{uid}) ou tirar a elegibilidade. */
function renderEligibleTable() {
  const body = document.getElementById("eligibleTableBody");
  if (!body) return;
  const eligible = Object.entries(usersCache).filter(([, u]) => u && u.referredBy);

  if (eligible.length === 0) {
    body.innerHTML = `<tr><td colspan="4">Nenhum usuário elegível ainda. Torne usuários elegíveis na aba Usuários.</td></tr>`;
    return;
  }

  body.innerHTML = eligible.map(([uid, u]) => {
    const qualified = !!raffleEntriesCache[uid];
    return `
      <tr>
        <td>${escapeHtml(u.name || "—")}</td>
        <td>${escapeHtml(u.email || "—")}</td>
        <td>${qualified
          ? `<span class="status-tag status-ativa">Qualificado</span>`
          : `<span class="status-tag status-andamento">Aguardando participar</span>`}</td>
        <td>
          <div class="row-actions">
            ${qualified
              ? `<button class="btn-mini danger" data-action="unqualify" data-uid="${uid}">Remover do sorteio</button>`
              : `<button class="btn-mini success" data-action="qualify" data-uid="${uid}">Qualificar</button>`}
            <button class="btn-mini" data-action="uneligible" data-uid="${uid}">Tirar elegível</button>
          </div>
        </td>
      </tr>`;
  }).join("");

  body.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const uid = btn.dataset.uid;
      const u = usersCache[uid] || {};
      const label = u.name || u.email || uid;
      btn.disabled = true;
      try {
        if (btn.dataset.action === "qualify") {
          await set(ref(db, `raffleEntries/${uid}`), {
            name: u.name || u.email || "—",
            joinedAt: Date.now(),
            addedByAdmin: true
          });
          logAction(`Qualificou ${label} no sorteio`);
          showToast(`${label} foi qualificado no sorteio.`, "success");
        } else if (btn.dataset.action === "unqualify") {
          await remove(ref(db, `raffleEntries/${uid}`));
          logAction(`Removeu ${label} do sorteio`);
          showToast(`${label} foi removido do sorteio.`, "success");
        } else if (btn.dataset.action === "uneligible") {
          const updates = { [`users/${uid}/referredBy`]: null };
          if (raffleEntriesCache[uid]) updates[`raffleEntries/${uid}`] = null;
          await update(ref(db), updates);
          logAction(`Tirou a elegibilidade de ${label}`);
          showToast(`${label} não está mais elegível.`, "success");
        }
      } catch (err) {
        console.error("Erro na elegibilidade do sorteio:", err);
        showToast("Não foi possível concluir a ação.", "error");
        btn.disabled = false;
      }
    });
  });
}

/* ---------- Avisos / notificações ---------- */

function populateNotifTargets() {
  const select = document.getElementById("nTarget");
  const options = Object.entries(usersCache)
    .map(([uid, u]) => `<option value="${uid}">${escapeHtml(u.name || u.email)}</option>`)
    .join("");
  select.innerHTML = `<option value="all">Todos os usuários</option>${options}`;
}

document.getElementById("notifForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById("notifSubmit");
  submitBtn.disabled = true;

  const form = e.target;
  const target = document.getElementById("nTarget").value;
  const titleValue = document.getElementById("nTitle").value.trim();
  const newRef = push(ref(db, "notifications"));

  try {
    await set(newRef, {
      title: titleValue,
      type: document.getElementById("nType").value,
      message: document.getElementById("nMessage").value.trim(),
      targetUid: target === "all" ? null : target,
      targetName: target === "all" ? "Todos" : (usersCache[target]?.name || usersCache[target]?.email || "—"),
      createdAt: Date.now()
    });
  } catch (err) {
    console.error("Erro ao salvar aviso:", err);
    showToast("Não foi possível enviar o aviso. Tente novamente.", "error");
    submitBtn.disabled = false;
    return;
  }

  logAction(`Enviou o aviso "${titleValue}"`);

  // Dispara a notificação push no celular dos usuários (via Worker).
  // Se o push falhar, o aviso continua salvo e aparece no sininho do site.
  try {
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch(`${WORKER_URL}/send-push`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${idToken}`
      },
      body: JSON.stringify({ notificationId: newRef.key })
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      console.error("Falha no push:", data);
      showToast("Aviso salvo, mas o push não foi enviado.", "error");
    } else if (data.sent > 0) {
      showToast(`Aviso enviado! Push entregue a ${data.sent} aparelho(s).`, "success");
    } else {
      showToast("Aviso enviado! Nenhum aparelho com o app registrado ainda.", "success");
    }
  } catch (err) {
    console.error("Erro ao chamar o Worker de push:", err);
    showToast("Aviso salvo, mas o push não foi enviado.", "error");
  }

  form.reset();
  submitBtn.disabled = false;
});

function renderNotifsTable() {
  const body = document.getElementById("notifsTableBody");
  const entries = Object.entries(notifsCache).sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0));

  const TYPE_LABELS = { resgate: "Resgate", plano: "Plano", prazo: "Prazo", aviso: "Instrução" };

  const term = document.getElementById("nSearch").value.trim().toLowerCase();
  const type = document.getElementById("nFilter").value;
  const shown = entries.filter(([, n]) =>
    (!type || n.type === type) &&
    `${n.title || ""} ${n.message || ""}`.toLowerCase().includes(term));

  if (shown.length === 0) {
    const empty = entries.length ? "Nenhum aviso corresponde à busca." : "Nenhum aviso enviado ainda.";
    body.innerHTML = `<tr><td colspan="5">${empty}</td></tr>`;
    return;
  }

  body.innerHTML = shown.map(([id, n]) => `
    <tr>
      <td><strong>${escapeHtml(n.title || "—")}</strong><span class="notif-snippet">${escapeHtml(n.message || "")}</span></td>
      <td><span class="notif-chip">${TYPE_LABELS[n.type] || "—"}</span></td>
      <td>${escapeHtml(n.targetName || "Todos")}</td>
      <td>${n.createdAt ? new Date(n.createdAt).toLocaleDateString("pt-BR") : "—"}</td>
      <td><button class="btn-mini danger" data-action="delete-notif" data-id="${id}" data-title="${escapeHtml(n.title || "—")}">Excluir</button></td>
    </tr>
  `).join("");

  body.querySelectorAll("button[data-action='delete-notif']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!(await showConfirm("Excluir este aviso?"))) return;
      await remove(ref(db, `notifications/${btn.dataset.id}`));
      logAction(`Excluiu o aviso "${btn.dataset.title}"`);
      showToast("Aviso excluído.", "success");
    });
  });
}

document.getElementById("nSearch").addEventListener("input", renderNotifsTable);
document.getElementById("nFilter").addEventListener("change", renderNotifsTable);

function updateNotifPreview() {
  const title = document.getElementById("nTitle").value.trim();
  const message = document.getElementById("nMessage").value;
  document.getElementById("nPrevTitle").textContent = title || "Título do aviso";
  document.getElementById("nPrevMessage").textContent = message.trim() || "Sua mensagem aparece aqui.";
  document.getElementById("nCount").textContent = `${message.length} caracteres`;
}
document.getElementById("notifForm").addEventListener("input", updateNotifPreview);
// o evento reset dispara antes de os campos serem limpos
document.getElementById("notifForm").addEventListener("reset", () => setTimeout(updateNotifPreview));

/* ---------- Auditoria ---------- */

function logAction(action) {
  push(ref(db, "auditLog"), {
    adminUid: auth.currentUser.uid,
    adminName: currentAdminName,
    action,
    timestamp: Date.now()
  }).catch(() => {});
}

function renderAuditTable() {
  const body = document.getElementById("auditTableBody");

  const entries = Object.values(auditCache)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 100);

  if (entries.length === 0) {
    body.innerHTML = `<tr><td colspan="3">Nenhuma ação registrada ainda.</td></tr>`;
    return;
  }

  body.innerHTML = entries.map((e) => `
    <tr>
      <td>${e.timestamp ? new Date(e.timestamp).toLocaleString("pt-BR") : "—"}</td>
      <td>${escapeHtml(e.adminName || "—")}</td>
      <td>${escapeHtml(e.action || "—")}</td>
    </tr>
  `).join("");
}

/* ---------- Utilitários ---------- */

function formatCurrency(value) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

// Formata uma data no formato "AAAA-MM-DD" (do <input type="date">) sem
// passar por conversão de fuso horário. Usar `new Date("AAAA-MM-DD")`
// interpreta a data como meia-noite UTC — no fuso do Brasil isso podia
// fazer o dia cadastrado pelo admin aparecer um dia antes pro usuário.
function formatDateOnly(dateStr, short) {
  if (!dateStr) return "";
  const parts = String(dateStr).split("-");
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts;
  return short ? `${d}/${m}` : `${d}/${m}/${y}`;
}

function formatDateRange(start, end) {
  if (!start && !end) return "—";
  const s = start ? formatDateOnly(start, true) : "?";
  const e = end ? formatDateOnly(end, true) : "?";
  return `${s} — ${e}`;
}

function hideFeedback(el) {
  el.hidden = true;
  el.textContent = "";
}

/* ---------- Toasts ---------- */

const toastContainer = document.getElementById("toastContainer");

function showToast(message, type = "success") {
  const iconId = type === "success" ? "icon-check-circle" : "icon-alert";

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <svg class="icon"><use href="#${iconId}"></use></svg>
    <span class="toast-message">${escapeHtml(message)}</span>
  `;

  toast.addEventListener("click", () => dismissToast(toast));
  toastContainer.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add("is-visible"));

  setTimeout(() => dismissToast(toast), 4000);
}

function dismissToast(toast) {
  if (!toast.isConnected) return;
  toast.classList.remove("is-visible");
  setTimeout(() => toast.remove(), 300);
}

/* ---------- Modal de confirmação (substitui o confirm() nativo) ---------- */

const confirmModal = document.getElementById("confirmModal");
const confirmModalMessage = document.getElementById("confirmModalMessage");
const confirmModalOk = document.getElementById("confirmModalOk");
const confirmModalCancel = document.getElementById("confirmModalCancel");

/**
 * Substitui window.confirm() por um modal no mesmo estilo visual do resto
 * do painel. Retorna uma Promise<boolean> — uso: if (!(await showConfirm("..."))) return;
 */
function showConfirm(message) {
  confirmModalMessage.textContent = message;
  confirmModal.classList.remove("is-hidden");

  return new Promise((resolve) => {
    const cleanup = (result) => {
      confirmModal.classList.add("is-hidden");
      confirmModalOk.removeEventListener("click", onOk);
      confirmModalCancel.removeEventListener("click", onCancel);
      resolve(result);
    };
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);

    confirmModalOk.addEventListener("click", onOk);
    confirmModalCancel.addEventListener("click", onCancel);
  });
}

// Converte um FileList (input type="file" multiple) em um array de
// data URLs base64 — mesma técnica usada no envio de comprovante pelo
// usuário, só que aceitando vários arquivos de uma vez.
// Redimensiona/comprime a imagem no navegador antes de virar base64 —
// fotos de celular costumam vir com vários MB, o que deixa o banco
// pesado e o carregamento das telas mais lento. Aqui a foto é reduzida
// para no máximo `maxDimension` px no lado maior e reexportada como
// JPEG comprimido (mantendo PNG só quando o arquivo já era PNG, para
// não estragar imagens com transparência, tipo logos).
function compressImage(file, maxDimension = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round(height * (maxDimension / width));
            width = maxDimension;
          } else {
            width = Math.round(width * (maxDimension / height));
            height = maxDimension;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const isPng = file.type === "image/png";
        resolve(isPng ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function filesToBase64Array(fileList) {
  const files = Array.from(fileList || []);
  return Promise.all(files.map((file) => compressImage(file)));
}

// Mostra miniaturas dos arquivos escolhidos num input type="file" antes
// de enviar, com um "x" pra remover algum antes de salvar.
function bindImagePreview(inputId, previewId) {
  const input = document.getElementById(inputId);
  const preview = document.getElementById(previewId);
  if (!input || !preview) return;

  const render = () => {
    preview.innerHTML = "";
    Array.from(input.files || []).forEach((file, idx) => {
      const url = URL.createObjectURL(file);
      const wrap = document.createElement("div");
      wrap.className = "image-preview-thumb";

      const img = document.createElement("img");
      img.src = url;
      img.alt = file.name;
      img.onload = () => URL.revokeObjectURL(url);

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "image-preview-remove";
      removeBtn.setAttribute("aria-label", "Remover foto");
      removeBtn.textContent = "×";
      removeBtn.addEventListener("click", () => {
        const dt = new DataTransfer();
        Array.from(input.files).forEach((f, i) => { if (i !== idx) dt.items.add(f); });
        input.files = dt.files;
        render();
      });

      wrap.appendChild(img);
      wrap.appendChild(removeBtn);
      preview.appendChild(wrap);
    });
  };

  input.addEventListener("change", render);
}

bindImagePreview("cImages", "cImagesPreview");
bindImagePreview("ecImages", "ecImagesPreview");
bindImagePreview("pImages", "pImagesPreview");
bindImagePreview("epImages", "epImagesPreview");

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
