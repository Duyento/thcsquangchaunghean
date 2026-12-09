import { Timestamp } from "firebase/firestore";

export const PROJECT_SCHOOL = {
  id: "school-thcs-quang-chau",
  code: "THCS-QC-NA",
  name: "THCS Quảng Châu",
} as const;

export const TARGET_ACADEMIC_YEAR_ID = "2026-2027";
export const FIRESTORE_SCHOOL_SCHEMA_VERSION = 1 as const;
export const GRADE_LEVELS = [6, 7, 8, 9] as const;

export type GradeLevel = typeof GRADE_LEVELS[number];
export type SchoolStatus = "active" | "inactive";
export type AcademicYearStatus = "planned" | "active" | "closed";
export type GradeStatus = "active" | "archived";
export type ClassStatus = "active" | "locked" | "archived";

export interface FirestoreDocumentMetadata {
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdByUid: string;
  updatedByUid: string;
  schemaVersion: typeof FIRESTORE_SCHOOL_SCHEMA_VERSION;
}

export interface SchoolDocument extends FirestoreDocumentMetadata {
  id: string;
  schoolId: string;
  name: string;
  code: string;
  status: SchoolStatus;
  currentAcademicYearId: string;
  province?: string;
  district?: string;
}

export interface AcademicYearDocument extends FirestoreDocumentMetadata {
  id: string;
  schoolId: string;
  label: string;
  status: AcademicYearStatus;
  startAt: Timestamp;
  endAt: Timestamp;
}

export interface GradeDocument extends FirestoreDocumentMetadata {
  id: string;
  schoolId: string;
  academicYearId: string;
  level: GradeLevel;
  educationLevel: "lower_secondary";
  name: string;
  status: GradeStatus;
  description?: string;
}

export interface ClassDocument extends FirestoreDocumentMetadata {
  id: string;
  schoolId: string;
  academicYearId: string;
  gradeId: string;
  code: string;
  name: string;
  status: ClassStatus;
  homeroomAssignmentId?: string;
  roomNumber?: string;
}

export interface SchoolCreateInput {
  id: string;
  schoolId: string;
  name: string;
  code: string;
  status: "inactive";
  currentAcademicYearId: string;
  province?: string;
  district?: string;
}

export interface SchoolUpdateInput {
  status?: SchoolStatus;
  currentAcademicYearId?: string;
  province?: string;
  district?: string;
}

export interface AcademicYearCreateInput {
  id: string;
  label: string;
  status: AcademicYearStatus;
  startAt: Timestamp;
  endAt: Timestamp;
}

export interface AcademicYearUpdateInput {
  status?: AcademicYearStatus;
  startAt?: Timestamp;
  endAt?: Timestamp;
}

export interface GradeCreateInput {
  level: GradeLevel;
  name: string;
  status: GradeStatus;
  description?: string;
}

export interface GradeUpdateInput {
  name?: string;
  status?: GradeStatus;
  description?: string;
}

export interface ClassCreateInput {
  id: string;
  gradeId: string;
  code: string;
  name: string;
  status: ClassStatus;
  homeroomAssignmentId?: string;
  roomNumber?: string;
}

export interface ClassUpdateInput {
  code?: string;
  name?: string;
  status?: ClassStatus;
  homeroomAssignmentId?: string;
  roomNumber?: string;
}

export interface ExpectedSchoolScope {
  schoolId: string;
}

export interface ExpectedYearScope extends ExpectedSchoolScope {
  academicYearId: string;
}

const COMMON_DOCUMENT_KEYS = [
  "id",
  "schoolId",
  "createdAt",
  "updatedAt",
  "createdByUid",
  "updatedByUid",
  "schemaVersion",
];

export class FirestoreSchemaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FirestoreSchemaValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function strictRecord(
  value: unknown,
  name: string,
  allowedKeys: readonly string[],
  requiredKeys: readonly string[]
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new FirestoreSchemaValidationError(`${name} phải là một object.`);
  }
  if (Object.keys(value).some((key) => !allowedKeys.includes(key))) {
    throw new FirestoreSchemaValidationError(`${name} chứa trường không được hỗ trợ.`);
  }
  if (requiredKeys.some((key) => !Object.prototype.hasOwnProperty.call(value, key))) {
    throw new FirestoreSchemaValidationError(`${name} thiếu trường bắt buộc.`);
  }
  return value;
}

function nonEmptyString(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new FirestoreSchemaValidationError(`${name} phải là chuỗi không rỗng.`);
  }
  return value.trim();
}

function optionalString(value: Record<string, unknown>, key: string): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(value, key)) return undefined;
  return nonEmptyString(value[key], key);
}

function documentId(value: unknown, name: string): string {
  const result = nonEmptyString(value, name);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(result)) {
    throw new FirestoreSchemaValidationError(`${name} không phải document ID hợp lệ.`);
  }
  return result;
}

export function isAcademicYearId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{4})$/.exec(value);
  return match !== null && Number(match[2]) === Number(match[1]) + 1;
}

export function assertAcademicYearId(value: unknown, name = "academicYearId"): string {
  if (!isAcademicYearId(value)) {
    throw new FirestoreSchemaValidationError(`${name} phải có định dạng YYYY-YYYY.`);
  }
  return value;
}

export function isGradeLevel(value: unknown): value is GradeLevel {
  return GRADE_LEVELS.includes(value as GradeLevel);
}

export function gradeIdForLevel(level: GradeLevel): string {
  return `grade-${level}`;
}

function statusValue<T extends string>(
  value: unknown,
  allowed: readonly T[],
  name: string
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new FirestoreSchemaValidationError(`${name} không hợp lệ.`);
  }
  return value as T;
}

function timestampValue(value: unknown, name: string): Timestamp {
  if (!(value instanceof Timestamp)) {
    throw new FirestoreSchemaValidationError(`${name} phải là Firestore Timestamp.`);
  }
  return value;
}

function parseMetadata(record: Record<string, unknown>): FirestoreDocumentMetadata {
  if (record.schemaVersion !== FIRESTORE_SCHOOL_SCHEMA_VERSION) {
    throw new FirestoreSchemaValidationError("schemaVersion không được hỗ trợ.");
  }
  return {
    createdAt: timestampValue(record.createdAt, "createdAt"),
    updatedAt: timestampValue(record.updatedAt, "updatedAt"),
    createdByUid: nonEmptyString(record.createdByUid, "createdByUid"),
    updatedByUid: nonEmptyString(record.updatedByUid, "updatedByUid"),
    schemaVersion: FIRESTORE_SCHOOL_SCHEMA_VERSION,
  };
}

function assertScope(
  record: Record<string, unknown>,
  expected: ExpectedYearScope | undefined
): void {
  if (!expected) return;
  if (record.schoolId !== expected.schoolId || record.academicYearId !== expected.academicYearId) {
    throw new FirestoreSchemaValidationError("Tài liệu không khớp schoolId/academicYearId trong đường dẫn.");
  }
}

export function parseSchoolDocument(value: unknown): SchoolDocument {
  const record = strictRecord(
    value,
    "school",
    [
      ...COMMON_DOCUMENT_KEYS,
      "name",
      "code",
      "status",
      "currentAcademicYearId",
      "province",
      "district",
    ],
    [
      ...COMMON_DOCUMENT_KEYS,
      "name",
      "code",
      "status",
      "currentAcademicYearId",
    ]
  );
  const id = documentId(record.id, "id");
  const schoolId = documentId(record.schoolId, "schoolId");
  const code = nonEmptyString(record.code, "code");
  const name = nonEmptyString(record.name, "name");
  if (
    id !== schoolId
    || id !== PROJECT_SCHOOL.id
    || code !== PROJECT_SCHOOL.code
    || name !== PROJECT_SCHOOL.name
  ) {
    throw new FirestoreSchemaValidationError("Danh tính trường không khớp cấu hình dự án.");
  }
  const province = optionalString(record, "province");
  const district = optionalString(record, "district");
  return {
    ...parseMetadata(record),
    id,
    schoolId,
    name,
    code,
    status: statusValue(record.status, ["active", "inactive"], "status"),
    currentAcademicYearId: assertAcademicYearId(record.currentAcademicYearId, "currentAcademicYearId"),
    ...(province ? { province } : {}),
    ...(district ? { district } : {}),
  };
}

export function parseSchoolCreateInput(value: unknown): SchoolCreateInput {
  const record = strictRecord(
    value,
    "school input",
    ["id", "schoolId", "name", "code", "status", "currentAcademicYearId", "province", "district"],
    ["id", "schoolId", "name", "code", "status", "currentAcademicYearId"]
  );
  const province = optionalString(record, "province");
  const district = optionalString(record, "district");
  const input = {
    id: documentId(record.id, "id"),
    schoolId: documentId(record.schoolId, "schoolId"),
    name: nonEmptyString(record.name, "name"),
    code: nonEmptyString(record.code, "code"),
    status: statusValue(record.status, ["inactive"], "status"),
    currentAcademicYearId: assertAcademicYearId(record.currentAcademicYearId, "currentAcademicYearId"),
    ...(province ? { province } : {}),
    ...(district ? { district } : {}),
  };
  if (
    input.id !== PROJECT_SCHOOL.id
    || input.schoolId !== PROJECT_SCHOOL.id
    || input.name !== PROJECT_SCHOOL.name
    || input.code !== PROJECT_SCHOOL.code
  ) {
    throw new FirestoreSchemaValidationError("Không được đổi hoặc tạo trùng danh tính trường dự án.");
  }
  return input;
}

export function parseAcademicYearDocument(
  value: unknown,
  expected?: ExpectedSchoolScope & { academicYearId?: string }
): AcademicYearDocument {
  const record = strictRecord(
    value,
    "academic year",
    [
      ...COMMON_DOCUMENT_KEYS,
      "label",
      "status",
      "startAt",
      "endAt",
    ],
    [
      ...COMMON_DOCUMENT_KEYS,
      "label",
      "status",
      "startAt",
      "endAt",
    ]
  );
  const id = documentId(record.id, "id");
  const schoolId = documentId(record.schoolId, "schoolId");
  const label = assertAcademicYearId(record.label, "label");
  if (id !== label || (expected && schoolId !== expected.schoolId)
    || (expected?.academicYearId && id !== expected.academicYearId)) {
    throw new FirestoreSchemaValidationError("Academic year không khớp document ID hoặc school scope.");
  }
  const startAt = timestampValue(record.startAt, "startAt");
  const endAt = timestampValue(record.endAt, "endAt");
  if (startAt.toMillis() >= endAt.toMillis()) {
    throw new FirestoreSchemaValidationError("startAt phải trước endAt.");
  }
  return {
    ...parseMetadata(record),
    id,
    schoolId,
    label,
    status: statusValue(record.status, ["planned", "active", "closed"], "status"),
    startAt,
    endAt,
  };
}

export function parseAcademicYearCreateInput(value: unknown, expectedYearId?: string): AcademicYearCreateInput {
  const record = strictRecord(
    value,
    "academic year input",
    ["id", "label", "status", "startAt", "endAt"],
    ["id", "label", "status", "startAt", "endAt"]
  );
  const id = assertAcademicYearId(record.id, "id");
  const label = assertAcademicYearId(record.label, "label");
  const startAt = timestampValue(record.startAt, "startAt");
  const endAt = timestampValue(record.endAt, "endAt");
  if (id !== label || (expectedYearId && id !== expectedYearId) || startAt.toMillis() >= endAt.toMillis()) {
    throw new FirestoreSchemaValidationError("Thông tin academic year không hợp lệ hoặc sai yearId.");
  }
  return {
    id,
    label,
    status: statusValue(record.status, ["planned", "active", "closed"], "status"),
    startAt,
    endAt,
  };
}

export function parseGradeDocument(
  value: unknown,
  expected?: ExpectedYearScope & { gradeId?: string }
): GradeDocument {
  const record = strictRecord(
    value,
    "grade",
    [...COMMON_DOCUMENT_KEYS, "academicYearId", "level", "educationLevel", "name", "status", "description"],
    [...COMMON_DOCUMENT_KEYS, "academicYearId", "level", "educationLevel", "name", "status"]
  );
  const id = documentId(record.id, "id");
  const schoolId = documentId(record.schoolId, "schoolId");
  const academicYearId = assertAcademicYearId(record.academicYearId);
  assertScope(record, expected);
  if (!isGradeLevel(record.level) || id !== gradeIdForLevel(record.level)) {
    throw new FirestoreSchemaValidationError("gradeId phải khớp cấp khối 6–9.");
  }
  if (expected?.gradeId && id !== expected.gradeId) {
    throw new FirestoreSchemaValidationError("gradeId không khớp đường dẫn.");
  }
  if (record.educationLevel !== "lower_secondary") {
    throw new FirestoreSchemaValidationError("educationLevel phải là lower_secondary.");
  }
  const description = optionalString(record, "description");
  return {
    ...parseMetadata(record),
    id,
    schoolId,
    academicYearId,
    level: record.level,
    educationLevel: "lower_secondary",
    name: nonEmptyString(record.name, "name"),
    status: statusValue(record.status, ["active", "archived"], "status"),
    ...(description ? { description } : {}),
  };
}

export function parseGradeCreateInput(value: unknown): GradeCreateInput {
  const record = strictRecord(
    value,
    "grade input",
    ["level", "name", "status", "description"],
    ["level", "name", "status"]
  );
  if (!isGradeLevel(record.level)) {
    throw new FirestoreSchemaValidationError("Khối học chỉ hỗ trợ lớp 6–9.");
  }
  const description = optionalString(record, "description");
  return {
    level: record.level,
    name: nonEmptyString(record.name, "name"),
    status: statusValue(record.status, ["active", "archived"], "status"),
    ...(description ? { description } : {}),
  };
}

export function parseClassDocument(
  value: unknown,
  expected?: ExpectedYearScope & { classId?: string }
): ClassDocument {
  const record = strictRecord(
    value,
    "class",
    [
      ...COMMON_DOCUMENT_KEYS,
      "academicYearId",
      "gradeId",
      "code",
      "name",
      "status",
      "homeroomAssignmentId",
      "roomNumber",
    ],
    [
      ...COMMON_DOCUMENT_KEYS,
      "academicYearId",
      "gradeId",
      "code",
      "name",
      "status",
    ]
  );
  const id = documentId(record.id, "id");
  const schoolId = documentId(record.schoolId, "schoolId");
  const academicYearId = assertAcademicYearId(record.academicYearId);
  const gradeId = documentId(record.gradeId, "gradeId");
  assertScope(record, expected);
  if (!/^grade-[6-9]$/.test(gradeId) || (expected?.classId && id !== expected.classId)) {
    throw new FirestoreSchemaValidationError("classId hoặc gradeId không hợp lệ.");
  }
  const name = nonEmptyString(record.name, "name");
  if (id.toLowerCase() === name.toLowerCase()) {
    throw new FirestoreSchemaValidationError("Không dùng tên lớp làm document ID.");
  }
  const homeroomAssignmentId = record.homeroomAssignmentId === undefined
    ? undefined
    : documentId(record.homeroomAssignmentId, "homeroomAssignmentId");
  const roomNumber = optionalString(record, "roomNumber");
  return {
    ...parseMetadata(record),
    id,
    schoolId,
    academicYearId,
    gradeId,
    code: nonEmptyString(record.code, "code"),
    name,
    status: statusValue(record.status, ["active", "locked", "archived"], "status"),
    ...(homeroomAssignmentId ? { homeroomAssignmentId } : {}),
    ...(roomNumber ? { roomNumber } : {}),
  };
}

export function parseClassCreateInput(value: unknown): ClassCreateInput {
  const record = strictRecord(
    value,
    "class input",
    ["id", "gradeId", "code", "name", "status", "homeroomAssignmentId", "roomNumber"],
    ["id", "gradeId", "code", "name", "status"]
  );
  const id = documentId(record.id, "id");
  const name = nonEmptyString(record.name, "name");
  if (id.toLowerCase() === name.toLowerCase()) {
    throw new FirestoreSchemaValidationError("Không dùng tên lớp làm document ID.");
  }
  const gradeId = documentId(record.gradeId, "gradeId");
  if (!/^grade-[6-9]$/.test(gradeId)) {
    throw new FirestoreSchemaValidationError("gradeId phải thuộc khối 6–9.");
  }
  const homeroomAssignmentId = record.homeroomAssignmentId === undefined
    ? undefined
    : documentId(record.homeroomAssignmentId, "homeroomAssignmentId");
  const roomNumber = optionalString(record, "roomNumber");
  return {
    id,
    gradeId,
    code: nonEmptyString(record.code, "code"),
    name,
    status: statusValue(record.status, ["active", "locked", "archived"], "status"),
    ...(homeroomAssignmentId ? { homeroomAssignmentId } : {}),
    ...(roomNumber ? { roomNumber } : {}),
  };
}
