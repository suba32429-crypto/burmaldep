import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } }
);
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey,x-burmaldep-token,authorization,content-type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" }
});
const sha256 = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,"0")).join("");
const randomHex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n))).map(x=>x.toString(16).padStart(2,"0")).join("");
async function makePassword(password: string) {
  const salt = randomHex(16), iterations = 210000;
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations,hash:"SHA-256"},key,256);
  const digest = Array.from(new Uint8Array(bits)).map(x=>x.toString(16).padStart(2,"0")).join("");
  return `pbkdf2$${iterations}$${salt}$${digest}`;
}
async function checkPassword(password: string, stored: string) {
  const [kind,it,salt,expected] = String(stored||"").split("$");
  if(kind!=="pbkdf2" || !/^\d+$/.test(it||"") || !salt || !expected) return false;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:Number(it),hash:"SHA-256"},key,256);
  const actual=Array.from(new Uint8Array(bits)).map(x=>x.toString(16).padStart(2,"0")).join("");
  return actual===expected;
}
async function createSession(playerId: string) {
  const token="sb_"+randomHex(32), token_hash=await sha256(token);
  const {error}=await supabase.from("player_sessions").insert({player_id:playerId,token_hash,expires_at:new Date(Date.now()+30*86400000).toISOString(),last_seen_at:new Date().toISOString()});
  if(error) throw error;
  return token;
}
async function getUser(req: Request) {
  const token=req.headers.get("x-burmaldep-token")||"";
  if(!token.startsWith("sb_") || token.length>200) return null;
  const {data:s,error}=await supabase.from("player_sessions").select("id,player_id").eq("token_hash",await sha256(token)).gt("expires_at",new Date().toISOString()).maybeSingle();
  if(error||!s) return null;
  const {data:p}=await supabase.from("players").select("id,username,avatar_url,total_play_seconds,monthly_play_seconds,monthly_mission_rewarded,is_creator,share_upgrade_activity,optimized_mode,balance").eq("id",s.player_id).maybeSingle();
  return p ? {...p,session_id:s.id} : null;
}
Deno.serve(async (req) => {
  if(req.method==="OPTIONS") return json({});
  try {
    const url=new URL(req.url), path=url.pathname.split("/").filter(Boolean).at(-1)||"";
    const body=req.method==="POST" ? await req.json().catch(()=>({})) : {};
    if(path==="realtime-config" && req.method==="GET"){
      const key=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"";
      if(!key)return json({error:"Realtime public key is not configured"},503);
      return json({url:Deno.env.get("SUPABASE_URL")||"",key});
    }
    if(path==="register" && req.method==="POST"){
      const username=String(body.username||"").trim(), password=String(body.password||"");
      if(!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return json({error:"Ник: 3–20 символов, латиница, цифры или _"},400);
      if(password.length<8||password.length>128) return json({error:"Пароль должен быть от 8 до 128 символов"},400);
      const {data:player,error}=await supabase.from("players").insert({username,password_hash:await makePassword(password)}).select("id,username,avatar_url,is_creator,share_upgrade_activity").single();
      if(error?.code==="23505") return json({error:"Такой ник уже занят"},409);
      if(error) throw error;
      return json({token:await createSession(player.id),user:player},201);
    }
    if(path==="login" && req.method==="POST"){
      const username=String(body.username||"").trim(),password=String(body.password||"");
      const {data:player,error}=await supabase.from("players").select("id,username,password_hash,avatar_url,is_creator,share_upgrade_activity").ilike("username",username).limit(1).maybeSingle();
      if(error) throw error;
      if(!player || !(await checkPassword(password,player.password_hash))) return json({error:"Аккаунт не найден в новой базе"},404);
      const {password_hash,...user}=player;
      return json({token:await createSession(player.id),user});
    }
    const user=await getUser(req);
    if(!user) return json({error:"Сначала войди в аккаунт"},401);
    if(path==="me" && req.method==="GET") return json({user:{id:user.id,username:user.username,avatar_url:user.avatar_url,total_play_seconds:Number(user.total_play_seconds)||0,monthly_play_seconds:Number(user.monthly_play_seconds)||0,monthly_mission_rewarded:!!user.monthly_mission_rewarded,is_creator:!!user.is_creator,share_upgrade_activity:user.share_upgrade_activity!==false,optimized_mode:!!user.optimized_mode,balance:user.balance===null?null:Number(user.balance),monthly_mission_closed:Date.now()>=Date.UTC(2026,11,19,0,0,0)}});
    if(path==="leaderboard" && req.method==="GET"){
      const {data:players,error}=await supabase.from("players")
        .select("id,username,is_creator,balance")
        .not("balance","is",null)
        .order("balance",{ascending:false})
        .order("username",{ascending:true})
        .limit(50);
      if(error) throw error;
      return json({players:(players||[]).map((p:any)=>({
        id:p.id,
        username:p.username,
        is_creator:!!p.is_creator,
        balance:Number(p.balance)||0
      }))});
    }
    if(path==="balance" && req.method==="GET") return json({balance:user.balance===null?null:Number(user.balance)});
    if(path==="balance" && req.method==="POST"){
      if(body.action==="initialize"){
        const initial=Number(body.balance);
        if(!Number.isSafeInteger(initial)||initial<0||initial>Number.MAX_SAFE_INTEGER) return json({error:"Некорректный начальный баланс"},400);
        const {data:initialized,error:initError}=await supabase.rpc("initialize_player_balance",{p_player_id:user.id,p_balance:initial});
        if(initError) throw initError;
        const {data:current,error:currentError}=await supabase.from("players").select("balance").eq("id",user.id).single();
        if(currentError) throw currentError;
        if(current.balance===null) return json({error:"Баланс не удалось инициализировать"},409);
        return json({ok:true,initialized:initialized!==null,balance:Number(current.balance)});
      }
      if(body.action==="change"){
        const delta=Number(body.delta);
        if(!Number.isSafeInteger(delta)||delta===0||Math.abs(delta)>1000000000) return json({error:"Некорректное изменение баланса"},400);
        const {data:changed,error:changeError}=await supabase.rpc("change_player_balance",{p_player_id:user.id,p_delta:delta});
        if(changeError) throw changeError;
        if(changed===null||changed===undefined) return json({error:"Недостаточно БК или баланс ещё не перенесён"},409);
        return json({ok:true,balance:Number(changed)});
      }
      return json({error:"Неизвестное действие с балансом"},400);
    }
    if(path==="optimized-mode" && req.method==="POST"){
      const enabled=body.enabled===true;
      const {data,error}=await supabase.from("players").update({optimized_mode:enabled}).eq("id",user.id).select("optimized_mode").single();
      if(error) throw error;
      return json({ok:true,optimized_mode:!!data.optimized_mode});
    }
    if(path==="player-profile" && req.method==="GET"){
      const id=url.searchParams.get("id")||"";
      if(!/^[0-9a-f-]{36}$/i.test(id)) return json({error:"Некорректный профиль"},400);
      const {data:profile}=await supabase.from("players").select("id,username,avatar_url,total_play_seconds,is_creator,optimized_mode").eq("id",id).maybeSingle();
      if(!profile) return json({error:"Игрок не найден"},404);
      const {data:items,error}=await supabase.from("player_inventory_items").select("id,item_id,item_name,item_image,item_value,rarity,is_favorite,slot,updated_at").eq("player_id",id).order("slot");
      if(error) throw error;
      return json({user:profile,items});
    }
    if(path==="presence" && req.method==="POST"){
      const nowIso=new Date().toISOString();
      // The database takes the time from its own clock and serializes heartbeats per account.
      // Concurrent sessions cannot multiply the playtime, and the browser timezone is ignored.
      const {data:presence,error:presenceError}=await supabase.rpc("record_player_presence",{
        p_player_id:user.id,
        p_session_id:user.session_id
      });
      if(presenceError) throw presenceError;
      const player=Array.isArray(presence)?presence[0]:presence;
      if(!player) return json({error:"Не удалось обновить время игры."},500);

      let rewardAwarded=false;
      if(Number(player.monthly_play_seconds)>=86400&&!player.monthly_mission_rewarded){
        const {data:claimed,error:claimError}=await supabase.from("players")
          .update({monthly_mission_rewarded:true})
          .eq("id",user.id).eq("monthly_mission_rewarded",false).gte("monthly_play_seconds",86400)
          .select("id").maybeSingle();
        if(claimError) throw claimError;
        if(claimed){
          const {data:lastItems,error:lastItemsError}=await supabase.from("player_inventory_items")
            .select("slot").eq("player_id",user.id).order("slot",{ascending:false}).limit(1);
          if(lastItemsError) throw lastItemsError;
          const nextSlot=(lastItems?.[0]?.slot??-1)+1;
          const {error:rewardError}=await supabase.from("player_inventory_items").insert({
            player_id:user.id,slot:nextSlot,item_id:5030,item_name:"Босс Бурмалды",
            item_image:"https://halvamedia.scb.ru/82102/conversions/burmalda-mem.webp",
            item_value:10000000,rarity:"Мифический",is_favorite:false
          });
          if(rewardError){
            await supabase.from("players").update({monthly_mission_rewarded:false}).eq("id",user.id);
            throw rewardError;
          }
          rewardAwarded=true;
        }
      }

      // Weekly cleanup touches only expired sessions and old activity events.
      const weekAgo=new Date(Date.now()-7*86400000).toISOString();
      const {data:lease,error:leaseError}=await supabase.from("maintenance_state").update({last_run_at:nowIso})
        .eq("job_key","weekly_cleanup").lt("last_run_at",weekAgo).select("job_key");
      if(leaseError) throw leaseError;
      if(lease?.length){
        const {error:expiredSessionsError}=await supabase.from("player_sessions").delete().lt("expires_at",nowIso);
        if(expiredSessionsError) throw expiredSessionsError;
        const {error:oldEventsError}=await supabase.from("activity_events").delete()
          .lt("created_at",new Date(Date.now()-14*86400000).toISOString());
        if(oldEventsError) throw oldEventsError;
      }
      const cutoff=new Date(Date.now()-90000).toISOString();
      const {data:active,error:activeError}=await supabase.from("player_sessions").select("player_id")
        .gt("expires_at",nowIso).gt("last_seen_at",cutoff);
      if(activeError) throw activeError;
      return json({
        online:new Set((active||[]).map(x=>x.player_id)).size,
        total_play_seconds:Number(player.total_play_seconds)||0,
        monthly_play_seconds:Number(player.monthly_play_seconds)||0,
        monthly_mission_rewarded:!!player.monthly_mission_rewarded||rewardAwarded,
        monthly_mission_closed:Date.now()>=Date.UTC(2026,11,19,0,0,0),
        reward_awarded:rewardAwarded
      });
    }
    if(path==="players" && req.method==="GET"){
      const now=new Date().toISOString();
      const cutoff=new Date(Date.now()-90000).toISOString();
      const {data:allPlayers,error:playersError}=await supabase.from("players")
        .select("id,username,avatar_url,is_creator,optimized_mode")
        .order("username",{ascending:true}).limit(100);
      if(playersError) throw playersError;
      const {data:sessions,error:sessionsError}=await supabase.from("player_sessions")
        .select("player_id").gt("expires_at",now).gt("last_seen_at",cutoff);
      if(sessionsError) throw sessionsError;
      const onlineIds=new Set((sessions||[]).map((session:any)=>session.player_id));
      return json({players:(allPlayers||[]).map((p:any)=>({
        id:p.id,username:p.username,avatar_url:p.avatar_url,
        is_creator:!!p.is_creator,optimized_mode:!!p.optimized_mode,
        is_online:onlineIds.has(p.id)
      }))});
    }
    if(path==="feed" && req.method==="GET"){
      const cutoff=new Date(Date.now()-90000).toISOString();
      const {data:sessions,error:sessionsError}=await supabase.from("player_sessions").select("player_id,last_seen_at").gt("expires_at",new Date().toISOString()).gt("last_seen_at",cutoff).order("last_seen_at",{ascending:false}).limit(100);
      if(sessionsError) throw sessionsError;
      const ids=[...new Set((sessions||[]).map(x=>x.player_id))];
      const {data:players,error:playersError}=ids.length?await supabase.from("players").select("id,username,avatar_url,is_creator,optimized_mode").in("id",ids).limit(20):{data:[],error:null};
      if(playersError) throw playersError;
      const {data:events,error:eventsError}=await supabase.from("activity_events").select("id,username,avatar_url,item_name,item_image,case_title,item_value,rarity,created_at").eq("event_type","upgrade_visit").order("created_at",{ascending:false}).limit(12);
      if(eventsError) throw eventsError;
      const {data:recentDrops,error:recentDropsError}=await supabase.from("activity_events").select("id,player_id,username,avatar_url,item_name,item_image,item_value,case_title,rarity,created_at").in("event_type",["case_drop","upgrade_drop","legacy_drop"]).order("created_at",{ascending:false}).limit(30);
      if(recentDropsError) throw recentDropsError;
      const dropIds=[...new Set((recentDrops||[]).map(x=>x.player_id))];
      const {data:dropPlayers,error:dropPlayersError}=dropIds.length?await supabase.from("players").select("id,is_creator,optimized_mode").in("id",dropIds):{data:[],error:null};
      if(dropPlayersError) throw dropPlayersError;
      const dropMeta=new Map((dropPlayers||[]).map(x=>[x.id,x]));
      const {data:modeSetting,error:modeSettingError}=await supabase.from("game_settings").select("enabled").eq("setting_key","multi_item_upgrade_enabled").maybeSingle();
      if(modeSettingError) throw modeSettingError;
      const mapped=(recentDrops||[]).map(x=>{const p=dropMeta.get(x.player_id)||{};return {id:x.id,item_name:x.item_name,item_image:x.item_image,item_value:x.item_value,case_title:x.case_title,rarity:x.rarity,updated_at:x.created_at,username:x.username||"Игрок",avatar_url:x.avatar_url,is_creator:!!p.is_creator,optimized_mode:!!p.optimized_mode}});
      return json({players:players||[],online:ids.length,events:events||[],inventoryItems:mapped,multi_item_upgrade_enabled:modeSetting?.enabled===true});
    }
    if(path==="inventory" && req.method==="GET"){
      const {data,error}=await supabase.from("player_inventory_items").select("id,item_id,item_name,item_image,item_value,rarity,is_favorite,slot,updated_at").eq("player_id",user.id).order("slot");
      if(error) throw error;
      const {data:owner,error:ownerError}=await supabase.from("players").select("inventory_revision").eq("id",user.id).single();
      if(ownerError) throw ownerError;
      return json({items:data||[],revision:Number(owner.inventory_revision)||0});
    }
    if(path==="inventory" && req.method==="POST"){
      const items=Array.isArray(body.items)?body.items.slice(0,200):[];
      const revision=Number(body.revision);
      // Trading is disabled. Inventory writes must use the current optimistic revision;
      // never query the legacy player_trades table as a fallback.
      if(body.revision===undefined||body.revision===null||!Number.isSafeInteger(revision)||revision<0){
        return json({error:"Версия инвентаря не указана или некорректна. Обнови инвентарь и попробуй ещё раз."},409);
      }
      const {data:newRevision,error}=await supabase.rpc("replace_player_inventory",{p_player_id:user.id,p_expected_revision:revision,p_items:items});
      if(error) return json({error:error.message||"Не удалось сохранить инвентарь"},409);
      return json({ok:true,shown:items.length,revision:Number(newRevision)});
    }
    if(path==="trades" && req.method==="GET"){
      const nowIso=new Date().toISOString();
      const {data:expired,error:expiredError}=await supabase.from("player_trades")
        .update({status:"expired",updated_at:nowIso})
        .eq("status","pending").lte("expires_at",nowIso)
        .or(`creator_id.eq.${user.id},target_id.eq.${user.id}`)
        .select("id");
      if(expiredError)throw expiredError;
      if(expired?.length){
        const {error:unlockError}=await supabase.from("player_trade_item_locks").delete().in("trade_id",expired.map(x=>x.id));
        if(unlockError)throw unlockError;
      }
      const {data:initial,error:initialError}=await supabase.from("player_trades")
        .select("*").or(`creator_id.eq.${user.id},target_id.eq.${user.id}`)
        .order("created_at",{ascending:false}).limit(30);
      if(initialError)throw initialError;
      for(const trade of initial||[]){
        if(trade.status==="countdown"&&trade.countdown_ends_at&&Date.parse(trade.countdown_ends_at)<=Date.now()){
          const {error:finalizeError}=await supabase.rpc("finalize_player_trade_if_due",{p_trade_id:trade.id});
          if(finalizeError)throw finalizeError;
        }
      }
      const {data:trades,error:tradesError}=await supabase.from("player_trades")
        .select("*").or(`creator_id.eq.${user.id},target_id.eq.${user.id}`)
        .order("created_at",{ascending:false}).limit(30);
      if(tradesError)throw tradesError;
      const playerIds=[...new Set((trades||[]).flatMap(t=>[t.creator_id,t.target_id]))];
      const {data:profiles,error:profilesError}=playerIds.length
        ?await supabase.from("players").select("id,username").in("id",playerIds)
        :{data:[],error:null};
      if(profilesError)throw profilesError;
      const itemIds=[...new Set((trades||[]).flatMap(t=>[...(t.offered_item_ids||[]),...(t.requested_item_ids||[])]).map(String))];
      const {data:tradeItems,error:itemsError}=itemIds.length
        ?await supabase.from("player_inventory_items").select("id,item_id,item_name,item_image,item_value,rarity,player_id").in("id",itemIds)
        :{data:[],error:null};
      if(itemsError)throw itemsError;
      const profileMap=new Map((profiles||[]).map(p=>[p.id,p]));
      const itemMap=new Map((tradeItems||[]).map(item=>[String(item.id),item]));
      const result=(trades||[]).map(t=>({
        ...t,
        players:[profileMap.get(t.creator_id),profileMap.get(t.target_id)].filter(Boolean),
        items:[...new Set([...(t.offered_item_ids||[]),...(t.requested_item_ids||[])].map(String))]
          .map(id=>itemMap.get(id)).filter(Boolean)
      }));
      return json({trades:result});
    }
    if(path==="trades" && req.method==="POST"){
      const action=String(body.action||"");
      if(action==="create"){
        const targetId=String(body.target_id||"");
        const offered=Array.isArray(body.offered_item_ids)?body.offered_item_ids.map(Number):[];
        const requested=Array.isArray(body.requested_item_ids)?body.requested_item_ids.map(Number):[];
        if(!/^[0-9a-f-]{36}$/i.test(targetId))return json({error:"Некорректный игрок для обмена"},400);
        if(!offered.length||!requested.length||offered.some(x=>!Number.isSafeInteger(x)||x<=0)||requested.some(x=>!Number.isSafeInteger(x)||x<=0)){
          return json({error:"Выбери корректные предметы для обмена"},400);
        }
        const {data:trade,error}=await supabase.rpc("create_player_trade",{
          p_creator_id:user.id,p_target_id:targetId,
          p_offered_item_ids:offered,p_requested_item_ids:requested
        });
        if(error)return json({error:error.message||"Не удалось создать обмен"},409);
        return json({ok:true,trade},201);
      }
      const tradeId=String(body.trade_id||"");
      if(!/^[0-9a-f-]{36}$/i.test(tradeId))return json({error:"Некорректный номер обмена"},400);
      let result,error;
      if(action==="confirm"){
        ({data:result,error}=await supabase.rpc("confirm_player_trade",{p_trade_id:tradeId,p_player_id:user.id}));
      }else if(action==="cancel"){
        ({data:result,error}=await supabase.rpc("cancel_player_trade",{p_trade_id:tradeId,p_player_id:user.id}));
      }else{
        return json({error:"Неизвестное действие обмена"},400);
      }
      if(error)return json({error:error.message||"Не удалось обновить обмен"},409);
      return json({ok:true,trade:result});
    }
    if(path==="activity-view" && req.method==="POST"){
      if(user.share_upgrade_activity===false) return json({ok:true,skipped:true});
      const since=new Date(Date.now()-600000).toISOString();
      const {data:recent}=await supabase.from("activity_events").select("id").eq("player_id",user.id).eq("event_type","upgrade_visit").gt("created_at",since).limit(1);
      if(!recent?.length){const {error}=await supabase.from("activity_events").insert({player_id:user.id,username:user.username,avatar_url:user.avatar_url,item_name:"Перешёл в раздел «Апгрейдер»",event_type:"upgrade_visit"});if(error)throw error;}
      return json({ok:true},201);
    }
    if(path==="activity" && req.method==="POST"){
      const items=Array.isArray(body.items)?body.items.slice(0,100):[];
      if(!items.length)return json({error:"Нет предметов для публикации"},400);
      const eventType=body.event_type==="upgrade_drop"?"upgrade_drop":"case_drop";
      const valid=items.map((item:any)=>({item_id:Number(item?.item_id),case_title:String(item?.case_title||"").trim().slice(0,80)||null}))
        .filter((item:any)=>Number.isSafeInteger(item.item_id)&&item.item_id>=0);
      if(!valid.length)return json({error:"Нет корректного ID предмета"},400);
      const itemIds=[...new Set(valid.map((item:any)=>item.item_id))];
      const {data:ownedItems,error:ownedError}=await supabase.from("player_inventory_items")
        .select("item_id,item_name,item_image,item_value,rarity,updated_at")
        .eq("player_id",user.id).in("item_id",itemIds)
        .order("updated_at",{ascending:false}).limit(200);
      if(ownedError)throw ownedError;
      const ownedById=new Map<number,any>();
      for(const owned of ownedItems||[]){
        if(!ownedById.has(Number(owned.item_id)))ownedById.set(Number(owned.item_id),owned);
      }
      const candidates=valid.map((entry:any)=>({entry,owned:ownedById.get(entry.item_id)}))
        .filter((candidate:any)=>candidate.owned&&candidate.owned.item_name);
      if(!candidates.length)return json({error:"Предметы ещё не найдены в сохранённом инвентаре. Повтори публикацию после сохранения."},409);
      // One opening batch creates exactly one public event: the most valuable verified owned item.
      const top=candidates.sort((a:any,b:any)=>(Number(b.owned.item_value)||0)-(Number(a.owned.item_value)||0))[0];
      const {data:event,error:eventError}=await supabase.from("activity_events").insert({
        player_id:user.id,username:user.username,avatar_url:user.avatar_url,
        item_name:top.owned.item_name,item_image:top.owned.item_image,
        case_title:top.entry.case_title,item_value:Number(top.owned.item_value)||0,
        rarity:top.owned.rarity,event_type:eventType
      }).select("id").single();
      if(eventError)throw eventError;
      const token=req.headers.get("x-burmaldep-token")||"";
      const response=await fetch(Deno.env.get("SUPABASE_URL")!+"/functions/v1/best-drops",{
        method:"POST",
        headers:{"Content-Type":"application/json","apikey":Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,"Authorization":"Bearer "+Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,"x-burmaldep-token":token},
        body:JSON.stringify({item_id:top.entry.item_id,case_title:top.entry.case_title})
      });
      const result=await response.json().catch(()=>({error:"Не удалось прочитать ответ сервера лучших дропов"}));
      if(!response.ok)return json({error:result.error||"Не удалось сохранить лучший дроп"},response.status);
      return json({ok:true,published:1,suppressed:Math.max(0,candidates.length-1),event_id:event.id,updated:result.updated===true},201);
    }

    if(path==="admin-grant" && req.method==="POST"){
      if(!user.is_creator || String(user.username||"").trim().toLowerCase()!=="suba1488") return json({error:"Доступ к панели администратора запрещён"},403);
      const targetUsername=String(body.target_username||"").trim();
      if(!/^[a-zA-Z0-9_]{3,20}$/.test(targetUsername)) return json({error:"Укажи корректный ник игрока"},400);
      const {data:target,error:targetError}=await supabase.from("players").select("id,username,balance,inventory_revision").ilike("username",targetUsername).limit(1).maybeSingle();
      if(targetError) throw targetError;
      if(!target) return json({error:"Игрок не найден"},404);
      if(body.type==="balance"){
        const amount=Number(body.amount);
        if(!Number.isSafeInteger(amount)||amount<1||amount>1000000000) return json({error:"Количество БК должно быть от 1 до 1 000 000 000"},400);
        let balance;
        if(target.balance===null){const {data,error}=await supabase.rpc("initialize_player_balance",{p_player_id:target.id,p_balance:amount});if(error)throw error;const {data:updated,error:readError}=await supabase.from("players").select("balance").eq("id",target.id).single();if(readError)throw readError;balance=Number(updated.balance);}
        else{const {data,error}=await supabase.rpc("change_player_balance",{p_player_id:target.id,p_delta:amount});if(error)throw error;if(data===null||data===undefined)return json({error:"Не удалось обновить баланс"},409);balance=Number(data);}
        return json({ok:true,type:"balance",target:{id:target.id,username:target.username},balance});
      }
      if(body.type==="item"){
        const item=body.item||{},itemId=Number(item.item_id),quantity=Number(body.quantity),itemName=String(item.item_name||"").trim(),itemValue=Number(item.item_value);
        if(!Number.isSafeInteger(itemId)||itemId<0||itemId>100000||!itemName||itemName.length>120||!Number.isInteger(quantity)||quantity<1||quantity>100||!Number.isSafeInteger(itemValue)||itemValue<0||itemValue>2147483647) return json({error:"Некорректные данные предмета"},400);
        const {count,error:countError}=await supabase.from("player_inventory_items").select("id",{count:"exact",head:true}).eq("player_id",target.id);
        if(countError)throw countError;
        if((count||0)+quantity>200)return json({error:"В инвентаре не хватает места (максимум 200 предметов)"},409);
        const {data:last,error:lastError}=await supabase.from("player_inventory_items").select("slot").eq("player_id",target.id).order("slot",{ascending:false}).limit(1);
        if(lastError)throw lastError;
        const startSlot=(last?.[0]?.slot??-1)+1;
        const rows=Array.from({length:quantity},(_,index)=>({player_id:target.id,slot:startSlot+index,item_id:itemId,item_name:itemName,item_image:String(item.item_image||"").slice(0,2048)||null,item_value:itemValue,rarity:String(item.rarity||"Обычный").slice(0,32),is_favorite:false}));
        const {error:insertError}=await supabase.from("player_inventory_items").insert(rows);
        if(insertError)throw insertError;
        const {error:revisionError}=await supabase.from("players").update({inventory_revision:(Number(target.inventory_revision)||0)+1}).eq("id",target.id);
        if(revisionError)throw revisionError;
        return json({ok:true,type:"item",target:{id:target.id,username:target.username},granted:quantity,item_name:itemName});
      }
      return json({error:"Неизвестный тип выдачи"},400);
    }

    if(path==="delete-account" && req.method==="POST"){
      const password=String(body.password||"");
      if(!password||password.length>128)return json({error:"Введи пароль аккаунта для подтверждения."},400);
      const {data:stored,error:storedError}=await supabase.from("players").select("password_hash").eq("id",user.id).single();
      if(storedError)throw storedError;
      if(!stored||!(await checkPassword(password,stored.password_hash)))return json({error:"Пароль указан неверно. Аккаунт не удалён."},401);
      const {error:deleteError}=await supabase.from("players").delete().eq("id",user.id);
      if(deleteError)throw deleteError;
      return json({ok:true,deleted:true});
    }
    if(path==="password" && req.method==="POST"){
      const current=String(body.current_password||""),next=String(body.new_password||"");
      if(next.length<8||next.length>128)return json({error:"Новый пароль должен быть от 8 до 128 символов"},400);
      const {data:p}=await supabase.from("players").select("password_hash").eq("id",user.id).single();
      if(!p||!(await checkPassword(current,p.password_hash)))return json({error:"Старый пароль указан неверно"},401);
      const {error}=await supabase.from("players").update({password_hash:await makePassword(next)}).eq("id",user.id);if(error)throw error;
      return json({ok:true});
    }
    if(path==="username" && req.method==="POST"){
      const username=String(body.username||"").trim();
      if(!/^[a-zA-Z0-9_]{3,20}$/.test(username))return json({error:"Ник: 3–20 символов, латиница, цифры или _"},400);
      const {data:existing}=await supabase.from("players").select("id").ilike("username",username).neq("id",user.id).limit(1);
      if(existing?.length)return json({error:"Такой ник уже занят"},409);
      const {data,error}=await supabase.from("players").update({username}).eq("id",user.id).select("id,username,avatar_url").single();
      if(error?.code==="23505")return json({error:"Такой ник уже занят"},409);if(error)throw error;
      return json({user:data});
    }
    if(path==="avatar" && req.method==="POST"){
      const avatar=String(body.avatar||"");
      if(avatar&&(!/^data:image\/(png|jpeg|webp|gif);base64,/.test(avatar)||avatar.length>350000))return json({error:"Загрузи PNG, JPG, WEBP или GIF размером до 250 КБ"},400);
      const {error}=await supabase.from("players").update({avatar_url:avatar||null}).eq("id",user.id);if(error)throw error;
      return json({avatar_url:avatar||null});
    }
    return json({error:"Маршрут не найден"},404);
  } catch(error) {
    console.error("Burmaldep Supabase API:",error);
    return json({error:"Ошибка сервера новой базы данных."},500);
  }
});
