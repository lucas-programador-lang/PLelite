// ===================================================================
// PL ELITE — script.js
// Usado apenas por index.html (dashboard).
// Protege a rota (isAuthorized) e mantém tudo em tempo real via
// onValue() do Realtime Database — a tela atualiza sozinha assim que
// o dado muda no banco, sem precisar recarregar a página.
// ===================================================================

import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, onValue, push, set, update } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const WORKER_URL = "https://apidaplielite.lucas-dev-programador.workers.dev";

const sidebarUserNameEl = document.getElementById("sidebarUserName");
const sidebarAvatarEl = document.getElementById("sidebarAvatar");

function updateSidebarUser(name) {
  sidebarUserNameEl.textContent = name;
  sidebarAvatarEl.textContent = (name || "?").trim().charAt(0).toUpperCase();
}
const logoutBtn = document.getElementById("logoutBtn");

const gatePending = document.getElementById("gatePending");
const gateBlocked = document.getElementById("gateBlocked");
const dashboardContent = document.getElementById("dashboardContent");

const metricRewards = document.getElementById("metricRewards");
const metricBonusFund = document.getElementById("metricBonusFund");
const metricActiveUsers = document.getElementById("metricActiveUsers");
const metricActiveCampaigns = document.getElementById("metricActiveCampaigns");

const raffleInfoEl = document.getElementById("raffleInfo");
const postsGridEl = document.getElementById("postsGrid");
const postsCountEl = document.getElementById("postsCount");
const tutorialsGridEl = document.getElementById("tutorialsGrid");
const tutorialsCountEl = document.getElementById("tutorialsCount");

const activeCampaignsEl = document.getElementById("activeCampaigns");
const andamentoCampaignsEl = document.getElementById("andamentoCampaigns");
const completedCampaignsEl = document.getElementById("completedCampaigns");
const activeCountEl = document.getElementById("activeCount");
const andamentoCountEl = document.getElementById("andamentoCount");
const completedCountEl = document.getElementById("completedCount");

const STATUS_LABELS = {
  ativa: "Ativa",
  andamento: "Em andamento",
  concluida: "Meta atingida",
  cancelada: "Cancelada"
};

const STATUS_CLASSES = {
  ativa: "status-ativa",
  andamento: "status-andamento",
  concluida: "status-concluida",
  cancelada: "status-cancelada"
};

/* ---------- Galeria de fotos nos cards (campanhas e publicações) ---------- */
// Guarda as fotos de cada card fora do DOM (evita duplicar base64 grande
// em atributos data-*), indexado pelo próprio id do item no banco — assim
// campanhas e publicações nunca colidem, mesmo re-renderizando em momentos
// diferentes uma da outra.
let galleryStore = {};

function buildGalleryHtml(galleryId, images, altText, withBackdrop) {
  if (!images || images.length === 0) return "";

  galleryStore[galleryId] = images;

  const arrows = images.length > 1
    ? `<button type="button" class="card-gallery-arrow card-gallery-prev" aria-label="Foto anterior">‹</button>
       <button type="button" class="card-gallery-arrow card-gallery-next" aria-label="Próxima foto">›</button>`
    : "";

  const dots = images.length > 1
    ? `<div class="card-gallery-dots">${images.map((_, i) => `<span class="card-gallery-dot${i === 0 ? " is-active" : ""}"></span>`).join("")}</div>`
    : "";

  return `
    <div class="card-gallery" data-gallery-id="${escapeHtml(galleryId)}" data-index="0">
      ${withBackdrop ? `<img class="card-gallery-bg" src="${escapeHtml(images[0])}" alt="" aria-hidden="true" loading="lazy">` : ""}
      <img class="card-gallery-img" src="${escapeHtml(images[0])}" alt="${escapeHtml(altText || "")}" loading="lazy">
      ${arrows}
      ${dots}
    </div>
  `;
}

function updateGallery(galleryEl, images, index) {
  const normalized = ((index % images.length) + images.length) % images.length;
  galleryEl.dataset.index = normalized;
  galleryEl.querySelector(".card-gallery-img").src = images[normalized];
  const bgImg = galleryEl.querySelector(".card-gallery-bg");
  if (bgImg) bgImg.src = images[normalized];
  galleryEl.querySelectorAll(".card-gallery-dot").forEach((dot, i) => {
    dot.classList.toggle("is-active", i === normalized);
  });
}

document.addEventListener("click", (e) => {
  const arrow = e.target.closest(".card-gallery-arrow");
  const dot = e.target.closest(".card-gallery-dot");
  if (!arrow && !dot) return;

  const galleryEl = e.target.closest(".card-gallery");
  if (!galleryEl) return;
  const images = galleryStore[galleryEl.dataset.galleryId];
  if (!images) return;

  const currentIndex = Number(galleryEl.dataset.index || 0);
  if (arrow) {
    const delta = arrow.classList.contains("card-gallery-next") ? 1 : -1;
    updateGallery(galleryEl, images, currentIndex + delta);
  } else {
    const dots = Array.from(galleryEl.querySelectorAll(".card-gallery-dot"));
    updateGallery(galleryEl, images, dots.indexOf(dot));
  }
});

// Arrastar o dedo pra esquerda/direita também troca a foto no celular.
let galleryTouchStartX = null;

document.addEventListener("touchstart", (e) => {
  const galleryEl = e.target.closest(".card-gallery");
  galleryTouchStartX = galleryEl ? e.touches[0].clientX : null;
}, { passive: true });

document.addEventListener("touchend", (e) => {
  if (galleryTouchStartX === null) return;
  const galleryEl = e.target.closest(".card-gallery");
  const startX = galleryTouchStartX;
  galleryTouchStartX = null;
  if (!galleryEl) return;

  const images = galleryStore[galleryEl.dataset.galleryId];
  if (!images || images.length < 2) return;

  const deltaX = e.changedTouches[0].clientX - startX;
  if (Math.abs(deltaX) < 40) return;

  const currentIndex = Number(galleryEl.dataset.index || 0);
  updateGallery(galleryEl, images, currentIndex + (deltaX < 0 ? 1 : -1));
});

const POST_CATEGORY_LABELS = {
  destaque: "Campanhas em Destaque",
  oportunidades: "Oportunidades",
  andamento: "Em Andamento",
  concluidas: "Concluídas"
};

const GENERIC_WHATSAPP_URL = "https://wa.me/5568999503477?text=vim%20pelo%20o%20site%20tenho%20interesse%20em%20saber%20mais%20informa%C3%A7%C3%B5es%20sobre%20a%20plataforma";

let currentUser = null;
let currentUserName = "";
let currentUserReferredBy = null;
let listenersAttached = false;
let accountFormPrefilled = false;

// Caches locais alimentados pelos listeners onValue — as funções de
// render leem daqui, então qualquer listener que muda pode disparar
// o render de tudo que depende dele.
let campaignsCache = {};
let metricsCache = {};
let raffleCache = {};
let raffleEntriesCache = {};

/* ---------- Sidebar (navegação entre "páginas" + gaveta no mobile) ---------- */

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

/* ---------- Roteamento do navegador (History API) ----------
 * Cada seção tem uma URL limpa: /tutoriais, /sorteios, /minha-conta...
 * ("/" é a seção Início).
 * - Voltar/Avançar do navegador (e do Android) navega entre as seções;
 * - recarregar a página (F5) continua na mesma seção;
 * - dá pra copiar e compartilhar o link de uma seção.
 * Requer que o servidor devolva index.html para esses caminhos: no Cloudflare
 * Pages isso é feito pelo arquivo _redirects (e 404.html cobre o GitHub Pages).
 * Links antigos no formato /#/tutoriais continuam funcionando. */
const DEFAULT_VIEW = "inicio";
const viewLinks = document.querySelectorAll(".sidebar-link[data-view]");
const validViews = new Set([...viewLinks].map((b) => b.dataset.view));

// Rota guardada pelo 404.html (hospedagem sem rewrite): restaura a URL pedida.
try {
  const saved = sessionStorage.getItem("plelite:redirect");
  if (saved) {
    sessionStorage.removeItem("plelite:redirect");
    if (location.pathname === "/" || location.pathname === "/index.html") {
      history.replaceState(null, "", saved);
    }
  }
} catch (e) {}

function pathForView(name) {
  return name === DEFAULT_VIEW ? "/" : `/${name}`;
}

function viewFromLocation() {
  let name = "";
  try {
    name = decodeURIComponent(location.pathname.replace(/^\/+|\/+$/g, ""));
  } catch {
    name = "";
  }
  // Compatibilidade com links antigos: /#/tutoriais
  if (!name || name === "index.html") {
    try {
      name = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    } catch {
      name = "";
    }
  }
  return validViews.has(name) ? name : DEFAULT_VIEW;
}

function showView(name) {
  viewLinks.forEach((b) => b.classList.toggle("is-active", b.dataset.view === name));
  document.querySelectorAll(".app-view").forEach((v) => {
    v.classList.toggle("is-active", v.id === `view-${name}`);
  });
  window.scrollTo(0, 0);
  revealActiveTab(name);
}

// No celular a barra de baixo rola para o lado (7 itens): centraliza o item
// selecionado para ele aparecer inteiro e legível, sem texto cortado.
let firstTabReveal = true;
function revealActiveTab(name) {
  const link = [...viewLinks].find((b) => b.dataset.view === name);
  const box = link && link.parentElement;
  if (!box) return;
  const smooth = !firstTabReveal;
  firstTabReveal = false;
  requestAnimationFrame(() => {
    if (box.scrollWidth <= box.clientWidth) return; // desktop: nada rola
    const lr = link.getBoundingClientRect();
    const br = box.getBoundingClientRect();
    const left = box.scrollLeft + (lr.left - br.left) - (br.width - lr.width) / 2;
    box.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "auto" });
  });
}

function navigateToView(name) {
  const target = pathForView(name);
  if (location.pathname !== target || location.hash) {
    history.pushState({ view: name }, "", target + location.search);
  }
  showView(name);
}

viewLinks.forEach((btn) => {
  btn.addEventListener("click", () => {
    navigateToView(btn.dataset.view);
    closeSidebar();
  });
});

window.addEventListener("popstate", () => {
  showView(viewFromLocation());
  closeSidebar();
});

// Normaliza a URL inicial (ex.: /#/tutoriais -> /tutoriais, /inicio -> /, rota inválida -> /).
{
  const initial = viewFromLocation();
  const canonical = pathForView(initial);
  if (location.pathname !== canonical || location.hash) {
    history.replaceState({ view: initial }, "", canonical + location.search);
  }
  showView(initial);
}

/* ---------- Guarda de rota (em tempo real: reage a bloqueio/autorização ao vivo) ---------- */

/* ---------- Push: registra o token do aparelho (app Android) ---------- */
let fcmRegistered = false;

function registerFcmToken(uid) {
  if (fcmRegistered) return;
  fcmRegistered = true;
  let tries = 0;
  const timer = setInterval(async () => {
    const token = window.AndroidBridge?.getFcmToken?.();
    if (token) {
      clearInterval(timer);
      try {
        await set(ref(db, `users/${uid}/fcmTokens/${token}`), true);
      } catch (e) {
        console.error("Erro ao salvar token de push:", e);
      }
    } else if (++tries > 15) {
      clearInterval(timer);
    }
  }, 1000);
}

// Ao sair da conta, remove o token deste aparelho do usuário — assim ele
// deixa de receber avisos dessa conta no celular.
logoutBtn.addEventListener("click", async () => {
  try {
    const token = window.AndroidBridge?.getFcmToken?.();
    const uid = auth.currentUser?.uid;
    if (token && uid) {
      await set(ref(db, `users/${uid}/fcmTokens/${token}`), null);
    }
  } catch (e) {
    console.error("Erro ao remover token de push:", e);
  }
  fcmRegistered = false;
  signOut(auth);
});

onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.href = "/login";
    return;
  }

  onValue(ref(db, `users/${user.uid}`), (snap) => {
    const userData = snap.exists() ? snap.val() : null;

    if (!userData || userData.isBlocked) {
      show(gateBlocked);
      return;
    }

    if (!userData.isAuthorized) {
      show(gatePending);
      return;
    }

    currentUser = user;
    currentUserName = userData.name || user.email;
    currentUserReferredBy = userData.referredBy || null;
    updateSidebarUser(currentUserName);
    registerFcmToken(user.uid);

    // Só preenche o formulário de "Minha Conta" na primeira vez — assim não
    // apaga o que a pessoa está digitando se o registro mudar em tempo real.
    if (!accountFormPrefilled) {
      document.getElementById("accName").value = userData.name || "";
      document.getElementById("accEmail").value = userData.email || "";
      accountFormPrefilled = true;
    }

    show(dashboardContent);

    if (!listenersAttached) {
      attachRealtimeListeners();
      listenersAttached = true;
    }
  });
});

function show(panel) {
  [gatePending, gateBlocked, dashboardContent].forEach((p) => p.classList.add("is-hidden"));
  panel.classList.remove("is-hidden");
}

/* ---------- Listeners em tempo real ---------- */

function attachRealtimeListeners() {
  onValue(ref(db, "campaigns"), (snap) => {
    campaignsCache = snap.exists() ? snap.val() : {};
    renderMetrics();
    renderCampaigns();
    renderRaffleInfo();
  });

  onValue(ref(db, "metrics"), (snap) => {
    metricsCache = snap.exists() ? snap.val() : {};
    renderMetrics();
  });

  onValue(ref(db, "raffle"), (snap) => {
    raffleCache = snap.exists() ? snap.val() : {};
    renderRaffleInfo();
  });

  onValue(ref(db, "raffleEntries"), (snap) => {
    raffleEntriesCache = snap.exists() ? snap.val() : {};
    renderRaffleInfo();
  });

  onValue(ref(db, "posts"), (snap) => {
    renderPosts(snap.exists() ? snap.val() : {});
  });

  onValue(ref(db, "tutorials"), (snap) => {
    renderTutorials(snap.exists() ? snap.val() : {});
  }, (err) => {
    console.error("Erro ao ler tutoriais:", err);
    tutorialsCountEl.textContent = "";
    tutorialsGridEl.innerHTML = `<p class="empty-state">Não foi possível carregar os tutoriais.</p>`;
  });

  onValue(ref(db, "notifications"), (snap) => {
    renderNotifications(snap.exists() ? snap.val() : {});
  });

  onValue(ref(db, `users/${currentUser.uid}/myValidations`), (snap) => {
    renderMyHistory(snap.exists() ? snap.val() : {});
  });
}

/* ---------- Métricas + campanhas ---------- */

function renderMetrics() {
  const campaigns = Object.values(campaignsCache);

  // Total pago em patrocínios: soma do orçamento das campanhas já finalizadas
  // (com resultado registrado, 🟢 ou 🔴) — dinheiro que já foi de fato pago.
  // Number() garante soma numérica mesmo se algum orçamento tiver sido
  // salvo como texto (ex.: "100"), evitando concatenar em vez de somar.
  const totalPago = campaigns
    .filter((c) => c.result)
    .reduce((sum, c) => sum + (Number(c.budget) || 0), 0);

  // Usuários participantes: contagem de pessoas distintas presentes em
  // "participants" de qualquer campanha (dado real, não estimado).
  const participantUids = new Set();
  campaigns.forEach((c) => {
    if (c.participants) Object.keys(c.participants).forEach((uid) => participantUids.add(uid));
  });

  metricRewards.textContent = formatCurrency(totalPago);
  metricBonusFund.textContent = formatCurrency(Number(metricsCache.bonusFund) || 0);
  metricActiveUsers.textContent = participantUids.size;
}

function renderCampaigns() {
  if (!currentUser) return;

  const campaigns = Object.entries(campaignsCache)
    .map(([id, c]) => ({ id, ...c }))
    // Esconde campanhas restritas a um grupo específico de usuários (definido
    // pelo admin em "Visível só para") de quem não está na lista. Isso é
    // filtro de interface, não trava de banco — ver aviso no chat.
    .filter((c) => !c.visibleTo || c.visibleTo[currentUser.uid]);

  const active = campaigns.filter((c) => c.status === "ativa");
  const andamento = campaigns.filter((c) => c.status === "andamento");
  const completed = campaigns.filter((c) => c.status === "concluida" || c.status === "cancelada");

  metricActiveCampaigns.textContent = active.length + andamento.length;
  activeCountEl.textContent = active.length;
  andamentoCountEl.textContent = `${andamento.length} campanha${andamento.length === 1 ? "" : "s"}`;
  completedCountEl.textContent = completed.length;

  renderGrid(activeCampaignsEl, active, "Nenhuma campanha ativa no momento.");
  renderGrid(andamentoCampaignsEl, andamento, "Nenhuma campanha em andamento no momento.");
  renderGrid(completedCampaignsEl, completed, "Nenhuma campanha concluída ainda.");
}

function renderGrid(container, campaigns, emptyMessage) {
  container.innerHTML = "";

  if (campaigns.length === 0) {
    container.innerHTML = `<p class="empty-state">${emptyMessage}</p>`;
    return;
  }

  campaigns.forEach((c) => container.appendChild(buildCampaignCard(c)));
}

function buildCampaignCard(c) {
  const card = document.createElement("article");
  card.className = "campaign-card";

  const filled = c.participants ? Object.keys(c.participants).length : (c.filledSlots || 0);
  const max = c.maxSlots || 3;
  const pct = Math.min(100, Math.round((filled / max) * 100));
  const isActive = c.status === "ativa" || c.status === "andamento";

  const statusClass = STATUS_CLASSES[c.status] || "status-ativa";
  const statusLabel = STATUS_LABELS[c.status] || c.status;

  // Só aceita http/https e deixa só dígitos no número do WhatsApp —
  // evita links "javascript:" ou valores estranhos vindos do banco.
  const whatsappDigits = c.whatsappNumber ? String(c.whatsappNumber).replace(/\D/g, "") : "";
  const whatsappHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(c.whatsappMessage || "Tenho interesse nesta campanha")}`
    : safeUrl(c.redirectLink);

  const images = c.images || [];

  card.innerHTML = `
    <div class="campaign-top">
      <div>
        <span class="campaign-category">${escapeHtml(c.category || "CAMPANHA")}</span>
        <h3 class="campaign-title">${escapeHtml(c.title || "Sem título")}</h3>
      </div>
      <span class="status-tag ${statusClass}">${escapeHtml(statusLabel)}</span>
    </div>

    ${buildGalleryHtml(`campaign-${c.id}`, images, c.title)}

    ${c.result ? `<span class="status-tag ${c.result === "sucesso" ? "status-ativa" : "status-cancelada"}">${c.result === "sucesso" ? "🟢 Sucesso" : "🔴 Prejuízo"}</span>` : ""}

    <p class="campaign-desc">${escapeHtml(c.description || "")}</p>
    ${c.machines ? `<p style="font-size:11.5px;color:var(--text-muted);margin:-4px 0 0;">🛠️ Máquinas/planos: ${escapeHtml(c.machines)}</p>` : ""}

    <div class="campaign-progress">
      <div class="campaign-progress-bar" style="width:${pct}%"></div>
    </div>
    <div class="campaign-meta">
      <span>${filled}/${max} vagas</span>
      <span>${escapeHtml(formatDateRange(c.startDate, c.endDate))}</span>
    </div>

    <div class="campaign-actions">
      <a class="btn-whatsapp" href="${escapeHtml(whatsappHref)}" target="_blank" rel="noopener">Participar via WhatsApp</a>
    </div>
    ${isActive ? `<button type="button" class="btn-mini btn-block" data-action="send-proof" data-id="${escapeHtml(c.id)}" data-title="${escapeHtml(c.title || "")}">Enviar comprovante</button>` : ""}
  `;

  return card;
}

/* ---------- Sorteio ---------- */

function renderRaffleInfo() {
  if (!currentUser) return;

  const raffle = raffleCache;
  const entriesObj = raffleEntriesCache;
  const entries = Object.values(entriesObj);
  const isEligible = !!currentUserReferredBy;
  const alreadyEntered = !!entriesObj[currentUser.uid];

  // "Quem participou do sorteio" (raffleEntries) é diferente de "quem foi
  // patrocinado" (participants em qualquer campaign) — dados distintos.
  const campaigns = Object.values(campaignsCache);
  const patrocinadosSet = new Set();
  campaigns.forEach((c) => {
    if (c.participants) Object.values(c.participants).forEach((name) => patrocinadosSet.add(name));
  });
  // Nome abreviado na lista pública: "José Lucas Lopes Sabino" -> "José Lucas S."
  const shortName = (name) => {
    const w = String(name || "").trim().split(/\s+/).filter((p) => p && !/^(da|de|do|das|dos|e)$/i.test(p));
    if (w.length < 2) return w[0] || "—";
    return `${w.length >= 4 ? `${w[0]} ${w[1]}` : w[0]} ${w[w.length - 1].charAt(0).toUpperCase()}.`;
  };

  const PATHS = {
    link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
    user: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21a7 7 0 0 1 14 0M16 11l2 2 4-4",
    date: "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4",
    cup: "M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8",
    gift: "M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C9 7 7 6 7 4.5C7 2 11 2 12 7C13 2 17 2 17 4.5C17 6 15 7 12 7"
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[k]}"/></svg>`;

  const drawn = !!raffle.winner;
  const dateText = raffle.date ? formatDateOnly(raffle.date) : "A definir";

  // Quem já está na lista conta como participando: a tela mostra um status só.
  const state = drawn ? "done" : alreadyEntered ? "in" : isEligible ? "join" : "no";
  const headline = {
    done: "Sorteio realizado",
    in: "Você está participando",
    join: "Você pode participar",
    no: "Você não pode participar"
  }[state];

  const steps = [
    ["link", "Indicação",
      alreadyEntered || isEligible ? "Liberada" : "Sem indicação",
      alreadyEntered || isEligible ? "ok" : drawn ? "off" : "no"],
    ["user", "Participação",
      alreadyEntered ? "Confirmada" : drawn ? "Não participou" : isEligible ? "Falta confirmar" : "Bloqueada",
      alreadyEntered ? "ok" : state === "join" ? "now" : "off"],
    ["date", "Sorteio",
      dateText === "A definir" && state === "in" ? "Aguardando data" : dateText,
      drawn ? "ok" : state === "in" ? "now" : "off"],
    ["cup", "Resultado",
      drawn ? raffle.winner : "Após o sorteio",
      drawn ? "ok" : "off"]
  ];

  const action = state === "join"
    ? `<button type="button" class="rf-btn" id="raffleJoinBtn">Participar do sorteio</button>`
    : state === "no"
    ? `<p class="rf-hint">Sua conta não foi criada por um link de indicação. Fale com o administrador.</p>`
    : "";

  const myUid = currentUser.uid;
  const people = Object.entries(entriesObj).sort(([x], [y]) => (y === myUid) - (x === myUid));
  const peopleHtml = people.length
    ? `<p class="rf-muted">${people.length === 1 ? "1 pessoa confirmada" : `${people.length} pessoas confirmadas`}</p>
       <ul class="rf-people">${people.map(([uid, u]) => {
         const label = shortName(u.name);
         return `<li><i>${escapeHtml(label.charAt(0).toUpperCase())}</i><span><b>${escapeHtml(label)}</b>${uid === myUid ? "<small>Você</small>" : ""}</span></li>`;
       }).join("")}</ul>`
    : `<p class="rf-muted">Ninguém confirmado ainda.${state === "join" ? " Seja a primeira pessoa a participar." : ""}</p>`;

  const patrocinadosText = patrocinadosSet.size
    ? [...patrocinadosSet].map(shortName).join(", ")
    : "nenhum até agora";

  // Regras do painel admin (uma por linha). Sem nada cadastrado, mostra o básico.
  let rules = String(raffle.rules || "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!rules.length) {
    rules = [
      "Participa quem se cadastrou por um link de indicação ou foi liberado pelo administrador.",
      "É preciso confirmar a participação nesta tela.",
      "A data do sorteio será definida pelo administrador.",
      "O resultado aparecerá aqui depois do sorteio."
    ];
  }

  raffleInfoEl.innerHTML = `
    <article class="rf-hero">
      <div class="rf-prize">
        ${svg("gift")}
        <span class="rf-label">Prêmio arrecadado</span>
        <strong>${formatCurrency(Number(raffle.fund) || 0)}</strong>
        <span class="rf-status rf-status--${state}">${headline}</span>
        ${action}
      </div>
      <ol class="rf-steps">${steps.map(([k, title, value, st]) =>
        `<li class="is-${st}"><i>${svg(k)}</i><div><b>${title}</b><span>${escapeHtml(value)}</span></div></li>`).join("")}</ol>
    </article>
    <div class="rf-cols">
      <section class="rf-box">
        <h3>Quem está participando</h3>
        ${peopleHtml}
        <p class="rf-muted">Patrocinados em campanhas: ${escapeHtml(patrocinadosText)}.</p>
      </section>
      <section class="rf-box">
        <h3>Como participar</h3>
        <ol class="rf-rules">${rules.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ol>
      </section>
    </div>
  `;

  const joinBtn = document.getElementById("raffleJoinBtn");
  if (joinBtn) {
    joinBtn.addEventListener("click", async () => {
      joinBtn.disabled = true;
      try {
        await set(ref(db, `raffleEntries/${currentUser.uid}`), {
          // Sem e-mail aqui: raffleEntries é legível por todos os usuários
          // ativos, então só guardamos o nome e a data de entrada.
          name: currentUserName,
          joinedAt: Date.now()
        });
        // Não precisa recarregar manualmente — o listener onValue de
        // raffleEntries já vai disparar e re-renderizar sozinho.
        showToast("Você entrou no sorteio!", "success");
      } catch (err) {
        joinBtn.disabled = false;
        showToast("Não foi possível entrar no sorteio. Tente novamente.", "error");
      }
    });
  }
}

/* ---------- Minha Conta ---------- */

document.getElementById("accountForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById("accountSubmit");
  submitBtn.disabled = true;

  const newName = document.getElementById("accName").value.trim();
  const newEmail = document.getElementById("accEmail").value.trim();

  try {
    await update(ref(db, `users/${currentUser.uid}`), { name: newName, email: newEmail });
    currentUserName = newName;
    updateSidebarUser(newName);
    showToast("Dados atualizados!", "success");
  } catch (err) {
    showToast("Não foi possível salvar. Tente novamente.", "error");
  } finally {
    submitBtn.disabled = false;
  }
});

function renderMyHistory(validations) {
  const listEl = document.getElementById("myHistoryList");
  const mine = Object.values(validations).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0));

  if (mine.length === 0) {
    listEl.innerHTML = `<p class="empty-state">Você ainda não enviou nenhum comprovante.</p>`;
    return;
  }

  const HISTORY_STATUS_LABELS = {
    aprovado: `<span class="status-tag status-ativa">Aprovado</span>`,
    rejeitado: `<span class="status-tag status-cancelada">Rejeitado</span>`,
    pendente: `<span class="status-tag status-andamento">Pendente</span>`
  };

  listEl.innerHTML = mine.map((v) => `
    <div class="campaign-card" style="margin-bottom:10px;">
      <div class="campaign-top">
        <h3 class="campaign-title" style="font-size:15px;">${escapeHtml(v.campaignTitle || "—")}</h3>
        ${v.participantFinalized
          ? `<span class="status-tag status-concluida">✅ FINALIZADO</span>`
          : (HISTORY_STATUS_LABELS[v.status] || HISTORY_STATUS_LABELS.pendente)}
      </div>
      <div class="campaign-meta">
        <span>${escapeHtml(v.startDate ? formatDateOnly(v.startDate) : "—")} — ${escapeHtml(v.endDate ? formatDateOnly(v.endDate) : "—")}</span>
        <span>${v.withdrawalDone ? "Saque feito" : "Saque pendente"}</span>
      </div>
    </div>
  `).join("");
}

/* ---------- Publicações ---------- */

function renderPosts(postsObj) {
  const entries = Object.entries(postsObj)
    .map(([id, p]) => ({ id, ...p }))
    .filter((p) => !p.status || p.status === "publicado")
    .sort((a, b) => (b.date || 0) - (a.date || 0));

  postsCountEl.textContent = `${entries.length} publicaç${entries.length === 1 ? "ão" : "ões"}`;
  postsGridEl.innerHTML = "";

  if (entries.length === 0) {
    postsGridEl.innerHTML = `<p class="empty-state">Nenhuma publicação por enquanto.</p>`;
    return;
  }

  entries.forEach((p) => postsGridEl.appendChild(buildPostCard(p)));
}

// Etiqueta automática pela idade da publicação:
// Novo / Recente; e, nos mais antigos, só o tempo ("há 1 mês").
// Para mudar os prazos, altere os números abaixo (em dias).
const POST_NEW_DAYS = 3;      // até 3 dias   -> "Novo"
const POST_RECENT_DAYS = 14;  // até 14 dias  -> "Recente"; acima disso -> "há X dias/meses"

function postAgeBadge(ts) {
  if (!ts) return null;
  const days = Math.floor((Date.now() - Number(ts)) / 86400000);
  if (days <= POST_NEW_DAYS) return { cls: "is-new", label: "Novo" };
  if (days <= POST_RECENT_DAYS) return { cls: "is-recent", label: "Recente" };
  return { cls: "is-old", label: postRelativeTime(ts) };
}

// "há 3 dias", "há 1 mês"… — mostrado ao lado da data
function postRelativeTime(ts) {
  if (!ts) return "";
  const days = Math.floor((Date.now() - Number(ts)) / 86400000);
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  const months = Math.floor(days / 30);
  if (months < 12) return `há ${months} ${months === 1 ? "mês" : "meses"}`;
  const years = Math.floor(days / 365);
  return `há ${years} ${years === 1 ? "ano" : "anos"}`;
}

// Descrição da publicação: escapa o HTML e transforma links (http/https) em
// links clicáveis. As quebras de linha são mantidas pelo CSS (pre-line).
function formatPostDesc(text) {
  return escapeHtml(text).replace(
    /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]])/g,
    '<a class="post-link" href="$1" target="_blank" rel="noopener noreferrer">$1</a>'
  );
}

// Mostra o botão "Ver mais" só quando o texto realmente passa do limite de
// linhas (e reavalia se a tela mudar de tamanho ou a aba ficar visível).
const postDescObserver = typeof ResizeObserver !== "undefined"
  ? new ResizeObserver((entries) => {
      entries.forEach(({ target }) => {
        const card = target.closest(".pub-item");
        const btn = card && card.querySelector(".post-more");
        if (!btn || card.classList.contains("is-open")) return;
        if (!target.clientHeight) return; // aba ainda oculta
        btn.hidden = target.scrollHeight <= target.clientHeight + 1;
      });
    })
  : null;

// Sigla do selo: "NLT plataforma" -> NLT · "Whisky capital" -> WC
function postInitials(title) {
  const words = String(title || "").match(/[\p{L}\p{N}]+/gu) || [];
  if (!words.length) return "PL";
  const first = words[0];
  if (first.length >= 2 && first.length <= 4 && first === first.toUpperCase()) return first;
  return words.slice(0, 2).map((w) => w.charAt(0)).join("").toUpperCase();
}

// Linhas escritas como "1. ...", "2) ..." viram passos numerados.
function formatPostBody(text) {
  const lines = String(text).split("\n").map((l) => l.trim()).filter(Boolean);
  const step = /^\d{1,2}[.)]\s+/;
  if (lines.length > 1 && lines.every((l) => step.test(l))) {
    return `<ol class="pub-steps">${lines.map((l) => `<li>${formatPostDesc(l.replace(step, ""))}</li>`).join("")}</ol>`;
  }
  return `<p class="pub-desc">${formatPostDesc(text)}</p>`;
}

function buildPostCard(p) {
  const card = document.createElement("article");

  const images = p.images || (p.imageUrl ? [p.imageUrl] : []);
  const categoryLabel = POST_CATEGORY_LABELS[p.category] || p.category || "PUBLICAÇÃO";
  const dateObj = p.date ? new Date(p.date) : null;
  const date = dateObj ? dateObj.toLocaleDateString("pt-BR") : "";
  const day = dateObj ? String(dateObj.getDate()).padStart(2, "0") : "—";
  const month = dateObj ? dateObj.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "").toUpperCase() : "";
  const badge = postAgeBadge(p.date);
  const meta = [categoryLabel, date, postRelativeTime(p.date)].filter(Boolean).join(" · ");

  card.className = "pub-item" + (badge ? ` ${badge.cls}` : "");

  card.innerHTML = `
    <div class="pub-date" aria-hidden="true"><strong>${escapeHtml(day)}</strong><span>${escapeHtml(month)}</span></div>
    <div class="pub-card${images.length ? " has-photo" : ""}">
      ${images.length ? `<div class="pub-media">${buildGalleryHtml(`post-${p.id}`, images, p.title, true)}</div>` : ""}
      <div class="pub-content">
        <div class="pub-head">
          ${images.length ? "" : `<div class="pub-mark" aria-hidden="true">${escapeHtml(postInitials(p.title))}</div>`}
          <div class="pub-heading">
            <h3 class="pub-title">${escapeHtml(p.title || "Sem título")}</h3>
            <p class="pub-meta">${escapeHtml(meta)}${badge && badge.cls !== "is-old" ? ` <span class="pub-new">${escapeHtml(badge.label)}</span>` : ""}</p>
          </div>
        </div>
        ${p.description ? formatPostBody(p.description) : ""}
        ${p.description ? `<button type="button" class="post-more" aria-expanded="false" hidden>Ver mais</button>` : ""}
        <div class="pub-actions">
          ${p.redirectLink ? `<a class="pub-btn pub-btn--main" href="${escapeHtml(safeUrl(p.redirectLink))}" target="_blank" rel="noopener">Ver plataforma ↗</a>` : ""}
          <a class="pub-btn pub-btn--zap" href="${GENERIC_WHATSAPP_URL}" target="_blank" rel="noopener"><svg class="icon icon--brand" aria-hidden="true"><use href="#icon-whatsapp"></use></svg>Chamar no WhatsApp</a>
        </div>
      </div>
    </div>
  `;

  const descEl = card.querySelector(".pub-desc");
  if (descEl && postDescObserver) postDescObserver.observe(descEl);

  return card;
}

// "Ver mais / Ver menos" na descrição das publicações
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".post-more");
  if (!btn) return;
  const card = btn.closest(".pub-item");
  if (!card) return;
  const open = card.classList.toggle("is-open");
  btn.textContent = open ? "Ver menos" : "Ver mais";
  btn.setAttribute("aria-expanded", String(open));
});

/* ---------- Tutoriais (YouTube) ---------- */

function youtubeId(url) {
  const m = String(url || "").match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

function renderTutorials(obj) {
  const entries = Object.entries(obj)
    .map(([id, t]) => ({ id, ...t }))
    .filter((t) => !t.status || t.status === "publicado")
    .sort((a, b) => (b.date || b.createdAt || 0) - (a.date || a.createdAt || 0));

  tutorialsCountEl.textContent = `${entries.length} ${entries.length === 1 ? "tutorial" : "tutoriais"}`;
  tutorialsGridEl.innerHTML = "";

  if (entries.length === 0) {
    tutorialsGridEl.innerHTML = `<p class="empty-state">Nenhum tutorial por enquanto.</p>`;
    return;
  }

  entries.forEach((t, i) => tutorialsGridEl.appendChild(buildTutorialCard(t, i)));
}

function buildTutorialCard(t, i) {
  const card = document.createElement("article");
  card.className = "campaign-card";

  // Prefere o videoId salvo pelo admin; se não houver, extrai do link.
  const vid = /^[A-Za-z0-9_-]{11}$/.test(t.videoId || "")
    ? t.videoId
    : youtubeId(t.link || t.url || t.youtubeLink);
  const link = vid
    ? `https://www.youtube.com/watch?v=${vid}`
    : safeUrl(t.link || t.url || t.youtubeLink);
  const thumb = vid ? `https://img.youtube.com/vi/${vid}/hqdefault.jpg` : "";
  const dateRaw = t.date || t.createdAt;
  const date = dateRaw ? new Date(dateRaw).toLocaleDateString("pt-BR") : "";
  const title = t.title || "Sem título";

  card.innerHTML = `
    <div>
      <span class="campaign-category">${i === 0 ? "Mais recente" : "Tutorial"}</span>
      <h3 class="campaign-title">${escapeHtml(title)}</h3>
    </div>

    <a class="tutorial-thumb" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" aria-label="Assistir ${escapeHtml(title)} no YouTube">
      ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(title)}" loading="lazy">` : ""}
      <span class="tutorial-play"><svg class="icon"><use href="#icon-play"></use></svg></span>
    </a>

    ${t.description ? `<p class="campaign-desc">${escapeHtml(t.description)}</p>` : ""}
    ${date ? `<div class="campaign-meta"><span>Publicado em ${escapeHtml(date)}</span></div>` : ""}

    <a class="btn-youtube" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer"><svg class="icon"><use href="#icon-play"></use></svg> Assistir no YouTube</a>
  `;

  return card;
}

/* ---------- Modal: enviar comprovante ---------- */

const proofModal = document.getElementById("proofModal");
const proofForm = document.getElementById("proofForm");
const proofCampaignTitle = document.getElementById("proofCampaignTitle");
const proofFeedback = document.getElementById("proofFeedback");
const proofCancel = document.getElementById("proofCancel");

let proofCampaignId = null;

document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-action='send-proof']");
  if (!btn) return;
  proofCampaignId = btn.dataset.id;
  proofCampaignTitle.textContent = btn.dataset.title;
  hideProofFeedback();
  proofForm.reset();
  proofModal.classList.remove("is-hidden");
});

proofCancel.addEventListener("click", () => proofModal.classList.add("is-hidden"));

proofForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideProofFeedback();

  const submitBtn = document.getElementById("proofSubmit");
  const fileInput = document.getElementById("proofFile");
  const file = fileInput.files[0];

  if (!file) {
    showProofFeedback("Selecione uma imagem do comprovante.");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.classList.add("is-loading");

  try {
    const imageBase64 = await fileToBase64(file);

    const newRef = push(ref(db, "validations"));
    const campaignTitleValue = proofCampaignTitle.textContent;
    const startDateValue = document.getElementById("proofStart").value;
    const endDateValue = document.getElementById("proofEnd").value;
    const submittedAt = Date.now();

    // Grava o comprovante (para o admin) e a cópia mínima no perfil do
    // usuário (para o histórico dele) numa única operação atômica: ou
    // grava os dois, ou nenhum. Assim, se algo falhar no meio, o usuário
    // não fica com um comprovante "fantasma" enviado e mensagem de erro
    // na tela (o que levava a reenvios duplicados).
    // O listener onValue de myValidations pega essa escrita sozinho.
    await update(ref(db), {
      [`validations/${newRef.key}`]: {
        userId: currentUser.uid,
        userName: currentUserName,
        campaignId: proofCampaignId,
        campaignTitle: campaignTitleValue,
        startDate: startDateValue,
        endDate: endDateValue,
        notes: document.getElementById("proofNotes").value.trim(),
        imageBase64,
        status: "pendente",
        submittedAt
      },
      [`users/${currentUser.uid}/myValidations/${newRef.key}`]: {
        campaignTitle: campaignTitleValue,
        startDate: startDateValue,
        endDate: endDateValue,
        status: "pendente",
        submittedAt
      }
    });

    proofModal.classList.add("is-hidden");
    showToast("Comprovante enviado! Aguarde a validação do administrador.", "success");
  } catch (err) {
    console.error("Erro ao enviar comprovante:", err);
    showToast("Não foi possível enviar o comprovante. Tente novamente.", "error");
  } finally {
    submitBtn.disabled = false;
    submitBtn.classList.remove("is-loading");
  }
});

function showProofFeedback(message) {
  proofFeedback.textContent = message;
  proofFeedback.hidden = false;
}

function hideProofFeedback() {
  proofFeedback.hidden = true;
  proofFeedback.textContent = "";
}

// Prepara o print para envio mantendo a legibilidade do texto:
// - se o arquivo já é pequeno e não passa de MAX_DIMENSION, é enviado SEM reprocessar
//   (zero perda de qualidade);
// - se for grande, reduz só até MAX_DIMENSION (2560px — um print de celular
//   1080x2400 não é mais encolhido) com suavização de alta qualidade;
// - ajusta a qualidade do JPEG até caber em MAX_BYTES, para não pesar no banco.
const PROOF_MAX_DIMENSION = 2560;
const PROOF_MAX_BYTES = 1500 * 1024; // ~1,5 MB por comprovante

function dataUrlBytes(dataUrl) {
  return Math.round((dataUrl.length - dataUrl.indexOf(",") - 1) * 0.75);
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const original = reader.result;
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let { width, height } = img;
        const fitsSize = width <= PROOF_MAX_DIMENSION && height <= PROOF_MAX_DIMENSION;

        // Já está bom: envia o arquivo original, sem recomprimir.
        if (fitsSize && dataUrlBytes(original) <= PROOF_MAX_BYTES) {
          resolve(original);
          return;
        }

        if (!fitsSize) {
          const ratio = PROOF_MAX_DIMENSION / Math.max(width, height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        // Fundo branco: evita fundo preto em PNG com transparência ao virar JPEG.
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // PNG (nítido p/ texto) se couber no limite; senão JPEG baixando a qualidade aos poucos.
        if (file.type === "image/png") {
          const png = canvas.toDataURL("image/png");
          if (dataUrlBytes(png) <= PROOF_MAX_BYTES) {
            resolve(png);
            return;
          }
        }
        let quality = 0.95;
        let out = canvas.toDataURL("image/jpeg", quality);
        while (dataUrlBytes(out) > PROOF_MAX_BYTES && quality > 0.7) {
          quality -= 0.05;
          out = canvas.toDataURL("image/jpeg", quality);
        }
        resolve(out);
      };
      img.src = original;
    };
    reader.readAsDataURL(file);
  });
}

/* ---------- Depósito / Devolução (Pix via Worker + VizzionPay) ---------- */

const depositoTipoDepositoBtn = document.getElementById("depositoTipoDeposito");
const depositoTipoDevolucaoBtn = document.getElementById("depositoTipoDevolucao");
const depositoWarningEl = document.getElementById("depositoWarning");
const depositoForm = document.getElementById("depositoForm");
const depositoSubmitBtn = document.getElementById("depositoSubmit");
const depositoResultEl = document.getElementById("depositoResult");
const depositoQrCodeEl = document.getElementById("depositoQrCode");
const depositoPixCodeInput = document.getElementById("depositoPixCodeInput");
const depositoCopyBtn = document.getElementById("depositoCopyBtn");
const depositoStatusEl = document.getElementById("depositoStatus");

let depositoTipoSelecionado = "deposito";
let depositoUnsubscribe = null;

function selecionarTipoDeposito(tipo) {
  depositoTipoSelecionado = tipo;

  const isDevolucao = tipo === "devolucao";
  depositoTipoDepositoBtn.classList.toggle("is-active", !isDevolucao);
  depositoTipoDevolucaoBtn.classList.toggle("is-active", isDevolucao);

  depositoWarningEl.hidden = !isDevolucao;
}

depositoTipoDepositoBtn.addEventListener("click", () => selecionarTipoDeposito("deposito"));
depositoTipoDevolucaoBtn.addEventListener("click", () => selecionarTipoDeposito("devolucao"));
selecionarTipoDeposito("deposito");

depositoForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const amount = parseFloat(document.getElementById("depositoAmount").value);
  const phone = document.getElementById("depositoPhone").value.trim();
  const documentNumber = document.getElementById("depositoDocument").value.trim();

  if (!amount || amount <= 0) {
    showToast("Informe um valor válido.", "error");
    return;
  }

  depositoSubmitBtn.disabled = true;
  depositoSubmitBtn.classList.add("is-loading");

  // Se já havia um Pix anterior sendo escutado, para de escutar antes de
  // gerar um novo, pra não sobrar listener duplicado.
  if (depositoUnsubscribe) {
    depositoUnsubscribe();
    depositoUnsubscribe = null;
  }

  try {
    const idToken = await currentUser.getIdToken();

    const res = await fetch(`${WORKER_URL}/create-pix`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${idToken}`
      },
      body: JSON.stringify({
        tipo: depositoTipoSelecionado,
        amount,
        name: currentUserName,
        email: currentUser.email,
        phone,
        document: documentNumber
      })
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || "Falha ao gerar o Pix");
    }

    depositoQrCodeEl.innerHTML = "";
    new QRCode(depositoQrCodeEl, { text: data.pixCode, width: 220, height: 220 });

    depositoPixCodeInput.value = data.pixCode;
    depositoStatusEl.textContent = "Aguardando confirmação do pagamento…";
    depositoStatusEl.classList.remove("is-confirmed");
    depositoResultEl.hidden = false;
    depositoResultEl.scrollIntoView({ behavior: "smooth", block: "nearest" });

    escutarConfirmacaoPix(data.identifier);
  } catch (err) {
    console.error("Erro ao gerar o Pix:", err);
    showToast("Não foi possível gerar o Pix. Tente novamente.", "error");
  } finally {
    depositoSubmitBtn.disabled = false;
    depositoSubmitBtn.classList.remove("is-loading");
  }
});

function escutarConfirmacaoPix(identifier) {
  depositoUnsubscribe = onValue(
    ref(db, `pixTransactions/${identifier}`),
    (snap) => {
      const data = snap.val();
      if (data && data.status === "confirmed") {
        depositoStatusEl.textContent = depositoTipoSelecionado === "devolucao"
          ? "✅ Pagamento confirmado! Não esqueça de avisar no grupo do WhatsApp sobre a devolução."
          : "✅ Pagamento confirmado! Obrigado pela contribuição.";
        depositoStatusEl.classList.add("is-confirmed");
        showToast("Pagamento confirmado!", "success");

        if (depositoUnsubscribe) {
          depositoUnsubscribe();
          depositoUnsubscribe = null;
        }
      }
    },
    (err) => {
      // Se as Rules do Realtime Database negarem a leitura (ex.: o Worker
      // grava o Pix com um campo de dono diferente de "userId"), o app não
      // pode mais ficar preso "Aguardando confirmação" pra sempre sem avisar
      // ninguém — melhor mostrar que a confirmação automática falhou.
      console.error("Erro ao escutar confirmação do Pix:", err);
      depositoStatusEl.textContent = "Não foi possível confirmar automaticamente. Se já pagou, avise no grupo do WhatsApp.";
      depositoUnsubscribe = null;
    }
  );
}

depositoCopyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(depositoPixCodeInput.value);
    showToast("Código Pix copiado!", "success");
  } catch (err) {
    showToast("Não foi possível copiar o código.", "error");
  }
});

/* ---------- Notificações ---------- */

const notifBell = document.getElementById("notifBell");
const notifBadge = document.getElementById("notifBadge");
const notifPanel = document.getElementById("notifPanel");
const notifList = document.getElementById("notifList");

const NOTIF_TYPE_LABELS = {
  resgate: "Resgate de recompensa",
  plano: "Plano a utilizar",
  prazo: "Prazo de entrega",
  aviso: "Instrução do admin"
};

notifBell.addEventListener("click", () => {
  const willOpen = notifPanel.classList.contains("is-hidden");
  notifPanel.classList.toggle("is-hidden");
  // .catch evita um erro "solto" no console se as Rules negarem a escrita.
  if (willOpen) markAllAsRead().catch((err) => console.error("Erro ao marcar avisos como lidos:", err));
});

document.addEventListener("click", (e) => {
  if (!notifPanel.contains(e.target) && !notifBell.contains(e.target) && !notifPanel.classList.contains("is-hidden")) {
    notifPanel.classList.add("is-hidden");
  }
});

function renderNotifications(all) {
  const mine = Object.entries(all)
    .filter(([, n]) => !n.targetUid || n.targetUid === currentUser.uid)
    .sort((a, b) => (b[1].createdAt || 0) - (a[1].createdAt || 0));

  if (mine.length === 0) {
    notifList.innerHTML = `<p class="notif-empty">Nenhum aviso por enquanto.</p>`;
    updateBadge(0);
    window.__notifEntries = [];
    return;
  }

  const unreadCount = mine.filter(([, n]) => !(n.readBy && n.readBy[currentUser.uid])).length;
  updateBadge(unreadCount);

  notifList.innerHTML = mine.map(([id, n]) => {
    const isUnread = !(n.readBy && n.readBy[currentUser.uid]);
    const date = n.createdAt ? new Date(n.createdAt).toLocaleDateString("pt-BR") : "";
    return `
      <div class="notif-item ${isUnread ? "is-unread" : ""}">
        <div class="notif-item-top">
          <span class="notif-item-title">${escapeHtml(NOTIF_TYPE_LABELS[n.type] || "Aviso")}: ${escapeHtml(n.title || "")}</span>
          <span class="notif-item-date">${escapeHtml(date)}</span>
        </div>
        <p class="notif-item-msg">${escapeHtml(n.message || "")}</p>
      </div>`;
  }).join("");

  window.__notifEntries = mine;
}

function updateBadge(count) {
  if (count > 0) {
    notifBadge.textContent = count > 9 ? "9+" : count;
    notifBadge.classList.remove("is-hidden");
  } else {
    notifBadge.classList.add("is-hidden");
  }
}

async function markAllAsRead() {
  const entries = window.__notifEntries || [];
  const unread = entries.filter(([, n]) => !(n.readBy && n.readBy[currentUser.uid]));
  if (unread.length === 0) return;

  await Promise.all(unread.map(([id]) => set(ref(db, `notifications/${id}/readBy/${currentUser.uid}`), true)));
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
  if (!start && !end) return "";
  const s = start ? formatDateOnly(start, true) : "?";
  const e = end ? formatDateOnly(end, true) : "?";
  return `${s} — ${e}`;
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

/* ---------- Segurança de texto / links ---------- */

// Escapa &, <, >, aspas duplas e simples. A versão antiga (div.innerHTML)
// não escapava aspas, então um título com " quebrava atributos como
// data-title="..." ou alt="...".
function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

// Só aceita links http/https. Qualquer outra coisa (ex.: "javascript:...")
// vira "#", evitando script malicioso vindo de um campo do banco.
function safeUrl(url) {
  if (!url) return "#";
  try {
    const u = new URL(String(url), location.href);
    return ["http:", "https:"].includes(u.protocol) ? u.href : "#";
  } catch {
    return "#";
  }
}

// Atalhos da tela Início: abrem a mesma aba do menu lateral
document.querySelectorAll("[data-go]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelector(`.sidebar-link[data-view="${btn.dataset.go}"]`)?.click();
    window.scrollTo(0, 0);
  });
});
