import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY, configured } from './supabase.js';
const $=id=>document.getElementById(id), status=$('status');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
if(!configured){status.textContent='Для онлайн-режиму під’єднай Supabase.';}
else{
 const db=createClient(SUPABASE_URL,SUPABASE_ANON_KEY), params=new URLSearchParams(location.search);
 const makeCode=()=>Math.random().toString(36).slice(2,8).toUpperCase();
 let selectedAvatar='🎅💻',micStream=null,audioContext=null,animationFrame=0,playerId=null,progress=0,lastWrite=0,lastTick=0,micActive=false,raceRunning=false,roomChannel=null,roomId=null,roundDuration=20,windEnabled=true,roundEndsAt=0,roundTimer=null;
 document.querySelectorAll('.avatar-choice').forEach(btn=>btn.onclick=()=>{selectedAvatar=btn.dataset.avatar;document.querySelectorAll('.avatar-choice').forEach(x=>x.classList.toggle('selected',x===btn));});
 async function loadPlayers(rid,targetId,countId){
  const {data,error}=await db.from('arena_players').select('nickname,avatar,progress').eq('room_id',rid).order('created_at');
  if(error){$(countId).textContent='Помилка списку: '+error.message;return}
  $(targetId).innerHTML=(data||[]).map((p,i)=>'<div class="player-row"><span>'+(p.avatar||'🏁')+'</span><b>'+esc(p.nickname||'Гравець '+(i+1))+'</b><small>'+(Number(p.progress)||0)+'%</small></div>').join('')||'<p class="muted">Поки ніхто не приєднався.</p>';
  $(countId).textContent='Учасників: '+(data||[]).length;
 }
 function startHostTimer(){if(roundTimer)clearInterval(roundTimer);const paint=()=>{const left=Math.max(0,Math.ceil((roundEndsAt-Date.now())/1000));$('raceTimer').textContent='Залишилось: '+left+' с';if(left<=0){raceRunning=false;clearInterval(roundTimer);roomChannel?.send({type:'broadcast',event:'race',payload:{state:'finish'}});$('raceStatus').textContent='Час вийшов!';}};paint();roundTimer=setInterval(paint,200);}
 function subscribeRoom(rid,code,onRace){
  roomChannel=db.channel('arena-room-'+code).on('broadcast',{event:'race'},({payload})=>onRace(payload)).subscribe();
 }
 $('create').onclick=async()=>{
  const button=$('create');
  button.disabled=true;button.textContent='Створюємо…';status.textContent='Підключаємося до Supabase та створюємо кімнату…';
  try{
   if(!navigator.onLine)throw new Error('Немає підключення до інтернету.');
   if(!configured||!SUPABASE_URL||!SUPABASE_ANON_KEY)throw new Error('Не налаштовано підключення Supabase.');
   const code=makeCode();
   const {data:room,error}=await db.from('arena_rooms').insert({code}).select('id').single();
   if(error)throw new Error(error.message);
   if(!room?.id)throw new Error('Supabase не повернув ID створеної кімнати.');
   roomId=room.id;roundDuration=Math.max(10,Math.min(180,Number($('roundDuration').value)||20));windEnabled=$('windEnabled').checked;
   $('roomcode').textContent=code;$('hostPanel').hidden=false;
   const invite=location.origin+'/?join='+encodeURIComponent(code);
   $('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText(invite);status.textContent='Посилання скопійовано.'}catch{status.textContent=invite}};
   const qr=$('roomQr');qr.innerHTML='';if(window.QRCode)new QRCode(qr,{text:invite,width:132,height:132,colorDark:'#10130d',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});else qr.textContent='QR-код тимчасово недоступний';
   await loadPlayers(room.id,'hostPlayers','hostCount');
   db.channel('host-'+code).on('postgres_changes',{event:'*',schema:'public',table:'arena_players',filter:'room_id=eq.'+room.id},()=>loadPlayers(room.id,'hostPlayers','hostCount')).subscribe();
   subscribeRoom(room.id,code,p=>{if(p.state==='start'){raceRunning=true;roundEndsAt=p.endsAt||0;$('raceStatus').textContent='Перегони тривають!';startHostTimer();}else{raceRunning=false;if(roundTimer)clearInterval(roundTimer);$('raceStatus').textContent=p.state==='pause'?'Пауза.':p.state==='finish'?'Час вийшов!':'Перегони зупинено.';}});
   async function sendRace(state){
    if(state==='start'){const {error:e}=await db.from('arena_players').update({progress:0}).eq('room_id',room.id);if(e){$('raceStatus').textContent='Не вдалося почати: '+e.message;return}roundEndsAt=Date.now()+roundDuration*1000;startHostTimer();}
    else{raceRunning=false;if(roundTimer)clearInterval(roundTimer);$('raceTimer').textContent='';}
    raceRunning=state==='start';await roomChannel.send({type:'broadcast',event:'race',payload:{state,resetProgress:state==='start',duration:roundDuration,wind:windEnabled,endsAt:roundEndsAt}});
    $('raceStatus').textContent=state==='start'?'Перегони тривають!':'Перегони зупинено.';
   }
   $('raceStart').onclick=()=>sendRace('start');$('racePause').onclick=()=>sendRace('reset');
   status.textContent='Кімнату створено. Раунд: '+roundDuration+' с · вітер '+(windEnabled?'увімкнено':'вимкнено')+'. Покажи гостям QR-код.';
   button.textContent='Створити ще одну кімнату';
  }catch(err){
   console.error('Room creation failed:',err);
   status.textContent='Не вдалося створити кімнату: '+(err?.message||String(err));
   button.disabled=false;button.textContent='Спробувати ще раз';
  }
 };
 const joinCode=params.get('join');if(joinCode){document.body.classList.add('player-only');$('code').value=joinCode.toUpperCase();$('code').hidden=true;$('playerCard').querySelector('h2').textContent='🏁 Ти на арені!';$('playerCard').querySelector('p').hidden=true;$('status').hidden=true;$('nick').focus();}
 $('join').onclick=async()=>{
  const code=$('code').value.trim().toUpperCase(),nickname=$('nick').value.trim();
  if(!code||!nickname){status.textContent='Введи ім’я та обери персонажа.';return}
  $('join').disabled=true;const {data:room,error}=await db.from('arena_rooms').select('id').eq('code',code).single();
  if(error||!room){status.textContent='Кімнату не знайдено.';$('join').disabled=false;return}
  roomId=room.id;const {data:player,error:e}=await db.from('arena_players').insert({room_id:room.id,nickname,avatar:selectedAvatar,progress:0}).select('id').single();
  if(e){status.textContent='Не вдалося приєднатися: '+e.message;$('join').disabled=false;return}
  playerId=player.id;$('playerWelcome').textContent='Ти граєш за '+selectedAvatar+' '+nickname+'. Дочекайся старту від ведучого!';
  $('playerControls').hidden=false;$('join').hidden=true;$('micButton').onclick=toggleMic;
  subscribeRoom(room.id,code,p=>{if(typeof p.wind==='boolean')windEnabled=p.wind;if(p.state==='start'){if(p.resetProgress){progress=0;lastTick=0;}raceRunning=true;$('micStatus').textContent='🏁 Новий раунд! Мікрофон активний — говори, щоб рухатися.';}else if(p.state==='pause'){raceRunning=false;$('micStatus').textContent='⏸ Перегони на паузі. Мікрофон залишається активним.';}else if(p.state==='reset'){raceRunning=false;progress=0;lastTick=0;$('micStatus').textContent=micActive?'Перегони скинуто. Мікрофон активний, чекаємо на старт.':'Перегони скинуто. Увімкни мікрофон перед стартом.';}else{raceRunning=false;$('micStatus').textContent='Час вийшов! Очікуємо наступний раунд.';}});
  $('micStatus').textContent='Підключено. Чекай на старт ведучого.';status.textContent='Ти у грі!';
 };
 async function toggleMic(){
  if(micActive){stopMic();return}
  if(!navigator.mediaDevices?.getUserMedia){$('micStatus').textContent='Надай доступ до мікрофона в Safari або Chrome.';return}
  try{
   micStream=await navigator.mediaDevices.getUserMedia({audio:true});audioContext=new (window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')await audioContext.resume();
   const source=audioContext.createMediaStreamSource(micStream),analyser=audioContext.createAnalyser();analyser.fftSize=512;source.connect(analyser);
   const samples=new Uint8Array(analyser.fftSize);micActive=true;$('micButton').textContent='⏹ Вимкнути мікрофон';
   const tick=async()=>{
    if(!micActive)return;analyser.getByteTimeDomainData(samples);let sum=0;for(const v of samples){const n=(v-128)/128;sum+=n*n}
    const rms=Math.sqrt(sum/samples.length);
    const level=Math.min(100,Math.round(Math.max(0,(rms-0.015)/0.30)*100));$('micPercent').textContent=level+'%';$('micBar').style.width=level+'%';
    const now=Date.now(),dt=lastTick?Math.min(.12,(now-lastTick)/1000):.016;lastTick=now;const shouting=rms>0.065;const forward=shouting?((rms>0.20?8:5.2)*dt):0;const backward=windEnabled&&!shouting?1.8*dt:0;if(raceRunning&&progress<100){progress=Math.max(0,Math.min(100,progress+forward-backward));$('micStatus').textContent=shouting?'🏁 Перегони тривають · твій прогрес '+Math.round(progress)+'%':windEnabled?'💨 Вітер зносить назад':'Додай гучності голосу!';}
    else if(!raceRunning)$('micStatus').textContent='Мікрофон активний · рівень голосу '+level+'% · чекаємо на старт ведучого';
    if(now-lastWrite>250){lastWrite=now;const {error}=await db.from('arena_players').update({progress:Math.round(progress)}).eq('id',playerId);if(error)$('micStatus').textContent='Помилка збереження: '+error.message;}
    animationFrame=requestAnimationFrame(tick);
   };tick();
  }catch(err){$('micStatus').textContent=err.name==='NotAllowedError'?'Немає доступу до мікрофона. Дозволь його в налаштуваннях браузера.':'Не вдалося ввімкнути мікрофон: '+err.message;}
 }
 function stopMic(){micActive=false;cancelAnimationFrame(animationFrame);micStream?.getTracks().forEach(t=>t.stop());audioContext?.close();micStream=null;audioContext=null;const b=$('micButton');if(b)b.textContent='🎤 Увімкнути мікрофон';}
 $('screen').onclick=()=>{const c=$('screenCode').value.trim().toUpperCase();if(c)location.href='?screen='+encodeURIComponent(c)};
 const screenCode=params.get('screen');
 if(screenCode){
  let screenRaceActive=false,screenRaceFinished=false;
  document.body.classList.add('screen-mode');document.body.innerHTML='<main><section id="screenIntro" class="screen-intro"><div class="brand">◉ ГОЛОС АРЕНИ</div><div class="intro-kicker">ГОТОВІ ДО ВИКЛИКУ?</div><h1>ПЕРЕГОНИ <strong>ДО 1 МІЛЬЯРДА</strong></h1><p>Скануй QR-код телефоном, обери персонажа та приєднуйся до перегонів.</p><div id="screenQr" class="screen-qr"></div><div class="code">'+esc(screenCode)+'</div><div class="intro-foot">ЧЕКАЄМО НА СТАРТ ВЕДУЧОГО</div></section><div id="board" class="grid" hidden></div><div class="status" id="screenStatus">Підключаємо табло…</div></main>';
  const {data:room,error}=await db.from('arena_rooms').select('id').eq('code',screenCode).single();
  if(error||!room){$('screenStatus').textContent='Кімнату не знайдено.';}
  else{
   const joinUrl=location.origin+'/?join='+encodeURIComponent(screenCode);const qrNode=$('screenQr');if(qrNode&&window.QRCode)new QRCode(qrNode,{text:joinUrl,width:220,height:220,colorDark:'#07172c',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});
   const draw=async()=>{const {data,error:e}=await db.from('arena_players').select('nickname,avatar,progress').eq('room_id',room.id).order('created_at');if(e){$('screenStatus').textContent='Помилка оновлення табло.';return}
    const sorted=(data||[]).slice().sort((x,y)=>(Number(y.progress)||0)-(Number(x.progress)||0));const winner=screenRaceFinished?sorted[0]:sorted.find(p=>Number(p.progress)>=100);const podium=winner?'<section class="podium-wrap"><h2>🏆 РЕЗУЛЬТАТИ ПЕРЕГОНІВ</h2><div class="podium"><div class="podium-place second"><span>🥈</span><b>'+esc(sorted[1]?.nickname||'—')+'</b><small>2 МІСЦЕ</small></div><div class="podium-place first"><span>👑</span><b>'+esc(winner.nickname)+'</b><small>1 МІСЦЕ · ПЕРЕМОЖЕЦЬ</small></div><div class="podium-place third"><span>🥉</span><b>'+esc(sorted[2]?.nickname||'—')+'</b><small>3 МІСЦЕ</small></div></div></section>':'';
    $('board').hidden=!(screenRaceActive||screenRaceFinished);$('board').innerHTML=winner?'<header class="race-header"><div class="race-brand">🎙 ГОЛОСОВА АРЕНА</div><div class="race-title">ПЕРЕГОНИ <strong>ДО 1 МІЛЬЯРДА</strong></div><div class="race-subtitle">ХТО ПЕРШИМ ДІЙДЕ ДО МЕТИ?</div></header><div class="race-track-group"><div class="billion-finish">💰💸<b>1 МІЛЬЯРД</b>💸💰</div>'+(data||[]).map((p,i)=>'<div class="race-lane '+(screenRaceActive?'running':'')+'"><div class="lane-name"><b>'+esc(p.nickname||'Гравець '+(i+1))+'</b><small>'+Math.max(0,100-Math.round(Number(p.progress)||0))+'% до фінішу</small></div><div class="runner" style="left:'+Math.max(0,Math.min(88,Number(p.progress)||0))+'%"><i class="runner-leg leg-a"></i><i class="runner-leg leg-b"></i><span class="runner-body">'+(p.avatar||'🏁')+'</span></div><div class="distance-markers"><span>СТАРТ</span><span>ФІНІШ</span></div></div>').join('')+'</div>';
    $('screenStatus').innerHTML=winner?'<div class="winner">🏆 Переможець: '+esc(winner.nickname)+'</div>':'Учасників: '+(data||[]).length;
   };
   await draw();db.channel('arena-room-'+screenCode).on('postgres_changes',{event:'*',schema:'public',table:'arena_players',filter:'room_id=eq.'+room.id},draw).on('broadcast',{event:'race'},({payload})=>{screenRaceActive=payload.state==='start';if(payload.state==='finish'){screenRaceFinished=true;screenRaceActive=false;}if(payload.state==='reset'){screenRaceFinished=false;screenRaceActive=false;$('screenIntro').hidden=false;$('board').hidden=true;}if(payload.state==='start'){screenRaceFinished=false;$('screenIntro').hidden=true;$('board').hidden=false;}draw();}).subscribe();
  }
 }
}