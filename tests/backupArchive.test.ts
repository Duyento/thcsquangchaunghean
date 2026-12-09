import { test } from "node:test";
import * as assert from "node:assert/strict";
import {
  saveBackupToArchive,
  verifyArchivedBackup,
  type BackupArchive,
  type BackupArchiveRecord,
} from "../src/services/backupArchive";

class FixtureArchive implements BackupArchive {
  constructor(private readonly records = new Map<string, BackupArchiveRecord>()) {}

  async get(id: string): Promise<BackupArchiveRecord | undefined> {
    return this.records.get(id);
  }

  async getAll(): Promise<BackupArchiveRecord[]> {
    return [...this.records.values()];
  }

  async add(record: BackupArchiveRecord): Promise<void> {
    if (this.records.has(record.id)) throw new Error("duplicate ID");
    this.records.set(record.id, record);
  }
}

test("archive stores multiple uniquely identified backups and verifies metadata", async () => {
  const archive = new FixtureArchive();
  const first = await saveBackupToArchive(
    '{"schemaVersion":2,"fixture":"first"}',
    2,
    archive,
    "fixture-backup-a",
    "2026-11-13T00:00:00.000Z"
  );
  const second = await saveBackupToArchive(
    '{"schemaVersion":2,"fixture":"second"}',
    2,
    archive,
    "fixture-backup-b",
    "2026-11-13T00:01:00.000Z"
  );

  assert.notEqual(first.id, second.id);
  assert.equal(first.timestamp, "2026-11-13T00:00:00.000Z");
  assert.equal(first.schemaVersion, 2);
  assert.match(first.checksum, /^[a-f\d]{64}$/);
  assert.equal((await archive.getAll()).length, 2);
  await verifyArchivedBackup(first);
});

test("archive refuses duplicate IDs without replacing the existing backup", async () => {
  const archive = new FixtureArchive();
  const original = await saveBackupToArchive("original", 2, archive, "fixed-id");
  await assert.rejects(saveBackupToArchive("replacement", 2, archive, "fixed-id"), /đã tồn tại/i);
  assert.deepEqual(await archive.get("fixed-id"), original);
});

test("archive records remain available after recreating the store and can be restored", async () => {
  const persistedRecords = new Map<string, BackupArchiveRecord>();
  const beforeReload = new FixtureArchive(persistedRecords);
  const backupContent = '{"encrypted":"fixture-payload"}';
  const saved = await saveBackupToArchive(backupContent, 2, beforeReload, "reload-fixture");

  const afterReload = new FixtureArchive(persistedRecords);
  const restored = await afterReload.get(saved.id);
  assert.ok(restored);
  await verifyArchivedBackup(restored);
  assert.equal(restored.content, backupContent);
});

test("archive checksum detects changed stored content", async () => {
  const archive = new FixtureArchive();
  const saved = await saveBackupToArchive("original", 2, archive, "checksum-fixture");
  await assert.rejects(verifyArchivedBackup({ ...saved, content: "changed" }), /checksum/i);
});
