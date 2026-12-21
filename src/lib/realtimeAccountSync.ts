import { TeacherAccount } from "../types";
import {
  CloudWorkspacePayload,
  cloudLoadLatestWorkspace,
  getCloudSessionToken,
  getLastKnownCloudVersion,
  getSyncClientId,
  isApplyingRemoteSync,
  isSyncedWorkspaceStorageKey,
  recordLocalKeyTimestamp,
  setLastKnownCloudVersion,
} from "./cloudflareAccountClient";

export interface RealtimeAccountSyncCallbacks {
  onWorkspaceUpdated: (workspace: CloudWorkspacePayload) => void;
  onProfileUpdated: (account: TeacherAccount) => void;
  onLocalStorageMutated?: (key: string) => void;
  onReconnectOrFocus?: () => void | Promise<void>;
}

function detectDeviceLabel(): string {
  if (typeof navigator === "undefined") return "web";
  const ua = navigator.userAgent || "";
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "ipad";
  if (/iPhone/i.test(ua)) return "iphone";
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? "android-phone" : "android-tablet";
  return "desktop";
}

function buildAccountSyncWsUrl(token: string | null): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  params.set("clientId", getSyncClientId());
  params.set("device", detectDeviceLabel());
  const lastVer = getLastKnownCloudVersion();
  if (lastVer > 0) params.set("lastVersion", String(lastVer));
  return `${protocol}//${window.location.host}/ws/account-sync?${params.toString()}`;
}

let storageHookInstalled = false;
const storageMutationListeners = new Set<(key: string) => void>();

/**
 * Installs a lightweight, loop-safe localStorage observer so edits made inside
 * sub-panels (Exams, Lesson Plans, Attendance, Smart Notes, Groups) are detected
 * and pushed to other devices within ~350ms without duplicating code in every panel.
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
 * Opens a resilient real-time WebSocket connection to /ws/account-sync for the signed-in teacher.
 * Automatically handles iOS/iPadOS/Android background resume, network reconnects, same-browser
 * multi-tab BroadcastChannel sync, and HTTP fallback polling when WebSockets are unavailable.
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
  let ws: WebSocket | null = null;
  let wsConnected = false;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;
  let fallbackPollTimer: number | null = null;
  let reconnectAttempts = 0;

  const clientId = getSyncClientId();
  let bc: BroadcastChannel | null = null;

  const normalizedAccountId = accountId.trim().toLowerCase().replace(/^@/, "");
  const matchesAccountId = (candidate?: string | null) => {
    if (!candidate) return true;
    return String(candidate).trim().toLowerCase().replace(/^@/, "") === normalizedAccountId;
  };

  const handleIncomingWorkspace = (workspace: CloudWorkspacePayload | null | undefined) => {
    if (!workspace || disposed) return;
    if (workspace.accountId && !matchesAccountId(workspace.accountId)) {
      console.warn("[RealtimeSync] Ignored mismatched workspace for another account");
      return;
    }
    const incomingVersion = typeof workspace.version === "number" ? workspace.version : 0;
    if (incomingVersion > 0 && incomingVersion <= getLastKnownCloudVersion()) {
      return;
    }
    if (incomingVersion > 0) {
      setLastKnownCloudVersion(incomingVersion);
    }
    callbacks.onWorkspaceUpdated(workspace);
  };

  // Fast same-browser multi-tab sync (< 10ms)
  if (typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel(`eduspin_account_sync_${normalizedAccountId}`);
      bc.onmessage = (ev) => {
        if (disposed || !ev?.data) return;
        if (ev.data.originClientId === clientId) return;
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

  const clearTimers = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  let httpPollInFlight = false;
  let lastHttpPollAt = 0;
  let authPaused = false;

  const fetchLatestOverHttp = async (force = false, showIndicator = false): Promise<boolean> => {
    if (disposed) return false;
    if (!force && document.visibilityState === "hidden") return false;
    if (authPaused && !force && !getCloudSessionToken()) return false;
    if (httpPollInFlight && !force) return false;
    httpPollInFlight = true;
    lastHttpPollAt = Date.now();
    try {
      const res = await cloudLoadLatestWorkspace(accountId, {
        sinceVersion: force ? 0 : getLastKnownCloudVersion(),
        showIndicator,
      });
      if (!disposed && res.ok) {
        authPaused = false;
        if (!res.unchanged && res.workspace) {
          if (res.workspace.accountId && !matchesAccountId(res.workspace.accountId)) {
            console.warn("[RealtimeSync] Ignored mismatched HTTP workspace for another account");
            return false;
          }
          if (force) {
            if (typeof res.workspace.version === "number" && res.workspace.version > 0) {
              setLastKnownCloudVersion(res.workspace.version);
            }
            callbacks.onWorkspaceUpdated(res.workspace);
          } else {
            handleIncomingWorkspace(res.workspace);
          }
        }
        return true;
      }
      if (res.needsReauth) {
        authPaused = true;
      }
      return false;
    } finally {
      httpPollInFlight = false;
    }
  };

  const scheduleReconnect = () => {
    if (disposed) return;
    if (reconnectTimer !== null) return;
    const delayMs = Math.min(8000, 600 * Math.pow(1.7, reconnectAttempts));
    reconnectAttempts = Math.min(reconnectAttempts + 1, 8);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      openSocket();
    }, delayMs);
  };

  const openSocket = () => {
    if (disposed) return;
    clearTimers();

    if (ws) {
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onclose = null;
        ws.onerror = null;
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch {}
      ws = null;
    }

    const token = getCloudSessionToken();
    if (!token || authPaused) {
      wsConnected = false;
      return;
    }
    try {
      const socket = new WebSocket(buildAccountSyncWsUrl(token));
      ws = socket;

      socket.onopen = () => {
        if (disposed) {
          try {
            socket.close();
          } catch {}
          return;
        }
        wsConnected = true;
        reconnectAttempts = 0;

        // Keep mobile Safari/Chrome connection alive every 20s
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            try {
              socket.send(JSON.stringify({ type: "ping" }));
            } catch {}
          }
        }, 20000);
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        let msg: any;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!msg || typeof msg.type !== "string") return;

        if (msg.type === "workspace:updated" && msg.workspace) {
          if (msg.originClientId && msg.originClientId === clientId) return;
          handleIncomingWorkspace(msg.workspace);
        } else if (msg.type === "profile:updated" && msg.account) {
          if (msg.originClientId && msg.originClientId === clientId) return;
          if (msg.account.id && !matchesAccountId(msg.account.id)) return;
          callbacks.onProfileUpdated(msg.account);
        } else if (msg.type === "sync:connected") {
          if (typeof msg.latestVersion === "number" && msg.latestVersion > getLastKnownCloudVersion()) {
            try {
              socket.send(
                JSON.stringify({
                  type: "workspace:request_latest",
                  lastVersion: getLastKnownCloudVersion(),
                })
              );
            } catch {}
          }
        }
      };

      socket.onclose = (ev) => {
        wsConnected = false;
        clearTimers();
        // If rejected as unauthorized (1008), wait slightly longer for session refresh
        if (!disposed) {
          if (ev.code === 1008) {
            reconnectAttempts = Math.max(reconnectAttempts, 4);
          }
          scheduleReconnect();
        }
      };

      socket.onerror = () => {
        wsConnected = false;
      };
    } catch {
      wsConnected = false;
      scheduleReconnect();
    }
  };

  const requestLatestNow = async (force = false, showIndicator = false): Promise<boolean> => {
    if (disposed) return false;
    if (force) {
      return fetchLatestOverHttp(true, showIndicator);
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(
          JSON.stringify({
            type: "workspace:request_latest",
            lastVersion: getLastKnownCloudVersion(),
            force: false,
          })
        );
        return true;
      } catch {}
    }
    return fetchLatestOverHttp(false, showIndicator);
  };

  // Mobile/iOS/Android wake-up & network recovery handlers
  const handleWakeUp = () => {
    if (disposed || document.visibilityState === "hidden") return;
    if (getCloudSessionToken()) {
      authPaused = false;
    }
    if (authPaused) return;
    Promise.resolve(callbacks.onReconnectOrFocus?.())
      .catch(() => {})
      .finally(() => {
        if (disposed || authPaused) return;
        if (!ws || ws.readyState !== WebSocket.OPEN) {
          reconnectAttempts = 0;
          openSocket();
          fetchLatestOverHttp(false, false).catch(() => {});
        } else {
          fetchLatestOverHttp(false, false).catch(() => {});
        }
      });
  };

  const handleOnline = () => {
    if (disposed) return;
    authPaused = false;
    reconnectAttempts = 0;
    Promise.resolve(callbacks.onReconnectOrFocus?.())
      .catch(() => {})
      .finally(() => {
        if (disposed) return;
        openSocket();
        fetchLatestOverHttp(false, false).catch(() => {});
      });
  };

  document.addEventListener("visibilitychange", handleWakeUp);
  window.addEventListener("focus", handleWakeUp);
  window.addEventListener("pageshow", handleWakeUp);
  window.addEventListener("online", handleOnline);

  // Smart version polling: every 3s when WS is disconnected (Vercel serverless / strict mobile networks),
  // plus a feather-light 12s safety heartbeat even while WS is open (multi-instance consistency).
  fallbackPollTimer = window.setInterval(() => {
    if (disposed || document.visibilityState !== "visible" || navigator.onLine === false) return;
    if (authPaused && !getCloudSessionToken()) return;
    const now = Date.now();
    if (!wsConnected) {
      fetchLatestOverHttp(false, false).catch(() => {});
    } else if (now - lastHttpPollAt >= 12_000) {
      fetchLatestOverHttp(false, false).catch(() => {});
    }
  }, 3000);

  openSocket();

  return {
    requestLatestNow,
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
      clearTimers();
      if (fallbackPollTimer !== null) {
        window.clearInterval(fallbackPollTimer);
        fallbackPollTimer = null;
      }
      storageMutationListeners.delete(onStorageMutated);
      document.removeEventListener("visibilitychange", handleWakeUp);
      window.removeEventListener("focus", handleWakeUp);
      window.removeEventListener("pageshow", handleWakeUp);
      window.removeEventListener("online", handleOnline);
      if (ws) {
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onclose = null;
          ws.onerror = null;
          ws.close();
        } catch {}
        ws = null;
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
