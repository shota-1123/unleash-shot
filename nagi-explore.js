/* NAGI cross-role discovery. Uses existing user id; no service-role keys or new login accounts. */
(()=>{'use strict';
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search);
const mode=params.get('from')==='management'?'management':'member';const demo=params.get('demo')==='1';
const cfg=window.NAGI_CONFIG||{};
let db=null,user=null,displayName='',services=[],events=[],chosenService=null,chosenEvent=null;
let slotsSeq=0,busy=false,registered=false,resumeOpened=false;
function canBook(){return !!user&&(mode==='management'||registered)}
function entryUrl(kind='login',e=null,s=null,m=null){const p=new URLSearchParams({entry:kind,tab:e?'events':s?'services':(document.querySelector('[data-tab][aria-pressed=true]')?.dataset.tab||'events')});if(e)p.set('event',e.id);if(s&&m){p.set('practitioner',s.id);p.set('menu',m.key)}return './member.html?'+p.toString()}
function requireMember(e=null,s=null,m=null){if(demo)return false;if(canBook())return true;location.href=entryUrl('login',e,s,m);return false}
const $s=$('status');
function report(t,error=false){$s.textContent=t;$s.classList.toggle('error',error)}
function text(tag,value,className){const n=document.createElement(tag);n.textContent=value??'';if(className)n.className=className;return n}
function clear(id){$(id).replaceChildren()}
function empty(id,message){clear(id);$(id).append(text('div',message,'empty'))}
function formatDate(v){if(!v)return '日時未設定';const d=new Date(v);return Number.isNaN(+d)?'日時未設定':d.toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'long',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit'})}
const yen=v=>Number.isFinite(Number(v))?'¥'+Number(v).toLocaleString('ja-JP'):'料金はお問い合わせ';
function validImage(s){if(typeof s!=='string'||!s.trim())return null;try{const u=new URL(s,location.href);return u.protocol==='https:'||u.protocol==='http:'?u.href:null}catch{return null}}
function tab(name){document.querySelectorAll('[data-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!==name));document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===name)));if(name==='history')void loadHistory();if(name==='events')void loadEvents();if(name==='services')void loadServices()}
for(const b of document.querySelectorAll('[data-tab]'))b.addEventListener('click',()=>tab(b.dataset.tab));
$('returnLink').href=mode==='management'?'./index.html':'./member.html';
$('returnLink').textContent=mode==='management'?'← 管理サイトへ戻る':'マイページ';
const demoEvents=[{id:'demo1',title:'NAGI 交流会（デモ）',description:'体験と交流を楽しむサンプルイベントです。実際の申込はできません。',starts_at:'2026-12-12T10:00:00+09:00',ends_at:'2026-12-12T12:00:00+09:00',venue_name:'サンプル会場',venue_address:'',price_yen:1000,capacity:20,host_name:'NAGI',plans:[]}];
const demoServices=[{id:'demo2',name:'サンプル施術者',menus:[{key:'demo3',name:'ウェルネスケア（デモ）',duration:60,price:5000}]}];
async function init(){
 if(demo){user=null;events=demoEvents;services=demoServices;renderServices();renderEvents();report('デモ画面：実際のデータ取得や申し込みは行いません。');tab(params.get('tab')==='events'?'events':'services');return}
 if(!cfg.supabaseUrl?.startsWith('https://')||!cfg.supabasePublishableKey||!window.supabase){report('Supabaseの接続設定がありません。',true);return}
 const authConfig={persistSession:true,autoRefreshToken:true,detectSessionInUrl:false};
 if(mode==='member')authConfig.storageKey='nagi-member-auth-v1';
 
 db=window.supabase.createClient(cfg.supabaseUrl,cfg.supabasePublishableKey,{auth:authConfig});
 const result=await db.auth.getUser();user=result.data?.user||null;
 if(user){displayName=user.user_metadata?.display_name||'';
  if(mode==='management'){
   const {data}=await db.from('profiles').select('display_name').eq('id',user.id).maybeSingle();displayName=data?.display_name||displayName;
  }else if(mode==='member'){
   const {data}=await db.rpc('nagi_member_home_v1');registered=data?.registered===true;displayName=data?.profile?.name||displayName;
  }
 }
 if(!displayName&&user?.email)displayName=user.email.split('@')[0];
 $('eventApplicant').value=displayName;
 if(mode!=='management'){ $('portalEntry').classList.toggle('hidden',registered); $('returnLink').textContent=registered?'マイページ':'ログイン'; $('returnLink').href='./member.html'; }else {$('portalBrandLink').classList.add('hidden');$('portalEntry').classList.add('hidden');}
 const desired=params.get('tab');tab(['events','history','services'].includes(desired)?desired:'events');
}
async function loadServices(){if(!db&& !demo)return; if(demo){renderServices();return}
 report('施術の公開情報を読み込み中…');
 const {data,error}=await db.rpc('nagi_explore_services_v1');
 if(error){empty('serviceList','施術一覧を表示できません。共通探索SQLの適用状況を確認してください。');report('施術情報の取得エラー：'+error.message,true);return}
 services=(Array.isArray(data)?data:[]).filter(x=>Array.isArray(x.menus)&&x.menus.length);
 renderServices();if(!resumeOpened&&params.get('practitioner')&&params.get('menu')){const s=services.find(x=>x.id===params.get('practitioner'));const m=s?.menus.find(x=>String(x.key)===params.get('menu'));if(s&&m){resumeOpened=true;openService(s,m)}}report(services.length?`公開中の施術者 ${services.length}名`:'会員向けに公開された施術がまだありません。');
}
function renderServices(){const term=$('serviceSearch').value.trim().toLocaleLowerCase();clear('serviceList');let n=0;
 for(const s of services){for(const m of s.menus||[]){if(term&&!(`${s.name||''} ${m.name||''}`.toLocaleLowerCase().includes(term)))continue;n++;
  const c=text('article','','card');c.append(text('span','施術メニュー','label'),text('h3',m.name),text('p','担当：'+(s.name||'施術者')));
  c.append(text('div',`${m.duration}分 · ${yen(m.price)}`,'meta'));
  const a=text('div','','actions'),btn=text('button','詳細・日時を選ぶ','primary');btn.type='button';btn.onclick=()=>openService(s,m);a.append(btn);c.append(a);$('serviceList').append(c);
 }}if(!n)empty('serviceList',term?'条件に合う施術がありません。':'まだ公開されている施術がありません。')}
$('serviceSearch').addEventListener('input',renderServices);
function localJstDate(d){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(d)}
function openService(s,m){++slotsSeq;chosenService={s,m};$('serviceTitle').textContent=m.name;
 $('serviceInfo').textContent=`担当：${s.name} ／ ${m.duration}分 ／ 参考料金 ${yen(m.price)}`;
 const date=new Date();$('serviceDay').min=localJstDate(date);date.setDate(date.getDate()+60);$('serviceDay').max=localJstDate(date);
 $('serviceLogin').classList.toggle('hidden',demo||canBook());$('serviceBookingForm').classList.toggle('hidden',!demo&&!canBook());$('serviceLogin').href=entryUrl('login',null,s,m);$('serviceDay').value='';$('serviceTime').replaceChildren(new Option('先に日付を選択',''));$('serviceApply').disabled=true;
 $('consumerSetup').classList.add('hidden');$('serviceHint').textContent=canBook()||demo?'日付を選ぶと、現在予約できる時間を確認します。':'予約日時は会員登録後に確認できます。';$('serviceDetail').classList.remove('hidden');$('serviceDetail').scrollIntoView({behavior:'smooth',block:'center'});
}
$('serviceDay').addEventListener('change',async()=>{
 const seq=++slotsSeq;const value=$('serviceDay').value;$('serviceApply').disabled=true;$('serviceTime').replaceChildren(new Option('読み込み中…',''));
 if(!chosenService||!value)return;
 if(demo){$('serviceHint').textContent='デモでは空き時間を取得しません。';return}
 if(!canBook()){$('serviceHint').textContent='空き時間の確認と予約にはログインが必要です。会員は会員サイトへ、施術者は管理サイトへログインしてください。';return}
 const {data,error}=await db.rpc('nagi_member_slots_v3',{p_practitioner_id:chosenService.s.id,p_menu_key:chosenService.m.key,p_day:value});
 if(seq!==slotsSeq)return;
 if(error){$('serviceTime').replaceChildren(new Option('取得できません',''));
  const missing=/会員登録|会員情報/.test(error.message||'');
  $('consumerSetup').classList.toggle('hidden',!missing);
  $('serviceHint').textContent=missing?'このログインの顧客プロフィールがまだありません。初回設定をすれば、別のログインを作らず予約できます。':'空き時間を取得できません：'+error.message;return}
 $('consumerSetup').classList.add('hidden');
 $('serviceTime').replaceChildren(new Option('時間を選択',''));
 for(const time of Array.isArray(data)?data:[])$('serviceTime').append(new Option(time,time));
 $('serviceHint').textContent=data?.length?'日時を選び、「予約を申し込む」を押してください。':'この日に予約できる時間はありません。';
});
$('serviceTime').addEventListener('change',()=>{$('serviceApply').disabled=!$('serviceTime').value||!canBook()||demo||busy});
$('consumerSetupButton').addEventListener('click',async()=>{
 if(!db||!canBook()||demo||busy)return;
 const name=displayName||user.email?.split('@')[0]||'';
 if(!name){report('表示名がないため初回設定できません。管理サイトでプロフィールの名前を登録してください。',true);return}
 if(!confirm('このログインIDに、お客様としてのプロフィールを作ります。\n別のログインは不要です。過去のカルテや別アカウントとは自動統合しません。\n初回設定を進めますか？'))return;
 busy=true;const btn=$('consumerSetupButton');btn.disabled=true;
 try{const {error}=await db.rpc('nagi_member_initialize_v1',{p_display_name:name});if(error)throw error;
  $('consumerSetup').classList.add('hidden');report('同じログインで施術予約を利用できるようになりました。');$('serviceDay').dispatchEvent(new Event('change'));
 }catch(err){report('会員機能の初回設定に失敗しました：'+(err.message||err),true)}
 finally{busy=false;btn.disabled=false}
});

$('serviceApply').addEventListener('click',async()=>{
 if(busy||!chosenService||!$('serviceDay').value||!$('serviceTime').value||!canBook()||demo)return;
 if(!confirm(`${chosenService.m.name}\n${$('serviceDay').value} ${$('serviceTime').value}\nこの内容で予約を申し込みますか？`))return;
 busy=true;$('serviceApply').disabled=true;
 try{
  const start=new Date(`${$('serviceDay').value}T${$('serviceTime').value}:00+09:00`).toISOString();
  const {data,error}=await db.rpc('nagi_member_create_booking_v2',{p_practitioner_id:chosenService.s.id,p_menu_key:chosenService.m.key,p_starts_at:start,p_request_id:crypto.randomUUID()});
  if(error)throw error;
  $('serviceHint').textContent=data?.status==='confirmed'?'予約が確定しました。':'予約申込を受け付けました。承認状況は履歴で確認してください。';
  $('serviceDetail').classList.add('hidden');report('施術の予約申込を受け付けました。'+(mode==='management'?'参加予定の時間は自分の受付にも自動反映されます。':''));
 }catch(err){$('serviceHint').textContent='予約できませんでした：'+(err.message||err)+'。顧客情報の紐づけや空き時間を確認してください。';report('施術予約エラー：'+(err.message||err),true)}
 finally{busy=false;$('serviceApply').disabled=!$('serviceTime').value}
});
async function loadEvents(){if(!db&&!demo)return;if(demo){renderEvents();return}
 report('公開イベントを読み込み中…');
 const {data,error}=await db.rpc('nagi_explore_events_v1');
 if(error){empty('eventList','イベント一覧を取得できません。共通探索SQLの適用状況を確認してください。');report('イベント情報の取得エラー：'+error.message,true);return}
 events=Array.isArray(data)?data:[];fillMonths();renderEvents();report(events.length?`開催予定のイベント ${events.length}件`:'開催予定の公開イベントはありません。');
 const wanted=params.get('event');if(wanted&&!resumeOpened){const found=events.find(e=>e.id===wanted);if(found){resumeOpened=true;openEvent(found)}}
}
function fillMonths(){const cur=$('eventMonth').value;$('eventMonth').replaceChildren(new Option('すべての月',''));
 const months=[...new Set(events.map(e=>e.starts_at?localJstDate(new Date(e.starts_at)).slice(0,7):''))].filter(Boolean).sort();for(const x of months)$('eventMonth').append(new Option(x.replace('-','年')+'月',x));$('eventMonth').value=months.includes(cur)?cur:''}
function renderEvents(){const term=$('eventSearch').value.trim().toLocaleLowerCase(),month=$('eventMonth').value;clear('eventList');let n=0;
 for(const e of events){if(month&&(!e.starts_at||localJstDate(new Date(e.starts_at)).slice(0,7)!==month))continue;if(term&&!`${e.title||''} ${e.description||''} ${e.venue_name||''} ${e.venue_address||''}`.toLocaleLowerCase().includes(term))continue;n++;
  const c=text('article','','card'),url=validImage(e.image_url);if(url){const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';img.className='card-image';c.append(img)}
  c.append(text('span','NAGI EXPERIENCE','label'),text('h3',e.title),text('div',formatDate(e.starts_at),'meta'));
  c.append(text('p',`${e.venue_name||'会場調整中'} ／ 主催：${e.host_name||'NAGI'}`));
  const plans=e.plans||[],minimum=plans.length?Math.min(...plans.map(x=>Number(x.price_yen)||0)):e.price_yen;c.append(text('div','参加料金 '+yen(minimum)+'〜'+(e.remaining==null?'':e.remaining===0?' ／ 満席':' ／ 残り'+e.remaining+'名'),'meta'));
  const actions=text('div','','actions'),btn=text('button','詳細・参加申込','primary');btn.onclick=()=>openEvent(e);actions.append(btn);c.append(actions);$('eventList').append(c);
 }if(!n)empty('eventList',term||month?'条件に合うイベントがありません。':'公開中のイベントはありません。')}
$('eventSearch').addEventListener('input',renderEvents);$('eventMonth').addEventListener('change',renderEvents);
let treatmentSequence=0;
async function loadEventTreatments(e){const seq=++treatmentSequence,area=$('eventTreatments');area.replaceChildren(text('p','出展メニューを読み込み中…','small'));if(demo){area.replaceChildren(text('p','デモ：イベント専用施術は実際には予約できません。','small'));return}
 try{const {data,error}=await db.rpc('nagi_event_treatment_catalog_v1',{p_event_id:e.id});if(seq!==treatmentSequence||chosenEvent?.id!==e.id)return;if(error)throw error;area.replaceChildren();if(!data?.length){area.append(text('p','このイベントの専用施術メニューはまだありません。','small'));return}
 for(const m of data){const card=text('div','','detail');card.append(text('h3',m.name),text('p',`${m.practitioner_name} ｜ ${m.duration}分 ｜ ${yen(m.price_yen)}`),text('p',m.fee_mode==='included'?'参加費込み（申込済みの参加費は重複請求しません）':'参加費別途（見積りで合算します）','small'));const pick=text('button','空き時間を確認','secondary');pick.type='button';const slots=text('div','','form');card.append(pick,slots);area.append(card);pick.onclick=async()=>{if(!requireMember(e))return;pick.disabled=true;slots.replaceChildren(text('p','空き時間を確認中…'));try{const {data:times,error}=await db.rpc('nagi_event_treatment_slots_v1',{p_menu_id:m.id});if(error)throw error;slots.replaceChildren();if(!times?.length){slots.append(text('p','予約できる時間がありません。'));return}const sel=document.createElement('select');sel.setAttribute('aria-label','施術開始時間');sel.append(new Option('開始時間を選択',''));for(const t of times)sel.append(new Option(formatDate(t),t));const nm=document.createElement('input');nm.value=displayName;nm.maxLength=120;nm.placeholder='お名前';nm.setAttribute('aria-label','お名前');const book=text('button','イベント施術を申し込む','primary');book.type='button';const planSelect=document.createElement('select');planSelect.setAttribute('aria-label','入場プラン');planSelect.append(new Option('申込済み・プランなし',''));for(const p of e.plans||[])if(p.accepting)planSelect.append(new Option(p.title+' ｜ '+yen(p.price_yen),p.id));slots.append(sel,nm,planSelect,book);book.onclick=async()=>{if(busy||!sel.value||!nm.value.trim())return;busy=true;book.disabled=true;try{const plan=planSelect.value||null;const {data:q,error:qe}=await db.rpc('nagi_event_treatment_quote_v1',{p_menu:m.id,p_plan:plan});if(qe)throw qe;if(!confirm(`${m.name} / ${formatDate(sel.value)}\n施術分 ${yen(q.service_yen)} / 新たな参加費 ${yen(q.admission_yen)}\n今回の合計 ${yen(q.gross_yen)}\n${q.owns_seat?'入場枠も確保します':'申込済みの入場枠を使用します'}。申し込みますか？`)){book.disabled=false;return}const {error}=await db.rpc('nagi_event_treatment_create_v2',{p_menu:m.id,p_start:sel.value,p_name:nm.value.trim(),p_plan:plan,p_guest:false,p_phone:null,p_email:null,p_expected:q.gross_yen,p_expected_admission:q.admission_yen});if(error)throw error;report('イベント施術を申し込みました。承認状況は履歴で確認してください。');$('eventDetail').classList.add('hidden');tab('history')}catch(err){slots.append(text('p','予約できません：'+err.message,'small'));book.disabled=false}finally{busy=false}}}catch(err){slots.replaceChildren(text('p','空き時間を取得できません：'+err.message,'small'))}finally{pick.disabled=false}}}
 }catch(err){if(seq===treatmentSequence)area.replaceChildren(text('p','専用施術を取得できません。新しいSQLの適用状況を確認してください：'+err.message,'small'))}}
async function loadEventTreatmentHistory(){const area=$('eventTreatmentHistory');if(!db||!user){area.textContent='ログインすると表示できます。';return}try{const {data,error}=await db.rpc('nagi_event_treatment_my_v1');if(error)throw error;area.replaceChildren();if(!data?.length){area.textContent='イベント専用施術の申込はまだありません。';return}for(const b of data){const row=text('div','','detail');row.append(text('h3',b.title+' ｜ '+b.menu_name),text('p',formatDate(b.starts_at)+' ｜ '+b.practitioner_name+' ｜ '+yen(b.price_yen)),text('p',({pending:'承認待ち',confirmed:'確定',cancelled:'取消済み',completed:'施術完了'})[b.status]||b.status));if(['pending','confirmed'].includes(b.status)&&new Date(b.starts_at)>new Date()){const cancel=text('button','取消','secondary');cancel.type='button';cancel.onclick=async()=>{if(!confirm('イベント施術予約を取り消しますか？返金は主催者へお問い合わせください。'))return;cancel.disabled=true;try{const {error}=await db.rpc('nagi_event_treatment_review_v1',{p_id:b.id,p_status:'cancelled'});if(error)throw error;await loadEventTreatmentHistory()}catch(e){report('取消できません：'+e.message,true);cancel.disabled=false}};row.append(cancel)}area.append(row)}}catch(e){area.textContent='イベント施術履歴を取得できません：'+e.message}}
function openEvent(e){chosenEvent=e;$('eventLogin').classList.toggle('hidden',demo||canBook());$('eventLogin').href=entryUrl('login',e);$('eventBookingForm').classList.toggle('hidden',!demo&&!canBook());$('eventTitle').textContent=e.title;$('eventDescription').textContent=e.description||'詳細は主催者へお問い合わせください。';
 const lines=[formatDate(e.starts_at),e.venue_name||'会場未定',e.venue_address||'',`主催：${e.host_name||'NAGI'}`];$('eventInfo').replaceChildren();for(const line of lines)if(line)$('eventInfo').append(text('div',line));
 const pin=e.venue_lat!=null&&e.venue_lng!=null&&Number.isFinite(Number(e.venue_lat))&&Number.isFinite(Number(e.venue_lng))&&Math.abs(Number(e.venue_lat))<=90&&Math.abs(Number(e.venue_lng))<=180;const mapQuery=pin?`${e.venue_lat},${e.venue_lng}`:e.venue_address;if(mapQuery){const link=text('a','会場の地図を開く');link.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(mapQuery);link.target='_blank';link.rel='noopener noreferrer';$('eventInfo').append(link)}
 $('eventApply').disabled=busy||!e.starts_at||new Date(e.starts_at)<=new Date();const active=(e.plans||[]);$('eventPlanPreview').replaceChildren();for(const p of active){$('eventPlanPreview').append(text('p',p.title+' ｜ '+yen(p.price_yen)+(p.remaining===0?'（満席）':p.accepting?'':'（受付期間外）')))}if(!active.length)$('eventPlanPreview').append(text('p','一般参加 ｜ '+yen(e.price_yen)));$('eventPlan').replaceChildren();if(active.length){$('eventPlan').append(new Option('プランを選択してください',''));
 for(const p of active)$('eventPlan').append(new Option(`${p.title} ｜ ${yen(p.price_yen)}${p.booking_type==='treatment'?'（施術専用）':p.remaining===0?'（満席）':p.accepting?'':'（受付期間外）'}`,p.id));
 }else $('eventPlan').append(new Option('一般参加 ｜ '+yen(e.price_yen),'base'));
 $('eventCount').replaceChildren();for(let i=1;i<=10;i++)$('eventCount').append(new Option(i+'名',String(i)));
 void loadEventTreatments(e);$('eventDetail').classList.remove('hidden');$('eventDetail').scrollIntoView({behavior:'smooth',block:'center'});
}
$('closeEvent').onclick=()=>{$('eventDetail').classList.add('hidden');chosenEvent=null};
$('eventApply').onclick=async()=>{
 if(demo){report('これはデモです。実際の申込はできません。');return}
 if(!requireMember(chosenEvent))return;
 if(!chosenEvent||busy||!chosenEvent.starts_at||new Date(chosenEvent.starts_at)<=new Date()){report('一般参加の受付は終了しました。',true);return;}
 const id=$('eventPlan').value,plan=(chosenEvent.plans||[]).find(x=>x.id===id);
 if((chosenEvent.plans||[]).length&&!plan){report('参加プランを選択してください。',true);return}
 if(plan?.booking_type==='treatment'){report('施術付きプランは下のイベント専用施術から予約してください。',true);return}if(chosenEvent.remaining===0||plan?.remaining===0){report('定員に達しています。',true);return}if(plan&&!plan.accepting){report('このプランは受付期間外です。',true);return}
 const name=$('eventApplicant').value.trim(),count=Number($('eventCount').value);if(!name){report('申込者名を入力してください。',true);return}
 if(!confirm(`${chosenEvent.title}\n${plan?.title||'一般参加'}・${count}名\nこの内容で申し込みますか？`))return;
 busy=true;$('eventApply').disabled=true;
 try{const {error}=await db.rpc('nagi_explore_apply_event_v1',{p_event_id:chosenEvent.id,p_plan_id:plan?.id||null,p_applicant_name:name,p_attendee_count:count});if(error)throw error;
  $('eventDetail').classList.add('hidden');report('イベントへの申し込みを受け付けました。現在は確認中です。'+(mode==='management'?'参加時間は自分の施術受付にも自動反映されます。':'')+'参加履歴で状況を確認できます。');tab('history');
 }catch(err){report('イベント申込エラー：'+(err.message||err),true)}finally{busy=false;$('eventApply').disabled=!chosenEvent?.starts_at||new Date(chosenEvent.starts_at)<=new Date()}
};
async function loadHistory(){void loadEventTreatmentHistory();if(!db){if(demo){empty('eventHistory','デモ画面では申込履歴は表示されません。');empty('bookingHistory','デモ画面では予約履歴は表示されません。')}return}
 if(!user){empty('eventHistory','ログイン後に参加履歴を確認できます。');empty('bookingHistory','ログイン後に予約履歴を確認できます。');return}
 const [{data:ev,error:eventError},{data:book,error:bookingError}]=await Promise.all([db.rpc('nagi_explore_my_events_v1'),db.rpc('nagi_member_home_v1')]);
 if(eventError){empty('eventHistory','参加履歴を取得できません。SQLの設定状況を確認してください。');report('イベント履歴エラー：'+eventError.message,true)}
 else{clear('eventHistory');if(!Array.isArray(ev)||!ev.length)empty('eventHistory','参加申し込みはまだありません。');
  else for(const item of ev){const row=text('div','','history-item');row.append(text('strong',item.title),text('small',`${formatDate(item.starts_at)} ／ ${item.plan_title||'一般参加'} ／ ${item.attendee_count}名`));const status=({pending:'確認中',confirmed:'参加確定',cancelled:'キャンセル済み'})[item.status]||item.status;row.append(text('span',status,'badge'));
   if(item.status!=='cancelled'&&new Date(item.starts_at).getTime()>Date.now()){
    const b=text('button','申込をキャンセル','secondary');b.type='button';b.style.marginLeft='12px';b.onclick=()=>cancelEvent(item,b);row.append(b)
   }$('eventHistory').append(row)}}
 if(bookingError){empty('bookingHistory',/会員登録/.test(bookingError.message)?'施術予約を利用するには、このログインの顧客情報を管理者に紐づけてもらってください。':'施術予約履歴を取得できません：'+bookingError.message)}
 else{
  const rows=Array.isArray(book?.upcoming)?book.upcoming:[];
  clear('bookingHistory');if(!rows.length)empty('bookingHistory','今後の施術予約はありません。');
  for(const r of rows){
   const el=text('div','','history-item');el.append(text('strong',r.service||'施術'),text('small',formatDate(r.starts_at)));
   const label=({pending:'確認中',confirmed:'予約確定'})[r.status]||r.status||'予約';el.append(text('span',label,'badge'));
   if(r.id&&['pending','confirmed'].includes(r.status)&&new Date(r.starts_at).getTime()>Date.now()){
    const b=text('button','施術予約をキャンセル','secondary');b.type='button';b.style.marginLeft='12px';b.onclick=()=>cancelService(r,b);el.append(b);
   }
   $('bookingHistory').append(el)
  }
  const {data:cancelled,error:cancelError}=await db.rpc('nagi_member_cancelled_bookings_v1');
  if(!cancelError && Array.isArray(cancelled) && cancelled.length){
    const heading=text('h3','キャンセル済みの施術予約');$('bookingHistory').append(heading);
    for(const r of cancelled.slice(0,15)){
      const el=text('div','','history-item');el.append(text('strong',r.service||'施術'),text('small',formatDate(r.starts_at)),text('span','キャンセル済み','badge'));
      $('bookingHistory').append(el);
    }
  }
 }
}
async function cancelService(item,btn){
 if(demo||!db||!user)return;
 if(!confirm(`「${item.service||'施術'}」 ${formatDate(item.starts_at)} の予約をキャンセルしますか？\n返金は自動処理されません。`))return;
 btn.disabled=true;
 try{
  const {data,error}=await db.rpc('nagi_member_cancel_booking_v1',{p_booking_id:item.id});
  if(error)throw error;
  if(!data?.cancelled)throw Error('キャンセル結果を確認できませんでした');
  report('施術予約をキャンセルしました。本人の受付枠も、ほかに予定がなければ自動で戻ります。');
  await loadHistory();
 }catch(err){report('施術予約をキャンセルできません：'+(err.message||err),true);btn.disabled=false}
}
async function cancelEvent(item,btn){if(demo||!db||!user)return;if(!confirm(`「${item.title}」の参加申し込みをキャンセルしますか？\n返金は自動処理されません。`))return;
 btn.disabled=true;try{const {error}=await db.rpc('nagi_explore_cancel_event_v1',{p_entry_id:item.id});if(error)throw error;report('イベント参加をキャンセルしました。返金などが必要な場合は運営へお問い合わせください。');await loadHistory()}catch(err){report('キャンセルできませんでした：'+(err.message||err),true);btn.disabled=false}}
$('refreshHistory').onclick=loadHistory;
init().catch(err=>report('画面を開けませんでした：'+(err.message||err),true));
})();
