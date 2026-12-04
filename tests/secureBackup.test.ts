import { test } from "node:test";
import * as assert from "node:assert/strict";
import {
  createBackupFilename,
  decryptBackupPayload,
  encryptBackupPayload,
  SECURE_BACKUP_FORMAT,
} from "../src/services/secureBackup";
import { assertStorageWriteLockClear, STORAGE_WRITE_LOCK_KEY } from "../src/services/storageWriteLock";

const PASSWORD = "fixture-only-backup-password";
const FIXTURE = {
  schemaVersion: 2,
  students: [{ id: "fixture-student", fullName: "Fixture Student" }],
};

test("encrypted backup round-trips fixtures without exposing plaintext", async () => {
  const encoded = await encryptBackupPayload(FIXTURE, PASSWORD);
  assert.equal(encoded.includes("Fixture Student"), false);
  assert.equal(encoded.includes("fixture-student"), false);
  assert.equal((JSON.parse(encoded) as { format: string }).format, SECURE_BACKUP_FORMAT);
  assert.deepEqual(await decryptBackupPayload(encoded, PASSWORD), FIXTURE);
});

test("backup checksum rejects a changed file before decrypting", async () => {
  const envelope = JSON.parse(await encryptBackupPayload(FIXTURE, PASSWORD)) as {
    ciphertext: string;
    checksum: string;
  };
  envelope.ciphertext = `${envelope.ciphertext.slice(0, -4)}AAAA`;
  await assert.rejects(
    decryptBackupPayload(JSON.stringify(envelope), PASSWORD),
    /checksum/i
  );
});

test("backup rejects a wrong password and unsupported envelope schema", async () => {
  const encoded = await encryptBackupPayload(FIXTURE, PASSWORD);
  await assert.rejects(
    decryptBackupPayload(encoded, "incorrect fixture password"),
    /xác thực hoặc giải mã/i
  );
  const envelope = JSON.parse(encoded) as { envelopeVersion: number };
  envelope.envelopeVersion = 99;
  await assert.rejects(
    decryptBackupPayload(JSON.stringify(envelope), PASSWORD),
    /schema|không được hỗ trợ/i
  );
});

test("backup filenames remain unique and never use a fixed destination", () => {
  const date = new Date("2026-11-13T00:00:00.000Z");
  assert.notEqual(createBackupFilename(date, "fixture-a"), createBackupFilename(date, "fixture-b"));
});

test("backup requires a strong passphrase", async () => {
  await assert.rejects(encryptBackupPayload(FIXTURE, "short"), /ít nhất 12 ký tự/i);
  await assert.rejects(
    decryptBackupPayload("{not json", PASSWORD),
    /JSON hợp lệ/i
  );
});

test("the shared exclusive-write marker blocks fixture writers", () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const values = new Map([[STORAGE_WRITE_LOCK_KEY, "fixture-owner"]]);
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      document: {},
      localStorage: { getItem: (key: string) => values.get(key) ?? null },
    },
  });
  try {
    assert.throws(assertStorageWriteLockClear, /tab khác/i);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
