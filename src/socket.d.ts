import type { Socket } from 'socket.io-client';
export function createSocket(token: string): Socket;
export function getSharedSocket(): Socket | null;
export function disconnectSharedSocket(): void;
