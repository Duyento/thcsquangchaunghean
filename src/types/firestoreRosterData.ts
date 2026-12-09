import { Timestamp } from "firebase/firestore";
import {
  FIRESTORE_SCHOOL_SCHEMA_VERSION,
  FirestoreSchemaValidationError,
  assertAcademicYearId,
  type FirestoreDocumentMetadata,
} from "./firestoreSchoolData";

export type StudentStatus = "active" | "inactive" | "graduated" | "transferred";
export type StudentGender = "female" | "male" | "unspecified";
export type StaffStatus = "active" | "inactive";
export type EnrollmentStatus = "active" | "completed" | "transferred" | "withdrawn";
export type TeachingAssignmentStatus = "pending" | "active" | "inactive" | "completed";
export type TeachingAssignmentRole = "homeroom" | "subject_teacher";

export interface StudentDocument extends FirestoreDocumentMetadata {
  id: string;
  schoolId: string;
  fullName: string;
  status: StudentStatus;
  dateOfBirth?: Timestamp;
  gender?: StudentGender;
}

export interface StudentCreateInput {
  id: string;
  fullName: string;
  status: StudentStatus;
  dateOfBirth?: Timestamp;
  gender?: StudentGender;
}

export type StudentUpdateInput = Partial<Omit<StudentCreateInput, "id">>;

export interface StaffDocument extends FirestoreDocumentMetadata {
  id: string;
  staffId: string;
  schoolId: string;
  fullName: string;
  status: StaffStatus;
  email?: string;
  subject?: string;
  phone?: string;
}

export interface StaffCreateInput {
  staffId: string;
  fullName: string;
  status: StaffStatus;
  email?: string;
  subject?: string;
  phone?: string;
}

export type StaffUpdateInput = Partial<Omit<StaffCreateInput, "staffId">>;

export interface EnrollmentDocument extends FirestoreDocumentMetadata {
  id: string;
  studentId: string;
  schoolId: string;
  academicYearId: string;
  gradeId: string;
  classId: string;
  studentCodeAtEnrollment: string;
  enrollmentStatus: EnrollmentStatus;
  startDate: Timestamp;
  endDate?: Timestamp;
}

export interface EnrollmentCreateInput {
  id: string;
  studentId: string;
  gradeId: string;
  classId: string;
  studentCodeAtEnrollment: string;
  enrollmentStatus: EnrollmentStatus;
  startDate: Timestamp;
  endDate?: Timestamp;
  codeHistory?: Omit<StudentCodeHistoryCreateInput, "studentCode" | "academicYearId">;
}

export interface EnrollmentTransferInput {
  oldEnrollmentId: string;
  newEnrollmentId: string;
  gradeId: string;
  classId: string;
  startDate: Timestamp;
}

export interface EnrollmentFinishInput {
  enrollmentId: string;
  enrollmentStatus: "completed" | "withdrawn";
  endDate: Timestamp;
}

export interface StudentCodeChangeInput {
  enrollmentId: string;
  studentCode: string;
  history: Omit<StudentCodeHistoryCreateInput, "studentCode" | "academicYearId">;
}

export interface StudentCodeHistoryDocument extends FirestoreDocumentMetadata {
  id: string;
  schoolId: string;
  studentId: string;
  studentCode: string;
  academicYearId: string;
  appliedAt: Timestamp;
  source: string;
}

export interface StudentCodeHistoryCreateInput {
  id: string;
  studentCode: string;
  academicYearId: string;
  appliedAt: Timestamp;
  source: string;
}

export interface StudentCodeRegistryDocument extends FirestoreDocumentMetadata {
  id: string;
  normalizedCodeKey: string;
  normalizedCode: string;
  schoolId: string;
  academicYearId: string;
  studentId: string;
  currentEnrollmentId: string | null;
}

export interface CurrentEnrollmentIndexDocument extends FirestoreDocumentMetadata {
  id: string;
  schoolId: string;
  academicYearId: string;
  studentId: string;
  currentEnrollmentId: string | null;
  normalizedCodeKey: string | null;
}

export interface TeachingAssignmentDocument extends FirestoreDocumentMetadata {
  id: string;
  schoolId: string;
  academicYearId: string;
  teacherUid: string;
  staffId: string;
  classId: string;
  subjects: string[];
  roles: TeachingAssignmentRole[];
  status: TeachingAssignmentStatus;
  startDate: Timestamp;
  endDate?: Timestamp;
}

export interface TeachingAssignmentCreateInput {
  teacherUid: string;
  staffId: string;
  classId: string;
  subjects: string[];
  roles: TeachingAssignmentRole[];
  status: TeachingAssignmentStatus;
  startDate: Timestamp;
  endDate?: Timestamp;
}

export interface TeachingAssignmentUpdateInput {
  subjects?: string[];
  roles?: TeachingAssignmentRole[];
  status?: TeachingAssignmentStatus;
  endDate?: Timestamp;
}

export interface TeacherScope {
  id: string;
  schoolId: string;
  academicYearId: string;
  teacherUid: string;
  staffId: string;
  assignmentIds: string[];
  classIds: string[];
  subjects: string[];
  roles: TeachingAssignmentRole[];
}

export interface TeacherScopeGrant {
  assignmentId: string;
  classId: string;
  subjects: string[];
  roles: TeachingAssignmentRole[];
}

export interface TeacherScopeDocument extends FirestoreDocumentMetadata {
  id: string;
  schoolId: string;
  academicYearId: string;
  teacherUid: string;
  staffId: string;
  grants: TeacherScopeGrant[];
  classIds: string[];
  subjects: string[];
  roles: TeachingAssignmentRole[];
}

export interface ExpectedRosterScope {
  schoolId: string;
  academicYearId?: string;
  studentId?: string;
  staffId?: string;
  enrollmentId?: string;
  assignmentId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strictRecord(
  value: unknown,
  name: string,
  allowed: readonly string[],
  required: readonly string[]
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new FirestoreSchemaValidationError(`${name} phải là một object.`);
  }
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new FirestoreSchemaValidationError(`${name} chứa trường không được hỗ trợ.`);
  }
  if (required.some((key) => !Object.prototype.hasOwnProperty.call(value, key))) {
    throw new FirestoreSchemaValidationError(`${name} thiếu trường bắt buộc.`);
  }
  return value;
}

function nonEmptyString(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim()) {
    throw new FirestoreSchemaValidationError(`${name} phải là chuỗi không rỗng và không có khoảng trắng thừa.`);
  }
  return value;
}

function studentCodeString(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new FirestoreSchemaValidationError(`${name} phải là chuỗi không rỗng.`);
  }
  return value.trim();
}

export function normalizeStudentCode(value: unknown): string {
  return studentCodeString(value, "studentCode").normalize("NFKC").toUpperCase();
}

function documentId(value: unknown, name: string): string {
  const result = nonEmptyString(value, name);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(result)) {
    throw new FirestoreSchemaValidationError(`${name} không phải document ID hợp lệ.`);
  }
  return result;
}

function optionalString(record: Record<string, unknown>, key: string): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(record, key)) return undefined;
  return nonEmptyString(record[key], key);
}

function timestamp(value: unknown, name: string): Timestamp {
  if (!(value instanceof Timestamp)) {
    throw new FirestoreSchemaValidationError(`${name} phải là Firestore Timestamp.`);
  }
  return value;
}

function optionalTimestamp(record: Record<string, unknown>, key: string): Timestamp | undefined {
  if (!Object.prototype.hasOwnProperty.call(record, key)) return undefined;
  return timestamp(record[key], key);
}

function enumValue<T extends string>(
  value: unknown,
  allowed: readonly T[],
  name: string
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new FirestoreSchemaValidationError(`${name} không hợp lệ.`);
  }
  return value as T;
}

function stringArray(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string" || !entry.trim())) {
    throw new FirestoreSchemaValidationError(`${name} phải là danh sách chuỗi không rỗng.`);
  }
  const entries = value.map((entry) => (entry as string).trim());
  if (new Set(entries.map((entry) => entry.normalize("NFKC").toUpperCase())).size !== entries.length) {
    throw new FirestoreSchemaValidationError(`${name} không được chứa giá trị trùng.`);
  }
  return entries;
}

function roleArray(value: unknown, name: string): TeachingAssignmentRole[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new FirestoreSchemaValidationError(`${name} phải có ít nhất một vai trò.`);
  }
  const roles = value.map((entry) =>
    enumValue<TeachingAssignmentRole>(entry, ["homeroom", "subject_teacher"], name)
  );
  if (new Set(roles).size !== roles.length) {
    throw new FirestoreSchemaValidationError(`${name} không được chứa vai trò trùng.`);
  }
  return roles;
}

function metadata(record: Record<string, unknown>): FirestoreDocumentMetadata {
  if (record.schemaVersion !== FIRESTORE_SCHOOL_SCHEMA_VERSION) {
    throw new FirestoreSchemaValidationError("schemaVersion không được hỗ trợ.");
  }
  return {
    createdAt: timestamp(record.createdAt, "createdAt"),
    updatedAt: timestamp(record.updatedAt, "updatedAt"),
    createdByUid: nonEmptyString(record.createdByUid, "createdByUid"),
    updatedByUid: nonEmptyString(record.updatedByUid, "updatedByUid"),
    schemaVersion: FIRESTORE_SCHOOL_SCHEMA_VERSION,
  };
}
function assertScope(record: Record<string, unknown>, expected?: ExpectedRosterScope): void {
  if (!expected) return;
  if (record.schoolId !== expected.schoolId
    || (expected.academicYearId !== undefined && record.academicYearId !== expected.academicYearId)
    || (expected.studentId !== undefined && (record.studentId ?? record.id) !== expected.studentId)
    || (expected.staffId !== undefined && record.staffId !== expected.staffId)
    || (expected.enrollmentId !== undefined && record.id !== expected.enrollmentId)
    || (expected.assignmentId !== undefined && record.id !== expected.assignmentId)) {
    throw new FirestoreSchemaValidationError("Tài liệu không khớp phạm vi hoặc document ID trong đường dẫn.");
  }
}

function assertDates(startDate: Timestamp, endDate?: Timestamp): void {
  if (endDate && endDate.toMillis() < startDate.toMillis()) {
    throw new FirestoreSchemaValidationError("endDate không được trước startDate.");
  }
}

const STUDENT_KEYS = [
  "id", "schoolId", "fullName", "status", "dateOfBirth", "gender",
  "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion",
];
const STAFF_KEYS = [
  "id", "staffId", "schoolId", "fullName", "status", "email", "subject", "phone",
  "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion",
];
const ENROLLMENT_KEYS = [
  "id", "studentId", "schoolId", "academicYearId", "gradeId", "classId",
  "studentCodeAtEnrollment", "enrollmentStatus", "startDate", "endDate",
  "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion",
];
const CODE_HISTORY_KEYS = [
  "id", "schoolId", "studentId", "studentCode", "academicYearId", "appliedAt", "source",
  "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion",
];
const ASSIGNMENT_KEYS = [
  "id", "schoolId", "academicYearId", "teacherUid", "staffId", "classId", "subjects",
  "roles", "status", "startDate", "endDate", "createdAt", "updatedAt", "createdByUid",
  "updatedByUid", "schemaVersion",
];
const CODE_REGISTRY_KEYS = [
  "id", "normalizedCodeKey", "normalizedCode", "schoolId", "academicYearId", "studentId",
  "currentEnrollmentId", "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion",
];
const CURRENT_ENROLLMENT_INDEX_KEYS = [
  "id", "schoolId", "academicYearId", "studentId", "currentEnrollmentId", "normalizedCodeKey",
  "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion",
];
const TEACHER_SCOPE_KEYS = [
  "id", "schoolId", "academicYearId", "teacherUid", "staffId", "grants", "classIds",
  "subjects", "roles", "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion",
];

export function parseStudentDocument(value: unknown, expected?: ExpectedRosterScope): StudentDocument {
  const record = strictRecord(
    value,
    "student",
    STUDENT_KEYS,
    ["id", "schoolId", "fullName", "status", "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion"]
  );
  const id = documentId(record.id, "id");
  assertScope(record, expected);
  const dateOfBirth = optionalTimestamp(record, "dateOfBirth");
  const gender = record.gender === undefined
    ? undefined
    : enumValue(record.gender, ["female", "male", "unspecified"], "gender");
  return {
    ...metadata(record),
    id,
    schoolId: documentId(record.schoolId, "schoolId"),
    fullName: nonEmptyString(record.fullName, "fullName"),
    status: enumValue(record.status, ["active", "inactive", "graduated", "transferred"], "status"),
    ...(dateOfBirth ? { dateOfBirth } : {}),
    ...(gender ? { gender } : {}),
  };
}

export function parseStudentCreateInput(value: unknown): StudentCreateInput {
  const record = strictRecord(
    value,
    "student input",
    ["id", "fullName", "status", "dateOfBirth", "gender"],
    ["id", "fullName", "status"]
  );
  const dateOfBirth = optionalTimestamp(record, "dateOfBirth");
  const gender = record.gender === undefined
    ? undefined
    : enumValue(record.gender, ["female", "male", "unspecified"], "gender");
  return {
    id: documentId(record.id, "id"),
    fullName: nonEmptyString(record.fullName, "fullName"),
    status: enumValue(record.status, ["active", "inactive", "graduated", "transferred"], "status"),
    ...(dateOfBirth ? { dateOfBirth } : {}),
    ...(gender ? { gender } : {}),
  };
}

export function parseStaffDocument(value: unknown, expected?: ExpectedRosterScope): StaffDocument {
  const record = strictRecord(
    value,
    "staff",
    STAFF_KEYS,
    ["id", "staffId", "schoolId", "fullName", "status", "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion"]
  );
  const id = documentId(record.id, "id");
  const staffId = documentId(record.staffId, "staffId");
  assertScope(record, expected);
  if (id !== staffId) throw new FirestoreSchemaValidationError("staffId phải khớp document ID.");
  const email = optionalString(record, "email");
  const subject = optionalString(record, "subject");
  const phone = optionalString(record, "phone");
  return {
    ...metadata(record),
    id,
    staffId,
    schoolId: documentId(record.schoolId, "schoolId"),
    fullName: nonEmptyString(record.fullName, "fullName"),
    status: enumValue(record.status, ["active", "inactive"], "status"),
    ...(email ? { email } : {}),
    ...(subject ? { subject } : {}),
    ...(phone ? { phone } : {}),
  };
}

export function parseStaffCreateInput(value: unknown): StaffCreateInput {
  const record = strictRecord(
    value,
    "staff input",
    ["staffId", "fullName", "status", "email", "subject", "phone"],
    ["staffId", "fullName", "status"]
  );
  const email = optionalString(record, "email");
  const subject = optionalString(record, "subject");
  const phone = optionalString(record, "phone");
  return {
    staffId: documentId(record.staffId, "staffId"),
    fullName: nonEmptyString(record.fullName, "fullName"),
    status: enumValue(record.status, ["active", "inactive"], "status"),
    ...(email ? { email } : {}),
    ...(subject ? { subject } : {}),
    ...(phone ? { phone } : {}),
  };
}

export function parseEnrollmentDocument(value: unknown, expected?: ExpectedRosterScope): EnrollmentDocument {
  const record = strictRecord(
    value,
    "enrollment",
    ENROLLMENT_KEYS,
    ["id", "studentId", "schoolId", "academicYearId", "gradeId", "classId",
      "studentCodeAtEnrollment", "enrollmentStatus", "startDate", "createdAt",
      "updatedAt", "createdByUid", "updatedByUid", "schemaVersion"]
  );
  const id = documentId(record.id, "id");
  assertScope(record, expected);
  const startDate = timestamp(record.startDate, "startDate");
  const endDate = optionalTimestamp(record, "endDate");
  assertDates(startDate, endDate);
  return {
    ...metadata(record),
    id,
    studentId: documentId(record.studentId, "studentId"),
    schoolId: documentId(record.schoolId, "schoolId"),
    academicYearId: assertAcademicYearId(record.academicYearId),
    gradeId: documentId(record.gradeId, "gradeId"),
    classId: documentId(record.classId, "classId"),
    studentCodeAtEnrollment: studentCodeString(record.studentCodeAtEnrollment, "studentCodeAtEnrollment"),
    enrollmentStatus: enumValue(
      record.enrollmentStatus,
      ["active", "completed", "transferred", "withdrawn"],
      "enrollmentStatus"
    ),
    startDate,
    ...(endDate ? { endDate } : {}),
  };
}

export function parseEnrollmentCreateInput(value: unknown): EnrollmentCreateInput {
  const record = strictRecord(
    value,
    "enrollment input",
    ["id", "studentId", "gradeId", "classId", "studentCodeAtEnrollment", "enrollmentStatus",
      "startDate", "endDate", "codeHistory"],
    ["id", "studentId", "gradeId", "classId", "studentCodeAtEnrollment", "enrollmentStatus", "startDate"]
  );
  const startDate = timestamp(record.startDate, "startDate");
  const endDate = optionalTimestamp(record, "endDate");
  assertDates(startDate, endDate);
  let codeHistory: EnrollmentCreateInput["codeHistory"];
  if (record.codeHistory !== undefined) {
    const historyRecord = strictRecord(
      record.codeHistory,
      "enrollment code history",
      ["id", "appliedAt", "source"],
      ["id", "appliedAt", "source"]
    );
    codeHistory = {
      id: documentId(historyRecord.id, "id"),
      appliedAt: timestamp(historyRecord.appliedAt, "appliedAt"),
      source: nonEmptyString(historyRecord.source, "source"),
    };
  }
  return {
    id: documentId(record.id, "id"),
    studentId: documentId(record.studentId, "studentId"),
    gradeId: documentId(record.gradeId, "gradeId"),
    classId: documentId(record.classId, "classId"),
    studentCodeAtEnrollment: studentCodeString(record.studentCodeAtEnrollment, "studentCodeAtEnrollment"),
    enrollmentStatus: enumValue(
      record.enrollmentStatus,
      ["active", "completed", "transferred", "withdrawn"],
      "enrollmentStatus"
    ),
    startDate,
    ...(endDate ? { endDate } : {}),
    ...(codeHistory ? { codeHistory } : {}),
  };
}

export function parseEnrollmentTransferInput(value: unknown): EnrollmentTransferInput {
  const record = strictRecord(
    value,
    "enrollment transfer input",
    ["oldEnrollmentId", "newEnrollmentId", "gradeId", "classId", "startDate"],
    ["oldEnrollmentId", "newEnrollmentId", "gradeId", "classId", "startDate"]
  );
  return {
    oldEnrollmentId: documentId(record.oldEnrollmentId, "oldEnrollmentId"),
    newEnrollmentId: documentId(record.newEnrollmentId, "newEnrollmentId"),
    gradeId: documentId(record.gradeId, "gradeId"),
    classId: documentId(record.classId, "classId"),
    startDate: timestamp(record.startDate, "startDate"),
  };
}

export function parseEnrollmentFinishInput(value: unknown): EnrollmentFinishInput {
  const record = strictRecord(
    value,
    "enrollment finish input",
    ["enrollmentId", "enrollmentStatus", "endDate"],
    ["enrollmentId", "enrollmentStatus", "endDate"]
  );
  return {
    enrollmentId: documentId(record.enrollmentId, "enrollmentId"),
    enrollmentStatus: enumValue(record.enrollmentStatus, ["completed", "withdrawn"], "enrollmentStatus"),
    endDate: timestamp(record.endDate, "endDate"),
  };
}

export function parseStudentCodeChangeInput(value: unknown): StudentCodeChangeInput {
  const record = strictRecord(
    value,
    "student code change input",
    ["enrollmentId", "studentCode", "history"],
    ["enrollmentId", "studentCode", "history"]
  );
  const historyRecord = strictRecord(
    record.history,
    "student code change history",
    ["id", "appliedAt", "source"],
    ["id", "appliedAt", "source"]
  );
  return {
    enrollmentId: documentId(record.enrollmentId, "enrollmentId"),
    studentCode: studentCodeString(record.studentCode, "studentCode"),
    history: {
      id: documentId(historyRecord.id, "id"),
      appliedAt: timestamp(historyRecord.appliedAt, "appliedAt"),
      source: nonEmptyString(historyRecord.source, "source"),
    },
  };
}

export function parseStudentCodeHistoryDocument(
  value: unknown,
  expected?: ExpectedRosterScope & { studentId: string }
): StudentCodeHistoryDocument {
  const record = strictRecord(
    value,
    "student code history",
    CODE_HISTORY_KEYS,
    ["id", "schoolId", "studentId", "studentCode", "academicYearId", "appliedAt",
      "source", "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion"]
  );
  const id = documentId(record.id, "id");
  assertScope(record, expected);
  return {
    ...metadata(record),
    id,
    schoolId: documentId(record.schoolId, "schoolId"),
    studentId: documentId(record.studentId, "studentId"),
    studentCode: studentCodeString(record.studentCode, "studentCode"),
    academicYearId: assertAcademicYearId(record.academicYearId),
    appliedAt: timestamp(record.appliedAt, "appliedAt"),
    source: nonEmptyString(record.source, "source"),
  };
}

export function parseStudentCodeHistoryCreateInput(value: unknown): StudentCodeHistoryCreateInput {
  const record = strictRecord(
    value,
    "student code history input",
    ["id", "studentCode", "academicYearId", "appliedAt", "source"],
    ["id", "studentCode", "academicYearId", "appliedAt", "source"]
  );
  return {
    id: documentId(record.id, "id"),
    studentCode: studentCodeString(record.studentCode, "studentCode"),
    academicYearId: assertAcademicYearId(record.academicYearId),
    appliedAt: timestamp(record.appliedAt, "appliedAt"),
    source: nonEmptyString(record.source, "source"),
  };
}

export function parseStudentCodeRegistryDocument(
  value: unknown,
  expected?: ExpectedRosterScope & { normalizedCodeKey?: string }
): StudentCodeRegistryDocument {
  const record = strictRecord(
    value,
    "student code registry",
    CODE_REGISTRY_KEYS,
    ["id", "normalizedCodeKey", "normalizedCode", "schoolId", "academicYearId",
      "studentId", "currentEnrollmentId", "createdAt", "updatedAt", "createdByUid",
      "updatedByUid", "schemaVersion"]
  );
  const id = documentId(record.id, "id");
  assertScope(record, expected);
  const normalizedCodeKey = nonEmptyString(record.normalizedCodeKey, "normalizedCodeKey");
  const normalizedCode = nonEmptyString(record.normalizedCode, "normalizedCode");
  const currentEnrollmentId = record.currentEnrollmentId === null
    ? null
    : documentId(record.currentEnrollmentId, "currentEnrollmentId");
  if (!/^[a-f0-9]{64}$/.test(normalizedCodeKey)
    || id !== normalizedCodeKey
    || (expected?.normalizedCodeKey && expected.normalizedCodeKey !== normalizedCodeKey)
    || normalizeStudentCode(normalizedCode) !== normalizedCode) {
    throw new FirestoreSchemaValidationError("studentCodeRegistry key hoặc mã chuẩn hóa không hợp lệ.");
  }
  return {
    ...metadata(record),
    id,
    normalizedCodeKey,
    normalizedCode,
    schoolId: documentId(record.schoolId, "schoolId"),
    academicYearId: assertAcademicYearId(record.academicYearId),
    studentId: documentId(record.studentId, "studentId"),
    currentEnrollmentId,
  };
}

export function parseCurrentEnrollmentIndexDocument(
  value: unknown,
  expected?: ExpectedRosterScope & { studentId: string }
): CurrentEnrollmentIndexDocument {
  const record = strictRecord(
    value,
    "current enrollment index",
    CURRENT_ENROLLMENT_INDEX_KEYS,
    ["id", "schoolId", "academicYearId", "studentId", "currentEnrollmentId",
      "normalizedCodeKey", "createdAt", "updatedAt", "createdByUid", "updatedByUid",
      "schemaVersion"]
  );
  const id = documentId(record.id, "id");
  assertScope(record, expected);
  const studentId = documentId(record.studentId, "studentId");
  const currentEnrollmentId = record.currentEnrollmentId === null
    ? null
    : documentId(record.currentEnrollmentId, "currentEnrollmentId");
  const normalizedCodeKey = record.normalizedCodeKey === null
    ? null
    : nonEmptyString(record.normalizedCodeKey, "normalizedCodeKey");
  if (id !== studentId
    || (normalizedCodeKey !== null && !/^[a-f0-9]{64}$/.test(normalizedCodeKey))
    || ((currentEnrollmentId === null) !== (normalizedCodeKey === null))) {
    throw new FirestoreSchemaValidationError("current enrollment index không nhất quán.");
  }
  return {
    ...metadata(record),
    id,
    schoolId: documentId(record.schoolId, "schoolId"),
    academicYearId: assertAcademicYearId(record.academicYearId),
    studentId,
    currentEnrollmentId,
    normalizedCodeKey,
  };
}

export function parseTeachingAssignmentDocument(
  value: unknown,
  expected?: ExpectedRosterScope
): TeachingAssignmentDocument {
  const record = strictRecord(
    value,
    "teaching assignment",
    ASSIGNMENT_KEYS,
    ["id", "schoolId", "academicYearId", "teacherUid", "staffId", "classId", "subjects",
      "roles", "status",
      "startDate", "createdAt", "updatedAt", "createdByUid", "updatedByUid", "schemaVersion"]
  );
  const id = documentId(record.id, "id");
  assertScope(record, expected);
  const startDate = timestamp(record.startDate, "startDate");
  const endDate = optionalTimestamp(record, "endDate");
  assertDates(startDate, endDate);
  const teacherUid = nonEmptyString(record.teacherUid, "teacherUid");
  const staffId = documentId(record.staffId, "staffId");
  const classId = documentId(record.classId, "classId");
  const subjects = stringArray(record.subjects, "subjects");
  const roles = roleArray(record.roles, "roles");
  if (roles.includes("subject_teacher") !== (subjects.length > 0)) {
    throw new FirestoreSchemaValidationError("subjects phải phù hợp với vai trò subject_teacher.");
  }
  if (id !== teachingAssignmentId(teacherUid, classId)) {
    throw new FirestoreSchemaValidationError("assignmentId phải khớp teacherUid__classId.");
  }
  return {
    ...metadata(record),
    id,
    schoolId: documentId(record.schoolId, "schoolId"),
    academicYearId: assertAcademicYearId(record.academicYearId),
    teacherUid,
    staffId,
    classId,
    subjects,
    roles,
    status: enumValue(record.status, ["pending", "active", "inactive", "completed"], "status"),
    startDate,
    ...(endDate ? { endDate } : {}),
  };
}

export function parseTeachingAssignmentCreateInput(value: unknown): TeachingAssignmentCreateInput {
  const record = strictRecord(
    value,
    "teaching assignment input",
    ["teacherUid", "staffId", "classId", "subjects", "roles", "status", "startDate", "endDate"],
    ["teacherUid", "staffId", "classId", "subjects", "roles", "status", "startDate"]
  );
  const teacherUid = nonEmptyString(record.teacherUid, "teacherUid");
  const staffId = documentId(record.staffId, "staffId");
  const classId = documentId(record.classId, "classId");
  const subjects = stringArray(record.subjects, "subjects");
  const roles = roleArray(record.roles, "roles");
  if (roles.includes("subject_teacher") !== (subjects.length > 0)) {
    throw new FirestoreSchemaValidationError("subjects phải phù hợp với vai trò subject_teacher.");
  }
  const startDate = timestamp(record.startDate, "startDate");
  const endDate = optionalTimestamp(record, "endDate");
  assertDates(startDate, endDate);
  return {
    teacherUid,
    staffId,
    classId,
    subjects,
    roles,
    status: enumValue(record.status, ["pending", "active", "inactive"], "status"),
    startDate,
    ...(endDate ? { endDate } : {}),
  };
}

export function teachingAssignmentId(teacherUid: string, classId: string): string {
  if (teacherUid.includes("__") || classId.includes("__")) {
    throw new FirestoreSchemaValidationError("teacherUid và classId không được chứa dấu phân cách '__'.");
  }
  const id = `${teacherUid}__${classId}`;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new FirestoreSchemaValidationError("teacherUid__classId vượt giới hạn document ID.");
  }
  return id;
}

export function parseTeacherScopeDocument(value: unknown, expected?: ExpectedRosterScope): TeacherScopeDocument {
  const record = strictRecord(
    value,
    "teacher scope",
    TEACHER_SCOPE_KEYS,
    ["id", "schoolId", "academicYearId", "teacherUid", "staffId", "grants",
      "classIds", "subjects", "roles", "createdAt", "updatedAt", "createdByUid",
      "updatedByUid", "schemaVersion"]
  );
  const id = documentId(record.id, "id");
  assertScope(record, expected);
  const teacherUid = nonEmptyString(record.teacherUid, "teacherUid");
  const staffId = documentId(record.staffId, "staffId");
  if (id !== teacherUid || !Array.isArray(record.grants)) {
    throw new FirestoreSchemaValidationError("teacherScope ID hoặc grants không hợp lệ.");
  }
  const grants = record.grants.map((grant) => {
    if (!isRecord(grant)
      || Object.keys(grant).some((key) => !["assignmentId", "classId", "subjects", "roles"].includes(key))) {
      throw new FirestoreSchemaValidationError("teacherScope grant không hợp lệ.");
    }
    return {
      assignmentId: documentId(grant.assignmentId, "assignmentId"),
      classId: documentId(grant.classId, "classId"),
      subjects: stringArray(grant.subjects, "grant.subjects"),
      roles: roleArray(grant.roles, "grant.roles"),
    };
  });
  const classIds = stringArray(record.classIds, "classIds");
  const subjects = stringArray(record.subjects, "subjects");
  const roles = roleArray(record.roles, "roles");
  const derivedClassIds = [...new Set(grants.map((grant) => grant.classId))].sort();
  const derivedSubjects = [...new Set(grants.flatMap((grant) => grant.subjects))].sort();
  const derivedRoles = [...new Set(grants.flatMap((grant) => grant.roles))].sort();
  if (JSON.stringify(classIds.slice().sort()) !== JSON.stringify(derivedClassIds)
    || JSON.stringify(subjects.slice().sort()) !== JSON.stringify(derivedSubjects)
    || JSON.stringify(roles.slice().sort()) !== JSON.stringify(derivedRoles)) {
    throw new FirestoreSchemaValidationError("teacherScope không khớp các assignment dẫn xuất.");
  }
  return {
    ...metadata(record),
    id,
    schoolId: documentId(record.schoolId, "schoolId"),
    academicYearId: assertAcademicYearId(record.academicYearId),
    teacherUid,
    staffId,
    grants,
    classIds,
    subjects,
    roles,
  };
}
