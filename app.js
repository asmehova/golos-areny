import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY, configured } from './supabase.js';
const $=id=>document.getElementById(id), status=$('status');
if(!configured){status.textContent='Для онлайн-режима подключите Supabase: см. README.md и supabase/schema.sql.';}
else{
 const db=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 const makeCode=()=>Math.random().toString(36).slice(2,8).toUpperCase();
 $('create').onclick=async()=>{let code=makeCode();let {error}=await db.from('arena_rooms').insert({code});if(error){status.textContent='Ошибка создания: '+error.message;return}$('roomcode').textContent=code;status.textContent='Комната создана. Поделитесь кодом или QR-ссылкой.';};
 $('join').onclick=async()=>{let code=$('code').value.trim().toUpperCase(),nickname=$('nick').value.trim();if(!code||!nickname)return;let {data:room,error}=await db.from('arena_rooms').select('id').eq('code',code).single();if(error||!room){status.textContent='Комната не найдена.';return}let {error:e}=await db.from('arena_players').insert({room_id:room.id,nickname});status.textContent=e?'Не удалось подключиться: '+e.message:'Ты в игре! Ожидай старта ведущего.';};
 $('screen').onclick=()=>{let c=$('screenCode').value.trim().toUpperCase();location.href='?screen='+encodeURIComponent(c)};
 const code=new URLSearchParams(location.search).get('screen');if(code){document.body.innerHTML='<main><div class="brand">◉ ГОЛОС АРЕНИ</div><h1>ТАБЛО</h1><div class="code">'+code+'</div><div id="board" class="grid"></div></main>';let {data:room}=await db.from('arena_rooms').select('id').eq('code',code).single();if(room){const draw=async()=>{let {data}=await db.from('arena_players').select('*').eq('room_id',room.id).order('created_at');$('board').innerHTML=(data||[]).map(p=>'<div class="card"><h2>'+p.avatar+' '+p.nickname+'</h2><div style="height:12px;background:#303a28;border-radius:20px"><div style="height:12px;width:'+p.progress+'%;background:#b8f34a;border-radius:20px"></div></div></div>').join('')};await draw();db.channel('room-'+code).on('postgres_changes',{event:'*',schema:'public',table:'arena_players'},draw).subscribe();}}
}