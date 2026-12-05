// Encrypted rendezvous channel for connecting and reconnecting without exchanging new codes.
// Messages travel through the public ntfy.sh pub/sub service on a random topic and are
// sealed with AES-256-GCM using a key that only exists inside the invite code.
// Only connection setup (session descriptions and network candidates) uses this channel;
// project data always travels over the direct, encrypted WebRTC connection.
import {base64,bytes} from './link';
const server='https://ntfy.sh/';
const prefix='tandem2.';
const b64url=b=>base64(b).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64url=s=>bytes(s.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((s.length+3)%4));
const hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const gzip=async text=>new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
const gunzip=async data=>await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).text();

export function newInvite(){return prefix+b64url(crypto.getRandomValues(new Uint8Array(48)));}
export function isInvite(value){
  const v=typeof value==='string'?value.trim():'';
  if(!v.startsWith(prefix))return false;
  try{return unb64url(v.slice(prefix.length)).length===48;}catch{return false;}
}

export class Signal{
  constructor(invite,onMessage){
    if(!isInvite(invite))throw Error('Paste a Tandem invite code.');
    const raw=unb64url(invite.trim().slice(prefix.length));
    this.topic='tandem-'+hex(raw.subarray(32));this.rawKey=raw.subarray(0,32);
    this.me=crypto.randomUUID();this.onMessage=onMessage;this.closed=false;this.since=null;this.chain=Promise.resolve();
  }
  async key(){return this.cryptoKey||=await crypto.subtle.importKey('raw',this.rawKey,'AES-GCM',false,['encrypt','decrypt']);}
  // Resolves once the subscription is open, so nothing sent to us afterwards is missed.
  start(){
    return new Promise((resolve,reject)=>{
      let first=true;
      const loop=async()=>{
        for(let attempt=0;!this.closed;attempt++){
          this.abort=new AbortController();
          try{
            const query=this.since?'?since='+encodeURIComponent(this.since):'';
            const res=await fetch(server+this.topic+'/json'+query,{signal:this.abort.signal,cache:'no-store'});
            if(!res.ok)throw Error('Signal service returned '+res.status);
            const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();let buf='';
            for(;;){
              const {value,done}=await reader.read();if(done)break;
              buf+=value;let nl;
              while((nl=buf.indexOf('\n'))>=0){
                const line=buf.slice(0,nl);buf=buf.slice(nl+1);if(!line.trim())continue;
                let ev;try{ev=JSON.parse(line);}catch{continue;}
                if(ev.event==='open'){attempt=0;if(first){first=false;resolve();}}
                else if(ev.event==='message'){this.since=ev.id;this.chain=this.chain.then(()=>this.receive(ev.message)).catch(()=>{});}
              }
            }
          }catch(e){if(this.closed)return;if(first && attempt>=2){first=false;reject(Error('Could not reach the connection service. Check your internet connection.'));}}
          if(!this.closed)await wait(Math.min(1000*2**attempt,15000));
        }
      };
      loop();
    });
  }
  async receive(text){
    if(typeof text!=='string' || text.length>6000)return;
    let packet;
    try{
      const data=bytes(text);
      const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12)},await this.key(),data.subarray(12)));
      // Version 1.5+ compresses packets (gzip starts with 1f 8b); 1.4 sent plain JSON.
      if(plain[0]===0x1f && plain[1]===0x8b)packet=JSON.parse(await gunzip(plain));
      else{packet=JSON.parse(new TextDecoder().decode(plain));if(packet && packet.from!==this.me)packet={t:'old',from:packet.from};}
    }catch{return;} // Not ours or tampered with.
    if(!packet || packet.from===this.me || typeof packet.t!=='string')return;
    await this.onMessage(packet);
  }
  // Sends are queued so the peer receives them in order (offer before its candidates).
  send(packet){const run=(this.outbox||Promise.resolve()).then(()=>this.post(packet));this.outbox=run.catch(()=>{});return run;}
  async post(packet){
    if(this.closed)return;
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const sealed=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await this.key(),await gzip(JSON.stringify({...packet,from:this.me}))));
    const body=new Uint8Array(12+sealed.length);body.set(iv);body.set(sealed,12);
    const text=base64(body);
    if(text.length>4000)throw Error('Connection details are too large for the signal service.');
    for(let attempt=0;attempt<5 && !this.closed;attempt++){
      try{
        const res=await fetch(server+this.topic,{method:'POST',body:text,cache:'no-store'});
        if(res.ok)return;
        // ntfy.sh allows 250 messages per day per internet address; VPN addresses are shared.
        if(res.status===429){this.onLimit?.();throw Error('limit');}
        if(res.status<500)return;
      }catch(e){if(e.message==='limit')throw Error('The connection service limit for your internet address is used up for today.');}
      await wait(1000*2**attempt);
    }
  }
  close(){this.closed=true;this.abort?.abort();}
}
