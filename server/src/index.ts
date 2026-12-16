import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { initSocketIO } from './realtime/socket.js';

const app = createApp();
const server = http.createServer(app);
initSocketIO(server);

server.listen(env.PORT, () => {
  console.log(`DineFlow API & Realtime server running on http://localhost:${env.PORT}`);
});
