import { test } from "node:test";
import * as assert from "node:assert/strict";
import {
  assertStorageWriteLockClear,
  STORAGE_WRITE_LOCK_NAME,
  STORAGE_WRITE_LOCK_KEY,
  withStorageWriteLock,
  type CoordinatedStorage,
} from "../src/services/storageWriteLock";

class FixtureStorage implements CoordinatedStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

function installBrowser(storage: FixtureStorage, locks?: unknown): () => void {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { document: {}, localStorage: storage },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { locks },
  });
  return () => {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
  };
}

test("a restore lock blocks a second tab's ordinary write until restore finishes", async () => {
  const storage = new FixtureStorage();
  let locked = false;
  const locks = {
    request: async (
      name: string,
      options: { ifAvailable?: boolean },
      callback: (lock: { name: string } | null) => Promise<unknown>
    ) => {
      assert.equal(name, STORAGE_WRITE_LOCK_NAME);
      if (locked && options.ifAvailable) return callback(null);
      locked = true;
      try {
        return await callback({ name });
      } finally {
        locked = false;
      }
    },
  };
  const restoreRunning = installBrowser(storage, locks);
  let finishRestore!: () => void;
  let signalRestoreStarted!: () => void;
  const restoreStarted = new Promise<void>((resolve) => {
    signalRestoreStarted = resolve;
  });
  const restoreGate = new Promise<void>((resolve) => {
    finishRestore = resolve;
  });

  try {
    const restore = withStorageWriteLock(storage, async () => {
      signalRestoreStarted();
      await restoreGate;
    });
    await restoreStarted;

    assert.doesNotThrow(assertStorageWriteLockClear);
    assert.equal(storage.getItem("protected-data"), null);
    await assert.rejects(
      withStorageWriteLock(storage, () => {
        storage.setItem("protected-data", "other-tab-write");
      }),
      /tab khác/i
    );
    assert.equal(storage.getItem("protected-data"), null);

    finishRestore();
    await restore;
    assert.equal(storage.getItem(STORAGE_WRITE_LOCK_KEY), null);
    assert.throws(assertStorageWriteLockClear, /chưa lấy khóa/i);
  } finally {
    finishRestore();
    restoreRunning();
  }
});

test("browser writes fail closed when Web Locks is unavailable", async () => {
  const storage = new FixtureStorage();
  const restoreBrowser = installBrowser(storage);
  try {
    assert.throws(assertStorageWriteLockClear, /không hỗ trợ khóa/i);
    await assert.rejects(
      withStorageWriteLock(storage, () => storage.setItem("protected-data", "unsafe")),
      /không hỗ trợ khóa/i
    );
    assert.equal(storage.getItem("protected-data"), null);
  } finally {
    restoreBrowser();
  }
});

test("two tabs cannot overwrite the same protected key concurrently", async () => {
  const storage = new FixtureStorage();
  let locked = false;
  const locks = {
    request: async (
      name: string,
      options: { ifAvailable?: boolean },
      callback: (lock: { name: string } | null) => Promise<unknown>
    ) => {
      assert.equal(name, STORAGE_WRITE_LOCK_NAME);
      if (locked && options.ifAvailable) return callback(null);
      locked = true;
      try {
        return await callback({ name });
      } finally {
        locked = false;
      }
    },
  };
  const restoreBrowser = installBrowser(storage, locks);
  let finishFirstWrite!: () => void;
  let signalFirstWrite!: () => void;
  const firstWriteStarted = new Promise<void>((resolve) => {
    signalFirstWrite = resolve;
  });
  const firstWriteGate = new Promise<void>((resolve) => {
    finishFirstWrite = resolve;
  });

  try {
    const firstWrite = withStorageWriteLock(storage, async () => {
      signalFirstWrite();
      await firstWriteGate;
      storage.setItem("protected-data", "first-tab");
    });
    await firstWriteStarted;

    await assert.rejects(
      withStorageWriteLock(storage, () => storage.setItem("protected-data", "second-tab")),
      /tab khác/i
    );
    assert.equal(storage.getItem("protected-data"), null);

    finishFirstWrite();
    await firstWrite;
    await withStorageWriteLock(storage, () => storage.setItem("protected-data", "second-tab"));
    assert.equal(storage.getItem("protected-data"), "second-tab");
  } finally {
    finishFirstWrite();
    restoreBrowser();
  }
});

test("writes to different keys share the same lock and retain both values", async () => {
  const storage = new FixtureStorage();
  let locked = false;
  const locks = {
    request: async (
      name: string,
      options: { ifAvailable?: boolean },
      callback: (lock: { name: string } | null) => Promise<unknown>
    ) => {
      assert.equal(name, STORAGE_WRITE_LOCK_NAME);
      if (locked && options.ifAvailable) return callback(null);
      locked = true;
      try {
        return await callback({ name });
      } finally {
        locked = false;
      }
    },
  };
  const restoreBrowser = installBrowser(storage, locks);
  let finishFirstWrite!: () => void;
  let signalFirstWrite!: () => void;
  const firstWriteStarted = new Promise<void>((resolve) => {
    signalFirstWrite = resolve;
  });
  const firstWriteGate = new Promise<void>((resolve) => {
    finishFirstWrite = resolve;
  });

  try {
    const firstWrite = withStorageWriteLock(storage, async () => {
      signalFirstWrite();
      await firstWriteGate;
      storage.setItem("protected-a", "value-a");
    });
    await firstWriteStarted;
    await assert.rejects(
      withStorageWriteLock(storage, () => storage.setItem("protected-b", "value-b")),
      /tab khác/i
    );
    assert.equal(storage.getItem("protected-b"), null);
    finishFirstWrite();
    await firstWrite;
    await withStorageWriteLock(storage, () => storage.setItem("protected-b", "value-b"));
    assert.equal(storage.getItem("protected-a"), "value-a");
    assert.equal(storage.getItem("protected-b"), "value-b");
  } finally {
    finishFirstWrite();
    restoreBrowser();
  }
});

test("a failed operation releases the lock and the next tab can write", async () => {
  const storage = new FixtureStorage();
  let locked = false;
  const locks = {
    request: async (
      name: string,
      options: { ifAvailable?: boolean },
      callback: (lock: { name: string } | null) => Promise<unknown>
    ) => {
      if (locked && options.ifAvailable) return callback(null);
      locked = true;
      try {
        return await callback({ name });
      } finally {
        locked = false;
      }
    },
  };
  const restoreBrowser = installBrowser(storage, locks);
  try {
    await assert.rejects(
      withStorageWriteLock(storage, () => {
        storage.setItem("protected-data", "partial");
        throw new Error("simulated write failure");
      }),
      /simulated write failure/
    );
    assert.equal(storage.getItem(STORAGE_WRITE_LOCK_KEY), null);
    await withStorageWriteLock(storage, () => storage.setItem("protected-data", "recovered"));
    assert.equal(storage.getItem("protected-data"), "recovered");
  } finally {
    restoreBrowser();
  }
});

test("a stale marker from an interrupted tab is cleared only after acquiring Web Lock", async () => {
  const storage = new FixtureStorage();
  let locked = false;
  const locks = {
    request: async (
      name: string,
      options: { ifAvailable?: boolean },
      callback: (lock: { name: string } | null) => Promise<unknown>
    ) => {
      if (locked && options.ifAvailable) return callback(null);
      locked = true;
      try {
        return await callback({ name });
      } finally {
        locked = false;
      }
    },
  };
  const restoreBrowser = installBrowser(storage, locks);
  try {
    storage.setItem(STORAGE_WRITE_LOCK_KEY, "interrupted-tab-owner");
    await withStorageWriteLock(storage, () => storage.setItem("protected-data", "safe"));
    assert.equal(storage.getItem("protected-data"), "safe");
    assert.equal(storage.getItem(STORAGE_WRITE_LOCK_KEY), null);
  } finally {
    restoreBrowser();
  }
});
