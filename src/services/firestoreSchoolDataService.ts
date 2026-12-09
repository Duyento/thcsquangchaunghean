import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type Firestore,
} from "firebase/firestore";
import {
  assertAcademicYearId,
  FIRESTORE_SCHOOL_SCHEMA_VERSION,
  FirestoreSchemaValidationError,
  gradeIdForLevel,
  parseAcademicYearCreateInput,
  parseAcademicYearDocument,
  parseClassCreateInput,
  parseClassDocument,
  parseGradeCreateInput,
  parseGradeDocument,
  parseSchoolCreateInput,
  parseSchoolDocument,
  PROJECT_SCHOOL,
  type AcademicYearCreateInput,
  type AcademicYearDocument,
  type AcademicYearUpdateInput,
  type ClassCreateInput,
  type ClassDocument,
  type ClassUpdateInput,
  type GradeCreateInput,
  type GradeDocument,
  type GradeUpdateInput,
  type SchoolCreateInput,
  type SchoolDocument,
  type SchoolUpdateInput,
} from "../types/firestoreSchoolData";

export interface FirestoreDocumentSnapshot {
  documentId: string;
  data: unknown;
}

export interface FirestoreDocumentStore {
  getDocument(path: readonly string[]): Promise<FirestoreDocumentSnapshot | null>;
  listDocuments(path: readonly string[]): Promise<FirestoreDocumentSnapshot[]>;
  createDocument(path: readonly string[], fields: Record<string, unknown>): Promise<void>;
  updateDocument(path: readonly string[], fields: Record<string, unknown>): Promise<void>;
}

export class FirestoreDataServiceError extends Error {
  readonly operation: "read" | "list" | "create" | "update";
  readonly path: string;
  readonly cause: unknown;
  readonly code?: string;

  constructor(
    operation: FirestoreDataServiceError["operation"],
    path: readonly string[],
    cause: unknown
  ) {
    super(`Firestore ${operation} failed at ${path.join("/")}.`);
    this.name = "FirestoreDataServiceError";
    this.operation = operation;
    this.path = path.join("/");
    this.cause = cause;
    if (isRecord(cause) && typeof cause.code === "string") this.code = cause.code;
  }
}

export interface SchoolService {
  get(schoolId: string): Promise<SchoolDocument | null>;
  create(input: SchoolCreateInput, actorUid: string): Promise<void>;
  update(schoolId: string, patch: SchoolUpdateInput, actorUid: string): Promise<void>;
}

export interface AcademicYearService {
  get(schoolId: string, yearId: string): Promise<AcademicYearDocument | null>;
  list(schoolId: string): Promise<AcademicYearDocument[]>;
  create(schoolId: string, input: AcademicYearCreateInput, actorUid: string): Promise<void>;
  update(
    schoolId: string,
    yearId: string,
    patch: AcademicYearUpdateInput,
    actorUid: string
  ): Promise<void>;
}

export interface GradeService {
  get(schoolId: string, yearId: string, gradeId: string): Promise<GradeDocument | null>;
  list(schoolId: string, yearId: string): Promise<GradeDocument[]>;
  create(schoolId: string, yearId: string, input: GradeCreateInput, actorUid: string): Promise<void>;
  update(
    schoolId: string,
    yearId: string,
    gradeId: string,
    patch: GradeUpdateInput,
    actorUid: string
  ): Promise<void>;
}

export interface ClassService {
  get(schoolId: string, yearId: string, classId: string): Promise<ClassDocument | null>;
  list(schoolId: string, yearId: string): Promise<ClassDocument[]>;
  create(schoolId: string, yearId: string, input: ClassCreateInput, actorUid: string): Promise<void>;
  update(
    schoolId: string,
    yearId: string,
    classId: string,
    patch: ClassUpdateInput,
    actorUid: string
  ): Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertActorUid(actorUid: string): string {
  if (
    !actorUid.trim()
    || actorUid !== actorUid.trim()
    || actorUid.length > 128
    || actorUid.includes("/")
  ) {
    throw new FirestoreSchemaValidationError("actorUid không hợp lệ.");
  }
  return actorUid;
}

function assertSchoolId(schoolId: string): string {
  if (schoolId !== PROJECT_SCHOOL.id) {
    throw new FirestoreSchemaValidationError("schoolId không khớp trường của dự án.");
  }
  return schoolId;
}

function assertEntityId(id: string, label: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new FirestoreSchemaValidationError(`${label} không phải document ID hợp lệ.`);
  }
  return id;
}

function schoolPath(schoolId: string): string[] {
  return ["schools", assertSchoolId(schoolId)];
}

function yearCollectionPath(schoolId: string): string[] {
  return [...schoolPath(schoolId), "academicYears"];
}

function yearPath(schoolId: string, yearId: string): string[] {
  return [...yearCollectionPath(schoolId), assertAcademicYearId(yearId)];
}

function gradeCollectionPath(schoolId: string, yearId: string): string[] {
  return [...yearPath(schoolId, yearId), "grades"];
}

function gradePath(schoolId: string, yearId: string, gradeId: string): string[] {
  return [...gradeCollectionPath(schoolId, yearId), assertEntityId(gradeId, "gradeId")];
}

function classCollectionPath(schoolId: string, yearId: string): string[] {
  return [...yearPath(schoolId, yearId), "classes"];
}

function classPath(schoolId: string, yearId: string, classId: string): string[] {
  return [...classCollectionPath(schoolId, yearId), assertEntityId(classId, "classId")];
}

async function storeCall<T>(
  operation: FirestoreDataServiceError["operation"],
  path: readonly string[],
  callback: () => Promise<T>
): Promise<T> {
  try {
    return await callback();
  } catch (error) {
    if (error instanceof FirestoreSchemaValidationError || error instanceof FirestoreDataServiceError) {
      throw error;
    }
    throw new FirestoreDataServiceError(operation, path, error);
  }
}

async function readDocument(
  store: FirestoreDocumentStore,
  path: readonly string[]
): Promise<FirestoreDocumentSnapshot | null> {
  return storeCall("read", path, () => store.getDocument(path));
}

async function listDocuments(
  store: FirestoreDocumentStore,
  path: readonly string[]
): Promise<FirestoreDocumentSnapshot[]> {
  return storeCall("list", path, () => store.listDocuments(path));
}

async function createDocument(
  store: FirestoreDocumentStore,
  path: readonly string[],
  fields: Record<string, unknown>
): Promise<void> {
  await storeCall("create", path, () => store.createDocument(path, fields));
}

async function updateDocument(
  store: FirestoreDocumentStore,
  path: readonly string[],
  fields: Record<string, unknown>
): Promise<void> {
  await storeCall("update", path, () => store.updateDocument(path, fields));
}

function parseSnapshot<T>(
  snapshot: FirestoreDocumentSnapshot,
  expectedId: string,
  parser: (value: unknown) => T,
  entityName: string
): T {
  if (snapshot.documentId !== expectedId) {
    throw new FirestoreSchemaValidationError(`${entityName} document ID không khớp đường dẫn.`);
  }
  const parsed = parser(snapshot.data);
  if (!isRecord(parsed) || parsed.id !== snapshot.documentId) {
    throw new FirestoreSchemaValidationError(`${entityName} id không khớp document ID.`);
  }
  return parsed;
}

function strictPatch<T extends object>(
  value: T,
  name: string,
  allowedKeys: readonly string[]
): T {
  if (!isRecord(value) || Object.keys(value).length === 0) {
    throw new FirestoreSchemaValidationError(`${name} phải có ít nhất một trường cập nhật.`);
  }
  if (Object.keys(value).some((key) => !allowedKeys.includes(key))) {
    throw new FirestoreSchemaValidationError(`${name} chứa trường bất biến hoặc không được hỗ trợ.`);
  }
  return value;
}

function assertProjectSchool(document: SchoolDocument): SchoolDocument {
  if (
    document.id !== PROJECT_SCHOOL.id
    || document.schoolId !== PROJECT_SCHOOL.id
    || document.code !== PROJECT_SCHOOL.code
    || document.name !== PROJECT_SCHOOL.name
  ) {
    throw new FirestoreSchemaValidationError("Hồ sơ trường không khớp danh tính dự án.");
  }
  return document;
}

async function getProjectSchool(
  store: FirestoreDocumentStore
): Promise<SchoolDocument | null> {
  const path = schoolPath(PROJECT_SCHOOL.id);
  const snapshot = await readDocument(store, path);
  return snapshot
    ? assertProjectSchool(parseSnapshot(snapshot, PROJECT_SCHOOL.id, parseSchoolDocument, "school"))
    : null;
}

async function getAcademicYearAtPath(
  store: FirestoreDocumentStore,
  schoolId: string,
  yearId: string
): Promise<AcademicYearDocument | null> {
  const path = yearPath(schoolId, yearId);
  const snapshot = await readDocument(store, path);
  return snapshot
    ? parseSnapshot(
      snapshot,
      yearId,
      (data) => parseAcademicYearDocument(data, { schoolId, academicYearId: yearId }),
      "academicYear"
    )
    : null;
}

async function requireYear(
  store: FirestoreDocumentStore,
  schoolId: string,
  yearId: string
): Promise<AcademicYearDocument> {
  const school = await getProjectSchool(store);
  if (!school || school.schoolId !== schoolId) {
    throw new FirestoreSchemaValidationError("Không tìm thấy trường trong phạm vi schoolId.");
  }
  const year = await getAcademicYearAtPath(store, schoolId, yearId);
  if (!year) throw new FirestoreSchemaValidationError("Không tìm thấy academicYearId đã yêu cầu.");
  return year;
}

export function createSchoolService(store: FirestoreDocumentStore): SchoolService {
  return {
    async get(schoolId) {
      assertSchoolId(schoolId);
      return getProjectSchool(store);
    },

    async create(input, actorUid) {
      const school = parseSchoolCreateInput(input);
      assertActorUid(actorUid);
      await createDocument(store, schoolPath(school.schoolId), {
        ...school,
        createdByUid: actorUid,
        updatedByUid: actorUid,
        schemaVersion: FIRESTORE_SCHOOL_SCHEMA_VERSION,
      });
    },

    async update(schoolId, patch, actorUid) {
      assertSchoolId(schoolId);
      assertActorUid(actorUid);
      const path = schoolPath(schoolId);
      const existing = await getProjectSchool(store);
      if (!existing) throw new FirestoreSchemaValidationError("Không tìm thấy school để cập nhật.");
      const fields = strictPatch(patch, "school update", [
        "status",
        "currentAcademicYearId",
        "province",
        "district",
      ]);
      const candidate = parseSchoolDocument({
        ...existing,
        ...fields,
        updatedByUid: actorUid,
      });
      assertProjectSchool(candidate);
      if (candidate.status === "active") {
        const targetYear = await getAcademicYearAtPath(
          store,
          schoolId,
          assertAcademicYearId(candidate.currentAcademicYearId)
        );
        if (!targetYear || targetYear.status === "closed") {
          throw new FirestoreSchemaValidationError("Trường chỉ được kích hoạt khi năm hiện hành tồn tại và chưa đóng.");
        }
      }
      await updateDocument(store, path, { ...fields, updatedByUid: actorUid });
    },
  };
}

export function createAcademicYearService(store: FirestoreDocumentStore): AcademicYearService {
  return {
    async get(schoolId, yearId) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      if (!(await getProjectSchool(store))) return null;
      return getAcademicYearAtPath(store, schoolId, yearId);
    },

    async list(schoolId) {
      assertSchoolId(schoolId);
      if (!(await getProjectSchool(store))) return [];
      const path = yearCollectionPath(schoolId);
      const snapshots = await listDocuments(store, path);
      return snapshots.map((snapshot) =>
        parseSnapshot(
          snapshot,
          snapshot.documentId,
          (data) => parseAcademicYearDocument(data, { schoolId, academicYearId: snapshot.documentId }),
          "academicYear"
        )
      );
    },

    async create(schoolId, input, actorUid) {
      assertSchoolId(schoolId);
      assertActorUid(actorUid);
      await requireSchool(store);
      const year = parseAcademicYearCreateInput(input);
      const path = yearPath(schoolId, year.id);
      await createDocument(store, path, {
        ...year,
        schoolId,
        createdByUid: actorUid,
        updatedByUid: actorUid,
        schemaVersion: FIRESTORE_SCHOOL_SCHEMA_VERSION,
      });
    },

    async update(schoolId, yearId, patch, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      assertActorUid(actorUid);
      const school = await requireSchool(store);
      const existing = await getAcademicYearAtPath(store, schoolId, yearId);
      if (!existing) {
        throw new FirestoreSchemaValidationError("Không tìm thấy academicYearId đã yêu cầu.");
      }
      if (existing.status === "closed") {
        throw new FirestoreSchemaValidationError("Không được sửa năm học đã đóng.");
      }
      const fields = strictPatch(
        patch,
        "academic year update",
        ["status", "startAt", "endAt"]
      );
      if (
        fields.status === "closed"
        && school.status === "active"
        && school.currentAcademicYearId === yearId
      ) {
        throw new FirestoreSchemaValidationError("Không được đóng năm hiện hành khi trường đang hoạt động.");
      }
      const candidate = parseAcademicYearDocument({
        ...existing,
        ...fields,
        updatedByUid: actorUid,
      }, { schoolId, academicYearId: yearId });
      if (candidate.id !== yearId) {
        throw new FirestoreSchemaValidationError("Không được thay đổi ID năm học.");
      }
      await updateDocument(store, yearPath(schoolId, yearId), {
        ...fields,
        updatedByUid: actorUid,
      });
    },
  };
}

export function createGradeService(store: FirestoreDocumentStore): GradeService {
  return {
    async get(schoolId, yearId, gradeId) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      assertEntityId(gradeId, "gradeId");
      if (!(await getAcademicYearAtPathIfSchoolExists(store, schoolId, yearId))) return null;
      const path = gradePath(schoolId, yearId, gradeId);
      const snapshot = await readDocument(store, path);
      return snapshot
        ? parseSnapshot(
          snapshot,
          gradeId,
          (data) => parseGradeDocument(data, { schoolId, academicYearId: yearId, gradeId }),
          "grade"
        )
        : null;
    },

    async list(schoolId, yearId) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      if (!(await getAcademicYearAtPathIfSchoolExists(store, schoolId, yearId))) return [];
      const path = gradeCollectionPath(schoolId, yearId);
      const snapshots = await listDocuments(store, path);
      return snapshots.map((snapshot) =>
        parseSnapshot(
          snapshot,
          snapshot.documentId,
          (data) => parseGradeDocument(data, {
            schoolId,
            academicYearId: yearId,
            gradeId: snapshot.documentId,
          }),
          "grade"
        )
      );
    },

    async create(schoolId, yearId, input, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      assertActorUid(actorUid);
      await requireYear(store, schoolId, yearId);
      const grade = parseGradeCreateInput(input);
      const id = gradeIdForLevel(grade.level);
      await createDocument(store, gradePath(schoolId, yearId, id), {
        ...grade,
        id,
        schoolId,
        academicYearId: yearId,
        educationLevel: "lower_secondary",
        createdByUid: actorUid,
        updatedByUid: actorUid,
        schemaVersion: FIRESTORE_SCHOOL_SCHEMA_VERSION,
      });
    },

    async update(schoolId, yearId, gradeId, patch, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      assertEntityId(gradeId, "gradeId");
      assertActorUid(actorUid);
      await requireYear(store, schoolId, yearId);
      const path = gradePath(schoolId, yearId, gradeId);
      const snapshot = await readDocument(store, path);
      if (!snapshot) throw new FirestoreSchemaValidationError("Không tìm thấy grade để cập nhật.");
      const existing = parseSnapshot(
        snapshot,
        gradeId,
        (data) => parseGradeDocument(data, { schoolId, academicYearId: yearId, gradeId }),
        "grade"
      );
      const fields = strictPatch(
        patch,
        "grade update",
        ["name", "status", "description"]
      );
      parseGradeDocument({ ...existing, ...fields, updatedByUid: actorUid }, {
        schoolId,
        academicYearId: yearId,
        gradeId,
      });
      await updateDocument(store, path, { ...fields, updatedByUid: actorUid });
    },
  };
}

export function createClassService(store: FirestoreDocumentStore): ClassService {
  return {
    async get(schoolId, yearId, classId) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      assertEntityId(classId, "classId");
      if (!(await getAcademicYearAtPathIfSchoolExists(store, schoolId, yearId))) return null;
      const path = classPath(schoolId, yearId, classId);
      const snapshot = await readDocument(store, path);
      return snapshot
        ? parseSnapshot(
          snapshot,
          classId,
          (data) => parseClassDocument(data, { schoolId, academicYearId: yearId, classId }),
          "class"
        )
        : null;
    },

    async list(schoolId, yearId) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      if (!(await getAcademicYearAtPathIfSchoolExists(store, schoolId, yearId))) return [];
      const path = classCollectionPath(schoolId, yearId);
      const snapshots = await listDocuments(store, path);
      return snapshots.map((snapshot) =>
        parseSnapshot(
          snapshot,
          snapshot.documentId,
          (data) => parseClassDocument(data, { schoolId, academicYearId: yearId, classId: snapshot.documentId }),
          "class"
        )
      );
    },

    async create(schoolId, yearId, input, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      assertActorUid(actorUid);
      await requireYear(store, schoolId, yearId);
      const classInput = parseClassCreateInput(input);
      const gradeSnapshot = await readDocument(store, gradePath(schoolId, yearId, classInput.gradeId));
      if (!gradeSnapshot) {
        throw new FirestoreSchemaValidationError("gradeId không tồn tại trong school/year đã yêu cầu.");
      }
      parseSnapshot(
        gradeSnapshot,
        classInput.gradeId,
        (data) => parseGradeDocument(data, {
          schoolId,
          academicYearId: yearId,
          gradeId: classInput.gradeId,
        }),
        "grade"
      );
      await createDocument(store, classPath(schoolId, yearId, classInput.id), {
        ...classInput,
        schoolId,
        academicYearId: yearId,
        createdByUid: actorUid,
        updatedByUid: actorUid,
        schemaVersion: FIRESTORE_SCHOOL_SCHEMA_VERSION,
      });
    },

    async update(schoolId, yearId, classId, patch, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(yearId);
      assertEntityId(classId, "classId");
      assertActorUid(actorUid);
      await requireYear(store, schoolId, yearId);
      const path = classPath(schoolId, yearId, classId);
      const snapshot = await readDocument(store, path);
      if (!snapshot) throw new FirestoreSchemaValidationError("Không tìm thấy class để cập nhật.");
      const existing = parseSnapshot(
        snapshot,
        classId,
        (data) => parseClassDocument(data, { schoolId, academicYearId: yearId, classId }),
        "class"
      );
      const fields = strictPatch(patch, "class update", [
        "code",
        "name",
        "status",
        "homeroomAssignmentId",
        "roomNumber",
      ]);
      parseClassDocument({ ...existing, ...fields, updatedByUid: actorUid }, {
        schoolId,
        academicYearId: yearId,
        classId,
      });
      await updateDocument(store, path, { ...fields, updatedByUid: actorUid });
    },
  };
}

async function requireSchool(store: FirestoreDocumentStore): Promise<SchoolDocument> {
  const school = await getProjectSchool(store);
  if (!school) throw new FirestoreSchemaValidationError("Không tìm thấy school đã yêu cầu.");
  return school;
}

async function getAcademicYearAtPathIfSchoolExists(
  store: FirestoreDocumentStore,
  schoolId: string,
  yearId: string
): Promise<AcademicYearDocument | null> {
  if (!(await getProjectSchool(store))) return null;
  return getAcademicYearAtPath(store, schoolId, yearId);
}

export function createFirestoreDocumentStore(db: Firestore): FirestoreDocumentStore {
  return {
    async getDocument(path) {
      const snapshot = await getDoc(doc(db, path.join("/")));
      return snapshot.exists()
        ? { documentId: snapshot.id, data: snapshot.data() }
        : null;
    },

    async listDocuments(path) {
      const snapshot = await getDocs(collection(db, path.join("/")));
      return snapshot.docs.map((document) => ({
        documentId: document.id,
        data: document.data(),
      }));
    },

    async createDocument(path, fields) {
      const reference = doc(db, path.join("/"));
      await runTransaction(db, async (transaction) => {
        const existing = await transaction.get(reference);
        if (existing.exists()) throw new Error("Document already exists; overwrite is not allowed.");
        const data: DocumentData = {
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        transaction.set(reference, data);
      });
    },

    async updateDocument(path, fields) {
      const reference = doc(db, path.join("/"));
      await runTransaction(db, async (transaction) => {
        const existing = await transaction.get(reference);
        if (!existing.exists()) throw new Error("Document does not exist.");
        const data: DocumentData = {
          ...fields,
          updatedAt: serverTimestamp(),
        };
        transaction.update(reference, data);
      });
    },
  };
}
