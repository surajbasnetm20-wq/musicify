// Presentation and authorised offline tools; does not replace the playback controller.
(()=>{
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
const button=(text,fn,cls='')=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;return b};
const go=t=>u170Go(t);const find=q=>u170Search(q);
const heading=(p,title,sub)=>{const h=el('header','m20heading');h.append(el('h2','',title));if(sub)h.append(el('p','',sub));p.append(h)};
function shelf(p,title,items){if(items.length)u170Shelf(p,title,items)}
function tile(p,title,sub,fn,cls){const b=button('',fn,'m20tile '+cls);b.append(el('small','',sub),el('strong','',title),el('span','','↗'));p.append(b)}
const base=render;render=function(){base();const p=$('panel');if(!p)return;document.body.dataset.screen=tab;
if(tab==='Home'){
const all=u170Tracks(),recent=recent100.map(id=>all.find(t=>t.id===id)).filter(Boolean);p.replaceChildren();const top=el('div','m20top');top.append(el('span','m20brand','musicify.'),button('M',()=>go('More'),'m20avatar'));p.append(top);heading(p,'Your sound, your world','A little music changes everything.');
const hero=el('div','m20hero');hero.append(el('small','','MADE FOR YOU'),el('h2','','Find your frequency'),el('p','','Discover a mix inspired by your listening.'),button('▶  Play daily mix',()=>mix142('Daily Mix'),'m20primary'));p.append(hero);
const quick=el('div','m20tiles');tile(quick,'Liked songs',fav.length+' saved',()=>{selected112='Favourites';go('Playlists')},'violet');tile(quick,'Downloads',tracks.filter(t=>t.blob).length+' offline',()=>go('Library'),'teal');tile(quick,'AI DJ','Your personal mix',()=>go('Smart'),'blue');tile(quick,'Listen together','Jam & Connect',()=>go('Jam'),'rose');p.append(quick);
shelf(p,'Continue listening',recent.slice(0,12));shelf(p,'Your favourites',all.filter(t=>fav.includes(t.id)).slice(0,12));shelf(p,'Downloaded music',tracks.filter(t=>t.blob).slice(0,12));heading(p,'Explore your world');const genres=el('div','m20tiles');for(const [n,q,c] of [['Nepali','Nepali','rose'],['Hindi','Hindi','violet'],['English','English pop','blue'],['Chill','chill','teal']])tile(genres,n,'Explore music',()=>find(q),c);p.append(genres);p.append(button('Driving mode',()=>go('Drive'),'m20secondary'));
}
if(tab==='Library'){const s=el('section','m20storage');heading(s,'Offline music','Actual audio saved on this device');const local=tracks.filter(t=>t.blob);s.append(el('p','',`${local.length} songs · ${(local.reduce((n,t)=>n+t.blob.size,0)/1048576).toFixed(1)} MB`));s.append(button('Manage downloads',()=>{const d=$('offlineSummary109')?.closest('details');if(d){d.open=true;$('offlineView109')?.click();d.scrollIntoView()}else p.querySelector('.collection180')?.scrollIntoView()}));s.append(button('Import audio',()=> $('files')?.click()));p.prepend(s);}
if(tab==='Charts'){const s=el('section','m20chart');heading(s,'Explore by region','Music discovery · not verified chart rankings');const g=el('div','m20tiles');for(const [n,q,c] of [['Nepal','Nepali','rose'],['India','Hindi','violet'],['Global','English pop','blue']])tile(g,n,'Find playable music',()=>find(q),c);s.append(g);p.prepend(s)}
if(tab==='Discover'){const q=$('query');if(q){q.placeholder='Songs, artists, albums';const s=q.closest('section');if(s){const h=s.querySelector('h2');if(h)h.textContent='Search';}q.addEventListener('input',()=>{const b=$('browse170');if(b)b.hidden=!!q.value.trim()})}}
};
// Tap track title or artwork to use existing delegated play action, preserving queue semantics.
$('panel').addEventListener('click',e=>{if(e.target.closest('button,a,input,select,summary'))return;const row=e.target.closest('.track');if(row)row.querySelector('button[data-play]')?.click()});
const more=el('details','m20playerMore');more.append(el('summary','','Music tools'));const tools=full.querySelector('.feature171bar')?.closest('.tools191');if(tools){tools.before(more);more.append(tools)}else more.remove();
let touch=null;full.addEventListener('touchstart',e=>{if(e.target.closest('#collapse,#fullart'))touch={x:e.touches[0].clientX,y:e.touches[0].clientY};else touch=null},{passive:true});full.addEventListener('touchend',e=>{if(touch&&e.changedTouches[0].clientY-touch.y>70&&Math.abs(e.changedTouches[0].clientX-touch.x)<60)full.hidden=true;touch=null},{passive:true});
render();
})();
