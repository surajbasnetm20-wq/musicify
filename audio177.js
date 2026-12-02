// Isolated Audius recovery. Never substitutes a different recording.
(() => {
 const hosts=['https://api.audius.co','https://discoveryprovider.audius.co'];
 const cooldown=new Map(); let session=null, timer, last='Not tested';
 const base=play;
 const isAudius=t=>t?.kind==='Audius'&&!t.blob&&/^audius-[\w-]+$/.test(t.id||'');
 const url=(t,h)=>h+'/v1/tracks/'+encodeURIComponent(t.id.slice(7))+'/stream?app_name=Musicify';
 const clear=()=>clearTimeout(timer);
 function report(s){last=s;status(s);const el=$('audio177status');if(el)el.textContent=s;}
 function idle(){ $('play').textContent='▶';document.body.classList.remove('playing');try{navigator.mediaSession.playbackState='paused'}catch{} }
 function valid(s){return session===s&&current?.id===s.track.id;}
 function arm(s){clear();timer=setTimeout(()=>{if(valid(s)&&!s.started)fail(s)},18000);}
 function fail(s){if(!valid(s)||s.switching||s.finished)return;clear();s.switching=true;cooldown.set(s.host,Date.now()+60000);const next=hosts.find(h=>!s.tried.has(h)&&!(cooldown.get(h)>Date.now()));if(!next){s.finished=true;audio.pause();idle();report('Audius stream unavailable. Try again later, or select Jamendo or downloaded music.');return;}
 s.host=next;s.tried.add(next);s.started=false;report('Audius unavailable — trying alternative server…');audio.src=url(s.track,next);s.switching=false;arm(s);audio.play().catch(()=>{if(valid(s)&&!s.started)fail(s)});
 }
 play=async function(t){clear();session=null;if(!isAudius(t))return base(t);const local=[...tracks,...(typeof offline109!=='undefined'?offline109:[])].find(x=>x.id===t.id&&x.blob);if(local)return base(local);const host=hosts.find(h=>!(cooldown.get(h)>Date.now()))||hosts[0];const s={track:t,host,tried:new Set([host]),started:false,switching:false,finished:false};report('Connecting to Audius…');const original=t.url;t.url=url(t,host);let p;try{p=base(t)}finally{t.url=original}session=s;arm(s);await p;if(valid(s)&&audio.error)fail(s);};
 audio.addEventListener('play',()=>{if(session&&valid(session)&&!session.started){idle();arm(session)}});
 audio.addEventListener('playing',()=>{const s=session;if(!s||!valid(s))return;clear();s.started=true;s.finished=false;cooldown.delete(s.host);$('play').textContent='Ⅱ';document.body.classList.add('playing');report('Audius audio connected');});
 audio.addEventListener('error',()=>{const s=session;if(s&&valid(s))fail(s)});
 audio.addEventListener('pause',()=>{if(session?.started&&!session.switching&&!audio.error){clear();session=null;}});
 audio.addEventListener('ended',()=>{clear();session=null});
 // Explicit user pause or navigation cancels pending recovery.
 document.addEventListener('click',e=>{if(e.target.closest('#play')&&session&&!session.started&&!audio.paused){clear();session=null;audio.pause();e.stopImmediatePropagation();}},true);
 const oldRender=render;render=function(){oldRender();if(!['More','Settings'].includes(tab))return;const el=document.createElement('section');el.innerHTML='<h3>Audio Engine 17.7</h3><p id="audio177status" role="status"></p><button id="audio177retry">Reset Audius server cooldown</button>'; $('panel').append(el);$('audio177status').textContent=last;$('audio177retry').onclick=()=>{cooldown.clear();report('Audius cooldown reset. Select a song to retry.');};};
 render();
})();
