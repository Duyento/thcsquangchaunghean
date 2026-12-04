import * as assert from "node:assert/strict";
import { test } from "node:test";
import { Timestamp } from "firebase/firestore";
import {
  AcademicYearDocument,
  ClassDocument,
  FirestoreSchemaValidationError,
  GradeDocument,
  PROJECT_SCHOOL,
  SchoolDocument,
  TARGET_ACADEMIC_YEAR_ID,
  gradeIdForLevel,
  parseAcademicYearDocument,
  parseClassDocument,
  parseGradeDocument,
  parseSchoolDocument,
} from "../src/types/firestoreSchoolData";
import {
  createAcademicYearService,
  createClassService,
  createGradeService,
  createSchoolService,
  FirestoreDataServiceError,
  FirestoreDocumentSnapshot,
  FirestoreDocumentStore,
} from "../src/services/firestoreSchoolDataService";

const createdAt = Timestamp.fromDate(new Date("2026-01-01T00:00:00.000Z"));
const updatedAt = Timestamp.fromDate(new Date("2026-01-02T00:00:00.000Z"));
const startAt = Timestamp.fromDate(new Date("2026-09-01T00:00:00.000Z"));
const endAt = Timestamp.fromDate(new Date("2027-06-01T00:00:00.000Z"));
const actorUid = "test-admin-uid";
const yearId = TARGET_ACADEMIC_YEAR_ID;
const classId = "class-uuid-001";

function schoolDocument(): SchoolDocument {
  return {
    id: PROJECT_SCHOOL.id,
    schoolId: PROJECT_SCHOOL.id,
    name: PROJECT_SCHOOL.name,
    code: PROJECT_SCHOOL.code,
    status: "active",
    currentAcademicYearId: yearId,
    createdAt,
    updatedAt,
    createdByUid: actorUid,
    updatedByUid: actorUid,
    schemaVersion: 1,
  };
}

function academicYearDocument(id = yearId): AcademicYearDocument {
  return {
    id,
    schoolId: PROJECT_SCHOOL.id,
    label: id,
    status: "planned",
    startAt,
    endAt,
    createdAt,
    updatedAt,
    createdByUid: actorUid,
    updatedByUid: actorUid,
    schemaVersion: 1,
  };
}

function gradeDocument(level: 6 | 7 | 8 | 9): GradeDocument {
  return {
    id: gradeIdForLevel(level),
    schoolId: PROJECT_SCHOOL.id,
    academicYearId: yearId,
    level,
    educationLevel: "lower_secondary",
    name: `Khối ${level}`,
    status: "active",
    createdAt,
    updatedAt,
    createdByUid: actorUid,
    updatedByUid: actorUid,
    schemaVersion: 1,
  };
}

function classDocument(): ClassDocument {
  return {
    id: classId,
    schoolId: PROJECT_SCHOOL.id,
    academicYearId: yearId,
    gradeId: "grade-6",
    code: "6A",
    name: "6A",
    status: "active",
    createdAt,
    updatedAt,
    createdByUid: actorUid,
    updatedByUid: actorUid,
    schemaVersion: 1,
  };
}

function schoolPath(): string[] {
  return ["schools", PROJECT_SCHOOL.id];
}

function yearPath(id = yearId): string[] {
  return ["schools", PROJECT_SCHOOL.id, "academicYears", id];
}

function gradePath(level: 6 | 7 | 8 | 9): string[] {
  return [...yearPath(), "grades", gradeIdForLevel(level)];
}

function classPath(id = classId): string[] {
  return [...yearPath(), "classes", id];
}

class FakeDocumentStore implements FirestoreDocumentStore {
  private readonly documents = new Map<string, FirestoreDocumentSnapshot>();
  private nextFailure: { operation: "get" | "list" | "create" | "update"; error: unknown } | null = null;
  readonly calls = { get: 0, list: 0, create: 0, update: 0 };

  seed(path: readonly string[], data: unknown): void {
    this.documents.set(path.join("/"), {
      documentId: path[path.length - 1],
      data,
    });
  }

  failNext(
    operation: "get" | "list" | "create" | "update",
    error: unknown
  ): void {
    this.nextFailure = { operation, error };
  }

  private throwIfRequested(operation: "get" | "list" | "create" | "update"): void {
    if (this.nextFailure?.operation !== operation) return;
    const error = this.nextFailure.error;
    this.nextFailure = null;
    throw error;
  }

  async getDocument(path: readonly string[]): Promise<FirestoreDocumentSnapshot | null> {
    this.calls.get += 1;
    this.throwIfRequested("get");
    return this.documents.get(path.join("/")) ?? null;
  }

  async listDocuments(path: readonly string[]): Promise<FirestoreDocumentSnapshot[]> {
    this.calls.list += 1;
    this.throwIfRequested("list");
    const prefix = `${path.join("/")}/`;
    return [...this.documents.entries()]
      .filter(([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes("/"))
      .map(([, document]) => document);
  }

  async createDocument(path: readonly string[], fields: Record<string, unknown>): Promise<void> {
    this.calls.create += 1;
    this.throwIfRequested("create");
    const key = path.join("/");
    if (this.documents.has(key)) {
      throw Object.assign(new Error("Already exists"), { code: "already-exists" });
    }
    this.documents.set(key, {
      documentId: path[path.length - 1],
      data: {
        ...fields,
        createdAt,
        updatedAt,
      },
    });
  }

  async updateDocument(path: readonly string[], fields: Record<string, unknown>): Promise<void> {
    this.calls.update += 1;
    this.throwIfRequested("update");
    const key = path.join("/");
    const existing = this.documents.get(key);
    if (!existing || typeof existing.data !== "object" || existing.data === null) {
      throw Object.assign(new Error("Not found"), { code: "not-found" });
    }
    this.documents.set(key, {
      ...existing,
      data: {
        ...(existing.data as Record<string, unknown>),
        ...fields,
        updatedAt,
      },
    });
  }

  read(path: readonly string[]): FirestoreDocumentSnapshot | undefined {
    return this.documents.get(path.join("/"));
  }
}

function seedSchoolYearAndGrade(store: FakeDocumentStore): void {
  store.seed(schoolPath(), schoolDocument());
  store.seed(yearPath(), academicYearDocument());
  store.seed(gradePath(6), gradeDocument(6));
}

test("school schema accepts only the fixed project identity", () => {
  assert.deepEqual(parseSchoolDocument(schoolDocument()), schoolDocument());
  assert.throws(
    () => parseSchoolDocument({ ...schoolDocument(), id: "another-school" }),
    FirestoreSchemaValidationError
  );
  assert.throws(
    () => parseSchoolDocument({ ...schoolDocument(), code: "THCS-OTHER" }),
    FirestoreSchemaValidationError
  );
});

test("academic-year schema validates ID, status, timestamps, and date order", () => {
  assert.deepEqual(parseAcademicYearDocument(academicYearDocument(), {
    schoolId: PROJECT_SCHOOL.id,
    academicYearId: yearId,
  }), academicYearDocument());
  assert.throws(
    () => parseAcademicYearDocument({
      ...academicYearDocument(),
      endAt: startAt,
    }),
    /startAt phải trước endAt/
  );
  assert.throws(
    () => parseAcademicYearDocument({
      ...academicYearDocument(),
      id: "2026-2028",
      label: "2026-2028",
    }),
    /YYYY-YYYY/
  );
});

test("grade schema accepts exactly grades 6 through 9", () => {
  for (const level of [6, 7, 8, 9] as const) {
    assert.equal(parseGradeDocument(gradeDocument(level)).level, level);
  }
  assert.throws(
    () => parseGradeDocument({ ...gradeDocument(6), level: 5, id: "grade-5" }),
    /khối 6–9/
  );
});

test("class schema requires the expected school/year scope and a stable non-name ID", () => {
  assert.deepEqual(parseClassDocument(classDocument(), {
    schoolId: PROJECT_SCHOOL.id,
    academicYearId: yearId,
    classId,
  }), classDocument());
  assert.throws(
    () => parseClassDocument(classDocument(), {
      schoolId: "another-school",
      academicYearId: yearId,
    }),
    /không khớp schoolId\/academicYearId/
  );
  assert.throws(
    () => parseClassDocument({ ...classDocument(), id: "6A" }),
    /Không dùng tên lớp/
  );
});

test("schemas reject missing required fields and sensitive or unknown fields", () => {
  const { code: _code, ...schoolWithoutCode } = schoolDocument();
  assert.throws(() => parseSchoolDocument(schoolWithoutCode), /thiếu trường bắt buộc/);

  const protectedFields = {
    accessCode: "not-allowed",
    passwordHash: "not-allowed",
    salt: "not-allowed",
    session: "not-allowed",
    students: ["not-allowed"],
  };
  assert.throws(
    () => parseClassDocument({ ...classDocument(), ...protectedFields }),
    /trường không được hỗ trợ/
  );
  assert.throws(
    () => parseGradeDocument({ ...gradeDocument(6), ...protectedFields }),
    /trường không được hỗ trợ/
  );
});

test("reads of absent school/year data do not create or seed documents", async () => {
  const store = new FakeDocumentStore();
  const schoolService = createSchoolService(store);
  const yearService = createAcademicYearService(store);
  const gradeService = createGradeService(store);
  const classService = createClassService(store);

  assert.equal(await schoolService.get(PROJECT_SCHOOL.id), null);
  assert.equal(await yearService.get(PROJECT_SCHOOL.id, yearId), null);
  assert.deepEqual(await yearService.list(PROJECT_SCHOOL.id), []);
  assert.deepEqual(await gradeService.list(PROJECT_SCHOOL.id, yearId), []);
  assert.deepEqual(await classService.list(PROJECT_SCHOOL.id, yearId), []);
  assert.equal(store.calls.create, 0);
  assert.equal(store.calls.update, 0);
});

test("school provisioning is explicit and the school activates only after its year exists", async () => {
  const store = new FakeDocumentStore();
  const schools = createSchoolService(store);
  const years = createAcademicYearService(store);

  await schools.create({
    id: PROJECT_SCHOOL.id,
    schoolId: PROJECT_SCHOOL.id,
    name: PROJECT_SCHOOL.name,
    code: PROJECT_SCHOOL.code,
    status: "inactive",
    currentAcademicYearId: yearId,
  }, actorUid);
  assert.equal(await years.get(PROJECT_SCHOOL.id, yearId), null);
  assert.equal(store.calls.create, 1);

  await years.create(PROJECT_SCHOOL.id, {
    id: yearId,
    label: yearId,
    status: "planned",
    startAt,
    endAt,
  }, actorUid);
  await schools.update(PROJECT_SCHOOL.id, { status: "active" }, actorUid);
  assert.equal((await schools.get(PROJECT_SCHOOL.id))?.status, "active");

  const beforeDuplicate = store.read(schoolPath());
  await assert.rejects(
    schools.create({
      id: PROJECT_SCHOOL.id,
      schoolId: PROJECT_SCHOOL.id,
      name: PROJECT_SCHOOL.name,
      code: PROJECT_SCHOOL.code,
      status: "inactive",
      currentAcademicYearId: yearId,
    }, actorUid),
    FirestoreDataServiceError
  );
  assert.deepEqual(store.read(schoolPath()), beforeDuplicate);
});

test("class creation validates the grade in the same school and year and excludes sensitive fields", async () => {
  const store = new FakeDocumentStore();
  seedSchoolYearAndGrade(store);
  const classes = createClassService(store);
  const input = {
    id: classId,
    gradeId: "grade-6",
    code: "6A",
    name: "6A",
    status: "active" as const,
  };

  await classes.create(PROJECT_SCHOOL.id, yearId, input, actorUid);
  const created = store.read(classPath());
  assert.ok(created);
  const data = created.data as Record<string, unknown>;
  assert.equal(data.schoolId, PROJECT_SCHOOL.id);
  assert.equal(data.academicYearId, yearId);
  assert.equal(data.gradeId, "grade-6");
  assert.equal(data.createdByUid, actorUid);
  for (const key of ["accessCode", "passwordHash", "salt", "session"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(data, key), false);
  }
});

test("class creation rejects a grade missing from the requested year and rejects cross-school IDs", async () => {
  const store = new FakeDocumentStore();
  seedSchoolYearAndGrade(store);
  const classes = createClassService(store);

  await assert.rejects(
    classes.create(PROJECT_SCHOOL.id, yearId, {
      id: "class-uuid-002",
      gradeId: "grade-7",
      code: "7A",
      name: "7A",
      status: "active",
    }, actorUid),
    /gradeId không tồn tại/
  );
  await assert.rejects(
    classes.create("another-school", yearId, {
      id: "class-uuid-003",
      gradeId: "grade-6",
      code: "6B",
      name: "6B",
      status: "active",
    }, actorUid),
    /schoolId không khớp/
  );
  assert.equal(store.calls.create, 0);
});

test("academic-year and grade services create only explicit, year-scoped documents", async () => {
  const store = new FakeDocumentStore();
  store.seed(schoolPath(), schoolDocument());
  const previousYear = academicYearDocument("2025-2026");
  store.seed(yearPath("2025-2026"), previousYear);
  const previousYearSnapshot = store.read(yearPath("2025-2026"));
  const years = createAcademicYearService(store);
  const grades = createGradeService(store);

  await years.create(PROJECT_SCHOOL.id, {
    id: yearId,
    label: yearId,
    status: "planned",
    startAt,
    endAt,
  }, actorUid);
  await grades.create(PROJECT_SCHOOL.id, yearId, {
    level: 8,
    name: "Khối 8",
    status: "active",
  }, actorUid);

  assert.ok(store.read(yearPath(yearId)));
  assert.deepEqual(store.read(yearPath("2025-2026")), previousYearSnapshot);
  const createdGrade = store.read(gradePath(8));
  assert.ok(createdGrade);
  assert.equal((createdGrade.data as Record<string, unknown>).academicYearId, yearId);
  assert.equal((createdGrade.data as Record<string, unknown>).schoolId, PROJECT_SCHOOL.id);
  assert.equal(store.calls.create, 2);
});

test("updates preserve school/year/grade scope and reject immutable scope fields", async () => {
  const store = new FakeDocumentStore();
  seedSchoolYearAndGrade(store);
  store.seed(classPath(), classDocument());
  const schoolService = createSchoolService(store);
  const yearService = createAcademicYearService(store);
  const gradeService = createGradeService(store);
  const classService = createClassService(store);

  await schoolService.update(PROJECT_SCHOOL.id, { status: "active" }, actorUid);
  await assert.rejects(
    yearService.update(PROJECT_SCHOOL.id, yearId, { status: "closed" }, actorUid),
    /Không được đóng năm hiện hành/
  );
  assert.equal(store.calls.update, 1);
  await yearService.update(PROJECT_SCHOOL.id, yearId, { status: "active" }, actorUid);
  await gradeService.update(PROJECT_SCHOOL.id, yearId, "grade-6", { name: "Khối Sáu" }, actorUid);
  await classService.update(PROJECT_SCHOOL.id, yearId, classId, { code: "6A-01" }, actorUid);
  assert.equal(store.calls.update, 4);

  await assert.rejects(
    schoolService.update(PROJECT_SCHOOL.id, Object.assign(
      { status: "active" as const },
      { schoolId: "another-school" }
    ), actorUid),
    /trường bất biến/
  );
  await assert.rejects(
    classService.update(PROJECT_SCHOOL.id, yearId, classId, Object.assign(
      { code: "6A-02" },
      { gradeId: "grade-7" }
    ), actorUid),
    /trường bất biến/
  );
  assert.equal(store.calls.update, 4);
});

test("strict create inputs refuse access codes, credentials, and session fields", async () => {
  const store = new FakeDocumentStore();
  seedSchoolYearAndGrade(store);
  const classes = createClassService(store);
  const unsafeInput = Object.assign({
    id: "class-uuid-004",
    gradeId: "grade-6",
    code: "6C",
    name: "6C",
    status: "active" as const,
  }, {
    accessCode: "unsafe",
    passwordHash: "unsafe",
    salt: "unsafe",
    session: "unsafe",
  });

  await assert.rejects(
    classes.create(PROJECT_SCHOOL.id, yearId, unsafeInput, actorUid),
    /trường không được hỗ trợ/
  );
  assert.equal(store.calls.create, 0);
});

test("service writes reject invalid year scope and do not overwrite existing documents", async () => {
  const store = new FakeDocumentStore();
  seedSchoolYearAndGrade(store);
  const years = createAcademicYearService(store);
  const classes = createClassService(store);

  await assert.rejects(
    years.create(PROJECT_SCHOOL.id, {
      id: yearId,
      label: "2025-2026",
      status: "planned",
      startAt,
      endAt,
    }, actorUid),
    /yearId/
  );

  store.seed(classPath(), classDocument());
  const before = store.read(classPath());
  await assert.rejects(
    classes.create(PROJECT_SCHOOL.id, yearId, {
      id: classId,
      gradeId: "grade-6",
      code: "6X",
      name: "6X",
      status: "active",
    }, actorUid),
    FirestoreDataServiceError
  );
  assert.deepEqual(store.read(classPath()), before);
});

test("Firestore failures retain their code and original cause", async () => {
  const store = new FakeDocumentStore();
  const firestoreError = Object.assign(new Error("Unavailable"), { code: "unavailable" });
  store.failNext("get", firestoreError);

  await assert.rejects(
    createSchoolService(store).get(PROJECT_SCHOOL.id),
    (error: unknown) => error instanceof FirestoreDataServiceError
      && error.operation === "read"
      && error.code === "unavailable"
      && error.cause === firestoreError
  );

  const writeStore = new FakeDocumentStore();
  seedSchoolYearAndGrade(writeStore);
  const writeError = Object.assign(new Error("Permission denied"), { code: "permission-denied" });
  writeStore.failNext("create", writeError);
  await assert.rejects(
    createClassService(writeStore).create(PROJECT_SCHOOL.id, yearId, {
      id: "class-uuid-005",
      gradeId: "grade-6",
      code: "6D",
      name: "6D",
      status: "active",
    }, actorUid),
    (error: unknown) => error instanceof FirestoreDataServiceError
      && error.operation === "create"
      && error.code === "permission-denied"
      && error.cause === writeError
  );
  assert.equal(writeStore.read(classPath("class-uuid-005")), undefined);
});
