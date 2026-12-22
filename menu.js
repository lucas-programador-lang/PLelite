/* Menu PLElite. Use: <script src="menu.js" defer></script> */
(() => {
  // AJUSTE AQUI: links, WhatsApp e nome
  const CFG = {
    nome: "[Seu nome]",
    whatsapp: "https://wa.me/5500000000000",
    notificacoes: "notificacoes.html",
    sair: "sair.html",
    paginas: {
      inicio: ["Início", "index.html"],
      publicacoes: ["Publicações", "publicacoes.html"],
      tutoriais: ["Tutoriais", "tutoriais.html"],
      patrocinios: ["Patrocínios", "patrocinios.html"],
      andamentos: ["Andamentos", "andamentos.html"],
      sorteios: ["Sorteios", "sorteios.html"],
      deposito: ["Depósito", "deposito.html"],
      conta: ["Minha Conta", "conta.html"]
    }
  };

  const ICONS = {
    inicio: '<path d="M3 11l9-8 9 8M5 10v11h14V10M10 21v-6h4v6"/>',
    publicacoes: '<path d="M4 9v6h4l7 4V5L8 9zM18 9q2 3 0 6"/>',
    tutoriais: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 9l5 3-5 3z"/>',
    patrocinios: '<ellipse cx="9" cy="6" rx="6" ry="3"/><path d="M3 6v6c0 2 3 3 6 3M15 6v4"/><ellipse cx="15" cy="13" rx="6" ry="3"/><path d="M9 13v5c0 4 12 4 12 0v-5"/>',
    andamentos: '<path d="M5 20v-8M12 20V4M19 20v-11"/>',
    sorteios: '<path d="M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C5 8 6 1 12 8c6-7 7 0 0 0"/>',
    deposito: '<path d="M4 8h16l-4-4M20 16H4l4 4"/>',
    conta: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-8 16-8 16 0"/>',
    sair: '<path d="M10 4H4v16h6M9 12h11l-4-4M20 12l-4 4"/>',
    menu: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
    fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
    sino: '<path d="M6 17V10a6 6 0 0112 0v7l2 1H4zM10 21h4"/>',
    zap: '<path d="M3 21l2-5a9 9 0 113 3zM9 8c0 4 3 7 7 7l1-2-3-1-1 1-3-3 1-1-1-3z"/>'
  };

  const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
  const arquivo = p => p.split("/").pop().replace(/\.html$/, "") || "index";
  const atual = arquivo(location.pathname);
  const ativo = k => arquivo(CFG.paginas[k][1]) === atual;
  const link = (k, rotulo) =>
    `<a href="${CFG.paginas[k][1]}" class="pl-l${ativo(k) ? " on" : ""}"${ativo(k) ? ' aria-current="page"' : ""}><i>${icon(k)}</i><span>${rotulo || CFG.paginas[k][0]}</span></a>`;
  const marca = '<div class="pl-marca"><b>P</b><div><strong>PLElite</strong><small>Patrocínios</small></div></div>';
  const grupo = (t, ks) => `<p>${t}</p>${ks.map(k => link(k)).join("")}`;

  const css = `
  @import url(https://fonts.googleapis.com/css2?family=Manrope:wght@500;700;800&display=swap);
  body{background:#eef0f6;margin:0}
  .pl,.pl *{box-sizing:border-box;font-family:Manrope,sans-serif;color:#1c2042}
  .pl a{text-decoration:none}
  .pl svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .pl i{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:#f3f4f9;font-style:normal}
  .pl-marca{display:flex;gap:12px;align-items:center}
  .pl-marca b{display:grid;place-items:center;width:48px;height:48px;border-radius:14px;background:#19171c;color:#e4b95b;font-size:20px}
  .pl-marca strong,.pl-marca small{display:block}.pl-marca small{color:#636782}
  .pl-side{position:fixed;inset:16px auto 16px 16px;width:250px;padding:18px 14px;background:#fff;border-radius:24px;display:flex;flex-direction:column;overflow:auto;box-shadow:0 8px 28px #1c204214;z-index:100}
  .pl-side p{font-size:12px;color:#636782;margin:14px 8px 4px}
  .pl-side .pl-l{display:flex;gap:12px;align-items:center;padding:4px 8px;border-radius:14px;font-size:14px;font-weight:700;flex:none}
  .pl-side .on{background:#fcf1d9}.pl .on i{background:#e4b95b}
  .pl-side .on:after{content:"";width:8px;height:8px;border-radius:50%;background:#a77b16;margin-left:auto}
  .pl-zap{margin-top:auto;display:flex;justify-content:center;gap:8px;align-items:center;padding:12px;border:1px solid #bfe5cd;background:#edf9f1;border-radius:16px;font-size:14px;font-weight:800}
  .pl .pl-zap,.pl .pl-zap svg{color:#0d5c35}
  .pl-user{display:flex;gap:10px;align-items:center;margin-top:8px;padding:8px;background:#f3f4f9;border-radius:16px;font-size:13px}
  .pl-user b{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:#1c2042;color:#fff}
  .pl-user small{display:block;color:#137a46}.pl-user a{margin-left:auto}.pl-user i{background:#fff}
  .pl-top,.pl-bar,.pl-sheet,.pl-fundo{display:none}
  @media(min-width:900px){body{padding-left:290px}}
  @media(max-width:899px){
    body{padding:84px 0 calc(108px + env(safe-area-inset-bottom))}
    .pl-side{display:none}
    .pl-top{display:flex;position:fixed;inset:0 0 auto;padding:12px 16px;background:#fff;gap:10px;align-items:center;z-index:100}
    .pl-top .pl-marca{margin-right:auto}.pl-top i{width:48px;height:48px}.pl-top .wa svg{color:#1faf54}
    .pl-bar{display:grid;grid-template-columns:repeat(5,1fr);align-items:end;position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));padding:10px 4px;background:#fff;border-radius:26px;box-shadow:0 8px 28px #1c204226;z-index:102}
    .pl-bar>*{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;font-weight:700;background:none;border:0;padding:0;cursor:pointer;min-width:0}
    .pl-bar i{width:48px;height:32px;border-radius:16px;background:none}
    .pl-bar .fab i{width:72px;height:72px;margin-top:-42px;border-radius:50%;background:#e4b95b;border:5px solid #eef0f6;box-shadow:0 8px 18px #a77b1640}
    .pl.aberto .pl-fundo{display:block;position:fixed;inset:0;background:#1c204270;z-index:101}
    .pl.aberto .pl-sheet{display:grid;grid-template-columns:1fr 1fr;gap:10px;position:fixed;left:12px;right:12px;bottom:calc(112px + env(safe-area-inset-bottom));padding:14px;background:#fff;border-radius:26px;z-index:102;max-height:calc(100dvh - 140px);overflow:auto}
    .pl-sheet a{display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px 8px;background:#f3f4f9;border-radius:18px;font-size:13px;font-weight:700}
    .pl-sheet i{background:none}.pl-sheet .on{background:#fcf1d9}
    .pl-sheet .sair{grid-column:1/-1;flex-direction:row;justify-content:center;background:#fff;border:1px solid #e1e3ee;padding:8px}
  }`;

  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);

  const el = document.createElement("div");
  el.className = "pl";
  el.innerHTML = `
  <nav class="pl-side" aria-label="Menu principal">${marca}
    ${grupo("Principal", ["inicio", "publicacoes", "tutoriais"])}
    ${grupo("Ganhos", ["patrocinios", "andamentos", "sorteios"])}
    ${grupo("Conta", ["deposito", "conta"])}
    <a class="pl-zap" href="${CFG.whatsapp}">${icon("zap")}Suporte no WhatsApp</a>
    <div class="pl-user"><b>${CFG.nome.replace(/\W/g, "")[0] || "U"}</b><div>${CFG.nome}<small>Conta ativa</small></div><a href="${CFG.sair}" aria-label="Sair"><i>${icon("sair")}</i></a></div>
  </nav>
  <header class="pl-top">${marca}
    <a class="wa" href="${CFG.whatsapp}" aria-label="WhatsApp"><i>${icon("zap")}</i></a>
    <a href="${CFG.notificacoes}" aria-label="Notificações"><i>${icon("sino")}</i></a>
  </header>
  <div class="pl-fundo"></div>
  <div class="pl-sheet" id="pl-sheet">
    ${["tutoriais", "andamentos", "deposito", "conta"].map(k => link(k)).join("")}
    <a class="sair" href="${CFG.sair}"><i>${icon("sair")}</i>Sair</a>
  </div>
  <nav class="pl-bar" aria-label="Menu do celular">
    ${link("inicio")}${link("publicacoes")}
    <a class="fab" href="${CFG.paginas.patrocinios[1]}"><i>${icon("patrocinios")}</i><span>Patrocinar</span></a>
    ${link("sorteios")}
    <button type="button" aria-controls="pl-sheet" aria-expanded="false"><i>${icon("menu")}</i><span>Menu</span></button>
  </nav>`;
  document.body.appendChild(el);

  const botao = el.querySelector("button");
  const abrir = v => {
    el.classList.toggle("aberto", v);
    botao.setAttribute("aria-expanded", v);
    botao.innerHTML = `<i>${icon(v ? "fechar" : "menu")}</i><span>${v ? "Fechar" : "Menu"}</span>`;
  };
  botao.onclick = () => abrir(!el.classList.contains("aberto"));
  el.querySelector(".pl-fundo").onclick = () => abrir(false);
  addEventListener("keydown", e => e.key === "Escape" && abrir(false));
})();
