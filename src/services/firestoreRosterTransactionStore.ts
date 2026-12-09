import {
  doc,
  runTransaction,
  serverTimestamp,
  type DocumentData,
  type Firestore,
} from "firebase/firestore";
import {
  createFirestoreDocumentStore,
  type FirestoreDocumentSnapshot,
  type FirestoreDocumentStore,
} from "./firestoreSchoolDataService";

export interface FirestoreRosterTransaction {
  getDocument(path: readonly string[]): Promise<FirestoreDocumentSnapshot | null>;
  createDocument(path: readonly string[], fields: Record<string, unknown>): void;
  updateDocument(path: readonly string[], fields: Record<string, unknown>): void;
  deleteDocument(path: readonly string[]): void;
}

export interface FirestoreRosterTransactionStore extends FirestoreDocumentStore {
  runTransaction<T>(
    operation: (transaction: FirestoreRosterTransaction) => Promise<T>
  ): Promise<T>;
}

export class FirestoreRosterTransactionError extends Error {
  readonly paths: readonly string[];
  readonly cause: unknown;
  readonly code?: string;

  constructor(paths: readonly (readonly string[])[], cause: unknown) {
    super(`Firestore roster transaction failed for ${paths.map((path) => path.join("/")).join(", ")}.`);
    this.name = "FirestoreRosterTransactionError";
    this.paths = paths.map((path) => path.join("/"));
    this.cause = cause;
    if (typeof cause === "object" && cause !== null && "code" in cause
      && typeof cause.code === "string") {
      this.code = cause.code;
    }
  }
}

export function createFirestoreRosterTransactionStore(db: Firestore): FirestoreRosterTransactionStore {
  const documentStore = createFirestoreDocumentStore(db);

  return {
    ...documentStore,

    runTransaction(operation) {
      return runTransaction(db, async (transaction) => operation({
        async getDocument(path) {
          const snapshot = await transaction.get(doc(db, path.join("/")));
          return snapshot.exists()
            ? { documentId: snapshot.id, data: snapshot.data() }
            : null;
        },

        createDocument(path, fields) {
          const data: DocumentData = {
            ...fields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          transaction.set(doc(db, path.join("/")), data);
        },

        updateDocument(path, fields) {
          const data: DocumentData = {
            ...fields,
            updatedAt: serverTimestamp(),
          };
          transaction.update(doc(db, path.join("/")), data);
        },

        deleteDocument(path) {
          transaction.delete(doc(db, path.join("/")));
        },
      }));
    },
  };
}
