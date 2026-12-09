import { test } from "node:test";
import * as assert from "node:assert/strict";
import {
  ACADEMIC_YEAR_SYNC_JOURNAL_KEY,
  applyStorageStage,
  completeStorageStage,
  createStorageStage,
  listRecoverableStorageStages,
  recoverStorageStage,
  rollbackStorageStage,
  type StoragePort,
} from "../src/services/academicYearSync";
import { encryptBackupPayload } from "../src/services/secureBackup";

const STAGE_PASSWORD = "fixture-only-stage-password";

class MemoryStorage implements StoragePort {
  private readonly values = new Map<string, string>();
  failSetKey: string | null = null;

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (key === this.failSetKey) throw new Error("Simulated storage write failure");
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

test("staging applies and explicitly rolls back fixture data", async () => {
  const storage = new MemoryStorage();
  storage.setItem("grades", "[{\"year\":\"old\"}]");

  const stage = await createStorageStage(storage, [
    { key: "grades", value: "[{\"year\":\"new\"}]" },
    { key: "classes", value: "[]" },
  ], STAGE_PASSWORD);
  assert.equal(storage.getItem("grades"), "[{\"year\":\"old\"}]");
  assert.equal(storage.getItem("classes"), null);
  assert.ok(storage.getItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY));

  await applyStorageStage(storage, stage);
  assert.equal(storage.getItem("grades"), "[{\"year\":\"new\"}]");
  assert.equal(storage.getItem("classes"), "[]");

  await rollbackStorageStage(storage, stage);
  assert.equal(storage.getItem("grades"), "[{\"year\":\"old\"}]");
  assert.equal(storage.getItem("classes"), null);
  assert.equal(stage.status, "rolled_back");
});

test("staging refuses to overwrite a value changed after the snapshot", async () => {
  const storage = new MemoryStorage();
  storage.setItem("classes", "before");
  const stage = await createStorageStage(storage, [{ key: "classes", value: "after" }], STAGE_PASSWORD);
  storage.setItem("classes", "external-change");

  await assert.rejects(applyStorageStage(storage, stage), /thay đổi ngoài staging/i);
  assert.equal(storage.getItem("classes"), "external-change");
  assert.equal(stage.status, "stopped");
});

test("staging checks every key again before each write", async () => {
  class MidWriteStorage extends MemoryStorage {
    override setItem(key: string, value: string): void {
      super.setItem(key, value);
      if (key === "first") super.setItem("second", "external-change");
    }
  }
  const storage = new MidWriteStorage();
  storage.setItem("first", "before-first");
  storage.setItem("second", "before-second");
  const stage = await createStorageStage(storage, [
    { key: "first", value: "after-first" },
    { key: "second", value: "after-second" },
  ], STAGE_PASSWORD);

  await assert.rejects(applyStorageStage(storage, stage), /thay đổi ngoài staging/i);
  assert.equal(storage.getItem("first"), "after-first");
  assert.equal(storage.getItem("second"), "external-change");
  assert.equal(stage.status, "stopped");
});

test("staging refuses a journal changed by another writer", async () => {
  const storage = new MemoryStorage();
  storage.setItem("classes", "before");
  const stage = await createStorageStage(storage, [{ key: "classes", value: "after" }], STAGE_PASSWORD);
  const journalBefore = storage.getItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY);
  storage.setItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY, "externally-changed");

  await assert.rejects(applyStorageStage(storage, stage), /journal/i);
  assert.equal(storage.getItem("classes"), "before");
  assert.equal(storage.getItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY), "externally-changed");
  assert.notEqual(storage.getItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY), journalBefore);
});

test("rollback stops rather than overwriting data changed after apply", async () => {
  const storage = new MemoryStorage();
  storage.setItem("classes", "before");
  const stage = await createStorageStage(storage, [{ key: "classes", value: "after" }], STAGE_PASSWORD);
  await applyStorageStage(storage, stage);
  storage.setItem("classes", "external-change");

  await assert.rejects(rollbackStorageStage(storage, stage), /thay đổi ngoài staging/i);
  assert.equal(storage.getItem("classes"), "external-change");
  assert.equal(stage.status, "stopped");
});

test("completed staging preserves the journal and cannot be rolled back", async () => {
  const storage = new MemoryStorage();
  storage.setItem("classes", "before");
  const stage = await createStorageStage(storage, [{ key: "classes", value: "after" }], STAGE_PASSWORD);
  await applyStorageStage(storage, stage);
  await completeStorageStage(storage, stage);

  await assert.rejects(rollbackStorageStage(storage, stage), /đã áp dụng hoàn chỉnh/i);
  const journal = JSON.parse(storage.getItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY) ?? "[]") as Array<{ status: string }>;
  assert.equal(journal.length, 1);
  assert.equal(journal[0].status, "completed");
  assert.equal(storage.getItem("classes"), "after");
});

test("a failed fixture write leaves an explicit stopped journal without auto-rollback", async () => {
  const storage = new MemoryStorage();
  storage.setItem("classes", "before");
  const stage = await createStorageStage(storage, [{ key: "classes", value: "after" }], STAGE_PASSWORD);
  storage.failSetKey = "classes";

  await assert.rejects(applyStorageStage(storage, stage), /Simulated storage write failure/);
  assert.equal(storage.getItem("classes"), "before");
  assert.equal(stage.status, "stopped");
  assert.match(storage.getItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY) ?? "", /"status":"stopped"/);
});

test("encrypted staging survives reload and safely rolls back a stopped fixture", async () => {
  const storage = new MemoryStorage();
  storage.setItem("classes", "before-fixture");
  const stage = await createStorageStage(
    storage,
    [{ key: "classes", value: "after-fixture" }],
    STAGE_PASSWORD
  );
  assert.equal(listRecoverableStorageStages(storage)[0].stageId, stage.id);
  const journal = storage.getItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY) ?? "";
  assert.equal(journal.includes("before-fixture"), false);
  assert.equal(journal.includes("after-fixture"), false);

  storage.failSetKey = "classes";
  await assert.rejects(applyStorageStage(storage, stage), /Simulated storage write failure/);
  storage.failSetKey = null;

  const recovered = await recoverStorageStage(storage, stage.id, STAGE_PASSWORD);
  assert.equal(recovered.status, "stopped");
  await rollbackStorageStage(storage, recovered);
  assert.equal(storage.getItem("classes"), "before-fixture");
  assert.equal(recovered.status, "rolled_back");
});

test("staging cannot be recovered with a wrong password or changed journal schema", async () => {
  const storage = new MemoryStorage();
  const stage = await createStorageStage(
    storage,
    [{ key: "classes", value: "after" }],
    STAGE_PASSWORD
  );
  await assert.rejects(
    recoverStorageStage(storage, stage.id, "wrong fixture password"),
    /xác thực hoặc giải mã/i
  );

  const journal = JSON.parse(storage.getItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY) ?? "[]") as Array<Record<string, unknown>>;
  journal[0].schemaVersion = 99;
  storage.setItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY, JSON.stringify(journal));
  await assert.rejects(recoverStorageStage(storage, stage.id, STAGE_PASSWORD), /journal staging/i);
});

test("recovery after an interrupted write validates both possible values before rollback", async () => {
  const storage = new MemoryStorage();
  storage.setItem("classes", "before");
  const stage = await createStorageStage(
    storage,
    [{ key: "classes", value: "after" }],
    STAGE_PASSWORD
  );
  const records = JSON.parse(storage.getItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY) ?? "[]") as Array<{
    status: string;
    entries: Array<{ key: string; beforeFingerprint: string; afterFingerprint: string; status: string }>;
    encryptedState: string;
  }>;
  const record = records[0];
  record.status = "applying";
  record.entries[0].status = "writing";
  record.encryptedState = await encryptBackupPayload({
    stageId: stage.id,
    status: "applying",
    entries: [{
      key: "classes",
      beforeRaw: "before",
      afterRaw: "after",
      beforeFingerprint: record.entries[0].beforeFingerprint,
      afterFingerprint: record.entries[0].afterFingerprint,
      status: "writing",
    }],
  }, STAGE_PASSWORD);
  storage.setItem(ACADEMIC_YEAR_SYNC_JOURNAL_KEY, JSON.stringify(records));

  const recovered = await recoverStorageStage(storage, stage.id, STAGE_PASSWORD);
  assert.equal(recovered.status, "stopped");
  await rollbackStorageStage(storage, recovered);
  assert.equal(storage.getItem("classes"), "before");
});
