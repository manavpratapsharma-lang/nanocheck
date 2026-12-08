// Project files (.nanocheck). A project is one recipe plus notes, saved so a
// lab can reopen it later. Unpublished formulations are often confidential, so
// a project can optionally be locked with a password.
//
// Locked files use AES-256-GCM. The key comes from the password through scrypt
// with a random salt, so the same password never gives the same key twice, and
// GCM's tag means a wrong password or a tampered file is detected, never
// silently decoded into garbage. Nothing about the password is stored.

const crypto = require("crypto");

const FORMAT = "nanocheck-project/1";
const KDF = { name: "scrypt", N: 2 ** 17, r: 8, p: 1, keylen: 32 };
const MAXMEM = 256 * 1024 * 1024;

class WrongPassword extends Error {
  constructor() { super("That password does not open this project."); this.code = "WRONG_PASSWORD"; }
}
class BadFile extends Error {
  constructor(why) { super(why); this.code = "BAD_FILE"; }
}

function deriveKey(password, salt, kdf = KDF) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password).normalize("NFC"), salt, kdf.keylen,
      { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: MAXMEM },
      (err, key) => (err ? reject(err) : resolve(key)));
  });
}

async function seal(project, password) {
  if (!password) return JSON.stringify({ format: FORMAT, encrypted: false, project }, null, 1);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = await deriveKey(password, salt);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  // The header is bound to the ciphertext, so editing the KDF settings in the
  // file is caught as tampering.
  const header = { format: FORMAT, encrypted: true, cipher: "aes-256-gcm", kdf: { ...KDF } };
  cipher.setAAD(Buffer.from(JSON.stringify(header)));
  const data = Buffer.concat([cipher.update(JSON.stringify(project), "utf8"), cipher.final()]);
  return JSON.stringify({
    ...header,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64")
  }, null, 1);
}

function inspect(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { throw new BadFile("This file is not a NanoCheck project."); }
  if (!doc || doc.format !== FORMAT) throw new BadFile("This file is not a NanoCheck project, or it was made by a newer version.");
  return doc;
}

function isLocked(text) { return !!inspect(text).encrypted; }

async function open(text, password) {
  const doc = inspect(text);
  if (!doc.encrypted) {
    if (!doc.project || typeof doc.project !== "object") throw new BadFile("The project inside this file is missing.");
    return doc.project;
  }
  if (!password) throw new WrongPassword();
  const kdf = doc.kdf || {};
  if (doc.cipher !== "aes-256-gcm" || kdf.name !== "scrypt" ||
      ![kdf.N, kdf.r, kdf.p, kdf.keylen].every(Number.isInteger) ||
      kdf.N > 2 ** 20 || kdf.keylen !== 32) {
    throw new BadFile("This project uses encryption settings NanoCheck does not recognise.");
  }
  const header = { format: doc.format, encrypted: true, cipher: doc.cipher, kdf };
  const key = await deriveKey(password, Buffer.from(doc.salt, "base64"), kdf);
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(doc.iv, "base64"));
    d.setAAD(Buffer.from(JSON.stringify(header)));
    d.setAuthTag(Buffer.from(doc.tag, "base64"));
    const plain = Buffer.concat([d.update(Buffer.from(doc.data, "base64")), d.final()]);
    return JSON.parse(plain.toString("utf8"));
  } catch {
    // GCM cannot tell a wrong password from a damaged file. A wrong password is
    // far more likely, so say that.
    throw new WrongPassword();
  }
}

module.exports = { seal, open, isLocked, WrongPassword, BadFile, FORMAT };
