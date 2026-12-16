import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;
const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

function canUseRealtimeSocket(): boolean {
  if (API_ORIGIN) return true;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    return host === 'localhost' || host === '127.0.0.1';
  }
  return false;
}

const noopSocket = {
  on: () => noopSocket,
  off: () => noopSocket,
  emit: () => noopSocket,
} as unknown as Socket;

export function getSocket(): Socket {
  if (!canUseRealtimeSocket()) {
    return noopSocket;
  }
  if (!socket) {
    socket = io(API_ORIGIN || '/', {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}
