(function(){
'use strict';
if(window.__burmalAIInstalled)return;
window.__burmalAIInstalled=true;
var KEY='burmald-ai-local-v1',saved={};
try{saved=JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch(e){}
var settings=Object.assign({consent:false,saveChats:true,memoryOn:false,memoryText:'',tier:'light',autoExit:true},saved.settings||{});
var chats=Array.isArray(saved.chats)?saved.chats:[],activeId=chats[0]&&chats[0].id||null;
var engine=null,engineModel='',engineModule=null,busy=false,afkTimer=null,opened=false;
var root=document.createElement('div');root.id='bdAiOverlay';root.setAttribute('aria-hidden','true');
var style=document.createElement('style');
style.textContent=[
'#bdAiOpen{border-color:#9a4be8;background:linear-gradient(110deg,#7022b8,#35145e);color:#fff}',
'#bdAiOverlay{position:fixed;inset:0;z-index:100000;background:#080610f7;color:#f5efff;display:none;font:14px/1.45 Inter,Segoe UI,Arial,sans-serif}',
'#bdAiOverlay.bd-show{display:flex}#bdAiOverlay *{box-sizing:border-box}',
'.bd-shell{display:grid;grid-template-columns:255px minmax(0,1fr);width:100%;height:100%;min-height:0}',
'.bd-side{background:#100c1b;border-right:1px solid #34234d;display:flex;flex-direction:column;min-height:0;padding:14px;gap:12px}',
'.bd-brand{font-weight:1000;font-size:18px;color:#d9a8ff;letter-spacing:.5px}',
'.bd-new{border:1px solid #7140a2;background:#211431;color:#fff;border-radius:10px;padding:11px;font-weight:850;cursor:pointer}',
'.bd-history{overflow:auto;min-height:0;display:flex;flex-direction:column;gap:6px}',
'.bd-history button{border:1px solid transparent;background:#191325;color:#d8cde7;text-align:left;border-radius:8px;padding:9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}',
'.bd-history button.active{border-color:#8750b6;background:#2a1a3e}',
'.bd-sidefoot{margin-top:auto;color:#9386a8;font-size:11px}',
'.bd-main{display:flex;flex-direction:column;min-width:0;min-height:0}',
'.bd-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;border-bottom:1px solid #302143;background:#100c1b}',
'.bd-top h2{margin:0;font-size:17px}.bd-top-actions{display:flex;gap:7px;align-items:center}',
'.bd-btn{border:1px solid #49315f;background:#21172f;color:#f4eaff;border-radius:8px;padding:8px 11px;font-weight:800;cursor:pointer}',
'.bd-btn.primary{background:linear-gradient(110deg,#8b2ad4,#5b1aa2);border-color:#a65be9}.bd-btn:disabled{opacity:.5;cursor:not-allowed}',
'.bd-status{font-size:11px;color:#b9a5d1;padding:8px 18px;background:#0d0a16;border-bottom:1px solid #21192e}',
'.bd-progress{height:3px;background:#21172f;display:none}.bd-progress>i{display:block;height:100%;width:0;background:#bd70ff;transition:width .15s}',
'.bd-modebar{display:flex;gap:7px;padding:10px 18px;border-bottom:1px solid #241a32}',
'.bd-mode{border:1px solid #46305e;background:#171020;color:#bbaecc;border-radius:8px;padding:8px 14px;font-weight:900;cursor:pointer}',
'.bd-mode.active{background:#6f24a9;color:white;border-color:#a45be0}',
'.bd-content{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 310px}',
'.bd-chatcol{display:flex;flex-direction:column;min-height:0;min-width:0}',
'.bd-messages{flex:1;overflow:auto;padding:20px max(18px,calc((100% - 850px)/2));display:flex;flex-direction:column;gap:14px}',
'.bd-msg{max-width:850px;width:100%;margin:0 auto;border:1px solid #302342;border-radius:12px;padding:12px 14px;background:#151020;white-space:pre-wrap;overflow-wrap:anywhere}',
'.bd-msg.user{background:#211431;border-color:#523273}.bd-msg .bd-who{font-size:10px;font-weight:900;color:#c18aff;margin-bottom:6px;text-transform:uppercase;letter-spacing:.5px}',
'.bd-msg pre{background:#090711;border:1px solid #35264a;border-radius:8px;padding:12px;overflow:auto;white-space:pre;max-width:100%;color:#e5d4ff}',
'.bd-codecopy{margin:0 0 8px;border:1px solid #5b3b7c;background:#211531;color:#e8d8ff;border-radius:6px;padding:5px 8px;cursor:pointer}',
'.bd-compose{padding:12px 18px 16px;border-top:1px solid #302143;background:#100c1b}',
'.bd-composebox{max-width:900px;margin:auto;border:1px solid #51356e;border-radius:12px;background:#171020;padding:9px}',
'.bd-compose textarea{width:100%;resize:vertical;min-height:56px;max-height:180px;background:transparent;color:#fff;border:0;outline:0;font:14px/1.5 Inter,Arial,sans-serif;padding:7px}',
'.bd-composefoot{display:flex;justify-content:space-between;align-items:center;gap:8px}.bd-composefoot small{color:#9185a2;font-size:10px}',
'.bd-codepanel{border-left:1px solid #302143;background:#100c1b;padding:13px;display:none;flex-direction:column;gap:9px;min-height:0;overflow:auto}',
'.bd-codepanel.show{display:flex}.bd-codepanel label{font-weight:900;color:#d7b4ff}',
'.bd-codepanel textarea{width:100%;min-height:220px;resize:vertical;background:#090711;color:#e6d9f7;border:1px solid #44305d;border-radius:9px;padding:10px;font:12px/1.5 Consolas,monospace;outline:none}',
'.bd-codeactions{display:grid;grid-template-columns:1fr 1fr;gap:6px}.bd-note{font-size:10px;color:#9689a8;line-height:1.45}',
'.bd-empty{margin:auto;text-align:center;max-width:500px;color:#a99bb9;padding:30px}.bd-empty b{display:block;color:#e1c4ff;font-size:22px;margin-bottom:8px}',
'.bd-settings,.bd-consent{position:absolute;inset:0;background:#05040bdc;display:none;align-items:center;justify-content:center;padding:16px}',
'.bd-settings.show,.bd-consent.show{display:flex}',
'.bd-settingscard,.bd-consentcard{width:min(560px,100%);max-height:90%;overflow:auto;background:#171225;border:1px solid #69438d;border-radius:14px;padding:20px}',
'.bd-settingscard h3,.bd-consentcard h2{margin:0 0 14px;color:#dfbaff}',
'.bd-setting{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 0;border-bottom:1px solid #302342}',
'.bd-setting small{display:block;color:#9e91ad;font-size:11px;margin-top:3px}.bd-setting input[type=checkbox]{width:18px;height:18px;accent-color:#a34de4}',
'.bd-setting select,.bd-settingscard textarea{background:#0d0a15;color:#fff;border:1px solid #49315f;border-radius:8px;padding:8px}',
'.bd-settingscard textarea{width:100%;min-height:80px;margin-top:8px}',
'.bd-consentcard p,.bd-consentcard li{color:#c4b8d2;font-size:13px}.bd-consentcheck{display:flex;gap:9px;align-items:flex-start;margin:16px 0;color:#e9ddf4;font-size:12px}',
'.bd-consentcheck input{margin-top:3px;accent-color:#a34de4}',
'@media(max-width:900px){.bd-content{grid-template-columns:minmax(0,1fr)}.bd-codepanel{border-left:0;border-top:1px solid #302143;max-height:42vh}.bd-codepanel.show{display:flex}.bd-shell{grid-template-columns:190px minmax(0,1fr)}}',
'@media(max-width:620px){.bd-shell{grid-template-columns:1fr}.bd-side{display:none}.bd-top{padding:10px}.bd-messages{padding:12px}.bd-modebar{padding:8px 10px}.bd-compose{padding:8px}.bd-content{display:flex;flex-direction:column}.bd-chatcol{min-height:0;flex:1}.bd-codepanel.show{max-height:35vh}.bd-top h2{font-size:14px}}'
].join('')+[
'#bdAiOverlay{backdrop-filter:blur(12px)}',
'.bd-shell{background:#0b0912}',
'.bd-side{padding:18px 14px;gap:14px}',
'.bd-new,.bd-btn,.bd-mode{border-radius:14px}',
'.bd-history button{border-radius:12px;padding:11px 12px}',
'.bd-top{padding:15px 22px}',
'.bd-top h2{font-size:19px;letter-spacing:-.3px}',
'.bd-status{padding:9px 22px}',
'.bd-modebar{padding:12px 22px;gap:9px}',
'.bd-mode{padding:9px 16px}',
'.bd-messages{gap:20px;padding-top:26px;padding-bottom:26px}',
'.bd-msg{border-radius:20px;padding:16px 18px;line-height:1.65;border-color:#332641;background:#171321}',
'.bd-msg.user{border-radius:20px 20px 6px 20px;background:#30213f;border-color:#59406e}',
'.bd-msg.assistant{border-radius:20px 20px 20px 6px}',
'.bd-msg pre{border-radius:14px;padding:15px}',
'.bd-codecopy{border-radius:10px}',
'.bd-compose{padding:16px 22px 20px}',
'.bd-composebox{border-radius:24px;padding:12px 14px;background:#191522;border-color:#59436d;box-shadow:0 8px 30px #0003}',
'.bd-compose textarea{padding:10px 8px;min-height:64px}',
'.bd-codepanel{padding:18px;border-radius:20px 0 0 0}',
'.bd-codepanel textarea{border-radius:14px}',
'.bd-settingscard,.bd-consentcard{border-radius:22px;padding:24px}',
'.bd-setting select,.bd-settingscard textarea{border-radius:12px}',
'@media(max-width:620px){.bd-top{padding:12px 14px}.bd-messages{padding:16px 12px;gap:14px}.bd-msg{padding:13px 14px;border-radius:17px}.bd-compose{padding:10px}.bd-composebox{border-radius:20px}.bd-modebar{padding:9px 12px}.bd-status{padding:8px 14px}}'
].join('');
document.head.appendChild(style);
root.innerHTML='<div class="bd-shell"><aside class="bd-side"><div class="bd-brand">СУБА БУРМАЛДЕЦ ИИ</div><button class="bd-new" id="bdNew">＋ Новый чат</button><div class="bd-history" id="bdHistory"></div><div class="bd-sidefoot">Локальный ИИ · ответы создаются на твоём устройстве</div></aside><main class="bd-main"><header class="bd-top"><h2 id="bdTitle">Суба Бурмалдец ИИ</h2><div class="bd-top-actions"><button class="bd-btn" id="bdSettingsBtn">Настройки</button><button class="bd-btn" id="bdExit">Выйти ✕</button></div></header><div class="bd-status" id="bdStatus">Модель не загружена · вычисления пока не выполняются</div><div class="bd-progress" id="bdProgress"><i id="bdProgressBar"></i></div><div class="bd-modebar"><button class="bd-mode active" data-mode="chat">Обычный ИИ</button><button class="bd-mode" data-mode="code">Бурмалд Код</button><button class="bd-btn primary" id="bdLoad">Загрузить ИИ</button></div><div class="bd-content"><section class="bd-chatcol"><div class="bd-messages" id="bdMessages"><div class="bd-empty"><b>Привет! Я — Суба Бурмалдец ИИ.</b>Сначала загрузи локальную модель. После загрузки можешь задавать вопросы или переключиться в «Бурмалд Код».</div></div><div class="bd-compose"><div class="bd-composebox"><textarea id="bdInput" rows="2" placeholder="Напиши сообщение..."></textarea><div class="bd-composefoot"><small>Enter — отправить · Shift+Enter — новая строка</small><button class="bd-btn primary" id="bdSend" disabled>Отправить</button></div></div></div></section><aside class="bd-codepanel" id="bdCodePanel"><label for="bdCode">Редактор Lua / Luau</label><textarea id="bdCode" spellcheck="false" placeholder="Вставь сюда Lua / Luau код или оставь пустым, если хочешь создать новый..."></textarea><div class="bd-codeactions"><button class="bd-btn" data-code-action="explain">Объяснить</button><button class="bd-btn" data-code-action="fix">Исправить</button><button class="bd-btn" data-code-action="improve">Улучшить</button><button class="bd-btn" data-code-action="create">Создать код</button></div><div class="bd-note">Бурмалд Код помогает писать Lua/Luau, разбирать ошибки и создавать скрипты. Код не запускается на сайте.</div></aside></div></main></div><div class="bd-consent" id="bdConsent"><div class="bd-consentcard"><h2>Перед первым запуском ИИ</h2><p>Бурмалд ИИ использует ресурсы твоего устройства для генерации ответов.</p><ul><li>Модель загружается из интернета один раз и затем хранится в браузере (примерно 945 МБ в лёгком режиме).</li><li>Во время работы используются память и графический процессор устройства. На слабых устройствах ИИ может работать медленно или не запуститься.</li><li>Текст переписки обрабатывается локально в браузере и не отправляется на сервер Burmaldep.</li><li>Обычная игра Burmaldep не использует устройство как сервер и не затрагивается работой ИИ.</li><li>В этой первой версии устройства не объединяются в общую сеть вычислений: каждый браузер запускает модель отдельно.</li></ul><label class="bd-consentcheck"><input type="checkbox" id="bdConsentCheck"><span>Я прочитал предупреждение и согласен использовать ресурсы своего устройства для локального ИИ.</span></label><div style="display:flex;justify-content:flex-end;gap:8px"><button class="bd-btn" id="bdConsentCancel">Не сейчас</button><button class="bd-btn primary" id="bdConsentOk" disabled>Продолжить</button></div></div></div><div class="bd-settings" id="bdSettings"><div class="bd-settingscard"><h3>Настройки Суба Бурмалдец ИИ</h3><div class="bd-setting"><span>Сохранять историю чатов<small>История хранится только в этом браузере.</small></span><input type="checkbox" id="bdSaveChats"></div><div class="bd-setting"><span>Использовать локальную память<small>Добавлять заметку ниже к запросам ИИ.</small></span><input type="checkbox" id="bdMemoryOn"></div><div class="bd-setting"><span>Режим вычислений<small>Меняет размер модели и нагрузку на устройство.</small></span><select id="bdTier"><option value="light">Лёгкий · около 945 МБ</option><option value="standard">Обычный · около 1,6 ГБ</option><option value="maximum">Максимальный · около 2,4 ГБ</option></select></div><div class="bd-setting"><span>Выход после 1 часа бездействия<small>Закрывает ИИ и выгружает модель.</small></span><input type="checkbox" id="bdAutoExit"></div><label style="display:block;margin-top:14px;font-weight:800">Заметка для памяти ИИ</label><textarea id="bdMemoryText" placeholder="Например: я пишу скрипты для Roblox на Luau..."></textarea><p class="bd-note">Память и история сохраняются локально на этом устройстве. Не записывай пароли и личные секреты.</p><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px"><button class="bd-btn" id="bdSettingsCancel">Отмена</button><button class="bd-btn primary" id="bdSettingsSave">Сохранить</button></div></div></div>';
document.body.appendChild(root);
var tabs=document.querySelector('.tabs');
if(tabs){var launch=document.createElement('button');launch.className='tab';launch.id='bdAiOpen';launch.type='button';launch.textContent='Суба Бурмалдец ИИ';tabs.appendChild(launch);launch.addEventListener('click',openAI)}
function persist(){try{localStorage.setItem(KEY,JSON.stringify({settings:settings,chats:settings.saveChats?chats:[]}))}catch(e){setStatus('Не удалось сохранить историю: возможно, закончилось место в браузере.')}}
function setStatus(t){var el=document.getElementById('bdStatus');if(el)el.textContent=t}
function currentChat(){return chats.find(function(c){return c.id===activeId})||null}
function makeChat(){var c={id:String(Date.now())+'_'+Math.random().toString(36).slice(2,7),title:'Новый чат',mode:'chat',messages:[]};chats.unshift(c);activeId=c.id;persist();renderAll()}
function paintBody(el,text){el.textContent='';var fence=String.fromCharCode(96).repeat(3),re=new RegExp(fence+'([a-zA-Z0-9_+-]*)\\n?([\\s\\S]*?)'+fence,'g'),last=0,m;while((m=re.exec(text))){if(m.index>last)el.appendChild(document.createTextNode(text.slice(last,m.index)));var pre=document.createElement('pre'),code=document.createElement('code');code.textContent=m[2];pre.appendChild(code);var copy=document.createElement('button'),codeText=m[2];copy.className='bd-codecopy';copy.textContent='Копировать код';copy.addEventListener('click',function(){var btn=this;if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(codeText).then(function(){btn.textContent='Скопировано'}).catch(function(){btn.textContent='Не удалось скопировать'})});el.appendChild(copy);el.appendChild(pre);last=re.lastIndex}if(last<text.length)el.appendChild(document.createTextNode(text.slice(last)));if(!text)el.textContent='…'}
function renderAll(){renderHistory();renderMessages();var c=currentChat();document.getElementById('bdTitle').textContent=c&&c.title!=='Новый чат'?c.title:'Суба Бурмалдец ИИ'}
function renderHistory(){var box=document.getElementById('bdHistory');box.innerHTML='';chats.forEach(function(c){var b=document.createElement('button');b.textContent=c.title||'Новый чат';if(c.id===activeId)b.classList.add('active');b.addEventListener('click',function(){activeId=c.id;setMode(c.mode||'chat');renderAll()});box.appendChild(b)})}
function renderMessages(){var box=document.getElementById('bdMessages'),c=currentChat();box.innerHTML='';if(!c||!c.messages.length){var empty=document.createElement('div');empty.className='bd-empty';empty.innerHTML='<b>Чем займёмся?</b>Задай вопрос или открой «Бурмалд Код», чтобы работать с Lua и Luau.';box.appendChild(empty);return}c.messages.forEach(function(m){var wrap=document.createElement('article');wrap.className='bd-msg '+(m.role==='user'?'user':'assistant');var who=document.createElement('div');who.className='bd-who';who.textContent=m.role==='user'?'Ты':'Суба Бурмалдец ИИ';var body=document.createElement('div');paintBody(body,m.content||'');wrap.appendChild(who);wrap.appendChild(body);box.appendChild(wrap)});box.scrollTop=box.scrollHeight}
function setMode(mode){var c=currentChat();if(c)c.mode=mode;root.querySelectorAll('[data-mode]').forEach(function(b){b.classList.toggle('active',b.dataset.mode===mode)});document.getElementById('bdCodePanel').classList.toggle('show',mode==='code');document.getElementById('bdInput').placeholder=mode==='code'?'Опиши, какой скрипт нужен или что изменить...':'Напиши сообщение...';if(mode==='code')setStatus(engine?'Бурмалд Код · локальная модель готова':'Бурмалд Код · сначала загрузи модель');persist()}
function modelFor(mode){var t=settings.tier||'light';if(mode==='code')return t==='maximum'?'Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC':t==='standard'?'Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC':'Qwen2.5-Coder-0.5B-Instruct-q4f16_1-MLC';return t==='maximum'?'Qwen2.5-3B-Instruct-q4f16_1-MLC':t==='standard'?'Qwen2.5-1.5B-Instruct-q4f16_1-MLC':'Qwen2.5-0.5B-Instruct-q4f16_1-MLC'}
async function loadModel(mode){if(!settings.consent){document.getElementById('bdConsent').classList.add('show');return false}if(!navigator.gpu){setStatus('WebGPU не найден. Нужен современный браузер с поддержкой WebGPU.');return false}var model=modelFor(mode),loadBtn=document.getElementById('bdLoad');if(engine&&engineModel===model){setStatus('ИИ готов · '+model);document.getElementById('bdSend').disabled=false;return true}loadBtn.disabled=true;document.getElementById('bdProgress').style.display='block';setStatus('Подготовка модели '+model+'…');try{if(engine&&typeof engine.unload==='function'){try{await engine.unload()}catch(e){}}engine=null;engineModel='';if(!engineModule){
var cdnErrors=[];
var cdnUrls=[
'https://esm.sh/@mlc-ai/web-llm@0.2.89?bundle',
'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm',
'https://esm.run/@mlc-ai/web-llm@0.2.89'
];
for(var ci=0;ci<cdnUrls.length;ci++){
try{engineModule=await import(cdnUrls[ci]);if(engineModule&&typeof engineModule.CreateMLCEngine==='function')break;engineModule=null;throw new Error('В модуле нет CreateMLCEngine')}catch(importError){cdnErrors.push(cdnUrls[ci]+': '+(importError&&importError.message||'ошибка загрузки'));engineModule=null}
}
if(!engineModule)throw new Error('Не удалось загрузить WebLLM с доступных CDN. Проверь интернет, блокировщики и доступ к CDN. '+cdnErrors.join(' | '));
}var create=engineModule.CreateMLCEngine;if(typeof create!=='function')throw new Error('Не удалось найти загрузчик модели WebLLM');engine=await create(model,{initProgressCallback:function(p){var pct=typeof p.progress==='number'?Math.round(p.progress*100):0;document.getElementById('bdProgressBar').style.width=pct+'%';setStatus((p.text||'Загрузка модели…')+(pct?' · '+pct+'%':''))}});engineModel=model;document.getElementById('bdProgressBar').style.width='100%';setStatus('ИИ готов · модель работает локально на устройстве');document.getElementById('bdSend').disabled=false;return true}catch(e){engine=null;engineModel='';setStatus('Не удалось запустить модель: '+(e&&e.message?e.message:'ошибка WebGPU'));return false}finally{loadBtn.disabled=false;setTimeout(function(){document.getElementById('bdProgress').style.display='none'},1800)}}
function systemPrompt(mode){var base=mode==='code'?'Ты — Бурмалд Код, помощник по программированию на Lua и Luau, особенно Roblox Studio. Отвечай на русском. Пиши рабочий, полный код, объясняй важные моменты и не выдумывай API Roblox. Если информации не хватает, честно скажи. При исправлении возвращай полный исправленный скрипт. Не утверждай, что код проверен запуском, если ты его не запускал.':'Ты — Суба Бурмалдец ИИ, дружелюбный и полезный русскоязычный помощник внутри игры Burmaldep. Отвечай ясно, по делу и честно. Если не знаешь ответ — скажи.';if(settings.memoryOn&&settings.memoryText.trim())base+='\n\nПамять пользователя (локальная заметка):\n'+settings.memoryText.trim().slice(0,2000);return base}
async function sendMessage(extra){if(busy)return;var input=document.getElementById('bdInput'),typed=(input.value||'').trim(),text=(extra?(extra+(typed?'\n\n'+typed:'')):typed).trim();if(!text)return;var c=currentChat();if(!c){makeChat();c=currentChat()}var mode=c.mode||'chat';if(!engine||engineModel!==modelFor(mode)){var ok=await loadModel(mode);if(!ok)return}input.value='';if(mode==='code'){var code=document.getElementById('bdCode').value.trim();if(code&&text.indexOf(code)<0)text=text+'\n\nКод для анализа:\n'+String.fromCharCode(96).repeat(3)+'lua\n'+code+'\n'+String.fromCharCode(96).repeat(3)}c.messages.push({role:'user',content:text});if(c.title==='Новый чат')c.title=text.slice(0,38)+(text.length>38?'…':'');renderAll();var answer={role:'assistant',content:''};c.messages.push(answer);busy=true;document.getElementById('bdSend').disabled=true;setStatus('ИИ генерирует ответ…');try{var msgs=[{role:'system',content:systemPrompt(mode)}].concat(c.messages.slice(-12).map(function(m){return {role:m.role,content:m.content.slice(0,6000)}}));var stream=await engine.chat.completions.create({messages:msgs,temperature:0.65,max_tokens:850,stream:true});var box=document.getElementById('bdMessages'),wrap=document.createElement('article');wrap.className='bd-msg assistant';var who=document.createElement('div');who.className='bd-who';who.textContent='Суба Бурмалдец ИИ';var body=document.createElement('div');wrap.appendChild(who);wrap.appendChild(body);box.appendChild(wrap);for await(var part of stream){answer.content+=part.choices&&part.choices[0]&&part.choices[0].delta?part.choices[0].delta.content||'':'';body.textContent=answer.content;box.scrollTop=box.scrollHeight}paintBody(body,answer.content);setStatus('Ответ готов · обработка выполнялась локально');persist();renderHistory()}catch(e){answer.content='Не удалось получить ответ: '+(e&&e.message?e.message:'ошибка генерации');renderMessages();setStatus('Ошибка генерации. Проверь память видеокарты или попробуй лёгкий режим.')}finally{busy=false;document.getElementById('bdSend').disabled=false;resetAfk()}}
function resetAfk(){if(afkTimer)clearTimeout(afkTimer);if(opened&&settings.autoExit)afkTimer=setTimeout(function(){closeAI(true)},3600000)}
function openAI(){opened=true;root.classList.add('bd-show');root.setAttribute('aria-hidden','false');if(!currentChat())makeChat();renderAll();resetAfk();if(!settings.consent)document.getElementById('bdConsent').classList.add('show');if(navigator.deviceMemory&&navigator.deviceMemory<=4)setStatus('Внимание: устройство сообщает о небольшом объёме памяти. Начни с лёгкого режима.');else if(!navigator.gpu)setStatus('WebGPU не поддерживается этим браузером. Локальная модель не запустится.')}
async function closeAI(auto){opened=false;root.classList.remove('bd-show');root.setAttribute('aria-hidden','true');if(afkTimer)clearTimeout(afkTimer);if(busy&&engine&&typeof engine.interruptGenerate==='function'){try{engine.interruptGenerate()}catch(e){}}if(engine&&typeof engine.unload==='function'){try{await engine.unload()}catch(e){}}engine=null;engineModel='';busy=false;document.getElementById('bdSend').disabled=true;setStatus(auto?'ИИ автоматически закрыт после часа бездействия. Модель выгружена.':'ИИ закрыт · модель выгружена')}
document.getElementById('bdNew').addEventListener('click',makeChat);
document.getElementById('bdExit').addEventListener('click',function(){closeAI(false)});
document.getElementById('bdLoad').addEventListener('click',function(){var c=currentChat();loadModel(c&&c.mode||'chat')});
document.getElementById('bdSend').addEventListener('click',function(){sendMessage()});
document.getElementById('bdInput').addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendMessage()}});
root.querySelectorAll('[data-mode]').forEach(function(b){b.addEventListener('click',function(){if(!currentChat())makeChat();setMode(b.dataset.mode);if(engine&&engineModel!==modelFor(b.dataset.mode))setStatus('Для этого режима потребуется загрузить другую модель.')})});
root.querySelectorAll('[data-code-action]').forEach(function(b){b.addEventListener('click',function(){var action=b.dataset.codeAction,task={explain:'Объясни подробно, что делает этот код, по частям.',fix:'Найди ошибки и верни полный исправленный код.',improve:'Улучши код, сохранив его назначение. Верни полный результат.',create:'Создай полный рабочий Lua/Luau скрипт по описанию в поле сообщения.'}[action],code=document.getElementById('bdCode').value.trim();if(action!=='create'&&!code){setStatus('Сначала вставь код в редактор справа.');return}sendMessage(task+(code?'\n\n'+String.fromCharCode(96).repeat(3)+'lua\n'+code+'\n'+String.fromCharCode(96).repeat(3):''))})});
document.getElementById('bdConsentCheck').addEventListener('change',function(e){document.getElementById('bdConsentOk').disabled=!e.target.checked});
document.getElementById('bdConsentCancel').addEventListener('click',function(){document.getElementById('bdConsent').classList.remove('show')});
document.getElementById('bdConsentOk').addEventListener('click',function(){if(!document.getElementById('bdConsentCheck').checked)return;settings.consent=true;persist();document.getElementById('bdConsent').classList.remove('show');setStatus('Согласие сохранено. Нажми «Загрузить ИИ», чтобы скачать модель.')});
document.getElementById('bdSettingsBtn').addEventListener('click',function(){document.getElementById('bdSaveChats').checked=settings.saveChats;document.getElementById('bdMemoryOn').checked=settings.memoryOn;document.getElementById('bdMemoryText').value=settings.memoryText;document.getElementById('bdTier').value=settings.tier;document.getElementById('bdAutoExit').checked=settings.autoExit;document.getElementById('bdSettings').classList.add('show')});
document.getElementById('bdSettingsCancel').addEventListener('click',function(){document.getElementById('bdSettings').classList.remove('show')});
document.getElementById('bdSettingsSave').addEventListener('click',function(){var oldModel=modelFor(currentChat()&&currentChat().mode||'chat');settings.saveChats=document.getElementById('bdSaveChats').checked;settings.memoryOn=document.getElementById('bdMemoryOn').checked;settings.memoryText=document.getElementById('bdMemoryText').value;settings.tier=document.getElementById('bdTier').value;settings.autoExit=document.getElementById('bdAutoExit').checked;persist();document.getElementById('bdSettings').classList.remove('show');if(engine&&oldModel!==modelFor(currentChat()&&currentChat().mode||'chat'))setStatus('Режим изменён. Новая модель загрузится при следующем запросе.');resetAfk()});
root.addEventListener('click',function(e){if(e.target===document.getElementById('bdSettings'))e.target.classList.remove('show')});
['pointerdown','keydown','touchstart','input'].forEach(function(ev){document.addEventListener(ev,function(){if(opened)resetAfk()},{passive:true})});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&opened)closeAI(false)});
if(!settings.saveChats&&chats.length){chats=[];activeId=null}
renderAll();persist();
})();