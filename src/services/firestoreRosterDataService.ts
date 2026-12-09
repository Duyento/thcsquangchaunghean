import { Timestamp } from "firebase/firestore";
import {
  FirestoreSchemaValidationError,
  assertAcademicYearId,
  gradeIdForLevel,
  parseAcademicYearDocument,
  parseClassDocument,
  parseGradeDocument,
  parseSchoolDocument,
  PROJECT_SCHOOL,
  type AcademicYearDocument,
  type ClassDocument,
  type GradeDocument,
} from "../types/firestoreSchoolData";
import {
  parseEnrollmentCreateInput,
  parseEnrollmentDocument,
  parseEnrollmentFinishInput,
  parseEnrollmentTransferInput,
  parseCurrentEnrollmentIndexDocument,
  parseStudentCodeChangeInput,
  parseStudentCodeRegistryDocument,
  parseStaffCreateInput,
  parseStaffDocument,
  parseStudentCodeHistoryDocument,
  parseStudentCreateInput,
  parseStudentDocument,
  normalizeStudentCode,
  parseTeachingAssignmentCreateInput,
  parseTeachingAssignmentDocument,
  parseTeacherScopeDocument,
  teachingAssignmentId,
  type EnrollmentCreateInput,
  type EnrollmentDocument,
  type EnrollmentFinishInput,
  type EnrollmentTransferInput,
  type CurrentEnrollmentIndexDocument,
  type StaffCreateInput,
  type StaffDocument,
  type StaffUpdateInput,
  type StudentCodeHistoryDocument,
  type StudentCodeChangeInput,
  type StudentCodeRegistryDocument,
  type StudentCreateInput,
  type StudentDocument,
  type StudentUpdateInput,
  type TeacherScope,
  type TeacherScopeDocument,
  type TeachingAssignmentCreateInput,
  type TeachingAssignmentDocument,
  type TeachingAssignmentUpdateInput,
} from "../types/firestoreRosterData";
import {
  FirestoreDataServiceError,
  type FirestoreDocumentSnapshot,
  type FirestoreDocumentStore,
} from "./firestoreSchoolDataService";
import {
  FirestoreRosterTransactionError,
  type FirestoreRosterTransaction,
  type FirestoreRosterTransactionStore,
} from "./firestoreRosterTransactionStore";

export interface StudentService {
  get(schoolId: string, studentId: string): Promise<StudentDocument | null>;
  list(schoolId: string): Promise<StudentDocument[]>;
  create(schoolId: string, input: StudentCreateInput, actorUid: string): Promise<void>;
  update(schoolId: string, studentId: string, patch: StudentUpdateInput, actorUid: string): Promise<void>;
}

export interface StaffService {
  get(schoolId: string, staffId: string): Promise<StaffDocument | null>;
  list(schoolId: string): Promise<StaffDocument[]>;
  create(schoolId: string, input: StaffCreateInput, actorUid: string): Promise<void>;
  update(schoolId: string, staffId: string, patch: StaffUpdateInput, actorUid: string): Promise<void>;
}

export interface EnrollmentService {
  get(schoolId: string, academicYearId: string, enrollmentId: string): Promise<EnrollmentDocument | null>;
  list(schoolId: string, academicYearId: string): Promise<EnrollmentDocument[]>;
  create(
    schoolId: string,
    academicYearId: string,
    input: EnrollmentCreateInput,
    actorUid: string
  ): Promise<void>;
  transfer(
    schoolId: string,
    academicYearId: string,
    input: EnrollmentTransferInput,
    actorUid: string
  ): Promise<void>;
  finish(
    schoolId: string,
    academicYearId: string,
    input: EnrollmentFinishInput,
    actorUid: string
  ): Promise<void>;
  changeStudentCode(
    schoolId: string,
    academicYearId: string,
    input: StudentCodeChangeInput,
    actorUid: string
  ): Promise<void>;
}

export interface StudentCodeHistoryService {
  list(schoolId: string, studentId: string): Promise<StudentCodeHistoryDocument[]>;
}

export interface TeachingAssignmentService {
  get(schoolId: string, academicYearId: string, assignmentId: string): Promise<TeachingAssignmentDocument | null>;
  list(schoolId: string, academicYearId: string): Promise<TeachingAssignmentDocument[]>;
  create(
    schoolId: string,
    academicYearId: string,
    input: TeachingAssignmentCreateInput,
    actorUid: string
  ): Promise<void>;
  update(
    schoolId: string,
    academicYearId: string,
    assignmentId: string,
    patch: TeachingAssignmentUpdateInput,
    actorUid: string
  ): Promise<void>;
}

export interface TeacherScopeService {
  get(schoolId: string, academicYearId: string, teacherUid: string): Promise<TeacherScope | null>;
  list(schoolId: string, academicYearId: string): Promise<TeacherScope[]>;
}

export type FirebaseAuthUidVerifier = (uid: string) => Promise<boolean>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertSchoolId(schoolId: string): string {
  if (schoolId !== PROJECT_SCHOOL.id) {
    throw new FirestoreSchemaValidationError("schoolId không khớp trường của dự án.");
  }
  return schoolId;
}

function assertId(id: string, label: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new FirestoreSchemaValidationError(`${label} không phải document ID hợp lệ.`);
  }
  return id;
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

function schoolPath(schoolId: string): string[] {
  return ["schools", assertSchoolId(schoolId)];
}

function studentCollectionPath(schoolId: string): string[] {
  return [...schoolPath(schoolId), "students"];
}

function studentPath(schoolId: string, studentId: string): string[] {
  return [...studentCollectionPath(schoolId), assertId(studentId, "studentId")];
}

function staffCollectionPath(schoolId: string): string[] {
  return [...schoolPath(schoolId), "staff"];
}

function staffPath(schoolId: string, staffId: string): string[] {
  return [...staffCollectionPath(schoolId), assertId(staffId, "staffId")];
}

function yearPath(schoolId: string, yearId: string): string[] {
  return [...schoolPath(schoolId), "academicYears", assertAcademicYearId(yearId)];
}

function enrollmentCollectionPath(schoolId: string, yearId: string): string[] {
  return [...yearPath(schoolId, yearId), "enrollments"];
}

function enrollmentPath(schoolId: string, yearId: string, enrollmentId: string): string[] {
  return [...enrollmentCollectionPath(schoolId, yearId), assertId(enrollmentId, "enrollmentId")];
}

function codeHistoryCollectionPath(schoolId: string, studentId: string): string[] {
  return [...studentPath(schoolId, studentId), "studentCodeHistory"];
}

function codeHistoryPath(schoolId: string, studentId: string, historyId: string): string[] {
  return [...codeHistoryCollectionPath(schoolId, studentId), assertId(historyId, "historyId")];
}

function assignmentCollectionPath(schoolId: string, yearId: string): string[] {
  return [...yearPath(schoolId, yearId), "teachingAssignments"];
}

function assignmentPath(schoolId: string, yearId: string, assignmentId: string): string[] {
  return [...assignmentCollectionPath(schoolId, yearId), assertId(assignmentId, "assignmentId")];
}

function studentCodeRegistryPath(
  schoolId: string,
  yearId: string,
  normalizedCodeKey: string
): string[] {
  return [
    ...yearPath(schoolId, yearId),
    "studentCodeRegistry",
    assertId(normalizedCodeKey, "normalizedCodeKey"),
  ];
}

function currentEnrollmentIndexPath(schoolId: string, yearId: string, studentId: string): string[] {
  return [...yearPath(schoolId, yearId), "currentEnrollmentIndex", assertId(studentId, "studentId")];
}

function teacherScopePath(schoolId: string, yearId: string, teacherUid: string): string[] {
  return [...yearPath(schoolId, yearId), "teacherScopes", assertId(teacherUid, "teacherUid")];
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

function readDocument(store: FirestoreDocumentStore, path: readonly string[]) {
  return storeCall("read", path, () => store.getDocument(path));
}

function listDocuments(store: FirestoreDocumentStore, path: readonly string[]) {
  return storeCall("list", path, () => store.listDocuments(path));
}

function createDocument(
  store: FirestoreDocumentStore,
  path: readonly string[],
  fields: Record<string, unknown>
): Promise<void> {
  return storeCall("create", path, () => store.createDocument(path, fields));
}

function updateDocument(
  store: FirestoreDocumentStore,
  path: readonly string[],
  fields: Record<string, unknown>
): Promise<void> {
  return storeCall("update", path, () => store.updateDocument(path, fields));
}

async function transactionCall<T>(
  store: FirestoreRosterTransactionStore,
  paths: readonly (readonly string[])[],
  callback: (transaction: FirestoreRosterTransaction) => Promise<T>
): Promise<T> {
  try {
    return await store.runTransaction(callback);
  } catch (error) {
    if (error instanceof FirestoreSchemaValidationError
      || error instanceof FirestoreRosterTransactionError) {
      throw error;
    }
    throw new FirestoreRosterTransactionError(paths, error);
  }
}

function parseTransactionSnapshot<T>(
  snapshot: FirestoreDocumentSnapshot | null,
  expectedId: string,
  parser: (value: unknown) => T,
  label: string
): T | null {
  if (!snapshot) return null;
  return parseSnapshot(snapshot, expectedId, parser, label);
}

function strictPatch<T extends object>(
  value: T,
  name: string,
  allowed: readonly string[]
): T {
  if (!isRecord(value) || Object.keys(value).length === 0) {
    throw new FirestoreSchemaValidationError(`${name} phải có ít nhất một trường cập nhật.`);
  }
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new FirestoreSchemaValidationError(`${name} chứa trường bất biến hoặc không được hỗ trợ.`);
  }
  return value;
}

function parseSnapshot<T>(
  snapshot: FirestoreDocumentSnapshot,
  expectedId: string,
  parser: (value: unknown) => T,
  label: string
): T {
  if (snapshot.documentId !== expectedId) {
    throw new FirestoreSchemaValidationError(`${label} document ID không khớp đường dẫn.`);
  }
  const parsed = parser(snapshot.data);
  if (!isRecord(parsed) || parsed.id !== expectedId) {
    throw new FirestoreSchemaValidationError(`${label} id không khớp document ID.`);
  }
  return parsed;
}

async function getProjectSchool(store: FirestoreDocumentStore) {
  const path = schoolPath(PROJECT_SCHOOL.id);
  const snapshot = await readDocument(store, path);
  return snapshot
    ? parseSnapshot(snapshot, PROJECT_SCHOOL.id, parseSchoolDocument, "school")
    : null;
}

async function getYear(
  store: FirestoreDocumentStore,
  schoolId: string,
  academicYearId: string
): Promise<AcademicYearDocument | null> {
  if (!(await getProjectSchool(store))) return null;
  const path = yearPath(schoolId, academicYearId);
  const snapshot = await readDocument(store, path);
  return snapshot
    ? parseSnapshot(
      snapshot,
      academicYearId,
      (data) => parseAcademicYearDocument(data, { schoolId, academicYearId }),
      "academicYear"
    )
    : null;
}

async function requireYear(
  store: FirestoreDocumentStore,
  schoolId: string,
  academicYearId: string
): Promise<AcademicYearDocument> {
  const year = await getYear(store, schoolId, academicYearId);
  if (!year) throw new FirestoreSchemaValidationError("Không tìm thấy academicYearId đã yêu cầu.");
  return year;
}

async function getStudent(
  store: FirestoreDocumentStore,
  schoolId: string,
  studentId: string
): Promise<StudentDocument | null> {
  if (!(await getProjectSchool(store))) return null;
  const snapshot = await readDocument(store, studentPath(schoolId, studentId));
  return snapshot
    ? parseSnapshot(
      snapshot,
      studentId,
      (data) => parseStudentDocument(data, { schoolId, studentId }),
      "student"
    )
    : null;
}

async function getStaff(
  store: FirestoreDocumentStore,
  schoolId: string,
  staffId: string
): Promise<StaffDocument | null> {
  if (!(await getProjectSchool(store))) return null;
  const snapshot = await readDocument(store, staffPath(schoolId, staffId));
  return snapshot
    ? parseSnapshot(
      snapshot,
      staffId,
      (data) => parseStaffDocument(data, { schoolId, staffId }),
      "staff"
    )
    : null;
}

async function requireClass(
  store: FirestoreDocumentStore,
  schoolId: string,
  yearId: string,
  classId: string
): Promise<ClassDocument> {
  const path = [...yearPath(schoolId, yearId), "classes", assertId(classId, "classId")];
  const snapshot = await readDocument(store, path);
  if (!snapshot) throw new FirestoreSchemaValidationError("Không tìm thấy class trong school/year đã yêu cầu.");
  return parseSnapshot(
    snapshot,
    classId,
    (data) => parseClassDocument(data, { schoolId, academicYearId: yearId, classId }),
    "class"
  );
}

async function requireGrade(
  store: FirestoreDocumentStore,
  schoolId: string,
  yearId: string,
  gradeId: string
): Promise<GradeDocument> {
  const path = [...yearPath(schoolId, yearId), "grades", assertId(gradeId, "gradeId")];
  const snapshot = await readDocument(store, path);
  if (!snapshot) throw new FirestoreSchemaValidationError("Không tìm thấy grade trong school/year đã yêu cầu.");
  return parseSnapshot(
    snapshot,
    gradeId,
    (data) => parseGradeDocument(data, { schoolId, academicYearId: yearId, gradeId }),
    "grade"
  );
}

function metadataFields(actorUid: string) {
  return {
    createdByUid: actorUid,
    updatedByUid: actorUid,
    schemaVersion: 1,
  };
}

async function transactionRequireYear(
  transaction: FirestoreRosterTransaction,
  schoolId: string,
  academicYearId: string
): Promise<AcademicYearDocument> {
  const schoolSnapshot = await transaction.getDocument(schoolPath(schoolId));
  if (!schoolSnapshot) throw new FirestoreSchemaValidationError("Không tìm thấy school đã yêu cầu.");
  parseSnapshot(schoolSnapshot, schoolId, parseSchoolDocument, "school");

  const snapshot = await transaction.getDocument(yearPath(schoolId, academicYearId));
  if (!snapshot) throw new FirestoreSchemaValidationError("Không tìm thấy academicYearId đã yêu cầu.");
  return parseSnapshot(
    snapshot,
    academicYearId,
    (data) => parseAcademicYearDocument(data, { schoolId, academicYearId }),
    "academicYear"
  );
}

async function transactionRequireStudent(
  transaction: FirestoreRosterTransaction,
  schoolId: string,
  studentId: string
): Promise<StudentDocument> {
  const snapshot = await transaction.getDocument(studentPath(schoolId, studentId));
  if (!snapshot) throw new FirestoreSchemaValidationError("Không tìm thấy student đã yêu cầu.");
  return parseSnapshot(
    snapshot,
    studentId,
    (data) => parseStudentDocument(data, { schoolId, studentId }),
    "student"
  );
}

async function transactionRequireGrade(
  transaction: FirestoreRosterTransaction,
  schoolId: string,
  academicYearId: string,
  gradeId: string
): Promise<GradeDocument> {
  const path = [...yearPath(schoolId, academicYearId), "grades", assertId(gradeId, "gradeId")];
  const snapshot = await transaction.getDocument(path);
  if (!snapshot) throw new FirestoreSchemaValidationError("Không tìm thấy grade trong school/year đã yêu cầu.");
  return parseSnapshot(
    snapshot,
    gradeId,
    (data) => parseGradeDocument(data, { schoolId, academicYearId, gradeId }),
    "grade"
  );
}

async function transactionRequireClass(
  transaction: FirestoreRosterTransaction,
  schoolId: string,
  academicYearId: string,
  classId: string
): Promise<ClassDocument> {
  const path = [...yearPath(schoolId, academicYearId), "classes", assertId(classId, "classId")];
  const snapshot = await transaction.getDocument(path);
  if (!snapshot) throw new FirestoreSchemaValidationError("Không tìm thấy class trong school/year đã yêu cầu.");
  return parseSnapshot(
    snapshot,
    classId,
    (data) => parseClassDocument(data, { schoolId, academicYearId, classId }),
    "class"
  );
}

async function studentCodeKey(value: string): Promise<{ normalizedCode: string; key: string }> {
  const normalizedCode = normalizeStudentCode(value);
  if (!globalThis.crypto?.subtle) {
    throw new FirestoreSchemaValidationError("Môi trường không hỗ trợ SHA-256; từ chối đăng ký studentCode.");
  }
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalizedCode)
  );
  const key = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return { normalizedCode, key };
}

interface LinkedAccountData {
  id: string;
  role: string;
  status: string;
  schoolId: string;
  staffId?: string;
}

async function readLinkedAccount(
  reader: Pick<FirestoreRosterTransaction, "getDocument">,
  uid: string,
  schoolId: string
): Promise<LinkedAccountData | null> {
  const linkSnapshot = await reader.getDocument(["accountLinks", assertId(uid, "uid")]);
  if (!linkSnapshot || !isRecord(linkSnapshot.data)) return null;
  const link = linkSnapshot.data;
  if (
    typeof link.internalAccountId !== "string"
    || !link.internalAccountId.trim()
    || typeof link.role !== "string"
    || typeof link.status !== "string"
    || typeof link.schoolId !== "string"
  ) return null;

  const profileSnapshot = await reader.getDocument(["users", assertId(link.internalAccountId, "internalAccountId")]);
  if (!profileSnapshot || !isRecord(profileSnapshot.data)) return null;
  const profile = profileSnapshot.data;
  if (
    profile.authUid !== uid
    || profile.role !== link.role
    || profile.status !== link.status
    || profile.schoolId !== link.schoolId
    || link.schoolId !== schoolId
    || link.status !== "active"
  ) return null;
  return {
    id: link.internalAccountId,
    role: link.role,
    status: link.status,
    schoolId: link.schoolId,
    ...(typeof profile.staffId === "string" ? { staffId: profile.staffId } : {}),
  };
}

async function requireSchoolAdmin(
  transaction: FirestoreRosterTransaction,
  actorUid: string,
  schoolId: string,
  verifyAuthUid: FirebaseAuthUidVerifier
): Promise<void> {
  if (!(await verifyAuthUid(actorUid))) {
    throw new FirestoreSchemaValidationError("actorUid chưa được xác minh bởi Firebase Auth.");
  }
  const account = await readLinkedAccount(transaction, actorUid, schoolId);
  if (!account || !["admin", "super_admin"].includes(account.role)) {
    throw new FirestoreSchemaValidationError("Chỉ admin đã xác minh mới được quản lý teachingAssignments.");
  }
}

async function requireTeacherIdentity(
  transaction: Pick<FirestoreRosterTransaction, "getDocument">,
  teacherUid: string,
  staffId: string,
  schoolId: string,
  verifyAuthUid: FirebaseAuthUidVerifier
): Promise<void> {
  if (!(await verifyAuthUid(teacherUid))) {
    throw new FirestoreSchemaValidationError("teacherUid chưa được xác minh bởi Firebase Auth.");
  }
  const account = await readLinkedAccount(transaction, teacherUid, schoolId);
  if (!account || account.role !== "teacher" || account.staffId !== staffId) {
    throw new FirestoreSchemaValidationError(
      "teacherUid chưa được xác minh hoặc không liên kết chính xác với staffId."
    );
  }
}

async function transactionReadRegistry(
  transaction: FirestoreRosterTransaction,
  schoolId: string,
  academicYearId: string,
  key: string
): Promise<StudentCodeRegistryDocument | null> {
  const path = studentCodeRegistryPath(schoolId, academicYearId, key);
  const snapshot = await transaction.getDocument(path);
  return parseTransactionSnapshot(
    snapshot,
    key,
    (data) => parseStudentCodeRegistryDocument(data, {
      schoolId,
      academicYearId,
      normalizedCodeKey: key,
    }),
    "studentCodeRegistry"
  );
}

async function transactionReadCurrentIndex(
  transaction: FirestoreRosterTransaction,
  schoolId: string,
  academicYearId: string,
  studentId: string
): Promise<CurrentEnrollmentIndexDocument | null> {
  const path = currentEnrollmentIndexPath(schoolId, academicYearId, studentId);
  const snapshot = await transaction.getDocument(path);
  return parseTransactionSnapshot(
    snapshot,
    studentId,
    (data) => parseCurrentEnrollmentIndexDocument(data, { schoolId, academicYearId, studentId }),
    "currentEnrollmentIndex"
  );
}

function assertRegistryAndIndexAgree(
  registry: StudentCodeRegistryDocument,
  currentIndex: CurrentEnrollmentIndexDocument | null,
  studentId: string,
  codeKey: string
): void {
  if (registry.studentId !== studentId) {
    throw new FirestoreSchemaValidationError("studentCode đã được đăng ký cho studentId khác.");
  }
  if (registry.currentEnrollmentId !== (currentIndex?.currentEnrollmentId ?? null)) {
    throw new FirestoreSchemaValidationError("studentCodeRegistry và currentEnrollmentIndex không nhất quán.");
  }
  if (
    currentIndex?.currentEnrollmentId
    && currentIndex.normalizedCodeKey !== codeKey
  ) {
    throw new FirestoreSchemaValidationError("Học sinh đang có enrollment hiện hành với studentCode khác.");
  }
}

export function createStudentService(store: FirestoreDocumentStore): StudentService {
  return {
    async get(schoolId, studentId) {
      assertSchoolId(schoolId);
      assertId(studentId, "studentId");
      if (!(await getProjectSchool(store))) return null;
      return getStudent(store, schoolId, studentId);
    },

    async list(schoolId) {
      assertSchoolId(schoolId);
      if (!(await getProjectSchool(store))) return [];
      const path = studentCollectionPath(schoolId);
      const snapshots = await listDocuments(store, path);
      return snapshots.map((snapshot) =>
        parseSnapshot(
          snapshot,
          snapshot.documentId,
          (data) => parseStudentDocument(data, { schoolId, studentId: snapshot.documentId }),
          "student"
        )
      );
    },

    async create(schoolId, input, actorUid) {
      assertSchoolId(schoolId);
      assertActorUid(actorUid);
      if (!(await getProjectSchool(store))) {
        throw new FirestoreSchemaValidationError("Không tìm thấy school đã yêu cầu.");
      }
      const student = parseStudentCreateInput(input);
      await createDocument(store, studentPath(schoolId, student.id), {
        ...student,
        schoolId,
        ...metadataFields(actorUid),
      });
    },

    async update(schoolId, studentId, patch, actorUid) {
      assertSchoolId(schoolId);
      assertId(studentId, "studentId");
      assertActorUid(actorUid);
      const existing = await getStudent(store, schoolId, studentId);
      if (!existing) throw new FirestoreSchemaValidationError("Không tìm thấy student để cập nhật.");
      const fields = strictPatch(patch, "student update", ["fullName", "status", "dateOfBirth", "gender"]);
      parseStudentDocument({ ...existing, ...fields, updatedByUid: actorUid }, { schoolId, studentId });
      await updateDocument(store, studentPath(schoolId, studentId), { ...fields, updatedByUid: actorUid });
    },
  };
}

export function createStaffService(store: FirestoreDocumentStore): StaffService {
  return {
    async get(schoolId, staffId) {
      assertSchoolId(schoolId);
      assertId(staffId, "staffId");
      if (!(await getProjectSchool(store))) return null;
      return getStaff(store, schoolId, staffId);
    },

    async list(schoolId) {
      assertSchoolId(schoolId);
      if (!(await getProjectSchool(store))) return [];
      const path = staffCollectionPath(schoolId);
      const snapshots = await listDocuments(store, path);
      return snapshots.map((snapshot) =>
        parseSnapshot(
          snapshot,
          snapshot.documentId,
          (data) => parseStaffDocument(data, { schoolId, staffId: snapshot.documentId }),
          "staff"
        )
      );
    },

    async create(schoolId, input, actorUid) {
      assertSchoolId(schoolId);
      assertActorUid(actorUid);
      if (!(await getProjectSchool(store))) {
        throw new FirestoreSchemaValidationError("Không tìm thấy school đã yêu cầu.");
      }
      const staff = parseStaffCreateInput(input);
      await createDocument(store, staffPath(schoolId, staff.staffId), {
        ...staff,
        id: staff.staffId,
        schoolId,
        ...metadataFields(actorUid),
      });
    },

    async update(schoolId, staffId, patch, actorUid) {
      assertSchoolId(schoolId);
      assertId(staffId, "staffId");
      assertActorUid(actorUid);
      const existing = await getStaff(store, schoolId, staffId);
      if (!existing) throw new FirestoreSchemaValidationError("Không tìm thấy staff để cập nhật.");
      const fields = strictPatch(patch, "staff update", ["fullName", "status", "email", "subject", "phone"]);
      parseStaffDocument({ ...existing, ...fields, updatedByUid: actorUid }, { schoolId, staffId });
      await updateDocument(store, staffPath(schoolId, staffId), { ...fields, updatedByUid: actorUid });
    },
  };
}

export function createEnrollmentService(store: FirestoreRosterTransactionStore): EnrollmentService {
  return {
    async get(schoolId, academicYearId, enrollmentId) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      assertId(enrollmentId, "enrollmentId");
      if (!(await getYear(store, schoolId, academicYearId))) return null;
      const path = enrollmentPath(schoolId, academicYearId, enrollmentId);
      const snapshot = await readDocument(store, path);
      return snapshot
        ? parseSnapshot(
          snapshot,
          enrollmentId,
          (data) => parseEnrollmentDocument(data, { schoolId, academicYearId, enrollmentId }),
          "enrollment"
        )
        : null;
    },

    async list(schoolId, academicYearId) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      if (!(await getYear(store, schoolId, academicYearId))) return [];
      const path = enrollmentCollectionPath(schoolId, academicYearId);
      const snapshots = await listDocuments(store, path);
      return snapshots.map((snapshot) =>
        parseSnapshot(
          snapshot,
          snapshot.documentId,
          (data) => parseEnrollmentDocument(data, {
            schoolId,
            academicYearId,
            enrollmentId: snapshot.documentId,
          }),
          "enrollment"
        )
      );
    },

    async create(schoolId, academicYearId, input, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      assertActorUid(actorUid);
      const enrollment = parseEnrollmentCreateInput(input);
      if (enrollment.enrollmentStatus !== "active" || enrollment.endDate) {
        throw new FirestoreSchemaValidationError("Enrollment mới phải ở trạng thái active và chưa có endDate.");
      }
      if (enrollment.startDate.toMillis() > Date.now()) {
        throw new FirestoreSchemaValidationError("Enrollment active không được có startDate trong tương lai.");
      }
      const { normalizedCode, key } = await studentCodeKey(enrollment.studentCodeAtEnrollment);
      const registryPath = studentCodeRegistryPath(schoolId, academicYearId, key);
      const currentIndexPath = currentEnrollmentIndexPath(schoolId, academicYearId, enrollment.studentId);
      const documentPath = enrollmentPath(schoolId, academicYearId, enrollment.id);
      const historyPath = enrollment.codeHistory
        ? codeHistoryPath(schoolId, enrollment.studentId, enrollment.codeHistory.id)
        : null;
      const { codeHistory, ...enrollmentFields } = enrollment;

      await transactionCall(store, [registryPath, currentIndexPath, documentPath, ...(historyPath ? [historyPath] : [])], async (transaction) => {
        await transactionRequireYear(transaction, schoolId, academicYearId);
        const student = await transactionRequireStudent(transaction, schoolId, enrollment.studentId);
        if (student.status !== "active") {
          throw new FirestoreSchemaValidationError("Không thể tạo enrollment cho student không hoạt động.");
        }
        const grade = await transactionRequireGrade(transaction, schoolId, academicYearId, enrollment.gradeId);
        const classroom = await transactionRequireClass(transaction, schoolId, academicYearId, enrollment.classId);
        if (classroom.gradeId !== grade.id || classroom.gradeId !== gradeIdForLevel(grade.level)) {
          throw new FirestoreSchemaValidationError("gradeId không khớp khối của classId.");
        }

        const registry = await transactionReadRegistry(transaction, schoolId, academicYearId, key);
        const currentIndex = await transactionReadCurrentIndex(
          transaction,
          schoolId,
          academicYearId,
          enrollment.studentId
        );
        const existingEnrollment = await transaction.getDocument(documentPath);
        const historySnapshot = historyPath ? await transaction.getDocument(historyPath) : null;
        if (existingEnrollment) {
          throw new FirestoreSchemaValidationError("Enrollment ID đã tồn tại.");
        }
        if (registry && registry.normalizedCode !== normalizedCode) {
          throw new FirestoreSchemaValidationError("normalizedCodeKey đã trỏ tới mã khác.");
        }
        if (registry && registry.studentId !== enrollment.studentId) {
          throw new FirestoreSchemaValidationError("studentCode đã được đăng ký cho studentId khác.");
        }
        if (registry?.currentEnrollmentId) {
          throw new FirestoreSchemaValidationError("studentCode đang có enrollment hiện hành; hãy dùng transfer.");
        }
        if (currentIndex?.currentEnrollmentId) {
          throw new FirestoreSchemaValidationError("Student đã có enrollment hiện hành trong năm học này.");
        }
        if (registry && currentIndex?.normalizedCodeKey && currentIndex.normalizedCodeKey !== key) {
          throw new FirestoreSchemaValidationError("Student đang gắn với studentCode khác trong năm học này.");
        }
        if (!registry && !enrollment.codeHistory) {
          throw new FirestoreSchemaValidationError("Đăng ký studentCode mới phải kèm lịch sử mã xác thực.");
        }
        if (registry && enrollment.codeHistory) {
          throw new FirestoreSchemaValidationError("Không tạo lịch sử mã mới khi studentCode không thay đổi.");
        }
        if (historySnapshot) {
          throw new FirestoreSchemaValidationError("studentCodeHistory ID đã tồn tại.");
        }

        const actorFields = metadataFields(actorUid);
        transaction.createDocument(documentPath, {
          ...enrollmentFields,
          schoolId,
          academicYearId,
          ...actorFields,
        });
        if (registry) {
          assertRegistryAndIndexAgree(registry, currentIndex, enrollment.studentId, key);
          transaction.updateDocument(registryPath, {
            currentEnrollmentId: enrollment.id,
            updatedByUid: actorUid,
          });
        } else {
          transaction.createDocument(registryPath, {
            id: key,
            normalizedCodeKey: key,
            normalizedCode,
            schoolId,
            academicYearId,
            studentId: enrollment.studentId,
            currentEnrollmentId: enrollment.id,
            ...actorFields,
          });
        }
        if (currentIndex) {
          transaction.updateDocument(currentIndexPath, {
            currentEnrollmentId: enrollment.id,
            normalizedCodeKey: key,
            updatedByUid: actorUid,
          });
        } else {
          transaction.createDocument(currentIndexPath, {
            id: enrollment.studentId,
            schoolId,
            academicYearId,
            studentId: enrollment.studentId,
            currentEnrollmentId: enrollment.id,
            normalizedCodeKey: key,
            ...actorFields,
          });
        }
        if (codeHistory && historyPath) {
          transaction.createDocument(historyPath, {
            id: codeHistory.id,
            schoolId,
            studentId: enrollment.studentId,
            studentCode: enrollment.studentCodeAtEnrollment,
            academicYearId,
            appliedAt: codeHistory.appliedAt,
            source: codeHistory.source,
            ...actorFields,
          });
        }
      });
    },

    async transfer(schoolId, academicYearId, input, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      assertActorUid(actorUid);
      const transfer = parseEnrollmentTransferInput(input);
      if (transfer.oldEnrollmentId === transfer.newEnrollmentId) {
        throw new FirestoreSchemaValidationError("Transfer phải tạo enrollmentId mới.");
      }
      const oldPath = enrollmentPath(schoolId, academicYearId, transfer.oldEnrollmentId);
      const newPath = enrollmentPath(schoolId, academicYearId, transfer.newEnrollmentId);

      await transactionCall(store, [oldPath, newPath], async (transaction) => {
        await transactionRequireYear(transaction, schoolId, academicYearId);
        const oldSnapshot = await transaction.getDocument(oldPath);
        const oldEnrollment = parseTransactionSnapshot(
          oldSnapshot,
          transfer.oldEnrollmentId,
          (data) => parseEnrollmentDocument(data, { schoolId, academicYearId }),
          "enrollment"
        );
        if (!oldEnrollment || oldEnrollment.enrollmentStatus !== "active") {
          throw new FirestoreSchemaValidationError("Enrollment cũ không tồn tại hoặc không active.");
        }
        if (transfer.startDate.toMillis() < oldEnrollment.startDate.toMillis()) {
          throw new FirestoreSchemaValidationError("Ngày transfer không được trước startDate enrollment cũ.");
        }
        const student = await transactionRequireStudent(transaction, schoolId, oldEnrollment.studentId);
        if (student.status !== "active") {
          throw new FirestoreSchemaValidationError("Không thể chuyển lớp cho student không hoạt động.");
        }
        const grade = await transactionRequireGrade(transaction, schoolId, academicYearId, transfer.gradeId);
        const classroom = await transactionRequireClass(transaction, schoolId, academicYearId, transfer.classId);
        if (classroom.gradeId !== grade.id || classroom.gradeId !== gradeIdForLevel(grade.level)) {
          throw new FirestoreSchemaValidationError("gradeId không khớp khối của classId.");
        }

        const { key } = await studentCodeKey(oldEnrollment.studentCodeAtEnrollment);
        const registryPath = studentCodeRegistryPath(schoolId, academicYearId, key);
        const indexPath = currentEnrollmentIndexPath(schoolId, academicYearId, oldEnrollment.studentId);
        const registry = await transactionReadRegistry(transaction, schoolId, academicYearId, key);
        const currentIndex = await transactionReadCurrentIndex(
          transaction,
          schoolId,
          academicYearId,
          oldEnrollment.studentId
        );
        const newSnapshot = await transaction.getDocument(newPath);
        if (newSnapshot) throw new FirestoreSchemaValidationError("Enrollment mới đã tồn tại.");
        if (!registry || !currentIndex) {
          throw new FirestoreSchemaValidationError("Thiếu registry hoặc currentEnrollmentIndex; transfer bị từ chối.");
        }
        assertRegistryAndIndexAgree(registry, currentIndex, oldEnrollment.studentId, key);
        if (
          registry.currentEnrollmentId !== oldEnrollment.id
          || currentIndex.currentEnrollmentId !== oldEnrollment.id
          || currentIndex.normalizedCodeKey !== key
        ) {
          throw new FirestoreSchemaValidationError("Enrollment cũ không còn là enrollment hiện hành.");
        }

        const fields = metadataFields(actorUid);
        transaction.updateDocument(oldPath, {
          enrollmentStatus: "transferred",
          endDate: transfer.startDate,
          updatedByUid: actorUid,
        });
        transaction.createDocument(newPath, {
          id: transfer.newEnrollmentId,
          studentId: oldEnrollment.studentId,
          schoolId,
          academicYearId,
          gradeId: transfer.gradeId,
          classId: transfer.classId,
          studentCodeAtEnrollment: oldEnrollment.studentCodeAtEnrollment,
          enrollmentStatus: "active",
          startDate: transfer.startDate,
          ...fields,
        });
        transaction.updateDocument(registryPath, {
          currentEnrollmentId: transfer.newEnrollmentId,
          updatedByUid: actorUid,
        });
        transaction.updateDocument(indexPath, {
          currentEnrollmentId: transfer.newEnrollmentId,
          updatedByUid: actorUid,
        });
      });
    },

    async finish(schoolId, academicYearId, input, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      assertActorUid(actorUid);
      const finish = parseEnrollmentFinishInput(input);
      const documentPath = enrollmentPath(schoolId, academicYearId, finish.enrollmentId);

      await transactionCall(store, [documentPath], async (transaction) => {
        await transactionRequireYear(transaction, schoolId, academicYearId);
        const snapshot = await transaction.getDocument(documentPath);
        const enrollment = parseTransactionSnapshot(
          snapshot,
          finish.enrollmentId,
          (data) => parseEnrollmentDocument(data, { schoolId, academicYearId }),
          "enrollment"
        );
        if (!enrollment || enrollment.enrollmentStatus !== "active") {
          throw new FirestoreSchemaValidationError("Enrollment không tồn tại hoặc không active.");
        }
        if (finish.endDate.toMillis() < enrollment.startDate.toMillis()) {
          throw new FirestoreSchemaValidationError("endDate không được trước startDate.");
        }
        const { key } = await studentCodeKey(enrollment.studentCodeAtEnrollment);
        const registryPath = studentCodeRegistryPath(schoolId, academicYearId, key);
        const indexPath = currentEnrollmentIndexPath(schoolId, academicYearId, enrollment.studentId);
        const registry = await transactionReadRegistry(transaction, schoolId, academicYearId, key);
        const currentIndex = await transactionReadCurrentIndex(
          transaction,
          schoolId,
          academicYearId,
          enrollment.studentId
        );
        if (!registry || !currentIndex) {
          throw new FirestoreSchemaValidationError("Thiếu registry hoặc currentEnrollmentIndex; finish bị từ chối.");
        }
        assertRegistryAndIndexAgree(registry, currentIndex, enrollment.studentId, key);
        if (registry.currentEnrollmentId !== enrollment.id || currentIndex.currentEnrollmentId !== enrollment.id) {
          throw new FirestoreSchemaValidationError("Enrollment không còn là enrollment hiện hành.");
        }

        transaction.updateDocument(documentPath, {
          enrollmentStatus: finish.enrollmentStatus,
          endDate: finish.endDate,
          updatedByUid: actorUid,
        });
        transaction.updateDocument(registryPath, {
          currentEnrollmentId: null,
          updatedByUid: actorUid,
        });
        transaction.updateDocument(indexPath, {
          currentEnrollmentId: null,
          normalizedCodeKey: null,
          updatedByUid: actorUid,
        });
      });
    },

    async changeStudentCode(schoolId, academicYearId, input, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      assertActorUid(actorUid);
      const change = parseStudentCodeChangeInput(input);
      const { normalizedCode: newNormalizedCode, key: newKey } = await studentCodeKey(change.studentCode);
      const enrollmentPathValue = enrollmentPath(schoolId, academicYearId, change.enrollmentId);

      await transactionCall(store, [enrollmentPathValue], async (transaction) => {
        await transactionRequireYear(transaction, schoolId, academicYearId);
        const enrollmentSnapshot = await transaction.getDocument(enrollmentPathValue);
        const enrollment = parseTransactionSnapshot(
          enrollmentSnapshot,
          change.enrollmentId,
          (data) => parseEnrollmentDocument(data, { schoolId, academicYearId }),
          "enrollment"
        );
        if (!enrollment || enrollment.enrollmentStatus !== "active") {
          throw new FirestoreSchemaValidationError("Chỉ enrollment hiện hành mới được điều chỉnh mã.");
        }
        const { normalizedCode: oldNormalizedCode, key: oldKey } = await studentCodeKey(
          enrollment.studentCodeAtEnrollment
        );
        if (oldKey === newKey) {
          throw new FirestoreSchemaValidationError("Mã mới trùng mã hiện tại sau chuẩn hóa.");
        }
        const oldRegistryPath = studentCodeRegistryPath(schoolId, academicYearId, oldKey);
        const newRegistryPath = studentCodeRegistryPath(schoolId, academicYearId, newKey);
        const indexPath = currentEnrollmentIndexPath(schoolId, academicYearId, enrollment.studentId);
        const historyPath = codeHistoryPath(schoolId, enrollment.studentId, change.history.id);
        const oldRegistry = await transactionReadRegistry(transaction, schoolId, academicYearId, oldKey);
        const newRegistry = await transactionReadRegistry(transaction, schoolId, academicYearId, newKey);
        const currentIndex = await transactionReadCurrentIndex(
          transaction,
          schoolId,
          academicYearId,
          enrollment.studentId
        );
        const historySnapshot = await transaction.getDocument(historyPath);
        if (!oldRegistry || !currentIndex) {
          throw new FirestoreSchemaValidationError("Thiếu registry hoặc currentEnrollmentIndex; đổi mã bị từ chối.");
        }
        assertRegistryAndIndexAgree(oldRegistry, currentIndex, enrollment.studentId, oldKey);
        if (oldRegistry.currentEnrollmentId !== enrollment.id || currentIndex.currentEnrollmentId !== enrollment.id) {
          throw new FirestoreSchemaValidationError("Enrollment không còn là enrollment hiện hành.");
        }
        if (newRegistry && newRegistry.studentId !== enrollment.studentId) {
          throw new FirestoreSchemaValidationError("Mã mới đã thuộc studentId khác; không được chuyển quyền sở hữu.");
        }
        if (newRegistry?.currentEnrollmentId) {
          throw new FirestoreSchemaValidationError("Mã mới đang có enrollment hiện hành.");
        }
        if (historySnapshot) throw new FirestoreSchemaValidationError("studentCodeHistory ID đã tồn tại.");
        if (oldRegistry.normalizedCode !== oldNormalizedCode) {
          throw new FirestoreSchemaValidationError("Registry cũ không khớp mã enrollment.");
        }
        if (newRegistry && newRegistry.normalizedCode !== newNormalizedCode) {
          throw new FirestoreSchemaValidationError("normalizedCodeKey đã trỏ tới mã khác.");
        }

        const historyFields = {
          id: change.history.id,
          schoolId,
          studentId: enrollment.studentId,
          studentCode: change.studentCode,
          academicYearId,
          appliedAt: change.history.appliedAt,
          source: change.history.source,
          ...metadataFields(actorUid),
        };
        if (newRegistry) {
          transaction.updateDocument(newRegistryPath, {
            currentEnrollmentId: enrollment.id,
            updatedByUid: actorUid,
          });
        } else {
          transaction.createDocument(newRegistryPath, {
            id: newKey,
            normalizedCodeKey: newKey,
            normalizedCode: newNormalizedCode,
            schoolId,
            academicYearId,
            studentId: enrollment.studentId,
            currentEnrollmentId: enrollment.id,
            ...metadataFields(actorUid),
          });
        }
        transaction.updateDocument(oldRegistryPath, {
          currentEnrollmentId: null,
          updatedByUid: actorUid,
        });
        transaction.updateDocument(indexPath, {
          normalizedCodeKey: newKey,
          updatedByUid: actorUid,
        });
        transaction.updateDocument(enrollmentPathValue, {
          studentCodeAtEnrollment: change.studentCode,
          updatedByUid: actorUid,
        });
        transaction.createDocument(historyPath, historyFields);
      });
    },
  };
}

export function createStudentCodeHistoryService(store: FirestoreDocumentStore): StudentCodeHistoryService {
  return {
    async list(schoolId, studentId) {
      assertSchoolId(schoolId);
      assertId(studentId, "studentId");
      if (!(await getStudent(store, schoolId, studentId))) return [];
      const path = codeHistoryCollectionPath(schoolId, studentId);
      const snapshots = await listDocuments(store, path);
      return snapshots.map((snapshot) =>
        parseSnapshot(
          snapshot,
          snapshot.documentId,
          (data) => parseStudentCodeHistoryDocument(data, { schoolId, studentId }),
          "studentCodeHistory"
        )
      );
    },
  };
}

function assignmentIsCurrentlyEffective(assignment: TeachingAssignmentDocument, now = Date.now()): boolean {
  return assignment.status === "active"
    && assignment.startDate.toMillis() <= now
    && (!assignment.endDate || assignment.endDate.toMillis() >= now);
}

function scopeFromDocument(scope: TeacherScopeDocument): TeacherScope {
  return {
    id: scope.id,
    schoolId: scope.schoolId,
    academicYearId: scope.academicYearId,
    teacherUid: scope.teacherUid,
    staffId: scope.staffId,
    assignmentIds: scope.grants.map((grant) => grant.assignmentId).sort(),
    classIds: scope.classIds,
    subjects: scope.subjects,
    roles: scope.roles,
  };
}

function buildTeacherScopeFields(
  assignment: TeachingAssignmentDocument,
  grants: TeacherScopeDocument["grants"],
  actorUid: string
): Record<string, unknown> {
  const classIds = [...new Set(grants.map((grant) => grant.classId))].sort();
  const subjects = [...new Set(grants.flatMap((grant) => grant.subjects))].sort();
  const roles = [...new Set(grants.flatMap((grant) => grant.roles))].sort();
  return {
    id: assignment.teacherUid,
    schoolId: assignment.schoolId,
    academicYearId: assignment.academicYearId,
    teacherUid: assignment.teacherUid,
    staffId: assignment.staffId,
    grants: grants.slice().sort((left, right) => left.assignmentId.localeCompare(right.assignmentId)),
    classIds,
    subjects,
    roles,
    ...metadataFields(actorUid),
  };
}

function assignmentGrant(assignment: TeachingAssignmentDocument) {
  return {
    assignmentId: assignment.id,
    classId: assignment.classId,
    subjects: assignment.subjects,
    roles: assignment.roles,
  };
}

async function updateTeacherScopeInTransaction(
  transaction: FirestoreRosterTransaction,
  path: readonly string[],
  scopeSnapshot: FirestoreDocumentSnapshot | null,
  assignment: TeachingAssignmentDocument,
  shouldBeIncluded: boolean,
  actorUid: string
): Promise<void> {
  const existing = parseTransactionSnapshot(
    scopeSnapshot,
    assignment.teacherUid,
    (data) => parseTeacherScopeDocument(data, {
      schoolId: assignment.schoolId,
      academicYearId: assignment.academicYearId,
    }),
    "teacherScope"
  );
  if (existing && existing.staffId !== assignment.staffId) {
    throw new FirestoreSchemaValidationError("teacherScope staffId không khớp teachingAssignment.");
  }
  const grants = (existing?.grants ?? []).filter((grant) => grant.assignmentId !== assignment.id);
  if (shouldBeIncluded && assignmentIsCurrentlyEffective(assignment)) {
    grants.push(assignmentGrant(assignment));
  }
  if (grants.length === 0) {
    if (existing) transaction.deleteDocument(path);
    return;
  }
  const fields = buildTeacherScopeFields(assignment, grants, actorUid);
  if (existing) transaction.updateDocument(path, fields);
  else transaction.createDocument(path, fields);
}

export function createTeachingAssignmentService(
  store: FirestoreRosterTransactionStore,
  verifyAuthUid: FirebaseAuthUidVerifier = async () => false
): TeachingAssignmentService {
  return {
    async get(schoolId, academicYearId, assignmentId) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      assertId(assignmentId, "assignmentId");
      if (!(await getYear(store, schoolId, academicYearId))) return null;
      const path = assignmentPath(schoolId, academicYearId, assignmentId);
      const snapshot = await readDocument(store, path);
      return snapshot
        ? parseSnapshot(
          snapshot,
          assignmentId,
          (data) => parseTeachingAssignmentDocument(data, { schoolId, academicYearId }),
          "teachingAssignment"
        )
        : null;
    },

    async list(schoolId, academicYearId) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      if (!(await getYear(store, schoolId, academicYearId))) return [];
      const path = assignmentCollectionPath(schoolId, academicYearId);
      const snapshots = await listDocuments(store, path);
      return snapshots.map((snapshot) =>
        parseSnapshot(
          snapshot,
          snapshot.documentId,
          (data) => parseTeachingAssignmentDocument(data, { schoolId, academicYearId }),
          "teachingAssignment"
        )
      );
    },

    async create(schoolId, academicYearId, input, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      assertActorUid(actorUid);
      const assignmentInput = parseTeachingAssignmentCreateInput(input);
      const assignmentId = teachingAssignmentId(assignmentInput.teacherUid, assignmentInput.classId);
      const documentPath = assignmentPath(schoolId, academicYearId, assignmentId);
      const indexPath = teacherScopePath(schoolId, academicYearId, assignmentInput.teacherUid);
      if (assignmentInput.status === "active" && assignmentInput.startDate.toMillis() > Date.now()) {
        throw new FirestoreSchemaValidationError("Assignment ACTIVE không được có startDate trong tương lai.");
      }

      await transactionCall(store, [documentPath, indexPath], async (transaction) => {
        await transactionRequireYear(transaction, schoolId, academicYearId);
        await requireSchoolAdmin(transaction, actorUid, schoolId, verifyAuthUid);
        const teacher = await transaction.getDocument(staffPath(schoolId, assignmentInput.staffId));
        if (!teacher) throw new FirestoreSchemaValidationError("Không tìm thấy staff đã yêu cầu.");
        const parsedTeacher = parseSnapshot(
          teacher,
          assignmentInput.staffId,
          (data) => parseStaffDocument(data, { schoolId, staffId: assignmentInput.staffId }),
          "staff"
        );
        if (parsedTeacher.status !== "active") {
          throw new FirestoreSchemaValidationError("staffId không hoạt động trong trường.");
        }
        const classroom = await transactionRequireClass(
          transaction,
          schoolId,
          academicYearId,
          assignmentInput.classId
        );
        await transactionRequireGrade(transaction, schoolId, academicYearId, classroom.gradeId);
        if (assignmentInput.status === "active") {
          await requireTeacherIdentity(
            transaction,
            assignmentInput.teacherUid,
            assignmentInput.staffId,
            schoolId,
            verifyAuthUid
          );
        }

        const existingAssignment = await transaction.getDocument(documentPath);
        const scopeSnapshot = await transaction.getDocument(indexPath);
        if (existingAssignment) {
          const current = parseTeachingAssignmentDocument(existingAssignment.data, {
            schoolId,
            academicYearId,
            assignmentId,
          });
          if (current.teacherUid !== assignmentInput.teacherUid || current.classId !== assignmentInput.classId) {
            throw new FirestoreSchemaValidationError("teacherUid__classId xung đột với assignment khác.");
          }
          throw new FirestoreSchemaValidationError("TeachingAssignment đã tồn tại; không được ghi đè.");
        }
        const assignment: TeachingAssignmentDocument = {
          id: assignmentId,
          schoolId,
          academicYearId,
          teacherUid: assignmentInput.teacherUid,
          staffId: assignmentInput.staffId,
          classId: assignmentInput.classId,
          subjects: assignmentInput.subjects,
          roles: assignmentInput.roles,
          status: assignmentInput.status,
          startDate: assignmentInput.startDate,
          ...(assignmentInput.endDate ? { endDate: assignmentInput.endDate } : {}),
          createdAt: Timestamp.fromMillis(Date.now()),
          updatedAt: Timestamp.fromMillis(Date.now()),
          createdByUid: actorUid,
          updatedByUid: actorUid,
          schemaVersion: 1,
        };
        if (assignment.status === "active" && !assignmentIsCurrentlyEffective(assignment)) {
          throw new FirestoreSchemaValidationError("Assignment ACTIVE chưa có hiệu lực hoặc đã hết hạn.");
        }
        transaction.createDocument(documentPath, {
          ...assignmentInput,
          id: assignmentId,
          schoolId,
          academicYearId,
          ...metadataFields(actorUid),
        });
        await updateTeacherScopeInTransaction(
          transaction,
          indexPath,
          scopeSnapshot,
          assignment,
          assignment.status === "active",
          actorUid
        );
      });
    },

    async update(schoolId, academicYearId, assignmentId, patch, actorUid) {
      assertSchoolId(schoolId);
      assertAcademicYearId(academicYearId);
      assertId(assignmentId, "assignmentId");
      assertActorUid(actorUid);
      const fields = strictPatch(patch, "teaching assignment update", [
        "subjects",
        "roles",
        "status",
        "endDate",
      ]);
      const documentPath = assignmentPath(schoolId, academicYearId, assignmentId);

      await transactionCall(store, [documentPath], async (transaction) => {
        await transactionRequireYear(transaction, schoolId, academicYearId);
        await requireSchoolAdmin(transaction, actorUid, schoolId, verifyAuthUid);
        const snapshot = await transaction.getDocument(documentPath);
        const existing = parseTransactionSnapshot(
          snapshot,
          assignmentId,
          (data) => parseTeachingAssignmentDocument(data, { schoolId, academicYearId, assignmentId }),
          "teachingAssignment"
        );
        if (!existing) throw new FirestoreSchemaValidationError("Không tìm thấy teachingAssignment.");
        const scopePath = teacherScopePath(schoolId, academicYearId, existing.teacherUid);
        const scopeSnapshot = await transaction.getDocument(scopePath);
        const candidate = parseTeachingAssignmentDocument({
          ...existing,
          ...fields,
          updatedByUid: actorUid,
        }, { schoolId, academicYearId, assignmentId });
        if (candidate.teacherUid !== existing.teacherUid
          || candidate.staffId !== existing.staffId
          || candidate.classId !== existing.classId) {
          throw new FirestoreSchemaValidationError("Không được đổi teacherUid, staffId hoặc classId của assignment.");
        }
        if (candidate.status === "active") {
          if (!assignmentIsCurrentlyEffective(candidate)) {
            throw new FirestoreSchemaValidationError("Assignment ACTIVE chưa có hiệu lực hoặc đã hết hạn.");
          }
          await requireTeacherIdentity(
            transaction,
            candidate.teacherUid,
            candidate.staffId,
            schoolId,
            verifyAuthUid
          );
        }

        transaction.updateDocument(documentPath, { ...fields, updatedByUid: actorUid });
        await updateTeacherScopeInTransaction(
          transaction,
          scopePath,
          scopeSnapshot,
          candidate,
          candidate.status === "active",
          actorUid
        );
      });
    },
  };
}

async function validateScopeAssignment(
  store: FirestoreDocumentStore,
  scope: TeacherScopeDocument,
  grant: TeacherScopeDocument["grants"][number],
  verifyAuthUid: FirebaseAuthUidVerifier
): Promise<void> {
  const path = assignmentPath(scope.schoolId, scope.academicYearId, grant.assignmentId);
  const snapshot = await readDocument(store, path);
  if (!snapshot) {
    throw new FirestoreSchemaValidationError("teacherScope tham chiếu assignment không tồn tại.");
  }
  const assignment = parseSnapshot(
    snapshot,
    grant.assignmentId,
    (data) => parseTeachingAssignmentDocument(data, {
      schoolId: scope.schoolId,
      academicYearId: scope.academicYearId,
      assignmentId: grant.assignmentId,
    }),
    "teachingAssignment"
  );
  if (
    assignment.status !== "active"
    || !assignmentIsCurrentlyEffective(assignment)
    || assignment.teacherUid !== scope.teacherUid
    || assignment.staffId !== scope.staffId
    || assignment.classId !== grant.classId
    || JSON.stringify(assignment.subjects.slice().sort()) !== JSON.stringify(grant.subjects.slice().sort())
    || JSON.stringify(assignment.roles.slice().sort()) !== JSON.stringify(grant.roles.slice().sort())
  ) {
    throw new FirestoreSchemaValidationError("teacherScope chứa grant không còn hợp lệ.");
  }
  const teacher = await getStaff(store, scope.schoolId, scope.staffId);
  if (!teacher || teacher.status !== "active") {
    throw new FirestoreSchemaValidationError("teacherScope không khớp staff đang hoạt động.");
  }
  await requireTeacherIdentity(store, scope.teacherUid, scope.staffId, scope.schoolId, verifyAuthUid);
}

export function createTeacherScopeService(
  store: FirestoreDocumentStore,
  verifyAuthUid: FirebaseAuthUidVerifier = async () => false
): TeacherScopeService {
  async function getScopes(schoolId: string, academicYearId: string): Promise<TeacherScope[]> {
    assertSchoolId(schoolId);
    assertAcademicYearId(academicYearId);
    if (!(await getYear(store, schoolId, academicYearId))) return [];
    const path = [...yearPath(schoolId, academicYearId), "teacherScopes"];
    const snapshots = await listDocuments(store, path);
    const scopes = snapshots.map((snapshot) =>
      parseSnapshot(
        snapshot,
        snapshot.documentId,
        (data) => parseTeacherScopeDocument(data, { schoolId, academicYearId }),
        "teacherScope"
      )
    );
    for (const scope of scopes) {
      for (const grant of scope.grants) {
        await validateScopeAssignment(store, scope, grant, verifyAuthUid);
      }
    }
    return scopes.map(scopeFromDocument);
  }

  return {
    async get(schoolId, academicYearId, teacherUid) {
      assertId(teacherUid, "teacherUid");
      return (await getScopes(schoolId, academicYearId)).find((scope) => scope.teacherUid === teacherUid) ?? null;
    },
    list: getScopes,
  };
}
