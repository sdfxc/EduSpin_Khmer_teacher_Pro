import { doc, onSnapshot } from "firebase/firestore";
import { TeacherAccount } from "../types";
import { auth, db, handleFirestoreError, isQuotaExceeded, OperationType } from "./firebase";
import {
  CloudWorkspacePayload,
  cloudLoadLatestWorkspace,
  getLastKnownCloudVersion,
  getSyncClientId,
  isApplyingRemoteSync,
  isSyncedWorkspaceStorageKey,
  recordLocalKeyTimestamp,
  setLastKnownCloudVersion,
} from "./cloudAccountClient";

export interface RealtimeAccountSyncCallbacks {
  onWorkspaceUpdated: (workspace: CloudWorkspacePayload) => void;
  onProfileUpdated: (account: TeacherAccount) => void;
  onLocalStorageMutated?: (key: string) => void;
  onReconnectOrFocus?: () => void | Promise<void>;
}

let storageHookInstalled = false;
const storageMutationListeners = new Set<(key: string) => void>();

/**
 * Lightweight, loop-safe localStorage observer so edits made inside sub-panels
 * (Exams, Lesson Plans, Attendance, Smart Notes, Groups) are detected and synced
 * across devices automatically via Firebase Firestore.
 */
function ensureLocalStorageMutationHook() {
  if (typeof window === "undefined" || storageHookInstalled) return;
  storageHookInstalled = true;

  try {
    const proto = Storage.prototype;
    const origSetItem = proto.setItem;
    const origRemoveItem = proto.removeItem;

    proto.setItem = function patchedSetItem(this: Storage, key: string, value: string) {
      const prev = this === window.localStorage ? this.getItem(key) : null;
      origSetItem.call(this, key, value);
      if (
        this === window.localStorage &&
        !isApplyingRemoteSync() &&
        prev !== String(value) &&
        isSyncedWorkspaceStorageKey(key)
      ) {
        recordLocalKeyTimestamp(key);
        storageMutationListeners.forEach((cb) => {
          try {
            cb(key);
          } catch {}
        });
      }
    };

    proto.removeItem = function patchedRemoveItem(this: Storage, key: string) {
      const existed = this === window.localStorage ? this.getItem(key) !== null : false;
      origRemoveItem.call(this, key);
      if (
        this === window.localStorage &&
        !isApplyingRemoteSync() &&
        existed &&
        isSyncedWorkspaceStorageKey(key)
      ) {
        recordLocalKeyTimestamp(key);
        storageMutationListeners.forEach((cb) => {
          try {
            cb(key);
          } catch {}
        });
      }
    };
  } catch {
    // Non-fatal on restricted environments
  }
}

export interface RealtimeAccountSyncHandle {
  requestLatestNow: (force?: boolean, showIndicator?: boolean) => Promise<boolean>;
  notifySameBrowserTabs: (workspace: CloudWorkspacePayload) => void;
  disconnect: () => void;
}

/**
 * Opens a live Firestore listener on teachers/{uid}/workspace/meta so changes saved
 * on desktop immediately sync to iPad/phone (works on both AI Studio and Vercel).
 */
export function connectRealtimeAccountSync(
  accountId: string,
  callbacks: RealtimeAccountSyncCallbacks
): RealtimeAccountSyncHandle {
  if (typeof window === "undefined" || !accountId) {
    return {
      requestLatestNow: async () => false,
      notifySameBrowserTabs: () => {},
      disconnect: () => {},
    };
  }

  ensureLocalStorageMutationHook();

  let disposed = false;
  let fetchInFlight = false;
  let bc: BroadcastChannel | null = null;
  let unsubMeta: (() => void) | null = null;
  const clientId = getSyncClientId();
  const normalizedAccountId = accountId.trim().toLowerCase().replace(/^@/, "");

  const matchesAccountId = (candidate?: string | null) => {
    if (!candidate) return true;
    return String(candidate).trim().toLowerCase().replace(/^@/, "") === normalizedAccountId;
  };

  const handleIncomingWorkspace = (workspace: CloudWorkspacePayload | null | undefined) => {
    if (!workspace || disposed) return;
    if (workspace.accountId && !matchesAccountId(workspace.accountId)) return;
    const incomingVersion = typeof workspace.version === "number" ? workspace.version : 0;
    if (incomingVersion > 0 && incomingVersion <= getLastKnownCloudVersion()) {
      return;
    }
    if (incomingVersion > 0) {
      setLastKnownCloudVersion(incomingVersion);
    }
    callbacks.onWorkspaceUpdated(workspace);
  };

  const fetchLatest = async (force = false, showIndicator = false): Promise<boolean> => {
    if (disposed || fetchInFlight || !auth.currentUser) return false;
    if (auth.currentUser.uid.toLowerCase() !== normalizedAccountId) return false;
    fetchInFlight = true;
    try {
      const res = await cloudLoadLatestWorkspace(accountId, {
        sinceVersion: force ? 0 : getLastKnownCloudVersion(),
        showIndicator,
      });
      if (!disposed && res.ok && !res.unchanged && res.workspace) {
        if (force) {
          if (typeof res.workspace.version === "number" && res.workspace.version > 0) {
            setLastKnownCloudVersion(res.workspace.version);
          }
          callbacks.onWorkspaceUpdated(res.workspace);
        } else {
          handleIncomingWorkspace(res.workspace);
        }
        return true;
      }
      return res.ok;
    } finally {
      fetchInFlight = false;
    }
  };

  // Same-browser multi-tab instant sync
  if (typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel(`eduspin_account_sync_${normalizedAccountId}`);
      bc.onmessage = (ev) => {
        if (disposed || !ev?.data || ev.data.originClientId === clientId) return;
        if (ev.data.type === "workspace:updated" && ev.data.workspace) {
          handleIncomingWorkspace(ev.data.workspace);
        } else if (ev.data.type === "profile:updated" && ev.data.account) {
          if (ev.data.account.id && !matchesAccountId(ev.data.account.id)) return;
          callbacks.onProfileUpdated(ev.data.account);
        }
      };
    } catch {
      bc = null;
    }
  }

  const onStorageMutated = (key: string) => {
    if (!disposed) {
      recordLocalKeyTimestamp(key, Date.now(), accountId);
      callbacks.onLocalStorageMutated?.(key);
    }
  };
  storageMutationListeners.add(onStorageMutated);

  // Single lightweight Firestore snapshot listener on workspace/meta (fires only when version changes)
  if (!isQuotaExceeded() && auth.currentUser && auth.currentUser.uid.toLowerCase() === normalizedAccountId) {
    const metaPath = `teachers/${auth.currentUser.uid}/workspace/meta`;
    try {
      unsubMeta = onSnapshot(
        doc(db, "teachers", auth.currentUser.uid, "workspace", "meta"),
        (snap) => {
          if (disposed || !snap.exists()) return;
          const data = snap.data() as Record<string, any>;
          if (data?.originClientId === clientId) return;
          const remoteVer = Number(data?.version || 0);
          if (remoteVer > getLastKnownCloudVersion()) {
            fetchLatest(false, false).catch(() => {});
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, metaPath);
        }
      );
    } catch {
      unsubMeta = null;
    }
  }

  let lastWakeSyncAt = 0;
  const WAKE_SYNC_COOLDOWN_MS = 15_000;

  const triggerWakeSync = (bypassCooldown = false) => {
    if (disposed || document.visibilityState === "hidden") return;
    const now = Date.now();
    if (!bypassCooldown && now - lastWakeSyncAt < WAKE_SYNC_COOLDOWN_MS) {
      return;
    }
    lastWakeSyncAt = now;
    Promise.resolve(callbacks.onReconnectOrFocus?.())
      .catch(() => {})
      .finally(() => {
        if (!disposed) fetchLatest(false, false).catch(() => {});
      });
  };

  const handleVisibilityOrFocus = () => triggerWakeSync(false);
  const handleOnline = () => triggerWakeSync(true);

  document.addEventListener("visibilitychange", handleVisibilityOrFocus);
  window.addEventListener("focus", handleVisibilityOrFocus);
  window.addEventListener("online", handleOnline);

  return {
    requestLatestNow: (force = false, showIndicator = false) => fetchLatest(force, showIndicator),
    notifySameBrowserTabs: (workspace: CloudWorkspacePayload) => {
      if (bc && workspace) {
        try {
          bc.postMessage({
            type: "workspace:updated",
            originClientId: clientId,
            workspace,
          });
        } catch {}
      }
    },
    disconnect: () => {
      disposed = true;
      storageMutationListeners.delete(onStorageMutated);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("online", handleOnline);
      if (unsubMeta) {
        try {
          unsubMeta();
        } catch {}
        unsubMeta = null;
      }
      if (bc) {
        try {
          bc.close();
        } catch {}
        bc = null;
      }
    },
  };
}
