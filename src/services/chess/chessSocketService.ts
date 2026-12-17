import { getAuth } from "@react-native-firebase/auth";
import { io, Socket } from "socket.io-client";
import { ENV } from "../../config/env";
import { CHESS_EVENTS, type ChessAck, type ChessGameState, type ChessInvite, type ChessInviteRejected, type ChessMoveDelta, type ChessPresence } from "../../types/chess";

type ListenerMap = {
  state: (state: ChessGameState) => void;
  move: (delta: ChessMoveDelta) => void;
  invite: (invite: ChessInvite) => void;
  outgoingInvite: (invite: ChessInvite) => void;
  presence: (items: ChessPresence[]) => void;
  inviteExpired: (payload: { inviteId: string }) => void;
  inviteRejected: (payload: ChessInviteRejected) => void;
  connected: () => void;
  disconnected: () => void;
};

type ErrorSummary = {
  name?: string;
  message: string;
  code?: string;
  description?: string;
  context?: string;
};

export type SocketProtocolAck<T = undefined> = T extends undefined
  ? { ok: true } | { ok: false; errorCode: string; message?: string }
  : { ok: true; data: T } | { ok: false; errorCode: string; message?: string };

// Realtime chess runs on a hot path. Debug console output is intentionally disabled here because
// serializing every state/ACK into Metro/Logcat can steal frames in Android debug builds.
const debug = (..._args: unknown[]) => {};
const debugWarn = (..._args: unknown[]) => {};

const summarizeError = (error: unknown): ErrorSummary => {
  if (!error || typeof error !== "object") return { message: String(error ?? "Unknown error") };
  const source = error as Record<string, unknown>;
  return {
    name: typeof source.name === "string" ? source.name : undefined,
    message: typeof source.message === "string" ? source.message : String(error),
    code: typeof source.code === "string" ? source.code : undefined,
    description: typeof source.description === "string" ? source.description : undefined,
    context: typeof source.context === "string" ? source.context : undefined,
  };
};

class ChessSocketService {
  private socket: Socket | null = null;
  private ownerUid: string | null = null;
  private epoch = 0;
  private cancelConnect?: () => void;
  private detachReconnect?: () => void;
  private isCurrent(epoch:number) {
    return this.epoch===epoch && !!this.ownerUid && getAuth().currentUser?.uid===this.ownerUid;
  }
  private connectPromise: Promise<Socket> | null = null;
  private protocolListeners = new Map<string, Set<(payload: unknown) => void>>();
  private listeners: { [K in keyof ListenerMap]: Set<ListenerMap[K]> } = {
    state: new Set(), move: new Set(), invite: new Set(), outgoingInvite: new Set(), presence: new Set(), inviteExpired: new Set(), inviteRejected: new Set(), connected: new Set(), disconnected: new Set(),
  };

  async prewake() {
    if (!ENV.chessSocketUrl) {
      debugWarn("prewake blocked: EXPO_PUBLIC_CHESS_SOCKET_URL is empty");
      throw new Error("CHESS_SOCKET_URL_MISSING");
    }
    const url = `${ENV.chessSocketUrl.replace(/\/$/, "")}/health`;
    const startedAt = Date.now();
    debug("prewake:start", { url });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 65_000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      let health: { ok?: boolean; chessTestBotEnabled?: boolean } | null = null;
      try { health = await response.json() as { ok?: boolean; chessTestBotEnabled?: boolean }; } catch { health = null; }
      debug("prewake:response", {
        status: response.status,
        ok: response.ok,
        elapsedMs: Date.now() - startedAt,
        chessTestBotEnabled: health?.chessTestBotEnabled === true,
      });
      if (!response.ok) throw new Error(`CHESS_HEALTH_HTTP_${response.status}`);
      return health ?? { ok: true };
    } catch (error) {
      debugWarn("prewake:failed", { elapsedMs: Date.now() - startedAt, error: summarizeError(error) });
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async connect() {
    const uid=getAuth().currentUser?.uid;
    if(this.ownerUid && this.ownerUid!==uid)this.disconnect();
    if(!uid)throw new Error("CHESS_UNAUTHORIZED");
    this.ownerUid=uid;
    if (this.socket?.connected) {
      debug("connect:reuse", { socketId: this.socket.id });
      return this.socket;
    }
    if (this.connectPromise) return this.connectPromise;

    const task = this.connectInternal(this.epoch);
    this.connectPromise = task;
    try {
      return await task;
    } finally {
      if (this.connectPromise === task) this.connectPromise = null;
    }
  }

  private async connectInternal(epoch:number): Promise<Socket> {
    if (!ENV.chessSocketUrl) {
      debugWarn("connect blocked: EXPO_PUBLIC_CHESS_SOCKET_URL is empty");
      throw new Error("CHESS_SOCKET_URL_MISSING");
    }

    const currentUser = getAuth().currentUser;
    debug("connect:auth", {
      url: ENV.chessSocketUrl,
      hasFirebaseUser: !!currentUser,
      uid: currentUser?.uid ?? null,
    });
    if (!currentUser) throw new Error("CHESS_UNAUTHORIZED");

    let token: string;
    try {
      token = await currentUser.getIdToken(false);
      debug("connect:idToken ready", { uid: currentUser.uid, tokenPresent: token.length > 0 });
    } catch (error) {
      debugWarn("connect:getIdToken failed", summarizeError(error));
      throw error;
    }

    if(!this.isCurrent(epoch))throw Error("BOARD_SCOPE_CHANGED");
    if (!this.socket) {
      debug("connect:create socket", { transports: ["websocket", "polling"] });
      this.socket = io(ENV.chessSocketUrl, {
        autoConnect: false,
        transports: ["websocket", "polling"],
        auth: { token },
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 600,
        reconnectionDelayMax: 4_000,
        retries: 2,
        ackTimeout: 12_000,
      });
      this.bindCoreListeners(this.socket);
      const transport=this.socket;
      let refresh=0;
      const updateAuth=async(force:boolean)=>{
        const user=getAuth().currentUser;
        if(!user||!this.isCurrent(epoch)||this.socket!==transport){
          if(this.socket===transport)this.disconnect();
          return;
        }
        const ticket=++refresh;
        try{
          const fresh=await user.getIdToken(force);
          if(this.isCurrent(epoch)&&this.socket===transport&&ticket===refresh)transport.auth={token:fresh};
        }catch{
          // Never reuse a failed refresh to authorize a new socket.
          if(this.socket===transport&&ticket===refresh)transport.auth={};
        }
      };
      const reconnect=()=>{void updateAuth(false);};
      transport.io.on("reconnect_attempt",reconnect);
      this.detachReconnect=()=>{transport.io.off("reconnect_attempt",reconnect);};
      transport.on("connect_error",error=>{
        if(String(error?.message??error).includes("UNAUTHORIZED"))void updateAuth(true);
      });
    } else {
      this.socket.auth = { token };
      debug("connect:updated auth on existing socket");
    }

    const socket = this.socket;
    if (socket.connected) return socket;
    debug("connect:socket.connect()");
    socket.connect();

    const startedAt = Date.now();
    await new Promise<void>((resolve, reject) => {
      if (socket.connected) { resolve(); return; }
      let settled = false;
      const onConnect = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.off("connect", onConnect);
        debug("connect:ready", { socketId: socket.id, elapsedMs: Date.now() - startedAt });
        resolve();
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        socket.off("connect", onConnect);
        debugWarn("connect:timeout", { elapsedMs: Date.now() - startedAt });
        reject(new Error("CHESS_CONNECT_TIMEOUT"));
      }, 70_000);
      this.cancelConnect=()=>{
        if(settled)return;
        settled=true;
        clearTimeout(timer);
        socket.off("connect",onConnect);
        reject(Error("BOARD_SCOPE_CHANGED"));
      };
      socket.once("connect", onConnect);
    });
    if(!this.isCurrent(epoch)||this.socket!==socket)throw Error("BOARD_SCOPE_CHANGED");
    this.cancelConnect=undefined;
    return socket;
  }

  disconnect() {
    this.epoch++;
    this.ownerUid=null;
    this.cancelConnect?.();
    this.cancelConnect=undefined;
    this.detachReconnect?.();
    this.detachReconnect=undefined;
    this.connectPromise = null;
    if (!this.socket) return;
    debug("disconnect", { socketId: this.socket.id, connected: this.socket.connected });
    this.socket.disconnect();
    this.socket?.offAny();
    this.socket?.removeAllListeners();
    this.socket = null;
  }

  disconnectIfIdle(_activeGameId?: string | null) {
    // Phase 14V.1: the authenticated foreground app owns Chess socket lifecycle.
    // Kept as a no-op for compatibility with older Chess hooks.
  }

  private bindCoreListeners(socket: Socket) {
    // Chess and Xiangqi intentionally share one authenticated Socket.IO transport.
    // Protocol-specific adapters subscribe through onProtocol(), while the socket
    // itself stays process-owned by this service so a game switch never opens a
    // second WebSocket or waits on another 70s transport handshake.
    socket.onAny((event, ...args) => {
      const bucket = this.protocolListeners.get(event);
      if (!bucket?.size) return;
      const payload = args[0];
      bucket.forEach((listener) => listener(payload));
    });

    socket.on("connect", () => {
      debug("socket:connect", { socketId: socket.id, transport: socket.io.engine?.transport?.name });
      this.listeners.connected.forEach((fn) => fn());
    });
    socket.on("disconnect", (reason, details) => {
      debugWarn("socket:disconnect", { reason, details: details ? summarizeError(details) : undefined });
      this.listeners.disconnected.forEach((fn) => fn());
    });
    socket.on(CHESS_EVENTS.gameState, (state: ChessGameState) => {
      debug("event:gameState", { gameId: state.gameId, revision: state.revision, status: state.status, turn: state.turn });
      this.listeners.state.forEach((fn) => fn(state));
    });
    socket.on(CHESS_EVENTS.gameMoveApplied, (delta: ChessMoveDelta) => {
      this.listeners.move.forEach((fn) => fn(delta));
    });
    socket.on(CHESS_EVENTS.inviteReceived, (invite: ChessInvite) => {
      debug("event:inviteReceived", { inviteId: invite.inviteId, familyId: invite.familyId, isTestBot: !!invite.isTestBot });
      this.listeners.invite.forEach((fn) => fn(invite));
    });
    socket.on(CHESS_EVENTS.presenceUpdate, (items: ChessPresence[]) => {
      debug("event:presenceUpdate", { count: items.length });
      this.listeners.presence.forEach((fn) => fn(items));
    });
    socket.on(CHESS_EVENTS.inviteExpired, (payload: { inviteId: string }) => {
      debug("event:inviteExpired", payload);
      this.listeners.inviteExpired.forEach((fn) => fn(payload));
    });
    socket.on(CHESS_EVENTS.inviteRejected, (payload: ChessInviteRejected) => {
      debug("event:inviteRejected", payload);
      this.listeners.inviteRejected.forEach((fn) => fn(payload));
    });
  }

  on<K extends keyof ListenerMap>(key: K, fn: ListenerMap[K]) {
    (this.listeners[key] as Set<ListenerMap[K]>).add(fn);
    return () => (this.listeners[key] as Set<ListenerMap[K]>).delete(fn);
  }

  onProtocol<T>(event: string, fn: (payload: T) => void) {
    const listener = (payload: unknown) => fn(payload as T);
    const bucket = this.protocolListeners.get(event) ?? new Set<(payload: unknown) => void>();
    bucket.add(listener);
    this.protocolListeners.set(event, bucket);
    return () => {
      const current = this.protocolListeners.get(event);
      if (!current) return;
      current.delete(listener);
      if (!current.size) this.protocolListeners.delete(event);
    };
  }

  emitBestEffort(event: string, payload: unknown) {
    if (!this.socket?.connected) {
      debugWarn("emitBestEffort skipped: socket not connected", { event });
      return;
    }
    debug("emitBestEffort", { event });
    this.socket.emit(event, payload, () => undefined);
  }

  isConnected() {
    return !!this.socket?.connected;
  }

  connectionSnapshot() {
    return {
      connected: !!this.socket?.connected,
      socketId: this.socket?.id ?? null,
      transport: this.socket?.io.engine?.transport?.name ?? null,
    };
  }

  async emitProtocolAck<T = undefined>(
    event: string,
    payload: unknown,
    timeoutMs = 12_000,
  ): Promise<SocketProtocolAck<T>> {
    debug("emitAck:start", { event, timeoutMs });
    try {
      const socket = await this.connect();
      return await new Promise((resolve) => socket.timeout(timeoutMs).emit(
        event,
        payload,
        (error: Error | null, response: SocketProtocolAck<T>) => {
          if (error) {
            debugWarn("emitAck:timeout/error", { event, error: summarizeError(error) });
            resolve({ ok: false, errorCode: "CHESS_SERVER_RECOVERING", message: error.message } as SocketProtocolAck<T>);
            return;
          }
          debug("emitAck:response", {
            event,
            ok: response?.ok ?? false,
            errorCode: response && !response.ok ? response.errorCode : undefined,
          });
          resolve(response);
        },
      ));
    } catch (error) {
      const summary = summarizeError(error);
      debugWarn("emitAck:connect failed", { event, error: summary });
      const errorCode = summary.message.includes("CHESS_UNAUTHORIZED")
        ? "CHESS_UNAUTHORIZED"
        : summary.message.includes("CHESS_SOCKET_URL_MISSING")
          ? "CHESS_SOCKET_URL_MISSING"
          : "CHESS_SERVER_RECOVERING";
      return { ok: false, errorCode, message: summary.message } as SocketProtocolAck<T>;
    }
  }

  async emitAck<T = undefined>(event: string, payload: unknown, timeoutMs = 12_000): Promise<ChessAck<T>> {
    const response = await this.emitProtocolAck<T>(event, payload, timeoutMs) as ChessAck<T>;
    // This is a lightweight controller event, not a React context update.
    const outboundData = (response as {ok: boolean; data?: unknown}).data;
    if (event === CHESS_EVENTS.inviteCreate && response.ok && outboundData) {
      const invite = outboundData as ChessInvite;
      if (!invite.isTestBot) this.listeners.outgoingInvite.forEach(fn => fn(invite));
    }
    return response;
  }
}

export const chessSocketService = new ChessSocketService();
