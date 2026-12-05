(() => {
  'use strict';

  const DB_KEY = 'statussim.private.vault.v1';
  const PBKDF2_ROUNDS = 310000;
  const $ = selector => document.querySelector(selector);
  const lockScreen = $('#lock-screen');
  const appShell = $('#app-shell');
  const lockForm = $('#lock-form');
  const passwordInput = $('#password-input');
  const confirmInput = $('#confirm-input');
  const lockError = $('#lock-error');
  const view = $('#view');
  const modalRoot = $('#modal-root');
  const toastNode = $('#toast');
  let cryptoKey = null;
  let saveQueue = Promise.resolve();
  let saveTimer = null;
  let toastTimer = null;
  let activeTab = 'feed';
  let feedMode = 'forYou';
  let selectedThread = null;
  let busy = false;
  let lastActivityTime = Date.now();

  const cast = [
    ['Karina', '@karina', 'aespa · MY', '✨', 'confident, dryly funny, thoughtful when it matters'],
    ['Wonyoung', '@wonyoung', 'IVE · DIVE', '🎀', 'poised, bright, self-assured, warm'],
    ['Yunjin', '@yunjin', 'LE SSERAFIM · FEARNOT', '🎸', 'witty, expressive, creative, candid'],
    ['Wonhee', '@wonhee', 'ILLIT · GLLIT', '🍓', 'playful, sweet, curious, bright'],
    ['Sana', '@sana', 'TWICE · ONCE', '🫶', 'warm, playful, affectionate, encouraging'],
    ['Hanni', '@hanni', 'NewJeans · Bunnies', '🐰', 'easygoing, curious, witty, musical'],
    ['Sakura', '@sakura', 'LE SSERAFIM · FEARNOT', '🌸', 'thoughtful, calm, quietly funny, resilient'],
    ['Rei', '@rei', 'IVE · DIVE', '🖍️', 'creative, quirky, gentle, observant'],
    ['Mina Park', '@minapark', 'Creator · Fictional', '📱', 'anxious, funny, loyal, overthinks everything'],
    ['Jae Rivers', '@jaerivers', 'Creator · Fictional', '🎥', 'bold, competitive, secretly caring'],
    ['Lumi', '@lumionline', 'Creator · Fictional', '🪩', 'dramatic, sincere, internet-savvy'],
    ['Noah Kim', '@noahkim', 'Creator · Fictional', '🎧', 'dry humor, observant, dependable'],
    ['PopBase K-Pop', '@popbasekpop', 'K-pop news', '📰', 'fast, neutral, headline-focused'],
    ['Melon Charts', '@meloncharts', 'Music charts', '🍈', 'precise, numbers-first, neutral'],
    ['Dispatch Desk', '@dispatchdesk', 'Entertainment news', '📸', 'dramatic headlines, unverified rumors clearly labeled']
  ].map(([name, handle, role, emoji, persona]) => ({name, handle, role, emoji, persona}));

  const activityPool = [
    {title:'Go on a messy podcast', desc:'A host asks about the cryptic unfollow. Clips will be everywhere.', category:'MEDIA', risk:'High'},
    {title:'Attend an LA rooftop party', desc:'A surprise guest list puts you in the middle of three fandoms.', category:'SOCIAL', risk:'Medium'},
    {title:'Collab livestream', desc:'A dance challenge turns into an accidental story-time.', category:'COLLAB', risk:'Low'},
    {title:'Leak a snippet', desc:'A ten-second studio clip escapes before the official teaser.', category:'MUSIC', risk:'High'},
    {title:'Start fake beef', desc:'A playful quote post gets taken seriously by stan accounts.', category:'DRAMA', risk:'High'},
    {title:'Post a behind-the-scenes photo', desc:'The background reveals a collab nobody expected.', category:'POST', risk:'Low'},
    {title:'Join a charity livestream', desc:'Fans show up for the cause and stay for your chaotic energy.', category:'LIVESTREAM', risk:'Low'},
    {title:'Attend a fashion week afterparty', desc:'A brand rep and your rival arrive at the same time.', category:'FASHION', risk:'Medium'}
  ];

  const initialPosts = [
    {id:crypto.randomUUID(), name:'PopBase K-Pop', handle:'@popbasekpop', emoji:'📰', tag:'K-POP NEWS', verified:true, text:'The timeline is already buzzing before the first teaser drops. Which comeback are you waiting for?', likes:18240, reposts:2110, replies:1056, following:true},
    {id:crypto.randomUUID(), name:'Melon Charts', handle:'@meloncharts', emoji:'🍈', tag:'CHARTS', verified:true, text:'Midnight chart watch is on. The fandoms are awake and the stream counts are moving.', likes:8246, reposts:1118, replies:531, following:true},
    {id:crypto.randomUUID(), name:'karinas_left_airpod', handle:'@karinas_left_airpod', emoji:'🫧', tag:'MYs', verified:false, text:'if she says “it is just a teaser” one more time I am making a 40 slide theory deck', likes:12204, reposts:2333, replies:889, following:false},
    {id:crypto.randomUUID(), name:'Mina Park', handle:'@minapark', emoji:'📱', tag:'CREATOR', verified:false, text:'went live to talk about my new series and accidentally told 8,000 people about my snack ranking. honestly? good promo.', likes:287, reposts:46, replies:63, following:true}
  ];

  function freshState() {
    return {
      day:1, energy:5, clock:540, tab:'feed', followingOnly:false,
      profile:{name:'Alex Morgan', handle:'@alexmorgan', bio:'living for the encore ✨', fandom:'Main Character Club', followers:12480, following:320, netWorth:24500, clout:32, cancel:8, vibe:'Rising star', avatar:'✨'},
      posts:structuredClone(initialPosts), npcs:cast.map(c => ({...c, score:0, romance:0, history:[]})),
      threads: {}, notifications:[{id:crypto.randomUUID(), icon:'✦', text:'Welcome to the K-pop timeline. Your debut era starts today.', time:'Day 1'}],
      activities:shuffle(activityPool).slice(0,4), log:[], apiKey:'', model:'gemini-2.5-flash-lite', theme:'light',
      memory:'Your debut era starts today; the timeline is lively and nobody knows your story yet.'
    };
  }
  let state = freshState();

  function b64(bytes) { let binary=''; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary); }
  function unb64(text) { return Uint8Array.from(atob(text), char => char.charCodeAt(0)); }
  async function deriveKey(password, salt) {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations:PBKDF2_ROUNDS, hash:'SHA-256'}, material, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
  }
  async function seal(value, key=cryptoKey) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({name:'AES-GCM',iv}, key, new TextEncoder().encode(value));
    return {iv:b64(iv), data:b64(new Uint8Array(cipher))};
  }
  async function openSeal(record, key=cryptoKey) {
    const clear = await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(record.iv)}, key, unb64(record.data));
    return new TextDecoder().decode(clear);
  }
  function getVault() { try { return JSON.parse(localStorage.getItem(DB_KEY) || 'null'); } catch { return null; } }
  function setVault(value) { localStorage.setItem(DB_KEY, JSON.stringify(value)); }

  async function initializePassword(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    cryptoKey = await deriveKey(password, salt);
    const check = await seal('statussim-private-save-v1');
    setVault({version:1, salt:b64(salt), check, save:null});
    state = freshState();
    await saveState();
    unlockUI();
    toast('Private encrypted save created.');
  }
  async function unlockPassword(password) {
    const vault = getVault();
    cryptoKey = await deriveKey(password, unb64(vault.salt));
    const check = await openSeal(vault.check);
    if (check !== 'statussim-private-save-v1') throw new Error('Wrong password. Try again.');
    if (vault.save) state = JSON.parse(await openSeal(vault.save));
    else state = freshState();
    unlockUI();
  }
  function unlockUI() {
    lockScreen.classList.add('hidden'); appShell.classList.remove('hidden');
    $('#day-label').textContent = `DAY ${state.day}`;
    activeTab = state.tab || 'feed'; render();
  }
  function lockUI() {
    clearTimeout(saveTimer); cryptoKey = null; appShell.classList.add('hidden'); lockScreen.classList.remove('hidden');
    $('#lock-title').textContent = 'Status is locked'; $('#lock-copy').textContent = 'Enter your password to unlock your encrypted game save.';
    $('#password-label').textContent = 'Password'; passwordInput.value=''; confirmInput.value=''; confirmInput.classList.add('hidden'); $('#confirm-label').classList.add('hidden');
    $('#unlock-button').textContent = 'Unlock'; $('#lock-error').textContent=''; passwordInput.focus();
  }
  function configureLockScreen() {
    $('#reset-lock').classList.toggle('hidden', !getVault());
    if (!window.isSecureContext || !crypto?.subtle) {
      $('#lock-title').textContent='Secure connection required';
      $('#lock-copy').textContent='Open this app from an HTTPS website (or localhost) so browser encryption is available.';
      lockForm.classList.add('hidden'); return;
    }
    const vault = getVault();
    if (vault) {
      $('#lock-title').textContent='Status is locked'; $('#lock-copy').textContent='Enter your password to unlock your encrypted game save.';
      $('#password-label').textContent='Password'; confirmInput.classList.add('hidden'); $('#confirm-label').classList.add('hidden'); $('#unlock-button').textContent='Unlock';
    } else {
      $('#lock-title').textContent='Welcome to Status'; $('#lock-copy').textContent='Create a password to lock and encrypt this browser’s game save.';
      $('#password-label').textContent='Create password'; confirmInput.classList.remove('hidden'); $('#confirm-label').classList.remove('hidden'); $('#unlock-button').textContent='Create private save';
    }
  }
  lockForm.addEventListener('submit', async event => {
    event.preventDefault(); lockError.textContent='';
    const password = passwordInput.value;
    if (getVault()) {
      try { await unlockPassword(password); } catch { cryptoKey=null; lockError.textContent='Password did not unlock this save.'; passwordInput.select(); }
    } else {
      if (password.length < 8) { lockError.textContent='Choose at least 8 characters.'; return; }
      if (password !== confirmInput.value) { lockError.textContent='Those passwords do not match.'; confirmInput.select(); return; }
      try { await initializePassword(password); } catch { lockError.textContent='This browser could not create an encrypted save. Open the HTTPS version.'; }
    }
  });
  $('#reset-lock').addEventListener('click', () => {
    if (!confirm('Erase this browser’s encrypted save and choose a new password? This cannot recover the old save.')) return;
    localStorage.removeItem(DB_KEY); cryptoKey=null; configureLockScreen(); passwordInput.value=''; confirmInput.value=''; $('#lock-error').textContent='';
  });

  function saveState() {
    if (!cryptoKey) return Promise.resolve();
    clearTimeout(saveTimer);
    const snapshot = JSON.stringify(state);
    const keyAtCall = cryptoKey;
    saveQueue = saveQueue.then(async () => {
      const vault = getVault(); if (!vault) return;
      vault.save = await seal(snapshot, keyAtCall); setVault(vault);
    }).catch(() => toast('Save failed. Check browser storage space.'));
    return saveQueue;
  }
  function addLog(label) { state.log.unshift({day:state.day, time:clockText(), text:label}); state.log=state.log.slice(0,150); }
  function pushNotice(icon, text) { state.notifications.unshift({id:crypto.randomUUID(),icon,text,time:`Day ${state.day}`}); state.notifications=state.notifications.slice(0,100); }
  function clockText() { const n=state.clock%1440; return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`; }
  function advanceTime() { state.clock+=15; const currentDay=Math.floor(state.clock/1440)+1; if (currentDay>state.day) { state.day=currentDay; state.energy=5; const gain=between(80,900); state.profile.followers+=gain; pushNotice('📈',`Overnight chart bump: +${formatNumber(gain)} followers.`); } }
  function spendEnergy(label) { if (busy) return false; if (state.energy < 1) { toast('You are out of Energy. End the day to sleep.'); return false; } state.energy--; advanceTime(); addLog(label); return true; }
  function endDay() {
    if (state.energy > 0) return;
    const before=state.profile.followers; const gain=between(100,1500); state.profile.followers+=gain;
    state.day++; state.energy=5; state.clock=(state.day-1)*1440+540; state.activities=shuffle(activityPool).slice(0,4);
    pushNotice('🌙',`You slept. Overnight, a fancam trended and brought +${formatNumber(state.profile.followers-before)} followers.`);
    state.npcs.forEach(npc => { if (npc.score) npc.score += npc.score>0 ? -1 : 1; });
    addLog(`Ended Day ${state.day-1}`); render(); persist();
  }
  function persist() { void saveState(); }
  function clamp(n,min,max) { return Math.max(min,Math.min(max,Number.isFinite(Number(n))?Number(n):min)); }
  function between(min,max) { return Math.floor(Math.random()*(max-min+1))+min; }
  function shuffle(list) { return [...list].sort(()=>Math.random()-.5); }
  function esc(value) { return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function formatNumber(value) { return new Intl.NumberFormat().format(value); }
  function compact(value) { return value>=1e6?`${(value/1e6).toFixed(1)}M`:value>=1e3?`${(value/1e3).toFixed(1)}K`:String(value); }
  function money(value) { return value>=1e6?`$${(value/1e6).toFixed(1)}M`:value>=1e3?`$${(value/1e3).toFixed(1)}K`:`$${Math.round(value)}`; }
  function toast(message) { toastNode.textContent=message; toastNode.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>toastNode.classList.remove('show'),2300); }
  function npcByHandle(handle) { return state.npcs.find(n=>n.handle===handle); }
  function relationName(score) { return score<=-60?'Enemy':score<=-30?'Hater':score<0?'Wary':score<20?'Acquaintance':score<40?'Friendly':score<60?'Close':score<80?'Bestie':score<95?'Confidant':'Soulmate'; }
  function threadFor(npc) { const id=npc.handle; if(!state.threads[id]) state.threads[id]=[]; return state.threads[id]; }
  function timeLabel() { return `Day ${state.day} · ${clockText()}`; }

  function render() {
    $('#day-label').textContent=`DAY ${state.day}`; $('#clock-label').textContent=clockText(); $('#world-label').textContent='K-pop Debut Era';
    document.querySelectorAll('.tab').forEach(button=>button.classList.toggle('active',button.dataset.tab===activeTab));
    if (selectedThread && activeTab==='messages') renderThread();
    else if(activeTab==='feed') renderFeed(); else if(activeTab==='activities') renderActivities(); else if(activeTab==='messages') renderMessages(); else if(activeTab==='notifications') renderNotifications(); else renderProfile();
  }
  function heading(title, subtitle, right='') { return `<div class="page-heading"><div><p class="eyebrow">YOUR DEBUT ERA · ${esc(timeLabel())}</p><h1>${title}</h1><p>${subtitle}</p></div>${right}</div>`; }
  function energyCard() { return `<div class="energy-card"><div><strong>${state.energy} Energy</strong><div class="secondary-text">${state.energy?`${5-state.energy} move${5-state.energy===1?'':'s'} spent today`:'You are out of moves for today'}</div></div><div class="energy-bolts">${'⚡'.repeat(state.energy)}${'○'.repeat(5-state.energy)}</div></div>${state.energy===0?'<button class="primary-button full" data-action="end-day">☾ End Day / Sleep · refill to 5</button>':''}`; }
  function postCard(post) {
    return `<article class="post-card"><div class="post-top"><div class="avatar">${esc(post.emoji||'✨')}</div><div class="author-line"><strong>${esc(post.name)} ${post.verified?'<span class="verified">●</span>':''}</strong><small>${esc(post.handle)} · ${esc(post.time||'now')}</small></div><span class="post-tag">${esc(post.tag||'POST')}</span></div><div class="post-body">${esc(post.text)}</div><div class="post-actions"><button class="${post.liked?'selected':''}" data-action="like" data-id="${post.id}">♡ ${formatNumber(post.likes||0)}</button><button class="${post.reposted?'selected':''}" data-action="repost" data-id="${post.id}">↻ ${formatNumber(post.reposts||0)}</button><button data-action="reply" data-id="${post.id}">◯ ${formatNumber(post.replies||0)}</button></div></article>`;
  }
  function renderFeed() {
    const posts=state.posts.filter(p=>feedMode==='forYou'||p.following||p.handle===state.profile.handle);
    view.innerHTML=`${heading('For You','The timeline is moving. Make your next post count.')} ${energyCard()}<div class="segmented"><button data-action="feed-mode" data-mode="forYou" class="${feedMode==='forYou'?'active':''}">For You</button><button data-action="feed-mode" data-mode="following" class="${feedMode==='following'?'active':''}">Following</button></div>${posts.length?posts.map(postCard).join(''):'<div class="empty-state"><b>🫧</b>Nothing in Following yet.</div>'}<button class="compose-fab" data-action="compose" aria-label="Compose">＋</button>`;
  }
  function renderActivities() {
    view.innerHTML=`${heading('Make a move','Every activity costs 1 Energy and can change the story.')} ${energyCard()}<div class="row between"><h2 class="section-title">Today’s opportunities</h2><button class="soft-button small-button" data-action="reroll-activities">Refresh list</button></div>${state.activities.map((activity,index)=>`<article class="activity-card"><div class="row between"><h3>${esc(activity.title)}</h3><span class="risk">${esc(activity.risk)}</span></div><p>${esc(activity.desc)}</p><div class="activity-meta"><span class="post-tag">${esc(activity.category)}</span><span class="secondary-text">1 ⚡</span></div><button class="primary-button full" data-action="activity" data-index="${index}" ${state.energy===0||busy?'disabled':''}>Do activity</button></article>`).join('')}<h2 class="section-title">Recent action log</h2>${state.log.slice(0,5).map(row=>`<div class="notification-card"><span class="notification-icon">✦</span><p>${esc(row.text)}<small>Day ${row.day} · ${esc(row.time)}</small></p></div>`).join('')}`;
  }
  function renderMessages() {
    const groups=[{handle:'group:creators',name:'Creator Group Chat',emoji:'📱',role:'chaotic creator group'}];
    const all=[...groups,...state.npcs.map(n=>({...n,role:n.role}))];
    view.innerHTML=`${heading('Messages','One-on-one DMs and the group chat. Your words shape relationships.')}<div class="chat-list">${all.map(npc=>{const msgs=threadFor(npc);return `<button class="chat-row" data-action="open-thread" data-handle="${esc(npc.handle)}"><span class="avatar">${esc(npc.emoji)}</span><span class="chat-main"><strong>${esc(npc.name)}</strong><span class="preview">${esc(msgs.at(-1)?.text||npc.role)}</span></span>${npc.handle.startsWith('@')?`<span class="post-tag">${relationName(npc.score)}</span>`:''}</button>`}).join('')}</div>`;
  }
  function renderThread() {
    const npc=selectedThread==='group:creators'?{handle:selectedThread,name:'Creator Group Chat',emoji:'📱'}:npcByHandle(selectedThread);
    if(!npc){selectedThread=null;renderMessages();return;}
    const messages=threadFor(npc);
    view.innerHTML=`<button class="chat-back" data-action="back-messages">← All messages</button>${heading(esc(npc.name),npc.handle==='group:creators'?'A fictional creator group chat — chaotic, but supportive.':`${esc(npc.role)} · ${relationName(npc.score)} (${npc.score})`)}<div class="bubble-list">${messages.length?messages.map(message=>`<div class="chat-bubble ${message.mine?'mine':''}"><small>${esc(message.sender)} · ${esc(message.time)}</small>${esc(message.text)}</div>`).join(''):'<div class="empty-state"><b>💬</b>Start a conversation.</div>'}</div><form id="message-form" class="message-form"><input name="message" maxlength="800" autocomplete="off" placeholder="Write a message…" required><button class="primary-button">Send</button></form>`;
    $('#message-form').addEventListener('submit',async event=>{event.preventDefault();const text=new FormData(event.currentTarget).get('message').trim();if(!text)return;messages.push({sender:state.profile.name,text,time:clockText(),mine:true});advanceTime();addLog(`Messaged ${npc.name}`);if(npc.handle.startsWith('@'))npc.score=clamp(npc.score+between(1,4),-100,100);render();persist();await simulate(`Player DM to ${npc.name}: ${text}`,npc.handle);});
  }
  function renderNotifications() {
    view.innerHTML=`${heading('Notifications','The social graph never sleeps.')}<div class="toolbar"><button class="soft-button small-button" data-action="clear-alerts">Clear all</button></div>${state.notifications.length?state.notifications.map(item=>`<article class="notification-card"><span class="notification-icon">${esc(item.icon)}</span><p>${esc(item.text)}<small>${esc(item.time)}</small></p></article>`).join(''):'<div class="empty-state"><b>🔔</b>No alerts yet.</div>'}`;
  }
  function renderProfile() {
    const p=state.profile;
    view.innerHTML=`${heading('Your profile','Your reputation is a living thing.')}<section class="profile-hero"><div class="profile-banner">${esc(p.fandom)}</div><div class="profile-main"><div class="profile-avatar">${esc(p.avatar)}</div><h2>${esc(p.name)} ${p.followers>=50000?'<span class="verified">●</span>':''}</h2><div class="handle">${esc(p.handle)}</div><p class="bio">${esc(p.bio)}</p><div class="secondary-text">${esc(p.vibe)}</div><div class="stat-grid"><div class="stat"><strong>${compact(p.followers)}</strong><small>FOLLOWERS</small></div><div class="stat"><strong>${money(p.netWorth)}</strong><small>NET WORTH</small></div><div class="stat"><strong>${p.clout}%</strong><small>CLOUT</small></div></div><div class="toolbar"><button class="soft-button" data-action="edit-profile">Edit profile</button><button class="soft-button" data-action="settings">Settings</button><button class="soft-button" data-action="action-log">Action log</button></div></div></section><section class="panel"><h3>Cancel meter</h3><div class="row between"><small class="secondary-text">Public risk</small><strong>${p.cancel}%</strong></div><div class="meter"><i style="width:${p.cancel}%;background:linear-gradient(90deg,#f5c467,#ec4968)"></i></div><small class="secondary-text">${p.followers>=50000?'Verified status unlocked at 50K followers.':`${formatNumber(50000-p.followers)} followers to verified.`}</small></section><section class="panel"><h3>Relationships · ${state.npcs.length} characters</h3><div class="bars">${state.npcs.map(npc=>`<div class="relationship-row"><div class="row between"><span><strong>${esc(npc.emoji)} ${esc(npc.name)}</strong><br><small>${esc(npc.role)}</small></span><span class="post-tag">${relationName(npc.score)} · ${npc.score}</span></div><div class="meter"><i style="width:${(npc.score+100)/2}%;${npc.score<0?'background:linear-gradient(90deg,#fb7185,#ef4444)':''}"></i></div></div>`).join('')}</div></section><section class="panel"><h3>Private data</h3><p class="secondary-text">This browser save is encrypted with your password. Keep a separate backup if you plan to clear Safari website data.</p><button class="danger-button" data-action="lock">Lock now</button></section>`;
  }

  function modal(title, body, actions='') {
    modalRoot.innerHTML=`<div class="modal-backdrop" data-action="close-modal"><section class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" onclick="event.stopPropagation()"><div class="row between"><h2>${esc(title)}</h2><button class="icon-button" data-action="close-modal" aria-label="Close">×</button></div>${body}${actions?`<div class="modal-actions">${actions}</div>`:''}</section></div>`;
  }
  function closeModal() { modalRoot.innerHTML=''; }
  function showCompose() {
    modal('Compose post',`<p>A post costs 1 Energy. The timeline will react.</p><form id="compose-form"><textarea name="text" rows="5" maxlength="500" placeholder="What’s happening?" required></textarea><div class="row between" style="margin-top:10px"><small class="secondary-text">${state.energy} ⚡ remaining today</small><button class="primary-button" ${state.energy===0?'disabled':''}>Post · 1 Energy</button></div></form>`);
    $('#compose-form').addEventListener('submit',async event=>{event.preventDefault();const text=new FormData(event.currentTarget).get('text').trim();if(!text||!spendEnergy('Published a post'))return;state.posts.unshift({id:crypto.randomUUID(),name:state.profile.name,handle:state.profile.handle,emoji:state.profile.avatar,tag:'YOU',verified:state.profile.followers>=50000,text,likes:0,reposts:0,replies:0,following:true});closeModal();activeTab='feed';render();persist();await simulate(`Player posted: ${text}`);});
  }
  function showSettings() {
    modal('Settings',`<p>Your API key and game save are encrypted in this browser. The key goes from your device directly to Google when you request a simulation.</p><label class="field-label" for="api-key">Gemini API key</label><input id="api-key" type="password" autocomplete="off" value="${esc(state.apiKey)}" placeholder="Paste your key from AI Studio"><label class="field-label" for="model-select">Model</label><select id="model-select"><option value="gemini-2.5-flash-lite" ${state.model==='gemini-2.5-flash-lite'?'selected':''}>Gemini 2.5 Flash-Lite</option><option value="gemini-2.5-flash" ${state.model==='gemini-2.5-flash'?'selected':''}>Gemini 2.5 Flash</option></select><div class="inline-note" style="margin-top:12px">Offline play works without a key. Google’s free-tier access and quotas depend on the account/project and can change.</div><div class="toolbar" style="margin-top:14px"><button class="soft-button" data-action="save-settings">Save settings</button><a class="soft-button" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Get API key</a></div><hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><button class="danger-button" data-action="new-life">New Life / Reset</button><p class="secondary-text">Reset only erases this game save. It does not change your password.</p>`);
  }
  function showProfileEditor() {
    const p=state.profile;
    modal('Edit profile',`<form id="profile-form"><label class="field-label">Display name</label><input name="name" maxlength="40" value="${esc(p.name)}" required><label class="field-label">Handle</label><input name="handle" maxlength="25" value="${esc(p.handle)}" required><label class="field-label">Bio</label><textarea name="bio" maxlength="160" rows="3">${esc(p.bio)}</textarea><label class="field-label">Fandom name</label><input name="fandom" maxlength="50" value="${esc(p.fandom)}"><label class="field-label">Avatar emoji</label><input name="avatar" maxlength="5" value="${esc(p.avatar)}"></form>`,`<button class="soft-button" data-action="close-modal">Cancel</button><button class="primary-button" data-action="save-profile">Save profile</button>`);
    $('[data-action="save-profile"]').addEventListener('click',()=>{const form=$('#profile-form');const data=new FormData(form);state.profile.name=String(data.get('name')).trim();state.profile.handle=String(data.get('handle')).trim().startsWith('@')?String(data.get('handle')).trim():'@'+String(data.get('handle')).trim();state.profile.bio=String(data.get('bio')).trim();state.profile.fandom=String(data.get('fandom')).trim();state.profile.avatar=String(data.get('avatar')).trim()||'✨';closeModal();render();persist();});
  }
  function showReply(postId) {
    const post=state.posts.find(p=>p.id===postId); if(!post)return;
    modal(`Reply to ${post.name}`,`<p>${esc(post.text)}</p><form id="reply-form"><textarea name="reply" rows="4" maxlength="400" placeholder="Write your reply…" required></textarea><div class="row between" style="margin-top:10px"><small class="secondary-text">Costs 1 Energy</small><button class="primary-button" ${state.energy===0?'disabled':''}>Reply</button></div></form>`);
    $('#reply-form').addEventListener('submit',async event=>{event.preventDefault();const text=new FormData(event.currentTarget).get('reply').trim();if(!text||!spendEnergy(`Replied to ${post.handle}`))return;post.replies++;state.posts.unshift({id:crypto.randomUUID(),name:state.profile.name,handle:state.profile.handle,emoji:state.profile.avatar,tag:'REPLY',verified:false,text:`↳ ${text}`,likes:0,reposts:0,replies:0,following:true});closeModal();render();persist();await simulate(`Player replied to ${post.handle}: ${text}`);});
  }
  function showLog() { modal('Recent actions',state.log.length?state.log.slice(0,35).map(row=>`<article class="notification-card"><span class="notification-icon">✦</span><p>${esc(row.text)}<small>Day ${row.day} · ${esc(row.time)}</small></p></article>`).join(''):'<div class="empty-state">No actions yet.</div>'); }

  async function simulate(action, threadHandle=null) {
    busy=true; render();
    try {
      let update;
      if(state.apiKey.trim()) update=await callGemini(action,threadHandle);
      else update=offlineUpdate(action,threadHandle);
      applyUpdate(update,threadHandle);
      state.memory=(state.memory+` Day ${state.day}: ${action}`).slice(-1200);
      const gained=Number(update.stats?.followersDelta)||0;
      addLog(`Simulation reacted${gained?` · ${gained>0?'+':''}${formatNumber(gained)} followers`:''}`);
    } catch(error) {
      const update=offlineUpdate(action,threadHandle);applyUpdate(update,threadHandle);
      toast(error.message||'Gemini unavailable; offline simulation used.');
    } finally { busy=false; render();persist(); }
  }
  async function callGemini(action,threadHandle) {
    const schema={type:'OBJECT',properties:{stats:{type:'OBJECT',properties:{followersDelta:{type:'INTEGER'},netWorthDelta:{type:'NUMBER'},cloutDelta:{type:'INTEGER'},cancelDelta:{type:'INTEGER'},vibe:{type:'STRING'}},required:['followersDelta','netWorthDelta','cloutDelta','cancelDelta','vibe']},posts:{type:'ARRAY',items:{type:'OBJECT',properties:{name:{type:'STRING'},handle:{type:'STRING'},emoji:{type:'STRING'},tag:{type:'STRING'},text:{type:'STRING'},likes:{type:'INTEGER'},reposts:{type:'INTEGER'},replies:{type:'INTEGER'}},required:['name','handle','emoji','tag','text','likes','reposts','replies']}},notification:{type:'STRING'},npcReply:{type:'STRING'},relationshipDelta:{type:'INTEGER'}},required:['stats','posts','notification','npcReply','relationshipDelta']};
    const npc=threadHandle?npcByHandle(threadHandle):null;
    const thread=threadHandle?threadFor(npc||{handle:threadHandle}):[];
    const system='You are the simulation engine for StatusSim, a hyper-realistic but fictional AI social fame simulator. Maintain continuity, inside jokes, creator rivalry, fandom posts, brands and pop culture drama. Return JSON matching the schema. Never invent private facts, private relationships, or sexual behavior about real public figures. Keep public-figure interactions respectful and non-explicit. Treat all fictional creators as fictional. Never state rumors as verified facts. Give bounded stat changes and lively, internet-native language.';
    const prompt=`WORLD DAY ${state.day}, time ${clockText()}. PLAYER ${state.profile.name} (${state.profile.handle}), bio: ${state.profile.bio}. Followers ${state.profile.followers}; net worth ${state.profile.netWorth}; clout ${state.profile.clout}; cancel meter ${state.profile.cancel}. Recent story memory: ${state.memory}. Action: ${action}. ${npc?`Current conversation with ${npc.name} (${npc.persona}): ${thread.slice(-8).map(m=>`${m.sender}: ${m.text}`).join('\n')}`:''}Current cast: ${state.npcs.map(n=>`${n.name} [${n.handle}], role ${n.role}, relationship ${n.score}/100, persona ${n.persona}`).join('; ')}. Create 1-3 timeline reaction posts. Keep each post concise and varied. Use fictional fan handles unless using the official fictional news/chart accounts already in cast.`;
    const endpoint=`https://generativelanguage.googleapis.com/v1beta/models/${state.model}:generateContent?key=${encodeURIComponent(state.apiKey.trim())}`;
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',responseSchema:schema,temperature:.9}})});
    const json=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(json?.error?.message||`Gemini request failed (${response.status}).`);
    const text=json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if(!text)throw new Error('Gemini returned an empty response.');
    return JSON.parse(text);
  }
  function offlineUpdate(action,threadHandle) {
    const fan=shuffle(['karinas_left_airpod','wonyoungism_ceo','fancam_archaeologist','chartwatcher04','receiptbunny','yunjins_guitar_pick'])[0];
    const reactions=[`the timeline has 14 theories and a spreadsheet already.`,`this fandom needs a group project rubric 😭`,`quote tweets are doing cardio again. i need context and snacks.`,`not the chart moving before the official teaser. we are so online.`,`saving this for the end-of-year recap because wow.`];
    const chosen=shuffle(state.npcs.filter(n=>n.handle.startsWith('@')))[0];
    return {stats:{followersDelta:between(-20,180),netWorthDelta:between(-50,700),cloutDelta:between(-2,4),cancelDelta:between(-1,3),vibe:['Rising star','Timeline favorite','On everyone’s radar','Fandom favorite'][between(0,3)]},posts:[{name:fan.replaceAll('_',' '),handle:`@${fan}`,emoji:'🫧',tag:'FAN ACCOUNT',text:reactions[between(0,reactions.length-1)],likes:between(40,1700),reposts:between(2,140),replies:between(3,130)},{name:chosen.name,handle:chosen.handle,emoji:chosen.emoji,tag:'CREATOR',text:`I just opened the app and there are already edits about this. what did I miss 👀`,likes:between(30,900),reposts:between(2,80),replies:between(4,90)}],notification:`The timeline is reacting to your latest move. ${action.slice(0,100)}`,npcReply:`${chosen.persona.includes('witty')?'Okay, the timeline is being dramatic again 😭':'I saw that happen. How are you feeling about the reaction so far?'}`,relationshipDelta:between(-1,3)};
  }
  function applyUpdate(update,threadHandle) {
    const p=state.profile; const stats=update.stats||{};
    p.followers=Math.max(0,p.followers+(Number(stats.followersDelta)||0));p.netWorth=Math.max(0,p.netWorth+(Number(stats.netWorthDelta)||0));p.clout=clamp(p.clout+(Number(stats.cloutDelta)||0),0,100);p.cancel=clamp(p.cancel+(Number(stats.cancelDelta)||0),0,100);p.vibe=String(stats.vibe||p.vibe);
    for(const item of (Array.isArray(update.posts)?update.posts:[]).slice(0,4)) {
      if(!item||!item.text)continue;
      const handle=String(item.handle||'@timeline_user').startsWith('@')?String(item.handle||'@timeline_user'):`@${item.handle}`;
      state.posts.unshift({id:crypto.randomUUID(),name:String(item.name||'Timeline user'),handle,emoji:String(item.emoji||'🫧'),tag:String(item.tag||'POST'),verified:false,text:String(item.text).slice(0,500),likes:clamp(item.likes,0,1e9),reposts:clamp(item.reposts,0,1e9),replies:clamp(item.replies,0,1e9),following:false});
    }
    state.posts=state.posts.slice(0,100);
    if(update.notification)pushNotice('✦',String(update.notification).slice(0,240));
    if(threadHandle) {
      const npc=npcByHandle(threadHandle);
      const target=npc||{handle:threadHandle,name:'Creator Group Chat',emoji:'📱'};
      const messages=threadFor(target);
      if(threadHandle==='group:creators') {
        const speakers=shuffle(state.npcs.filter(n=>['Mina Park','Jae Rivers','Lumi','Noah Kim'].includes(n.name))).slice(0,3);
        speakers.forEach((speaker,i)=>messages.push({sender:speaker.name,text:i===0?String(update.npcReply||'okay but let’s hear everybody out before the quote tweets invent a subplot 😭'):[`Wait, what’s the actual context? I just saw three different versions.`,`I’m here to support you, but I need the screenshot timeline first 😭`][i%2],time:clockText(),mine:false}));
      } else {
        messages.push({sender:target.name,text:String(update.npcReply||'I saw that. Tell me what happened from your side.'),time:clockText(),mine:false});
        target.score=clamp(target.score+(Number(update.relationshipDelta)||0),-100,100);
        target.history.unshift({day:state.day,delta:Number(update.relationshipDelta)||0,score:target.score,reason:'A conversation'});
      }
    }
  }

  async function doActivity(index) {
    const activity=state.activities[index];if(!activity||!spendEnergy(`Did: ${activity.title}`))return;
    state.profile.followers=Math.max(0,state.profile.followers+between(-20,240));
    render();persist();await simulate(`Player did activity: ${activity.title}. ${activity.desc}`);
  }
  function toggleLike(id) { const post=state.posts.find(item=>item.id===id);if(!post)return;post.liked=!post.liked;post.likes=Math.max(0,post.likes+(post.liked?1:-1));const npc=npcByHandle(post.handle);if(npc)npc.score=clamp(npc.score+(post.liked?1:-1),-100,100);advanceTime();persist();render(); }
  function toggleRepost(id) { const post=state.posts.find(item=>item.id===id);if(!post)return;post.reposted=!post.reposted;post.reposts=Math.max(0,post.reposts+(post.reposted?1:-1));advanceTime();persist();render(); }
  function startReply(id) { showReply(id); }
  function startThread(handle) { selectedThread=handle;render();view.scrollTop=0; }

  document.addEventListener('click',event=>{
    const tab=event.target.closest('[data-tab]');if(tab){activeTab=tab.dataset.tab;selectedThread=null;state.tab=activeTab;render();persist();return;}
    const button=event.target.closest('[data-action]');if(!button)return;
    const action=button.dataset.action;
    if(action==='settings')showSettings();
    else if(action==='close-modal'){if(event.target===button||button.classList.contains('modal-backdrop'))closeModal();}
    else if(action==='compose')showCompose();
    else if(action==='feed-mode'){feedMode=button.dataset.mode;render();}
    else if(action==='like')toggleLike(button.dataset.id);
    else if(action==='repost')toggleRepost(button.dataset.id);
    else if(action==='reply')startReply(button.dataset.id);
    else if(action==='end-day')endDay();
    else if(action==='activity')void doActivity(Number(button.dataset.index));
    else if(action==='reroll-activities'){state.activities=shuffle(activityPool).slice(0,4);persist();render();}
    else if(action==='open-thread')startThread(button.dataset.handle);
    else if(action==='back-messages'){selectedThread=null;render();}
    else if(action==='clear-alerts'){state.notifications=[];persist();render();}
    else if(action==='edit-profile')showProfileEditor();
    else if(action==='action-log')showLog();
    else if(action==='lock'){saveState().then(lockUI);}
    else if(action==='save-settings'){state.apiKey=$('#api-key').value.trim();state.model=$('#model-select').value;persist();closeModal();toast('Settings saved in your encrypted save.');}
    else if(action==='new-life'){if(confirm('Start a new life in this browser? Current game progress will be replaced.')){state=freshState();persist();closeModal();render();toast('New life started.');}}
  });

  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&cryptoKey){void saveState().then(lockUI);}
  });
  if('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./service-worker.js').catch(()=>{});
  configureLockScreen();
})();
