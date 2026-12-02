
const http = require('http');
const WebSocket = require('ws');

const server = http.createServer((req, res) => {
  res.writeHead(200, {
    'content-type': 'text/plain; charset=utf-8'
  });
  res.end('BLACK LINK relay is running');
});

const wss = new WebSocket.Server({
  server,
  maxPayload: 16 * 1024
});

const rooms = new Map();

function send(ws, obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

function validRoom(room) {
  return typeof room === 'string' &&
    /^[a-f0-9]{24}$/.test(room);
}

function cleanup(ws) {
  if (!ws.room || !ws.role) return;

  const room = rooms.get(ws.room);
  if (!room) return;

  if (room[ws.role] === ws) {
    room[ws.role] = null;
  }

  const otherRole =
    ws.role === 'controller' ? 'receiver' : 'controller';

  send(room[otherRole], {
    type: 'status',
    online: false,
    message: 'อีกเครื่องออฟไลน์'
  });

  if (!room.controller && !room.receiver) {
    rooms.delete(ws.room);
  }

  ws.room = null;
  ws.role = null;
}

wss.on('connection', ws => {
  ws.isAlive = true;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', raw => {
    let data;

    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (data.type === 'join') {
      if (
        !validRoom(data.room) ||
        !['controller', 'receiver'].includes(data.role)
      ) {
        send(ws, {
          type: 'error',
          message: 'ข้อมูลเข้าห้องไม่ถูกต้อง'
        });
        return;
      }

      if (ws.room) cleanup(ws);

      if (!rooms.has(data.room)) {
        rooms.set(data.room, {
          controller: null,
          receiver: null
        });
      }

      const room = rooms.get(data.room);
      const oldSocket = room[data.role];

      if (oldSocket && oldSocket !== ws) {
        send(oldSocket, {
          type: 'status',
          online: false,
          message: 'มีการเชื่อมต่อใหม่'
        });
        oldSocket.close();
      }

      ws.room = data.room;
      ws.role = data.role;
      room[data.role] = ws;

      send(ws, {
        type: 'status',
        online: !!room.receiver,
        message: room.receiver
          ? 'อีกเครื่องออนไลน์แล้ว'
          : 'เข้าห้องแล้ว กำลังรออีกเครื่อง'
      });

      if (room.controller && room.receiver) {
        send(room.controller, {
          type: 'status',
          online: true,
          message: 'อีกเครื่องออนไลน์แล้ว'
        });

        send(room.receiver, {
          type: 'status',
          online: true,
          message: 'เชื่อมต่อกับเครื่องควบคุมแล้ว'
        });
      }

      return;
    }

    if (
      data.type === 'command' &&
      ws.role === 'controller' &&
      ws.room &&
      data.command &&
      typeof data.command.action === 'string'
    ) {
      const allowedActions = [
        'message',
        'alert',
        'vibrate',
        'game'
      ];

      if (!allowedActions.includes(data.command.action)) {
        return;
      }

      const room = rooms.get(ws.room);

      if (room && room.receiver) {
        send(room.receiver, {
          type: 'command',
          command: data.command
        });
      }

      return;
    }

    if (
      data.type === 'leave' &&
      ws.room
    ) {
      cleanup(ws);
      send(ws, {
        type: 'status',
        online: false,
        message: 'ออกจากห้องแล้ว'
      });
    }
  });

  ws.on('close', () => cleanup(ws));
  ws.on('error', () => cleanup(ws));
});

const heartbeat = setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.isAlive) {
      ws.terminate();
      return;
    }

    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on('close', () => clearInterval(heartbeat));

const port = process.env.PORT || 3000;

server.listen(port, () => {
  console.log('BLACK LINK relay listening on ' + port);
});
