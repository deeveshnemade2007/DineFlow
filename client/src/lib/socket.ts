import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

const SOCKET_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') || '/';

export function getSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}
