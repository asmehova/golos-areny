import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY, configured } from './supabase.js';
const $=id=>document.getElementById(id), status=$('status');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
if(!configured){status.textContent='Для онлайн-режима подключите Supabase.';}
else{
 const db=createClient(SUPABASE_URL,SUPABASE_ANON_KEY), params=new URLSearchParams(location.search);
 const makeCode=()=>Math.random().toString(36).slice(2,8).toUpperCase();
 let selectedAvatar='🦊',micStream=null,audioContext=null,animationFrame=0,playerId=null,progress=0,lastWrite=0,micActive=false,raceRunning=false,roomChannel=null,roomId=null;
 document.querySelectorAll('.avatar-choice').forEach(btn=>btn.onclick=()=>{selectedAvatar=btn.dataset.avatar;document.querySelectorAll('.avatar-choice').forEach(x=>x.classList.toggle('selected',x===btn));});
 async function loadPlayers(rid,targetId,countId){
  const {data,error}=await db.from('arena_players').select('nickname,avatar,progress').eq('room_id',rid).order('created_at');
  if(error){$(countId).textContent='Ошибка списка: '+error.message;return}
  $(targetId).innerHTML=(data||[]).map((p,i)=>'<div class="player-row"><span>'+(p.avatar||'🏁')+'</span><b>'+esc(p.nickname||'Игрок '+(i+1))+'</b><small>'+(Number(p.progress)||0)+'%</small></div>').join('')||'<p class="muted">Пока никто не подключился.</p>';
  $(countId).textContent='Участников: '+(data||[]).length;
 }
 function subscribeRoom(rid,code,onRace){
  roomChannel=db.channel('arena-room-'+code).on('broadcast',{event:'race'},({payload})=>onRace(payload)).subscribe();
 }
 $('create').onclick=async()=>{
  $('create').disabled=true;status.textContent='Создаём комнату…';
  const code=makeCode(),{data:room,error}=await db.from('arena_rooms').insert({code}).select('id').single();
  if(error){status.textContent='Ошибка создания: '+error.message;$('create').disabled=false;return}
  roomId=room.id;$('roomcode').textContent=code;$('hostPanel').hidden=false;
  const invite=location.origin+'/?join='+encodeURIComponent(code);
  $('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText(invite);status.textContent='Ссылка скопирована.'}catch{status.textContent=invite}};
  const qr=$('roomQr');if(window.QRCode)new QRCode(qr,{text:invite,width:132,height:132,colorDark:'#10130d',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});else qr.textContent='QR временно недоступен';
  await loadPlayers(room.id,'hostPlayers','hostCount');
  db.channel('host-'+code).on('postgres_changes',{event:'*',schema:'public',table:'arena_players',filter:'room_id=eq.'+room.id},()=>loadPlayers(room.id,'hostPlayers','hostCount')).subscribe();
  subscribeRoom(room.id,code,p=>{raceRunning=p.state==='start';$('raceStatus').textContent=p.state==='start'?'Гонка идёт!':p.state==='pause'?'Пауза.':'Гонка сброшена.';});
  async function sendRace(state){
   if(state==='reset'){const {error:e}=await db.from('arena_players').update({progress:0}).eq('room_id',room.id);if(e){$('raceStatus').textContent='Сброс не удался: '+e.message;return}}
   raceRunning=state==='start';await roomChannel.send({type:'broadcast',event:'race',payload:{state}});
   $('raceStatus').textContent=state==='start'?'Гонка идёт!':state==='pause'?'Пауза.':'Гонка сброшена.';
  }
  $('raceStart').onclick=()=>sendRace('start');$('racePause').onclick=()=>sendRace('pause');$('raceReset').onclick=()=>sendRace('reset');
  status.textContent='Комната создана. Покажи QR-код гостям или отправь ссылку.';
 };
 const joinCode=params.get('join');if(joinCode){document.body.classList.add('player-only');$('code').value=joinCode.toUpperCase();$('code').hidden=true;$('playerCard').querySelector('h2').textContent='🏁 Ты на арене!';$('playerCard').querySelector('p').hidden=true;$('status').hidden=true;$('nick').focus();}
 $('join').onclick=async()=>{
  const code=$('code').value.trim().toUpperCase(),nickname=$('nick').value.trim();
  if(!code||!nickname){status.textContent='Введи имя и выбери персонажа.';return}
  $('join').disabled=true;const {data:room,error}=await db.from('arena_rooms').select('id').eq('code',code).single();
  if(error||!room){status.textContent='Комната не найдена.';$('join').disabled=false;return}
  roomId=room.id;const {data:player,error:e}=await db.from('arena_players').insert({room_id:room.id,nickname,avatar:selectedAvatar,progress:0}).select('id').single();
  if(e){status.textContent='Не удалось подключиться: '+e.message;$('join').disabled=false;return}
  playerId=player.id;$('playerWelcome').textContent='Ты играешь за '+selectedAvatar+' '+nickname+'. Дождись старта ведущего!';
  $('playerControls').hidden=false;$('join').hidden=true;$('micButton').onclick=toggleMic;
  subscribeRoom(room.id,code,p=>{raceRunning=p.state==='start';$('micStatus').textContent=p.state==='start'?'🏁 Гонка началась! Говори, чтобы двигаться.':p.state==='pause'?'⏸ Гонка на паузе.':'Гонка сброшена. Ждём старт ведущего.';if(p.state==='reset'){progress=0;stopMic();}});
  $('micStatus').textContent='Подключён. Жди старта ведущего.';status.textContent='Ты в игре!';
 };
 async function toggleMic(){
  if(micActive){stopMic();return}
  if(!navigator.mediaDevices?.getUserMedia){$('micStatus').textContent='Разреши микрофон в Safari или Chrome.';return}
  try{
   micStream=await navigator.mediaDevices.getUserMedia({audio:true});audioContext=new (window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')await audioContext.resume();
   const source=audioContext.createMediaStreamSource(micStream),analyser=audioContext.createAnalyser();analyser.fftSize=512;source.connect(analyser);
   const samples=new Uint8Array(analyser.fftSize);micActive=true;$('micButton').textContent='⏹ Выключить микрофон';
   const tick=async()=>{
    if(!micActive)return;analyser.getByteTimeDomainData(samples);let sum=0;for(const v of samples){const n=(v-128)/128;sum+=n*n}
    const rms=Math.sqrt(sum/samples.length);
    const level=Math.min(100,Math.round(Math.max(0,(rms-0.008)/0.16)*100));$('micPercent').textContent=level+'%';$('micBar').style.width=level+'%';
    if(raceRunning&&rms>0.035&&progress<100){progress=Math.min(100,progress+0.7);$('micStatus').textContent='🏁 Гонка идёт · твой прогресс '+Math.round(progress)+'%';}
    else if(!raceRunning)$('micStatus').textContent='Микрофон активен · уровень голоса '+level+'% · ждём старт ведущего';
    const now=Date.now();if(now-lastWrite>900){lastWrite=now;const {error}=await db.from('arena_players').update({progress:Math.round(progress)}).eq('id',playerId);if(error)$('micStatus').textContent='Ошибка сохранения: '+error.message;}
    animationFrame=requestAnimationFrame(tick);
   };tick();
  }catch(err){$('micStatus').textContent=err.name==='NotAllowedError'?'Нет доступа к микрофону. Разреши его в настройках браузера.':'Не удалось включить микрофон: '+err.message;}
 }
 function stopMic(){micActive=false;cancelAnimationFrame(animationFrame);micStream?.getTracks().forEach(t=>t.stop());audioContext?.close();micStream=null;audioContext=null;const b=$('micButton');if(b)b.textContent='🎤 Включить микрофон';}
 $('screen').onclick=()=>{const c=$('screenCode').value.trim().toUpperCase();if(c)location.href='?screen='+encodeURIComponent(c)};
 const screenCode=params.get('screen');
 if(screenCode){
  document.body.innerHTML='<main><div class="brand">◉ ГОЛОС АРЕНИ</div><h1>ТАБЛО</h1><div class="code">'+esc(screenCode)+'</div><div id="board" class="grid"></div><div class="status" id="screenStatus">Подключаем табло…</div></main>';
  const {data:room,error}=await db.from('arena_rooms').select('id').eq('code',screenCode).single();
  if(error||!room){$('screenStatus').textContent='Комната не найдена.';}
  else{
   const draw=async()=>{const {data,error:e}=await db.from('arena_players').select('nickname,avatar,progress').eq('room_id',room.id).order('created_at');if(e){$('screenStatus').textContent='Ошибка обновления табло.';return}
    const winner=(data||[]).find(p=>Number(p.progress)>=100);
    $('board').innerHTML=(data||[]).map((p,i)=>'<div class="race-lane '+(Number(p.progress)>0&&Number(p.progress)<100?'running':'')+'"><div class="lane-name">'+esc(p.nickname||'Игрок '+(i+1))+' · '+Math.round(Number(p.progress)||0)+'%</div><div class="runner" style="--progress:'+Math.max(0,Math.min(88,Number(p.progress)||0))+'">'+(p.avatar||'🏁')+'</div><div class="race-track"><span style="width:'+Math.max(0,Math.min(100,Number(p.progress)||0))+'%"></span></div></div>'+(Number(p.progress)>=100?'<div class="winner">🏆 ФИНИШ!</div>':'')+'</div>').join('');
    $('screenStatus').innerHTML=winner?'<div class="winner">🏆 Победитель: '+esc(winner.nickname)+'</div>':'Участников: '+(data||[]).length;
   };
   await draw();db.channel('screen-'+screenCode).on('postgres_changes',{event:'*',schema:'public',table:'arena_players',filter:'room_id=eq.'+room.id},draw).subscribe();
  }
 }
}