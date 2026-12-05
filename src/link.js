const maxFrame = 16 * 1024 * 1024;
export function base64(bytes) {
  let s = '';
  for (let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
export function bytes(s) { return Uint8Array.from(atob(s),c=>c.charCodeAt(0)); }

// STUN servers find a direct route. A relay (TURN) from Connection settings carries traffic
// when a VPN or strict network blocks direct connections; one side having a relay is enough.
const defaultServers = [
  {urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302','stun:stun.cloudflare.com:3478']}
];
// Wait until all network candidates are known (or a few seconds pass) so one message carries them all.
async function gathered(pc){
  if(pc.iceGatheringState==='complete')return;
  await new Promise(resolve=>{
    const done=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve();};
    const check=()=>{if(pc.iceGatheringState==='complete')done();};
    const timer=setTimeout(done,2500);
    pc.addEventListener('icegatheringstatechange',check);
  });
}

export class Link {
  constructor({connected,received,ended,candidate},relay) {
    this.connected=connected;this.received=received;this.ended=ended;this.candidate=candidate;
    this.queue=[];this.chunks=[];this.size=0;this.closed=false;this.pendingIce=[];
    const iceServers=[...defaultServers,...(Array.isArray(relay)?relay:relay?.urls?[relay]:[])];
    this.pc=new RTCPeerConnection({iceServers,iceCandidatePoolSize:2});
    this.pc.onconnectionstatechange=()=>{
      const s=this.pc.connectionState;
      if (s==='failed') this.fail('Connection lost.');
      if (s==='disconnected') {
        clearTimeout(this.disconnectTimer);
        // Short drops often recover on their own; give the network a moment first.
        this.disconnectTimer=setTimeout(()=>{if(this.pc.connectionState==='disconnected')this.fail('Connection lost.');},7000);
      }
      if (s==='connected') clearTimeout(this.disconnectTimer);
    };
    this.connectTimer=setTimeout(()=>{if(this.channel?.readyState!=='open')this.fail('Could not reach your friend yet.');},25000);
  }
  bind(channel) {
    if (this.channel) {channel.close();return;}
    this.channel=channel;channel.binaryType='arraybuffer';channel.bufferedAmountLowThreshold=65536;
    channel.onbufferedamountlow=()=>this.flush();
    channel.onopen=()=>{clearTimeout(this.connectTimer);this.connected();this.ping=setInterval(()=>this.send({kind:'ping'}),5000);};
    channel.onclose=()=>this.fail('Connection lost.');
    channel.onerror=()=>this.fail('Connection lost.');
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
          const packet=JSON.parse(new TextDecoder().decode(full));
          if(packet?.kind!=='ping')this.received(packet);
        }
      } catch {this.fail('Received an unreadable session update.');}
    };
  }
  send(packet) {
    if(this.closed || this.channel?.readyState!=='open')return;
    const data=new TextEncoder().encode(JSON.stringify(packet));
    if(data.length>maxFrame || this.queue.length>3000) {this.fail('Session traffic exceeded the buffer.');return;}
    for(let i=0;i<data.length;i+=12000){
      const size=Math.min(12000,data.length-i), chunk=new Uint8Array(size+1);
      chunk[0]=i+size===data.length?1:0;chunk.set(data.subarray(i,i+size),1);this.queue.push(chunk);
    }
    this.flush();
  }
  flush() {
    try {while(this.queue.length && this.channel.readyState==='open' && this.channel.bufferedAmount<262144)this.channel.send(this.queue.shift());}
    catch {this.fail('Connection lost.');}
  }
  // Descriptions carry every gathered candidate, so each attempt needs one message per side.
  async offer() {
    this.bind(this.pc.createDataChannel('tandem',{ordered:true}));
    await this.pc.setLocalDescription(await this.pc.createOffer());await gathered(this.pc);
    return this.pc.localDescription.toJSON();
  }
  async answer(description) {
    this.pc.ondatachannel=e=>this.bind(e.channel);
    await this.pc.setRemoteDescription(description);await this.flushIce();
    await this.pc.setLocalDescription(await this.pc.createAnswer());await gathered(this.pc);
    return this.pc.localDescription.toJSON();
  }
  async accept(description) {await this.pc.setRemoteDescription(description);await this.flushIce();}
  async addIce(candidate) {
    if(this.closed)return;
    if(!this.pc.remoteDescription){this.pendingIce.push(candidate);return;}
    await this.pc.addIceCandidate(candidate).catch(()=>{});
  }
  async flushIce(){const list=this.pendingIce;this.pendingIce=[];for(const c of list)await this.pc.addIceCandidate(c).catch(()=>{});}
  fail(message){if(this.closed)return;this.close();this.ended(message);}
  close(){if(this.closed)return;this.closed=true;clearTimeout(this.disconnectTimer);clearTimeout(this.connectTimer);clearInterval(this.ping);this.channel?.close();this.pc.close();this.queue=[];this.chunks=[];}
}
