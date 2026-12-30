import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY, configured } from './supabase.js';
const $=id=>document.getElementById(id), status=$('status');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
if(!configured){status.textContent='Для онлайн-режима подключите Supabase.';}
else{
 const db=createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 const makeCode=()=>Math.random().toString(36).slice(2,8).toUpperCase();
 let selectedAvatar='🦊', micStream=null, audioContext=null, animationFrame=0, playerId=null, progress=0, lastWrite=0, micActive=false;
 document.querySelectorAll('.avatar-choice').forEach(btn=>btn.onclick=()=>{selectedAvatar=btn.dataset.avatar;document.querySelectorAll('.avatar-choice').forEach(x=>x.classList.toggle('selected',x===btn));});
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
   db.channel('host-'+code).on('postgres_changes',{event:'*',schema:'public',table:'arena_players',filter:'room_id=eq.'+room.id},()=>loadPlayers(room.id,'hostPlayers','hostCount')).subscribe();
   status.textContent='Комната создана. Покажи гостям код или отправь ссылку.';
 };
 const joinCode=new URLSearchParams(location.search).get('join');if(joinCode)$('code').value=joinCode;
 $('join').onclick=async()=>{
   const code=$('code').value.trim().toUpperCase(),nickname=$('nick').value.trim();
   if(!code||!nickname){status.textContent='Введи код комнаты и имя.';return}
   $('join').disabled=true;const {data:room,error}=await db.from('arena_rooms').select('id').eq('code',code).single();
   if(error||!room){status.textContent='Комната не найдена.';$('join').disabled=false;return}
   const {data:player,error:e}=await db.from('arena_players').insert({room_id:room.id,nickname,avatar:selectedAvatar,progress:0}).select('id').single();
   if(e){status.textContent='Не удалось подключиться: '+e.message;$('join').disabled=false;return}
   playerId=player.id;$('playerWelcome').textContent='Ты играешь за '+selectedAvatar+' '+nickname+'. Говори, чтобы двигаться!';
   $('playerControls').hidden=false;$('join').hidden=true;$('micButton').onclick=toggleMic;
   status.textContent='Ты в игре! Включи микрофон, когда ведущий начнёт.';
 };
 async function toggleMic(){
   if(micActive){stopMic();return}
   if(!navigator.mediaDevices?.getUserMedia){$('micStatus').textContent='Этот браузер не поддерживает доступ к микрофону. Попробуй Safari или Chrome.';return}
   try{
     micStream=await navigator.mediaDevices.getUserMedia({audio:true});
     audioContext=new (window.AudioContext||window.webkitAudioContext)();
     if(audioContext.state==='suspended')await audioContext.resume();
     const source=audioContext.createMediaStreamSource(micStream), analyser=audioContext.createAnalyser();analyser.fftSize=512;source.connect(analyser);
     const samples=new Uint8Array(analyser.fftSize);micActive=true;$('micButton').textContent='⏹ Выключить микрофон';$('micStatus').textContent='Микрофон включён. Говори, чтобы продвигаться!';
     const tick=async()=>{
       if(!micActive)return;
       analyser.getByteTimeDomainData(samples);let sum=0;for(const v of samples){const n=(v-128)/128;sum+=n*n}
       const rms=Math.sqrt(sum/samples.length);
       if(rms>0.035){progress=Math.min(100,progress+0.8);$('micStatus').textContent='Голос активен · прогресс '+Math.round(progress)+'%';}
       const now=Date.now();if(now-lastWrite>1200){lastWrite=now;const {error}=await db.from('arena_players').update({progress:Math.round(progress)}).eq('id',playerId);if(error)$('micStatus').textContent='Не удалось сохранить прогресс: '+error.message;}
       animationFrame=requestAnimationFrame(tick);
     };tick();
   }catch(err){$('micStatus').textContent=err.name==='NotAllowedError'?'Нет доступа к микрофону. Разреши его в настройках браузера.':'Не удалось включить микрофон: '+err.message;}
 }
 function stopMic(){micActive=false;cancelAnimationFrame(animationFrame);micStream?.getTracks().forEach(t=>t.stop());audioContext?.close();micStream=null;audioContext=null;$('micButton').textContent='🎤 Включить микрофон';$('micStatus').textContent='Микрофон выключен.';}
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