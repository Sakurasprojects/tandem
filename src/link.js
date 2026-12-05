const prefix = 'tandem1.';
const maxFrame = 16 * 1024 * 1024;
export function base64(bytes) {
  let s = '';
  for (let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
export function bytes(s) { return Uint8Array.from(atob(s),c=>c.charCodeAt(0)); }
async function streamBytes(data,transform) {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(transform)).arrayBuffer());
}
async function encode(record) {
  return prefix + base64(await streamBytes(new TextEncoder().encode(JSON.stringify(record)),new CompressionStream('gzip')));
}
// Returns 'offer' (invite), 'answer' (reply) or null for any other text, without throwing.
export async function codeType(value) {
  if (typeof value!=='string' || !value.trim().startsWith(prefix)) return null;
  for (const type of ['offer','answer']) { try { await decode(value,type); return type; } catch {} }
  return null;
}
async function decode(value, type) {
  const clean = value.trim().replace(/\s/g,'');
  if (!clean.startsWith(prefix) || clean.length>90000) throw Error('Paste a Tandem ' + (type==='offer'?'invite':'reply') + ' code.');
  try {
    const stream = new Blob([bytes(clean.slice(prefix.length))]).stream().pipeThrough(new DecompressionStream('gzip'));
    const reader=stream.getReader(), chunks=[];
    let length=0;
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>220000){await reader.cancel();throw Error();}
      chunks.push(value);
    }
    const data=await new Blob(chunks).arrayBuffer();
    const record = JSON.parse(new TextDecoder().decode(data));
    if (record.description?.type !== type || typeof record.id !== 'string' || record.id.length>64 || typeof record.description.sdp !== 'string' || record.description.sdp.length>200000) throw Error();
    return record;
  } catch { throw Error('That code is incomplete or is the wrong type. Copy it again.'); }
}
async function gather(pc) {
  if (pc.iceGatheringState==='complete') return;
  await new Promise(resolve=>{
    const finish=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',changed);resolve();};
    const changed=()=>{if(pc.iceGatheringState==='complete')finish();};
    const timer=setTimeout(finish,5500);
    pc.addEventListener('icegatheringstatechange',changed);
  });
}
export class Link {
  constructor({connected,received,ended},relay) {
    this.connected = connected; this.received = received; this.ended = ended;
    this.queue=[];this.chunks=[];this.size=0;this.closed=false;
    const iceServers = [{urls:'stun:stun.l.google.com:19302'}];
    if (relay) iceServers.push(relay);
    this.pc = new RTCPeerConnection({iceServers});
    this.pc.onconnectionstatechange=()=>{
      if (this.pc.connectionState==='failed') this.fail('Connection failed. Try the same Wi-Fi, a private VPN, or a TURN relay.');
      if (this.pc.connectionState==='disconnected') {
        clearTimeout(this.disconnectTimer);
        this.disconnectTimer=setTimeout(()=>{if(this.pc.connectionState==='disconnected')this.fail('Your friend disconnected.');},12000);
      }
    };
  }
  bind(channel) {
    if (this.channel) {channel.close();return;}
    this.channel=channel;channel.binaryType='arraybuffer';channel.bufferedAmountLowThreshold=65536;
    channel.onbufferedamountlow=()=>this.flush();
    channel.onopen=()=>{clearTimeout(this.connectTimer);this.connected();};
    channel.onclose=()=>this.fail('Your friend left the session.');
    channel.onerror=()=>this.fail('The session connection was interrupted.');
    channel.onmessage=({data})=>{
      try {
        const part=new Uint8Array(data);
        if (!part.length || part[0]>1) throw Error();
        this.size+=part.length-1;
        if(this.size>maxFrame)throw Error();
        this.chunks.push(part.subarray(1));
        if(part[0]===1){
          const full=new Uint8Array(this.size);
          let offset=0;
          for(const piece of this.chunks){full.set(piece,offset);offset+=piece.length;}
          this.chunks=[];this.size=0;
          this.received(JSON.parse(new TextDecoder().decode(full)));
        }
      } catch {this.fail('Received an unreadable session update.');}
    };
  }
  send(packet) {
    if(this.closed || this.channel?.readyState!=='open')return;
    const data=new TextEncoder().encode(JSON.stringify(packet));
    if(data.length>maxFrame || this.queue.length>3000) {this.fail('Session traffic exceeded the buffer. Your open edits are still available.');return;}
    for(let i=0;i<data.length;i+=12000){
      const size=Math.min(12000,data.length-i), chunk=new Uint8Array(size+1);
      chunk[0]=i+size===data.length?1:0;chunk.set(data.subarray(i,i+size),1);this.queue.push(chunk);
    }
    this.flush();
  }
  flush() {
    try {while(this.queue.length && this.channel.readyState==='open' && this.channel.bufferedAmount<262144)this.channel.send(this.queue.shift());}
    catch {this.fail('The connection closed while sending edits.');}
  }
  async offer() {
    this.id=crypto.randomUUID();
    this.bind(this.pc.createDataChannel('tandem',{ordered:true}));
    await this.pc.setLocalDescription(await this.pc.createOffer()); await gather(this.pc);
    return encode({id:this.id,description:this.pc.localDescription});
  }
  async answer(code) {
    const record=await decode(code,'offer');this.id=record.id;
    this.pc.ondatachannel=e=>this.bind(e.channel);
    await this.pc.setRemoteDescription(record.description);
    await this.pc.setLocalDescription(await this.pc.createAnswer());await gather(this.pc);
    return encode({id:this.id,description:this.pc.localDescription});
  }
  async accept(code) {
    const record=await decode(code,'answer');
    if(record.id!==this.id)throw Error('This reply belongs to a different invite.');
    await this.pc.setRemoteDescription(record.description);
    this.connectTimer=setTimeout(()=>{if(this.channel?.readyState!=='open')this.fail('Could not reach your friend. Try a private VPN or configure a TURN relay on both computers.');},35000);
  }
  fail(message){if(this.closed)return;this.close();this.ended(message);}
  close(){if(this.closed)return;this.closed=true;clearTimeout(this.disconnectTimer);clearTimeout(this.connectTimer);this.channel?.close();this.pc.close();this.queue=[];this.chunks=[];}
}

