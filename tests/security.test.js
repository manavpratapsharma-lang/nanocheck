import { describe, it, expect, beforeEach } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
const require = createRequire(import.meta.url);

const pc = require("../app/project-crypto.js");
const claude = require("../app/claude.js");

const project = { class_id: "spanlastic", recipe: { components: [{ role: "drug", name: "Isradipine", amount: 10, unit: "mg" }], process: { aqueous_ml: 10 } } };

describe("project files", () => {
  it("round-trips an unlocked project", async () => {
    const text = await pc.seal(project, null);
    expect(pc.isLocked(text)).toBe(false);
    expect(await pc.open(text, null)).toEqual(project);
  });

  it("round-trips a locked project with the right password", async () => {
    const text = await pc.seal(project, "correct horse battery");
    expect(pc.isLocked(text)).toBe(true);
    expect(text).not.toContain("Isradipine");
    expect(await pc.open(text, "correct horse battery")).toEqual(project);
  });

  it("refuses a wrong password with a clear error", async () => {
    const text = await pc.seal(project, "correct horse battery");
    await expect(pc.open(text, "wrong password")).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
    await expect(pc.open(text, null)).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
  });

  it("detects a tampered file instead of decoding garbage", async () => {
    const doc = JSON.parse(await pc.seal(project, "correct horse battery"));
    const data = Buffer.from(doc.data, "base64"); data[0] ^= 1;
    doc.data = data.toString("base64");
    await expect(pc.open(JSON.stringify(doc), "correct horse battery")).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
  });

  it("detects edited key settings", async () => {
    const doc = JSON.parse(await pc.seal(project, "correct horse battery"));
    doc.kdf.N = 2 ** 14;
    await expect(pc.open(JSON.stringify(doc), "correct horse battery")).rejects.toBeTruthy();
  });

  it("refuses absurd key settings rather than hanging", async () => {
    const doc = JSON.parse(await pc.seal(project, "correct horse battery"));
    doc.kdf.N = 2 ** 30;
    await expect(pc.open(JSON.stringify(doc), "x")).rejects.toMatchObject({ code: "BAD_FILE" });
  });

  it("two saves with the same password give different files", async () => {
    const a = JSON.parse(await pc.seal(project, "same password"));
    const b = JSON.parse(await pc.seal(project, "same password"));
    expect(a.salt).not.toBe(b.salt);
    expect(a.data).not.toBe(b.data);
  });

  it("rejects a file that is not a project", () => {
    expect(() => pc.isLocked("not json")).toThrow(/not a NanoCheck project/);
    expect(() => pc.isLocked(JSON.stringify({ format: "other" }))).toThrow();
  });
});

describe("Ask Claude", () => {
  let dir, app, safeStorage;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "nc-"));
    app = { getPath: () => dir };
    safeStorage = {
      isEncryptionAvailable: () => true,
      encryptString: s => Buffer.from("ENC:" + s),
      decryptString: b => b.toString().replace(/^ENC:/, "")
    };
  });

  const KEY = "sk-ant-api03-" + "a".repeat(40);
  const ctx = { classLabel: "Spanlastic", components: [{ role: "drug", label: "Drug", name: "Isradipine", amount: 10, unit: "mg" }],
    process: { aqueous_ml: 10 }, verdict: "FAIL",
    results: [{ label: "Edge activator", value: 96.4, unit: "% w/w", flag: "FAIL", tier: "validated", n_papers: 11, p5: 10, p95: 50 }],
    rules: [], steps: [] };

  it("is off by default and sends nothing", async () => {
    let called = false;
    const res = await claude.ask(app, safeStorage, ctx, "", () => { called = true; });
    expect(res.ok).toBe(false);
    expect(called).toBe(false);
    expect(claude.status(app, safeStorage).enabled).toBe(false);
  });

  it("never writes the key to disk in plain text", () => {
    claude.save(app, safeStorage, { enabled: true, key: KEY });
    const raw = fs.readFileSync(path.join(dir, "claude.json"), "utf8");
    expect(raw).not.toContain(KEY);
    expect(claude.status(app, safeStorage).hasKey).toBe(true);
  });

  it("keeps the key in memory only when the OS cannot encrypt it", () => {
    const weak = { ...safeStorage, isEncryptionAvailable: () => false };
    claude.save(app, weak, { enabled: true, key: KEY });
    const raw = fs.readFileSync(path.join(dir, "claude.json"), "utf8");
    expect(raw).not.toContain("sk-ant");
    expect(claude.status(app, weak).keyStoredSecurely).toBe(false);
    claude.save(app, weak, { removeKey: true });
  });

  it("rejects something that is not an API key", () => {
    expect(claude.save(app, safeStorage, { key: "hello" }).ok).toBe(false);
  });

  it("sends the recipe and verdict, and returns Claude's text", async () => {
    claude.save(app, safeStorage, { enabled: true, key: KEY, model: "claude-haiku-5-5" });
    let sent;
    const fake = async (url, init) => {
      sent = { url, init, body: JSON.parse(init.body) };
      return { ok: true, status: 200, json: async () => ({ model: "claude-haiku-5-5", content: [{ type: "text", text: "Too much edge activator." }] }) };
    };
    const res = await claude.ask(app, safeStorage, ctx, "why?", fake);
    expect(res).toMatchObject({ ok: true, text: "Too much edge activator." });
    expect(sent.url).toBe(claude.API_URL);
    expect(sent.init.headers["x-api-key"]).toBe(KEY);
    expect(sent.body.model).toBe("claude-haiku-5-5");
    expect(sent.body.messages[0].content).toContain("NanoCheck verdict: FAIL");
    expect(sent.body.messages[0].content).toContain("The user asks: why?");
    expect(sent.body.system).toMatch(/Never change them/);
  });

  it("turns API errors into plain messages", async () => {
    claude.save(app, safeStorage, { enabled: true, key: KEY });
    const r401 = await claude.ask(app, safeStorage, ctx, "", async () => ({ ok: false, status: 401, json: async () => ({}) }));
    expect(r401.error).toMatch(/rejected the API key/);
    const offline = await claude.ask(app, safeStorage, ctx, "", async () => { throw new TypeError("fetch failed"); });
    expect(offline.error).toMatch(/works offline/);
  });
});
