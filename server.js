const http = require('http');
const WebSocket = require('ws');
const server = http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/plain; charset=utf-8'});res.end('BLACK LINK relay is running');});
const wss = new WebSocket.Server({server});
const rooms = new Map();
function send(ws,obj){if(ws && ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(obj));}
wss.on('connection', ws=>{
  ws.on('message', raw=>{
    let d; try{d=JSON.parse(raw.toString())}catch{return}
    if(d.type==='join' && typeof d.room==='string' && /^[a-f0-9]{24}$/.test(d.room) && ['controller','receiver'].includes(d.role)){
      ws.room=d.room; ws.role=d.role;
      if(!rooms.has(d.room)) rooms.set(d.room,{controller:null,receiver:null});
      const r=rooms.get(d.room);
      if(r[d.role] && r[d.role]!==ws) r[d.role].close();
      r[d.role]=ws;
      send(ws,{type:'status',online:!!r.receiver,message:r.receiver?'อีกเครื่องออนไลน์':'เข้าห้องแล้ว กำลังรออีกเครื่อง'});
      if(d.role==='receiver') send(r.controller,{type:'status',online:true,message:'อีกเครื่องออนไลน์และยินยอมแล้ว'});
      if(d.role==='controller' && r.receiver) send(ws,{type:'status',online:true,message:'อีกเครื่องออนไลน์และยินยอมแล้ว'});
      return;
    }
    if(d.type==='command' && ws.role==='controller' && ws.room && d.command && typeof d.command.action==='string'){
      const r=rooms.get(ws.room); if(r) send(r.receiver,{type:'command',command:d.command});
    }
  });
  ws.on('close',()=>{
    if(!ws.room)return; const r=rooms.get(ws.room); if(!r)return;
    if(r[ws.role]===ws)r[ws.role]=null;
    if(r.controller)send(r.controller,{type:'status',online:false,message:'อีกเครื่องออฟไลน์'});
    if(!r.controller&&!r.receiver)rooms.delete(ws.room);
  });
});
const port=process.env.PORT||3000;
server.listen(port,()=>console.log('BLACK LINK relay listening on '+port));
