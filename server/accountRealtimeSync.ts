import type { IncomingMessage, Server as HttpServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import {
  AccountWorkspaceSnapshot,
  TeacherProfileRecord,
  getAccountProfileById,
  loadWorkspace,
  normalizeKey,
  verifyActiveAccountSession,
  verifySessionToken,
} from "./cloudflareAccountStore.js";

const SESSION_COOKIE_NAME = "eduspin_cloud_session";

interface AccountSyncClient {
  ws: WebSocket;
  accountId: string;
  clientId: string;
  deviceLabel: string;
  connectedAt: number;
  isAlive: boolean;
}

const accountRooms = new Map<string, Set<AccountSyncClient>>();

function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function sendJson(ws: WebSocket, payload: Record<string, any>) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore write errors on closing sockets
    }
  }
}

function getRoom(accountId: string): Set<AccountSyncClient> | undefined {
  return accountRooms.get(normalizeKey(accountId));
}

export function getConnectedDevicesCount(accountId: string): number {
  const room = getRoom(accountId);
  if (!room) return 0;
  let count = 0;
  room.forEach((client) => {
    if (client.ws.readyState === WebSocket.OPEN) {
      count += 1;
    }
  });
  return count;
}

function broadcastPresence(accountId: string) {
  const room = getRoom(accountId);
  if (!room) return;
  const connectedDevices = getConnectedDevicesCount(accountId);
  const payload = JSON.stringify({
    type: "sync:presence",
    accountId: normalizeKey(accountId),
    connectedDevices,
    serverTime: Date.now(),
  });
  room.forEach((client) => {
    if (client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(payload);
      } catch {}
    }
  });
}

/**
 * Broadcasts an authoritative workspace update immediately to all OTHER
 * connected devices (PC, laptop, iPad, iPhone, Android) signed into the same account.
 */
export function broadcastWorkspaceUpdate(
  accountId: string,
  workspace: AccountWorkspaceSnapshot,
  originClientId?: string | null
) {
  const normalizedId = normalizeKey(accountId);
  const room = accountRooms.get(normalizedId);
  if (!room || room.size === 0) return;

  const cleanOrigin = originClientId ? String(originClientId).trim() : "";
  const encoded = JSON.stringify({
    type: "workspace:updated",
    accountId: normalizedId,
    originClientId: cleanOrigin || null,
    version: workspace.version || 1,
    updatedAt: workspace.updatedAt || new Date().toISOString(),
    workspace,
    serverTime: Date.now(),
  });

  room.forEach((client) => {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    if (cleanOrigin && client.clientId === cleanOrigin) return;
    try {
      client.ws.send(encoded);
    } catch {
      // Ignore write error on closing socket
    }
  });
}

/**
 * Broadcasts an authoritative teacher profile update immediately to all OTHER
 * connected devices signed into the same account.
 */
export function broadcastProfileUpdate(
  accountId: string,
  account: TeacherProfileRecord,
  originClientId?: string | null
) {
  const normalizedId = normalizeKey(accountId);
  const room = accountRooms.get(normalizedId);
  if (!room || room.size === 0) return;

  const cleanOrigin = originClientId ? String(originClientId).trim() : "";
  const encoded = JSON.stringify({
    type: "profile:updated",
    accountId: normalizedId,
    originClientId: cleanOrigin || null,
    account,
    updatedAt: new Date().toISOString(),
    serverTime: Date.now(),
  });

  room.forEach((client) => {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    if (cleanOrigin && client.clientId === cleanOrigin) return;
    try {
      client.ws.send(encoded);
    } catch {
      // Ignore write error on closing socket
    }
  });
}

export function disconnectAccountSockets(accountId: string) {
  const normalizedId = normalizeKey(accountId);
  const room = accountRooms.get(normalizedId);
  if (!room) return;
  room.forEach((client) => {
    try {
      client.ws.close(1008, "Session revoked");
    } catch {}
  });
  accountRooms.delete(normalizedId);
}

export function attachAccountRealtimeSyncServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  httpServer.on("upgrade", (req: IncomingMessage, socket, head) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      if (url.pathname !== "/ws/account-sync") {
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", async (ws: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const queryToken = url.searchParams.get("token") || "";
    const cookieToken = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME) || "";
    const verified = verifySessionToken(queryToken) || verifySessionToken(cookieToken);

    if (!verified?.accountId) {
      ws.close(1008, "Unauthorized");
      return;
    }

    const activeCheck = await verifyActiveAccountSession(verified.accountId, verified.sessionVersion, {
      forceRefresh: true,
    });
    if (!activeCheck.valid) {
      ws.close(1008, "Unauthorized");
      return;
    }

    const accountId = normalizeKey(verified.accountId);
    const clientId =
      (url.searchParams.get("clientId") || "").trim() ||
      `dev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const deviceLabel = (url.searchParams.get("device") || "web").slice(0, 40);
    const lastKnownVersion = Number(url.searchParams.get("lastVersion") || 0) || 0;

    const client: AccountSyncClient = {
      ws,
      accountId,
      clientId,
      deviceLabel,
      connectedAt: Date.now(),
      isAlive: true,
    };

    let room = accountRooms.get(accountId);
    if (!room) {
      room = new Set();
      accountRooms.set(accountId, room);
    }
    room.add(client);

    ws.on("pong", () => {
      client.isAlive = true;
    });

    // Notify client that real-time sync channel is live and catch up if server has a newer version
    try {
      const latest = await loadWorkspace(accountId);
      sendJson(ws, {
        type: "sync:connected",
        accountId,
        clientId,
        connectedDevices: getConnectedDevicesCount(accountId),
        latestVersion: latest?.version || 0,
        latestUpdatedAt: latest?.updatedAt || null,
        serverTime: Date.now(),
      });

      if (latest && (latest.version || 0) > lastKnownVersion) {
        sendJson(ws, {
          type: "workspace:updated",
          accountId,
          originClientId: null,
          version: latest.version || 1,
          updatedAt: latest.updatedAt || new Date().toISOString(),
          workspace: latest,
          serverTime: Date.now(),
        });
      }
      broadcastPresence(accountId);
    } catch {
      sendJson(ws, {
        type: "sync:connected",
        accountId,
        clientId,
        connectedDevices: getConnectedDevicesCount(accountId),
        serverTime: Date.now(),
      });
    }

    ws.on("message", async (raw) => {
      client.isAlive = true;
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== "string") return;

      if (msg.type === "ping") {
        sendJson(ws, {
          type: "pong",
          connectedDevices: getConnectedDevicesCount(accountId),
          serverTime: Date.now(),
        });
        return;
      }

      if (msg.type === "workspace:request_latest") {
        try {
          const [latestWorkspace, latestProfile] = await Promise.all([
            loadWorkspace(accountId),
            getAccountProfileById(accountId),
          ]);
          const clientKnownVersion = Number(msg.lastVersion || 0) || 0;
          if (latestWorkspace && (msg.force || (latestWorkspace.version || 0) > clientKnownVersion)) {
            sendJson(ws, {
              type: "workspace:updated",
              accountId,
              originClientId: null,
              version: latestWorkspace.version || 1,
              updatedAt: latestWorkspace.updatedAt || new Date().toISOString(),
              workspace: latestWorkspace,
              serverTime: Date.now(),
            });
          }
          if (latestProfile) {
            sendJson(ws, {
              type: "profile:updated",
              accountId,
              originClientId: null,
              account: latestProfile,
              updatedAt: new Date().toISOString(),
              serverTime: Date.now(),
            });
          }
        } catch {}
      }
    });

    const cleanup = () => {
      const r = accountRooms.get(accountId);
      if (r) {
        r.delete(client);
        if (r.size === 0) {
          accountRooms.delete(accountId);
        } else {
          broadcastPresence(accountId);
        }
      }
    };

    ws.on("close", cleanup);
    ws.on("error", cleanup);
  });

  // Heartbeat keep-alive every 25s (handles sleeping phones/iPads cleanly)
  const heartbeatInterval = setInterval(() => {
    accountRooms.forEach((room, accountId) => {
      let changed = false;
      room.forEach((client) => {
        if (!client.isAlive) {
          room.delete(client);
          changed = true;
          try {
            client.ws.terminate();
          } catch {}
          return;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          try {
            client.ws.ping();
          } catch {}
        }
      });
      if (room.size === 0) {
        accountRooms.delete(accountId);
      } else if (changed) {
        broadcastPresence(accountId);
      }
    });
  }, 25000);

  wss.on("close", () => {
    clearInterval(heartbeatInterval);
  });

  return wss;
}
