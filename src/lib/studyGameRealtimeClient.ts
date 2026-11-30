import { Student, QuizCard } from '../types';

/**
 * Returns the public-accessible origin for student join links & real-time sync.
 * On AI Studio dev preview (`ais-dev-...run.app`), Google IAP requires a Google account,
 * whereas the Shared App URL (`ais-pre-...run.app`) is publicly accessible for students
 * without needing any Google account.
 */
export function getPublicAppOrigin(): string {
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin;
  if (/^https:\/\/ais-dev-/i.test(origin)) {
    return origin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-');
  }
  return origin;
}

export interface StudyGameRoomSnapshot {
  teacherId: string;
  classId: string;
  autoApprove: boolean;
  activeRoomId: string | null;
  activeCardId: string | null;
  activeCardState: 'answering' | 'revealed';
  activeCard: QuizCard | null;
  cardIndex: number;
  totalCards: number;
  questionStartedAt: number | null;
  students: Student[];
  serverTime?: number;
}

export type StudyGameServerMessage =
  | ({ type: 'room:state' } & StudyGameRoomSnapshot)
  | { type: 'room:students_updated'; students: Student[]; autoApprove: boolean; serverTime?: number }
  | { type: 'room:auto_approve_updated'; autoApprove: boolean }
  | {
      type: 'game:question_state';
      activeRoomId: string | null;
      activeCardId: string | null;
      activeCardState: 'answering' | 'revealed';
      activeCard: QuizCard | null;
      cardIndex: number;
      totalCards: number;
      questionStartedAt: number | null;
      serverTime?: number;
    }
  | {
      type: 'student:joined';
      student: Student | null;
      state: StudyGameRoomSnapshot;
    }
  | {
      type: 'student:approved';
      student: Student;
      activeCardId: string | null;
      activeCardState: 'answering' | 'revealed';
      activeCard: QuizCard | null;
      cardIndex: number;
      totalCards: number;
      questionStartedAt: number | null;
    }
  | { type: 'student:declined'; studentId: string }
  | { type: 'pong'; serverTime?: number };

export interface StudyGameSocketOptions {
  teacherId: string;
  classId: string;
  role: 'teacher' | 'student';
  studentId?: string | null;
  onMessage: (msg: StudyGameServerMessage) => void;
  onConnectionChange?: (connected: boolean) => void;
}

export class StudyGameRealtimeClient {
  private opts: StudyGameSocketOptions;
  private ws: WebSocket | null = null;
  private closedByClient = false;
  private reconnectDelay = 600;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pendingQueue: Record<string, any>[] = [];
  private isConnected = false;
  private pendingJoinResolvers: Array<(resp: { student: Student | null; state: StudyGameRoomSnapshot } | null) => void> = [];

  constructor(opts: StudyGameSocketOptions) {
    this.opts = opts;
    this.handleVisibility = this.handleVisibility.bind(this);
    this.handleOnline = this.handleOnline.bind(this);

    if (typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibility);
      window.addEventListener('online', this.handleOnline);
    }

    this.connect();
  }

  public get connected(): boolean {
    return this.isConnected && this.ws?.readyState === WebSocket.OPEN;
  }

  public setStudentId(studentId: string | null) {
    this.opts.studentId = studentId;
    if (studentId && this.connected) {
      this.send({ type: 'student:identify', studentId });
    }
  }

  public send(payload: Record<string, any>): boolean {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
        return true;
      } catch {
        // Fall through to queue
      }
    }
    // Keep queue bounded so stale messages don't accumulate
    if (this.pendingQueue.length < 25) {
      this.pendingQueue.push(payload);
    }
    return false;
  }

  public joinViaWebSocket(
    student: Student,
    timeoutMs = 5000
  ): Promise<{ student: Student | null; state: StudyGameRoomSnapshot } | null> {
    if (this.closedByClient) return Promise.resolve(null);

    return new Promise((resolve) => {
      let settled = false;
      const done = (val: { student: Student | null; state: StudyGameRoomSnapshot } | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.pendingJoinResolvers = this.pendingJoinResolvers.filter((fn) => fn !== done);
        resolve(val);
      };

      const timer = setTimeout(() => done(null), timeoutMs);
      this.pendingJoinResolvers.push(done);

      // Ensure connection is active and send (queues automatically if CONNECTING)
      if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
        this.connect();
      }
      this.send({ type: 'student:join', student });
    });
  }

  public requestState() {
    this.send({ type: 'room:request_state' });
  }

  public close() {
    this.closedByClient = true;
    this.clearTimers();
    if (this.pendingJoinResolvers.length > 0) {
      const resolvers = [...this.pendingJoinResolvers];
      this.pendingJoinResolvers = [];
      resolvers.forEach((fn) => fn(null));
    }
    if (typeof window !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibility);
      window.removeEventListener('online', this.handleOnline);
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.setConnected(false);
  }

  private setConnected(val: boolean) {
    if (this.isConnected !== val) {
      this.isConnected = val;
      this.opts.onConnectionChange?.(val);
    }
  }

  private clearTimers() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private handleVisibility() {
    if (document.visibilityState === 'visible' && !this.closedByClient) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.reconnectDelay = 500;
        this.connect();
      } else {
        this.requestState();
      }
    }
  }

  private handleOnline() {
    if (!this.closedByClient && (!this.ws || this.ws.readyState !== WebSocket.OPEN)) {
      this.reconnectDelay = 500;
      this.connect();
    }
  }

  private buildWsUrl(): string {
    // ALWAYS connect WebSocket to the current page's own origin (same-origin) so session cookies
    // pass cleanly and never hit cross-origin auth redirects (ais-dev and ais-pre hit the same server).
    const urlObj = new URL(window.location.origin);
    const protocol = urlObj.protocol === 'https:' ? 'wss:' : 'ws:';
    const params = new URLSearchParams({
      teacherId: (this.opts.teacherId || 'local').trim() || 'local',
      classId: this.opts.classId.trim(),
      role: this.opts.role,
    });
    if (this.opts.studentId) {
      params.set('studentId', this.opts.studentId);
    }
    return `${protocol}//${urlObj.host}/ws/study-game?${params.toString()}`;
  }

  private connect() {
    if (this.closedByClient || typeof window === 'undefined' || !this.opts.classId) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.clearTimers();

    try {
      const ws = new WebSocket(this.buildWsUrl());
      this.ws = ws;

      ws.onopen = () => {
        if (this.closedByClient) {
          ws.close();
          return;
        }
        this.reconnectDelay = 600;
        this.setConnected(true);

        // Flush any queued messages
        if (this.pendingQueue.length > 0) {
          const toFlush = [...this.pendingQueue];
          this.pendingQueue = [];
          toFlush.forEach((msg) => this.send(msg));
        }

        // Keep-alive ping every 20s for mobile carrier NATs
        this.pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: 'ping' }));
            } catch {}
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as StudyGameServerMessage;
          if (parsed && parsed.type) {
            if (parsed.type === 'student:joined' && this.pendingJoinResolvers.length > 0) {
              const resolvers = [...this.pendingJoinResolvers];
              this.pendingJoinResolvers = [];
              resolvers.forEach((fn) => fn({ student: parsed.student, state: parsed.state }));
            }
            this.opts.onMessage(parsed);
          }
        } catch {}
      };

      ws.onclose = () => {
        this.clearTimers();
        if (this.ws === ws) {
          this.ws = null;
        }
        this.setConnected(false);
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    } catch {
      this.setConnected(false);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.closedByClient) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 1.6, 4000);
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }
}

async function fetchSameOriginJson<T>(
  path: string,
  init: RequestInit,
  timeoutMs: number
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      return (await res.json()) as T;
    }
  } catch {
    // Swallow network/abort errors cleanly
  } finally {
    clearTimeout(timer);
  }
  return null;
}

export async function fetchStudyGameState(
  teacherId: string,
  classId: string
): Promise<StudyGameRoomSnapshot | null> {
  if (!classId) return null;
  const params = new URLSearchParams({
    teacherId: (teacherId || 'local').trim() || 'local',
    classId: classId.trim(),
  });
  return fetchSameOriginJson<StudyGameRoomSnapshot>(
    `/api/study-game/state?${params.toString()}`,
    { method: 'GET' },
    4500
  );
}

export async function postStudyGameApi<T = any>(
  endpoint: string,
  body: Record<string, any>,
  timeoutMs = 5500
): Promise<T | null> {
  return fetchSameOriginJson<T>(
    `/api/study-game/${endpoint}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    timeoutMs
  );
}

export async function joinStudyGameViaGet(
  teacherId: string,
  classId: string,
  student: Student,
  timeoutMs = 5000
): Promise<{ student: Student | null; state: StudyGameRoomSnapshot } | null> {
  if (!classId || !student) return null;
  const params = new URLSearchParams({
    teacherId: (teacherId || 'local').trim() || 'local',
    classId: classId.trim(),
    id: student.id || '',
    name: student.name || '',
    emoji: student.emoji || '🧑‍🎓',
    isApproved: student.isApproved === true ? 'true' : 'false',
  });
  return fetchSameOriginJson<{ student: Student | null; state: StudyGameRoomSnapshot }>(
    `/api/study-game/join?${params.toString()}`,
    { method: 'GET' },
    timeoutMs
  );
}
