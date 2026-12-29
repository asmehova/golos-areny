import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY, configured } from './supabase.js';
const $=id=>document.getElementById(id), status=$('status');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
if(!configured){status.textContent='Для онлайн-режима подключите Supabase.';}
else{
 const db=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 const makeCode=()=>Math.random().toString(36).slice(2,8).toUpperCase();
 let hostChannel=null;
 async function loadPlayers(roomId,targetId,countId){
   const {data,error}=await db.from('arena_players').select('nickname,avatar,progress').eq('room_id',roomId).order('created_at');
   if(error){$(countId).textContent='Не удалось обновить список: '+error.message;return}
   $(targetId).innerHTML=(data||[]).map((p,i)=>'<div class="player-row"><span>'+(p.avatar||'🏁')+'</span><b>'+esc(p.nickname||'Игрок '+(i+1))+'</b><small>'+(Number(p.progress)||0)+'%</small></div>').join('')||'<p class="muted">Пока никто не подключился.</p>';
   $(countId).textContent='Участников: '+(data||[]).length;
 }
 $('create').onclick=async()=>{
   $('create').disabled=true;status.textContent='Создаём комнату…';
   const code=makeCode();const {data:room,error}=await db.from('arena_rooms').insert({code}).select('id').single();
   if(error){status.textContent='Ошибка создания: '+error.message;$('create').disabled=false;return}
   $('roomcode').textContent=code;$('hostPanel').hidden=false;
   const invite=location.origin+'/?join='+code;
   $('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText(invite);status.textContent='Ссылка скопирована.'}catch{status.textContent='Ссылка для гостей: '+invite}};
   await loadPlayers(room.id,'hostPlayers','hostCount');
   hostChannel=db.channel('host-'+code).on('postgres_changes',{event:'*',schema:'public',table:'arena_players',filter:'room_id=eq.'+room.id},()=>loadPlayers(room.id,'hostPlayers','hostCount')).subscribe();
   status.textContent='Комната создана. Покажи гостям код или отправь ссылку.';
 };
 const joinCode=new URLSearchParams(location.search).get('join');if(joinCode)$('code').value=joinCode;
 $('join').onclick=async()=>{
   const code=$('code').value.trim().toUpperCase(),nickname=$('nick').value.trim();
   if(!code||!nickname){status.textContent='Введи код комнаты и имя.';return}
   $('join').disabled=true;const {data:room,error}=await db.from('arena_rooms').select('id').eq('code',code).single();
   if(error||!room){status.textContent='Комната не найдена.';$('join').disabled=false;return}
   const {error:e}=await db.from('arena_players').insert({room_id:room.id,nickname});
   status.textContent=e?'Не удалось подключиться: '+e.message:'Ты в игре! Ожидай старта ведущего.';
   $('join').disabled=false;
 };
 $('screen').onclick=()=>{const c=$('screenCode').value.trim().toUpperCase();if(c)location.href='?screen='+encodeURIComponent(c)};
 const code=new URLSearchParams(location.search).get('screen');
 if(code){
   document.body.innerHTML='<main><div class="brand">◉ ГОЛОС АРЕНИ</div><h1>ТАБЛО</h1><div class="code">'+esc(code)+'</div><div id="board" class="grid"></div><div class="status" id="screenStatus">Подключаем табло…</div></main>';
   const {data:room,error}=await db.from('arena_rooms').select('id').eq('code',code).single();
   if(error||!room){$('screenStatus').textContent='Комната не найдена.';}
   else{
     const draw=async()=>{const {data,error:e}=await db.from('arena_players').select('nickname,avatar,progress').eq('room_id',room.id).order('created_at');if(e){$('screenStatus').textContent='Ошибка обновления табло.';return}$('board').innerHTML=(data||[]).map((p,i)=>'<div class="card"><h2>'+(p.avatar||'🏁')+' '+esc(p.nickname||'Игрок '+(i+1))+'</h2><div style="height:12px;background:#303a28;border-radius:20px"><div style="height:12px;width:'+Math.max(0,Math.min(100,Number(p.progress)||0))+'%;background:#b8f34a;border-radius:20px"></div></div></div>').join('');$('screenStatus').textContent='Участников: '+(data||[]).length};
     await draw();db.channel('screen-'+code).on('postgres_changes',{event:'*',schema:'public',table:'arena_players',filter:'room_id=eq.'+room.id},draw).subscribe();
   }
 }
}