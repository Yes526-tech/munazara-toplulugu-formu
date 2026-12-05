const slots = [
  ["hukumet-giris", "Hükümet Girişi"],
  ["hukumet-cikis", "Hükümet Çıkışı"],
  ["muhalefet-giris", "Muhalefet Girişi"],
  ["muhalefet-cikis", "Muhalefet Çıkışı"],
];
const classNames = { hazirlik: "Hazırlık", 1: "1. sınıf", 2: "2. sınıf", 3: "3. sınıf", 4: "4. sınıf", lisansustu: "Lisansüstü", diger: "Diğer" };
let registrationStats = null;
let adminEntries = [];
let currentDraw = null;
let submissionInProgress = false;
const adminSubdomain = location.hostname.toLowerCase() === "admin.selcukmunazaratoplulugu.com.tr";
const adminRoute = adminSubdomain;
const adminIdleTimeoutMs = 30 * 60 * 1000;
let adminIdleTimer = 0;

const $ = (selector) => document.querySelector(selector);
const form = $("#registration-form");
const formAlert = $("#form-alert");
const submitButton = $("#submit-button");
const privacyCheckboxes = [$("#p1-privacy-accepted"), $("#p2-privacy-accepted")];
const foodDisclaimerCheckboxes = [$("#p1-food-disclaimer-accepted"), $("#p2-food-disclaimer-accepted")];
const consentCheckboxes = [...privacyCheckboxes, ...foodDisclaimerCheckboxes];
const participantTabs = [...document.querySelectorAll("[data-participant-step]")];
const participantSteps = [$("#participant-step-1"), $("#participant-step-2")];
let activeParticipantStep = 1;
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
async function api(path, options = {}) {
  const response = await fetch(path, { credentials: "same-origin", ...options, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "İstek tamamlanamadı.");
  return data;
}
function showAlert(message, target = formAlert) { target.textContent = message; target.hidden = false; }
function clearAdminIdleTimer() {
  window.clearTimeout(adminIdleTimer);
  adminIdleTimer = 0;
}
function resetAdminIdleTimer() {
  if (!adminRoute || !adminLogin || !adminLogin.hidden) return;
  clearAdminIdleTimer();
  adminIdleTimer = window.setTimeout(async () => {
    try { await api("/api/admin/logout", { method: "POST", body: "{}" }); } catch {}
    clearAdminIdleTimer();
    $("#admin-panel").hidden = true;
    adminEntries = [];
    $("#admin-code-field").hidden = true;
    $("#admin-code-field input").required = false;
    $("#admin-code-field input").value = "";
    $("#verify-admin-code").hidden = true;
    $("#admin-code-status").textContent = "";
    adminLogin.hidden = false;
    showAlert("Güvenlik için oturum kapatıldı. Yeniden giriş kodu isteyin.", $("#login-alert"));
  }, adminIdleTimeoutMs);
}
for (const activity of ["pointerdown", "keydown", "touchstart"]) {
  window.addEventListener(activity, resetAdminIdleTimer, { passive: true });
}

function updateSubmitState() {
  if (!submitButton) return;
  submitButton.disabled = Boolean(currentDraw) || submissionInProgress;
  submitButton.querySelector("span").textContent = currentDraw ? "Başvurular kapandı" : "Takım başvurusunu gönder";
}

function setParticipantStep(step) {
  activeParticipantStep = step;
  participantSteps.forEach((panel, index) => { panel.hidden = index + 1 !== step; });
  participantTabs.forEach((tab) => {
    const selected = Number(tab.dataset.participantStep) === step;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    tab.classList.toggle("is-active", selected);
  });
  if (step === 2) updateSubmitState();
}

function moveToParticipantStep(step) {
  formAlert.hidden = true;
  setParticipantStep(step);
  participantSteps[step - 1].querySelector("input, select, button")?.focus({ preventScroll: true });
}

participantTabs.forEach((tab) => tab.addEventListener("click", () => moveToParticipantStep(Number(tab.dataset.participantStep))));
setParticipantStep(1);

function renderStats() {
  if (!registrationStats) return;
  $("#group-count").textContent = registrationStats.completeTeams;
  updateSubmitState();
}
function renderDrawResults(draw, target) {
  if (!draw) { target.hidden = true; target.innerHTML = ""; return; }
  target.hidden = false;
  target.innerHTML = `<div class="draw-results-heading"><div><p class="eyebrow"><span class="eyebrow-line"></span> ŞEFFAF VE DOĞRULANABİLİR KURA</p><h2>${target.id === "public-draw-results" ? "Müsabaka eşleşmeleri" : "Kura sonuçları"}</h2></div><span class="draw-badge">KURA TAMAMLANDI</span></div>
    <p class="draw-proof">Taahhüt özeti <code>${escapeHTML(draw.seedHash)}</code> · Kura tohumu <code>${escapeHTML(draw.seed)}</code></p>
    <p class="draw-method">${escapeHTML(draw.algorithm)}</p>
    <div class="round-grid">${draw.assignments.map((round) => `<article class="round-card"><div class="round-heading"><strong>Müsabaka ${round.round}</strong><span>4 takım</span></div>${slots.map(([key, label]) => `<div class="round-slot"><span>${label}</span><strong>${escapeHTML(round.slots[key])}</strong></div>`).join("")}</article>`).join("")}</div>`;
}
async function refreshPublicData() {
  try {
    const [stats, result] = await Promise.all([api("/api/teams"), api("/api/draw")]);
    registrationStats = stats;
    currentDraw = result.draw;
    renderStats();
    renderDrawResults(currentDraw, $("#public-draw-results"));
  } catch {
    $("#group-count").textContent = "0";
    currentDraw = null;
    updateSubmitState();
  }
}

form.addEventListener("input", () => { formAlert.hidden = true; updateSubmitState(); });
form.addEventListener("change", () => { formAlert.hidden = true; updateSubmitState(); });
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  formAlert.hidden = true;
  const invalidControl = [...form.querySelectorAll("input, select, textarea")].find((control) => !control.disabled && !control.checkValidity());
  if (invalidControl) {
    const invalidStep = participantSteps.findIndex((panel) => panel.contains(invalidControl));
    if (invalidStep >= 0 && activeParticipantStep !== invalidStep + 1) setParticipantStep(invalidStep + 1);
    invalidControl.reportValidity();
    return;
  }
  const uncheckedConsent = consentCheckboxes.find((checkbox) => !checkbox.checked);
  if (uncheckedConsent) {
    const missingStep = participantSteps.findIndex((panel) => panel.contains(uncheckedConsent));
    if (missingStep >= 0 && activeParticipantStep !== missingStep + 1) setParticipantStep(missingStep + 1);
    showAlert(`Yarışmacı ${missingStep + 1} için KVKK ve yemek/alerji onaylarını tamamlayın.`);
    return;
  }
  const values = Object.fromEntries(new FormData(form).entries());
  const participants = [1, 2].map((number) => ({
    fullName: values[`p${number}FullName`],
    email: values[`p${number}Email`],
    phone: values[`p${number}Phone`],
    school: values[`p${number}School`],
    department: values[`p${number}Department`],
    classLevel: values[`p${number}ClassLevel`],
    mealPreference: values[`p${number}MealPreference`],
    foodNeedsDetails: values[`p${number}FoodNeedsDetails`] || "",
  }));
  const registration = {
    teamName: values.teamName,
    participants,
    privacyAccepted: privacyCheckboxes.map((checkbox) => checkbox.checked),
    foodDisclaimerAccepted: foodDisclaimerCheckboxes.map((checkbox) => checkbox.checked),
    emailUpdatesAccepted: [$("#p1-email-updates-accepted").checked, $("#p2-email-updates-accepted").checked],
  };
  submissionInProgress = true;
  submitButton.disabled = true;
  submitButton.querySelector("span").textContent = "Gönderiliyor…";
  try {
    const result = await api("/api/register", { method: "POST", body: JSON.stringify(registration) });
    form.hidden = true;
    $("#success-panel p").textContent = result.emailNotifications?.sent === 2
      ? "Teşekkür ederiz. En yakın zamanda sizi aramızda görmek isteriz. Turnuva tarihleri netleştiğinde e-posta ile bilgilendirileceksiniz."
      : result.emailNotifications?.failed
        ? "Başvurunuz alındı; ancak bilgilendirme e-postaları gönderilemedi. Lütfen organizasyonla iletişime geçin."
        : "Başvurunuz alındı. E-posta bilgilendirmesi henüz etkin değil; organizasyonla iletişime geçin.";
    $("#success-panel").hidden = false;
    await refreshPublicData();
    $("#success-panel").scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (error) {
    submissionInProgress = false;
    showAlert(error.message);
    updateSubmitState();
    await refreshPublicData();
  }
});

const adminLogin = $("#admin-login");
$("#request-admin-code").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const status = $("#admin-code-status");
  const alert = $("#login-alert");
  const password = $("#admin-password");
  alert.hidden = true;
  if (!password.value) { password.reportValidity(); return; }
  button.disabled = true;
  button.querySelector("span").textContent = "Kod gönderiliyor…";
  try {
    const result = await api("/api/admin/request-code", { method: "POST", body: JSON.stringify({ password: password.value }) });
    $("#admin-code-field").hidden = false;
    $("#admin-code-field input").required = true;
    $("#verify-admin-code").hidden = false;
    status.textContent = result.message;
    $("#admin-code-field input").focus();
  } catch (error) {
    alert.textContent = error.message;
    alert.hidden = false;
  } finally {
    password.value = "";
    button.disabled = false;
    button.querySelector("span").textContent = "Giriş kodu gönder";
  }
});
$("#admin-login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const { code } = event.currentTarget.elements;
  const button = event.currentTarget.querySelector("button[type='submit']");
  button.disabled = true;
  try {
    await api("/api/admin/login", { method: "POST", body: JSON.stringify({ code: code.value }) });
    adminLogin.hidden = true;
    code.value = "";
    $("#admin-code-status").textContent = "";
    await loadAdminEntries();
  } catch (error) { showAlert(error.message, $("#login-alert")); }
  finally { button.disabled = false; }
});

async function loadAdminEntries() {
  try {
    const [data, stats, drawData] = await Promise.all([api("/api/admin/entries"), api("/api/teams"), api("/api/draw")]);
    adminEntries = data.entries;
    $("#email-status").textContent = data.emailConfigured
      ? "E-posta servisi hazır. Duyurular kayıt sırasında e-posta bildirimini kabul eden yarışmacılara gider."
      : "Duyuru göndermek için Resend API anahtarı, doğrulanmış gönderici adresi ve segment kimliği yapılandırılmalı.";
    registrationStats = stats;
    currentDraw = drawData.draw;
    renderStats();
    renderAdminEntries();
    renderDrawConsole();
    renderDrawResults(currentDraw, $("#draw-results"));
    adminLogin.hidden = true;
    $("#admin-panel").hidden = false;
    resetAdminIdleTimer();
    $("#admin-panel").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    if (error.message.includes("oturumu")) {
      clearAdminIdleTimer();
      $("#admin-panel").hidden = true;
      adminLogin.hidden = false;
      showAlert("Oturumunuz sona erdi. Yeniden giriş yapın.", $("#login-alert"));
    } else {
      adminLogin.hidden = false;
      showAlert(error.message, $("#login-alert"));
    }
  }
}
$("#test-email-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const testForm = event.currentTarget;
  const button = $("#test-email-submit");
  const status = $("#test-email-status");
  button.disabled = true;
  status.textContent = "Gönderiliyor…";
  try {
    const result = await api("/api/admin/test-email", { method: "POST", body: JSON.stringify({ email: testForm.elements.email.value }) });
    status.textContent = `Deneme e-postası gönderildi. İleti kimliği: ${result.id}`;
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});

$("#announcement-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const alert = $("#announcement-alert");
  const button = $("#announcement-submit");
  alert.hidden = true;
  const values = Object.fromEntries(new FormData(form).entries());
  const scheduleDate = values.scheduledAt ? new Date(values.scheduledAt) : null;
  if (scheduleDate && Number.isNaN(scheduleDate.valueOf())) {
    alert.textContent = "Gönderim zamanı geçersiz.";
    alert.hidden = false;
    return;
  }
  const scheduledAt = scheduleDate ? scheduleDate.toISOString() : "";
  const when = scheduledAt ? ` ${values.scheduledAt.replace("T", " ")} tarihinde` : " hemen";
  if (!window.confirm(`Bu duyuru, e-posta bildirimi almayı kabul eden yarışmacılara${when} gönderilecek. Devam edilsin mi?`)) return;
  button.disabled = true;
  button.querySelector("span").textContent = "Gönderiliyor…";
  try {
    const result = await api("/api/admin/announcements", {
      method: "POST",
      body: JSON.stringify({ subject: values.subject, message: values.message, eventAt: values.eventAt, scheduledAt }),
    });
    form.reset();
    alert.textContent = result.scheduled ? "Duyuru seçtiğiniz tarih ve saate planlandı." : "Duyuru gönderimi başlatıldı.";
    alert.hidden = false;
  } catch (error) {
    alert.textContent = error.message;
    alert.hidden = false;
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "Duyuruyu gönder";
  }
});
function renderAdminEntries() {
  const body = $("#admin-entries");
  const fullTeams = registrationStats?.completeTeams || 0;
  const registered = registrationStats?.people || 0;
  const roundText = currentDraw ? `${currentDraw.assignments.length} müsabaka` : "Her müsabakada 4 takım";
  $("#admin-summary").innerHTML = `<span><strong>${registered}</strong> yarışmacı</span><span><strong>${fullTeams}</strong> tamamlanmış takım</span><span><strong>${roundText}</strong></span>`;
  if (!adminEntries.length) { body.innerHTML = '<tr><td class="empty-row" colspan="4">Henüz başvuru yok.</td></tr>'; return; }
  body.innerHTML = adminEntries.map((entry) => `<tr>
    <td><strong>${escapeHTML(entry.teamName)}</strong></td>
    <td>${Number(entry.participantCount)} / 2</td>
    <td>${escapeHTML(entry.createdAt)}</td>
    <td><button class="delete-entry" type="button" data-delete-team="${escapeHTML(entry.teamId)}" data-team-name="${escapeHTML(entry.teamName)}" aria-label="${escapeHTML(entry.teamName)} takımını sil" ${currentDraw ? "disabled" : ""}>Takımı sil</button></td>
  </tr>`).join("");
}
const deleteTeamDialog = $("#delete-team-dialog");
const deleteTeamError = $("#delete-team-error");
const confirmTeamDeleteButton = $("#confirm-team-delete");
let pendingTeamDeletion = null;
let deleteToastTimer = 0;
function showTeamDeletedToast() {
  const toast = $("#delete-team-success");
  toast.textContent = "Takım silindi.";
  toast.hidden = false;
  window.clearTimeout(deleteToastTimer);
  deleteToastTimer = window.setTimeout(() => { toast.hidden = true; }, 3000);
}
function dismissTeamDeleteDialog() {
  pendingTeamDeletion = null;
  deleteTeamDialog.close();
  confirmTeamDeleteButton.disabled = false;
  confirmTeamDeleteButton.querySelector("span").textContent = "Takımı sil";
}
$("#cancel-team-delete").addEventListener("click", dismissTeamDeleteDialog);
$("#close-team-delete").addEventListener("click", dismissTeamDeleteDialog);
deleteTeamDialog.addEventListener("cancel", () => { pendingTeamDeletion = null; });
$("#admin-entries").addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-delete-team]") : null;
  if (!button) return;
  const teamId = button.dataset.deleteTeam || "";
  const teamName = button.dataset.teamName || "Bu takım";
  if (!/^\d+$/.test(teamId)) {
    deleteTeamError.textContent = "Takım numarası okunamadı. Sayfayı yenileyip tekrar deneyin.";
    deleteTeamError.hidden = false;
    deleteTeamDialog.showModal();
    return;
  }
  deleteTeamError.hidden = true;
  deleteTeamError.textContent = "";
  pendingTeamDeletion = { teamId, teamName };
  $("#delete-team-dialog-copy").textContent = `${teamName} takımını ve iki yarışmacının kayıtlarını silmek istediğinize emin misiniz?`;
  confirmTeamDeleteButton.disabled = false;
  confirmTeamDeleteButton.querySelector("span").textContent = "Takımı sil";
  deleteTeamDialog.showModal();
});
confirmTeamDeleteButton.addEventListener("click", async () => {
  if (!pendingTeamDeletion) return;
  deleteTeamError.hidden = true;
  confirmTeamDeleteButton.disabled = true;
  confirmTeamDeleteButton.querySelector("span").textContent = "Siliniyor…";
  try {
    await api(`/api/admin/teams/${pendingTeamDeletion.teamId}`, { method: "DELETE" });
    dismissTeamDeleteDialog();
    await loadAdminEntries();
    await refreshPublicData();
    showTeamDeletedToast();
  } catch (error) {
    deleteTeamError.textContent = error.message;
    deleteTeamError.hidden = false;
    confirmTeamDeleteButton.disabled = false;
    confirmTeamDeleteButton.querySelector("span").textContent = "Tekrar dene";
  }
});
function renderDrawConsole() {
  const ready = registrationStats?.completeTeams >= 4 && registrationStats?.incompleteTeams === 0 && registrationStats?.remainder === 0;
  const consoleBox = $("#draw-console");
  if (currentDraw) {
    consoleBox.innerHTML = `<div class="draw-callout"><div><strong>Kura tamamlandı</strong><p>${currentDraw.assignments.length} müsabakada her takım bir kez yer aldı. Kura bütünlüğü için kayıtlar kapalı.</p></div><span class="draw-badge">${currentDraw.assignments.length} MÜSABAKA</span></div>`;
    return;
  }
  const complete = registrationStats?.completeTeams || 0;
  const remainder = registrationStats?.remainder || 0;
  const status = ready
    ? `${complete} takım, ${registrationStats.rounds} müsabakaya hazır. Her takım bir kez ve rastgele bir pozisyona yerleşir.`
    : registrationStats?.incompleteTeams
      ? `${registrationStats.incompleteTeams} takımın iki yarışmacı kaydı tamamlanmalı.`
      : complete < 4
        ? `Kura için en az 4 tamamlanmış takım gerekiyor. Şu an ${complete} takım kayıtlı.`
        : `${remainder} takım daha tamamlandığında kura açılır. Her müsabakada tam 4 takım bulunur.`;
  consoleBox.innerHTML = `<div class="draw-callout"><div><strong>Adil kura sistemi</strong><p>${status}</p></div><button class="draw-button" id="draw-now" type="button" ${ready ? "" : "disabled"}>${registrationStats?.drawStatus === "drawing" ? "Kurayı tamamla" : "Kura çek"}<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 17 17 7M7 7h10v10"/></svg></button></div>`;
  $("#draw-now").addEventListener("click", async (event) => {
    if (!window.confirm(`${complete} takımı ${registrationStats.rounds} müsabakaya dağıtıp kayıtları kilitleyeceksiniz. Kura bir kez çekilir. Devam edilsin mi?`)) return;
    const button = event.currentTarget;
    button.disabled = true;
    button.querySelector("span").textContent = "Çekiliyor…";
    try { await api("/api/admin/draw", { method: "POST", body: "{}" }); await refreshPublicData(); await loadAdminEntries(); }
    catch (error) { showAlert(error.message); button.disabled = false; renderDrawConsole(); }
  });
}

$("#export-csv").addEventListener("click", () => {
  const columns = ["Takım adı", "Yarışmacı sayısı", "Kayıt zamanı"];
  const rows = adminEntries.map((entry) => [entry.teamName, entry.participantCount, entry.createdAt]);
  const safe = (value) => { let text = String(value ?? "").replace(/[\r\n]+/g, " "); if (/^[=+@-]/.test(text)) text = `'${text}`; return `"${text.replaceAll('"', '""')}"`; };
  const csv = [columns, ...rows].map((row) => row.map(safe).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  link.download = "munazara-yarismaci-kayitlari.csv";
  link.click();
  URL.revokeObjectURL(link.href);
});
$("#admin-logout").addEventListener("click", async () => {
  try { await api("/api/admin/logout", { method: "POST", body: "{}" }); }
  finally {
    clearAdminIdleTimer();
    $("#admin-panel").hidden = true;
    adminEntries = [];
    if (adminRoute) {
      $("#admin-code-field").hidden = true;
      $("#admin-code-field input").required = false;
      $("#admin-code-field input").value = "";
      $("#verify-admin-code").hidden = true;
      $("#admin-code-status").textContent = "";
      $("#login-alert").hidden = true;
      adminLogin.hidden = false;
    }
  }
});
const privacyDialog = $("#privacy-dialog");
const foodDisclaimerDialog = $("#food-disclaimer-dialog");
let pendingConsentCheckbox = null;
document.querySelectorAll("[data-privacy-consent]").forEach((link) => link.addEventListener("click", (event) => {
  event.preventDefault();
  pendingConsentCheckbox = document.getElementById(link.dataset.privacyConsent);
  privacyDialog.showModal();
}));
document.querySelectorAll("[data-food-consent]").forEach((link) => link.addEventListener("click", (event) => {
  event.preventDefault();
  pendingConsentCheckbox = document.getElementById(link.dataset.foodConsent);
  foodDisclaimerDialog.showModal();
}));
$("#footer-privacy").addEventListener("click", (event) => {
  event.preventDefault();
  pendingConsentCheckbox = null;
  privacyDialog.showModal();
});
$("#privacy-read-confirm").addEventListener("click", () => {
  const checkbox = pendingConsentCheckbox;
  if (checkbox) checkbox.disabled = false;
  pendingConsentCheckbox = null;
  privacyDialog.close();
  updateSubmitState();
  checkbox?.focus();
});
$("#food-disclaimer-read-confirm").addEventListener("click", () => {
  const checkbox = pendingConsentCheckbox;
  if (checkbox) checkbox.disabled = false;
  pendingConsentCheckbox = null;
  foodDisclaimerDialog.close();
  updateSubmitState();
  checkbox?.focus();
});
if (adminRoute) {
  document.body.classList.add("admin-route");
  const routeLink = $("#admin-open");
  const homeUrl = adminSubdomain ? "https://selcukmunazaratoplulugu.com.tr/" : "/";
  if (routeLink) {
    routeLink.href = homeUrl;
    routeLink.innerHTML = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m14.5 5-7 7 7 7M8 12h12"/></svg> Ana sayfa';
  }
  $(".brand-logos").href = homeUrl;
  adminLogin.hidden = false;
  loadAdminEntries();
} else refreshPublicData();
