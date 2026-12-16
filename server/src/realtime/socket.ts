import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

let io: SocketIOServer | null = null;

export function initSocketIO(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.ALLOWED_ORIGINS,
      credentials: true,
    },
  });

  io.on('connection', (socket) => {
    socket.on('join:staff', (payload: { token?: string }) => {
      try {
        if (!payload?.token) return;
        const decoded = jwt.verify(payload.token, env.JWT_SECRET) as {
          restaurantId?: string;
          roleName?: string;
        };
        if (!decoded.restaurantId) return;
        const rid = decoded.restaurantId;
        socket.join(`restaurant:${rid}`);
        socket.join(`restaurant:${rid}:floor`);
        if (decoded.roleName === 'OWNER' || decoded.roleName === 'MANAGER') {
          socket.join(`restaurant:${rid}:management`);
        }
        if (decoded.roleName === 'CHEF' || decoded.roleName === 'OWNER' || decoded.roleName === 'MANAGER') {
          socket.join(`restaurant:${rid}:kitchen`);
        }
        if (decoded.roleName === 'WAITER' || decoded.roleName === 'OWNER' || decoded.roleName === 'MANAGER') {
          socket.join(`restaurant:${rid}:waiters`);
        }
      } catch {
        // Ignore invalid socket tokens cleanly
      }
    });

    socket.on('join:table-session', (payload: { sessionToken?: string }) => {
      try {
        if (!payload?.sessionToken) return;
        const decoded = jwt.verify(payload.sessionToken, env.JWT_SECRET) as {
          sessionId?: string;
          restaurantId?: string;
        };
        if (decoded.sessionId) {
          socket.join(`session:${decoded.sessionId}`);
        }
        if (decoded.restaurantId) {
          socket.join(`restaurant:${decoded.restaurantId}:menu`);
        }
      } catch {
        // Ignore invalid session socket tokens
      }
    });
  });

  return io;
}

export function getIO(): SocketIOServer | null {
  return io;
}

export function emitRestaurantEvent(restaurantId: string, event: string, data: unknown) {
  io?.to(`restaurant:${restaurantId}`).emit(event, data);
}

export function emitSessionEvent(sessionId: string, event: string, data: unknown) {
  io?.to(`session:${sessionId}`).emit(event, data);
}
