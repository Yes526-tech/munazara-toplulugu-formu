const slots = [
  ["hukumet-giris", "Hükümet Girişi"],
  ["hukumet-cikis", "Hükümet Çıkışı"],
  ["muhalefet-giris", "Muhalefet Girişi"],
  ["muhalefet-cikis", "Muhalefet Çıkışı"],
];
const json = (data, status = 200, headers = {}) => Response.json(data, {
  status,
  headers: { "Cache-Control": "no-store", ...headers },
});

function cookieValue(request, name) {
  const prefix = `${name}=`;
  return (request.headers.get("Cookie") || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix))?.slice(prefix.length);
}
function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function fromBase64url(value) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  return Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")), (char) => char.charCodeAt(0));
}
function toHex(bytes) { return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""); }
function fromHex(hex) { return Uint8Array.from(hex.match(/.{2}/g) || [], (byte) => Number.parseInt(byte, 16)); }
async function hmacKey(bytes) { return crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]); }
async function sessionKey(secret) { return hmacKey(new TextEncoder().encode(secret)); }
async function createSession(secret) {
  const payload = `${Math.floor(Date.now() / 1000) + 8 * 60 * 60}.${crypto.randomUUID()}`;
  const signature = await crypto.subtle.sign("HMAC", await sessionKey(secret), new TextEncoder().encode(payload));
  return `${base64url(new TextEncoder().encode(payload))}.${base64url(signature)}`;
}
async function hasSession(request, secret) {
  if (!secret) return false;
  try {
    const [payloadPart, signaturePart] = (cookieValue(request, "__Host-admin_session") || "").split(".");
    if (!payloadPart || !signaturePart) return false;
    const payload = new TextDecoder().decode(fromBase64url(payloadPart));
    return Number(payload.split(".", 1)[0]) > Math.floor(Date.now() / 1000) &&
      await crypto.subtle.verify("HMAC", await sessionKey(secret), fromBase64url(signaturePart), new TextEncoder().encode(payload));
  } catch { return false; }
}
async function constantTimeEqual(left, right) {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", encoder.encode(left)), crypto.subtle.digest("SHA-256", encoder.encode(right))]);
  const first = new Uint8Array(a), second = new Uint8Array(b);
  let difference = 0;
  for (let index = 0; index < first.length; index++) difference |= first[index] ^ second[index];
  return difference === 0;
}
function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return Boolean(origin && new URL(origin).origin === new URL(request.url).origin);
}
function normalizeTeamName(name) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("tr-TR");
}
function validateRegistration(body) {
  const teamName = String(body.teamName || "").normalize("NFKC").trim().replace(/\s+/g, " ");
  const fields = {
    gender: ["kadin", "erkek", "ikili-disinda", "belirtmek-istemiyorum"],
    education: ["lise", "on-lisans", "lisans", "yuksek-lisans", "doktora", "diger"],
    meal: ["standart", "vejetaryen", "vegan"],
  };
  if (teamName.length < 2 || teamName.length > 60 || !/^[\p{L}\p{N} ._'-]+$/u.test(teamName)) return "Takım adını 2–60 karakter arasında girin.";
  if (!Array.isArray(body.participants) || body.participants.length !== 2) return "Takımın iki yarışmacısının bilgilerini de doldurun.";
  const participants = [];
  for (const person of body.participants) {
    const fullName = String(person.fullName || "").trim().replace(/\s+/g, " ");
    const email = String(person.email || "").trim().toLowerCase();
    const phone = String(person.phone || "").trim();
    const birthDate = String(person.birthDate || "");
    if (fullName.length < 2 || fullName.length > 120) return "İki yarışmacının ad soyad bilgisini de kontrol edin.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return "İki yarışmacının e-posta adresini de kontrol edin.";
    if (phone.length < 7 || phone.length > 25 || !/^[+\d\s().-]+$/.test(phone)) return "Telefon numarası geçersiz.";
    const date = new Date(`${birthDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== birthDate || date > new Date(Date.now() + 12 * 60 * 60 * 1000)) return "Doğum tarihi geçersiz.";
    for (const field of Object.keys(fields)) if (!fields[field].includes(person[field])) return "İki yarışmacının seçim alanlarını da doldurun.";
    participants.push({ fullName, email, phone, birthDate, gender: person.gender, education: person.education, meal: person.meal });
  }
  if (participants[0].email === participants[1].email) return "İki yarışmacı farklı e-posta adresleri kullanmalı.";
  if (!Array.isArray(body.privacyAccepted) || body.privacyAccepted.length !== 2 || !body.privacyAccepted.every((accepted) => accepted === true)) return "İki yarışmacı da KVKK aydınlatma metnini okuyup onaylamalıdır.";
  if (!Array.isArray(body.foodDisclaimerAccepted) || body.foodDisclaimerAccepted.length !== 2 || !body.foodDisclaimerAccepted.every((accepted) => accepted === true)) return "İki yarışmacı da yemek ve alerji bilgilendirmesini okuyup onaylamalıdır.";
  return { teamName, normalizedName: normalizeTeamName(teamName), participants };
}
async function randomBelow(max, key, stream) {
  const ceiling = Math.floor(0x1_0000_0000 / max) * max;
  while (true) {
    const count = new Uint8Array(4);
    new DataView(count.buffer).setUint32(0, stream.value++, false);
    const block = new Uint8Array(await crypto.subtle.sign("HMAC", key, count));
    for (let index = 0; index + 4 <= block.length; index += 4) {
      const value = new DataView(block.buffer, block.byteOffset + index, 4).getUint32(0, false);
      if (value < ceiling) return value % max;
    }
  }
}
async function createAssignments(teams, seedHex) {
  const key = await hmacKey(fromHex(seedHex));
  const stream = { value: 0 };
  const shuffled = [...teams];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = await randomBelow(index + 1, key, stream);
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return Array.from({ length: shuffled.length / 4 }, (_, roundIndex) => ({
    round: roundIndex + 1,
    slots: Object.fromEntries(slots.map(([keyName], slotIndex) => [keyName, shuffled[roundIndex * 4 + slotIndex].name])),
  }));
}
function publicDraw(row) {
  if (!row || row.status !== "complete") return null;
  return {
    assignments: JSON.parse(row.assignments_json),
    seed: row.seed_hex,
    seedHash: row.seed_hash,
    createdAt: row.created_at,
    completedAt: row.completed_at,
    algorithm: "HMAC-SHA-256 tabanlı, reddetme örneklemeli Fisher–Yates; her takım eşit olasılıkla bir müsabaka ve konuşma pozisyonu alır.",
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && /^\/yonetici\/?$/.test(url.pathname)) {
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (!env.DB) return json({ error: "D1 veritabanı bağlı değil." }, 503);
    try {
      if (url.pathname === "/api/teams" && request.method === "GET") {
        const [people, teams, completeTeams, draw] = await Promise.all([
          env.DB.prepare("SELECT COUNT(*) AS count FROM registrations").first(),
          env.DB.prepare("SELECT COUNT(*) AS count FROM teams").first(),
          env.DB.prepare("SELECT COUNT(*) AS count FROM (SELECT team_id FROM registrations GROUP BY team_id HAVING COUNT(*) = 2)").first(),
          env.DB.prepare("SELECT status FROM draws WHERE id = 1").first(),
        ]);
        const incompleteTeams = teams.count - completeTeams.count;
        return json({ people: people.count, teams: teams.count, completeTeams: completeTeams.count, incompleteTeams, rounds: Math.floor(completeTeams.count / 4), remainder: completeTeams.count % 4, drawStatus: draw?.status || null });
      }

      if (url.pathname === "/api/draw" && request.method === "GET") {
        const row = await env.DB.prepare("SELECT status, seed_hex, seed_hash, assignments_json, created_at, completed_at FROM draws WHERE id = 1").first();
        return json({ draw: publicDraw(row) });
      }

      if (url.pathname === "/api/register" && request.method === "POST") {
        const body = await request.json().catch(() => null);
        if (!body) return json({ error: "Form bilgileri okunamadı." }, 400);
        const value = validateRegistration(body);
        if (typeof value === "string") return json({ error: value }, 400);
        try {
          const createTeam = env.DB.prepare("INSERT INTO teams (name, normalized_name) VALUES (?, ?) ON CONFLICT(normalized_name) DO NOTHING").bind(value.teamName, value.normalizedName);
          const addPerson = (person, number) => env.DB.prepare("INSERT INTO registrations (team_id, participant_number, full_name, gender, email, phone, birth_date, education, meal) SELECT id, ?, ?, ?, ?, ?, ?, ?, ? FROM teams WHERE normalized_name = ?").bind(number, person.fullName, person.gender, person.email, person.phone, person.birthDate, person.education, person.meal, value.normalizedName);
          await env.DB.batch([createTeam, addPerson(value.participants[0], 1), addPerson(value.participants[1], 2)]);
          return json({ ok: true }, 201);
        } catch (error) {
          const message = String(error?.message || "").toLowerCase();
          if (message.includes("unique") && message.includes("email")) return json({ error: "Bu e-posta adresiyle daha önce kayıt yapılmış." }, 409);
          if (message.includes("unique")) return json({ error: "Bu takım adı daha önce kullanılmış. Farklı bir takım adı seçin." }, 409);
          if (message.includes("draw_locked")) return json({ error: "Kura çekildiği için kayıtlar kapatıldı." }, 409);
          throw error;
        }
      }

      if (url.pathname === "/api/admin/login" && request.method === "POST") {
        if (!sameOrigin(request)) return json({ error: "İstek kaynağı doğrulanamadı." }, 403);
        if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 16 || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return json({ error: "Yönetici e-postası, parolası veya oturum anahtarı yapılandırılmamış." }, 503);
        const body = await request.json().catch(() => null);
        const email = String(body?.email || "").trim().toLowerCase();
        const [emailMatches, passwordMatches] = await Promise.all([
          constantTimeEqual(email, String(env.ADMIN_EMAIL).trim().toLowerCase()),
          constantTimeEqual(String(body?.password || ""), env.ADMIN_PASSWORD),
        ]);
        if (!emailMatches || !passwordMatches) return json({ error: "E-posta veya şifre hatalı." }, 401);
        const token = await createSession(env.SESSION_SECRET);
        return json({ ok: true }, 200, { "Set-Cookie": `__Host-admin_session=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=28800` });
      }

      if (url.pathname === "/api/admin/logout" && request.method === "POST") {
        if (!sameOrigin(request)) return json({ error: "İstek kaynağı doğrulanamadı." }, 403);
        return json({ ok: true }, 200, { "Set-Cookie": "__Host-admin_session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0" });
      }

      if (url.pathname.startsWith("/api/admin/")) {
        if (!(await hasSession(request, env.SESSION_SECRET))) return json({ error: "Yönetici oturumu gerekli." }, 401);
        if (url.pathname === "/api/admin/entries" && request.method === "GET") {
          const result = await env.DB.prepare("SELECT r.id, r.team_id AS teamId, r.full_name AS fullName, t.name AS teamName, r.participant_number AS participantNumber, r.gender, r.email, r.phone, r.birth_date AS birthDate, r.education, r.meal, r.created_at AS createdAt FROM registrations r JOIN teams t ON t.id = r.team_id ORDER BY t.name COLLATE NOCASE, r.participant_number").all();
          return json({ entries: result.results || [] });
        }
        if (url.pathname === "/api/admin/draw" && request.method === "POST") {
          let row = await env.DB.prepare("SELECT * FROM draws WHERE id = 1").first();
          if (row?.status === "complete") return json({ draw: publicDraw(row), alreadyDrawn: true });
          if (!row) {
            const seed = crypto.getRandomValues(new Uint8Array(32));
            const seedHex = toHex(seed);
            const seedHash = toHex(await crypto.subtle.digest("SHA-256", seed));
            await env.DB.prepare(`INSERT INTO draws (id, status, seed_hex, seed_hash)
              SELECT 1, 'drawing', ?, ?
              WHERE NOT EXISTS (SELECT 1 FROM draws)
                AND (SELECT COUNT(*) FROM teams) >= 4
                AND (SELECT COUNT(*) FROM teams) % 4 = 0
                AND NOT EXISTS (SELECT t.id FROM teams t LEFT JOIN registrations r ON r.team_id = t.id GROUP BY t.id HAVING COUNT(r.id) != 2)`)
              .bind(seedHex, seedHash).run();
            row = await env.DB.prepare("SELECT * FROM draws WHERE id = 1").first();
            if (!row) return json({ error: "Kura için en az dört tamamlanmış takım gerekir; takım sayısı dördün katı olmalı." }, 409);
          }
          const teams = await env.DB.prepare("SELECT t.name FROM teams t JOIN registrations r ON r.team_id = t.id GROUP BY t.id, t.name HAVING COUNT(r.id) = 2 ORDER BY t.id").all();
          if (teams.results.length < 4 || teams.results.length % 4 !== 0) return json({ error: "Kura için tamamlanmış takım sayısı dördün katı olmalı." }, 409);
          const assignments = await createAssignments(teams.results, row.seed_hex);
          await env.DB.prepare("UPDATE draws SET status = 'complete', assignments_json = ?, completed_at = datetime('now') WHERE id = 1 AND status = 'drawing'").bind(JSON.stringify(assignments)).run();
          row = await env.DB.prepare("SELECT * FROM draws WHERE id = 1").first();
          return json({ draw: publicDraw(row) }, 201);
        }
        const match = url.pathname.match(/^\/api\/admin\/teams\/(\d+)$/);
        if (match && request.method === "DELETE") {
          if (!sameOrigin(request)) return json({ error: "İstek kaynağı doğrulanamadı." }, 403);
          try { await env.DB.prepare("DELETE FROM registrations WHERE team_id = ?").bind(Number(match[1])).run(); }
          catch (error) {
            if (String(error?.message).includes("draw_locked")) return json({ error: "Kura çekildikten sonra kayıtlar değiştirilemez." }, 409);
            throw error;
          }
          return json({ ok: true });
        }
      }
      return json({ error: "İstenen uç nokta bulunamadı." }, 404);
    } catch (error) {
      console.error("API error", error);
      if (String(error?.message || "").includes("no such table")) return json({ error: "Yerel D1 tabloları kurulmamış. `npm run db:migrate:local` komutunu çalıştırın." }, 503);
      return json({ error: "İşlem tamamlanamadı. Lütfen yeniden deneyin." }, 500);
    }
  },
};
