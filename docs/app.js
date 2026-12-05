const slots = [
  ["hukumet-giris", "Hükümet Girişi"],
  ["hukumet-cikis", "Hükümet Çıkışı"],
  ["muhalefet-giris", "Muhalefet Girişi"],
  ["muhalefet-cikis", "Muhalefet Çıkışı"],
];
const classNames = { hazirlik: "Hazırlık", 1: "1. sınıf", 2: "2. sınıf", 3: "3. sınıf", 4: "4. sınıf", lisansustu: "Lisansüstü", diger: "Diğer" };
let registrationStats = null;
let adminEntries = [];
let announcementRecipients = [];
const selectedAnnouncementEmails = new Set();
const customAnnouncementEmails = new Set();
let adminOverview = {};
let mealCounts = {};
let currentDraw = null;
let submissionInProgress = false;
const adminSubdomain = location.hostname.toLowerCase() === "admin.selcukmunazaratoplulugu.com.tr";
const adminRoute = adminSubdomain;
const adminSessionTimeoutMs = 15 * 60 * 1000;
let adminSessionTimer = 0;
let adminSessionCountdownInterval = 0;
let adminIdleDeadline = 0;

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
  window.clearTimeout(adminSessionTimer);
  window.clearInterval(adminSessionCountdownInterval);
  adminSessionTimer = 0;
  adminSessionCountdownInterval = 0;
  adminIdleDeadline = 0;
  const countdown = $("#admin-session-countdown");
  if (countdown) {
    countdown.textContent = "";
    countdown.classList.remove("is-warning");
  }
}
function updateAdminSessionCountdown() {
  const countdown = $("#admin-session-countdown");
  if (!countdown || !adminIdleDeadline) return;
  const secondsLeft = Math.max(0, Math.ceil((adminIdleDeadline - Date.now()) / 1000));
  const minutes = Math.floor(secondsLeft / 60).toString().padStart(2, "0");
  const seconds = (secondsLeft % 60).toString().padStart(2, "0");
  countdown.textContent = `Oturum sonlanmasına ${minutes}:${seconds}`;
  countdown.classList.toggle("is-warning", secondsLeft <= 120);
}
function startAdminSessionTimer(expiresAtSeconds) {
  if (!adminRoute || !adminLogin || !adminLogin.hidden) return;
  clearAdminIdleTimer();
  adminIdleDeadline = Number(expiresAtSeconds) * 1000 || Date.now() + adminSessionTimeoutMs;
  updateAdminSessionCountdown();
  adminSessionCountdownInterval = window.setInterval(updateAdminSessionCountdown, 1000);
  adminSessionTimer = window.setTimeout(async () => {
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
  }, Math.max(0, adminIdleDeadline - Date.now()));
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
      ? "Başvurunuz inceleme ve onay sürecinde. Sonuç netleştiğinde takımınızdaki iki yarışmacıya e-posta gönderilecek. Turnuva 12–13 Aralık 2026 tarihlerinde yapılacak; kişi başı ücret ve ödeme bilgileri en geç 10.12.2026 tarihinde bildirilecek."
      : result.emailNotifications?.failed
        ? "Başvurunuz inceleme ve onay sürecinde; ancak bilgilendirme e-postaları gönderilemedi. Sonuç için organizasyon sizinle iletişime geçecek."
        : "Başvurunuz inceleme ve onay sürecinde. E-posta bilgilendirmesi henüz etkin değil; sonuç için organizasyonla iletişime geçin.";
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
    const [data, stats, drawData, recipientData] = await Promise.all([api("/api/admin/entries"), api("/api/teams"), api("/api/draw"), api("/api/admin/announcement-recipients")]);
    adminEntries = data.entries;
    announcementRecipients = recipientData.recipients || [];
    adminOverview = data.overview || {};
    mealCounts = Object.fromEntries((data.mealCounts || []).map((item) => [item.mealPreference, Number(item.count)]));
    registrationStats = stats;
    currentDraw = drawData.draw;
    renderStats();
    renderAdminEntries();
    renderDrawConsole();
    renderDrawResults(currentDraw, $("#draw-results"));
    renderAnnouncementRecipients();
    $("#email-status").textContent = data.emailConfigured
      ? "E-posta gönderimi hazır. Kayıtlı yarışmacıları seçin veya belirli adresleri elle ekleyin."
      : "E-posta gönderimi için sunucudaki app-config.php dosyasında RESEND_API_KEY ve doğrulanmış EMAIL_FROM ayarları gerekli.";
    adminLogin.hidden = true;
    $("#admin-panel").hidden = false;
    startAdminSessionTimer(data.sessionExpiresAt);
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

function renderAnnouncementRecipients() {
  const list = $("#announcement-recipients");
  const search = $("#recipient-search").value.trim().toLocaleLowerCase("tr-TR");
  const filtered = announcementRecipients.filter((person) => `${person.fullName} ${person.email} ${person.teamName}`.toLocaleLowerCase("tr-TR").includes(search));
  list.innerHTML = filtered.length ? filtered.map((person) => `<label class="recipient-option"><input type="checkbox" value="${escapeHTML(person.email)}" ${selectedAnnouncementEmails.has(person.email) ? "checked" : ""}><span><strong>${escapeHTML(person.fullName)}</strong><small>${escapeHTML(person.email)} · ${escapeHTML(person.teamName)}</small></span></label>`).join("") : `<p class="recipient-empty">${announcementRecipients.length ? "Aramanızla eşleşen kayıt yok." : "Henüz e-posta bildirimi izni veren kayıt bulunmuyor."}</p>`;
  list.querySelectorAll('input[type="checkbox"]').forEach((input) => input.addEventListener("change", () => {
    if (input.checked) selectedAnnouncementEmails.add(input.value);
    else selectedAnnouncementEmails.delete(input.value);
    updateAnnouncementRecipientCount();
  }));
  updateAnnouncementRecipientCount();
}

function updateAnnouncementRecipientCount() {
  const registeredCount = selectedAnnouncementEmails.size;
  const recipientCount = new Set([...selectedAnnouncementEmails, ...customAnnouncementEmails]).size;
  $("#recipient-selection-count").textContent = `${recipientCount} alıcı seçildi (${registeredCount} kayıtlı, ${customAnnouncementEmails.size} özel)`;
}

function renderCustomRecipientChips() {
  const chips = $("#custom-recipient-chips");
  chips.innerHTML = [...customAnnouncementEmails].map((email) => `<span class="custom-recipient-chip"><span>${escapeHTML(email)}</span><button type="button" data-remove-custom-email="${escapeHTML(email)}" aria-label="${escapeHTML(email)} adresini kaldır">×</button></span>`).join("");
  updateAnnouncementRecipientCount();
}

function renderCustomRecipientSuggestion() {
  const input = $("#custom-recipient-input");
  const suggestion = $("#custom-recipient-suggestions");
  const email = input.value.trim().toLowerCase();
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
  suggestion.hidden = !email;
  input.setAttribute("aria-expanded", String(Boolean(email)));
  if (!email) {
    suggestion.innerHTML = "";
  } else if (!valid) {
    suggestion.innerHTML = '<p class="custom-recipient-hint">Eklemek için tam bir e-posta adresi yazın.</p>';
  } else if (customAnnouncementEmails.has(email)) {
    suggestion.innerHTML = '<p class="custom-recipient-hint">Bu adres zaten özel alıcılara eklendi.</p>';
  } else {
    suggestion.innerHTML = `<button class="custom-recipient-suggestion" type="button" role="option" id="add-custom-recipient">${escapeHTML(email)} <span>Alıcı olarak ekle</span></button>`;
  }
}

function addCustomAnnouncementEmail() {
  const input = $("#custom-recipient-input");
  const email = input.value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    renderCustomRecipientSuggestion();
    input.focus();
    return;
  }
  customAnnouncementEmails.add(email);
  input.value = "";
  renderCustomRecipientSuggestion();
  renderCustomRecipientChips();
  input.focus();
}

$("#recipient-search").addEventListener("input", renderAnnouncementRecipients);
$("#select-all-recipients").addEventListener("click", () => {
  $("#announcement-recipients").querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = true; selectedAnnouncementEmails.add(input.value); });
  updateAnnouncementRecipientCount();
});
$("#clear-recipients").addEventListener("click", () => {
  selectedAnnouncementEmails.clear();
  customAnnouncementEmails.clear();
  $("#announcement-recipients").querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
  $("#custom-recipient-input").value = "";
  $("#custom-recipient-panel").hidden = true;
  $("#toggle-custom-recipient").setAttribute("aria-expanded", "false");
  renderCustomRecipientChips();
  renderCustomRecipientSuggestion();
  updateAnnouncementRecipientCount();
});
$("#toggle-custom-recipient").addEventListener("click", () => {
  const panel = $("#custom-recipient-panel");
  const open = panel.hidden;
  panel.hidden = !open;
  $("#toggle-custom-recipient").setAttribute("aria-expanded", String(open));
  if (open) $("#custom-recipient-input").focus();
});
$("#custom-recipient-input").addEventListener("input", renderCustomRecipientSuggestion);
$("#custom-recipient-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    addCustomAnnouncementEmail();
  }
});
$("#custom-recipient-suggestions").addEventListener("click", (event) => {
  if (event.target.closest("#add-custom-recipient")) addCustomAnnouncementEmail();
});
$("#custom-recipient-chips").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-custom-email]");
  if (!button) return;
  customAnnouncementEmails.delete(button.dataset.removeCustomEmail);
  renderCustomRecipientChips();
  renderCustomRecipientSuggestion();
});
$("#announcement-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const alert = $("#announcement-alert");
  const button = $("#announcement-submit");
  alert.hidden = true;
  const values = Object.fromEntries(new FormData(form).entries());
  const selectedEmails = [...selectedAnnouncementEmails];
  const customEmails = [...customAnnouncementEmails];
  const recipients = [...new Set([...selectedEmails, ...customEmails])];
  if (!recipients.length) {
    alert.textContent = "Duyuru için en az bir kayıtlı alıcı seçin veya e-posta adresi yazın.";
    alert.hidden = false;
    return;
  }
  if (recipients.length > 100) {
    alert.textContent = "Bir duyuruda en fazla 100 e-posta adresi seçilebilir.";
    alert.hidden = false;
    return;
  }
  const scheduleDate = values.scheduledAt ? new Date(values.scheduledAt) : null;
  if (scheduleDate && Number.isNaN(scheduleDate.valueOf())) {
    alert.textContent = "Gönderim zamanı geçersiz.";
    alert.hidden = false;
    return;
  }
  const scheduledAt = scheduleDate ? scheduleDate.toISOString() : "";
  const when = scheduledAt ? ` ${values.scheduledAt.replace("T", " ")} tarihinde` : " hemen";
  if (!window.confirm(`Bu duyuru yalnızca seçtiğiniz ${recipients.length} e-posta adresine${when} gönderilecek. Devam edilsin mi?`)) return;
  button.disabled = true;
  button.querySelector("span").textContent = "Gönderiliyor…";
  try {
    const result = await api("/api/admin/announcements", {
      method: "POST",
      body: JSON.stringify({ subject: values.subject, message: values.message, eventAt: values.eventAt, scheduledAt, recipients }),
    });
    form.reset();
    selectedAnnouncementEmails.clear();
    customAnnouncementEmails.clear();
    $("#custom-recipient-input").value = "";
    $("#custom-recipient-panel").hidden = true;
    $("#toggle-custom-recipient").setAttribute("aria-expanded", "false");
    renderCustomRecipientChips();
    renderAnnouncementRecipients();
    alert.textContent = result.scheduled ? `Duyuru ${result.sent} alıcı için planlandı.` : `Duyuru ${result.sent} alıcıya gönderildi.`;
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
  const statusLabels = { pending: "Onay bekliyor", approved: "Onaylandı", rejected: "Reddedildi" };
  const formMealOptions = [...document.querySelectorAll('input[name="p1MealPreference"]')].map((input) => ({
    key: input.value,
    label: input.closest(".meal-option")?.querySelector("strong")?.textContent.trim() || input.value,
  }));
  const summaryCards = [
    ["Toplam takım", adminOverview.totalTeams], ["Yarışmacı", adminOverview.participants],
    ["Onay bekliyor", adminOverview.pendingTeams], ["Onaylandı", adminOverview.approvedTeams], ["Reddedildi", adminOverview.rejectedTeams],
  ];
  $("#admin-summary").innerHTML = summaryCards.map(([label, count]) => `<article class="overview-card"><span>${label}</span><strong>${Number(count) || 0}</strong></article>`).join("");
  $("#meal-summary").innerHTML = formMealOptions.map(({ key, label }) => `<article class="meal-summary-card meal-${escapeHTML(key)}"><span>${escapeHTML(label)}</span><strong>${Number(mealCounts[key]) || 0}</strong><small>yarışmacı</small></article>`).join("");
  if (!adminEntries.length) { body.innerHTML = '<tr><td class="empty-row" colspan="5">Henüz başvuru yok.</td></tr>'; return; }
  body.innerHTML = adminEntries.map((entry) => `<tr>
    <td><button class="team-details-trigger" type="button" data-team-details="${escapeHTML(entry.teamId)}"><strong>${escapeHTML(entry.teamName)}</strong><small>Form bilgilerini aç</small></button></td>
    <td><span class="review-badge review-${escapeHTML(entry.reviewStatus)}">${statusLabels[entry.reviewStatus] || "Durum bilinmiyor"}</span></td>
    <td>${Number(entry.participantCount)} / 2</td>
    <td>${escapeHTML(entry.createdAt)}</td>
    <td><button class="delete-entry" type="button" data-delete-team="${escapeHTML(entry.teamId)}" data-team-name="${escapeHTML(entry.teamName)}" aria-label="${escapeHTML(entry.teamName)} takımını sil" ${currentDraw ? "disabled" : ""}>Takımı sil</button></td>
  </tr>`).join("");
}
const teamDetailsDialog = $("#team-details-dialog");
const teamDetailsContent = $("#team-details-content");
const teamDetailsActions = $("#team-details-actions");
const teamDetailsStatus = $("#team-details-status");
function mealPreferenceLabel(value) { return ({ vejetaryen: "Vejetaryen", standart: "Standart" })[value] || "Belirtilmemiş"; }
function renderTeamDetails(data) {
  const { team, participants } = data;
  const statusLabels = { pending: "Onay bekliyor", approved: "Onaylandı", rejected: "Reddedildi" };
  $("#team-details-title").textContent = team.teamName;
  teamDetailsContent.innerHTML = `<div class="team-detail-summary"><span class="review-badge review-${escapeHTML(team.reviewStatus)}">${statusLabels[team.reviewStatus] || "Durum bilinmiyor"}</span><span>Başvuru zamanı: ${escapeHTML(team.createdAt)}</span></div>${participants.map((person) => `<article class="participant-detail-card"><div class="participant-detail-heading"><span>YARIŞMACI ${Number(person.participantNumber)}</span><h3>${escapeHTML(person.fullName)}</h3></div><dl><div><dt>E-posta</dt><dd><a href="mailto:${escapeHTML(person.email)}">${escapeHTML(person.email)}</a></dd></div><div><dt>Telefon</dt><dd>${escapeHTML(person.phone)}</dd></div><div><dt>Okul</dt><dd>${escapeHTML(person.school)}</dd></div><div><dt>Bölüm</dt><dd>${escapeHTML(person.department)}</dd></div><div><dt>Sınıf</dt><dd>${escapeHTML(classNames[person.classLevel] || person.classLevel || "Belirtilmemiş")}</dd></div><div><dt>Beslenme tercihi</dt><dd>${mealPreferenceLabel(person.mealPreference)}</dd></div><div class="participant-food-needs"><dt>Yemek hassasiyeti / özel durum</dt><dd>${escapeHTML(person.foodNeedsDetails || "Belirtilmedi")}</dd></div><div><dt>E-posta duyurusu</dt><dd>${person.emailUpdatesAccepted ? "Onaylı" : "Onaylanmadı"}</dd></div></dl></article>`).join("")}`;
  teamDetailsActions.dataset.teamId = team.teamId;
  if (team.reviewStatus === "pending") {
    teamDetailsActions.innerHTML = '<button class="submit-button" type="button" data-team-decision="approve"><span>Başvuruyu onayla</span></button><button class="reject-team-button" type="button" data-team-decision="reject">Başvuruyu reddet</button>';
  } else if (team.reviewStatus === "approved" && team.approvalEmailStatus !== "sent") {
    teamDetailsActions.innerHTML = '<span class="approval-mail-pending">Onay e-postası gönderilemedi.</span><button class="submit-button" type="button" data-team-decision="approve"><span>Onay e-postasını yeniden gönder</span></button>';
  } else if (team.reviewStatus === "approved") {
    teamDetailsActions.innerHTML = '<span class="approval-mail-sent">İki yarışmacıya onay e-postası gönderildi.</span>';
  } else {
    teamDetailsActions.innerHTML = '<span class="approval-mail-pending">Başvuru reddedildi. Yarışmacılara e-posta gönderilmedi.</span>';
  }
}
async function loadTeamDetails(teamId, openDialog = false) {
  if (openDialog && !teamDetailsDialog.open) teamDetailsDialog.showModal();
  teamDetailsContent.innerHTML = '<p class="team-details-loading">Takım bilgileri yükleniyor…</p>';
  teamDetailsActions.innerHTML = "";
  teamDetailsStatus.textContent = "";
  try {
    const data = await api(`/api/admin/teams/${encodeURIComponent(teamId)}`);
    renderTeamDetails(data);
  } catch (error) {
    teamDetailsContent.innerHTML = `<div class="form-alert">${escapeHTML(error.message)}</div>`;
  }
}
$("#close-team-details").addEventListener("click", () => teamDetailsDialog.close());
$("#admin-entries").addEventListener("click", (event) => {
  const detailsButton = event.target instanceof Element ? event.target.closest("[data-team-details]") : null;
  if (detailsButton) { loadTeamDetails(detailsButton.dataset.teamDetails || "", true); return; }
});
teamDetailsActions.addEventListener("click", async (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-team-decision]") : null;
  if (!button) return;
  const decision = button.dataset.teamDecision;
  const teamId = teamDetailsActions.dataset.teamId;
  const confirmText = decision === "approve"
    ? "Takım onaylandığında iki yarışmacıya ayrı ayrı onay e-postası gönderilecek. Devam edilsin mi?"
    : "Bu takımın başvurusu reddedilecek. Yarışmacılara ret e-postası gönderilmez. Devam edilsin mi?";
  if (!window.confirm(confirmText)) return;
  button.disabled = true;
  teamDetailsStatus.textContent = decision === "approve" ? "Başvuru onaylanıyor ve e-postalar gönderiliyor…" : "Başvuru reddediliyor…";
  let message = "";
  try {
    const result = await api(`/api/admin/teams/${encodeURIComponent(teamId)}/decision`, { method: "POST", body: JSON.stringify({ decision }) });
    message = result.message;
  } catch (error) { message = error.message; }
  await loadAdminEntries();
  await loadTeamDetails(teamId);
  teamDetailsStatus.textContent = message;
});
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
  const approvedTeams = Number(adminOverview.approvedTeams) || 0;
  const pendingTeams = Number(adminOverview.pendingTeams) || 0;
  const rounds = Math.floor(approvedTeams / 4);
  const remainder = approvedTeams % 4;
  const ready = approvedTeams >= 4 && remainder === 0;
  const consoleBox = $("#draw-console");
  if (currentDraw) {
    consoleBox.innerHTML = `<div class="draw-callout"><div><strong>Kura tamamlandı</strong><p>${currentDraw.assignments.length} müsabakada her takım bir kez yer aldı. Kura bütünlüğü için kayıtlar kapalı.</p></div><span class="draw-badge">${currentDraw.assignments.length} MÜSABAKA</span></div>`;
    return;
  }
  const status = ready
    ? `${approvedTeams} onaylı takım, ${rounds} müsabakaya hazır. Her takım bir kez ve rastgele bir pozisyona yerleşir.`
    : pendingTeams > 0
      ? `${pendingTeams} takım inceleme bekliyor. Kura yalnızca onaylanmış takımlarla çekilir.`
      : approvedTeams < 4
        ? `Kura için en az 4 onaylı takım gerekiyor. Şu an ${approvedTeams} takım onaylandı.`
        : `${4 - remainder} takım daha onaylandığında yeni bir müsabaka tamamlanır.`;
  consoleBox.innerHTML = `<div class="draw-callout"><div><strong>Adil kura sistemi</strong><p>${status}</p></div><button class="draw-button" id="draw-now" type="button" ${ready ? "" : "disabled"}>${registrationStats?.drawStatus === "drawing" ? "Kurayı tamamla" : "Kura çek"}<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 17 17 7M7 7h10v10"/></svg></button></div>`;
  $("#draw-now").addEventListener("click", async (event) => {
    if (!window.confirm(`${approvedTeams} onaylı takımı ${rounds} müsabakaya dağıtıp kayıtları kilitleyeceksiniz. Kura bir kez çekilir. Devam edilsin mi?`)) return;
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
