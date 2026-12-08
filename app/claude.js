// Optional "Ask Claude" explanations.
//
// NanoCheck works fully offline and this feature is off until the user turns
// it on with their own Anthropic API key. When it is on, only the recipe and
// the check result for the current screen are sent, and only when the user
// presses the button. Claude explains the verdict; it never changes it.
//
// The key is encrypted with the operating system's keychain (DPAPI on Windows)
// through Electron's safeStorage. If that is unavailable the key is kept in
// memory for this session only and is never written to disk in plain text.

const fs = require("fs");
const path = require("path");

const API_URL = "https://api.anthropic.com/v1/messages";
const MODELS = {
  "claude-sonnet-5-5": "Claude Sonnet 5.5 (clearer explanations)",
  "claude-haiku-5-5": "Claude Haiku 5.5 (faster, cheaper)"
};
const DEFAULT_MODEL = "claude-sonnet-5-5";

const SYSTEM = `You explain results from NanoCheck, an offline tool that checks a nanoformulation recipe against the published range of formulations that formed.

Rules:
1. The verdict and every flag come from NanoCheck. Never change them, never call a FAIL a pass, and never invent numbers, papers or ranges that are not in the data you are given.
2. Explain in plain language for a pharmaceutics researcher. Short paragraphs, no headings, no bullet symbols, no em dashes.
3. Say why each failing or cautionary parameter matters physically (for example, too much edge activator turns vesicles into micelles), then what to try first. Use the suggested changes if they are given.
4. Respect the confidence tier. "validated" means the range rests on 8 or more papers with leave-one-paper-out testing. "provisional" is 3 to 7 papers. "indicative" is 1 or 2 papers. Say when the evidence is thin.
5. If you are unsure, say so. Do not give safety, dosing or regulatory advice.
6. Keep it under 250 words unless the user asks a specific question that needs more.`;

let sessionKey = null;

function settingsFile(app) { return path.join(app.getPath("userData"), "claude.json"); }

function readSettings(app) {
  try { return JSON.parse(fs.readFileSync(settingsFile(app), "utf8")); } catch { return {}; }
}

function writeSettings(app, s) {
  fs.mkdirSync(path.dirname(settingsFile(app)), { recursive: true });
  fs.writeFileSync(settingsFile(app), JSON.stringify(s, null, 1), { mode: 0o600 });
}

function getKey(app, safeStorage) {
  if (sessionKey) return sessionKey;
  const s = readSettings(app);
  if (!s.key_enc) return null;
  try { return safeStorage.decryptString(Buffer.from(s.key_enc, "base64")); } catch { return null; }
}

function status(app, safeStorage) {
  const s = readSettings(app);
  return {
    enabled: !!s.enabled,
    model: MODELS[s.model] ? s.model : DEFAULT_MODEL,
    models: MODELS,
    hasKey: !!getKey(app, safeStorage),
    keyStoredSecurely: !!s.key_enc,
    secureStorage: safeStorage.isEncryptionAvailable()
  };
}

function save(app, safeStorage, { enabled, model, key, removeKey }) {
  const s = readSettings(app);
  if (typeof enabled === "boolean") s.enabled = enabled;
  if (model && MODELS[model]) s.model = model;
  if (removeKey) { delete s.key_enc; sessionKey = null; }
  if (key) {
    const k = String(key).trim();
    if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) {
      return { ok: false, error: "That does not look like an Anthropic API key. It should start with sk-ant-." };
    }
    if (safeStorage.isEncryptionAvailable()) {
      s.key_enc = safeStorage.encryptString(k).toString("base64");
      sessionKey = null;
    } else {
      delete s.key_enc;
      sessionKey = k;
    }
  }
  writeSettings(app, s);
  return { ok: true, status: status(app, safeStorage) };
}

// Keep only what Claude needs. No file paths, no library, nothing else.
function payloadText(ctx, question) {
  const lines = [];
  lines.push(`Carrier class: ${ctx.classLabel}`);
  if (ctx.method) lines.push(`Method of preparation: ${ctx.method}`);
  lines.push("", "Recipe:");
  (ctx.components || []).forEach(c => {
    if (c.name) lines.push(`  ${c.label || c.role}: ${c.name}, ${c.amount} ${c.unit}`);
  });
  Object.entries(ctx.process || {}).forEach(([k, v]) => {
    if (v !== null && v !== "" && v !== undefined) lines.push(`  ${k}: ${v}`);
  });
  if (ctx.drug) lines.push(`  drug chemistry: logP ${ctx.drug.alogp}, MW ${ctx.drug.mw}`);
  lines.push("", `NanoCheck verdict: ${ctx.verdict}`, "", "Parameters:");
  (ctx.results || []).forEach(r => {
    const band = r.p5 != null && r.p95 != null ? `published band ${r.p5} to ${r.p95}` : "no published band";
    lines.push(`  ${r.label}: ${r.value ?? "not available"} ${r.unit || ""} -> ${r.flag} (${band}; tier ${r.tier}; ${r.n_papers ?? "?"} papers)`);
  });
  if ((ctx.rules || []).length) {
    lines.push("", "Composition rules triggered:");
    ctx.rules.forEach(r => lines.push(`  ${r.flag}: ${r.message}`));
  }
  if ((ctx.steps || []).length) {
    lines.push("", "NanoCheck's suggested changes:");
    ctx.steps.forEach((s, i) => lines.push(`  ${i + 1}. ${s.label}${s.name ? " (" + s.name + ")" : ""}: ${s.from} to ${s.to}`));
  }
  lines.push("", question && question.trim()
    ? `The user asks: ${question.trim().slice(0, 1000)}`
    : "Explain this result and what to try first.");
  return lines.join("\n");
}

async function ask(app, safeStorage, ctx, question, fetchImpl = fetch) {
  const s = status(app, safeStorage);
  if (!s.enabled) return { ok: false, error: "Ask Claude is turned off. Turn it on in Settings." };
  const key = getKey(app, safeStorage);
  if (!key) return { ok: false, error: "Add your Anthropic API key in Settings first." };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetchImpl(API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: s.model,
        max_tokens: 900,
        system: SYSTEM,
        messages: [{ role: "user", content: payloadText(ctx, question) }]
      })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body && body.error && body.error.message;
      if (res.status === 401) return { ok: false, error: "Anthropic rejected the API key. Check it in Settings." };
      if (res.status === 429) return { ok: false, error: "Too many requests or no credit left on the key. Try again shortly." };
      return { ok: false, error: `Claude could not answer (${res.status}${msg ? ": " + msg : ""}).` };
    }
    const text = (body.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim();
    return text ? { ok: true, text, model: body.model || s.model } : { ok: false, error: "Claude returned an empty answer." };
  } catch (e) {
    if (e && e.name === "AbortError") return { ok: false, error: "Claude took too long to answer. Try again." };
    return { ok: false, error: "Could not reach Anthropic. Check the internet connection. The rest of NanoCheck works offline." };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { status, save, ask, payloadText, SYSTEM, MODELS, DEFAULT_MODEL, API_URL };
