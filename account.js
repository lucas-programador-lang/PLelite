// Minha Conta: cabeçalho, troca de senha e botão de sair
import { auth } from "./firebase-config.js";
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const $ = (id) => document.getElementById(id);

function header() {
  const name = $("sidebarUserName").textContent.trim();
  if (!name || name === "—") return;
  $("mcName").textContent = name;
  $("mcAvatar").textContent = name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}
const count = () => { $("mcCount").textContent = $("myHistoryList").querySelectorAll(".campaign-card").length; };
new MutationObserver(header).observe($("sidebarUserName"), { childList: true });
new MutationObserver(count).observe($("myHistoryList"), { childList: true });
header(); count();
onAuthStateChanged(auth, (user) => { $("mcEmail").textContent = user?.email || ""; });

$("mcLogout").addEventListener("click", () => $("logoutBtn").click());
$("pwShow").addEventListener("change", (e) => {
  ["pwAtual", "pwNova", "pwRepete"].forEach((id) => { $(id).type = e.target.checked ? "text" : "password"; });
});

$("passwordForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget, button = form.querySelector("button"), msg = $("pwMsg");
  const current = $("pwAtual").value, next = $("pwNova").value;
  if (next !== $("pwRepete").value) { msg.textContent = "As senhas novas não são iguais."; return; }
  button.disabled = true;
  try {
    const user = auth.currentUser;
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
    await updatePassword(user, next);
    form.reset();
    ["pwAtual", "pwNova", "pwRepete"].forEach((id) => { $(id).type = "password"; });
    msg.textContent = "Senha atualizada com sucesso.";
  } catch (err) {
    const errors = {
      "auth/invalid-credential": "A senha atual está incorreta.",
      "auth/wrong-password": "A senha atual está incorreta.",
      "auth/weak-password": "Escolha uma senha mais forte.",
      "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos."
    };
    msg.textContent = errors[err.code] || "Não foi possível trocar a senha. Tente novamente.";
  } finally {
    button.disabled = false;
  }
});
