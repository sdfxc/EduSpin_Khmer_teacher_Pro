import type { IncomingMessage, Server as HttpServer } from "http";
import { WebSocketServer, WebSocket } from "ws";

export interface LiveStudent {
  id: string;
  name: string;
  score: number;
  emoji?: string;
  gender?: string;
  status?: string;
  isApproved?: boolean;
  classId?: string;
  currentAnswerCardId?: string | null;
  currentAnswerIndex?: number | null;
  currentAnswerIsCorrect?: boolean | null;
  joinedAt?: number;
  [key: string]: any;
}

interface RoomClient {
  ws: WebSocket;
  role: "teacher" | "student";
  studentId?: string;
  isAlive: boolean;
}

interface StudyRoomState {
  teacherId: string;
  classId: string;
  autoApprove: boolean;
  activeRoomId: string | null;
  activeCardId: string | null;
  activeCardState: "answering" | "revealed";
  activeCard: any | null;
  cardIndex: number;
  totalCards: number;
  questionStartedAt: number | null;
  students: Map<string, LiveStudent>;
  clients: Set<RoomClient>;
  lastActivityAt: number;
}

const rooms = new Map<string, StudyRoomState>();

function getRoomKey(teacherId: string, classId: string): string {
  return `${String(teacherId || "local").trim()}::${String(classId || "").trim()}`;
}

function getOrCreateRoom(teacherId: string, classId: string): StudyRoomState {
  const key = getRoomKey(teacherId, classId);
  let room = rooms.get(key);
  if (!room) {
    room = {
      teacherId: String(teacherId || "local").trim(),
      classId: String(classId || "").trim(),
      autoApprove: false,
      activeRoomId: null,
      activeCardId: null,
      activeCardState: "answering",
      activeCard: null,
      cardIndex: -1,
      totalCards: 0,
      questionStartedAt: null,
      students: new Map(),
      clients: new Set(),
      lastActivityAt: Date.now(),
    };
    rooms.set(key, room);
  }
  room.lastActivityAt = Date.now();
  return room;
}

function serializeRoomState(room: StudyRoomState) {
  return {
    teacherId: room.teacherId,
    classId: room.classId,
    autoApprove: room.autoApprove,
    activeRoomId: room.activeRoomId,
    activeCardId: room.activeCardId,
    activeCardState: room.activeCardState,
    activeCard: room.activeCard,
    cardIndex: room.cardIndex,
    totalCards: room.totalCards,
    questionStartedAt: room.questionStartedAt,
    students: Array.from(room.students.values()),
    serverTime: Date.now(),
  };
}

function sendJson(ws: WebSocket, payload: Record<string, any>) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore closed socket race
    }
  }
}

function broadcastToRoom(room: StudyRoomState, payload: Record<string, any>, filter?: (client: RoomClient) => boolean) {
  const encoded = JSON.stringify(payload);
  room.clients.forEach((client) => {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    if (filter && !filter(client)) return;
    try {
      client.ws.send(encoded);
    } catch {
      // Ignore write error on closing socket
    }
  });
}

function broadcastStudents(room: StudyRoomState) {
  broadcastToRoom(room, {
    type: "room:students_updated",
    students: Array.from(room.students.values()),
    autoApprove: room.autoApprove,
    serverTime: Date.now(),
  });
}

function broadcastQuestionState(room: StudyRoomState) {
  broadcastToRoom(room, {
    type: "game:question_state",
    activeRoomId: room.activeRoomId,
    activeCardId: room.activeCardId,
    activeCardState: room.activeCardState,
    activeCard: room.activeCard,
    cardIndex: room.cardIndex,
    totalCards: room.totalCards,
    questionStartedAt: room.questionStartedAt,
    serverTime: Date.now(),
  });
}

// =========================================================================
// AUTHORITATIVE STATE MUTATIONS (SHARED BY WEBSOCKET & HTTP REST FALLBACK)
// =========================================================================

export function getRoomSnapshot(teacherId: string, classId: string) {
  const room = getOrCreateRoom(teacherId, classId);
  return serializeRoomState(room);
}

export function handleTeacherSyncRoom(
  teacherId: string,
  classId: string,
  data: {
    autoApprove?: boolean;
    activeRoomId?: string | null;
    activeCardId?: string | null;
    activeCardState?: "answering" | "revealed";
    activeCard?: any | null;
    cardIndex?: number;
    totalCards?: number;
    students?: LiveStudent[];
  }
) {
  const room = getOrCreateRoom(teacherId, classId);

  if (typeof data.autoApprove === "boolean") {
    room.autoApprove = data.autoApprove;
  }

  let questionChanged = false;
  if (data.activeRoomId !== undefined && data.activeRoomId !== room.activeRoomId) {
    room.activeRoomId = data.activeRoomId;
    questionChanged = true;
  }
  if (data.activeCardId !== undefined && data.activeCardId !== room.activeCardId) {
    room.activeCardId = data.activeCardId;
    room.questionStartedAt = data.activeCardId ? Date.now() : null;
    questionChanged = true;
  }
  if (data.activeCardState !== undefined && data.activeCardState !== room.activeCardState) {
    room.activeCardState = data.activeCardState;
    questionChanged = true;
  }
  if (data.activeCard !== undefined) {
    if ((data.activeCard?.id || null) !== (room.activeCard?.id || null)) {
      questionChanged = true;
    }
    room.activeCard = data.activeCard;
  }
  if (typeof data.cardIndex === "number") {
    room.cardIndex = data.cardIndex;
  }
  if (typeof data.totalCards === "number") {
    room.totalCards = data.totalCards;
  }

  // Merge teacher's roster WITHOUT wiping pending students who joined over WS
  if (Array.isArray(data.students)) {
    for (const s of data.students) {
      if (!s || !s.id) continue;
      const existing = room.students.get(s.id);
      if (!existing) {
        room.students.set(s.id, { ...s, classId: s.classId || classId });
      } else {
        // Keep higher score, preserve live answer for active card, and preserve approved=true once approved
        const mergedApproved =
          existing.isApproved === true || s.isApproved === true
            ? true
            : existing.isApproved === false
            ? false
            : s.isApproved;
        room.students.set(s.id, {
          ...s,
          ...existing,
          name: s.name || existing.name,
          isApproved: mergedApproved,
          score: Math.max(Number(existing.score || 0), Number(s.score || 0)),
        });
      }
    }
  }

  if (questionChanged) {
    broadcastQuestionState(room);
  }
  return serializeRoomState(room);
}

export function handleTeacherQuestionUpdate(
  teacherId: string,
  classId: string,
  data: {
    activeRoomId?: string | null;
    activeCardId: string | null;
    activeCardState: "answering" | "revealed";
    activeCard: any | null;
    cardIndex?: number;
    totalCards?: number;
  }
) {
  const room = getOrCreateRoom(teacherId, classId);
  const isNewQuestion = data.activeCardId && data.activeCardId !== room.activeCardId;

  if (data.activeRoomId !== undefined) room.activeRoomId = data.activeRoomId;
  room.activeCardId = data.activeCardId ?? null;
  room.activeCardState = data.activeCardState || "answering";
  room.activeCard = data.activeCard ?? null;
  if (typeof data.cardIndex === "number") room.cardIndex = data.cardIndex;
  if (typeof data.totalCards === "number") room.totalCards = data.totalCards;

  if (!room.activeCardId) {
    room.questionStartedAt = null;
  } else if (isNewQuestion || !room.questionStartedAt) {
    room.questionStartedAt = Date.now();
  }

  broadcastQuestionState(room);
  return serializeRoomState(room);
}

export function handleTeacherSetAutoApprove(teacherId: string, classId: string, autoApprove: boolean) {
  const room = getOrCreateRoom(teacherId, classId);
  room.autoApprove = !!autoApprove;

  const newlyApproved: LiveStudent[] = [];
  if (room.autoApprove) {
    room.students.forEach((student, id) => {
      if (student.isApproved === false) {
        const updated = { ...student, isApproved: true };
        room.students.set(id, updated);
        newlyApproved.push(updated);
      }
    });
  }

  broadcastToRoom(room, {
    type: "room:auto_approve_updated",
    autoApprove: room.autoApprove,
  });

  if (newlyApproved.length > 0) {
    newlyApproved.forEach((student) => {
      broadcastToRoom(
        room,
        {
          type: "student:approved",
          student,
          activeCardId: room.activeCardId,
          activeCardState: room.activeCardState,
          activeCard: room.activeCard,
          cardIndex: room.cardIndex,
          totalCards: room.totalCards,
          questionStartedAt: room.questionStartedAt,
        },
        (c) => c.role === "student" && c.studentId === student.id
      );
    });
    broadcastStudents(room);
  }

  return serializeRoomState(room);
}

export function handleTeacherApproveStudents(teacherId: string, classId: string, studentIds: string[]) {
  const room = getOrCreateRoom(teacherId, classId);
  const approvedSet = new Set<string>();

  for (const rawId of studentIds || []) {
    const id = String(rawId || "").trim();
    if (!id) continue;
    const existing = room.students.get(id);
    const updated: LiveStudent = existing
      ? { ...existing, isApproved: true }
      : { id, name: "សិស្ស", score: 0, isApproved: true, classId };
    room.students.set(id, updated);
    approvedSet.add(id);

    broadcastToRoom(
      room,
      {
        type: "student:approved",
        student: updated,
        activeCardId: room.activeCardId,
        activeCardState: room.activeCardState,
        activeCard: room.activeCard,
        cardIndex: room.cardIndex,
        totalCards: room.totalCards,
        questionStartedAt: room.questionStartedAt,
      },
      (c) => c.role === "student" && c.studentId === id
    );
  }

  if (approvedSet.size > 0) {
    broadcastStudents(room);
  }

  return serializeRoomState(room);
}

export function handleTeacherDeclineStudent(teacherId: string, classId: string, studentId: string) {
  const room = getOrCreateRoom(teacherId, classId);
  const id = String(studentId || "").trim();
  if (!id) return serializeRoomState(room);

  room.students.delete(id);

  broadcastToRoom(
    room,
    {
      type: "student:declined",
      studentId: id,
    },
    (c) => c.role === "student" && c.studentId === id
  );

  broadcastStudents(room);
  return serializeRoomState(room);
}

export function handleStudentJoin(teacherId: string, classId: string, incoming: LiveStudent) {
  const room = getOrCreateRoom(teacherId, classId);
  const cleanName = String(incoming?.name || "").trim();
  if (!cleanName && !incoming?.id) {
    return { student: null, state: serializeRoomState(room) };
  }

  // Idempotent lookup by ID first, then case-insensitive name match
  let existing: LiveStudent | undefined = incoming.id ? room.students.get(incoming.id) : undefined;
  if (!existing && cleanName) {
    const lowerName = cleanName.toLowerCase();
    for (const s of room.students.values()) {
      if (s.name && s.name.trim().toLowerCase() === lowerName) {
        existing = s;
        break;
      }
    }
  }

  let finalStudent: LiveStudent;
  if (existing) {
    const resolvedApproved =
      existing.isApproved === true || room.autoApprove === true
        ? true
        : existing.isApproved === false
        ? false
        : room.autoApprove;
    finalStudent = {
      ...existing,
      emoji: incoming.emoji || existing.emoji || "🧑‍🎓",
      isApproved: resolvedApproved,
      classId,
    };
    room.students.set(finalStudent.id, finalStudent);
  } else {
    const newId =
      incoming.id || `student-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    finalStudent = {
      id: newId,
      name: cleanName || "សិស្ស",
      score: Number(incoming.score || 0),
      emoji: incoming.emoji || "🧑‍🎓",
      gender: incoming.gender || "ប្រុស",
      status: incoming.status || "សកម្ម",
      isApproved: room.autoApprove === true ? true : incoming.isApproved === true,
      classId,
      joinedAt: Date.now(),
    };
    room.students.set(finalStudent.id, finalStudent);
  }

  // Notify teacher & all room members immediately
  broadcastStudents(room);

  return { student: finalStudent, state: serializeRoomState(room) };
}

export function handleStudentAnswer(
  teacherId: string,
  classId: string,
  payload: {
    studentId: string;
    cardId: string;
    answerIndex: number;
    isCorrect: boolean;
    score?: number;
    pointsEarned?: number;
    status?: string;
    studentName?: string;
    emoji?: string;
  }
) {
  const room = getOrCreateRoom(teacherId, classId);
  const id = String(payload.studentId || "").trim();
  if (!id || !payload.cardId) return serializeRoomState(room);

  const existing = room.students.get(id);
  // Idempotent guard: do not double-add points for the same card
  const alreadyAnsweredThisCard = existing?.currentAnswerCardId === payload.cardId;
  const nextScore =
    typeof payload.score === "number"
      ? Math.max(payload.score, Number(existing?.score || 0))
      : alreadyAnsweredThisCard
      ? Number(existing?.score || 0)
      : Number(existing?.score || 0) + Number(payload.pointsEarned || 0);

  const updated: LiveStudent = {
    ...(existing || {
      id,
      name: payload.studentName || "សិស្ស",
      emoji: payload.emoji || "🧑‍🎓",
      gender: "ប្រុស",
      isApproved: true,
      classId,
    }),
    score: nextScore,
    status: payload.status || (payload.isCorrect ? "ឆ្នើម" : "កំពុងរីកចម្រើន"),
    currentAnswerCardId: payload.cardId,
    currentAnswerIndex: payload.answerIndex,
    currentAnswerIsCorrect: payload.isCorrect,
  };

  room.students.set(id, updated);
  broadcastStudents(room);
  return serializeRoomState(room);
}

// =========================================================================
// ATTACH WEBSOCKET SERVER TO HTTP SERVER (PORT 3000)
// =========================================================================

export function attachStudyGameWebSocketServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req: IncomingMessage, socket, head) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      if (url.pathname !== "/ws/study-game") {
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const teacherId = url.searchParams.get("teacherId") || "local";
    const classId = url.searchParams.get("classId") || "";
    const role = url.searchParams.get("role") === "teacher" ? "teacher" : "student";
    const initialStudentId = url.searchParams.get("studentId") || undefined;

    if (!classId) {
      ws.close(1008, "Missing classId");
      return;
    }

    const room = getOrCreateRoom(teacherId, classId);
    const client: RoomClient = {
      ws,
      role,
      studentId: initialStudentId,
      isAlive: true,
    };
    room.clients.add(client);

    ws.on("pong", () => {
      client.isAlive = true;
    });

    // Send authoritative full state immediately on connect
    sendJson(ws, {
      type: "room:state",
      ...serializeRoomState(room),
    });

    ws.on("message", (raw) => {
      room.lastActivityAt = Date.now();
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (!msg || typeof msg.type !== "string") return;

      switch (msg.type) {
        case "ping": {
          sendJson(ws, { type: "pong", serverTime: Date.now() });
          break;
        }
        case "room:request_state": {
          sendJson(ws, {
            type: "room:state",
            ...serializeRoomState(room),
          });
          break;
        }
        case "teacher:sync_room": {
          const state = handleTeacherSyncRoom(teacherId, classId, msg.payload || {});
          sendJson(ws, { type: "room:state", ...state });
          break;
        }
        case "teacher:question_update": {
          handleTeacherQuestionUpdate(teacherId, classId, msg.payload || {});
          break;
        }
        case "teacher:set_auto_approve": {
          handleTeacherSetAutoApprove(teacherId, classId, !!msg.autoApprove);
          break;
        }
        case "teacher:approve_students": {
          handleTeacherApproveStudents(teacherId, classId, Array.isArray(msg.studentIds) ? msg.studentIds : []);
          break;
        }
        case "teacher:decline_student": {
          handleTeacherDeclineStudent(teacherId, classId, msg.studentId);
          break;
        }
        case "student:identify": {
          if (msg.studentId) {
            client.studentId = String(msg.studentId);
          }
          sendJson(ws, {
            type: "room:state",
            ...serializeRoomState(room),
          });
          break;
        }
        case "student:join": {
          const { student, state } = handleStudentJoin(teacherId, classId, msg.student || {});
          if (student) {
            client.studentId = student.id;
          }
          sendJson(ws, {
            type: "student:joined",
            student,
            state,
          });
          break;
        }
        case "student:answer": {
          handleStudentAnswer(teacherId, classId, msg.payload || {});
          break;
        }
        case "student:leave": {
          const leaveId = String(msg.studentId || client.studentId || "").trim();
          if (leaveId) {
            room.students.delete(leaveId);
            broadcastStudents(room);
          }
          break;
        }
      }
    });

    ws.on("close", () => {
      room.clients.delete(client);
    });

    ws.on("error", () => {
      room.clients.delete(client);
    });
  });

  // Heartbeat keep-alive & stale room cleanup
  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    rooms.forEach((room, key) => {
      room.clients.forEach((client) => {
        if (!client.isAlive) {
          room.clients.delete(client);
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

      // Clean up abandoned rooms with no clients after 6 hours
      if (room.clients.size === 0 && now - room.lastActivityAt > 6 * 60 * 60 * 1000) {
        rooms.delete(key);
      }
    });
  }, 25000);

  wss.on("close", () => {
    clearInterval(heartbeatInterval);
  });

  return wss;
}
