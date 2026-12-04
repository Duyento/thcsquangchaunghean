import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as assert from "node:assert/strict";
import {
  ALLOWED_LOCAL_STORAGE_KEYS,
  captureReadOnlyLocalStorageSnapshot,
  createSnapshotFilename,
  getSnapshotLogCountDelta,
  inspectBackupBytes,
  inspectLocalStorage,
  SAFE_SNAPSHOT_FORMAT,
  type MigrationDataGroup,
} from "../src/services/migrationPreview";

const hash = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

function validRecords(): Record<MigrationDataGroup, unknown[]> {
  return {
    classes: [{
      id: "class-a",
      schoolId: "school-a",
      gradeId: "grade-6",
      gradeLevel: 6,
      name: "6A",
      academicYear: "2025-2026",
      status: "active",
      homeroomTeacherId: "teacher-a",
      accessCode: "PRIVATE-CLASS-CODE",
    }],
    logs: [{
      id: "log-a",
      schoolId: "school-a",
      timestamp: "2026-01-01T00:00:00.000Z",
      actorId: "admin-a",
      actorRole: "admin",
      action: "UPDATE",
      entity: "student",
      details: "PRIVATE-LOG-DETAIL",
    }],
    students: [{
      id: "student-a",
      schoolId: "school-a",
      studentCode: "PRIVATE-STUDENT-CODE",
      fullName: "PRIVATE-STUDENT-NAME",
      gradeLevel: 6,
      classId: "class-a",
      academicYear: "2025-2026",
      status: "studying",
      parentPhone: "PRIVATE-PARENT-PHONE",
    }],
    teachers: [{
      id: "teacher-a",
      schoolId: "school-a",
      fullName: "PRIVATE-TEACHER-NAME",
      email: "PRIVATE-TEACHER-EMAIL",
      status: "active",
      homeroomClassId: "class-a",
    }],
    users: [{
      id: "user-a",
      schoolId: "school-a",
      email: "PRIVATE-USER-EMAIL",
      fullName: "PRIVATE-USER-NAME",
      role: "admin",
      status: "active",
      permissions: [],
      passwordHash: "PRIVATE-PASSWORD-HASH",
      salt: "PRIVATE-SALT",
      authUid: "PRIVATE-AUTH-UID",
      token: "PRIVATE-TOKEN",
      accessToken: "PRIVATE-ACCESS-TOKEN",
      refreshToken: "PRIVATE-REFRESH-TOKEN",
      credential: "PRIVATE-CREDENTIAL",
    }],
    quizRecords: [{
      id: "res-seed-01",
      studentId: "student-a",
      studentCode: "PRIVATE-RESULT-CODE",
      fullName: "PRIVATE-RESULT-NAME",
      classId: "class-a",
      className: "6A",
      gradeLevel: 6,
      totalQuestions: 30,
      correctCount: 27,
      scorePercentage: 90,
      completedAt: "2026-01-01T00:00:00.000Z",
    }],
  };
}

function appBackup(records = validRecords()): Uint8Array {
  const bytes = new TextEncoder().encode(JSON.stringify({
    schemaVersion: 1,
    classes: records.classes,
    logs: records.logs,
    students: records.students,
    teachers: records.teachers,
    studentRecords: { quizRecords: records.quizRecords },
    users: records.users,
  }));
  return bytes;
}

function storageFor(records = validRecords()) {
  const values = new Map<string, string>([
    ["thcs_quang_chau_admin_classes", JSON.stringify(records.classes)],
    ["thcs_quang_chau_admin_logs", JSON.stringify(records.logs)],
    ["thcs_quang_chau_admin_students", JSON.stringify(records.students)],
    ["thcs_quang_chau_admin_teachers", JSON.stringify(records.teachers)],
    ["thcs_quang_chau_admin_users", JSON.stringify(records.users)],
    ["thcs_quang_chau_student_quiz_records", JSON.stringify(records.quizRecords)],
    ["khtn_hoc_tap_so_private", "DO-NOT-READ"],
    ["thcs_quang_chau_admin_session", "DO-NOT-READ-SESSION"],
  ]);
  const reads: string[] = [];
  let writes = 0;
  const storage = {
    getItem(key: string) {
      reads.push(key);
      return values.get(key) ?? null;
    },
    setItem() {
      writes += 1;
    },
    removeItem() {
      writes += 1;
    },
    clear() {
      writes += 1;
    },
  };
  return { storage, values, reads, get writes() { return writes; } };
}

test("backup preview hashes bytes without changing its input", async () => {
  const bytes = appBackup();
  const original = Uint8Array.from(bytes);
  const result = await inspectBackupBytes(bytes, hash(bytes));

  assert.deepEqual(bytes, original);
  assert.equal(result.checksum.status, "matched");
  assert.equal(result.canConfirmInventory, true);
  assert.equal(result.totalRecords, 6);
  const serializedReport = JSON.stringify(result);
  for (const secret of [
    "PRIVATE-PASSWORD-HASH",
    "PRIVATE-SALT",
    "PRIVATE-AUTH-UID",
    "PRIVATE-TOKEN",
    "PRIVATE-ACCESS-TOKEN",
    "PRIVATE-REFRESH-TOKEN",
    "PRIVATE-CREDENTIAL",
  ]) {
    assert.equal(serializedReport.includes(secret), false);
  }
});

test("LocalStorage preview reads only the six allowlisted keys and never writes", async () => {
  const fixture = storageFor();
  const before = new Map(fixture.values);
  const result = await inspectLocalStorage(fixture.storage);

  assert.deepEqual(fixture.reads, [...ALLOWED_LOCAL_STORAGE_KEYS]);
  assert.equal(fixture.writes, 0);
  assert.deepEqual(fixture.values, before);
  assert.equal(result.checksum.status, "baseline_missing");
  assert.equal(result.canConfirmInventory, false);
  assert.equal(result.totalRecords, 6);

  const verified = await inspectLocalStorage(fixture.storage, result.checksum.actual ?? undefined);
  assert.equal(verified.checksum.status, "matched");
  assert.equal(verified.canConfirmInventory, true);
  assert.equal(fixture.writes, 0);
});

test("service has no Firestore, seed, or mutating service dependency", () => {
  const source = readFileSync(new URL("../src/services/migrationPreview.ts", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../src/components/admin/MigrationPreviewPanel.tsx", import.meta.url), "utf8");

  for (const text of [source, panel]) {
    assert.doesNotMatch(text, /firebase\/firestore|firebase-admin/i);
    assert.doesNotMatch(text, /from ["'][^"']*(adminService|studentService)["']/);
    assert.doesNotMatch(text, /\b(setDoc|updateDoc|deleteDoc|writeBatch|runTransaction)\s*\(/);
    assert.doesNotMatch(text, /\b(ensureDefaultQuizRecords|seedSuperAdmin)\s*\(/);
    assert.doesNotMatch(text, /\b(exportBackup|restoreBackup)\s*\(/);
    assert.doesNotMatch(text, /\b(setItem|removeItem|clear)\s*\(/);
  }
  assert.match(panel, /await captureReadOnlyLocalStorageSnapshot\s*\(/);
  assert.match(panel, /JSON\.stringify\(capture\.snapshot/);
  assert.match(panel, /capture\.summary\.readStatus === "invalid"/);
});

test("duplicate IDs, duplicate student codes, missing fields, and orphan links are reported", async () => {
  const records = validRecords();
  records.students.push({
    ...(records.students[0] as Record<string, unknown>),
    id: "student-b",
  });
  records.students.push({
    ...(records.students[0] as Record<string, unknown>),
  });
  records.students.push({
    id: "student-orphan",
    schoolId: "school-a",
    studentCode: "ORPHAN-CODE",
    fullName: "PRIVATE-ORPHAN-NAME",
    gradeLevel: 6,
    classId: "missing-class",
    academicYear: "2025-2026",
    status: "studying",
  });
  records.classes.push({
    id: "class-orphan",
    schoolId: "school-a",
    gradeId: "grade-6",
    gradeLevel: 6,
    name: "6B",
    academicYear: "2025-2026",
    status: "active",
    homeroomTeacherId: "missing-teacher",
  });
  records.quizRecords.push({
    id: "result-orphan",
    studentId: "missing-student",
    studentCode: "UNKNOWN-CODE",
    fullName: "PRIVATE-ORPHAN-RESULT",
    classId: "class-a",
    className: "6A",
    gradeLevel: 6,
    totalQuestions: 30,
    correctCount: 20,
    scorePercentage: 67,
    completedAt: "2026-01-02T00:00:00.000Z",
  });
  records.logs.push({ id: "log-missing-fields" });

  const bytes = appBackup(records);
  const result = await inspectBackupBytes(bytes, hash(bytes));
  const studentGroup = result.groups.find((group) => group.group === "students");
  const classGroup = result.groups.find((group) => group.group === "classes");
  const logGroup = result.groups.find((group) => group.group === "logs");
  const quizGroup = result.groups.find((group) => group.group === "quizRecords");

  assert.ok(studentGroup && studentGroup.duplicate >= 2 && studentGroup.orphaned >= 1);
  assert.ok(classGroup && classGroup.orphaned >= 1);
  assert.ok(logGroup && logGroup.missingFields >= 1);
  assert.ok(quizGroup && quizGroup.orphaned >= 1);
});

test("only source-declared seed results are DEMO; unsupported provenance remains UNKNOWN", async () => {
  const records = validRecords();
  records.quizRecords.push({
    ...(records.quizRecords[0] as Record<string, unknown>),
    id: "result-unknown",
    source: "verified",
    provenance: "claimed-by-input",
  });
  const bytes = appBackup(records);
  const result = await inspectBackupBytes(bytes, hash(bytes));
  const quizGroup = result.groups.find((group) => group.group === "quizRecords");

  assert.ok(quizGroup);
  assert.equal(quizGroup.demo, 1);
  assert.equal(quizGroup.unknown, 1);
  assert.equal(quizGroup.verified, 0);
  assert.equal(quizGroup.migrationEligible, 0);
});

test("report excludes personal values, credentials, access codes, and session data", async () => {
  const fixture = storageFor();
  const result = await inspectLocalStorage(fixture.storage);
  const serialized = JSON.stringify(result);

  for (const secret of [
    "PRIVATE-STUDENT-NAME",
    "PRIVATE-STUDENT-CODE",
    "PRIVATE-RESULT-CODE",
    "PRIVATE-TEACHER-EMAIL",
    "PRIVATE-PARENT-PHONE",
    "PRIVATE-PASSWORD-HASH",
    "PRIVATE-SALT",
    "PRIVATE-CLASS-CODE",
    "DO-NOT-READ-SESSION",
    "DO-NOT-READ",
  ]) {
    assert.equal(serialized.includes(secret), false);
  }
  assert.equal(result.groups.find((group) => group.group === "users")?.notMigratable, 1);
  assert.equal(result.groups.find((group) => group.group === "classes")?.protectedValuesExcluded, 1);
  assert.equal(result.groups.find((group) => group.group === "users")?.protectedValuesExcluded, 2);
});

test("wrong checksum blocks analysis and invalid schema refuses confirmation", async () => {
  const validBytes = appBackup();
  const mismatch = await inspectBackupBytes(validBytes, "0".repeat(64));
  assert.equal(mismatch.checksum.status, "mismatch");
  assert.equal(mismatch.canConfirmInventory, false);
  assert.equal(mismatch.totalRecords, 0);

  const invalidBytes = new TextEncoder().encode(JSON.stringify({ schemaVersion: 99 }));
  const invalid = await inspectBackupBytes(invalidBytes, hash(invalidBytes));
  assert.equal(invalid.checksum.status, "matched");
  assert.equal(invalid.structureValid, false);
  assert.equal(invalid.canConfirmInventory, false);
  assert.ok(invalid.issues.some((issue) => issue.code === "invalid_structure"));

  const invalidJson = new TextEncoder().encode("{not-json");
  const invalidJsonReport = await inspectBackupBytes(invalidJson, hash(invalidJson));
  assert.equal(invalidJsonReport.structureValid, false);
  assert.equal(invalidJsonReport.canConfirmInventory, false);
  assert.ok(invalidJsonReport.issues.some((issue) => issue.code === "invalid_json"));
});

test("raw backup envelope honors the allowlist and excludes unknown project keys", async () => {
  const records = validRecords();
  const entries = ALLOWED_LOCAL_STORAGE_KEYS.map((key) => {
    const group = Object.entries({
      classes: records.classes,
      logs: records.logs,
      students: records.students,
      teachers: records.teachers,
      users: records.users,
      quizRecords: records.quizRecords,
    }).find(([groupName]) => ({
      classes: "thcs_quang_chau_admin_classes",
      logs: "thcs_quang_chau_admin_logs",
      students: "thcs_quang_chau_admin_students",
      teachers: "thcs_quang_chau_admin_teachers",
      users: "thcs_quang_chau_admin_users",
      quizRecords: "thcs_quang_chau_student_quiz_records",
    } as Record<string, string>)[groupName] === key)?.[1];
    return { key, rawValue: JSON.stringify(group) };
  });
  const bytes = new TextEncoder().encode(JSON.stringify({
    schemaVersion: null,
    sha256: "ignored-untrusted-embedded-value",
    payload: {
      format: "BDG_LOCALSTORAGE_RAW_BACKUP_V1",
      keyCount: entries.length + 1,
      entries: [
        ...entries,
        { key: "khtn_hoc_tap_so_private", rawValue: "PRIVATE-OTHER-PROJECT-DATA" },
      ],
    },
  }));
  const result = await inspectBackupBytes(bytes, hash(bytes));

  assert.equal(result.structureValid, true);
  assert.equal(result.totalRecords, 6);
  assert.equal(JSON.stringify(result).includes("PRIVATE-OTHER-PROJECT-DATA"), false);
});

test("safe snapshot contains only counts, salted ID fingerprints, and mapping status", async () => {
  const fixture = storageFor();
  const rawLogs = " \n[]\t";
  fixture.values.set("thcs_quang_chau_admin_logs", rawLogs);
  const originalValues = new Map(fixture.values);
  const capturedAt = "2026-11-11T15:23:56.875Z";
  const result = await captureReadOnlyLocalStorageSnapshot(
    fixture.storage,
    "http://localhost:3000",
    capturedAt
  );
  const logsEntry = result.snapshot.entries.find((entry) => entry.key === "thcs_quang_chau_admin_logs");
  const usersEntry = result.snapshot.entries.find((entry) => entry.key === "thcs_quang_chau_admin_users");
  const serializedSnapshot = JSON.stringify(result.snapshot);

  assert.deepEqual(fixture.reads, [...ALLOWED_LOCAL_STORAGE_KEYS]);
  assert.equal(fixture.writes, 0);
  assert.deepEqual(fixture.values, originalValues);
  assert.equal(result.snapshot.schemaVersion, 2);
  assert.equal(result.snapshot.format, SAFE_SNAPSHOT_FORMAT);
  assert.equal(result.snapshot.origin, "http://localhost:3000");
  assert.equal(result.snapshot.capturedAt, capturedAt);
  assert.equal(result.snapshot.keyCount, 6);
  assert.equal(result.snapshot.entries.length, 6);
  assert.equal(logsEntry?.recordCount, 0);
  assert.equal("rawValue" in (logsEntry ?? {}), false);
  assert.equal(usersEntry?.recordCount, 1);
  assert.equal(usersEntry?.idFingerprints.length, 1);
  assert.match(usersEntry?.idFingerprints[0] ?? "", /^[a-f0-9]{20}$/);
  assert.equal(usersEntry?.mappingStatus, "not_checked");
  assert.deepEqual(usersEntry?.accountStatusCounts, {
    active: 1,
    locked: 0,
    pending: 0,
    unknown: 0,
  });
  assert.equal("rawValue" in (usersEntry ?? {}), false);
  for (const entry of result.snapshot.entries) {
    assert.equal("rawValue" in entry, false);
  }
  assert.equal(serializedSnapshot.includes("user-a"), false);
  for (const secret of [
    "PRIVATE-STUDENT-NAME",
    "PRIVATE-STUDENT-CODE",
    "PRIVATE-RESULT-CODE",
    "PRIVATE-TEACHER-EMAIL",
    "PRIVATE-PARENT-PHONE",
    "PRIVATE-PASSWORD-HASH",
    "PRIVATE-SALT",
    "PRIVATE-AUTH-UID",
    "PRIVATE-TOKEN",
    "PRIVATE-ACCESS-TOKEN",
    "PRIVATE-REFRESH-TOKEN",
    "PRIVATE-CREDENTIAL",
    "PRIVATE-CLASS-CODE",
    "PRIVATE-LOG-DETAIL",
  ]) {
    assert.equal(serializedSnapshot.includes(secret), false);
  }
  for (const field of ["rawValue", "passwordHash", "salt", "authUid", "token", "accessToken", "refreshToken", "credential"]) {
    assert.equal(serializedSnapshot.includes(`"${field}"`), false);
  }
  assert.equal("sha256" in result.snapshot, false);
  assert.equal(result.summary.readStatus, "complete");
  assert.equal(result.summary.totalRecords, 5);
  assert.equal(result.summary.groups.find((group) => group.group === "logs")?.recordCount, 0);
  assert.doesNotMatch(JSON.stringify(result.summary), /PRIVATE-|DO-NOT-READ/);
});

test("snapshot reports missing and invalid keys without retaining raw values", async () => {
  const fixture = storageFor();
  const invalidRaw = "{not-an-array";
  fixture.values.delete("thcs_quang_chau_admin_teachers");
  fixture.values.set("thcs_quang_chau_admin_logs", invalidRaw);

  const result = await captureReadOnlyLocalStorageSnapshot(
    fixture.storage,
    "http://localhost:3000",
    "2026-11-11T15:23:56.875Z"
  );

  assert.equal(result.summary.readStatus, "invalid");
  assert.equal(result.summary.totalRecords, null);
  assert.equal(result.summary.groups.find((group) => group.group === "teachers")?.status, "missing");
  assert.equal(result.summary.groups.find((group) => group.group === "logs")?.status, "invalid");
  const serializedSnapshot = JSON.stringify(result.snapshot);
  assert.equal(serializedSnapshot.includes(invalidRaw), false);
  assert.equal(serializedSnapshot.includes("rawValue"), false);
  assert.equal("rawValue" in (result.snapshot.entries.find((entry) =>
    entry.key === "thcs_quang_chau_admin_logs") ?? {}), false);
});

test("snapshot creation rejects storage access failures without returning an export", async () => {
  const storage = {
    getItem(key: string) {
      if (key === "thcs_quang_chau_admin_users") throw new Error("storage access denied");
      return "[]";
    },
  };

  await assert.rejects(
    captureReadOnlyLocalStorageSnapshot(storage, "http://localhost:3000"),
    /storage access denied/
  );
});

test("snapshot filenames are timestamped, unique, and distinct from the original backup name", () => {
  const capturedAt = "2026-11-11T15:23:56.875Z";
  const first = createSnapshotFilename(capturedAt, "a1b2c3d4");
  const second = createSnapshotFilename(capturedAt, "e5f6a7b8");

  assert.notEqual(first, second);
  assert.match(first, /^BDG_LocalStorage_ReadOnly_Snapshot_20261111T152356875Z_a1b2c3d4\.json$/);
  assert.notEqual(first, "BDG_LocalStorage_Raw_Backup.json");
});

test("safe snapshot preserves count comparison but cannot be treated as a migration backup", async () => {
  const fixture = storageFor();
  fixture.values.set("thcs_quang_chau_admin_logs", JSON.stringify([
    ...(validRecords().logs),
    { id: "log-b", schoolId: "school-a", timestamp: "2026-01-02T00:00:00.000Z", actorId: "admin-a", actorRole: "admin", action: "UPDATE", entity: "student", details: "" },
  ]));
  const captured = await captureReadOnlyLocalStorageSnapshot(
    fixture.storage,
    "http://localhost:3000",
    "2026-11-11T15:23:56.875Z"
  );
  const baselineRecords = validRecords();
  const oldBytes = appBackup(baselineRecords);
  const baseline = await inspectBackupBytes(oldBytes, hash(oldBytes));
  const newSnapshotBytes = new TextEncoder().encode(JSON.stringify(captured.snapshot));
  const newSnapshotReport = await inspectBackupBytes(newSnapshotBytes, hash(newSnapshotBytes));

  assert.equal(newSnapshotReport.structureValid, false);
  assert.equal(newSnapshotReport.canConfirmInventory, false);
  assert.ok(newSnapshotReport.issues.some((issue) =>
    issue.message.includes("đã khử dữ liệu") && issue.message.includes("không thể dùng để migration")));
  assert.equal(getSnapshotLogCountDelta(captured.summary, baseline), 1);
  assert.equal(getSnapshotLogCountDelta(captured.summary, null), null);
  assert.equal(fixture.writes, 0);
});
