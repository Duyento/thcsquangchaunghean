import * as assert from "node:assert/strict";
import { test } from "node:test";
import { Timestamp } from "firebase/firestore";
import {
  FirestoreSchemaValidationError,
  PROJECT_SCHOOL,
  TARGET_ACADEMIC_YEAR_ID,
  type AcademicYearDocument,
  type ClassDocument,
  type GradeDocument,
  type SchoolDocument,
} from "../src/types/firestoreSchoolData";
import {
  normalizeStudentCode,
  parseStaffCreateInput,
  parseStudentCreateInput,
  parseStudentDocument,
} from "../src/types/firestoreRosterData";
import {
  createEnrollmentService,
  createStudentCodeHistoryService,
  createStudentService,
  createTeacherScopeService,
  createTeachingAssignmentService,
} from "../src/services/firestoreRosterDataService";
import {
  FirestoreRosterTransactionError,
  type FirestoreRosterTransaction,
  type FirestoreRosterTransactionStore,
} from "../src/services/firestoreRosterTransactionStore";
import type {
  FirestoreDocumentSnapshot,
} from "../src/services/firestoreSchoolDataService";

const now = Date.now();
const createdAt = Timestamp.fromMillis(now - 60_000);
const updatedAt = Timestamp.fromMillis(now - 30_000);
const startDate = Timestamp.fromMillis(now - 10_000);
const transferDate = Timestamp.fromMillis(now - 5_000);
const endDate = Timestamp.fromMillis(now + 60_000);
const actorUid = "test-admin-uid";
const yearId = TARGET_ACADEMIC_YEAR_ID;
const schoolId = PROJECT_SCHOOL.id;

function metadata() {
  return {
    createdAt,
    updatedAt,
    createdByUid: actorUid,
    updatedByUid: actorUid,
    schemaVersion: 1 as const,
  };
}

class FakeDocumentStore implements FirestoreRosterTransactionStore {
  private readonly documents = new Map<string, FirestoreDocumentSnapshot>();
  private transactionQueue: Promise<void> = Promise.resolve();
  private failNextTransactionWrite: number | null = null;

  seed(path: readonly string[], data: unknown): void {
    this.documents.set(path.join("/"), { documentId: path[path.length - 1], data });
  }

  async getDocument(path: readonly string[]): Promise<FirestoreDocumentSnapshot | null> {
    return this.documents.get(path.join("/")) ?? null;
  }

  async listDocuments(path: readonly string[]): Promise<FirestoreDocumentSnapshot[]> {
    const prefix = `${path.join("/")}/`;
    return [...this.documents.entries()]
      .filter(([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes("/"))
      .map(([, snapshot]) => snapshot);
  }

  async createDocument(path: readonly string[], fields: Record<string, unknown>): Promise<void> {
    const key = path.join("/");
    if (this.documents.has(key)) {
      throw Object.assign(new Error("Already exists"), { code: "already-exists" });
    }
    this.documents.set(key, {
      documentId: path[path.length - 1],
      data: { ...fields, createdAt, updatedAt },
    });
  }

  async updateDocument(path: readonly string[], fields: Record<string, unknown>): Promise<void> {
    const key = path.join("/");
    const existing = this.documents.get(key);
    if (!existing || typeof existing.data !== "object" || existing.data === null) {
      throw Object.assign(new Error("Not found"), { code: "not-found" });
    }
    this.documents.set(key, {
      ...existing,
      data: { ...(existing.data as Record<string, unknown>), ...fields, updatedAt },
    });
  }

  read(path: readonly string[]): Record<string, unknown> | undefined {
    const data = this.documents.get(path.join("/"))?.data;
    return typeof data === "object" && data !== null ? data as Record<string, unknown> : undefined;
  }

  failTransactionAfterWrite(writeNumber: number): void {
    this.failNextTransactionWrite = writeNumber;
  }

  async runTransaction<T>(
    operation: (transaction: FirestoreRosterTransaction) => Promise<T>
  ): Promise<T> {
    let release!: () => void;
    const queued = this.transactionQueue;
    this.transactionQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await queued;
    const working = new Map(this.documents);
    const failAt = this.failNextTransactionWrite;
    this.failNextTransactionWrite = null;
    let writes = 0;
    const afterWrite = () => {
      writes += 1;
      if (failAt === writes) throw new Error("Injected transaction write failure.");
    };
    const transaction: FirestoreRosterTransaction = {
      async getDocument(path: readonly string[]) {
        return working.get(path.join("/")) ?? null;
      },
      createDocument(path: readonly string[], fields: Record<string, unknown>) {
        const key = path.join("/");
        if (working.has(key)) {
          throw Object.assign(new Error("Already exists"), { code: "already-exists" });
        }
        working.set(key, {
          documentId: path[path.length - 1],
          data: { ...fields, createdAt, updatedAt },
        });
        afterWrite();
      },
      updateDocument(path: readonly string[], fields: Record<string, unknown>) {
        const key = path.join("/");
        const existing = working.get(key);
        if (!existing || typeof existing.data !== "object" || existing.data === null) {
          throw Object.assign(new Error("Not found"), { code: "not-found" });
        }
        working.set(key, {
          ...existing,
          data: { ...(existing.data as Record<string, unknown>), ...fields, updatedAt },
        });
        afterWrite();
      },
      deleteDocument(path: readonly string[]) {
        working.delete(path.join("/"));
        afterWrite();
      },
    };
    try {
      const result = await operation(transaction);
      this.documents.clear();
      working.forEach((value, key) => this.documents.set(key, value));
      return result;
    } finally {
      release();
    }
  }
}

function schoolDocument(): SchoolDocument {
  return {
    id: schoolId,
    schoolId,
    name: PROJECT_SCHOOL.name,
    code: PROJECT_SCHOOL.code,
    status: "active",
    currentAcademicYearId: yearId,
    ...metadata(),
  };
}

function yearDocument(id = yearId): AcademicYearDocument {
  return {
    id,
    schoolId,
    label: id,
    status: "active",
    startAt: startDate,
    endAt: endDate,
    ...metadata(),
  };
}

function gradeDocument(academicYearId = yearId): GradeDocument {
  return {
    id: "grade-6",
    schoolId,
    academicYearId,
    level: 6,
    educationLevel: "lower_secondary",
    name: "Khối 6",
    status: "active",
    ...metadata(),
  };
}

function classDocument(id: string, name: string, academicYearId = yearId): ClassDocument {
  return {
    id,
    schoolId,
    academicYearId,
    gradeId: "grade-6",
    code: name,
    name,
    status: "active",
    ...metadata(),
  };
}

function seedRequiredSchoolData(store: FakeDocumentStore, academicYearId = yearId): void {
  store.seed(["schools", schoolId], schoolDocument());
  store.seed(["schools", schoolId, "academicYears", academicYearId], yearDocument(academicYearId));
  store.seed(
    ["schools", schoolId, "academicYears", academicYearId, "grades", "grade-6"],
    gradeDocument(academicYearId)
  );
  store.seed(
    ["schools", schoolId, "academicYears", academicYearId, "classes", "class-a"],
    classDocument("class-a", "6A", academicYearId)
  );
  store.seed(
    ["schools", schoolId, "academicYears", academicYearId, "classes", "class-b"],
    classDocument("class-b", "6B", academicYearId)
  );
}

function studentData(studentId: string, fullName: string) {
  return {
    id: studentId,
    schoolId,
    fullName,
    status: "active",
    ...metadata(),
  };
}

function staffData(staffId: string, status: "active" | "inactive" = "active") {
  return {
    id: staffId,
    staffId,
    schoolId,
    fullName: `Giáo viên ${staffId}`,
    status,
    ...metadata(),
  };
}

function seedLinkedAccount(
  store: FakeDocumentStore,
  uid: string,
  internalAccountId: string,
  role: "admin" | "teacher",
  staffId?: string
): void {
  store.seed(["accountLinks", uid], {
    internalAccountId,
    role,
    status: "active",
    schoolId,
    createdAt,
    linkedBy: actorUid,
  });
  store.seed(["users", internalAccountId], {
    authUid: uid,
    contactEmail: `${uid}@example.test`,
    fullName: `Tài khoản ${uid}`,
    role,
    status: "active",
    schoolId,
    ...(staffId ? { staffId } : {}),
  });
}

async function normalizedCodeKey(code: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalizeStudentCode(code))
  );
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

test("student profile excludes class placement, student code, credentials, and parent roster data", () => {
  const parsed = parseStudentCreateInput({
    id: "student-001",
    fullName: "Nguyễn An",
    status: "active",
  });
  assert.equal(parsed.id, "student-001");
  assert.throws(
    () => parseStudentCreateInput({
      id: "student-001",
      fullName: "Nguyễn An",
      status: "active",
      classId: "class-a",
    }),
    /trường không được hỗ trợ/
  );
  for (const protectedField of [
    "password",
    "passwordHash",
    "salt",
    "session",
    "accessCode",
    "guardianPhone",
  ]) {
    assert.throws(
      () => parseStudentDocument({
        ...studentData("student-001", "Nguyễn An"),
        [protectedField]: "never-stored",
      }),
      /trường không được hỗ trợ/
    );
  }
});

test("student service writes a stable profile without storing current class placement", async () => {
  const store = new FakeDocumentStore();
  store.seed(["schools", schoolId], schoolDocument());
  const students = createStudentService(store);
  await students.create(schoolId, {
    id: "student-stable-id",
    fullName: "Nguyễn An",
    status: "active",
  }, actorUid);

  const path = ["schools", schoolId, "students", "student-stable-id"];
  const before = store.read(path);
  assert.ok(before);
  assert.equal(before.classId, undefined);
  assert.equal(before.studentCode, undefined);
  await students.update(schoolId, "student-stable-id", { fullName: "Nguyễn An Updated" }, actorUid);
  assert.equal((await students.get(schoolId, "student-stable-id"))?.id, "student-stable-id");
  assert.equal(store.read(path)?.id, "student-stable-id");
});

function enrollmentInput(id: string, studentId: string, studentCode: string) {
  return {
    id,
    studentId,
    gradeId: "grade-6",
    classId: "class-a",
    studentCodeAtEnrollment: studentCode,
    enrollmentStatus: "active" as const,
    startDate,
    codeHistory: {
      id: `history-${id}`,
      appliedAt: startDate,
      source: "verified_school_record",
    },
  };
}

test("concurrent enrollment transactions register a normalized code to only one student", async () => {
  const store = new FakeDocumentStore();
  seedRequiredSchoolData(store);
  store.seed(["schools", schoolId, "students", "student-001"], studentData("student-001", "Nguyễn An"));
  store.seed(["schools", schoolId, "students", "student-002"], studentData("student-002", "Trần Bình"));
  const enrollments = createEnrollmentService(store);

  const [first, second] = await Promise.allSettled([
    enrollments.create(schoolId, yearId, enrollmentInput("enrollment-001", "student-001", " qc-００１ "), actorUid),
    enrollments.create(schoolId, yearId, enrollmentInput("enrollment-002", "student-002", "QC-001"), actorUid),
  ]);
  assert.equal([first, second].filter((result) => result.status === "fulfilled").length, 1);
  assert.equal([first, second].filter((result) => result.status === "rejected").length, 1);

  const registryKey = await normalizedCodeKey("QC-001");
  const registry = store.read([
    "schools", schoolId, "academicYears", yearId, "studentCodeRegistry", registryKey,
  ]);
  assert.ok(registry);
  assert.ok(["student-001", "student-002"].includes(registry.studentId as string));
  assert.equal((await enrollments.list(schoolId, yearId)).length, 1);
  const histories = await createStudentCodeHistoryService(store).list(schoolId, registry.studentId as string);
  assert.equal(histories.length, 1);
  assert.equal(normalizeStudentCode(histories[0].studentCode), "QC-001");
});

test("transaction failure after code registration leaves no enrollment, registry, index, or history", async () => {
  const store = new FakeDocumentStore();
  seedRequiredSchoolData(store);
  store.seed(["schools", schoolId, "students", "student-001"], studentData("student-001", "Nguyễn An"));
  const enrollments = createEnrollmentService(store);
  const codeKey = await normalizedCodeKey("QC-001");
  store.failTransactionAfterWrite(2);

  await assert.rejects(
    enrollments.create(schoolId, yearId, enrollmentInput("enrollment-001", "student-001", "QC-001"), actorUid),
    FirestoreRosterTransactionError
  );
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "enrollments", "enrollment-001"]), undefined);
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "studentCodeRegistry", codeKey]), undefined);
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "currentEnrollmentIndex", "student-001"]), undefined);
  assert.equal(store.read(["schools", schoolId, "students", "student-001", "studentCodeHistory", "history-enrollment-001"]), undefined);
});

test("student has one current enrollment per year, while transfer and finish retain code ownership", async () => {
  const store = new FakeDocumentStore();
  seedRequiredSchoolData(store);
  store.seed(["schools", schoolId, "students", "student-001"], studentData("student-001", "Nguyễn An"));
  const enrollments = createEnrollmentService(store);
  const competingEnrollments = await Promise.allSettled([
    enrollments.create(schoolId, yearId, enrollmentInput("enrollment-001", "student-001", "QC-001"), actorUid),
    enrollments.create(schoolId, yearId, enrollmentInput("enrollment-003", "student-001", "QC-002"), actorUid),
  ]);
  assert.equal(competingEnrollments.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(competingEnrollments.filter((result) => result.status === "rejected").length, 1);
  assert.equal((await enrollments.list(schoolId, yearId)).length, 1);
  await enrollments.transfer(schoolId, yearId, {
    oldEnrollmentId: "enrollment-001",
    newEnrollmentId: "enrollment-002",
    gradeId: "grade-6",
    classId: "class-b",
    startDate: transferDate,
  }, actorUid);

  const oldEnrollment = await enrollments.get(schoolId, yearId, "enrollment-001");
  const currentEnrollment = await enrollments.get(schoolId, yearId, "enrollment-002");
  assert.equal(oldEnrollment?.classId, "class-a");
  assert.equal(oldEnrollment?.enrollmentStatus, "transferred");
  assert.equal(currentEnrollment?.classId, "class-b");
  assert.equal(currentEnrollment?.studentId, "student-001");
  assert.equal(currentEnrollment?.studentCodeAtEnrollment, "QC-001");
  assert.equal((await createStudentCodeHistoryService(store).list(schoolId, "student-001")).length, 1);

  const key = await normalizedCodeKey("QC-001");
  const registryPath = ["schools", schoolId, "academicYears", yearId, "studentCodeRegistry", key];
  const indexPath = ["schools", schoolId, "academicYears", yearId, "currentEnrollmentIndex", "student-001"];
  assert.equal(store.read(registryPath)?.currentEnrollmentId, "enrollment-002");
  assert.equal(store.read(indexPath)?.currentEnrollmentId, "enrollment-002");

  await enrollments.finish(schoolId, yearId, {
    enrollmentId: "enrollment-002",
    enrollmentStatus: "completed",
    endDate,
  }, actorUid);
  assert.equal(store.read(registryPath)?.studentId, "student-001");
  assert.equal(store.read(registryPath)?.currentEnrollmentId, null);
  assert.equal(store.read(indexPath)?.currentEnrollmentId, null);
});

test("code adjustment preserves the previous registry and records history atomically", async () => {
  const store = new FakeDocumentStore();
  seedRequiredSchoolData(store);
  store.seed(["schools", schoolId, "students", "student-001"], studentData("student-001", "Nguyễn An"));
  const enrollments = createEnrollmentService(store);
  await enrollments.create(schoolId, yearId, enrollmentInput("enrollment-001", "student-001", "QC-001"), actorUid);

  await enrollments.changeStudentCode(schoolId, yearId, {
    enrollmentId: "enrollment-001",
    studentCode: "QC-009",
    history: { id: "history-code-change", appliedAt: transferDate, source: "administrative_correction" },
  }, actorUid);
  const oldKey = await normalizedCodeKey("QC-001");
  const newKey = await normalizedCodeKey("QC-009");
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "studentCodeRegistry", oldKey])?.studentId, "student-001");
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "studentCodeRegistry", oldKey])?.currentEnrollmentId, null);
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "studentCodeRegistry", newKey])?.currentEnrollmentId, "enrollment-001");
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "currentEnrollmentIndex", "student-001"])?.normalizedCodeKey, newKey);
  assert.equal((await enrollments.get(schoolId, yearId, "enrollment-001"))?.studentCodeAtEnrollment, "QC-009");
  assert.equal((await createStudentCodeHistoryService(store).list(schoolId, "student-001")).length, 2);
});

test("student code ownership is isolated by academic year", async () => {
  const store = new FakeDocumentStore();
  seedRequiredSchoolData(store);
  seedRequiredSchoolData(store, "2025-2026");
  store.seed(["schools", schoolId, "students", "student-001"], studentData("student-001", "Nguyễn An"));
  store.seed(["schools", schoolId, "students", "student-002"], studentData("student-002", "Trần Bình"));
  const enrollments = createEnrollmentService(store);
  await enrollments.create(schoolId, yearId, enrollmentInput("enrollment-current", "student-001", "QC-001"), actorUid);
  await enrollments.create(
    schoolId,
    "2025-2026",
    enrollmentInput("enrollment-prior-year", "student-002", "QC-001"),
    actorUid
  );
  assert.equal((await enrollments.list(schoolId, yearId)).length, 1);
  assert.equal((await enrollments.list(schoolId, "2025-2026")).length, 1);
});

test("teaching assignments verify admin and teacher identities and synchronize scopes", async () => {
  const store = new FakeDocumentStore();
  seedRequiredSchoolData(store);
  store.seed(["schools", schoolId, "staff", "staff-001"], staffData("staff-001"));
  store.seed(["schools", schoolId, "staff", "staff-002"], staffData("staff-002"));
  const teacherUid = "teacher-uid-001";
  seedLinkedAccount(store, actorUid, "admin-account", "admin");
  seedLinkedAccount(store, teacherUid, "teacher-account", "teacher", "staff-001");
  seedLinkedAccount(store, "teacher-uid-002", "teacher-account-2", "teacher", "staff-002");

  const verifyAuthUid = async () => true;
  const assignments = createTeachingAssignmentService(store, verifyAuthUid);
  const firstAssignmentId = `${teacherUid}__class-a`;
  await assignments.create(schoolId, yearId, {
    teacherUid,
    staffId: "staff-001",
    classId: "class-a",
    subjects: ["Toán", "Ngữ văn"],
    roles: ["subject_teacher", "homeroom"],
    status: "active",
    startDate,
    endDate,
  }, actorUid);

  const scopes = createTeacherScopeService(store, verifyAuthUid);
  const scope = await scopes.get(schoolId, yearId, teacherUid);
  assert.deepEqual(scope?.assignmentIds, [firstAssignmentId]);
  assert.deepEqual(scope?.classIds, ["class-a"]);
  assert.deepEqual(scope?.subjects, ["Ngữ văn", "Toán"]);
  assert.deepEqual(scope?.roles, ["homeroom", "subject_teacher"]);

  await assert.rejects(
    assignments.create(schoolId, yearId, {
      teacherUid,
      staffId: "staff-001",
      classId: "class-a",
      subjects: ["Toán"],
      roles: ["subject_teacher"],
      status: "active",
      startDate,
      endDate,
    }, actorUid),
    /TeachingAssignment đã tồn tại/
  );
  await assert.rejects(
    createTeachingAssignmentService(store, verifyAuthUid).update(
      schoolId,
      yearId,
      firstAssignmentId,
      { status: "inactive" },
      teacherUid
    ),
    /Chỉ admin đã xác minh/
  );

  await assignments.update(schoolId, yearId, firstAssignmentId, { status: "inactive" }, actorUid);
  assert.equal(await scopes.get(schoolId, yearId, teacherUid), null);
  assert.deepEqual(await scopes.list(schoolId, yearId), []);
});

test("unverified teacher UID cannot create an active assignment or a scope", async () => {
  const store = new FakeDocumentStore();
  seedRequiredSchoolData(store);
  store.seed(["schools", schoolId, "staff", "staff-001"], staffData("staff-001"));
  seedLinkedAccount(store, actorUid, "admin-account", "admin");
  const teacherUid = "teacher-uid-unverified";
  const assignments = createTeachingAssignmentService(store, async (uid: string) => uid === actorUid);
  await assert.rejects(
    assignments.create(schoolId, yearId, {
      teacherUid,
      staffId: "staff-001",
      classId: "class-a",
      subjects: ["Toán"],
      roles: ["subject_teacher"],
      status: "active",
      startDate,
      endDate,
    }, actorUid),
    /teacherUid chưa được xác minh/
  );
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "teachingAssignments", `${teacherUid}__class-a`]), undefined);
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "teacherScopes", teacherUid]), undefined);

  const pendingAssignments = createTeachingAssignmentService(store, async () => true);
  await pendingAssignments.create(schoolId, yearId, {
    teacherUid,
    staffId: "staff-001",
    classId: "class-a",
    subjects: ["Toán"],
    roles: ["subject_teacher"],
    status: "pending",
    startDate,
    endDate,
  }, actorUid);
  await assert.rejects(
    pendingAssignments.update(schoolId, yearId, `${teacherUid}__class-a`, { status: "active" }, actorUid),
    /không liên kết chính xác/
  );
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "teacherScopes", teacherUid]), undefined);

  const inactiveTeacherUid = "teacher-uid-inactive";
  store.seed(["accountLinks", inactiveTeacherUid], {
    internalAccountId: "inactive-teacher-account",
    role: "teacher",
    status: "inactive",
    schoolId,
    createdAt,
    linkedBy: actorUid,
  });
  store.seed(["users", "inactive-teacher-account"], {
    authUid: inactiveTeacherUid,
    role: "teacher",
    status: "inactive",
    schoolId,
    staffId: "staff-001",
  });
  await assert.rejects(
    pendingAssignments.create(schoolId, yearId, {
      teacherUid: inactiveTeacherUid,
      staffId: "staff-001",
      classId: "class-b",
      subjects: ["Toán"],
      roles: ["subject_teacher"],
      status: "active",
      startDate,
      endDate,
    }, actorUid),
    /chưa được xác minh hoặc không liên kết/
  );
  assert.equal(store.read(["schools", schoolId, "academicYears", yearId, "teacherScopes", inactiveTeacherUid]), undefined);
});

test("invalid or revoked assignments never yield an effective teacher scope", async () => {
  const store = new FakeDocumentStore();
  seedRequiredSchoolData(store);
  store.seed(["schools", schoolId, "staff", "staff-001"], staffData("staff-001"));
  const teacherUid = "teacher-uid-001";
  seedLinkedAccount(store, actorUid, "admin-account", "admin");
  seedLinkedAccount(store, teacherUid, "teacher-account", "teacher", "staff-001");
  const verifyAuthUid = async () => true;
  const assignments = createTeachingAssignmentService(store, verifyAuthUid);
  const assignmentId = `${teacherUid}__class-a`;
  await assignments.create(schoolId, yearId, {
    teacherUid,
    staffId: "staff-001",
    classId: "class-a",
    subjects: [],
    roles: ["homeroom"],
    status: "active",
    startDate,
    endDate,
  }, actorUid);
  const scopePath = ["schools", schoolId, "academicYears", yearId, "teacherScopes", teacherUid];
  const staleScope = store.read(scopePath);
  assert.ok(staleScope);

  await assignments.update(schoolId, yearId, assignmentId, { status: "inactive" }, actorUid);
  assert.equal(store.read(scopePath), undefined);
  store.seed(scopePath, staleScope);
  await assert.rejects(
    createTeacherScopeService(store, verifyAuthUid).get(schoolId, yearId, teacherUid),
    /grant không còn hợp lệ/
  );
});

test("staff records are not account identities and reject account-link or UID fields", () => {
  const invalidInput = Object.assign({
    staffId: "staff-001",
    fullName: "Giáo viên",
    status: "active" as const,
  }, {
    authUid: "uid-from-nowhere",
  });
  assert.throws(
    () => parseStaffCreateInput(invalidInput),
    FirestoreSchemaValidationError
  );
});
