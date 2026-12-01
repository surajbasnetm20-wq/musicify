-- Separate tables; existing Jam data is untouched.
create table if not exists public.musicify_jp_rooms(id uuid primary key default gen_random_uuid(), host uuid not null, created timestamptz default now(), tracks jsonb not null default '[]', idx int not null default -1, playing boolean not null default false, position double precision not null default 0, updated_at timestamptz not null default now(), guest_control boolean not null default false);
create table if not exists public.musicify_jp_members(room uuid references public.musicify_jp_rooms(id) on delete cascade, token uuid, name text not null, seen timestamptz default now(), primary key(room,token));
create table if not exists public.musicify_jp_votes(room uuid, token uuid, track_id text, primary key(room,token,track_id), foreign key(room,token) references public.musicify_jp_members(room,token) on delete cascade);
alter table public.musicify_jp_rooms enable row level security;
alter table public.musicify_jp_members enable row level security;
alter table public.musicify_jp_votes enable row level security;
revoke all on public.musicify_jp_rooms,public.musicify_jp_members,public.musicify_jp_votes from anon,authenticated;
create or replace function public.musicify_jam_pro(action text, room uuid, token uuid, payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.musicify_jp_rooms%rowtype; rid uuid:=room; tok uuid:=token; t jsonb; i int; pos double precision; ts timestamptz:=clock_timestamp(); ishost boolean; result jsonb;
begin
if tok is null then raise exception 'Missing session token'; end if;
if action='create' then
 insert into public.musicify_jp_rooms(host) values(tok) returning id into rid;
end if;
select * into r from public.musicify_jp_rooms x where x.id=rid and x.created>now()-interval '24 hours' for update;
if not found then raise exception 'Jam unavailable or expired'; end if;
ishost:=r.host=tok;
if action in ('create','join') then
 if (select count(*) from public.musicify_jp_members m where m.room=rid)>=30 then raise exception 'Room full'; end if;
 insert into public.musicify_jp_members(room,token,name) values(rid,tok,left(coalesce(nullif(payload->>'name',''),'Listener'),40)) on conflict do nothing;
end if;
update public.musicify_jp_members m set seen=ts where m.room=rid and m.token=tok;
if not found then raise exception 'Not a member'; end if;
if action='end' then if not ishost then raise exception 'Host only'; end if; delete from public.musicify_jp_rooms x where x.id=rid; return '{}'::jsonb; end if;
if action='leave' then delete from public.musicify_jp_members m where m.room=rid and m.token=tok; return '{}'::jsonb; end if;
if action in ('select','toggle','step','seek') and not (ishost or r.guest_control) then raise exception 'Host controls playback'; end if;
if action in ('settings','remove') and not ishost then raise exception 'Host only'; end if;
pos:=r.position+case when r.playing then greatest(0,extract(epoch from ts-r.updated_at)) else 0 end;
if action='add' then
 t:=payload->'track';
 if t is null or jsonb_typeof(t)<>'object' or length(t::text)>4000 or coalesce(t->>'id','')='' or coalesce(t->>'url','') !~ '^https://' or coalesce(t->>'kind','') not in ('Audius','Jamendo','Internet Archive') then raise exception 'Invalid track'; end if;
 if jsonb_array_length(r.tracks)>=100 then raise exception 'Queue full'; end if;
 if not exists(select 1 from jsonb_array_elements(r.tracks) v where v->>'id'=t->>'id') then r.tracks:=r.tracks||jsonb_build_array(t); end if;
elsif action in ('select','vote','remove') then
 i:=(payload->>'index')::int; if i is null or i<0 or i>=jsonb_array_length(r.tracks) then raise exception 'Invalid queue index'; end if;
 if action='select' then r.idx:=i;r.position:=0;r.playing:=true;r.updated_at:=ts;
 elsif action='vote' then insert into public.musicify_jp_votes(room,token,track_id) values(rid,tok,r.tracks->i->>'id') on conflict do nothing;
 else if i=r.idx then r.idx:=-1;r.playing:=false;r.position:=0;r.updated_at:=ts; elsif i<r.idx then r.idx:=r.idx-1; end if; r.tracks:=r.tracks-i; end if;
elsif action='toggle' then if r.idx<0 then if jsonb_array_length(r.tracks)=0 then raise exception 'Queue empty'; end if;r.idx:=0;pos:=0;end if;r.position:=pos;r.playing:=not r.playing;r.updated_at:=ts;
elsif action='step' then i:=r.idx+case when payload->>'direction'='-1' then -1 else 1 end; if i<0 or i>=jsonb_array_length(r.tracks) then r.playing:=false;r.position:=0;r.idx:=-1;else r.idx:=i;r.playing:=true;r.position:=0;end if;r.updated_at:=ts;
elsif action='seek' then r.position:=greatest(0,least(86400,(payload->>'position')::double precision));r.updated_at:=ts;
elsif action='settings' then r.guest_control:=coalesce((payload->>'guest_control')::boolean,false);
elsif action not in ('create','join','read') then raise exception 'Unknown action'; end if;
update public.musicify_jp_rooms x set tracks=r.tracks,idx=r.idx,playing=r.playing,position=r.position,updated_at=r.updated_at,guest_control=r.guest_control where x.id=rid;
select coalesce(jsonb_agg(v||jsonb_build_object('votes',(select count(*) from public.musicify_jp_votes z where z.room=rid and z.track_id=v->>'id')) order by ord),'[]'::jsonb) into result from jsonb_array_elements(r.tracks) with ordinality a(v,ord);
return jsonb_build_object('room',rid,'tracks',result,'track',case when r.idx>=0 then r.tracks->r.idx else null end,'playing',r.playing,'position',r.position,'updated_at',r.updated_at,'guest_control',r.guest_control,'server_time',clock_timestamp(),'members',(select coalesce(jsonb_agg(jsonb_build_object('name',m.name)),'[]'::jsonb) from public.musicify_jp_members m where m.room=rid and m.seen>now()-interval '45 seconds'));
end $$;
revoke all on function public.musicify_jam_pro(text,uuid,uuid,jsonb) from public;
grant execute on function public.musicify_jam_pro(text,uuid,uuid,jsonb) to anon,authenticated;
