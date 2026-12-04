import * as assert from "node:assert/strict";
import { test, after } from "node:test";
import { deleteApp, initializeApp } from "firebase/app";
import { getAuth, type User, type UserCredential } from "firebase/auth";
import {
  doc,
  getFirestore,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import {
  createFirebaseAdminAuthService,
  type AdminAuthSession,
} from "../src/services/firebaseAdminAuthService";

const app = initializeApp(
  { apiKey: "unit-test-api-key", projectId: "firebase-admin-auth-unit-tests" },
  "firebase-admin-auth-service-unit-tests"
);
const auth = getAuth(app);
const firestore = getFirestore(app);

after(async () => deleteApp(app));

interface HarnessOptions {
  uid?: string;
  email?: string;
  role?: "super_admin" | "admin" | "teacher";
  status?: "active" | "pending" | "locked";
  verified?: boolean;
  emailVerified?: boolean;
  tokenVerified?: boolean;
  link?: Record<string, unknown>;
  profile?: Record<string, unknown>;
  linkDocumentId?: string;
  profileDocumentId?: string;
  initialSession?: boolean;
  sendEmailError?: Error;
  signOutError?: Error;
}

function snapshot(
  reference: DocumentReference<DocumentData>,
  data: Record<string, unknown> | undefined,
  documentId = reference.id
): DocumentSnapshot<DocumentData> {
  return {
    id: documentId,
    exists: () => data !== undefined,
    data: () => data,
    metadata: { fromCache: false, hasPendingWrites: false },
    ref: reference,
  } as DocumentSnapshot<DocumentData>;
}

function createHarness(options: HarnessOptions = {}) {
  const uid = options.uid ?? "fake-teacher-uid";
  const email = options.email ?? "teacher@example.test";
  const role = options.role ?? "teacher";
  const status = options.status ?? "active";
  const internalAccountId = role === "super_admin" ? "super-admin-root" : "fake-teacher";
  const schoolId = role === "super_admin" ? "school-thcs-quang-chau" : "fake-school";
  const user = {
    uid,
    email,
    emailVerified: options.emailVerified ?? options.verified ?? true,
  } as User;
  const link = {
    authUid: uid,
    internalAccountId,
    role,
    status,
    schoolId,
    ...options.link,
  };
  const profile = {
    authUid: uid,
    contactEmail: email,
    fullName: "Test account",
    role,
    status,
    schoolId,
    ...options.profile,
  };
  let stateListener: ((user: User | null) => void) | undefined;
  let readCount = 0;
  let sendEmailCount = 0;
  let signOutCount = 0;
  let reloadCount = 0;
  let forceRefreshCount = 0;
  const initialUser = options.initialSession ? user : null;

  const service = createFirebaseAdminAuthService(auth, firestore, {
    setPersistence: async () => {},
    signInWithEmailAndPassword: async () => ({ user } as UserCredential),
    signOut: async () => {
      signOutCount += 1;
      if (options.signOutError) throw options.signOutError;
      stateListener?.(null);
    },
    reload: async () => {
      reloadCount += 1;
    },
    getIdTokenResult: async () => {
      forceRefreshCount += 1;
      return { claims: { email_verified: options.tokenVerified ?? options.verified ?? true } };
    },
    sendEmailVerification: async () => {
      sendEmailCount += 1;
      if (options.sendEmailError) throw options.sendEmailError;
    },
    onAuthStateChanged: (
      _auth,
      next
    ): Unsubscribe => {
      stateListener = next;
      queueMicrotask(() => next(initialUser));
      return () => {
        if (stateListener === next) stateListener = undefined;
      };
    },
    enableFirestoreNetwork: async () => {},
    readDocumentFromServer: async (reference) => {
      readCount += 1;
      if (reference.path === `accountLinks/${uid}`) {
        return snapshot(reference, link, options.linkDocumentId ?? uid);
      }
      if (reference.path === `users/${String(link.internalAccountId)}`) {
        return snapshot(
          reference,
          profile,
          options.profileDocumentId ?? String(link.internalAccountId)
        );
      }
      return snapshot(reference, undefined);
    },
    watchDocument: () => () => {},
  });

  return {
    service,
    user,
    get readCount() { return readCount; },
    get sendEmailCount() { return sendEmailCount; },
    get signOutCount() { return signOutCount; },
    get reloadCount() { return reloadCount; },
    get forceRefreshCount() { return forceRefreshCount; },
  };
}

test("unverified sign-in sends verification email and revokes Auth session", async () => {
  const harness = createHarness({ verified: false });

  await assert.rejects(harness.service.signIn("teacher@example.test", "password"), /Email chưa được xác minh/);
  assert.equal(harness.sendEmailCount, 1);
  assert.equal(harness.signOutCount, 1);
  assert.equal(harness.readCount, 0);
});

test("email_verified token claim is required even when the Auth user flag is true", async () => {
  const harness = createHarness({ emailVerified: true, tokenVerified: false });

  await assert.rejects(harness.service.signIn("teacher@example.test", "password"), /Email chưa được xác minh/);
  assert.equal(harness.sendEmailCount, 1);
  assert.equal(harness.signOutCount, 1);
  assert.equal(harness.readCount, 0);
});

test("verification email failure still attempts sign-out and reports both failures separately", async () => {
  const harness = createHarness({
    verified: false,
    sendEmailError: new Error("email delivery failed"),
    signOutError: new Error("sign-out failed"),
  });

  await assert.rejects(
    harness.service.signIn("teacher@example.test", "password"),
    /Chưa gửi được email xác minh.*email delivery failed.*Không thể thu hồi Auth session.*sign-out failed/
  );
  assert.equal(harness.sendEmailCount, 1);
  assert.equal(harness.signOutCount, 1);
  assert.equal(harness.readCount, 0);
});

test("unverified restored session is signed out and reported as signed out", async () => {
  const harness = createHarness({ verified: false, initialSession: true });
  let currentState: AdminAuthSession = { status: "loading" };

  const unsubscribe = harness.service.subscribe((state) => {
    currentState = state;
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error("Timed out waiting for signed-out state.")), 1000);
      const check = () => {
        if (currentState.status !== "signed_out") {
          setTimeout(check, 0);
          return;
        }
        clearTimeout(deadline);
        resolve();
      };
      check();
    });
    assert.equal(harness.signOutCount, 1);
    assert.equal(harness.readCount, 0);
  } finally {
    unsubscribe();
  }
});

test("restored unverified session remains blocked when sign-out fails", async () => {
  const harness = createHarness({
    verified: false,
    initialSession: true,
    signOutError: new Error("sign-out failed"),
  });
  let currentState: AdminAuthSession = { status: "loading" };

  const unsubscribe = harness.service.subscribe((state) => {
    currentState = state;
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error("Timed out waiting for blocked state.")), 1000);
      const check = () => {
        if (currentState.status !== "error") {
          setTimeout(check, 0);
          return;
        }
        clearTimeout(deadline);
        resolve();
      };
      check();
    });
    assert.equal(currentState.status, "error");
    assert.equal(harness.signOutCount, 1);
    assert.equal(harness.readCount, 0);
  } finally {
    unsubscribe();
  }
});

test("account link UID, profile UID, and profile email must match Auth", async (t) => {
  const scenarios: Array<[string, HarnessOptions]> = [
    ["accountLinks.authUid mismatch", { link: { authUid: "another-uid" } }],
    ["profile.authUid mismatch", { profile: { authUid: "another-uid" } }],
    ["profile email mismatch", { profile: { contactEmail: "another@example.test" } }],
    ["accountLinks document ID mismatch", { linkDocumentId: "another-uid" }],
    ["users document ID mismatch", { profileDocumentId: "another-account" }],
  ];

  for (const [name, options] of scenarios) {
    await t.test(name, async () => {
      const harness = createHarness(options);
      await assert.rejects(harness.service.signIn("teacher@example.test", "password"));
      assert.equal(harness.signOutCount, 1);
    });
  }
});

test("pending and locked account mappings cannot sign in", async (t) => {
  for (const status of ["pending", "locked"] as const) {
    await t.test(status, async () => {
      const harness = createHarness({ status });
      await assert.rejects(harness.service.signIn("teacher@example.test", "password"));
      assert.equal(harness.signOutCount, 1);
    });
  }
});

test("designated Super Admin UID resolves to the fixed internal account", async () => {
  const harness = createHarness({
    uid: "m7cPasleY9VECYBCEvaauVdEF6Mq",
    email: "tangngocdien@gmail.com",
    role: "super_admin",
  });

  const account = await harness.service.signIn("tangngocdien@gmail.com", "password");
  assert.equal(account.id, "super-admin-root");
  assert.equal(account.role, "super_admin");
  assert.equal(harness.reloadCount, 1);
  assert.equal(harness.forceRefreshCount, 1);
});

test("another UID cannot claim the Super Admin role", async () => {
  const harness = createHarness({
    role: "super_admin",
    link: { role: "super_admin" },
    profile: { role: "super_admin" },
  });

  await assert.rejects(harness.service.signIn("teacher@example.test", "password"), /Super Admin/);
  assert.equal(harness.signOutCount, 1);
});
