import { io, Socket } from "socket.io-client";
import { API_BASE, getToken, AUTH_EXPIRED_EVENT } from "./api";

const WS_URL =
  (import.meta.env.VITE_WS_URL as string | undefined) || API_BASE;

let shared: Socket | null = null;
let attachedToken = "";

/**
 * One authenticated Socket.IO connection per browser session.
 * Reuses the same socket across TeamChat / DirectChat / NotificationBell.
 */
export function getSharedSocket(): Socket | null {
  const token = getToken();
  if (!token) {
    disconnectSharedSocket();
    return null;
  }

  if (shared && attachedToken === token && shared.connected) {
    return shared;
  }

  if (shared && attachedToken !== token) {
    disconnectSharedSocket();
  }

  if (shared && attachedToken === token) {
    if (!shared.connected) shared.connect();
    return shared;
  }

  attachedToken = token;
  shared = io(WS_URL, {
    transports: ["websocket", "polling"],
    auth: { token },
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 12,
    reconnectionDelay: 800,
  });

  shared.on("connect_error", (err) => {
    if (/auth/i.test(err.message) && typeof window !== "undefined") {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
  });

  return shared;
}

export function disconnectSharedSocket(): void {
  if (shared) {
    shared.removeAllListeners();
    shared.disconnect();
    shared = null;
  }
  attachedToken = "";
}

/** @deprecated prefer getSharedSocket — kept for older imports */
export function createSocket(token: string): Socket {
  if (token && token !== getToken()) {
    // Temporary dedicated socket when caller passes an explicit token
    return io(WS_URL, {
      transports: ["websocket", "polling"],
      auth: { token },
    });
  }
  return getSharedSocket() ?? io(WS_URL, { auth: { token } });
}

if (typeof window !== "undefined") {
  window.addEventListener(AUTH_EXPIRED_EVENT, () => {
    disconnectSharedSocket();
  });
}
