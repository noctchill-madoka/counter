'use strict';
const $ = id => document.getElementById(id);
const MAX_NAME = 80;
const KEY = 'counter-pwa:v1:' + new URL('.', location.href).pathname;
const STATUSES = ['☆','◎','〇','△','×'];
// 端末の文字フォントに依存しない、同じ24×24・2px線幅の記号。
const STATUS_SHAPES = {
  '☆': [['path',{d:'M12 2.8 14.85 8.6 21.25 9.53 16.62 14.04 17.72 20.42 12 17.4 6.28 20.42 7.38 14.04 2.75 9.53 9.15 8.6Z'}]],
  '◎': [['circle',{cx:12,cy:12,r:9}],['circle',{cx:12,cy:12,r:4.5}]],
  '〇': [['circle',{cx:12,cy:12,r:9}]],
  '△': [['path',{d:'M12 3 21 20H3Z'}]],
  '×': [['path',{d:'M5.6 5.6 18.4 18.4M18.4 5.6 5.6 18.4'}]]
};
function statusIcon(symbol) {
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))
    svg.setAttribute(key,value);
  for(const [tag,attrs] of STATUS_SHAPES[symbol]||STATUS_SHAPES['〇']) {
    const shape=document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attrs))shape.setAttribute(key,String(value));
    svg.append(shape);
  }
  return svg;
}

const initial = () => ({version:2,active:1,items:[{id:1,name:'カウンター',history:[]}],theme:'auto',resume:true});
let state = initial();
let storageBroken = false;
let menuOpen = false;
let dialogAction = null;
let dialogReturn = null;
const validTime = t => typeof t === 'number' && Number.isFinite(new Date(t).getTime());

// バックアップは検証してから復元する（HTMLとして描画しない）。
function normalize(raw) {
  if (!raw || ![1,2].includes(raw.version) || !Array.isArray(raw.items) || !raw.items.length) throw Error('未対応のバックアップ形式です。');
  const ids = new Set();
  const items = raw.items.map(item => {
    if (!item || !Number.isSafeInteger(item.id) || item.id < 1 || ids.has(item.id) ||
        typeof item.name !== 'string' || !item.name.trim() || item.name.length > MAX_NAME ||
        !Array.isArray(item.history)) throw Error('カウンターのデータが不正です。');
    ids.add(item.id);
    const recordIds = new Set();
    const history = item.history.map((record,index) => {
      // 旧バージョンの数値タイムスタンプを既存の順番のまま移行。
      if (raw.version===1 && validTime(record))
        return {id:'legacy-'+item.id+'-'+index,time:record,status:'〇',memo:''};
      if (!record || typeof record.id!=='string' || !record.id || recordIds.has(record.id) ||
          !validTime(record.time) || !STATUSES.includes(record.status) || typeof record.memo!=='string')
        throw Error('記録のデータが不正です。');
      recordIds.add(record.id);
      return {id:record.id,time:record.time,status:record.status,memo:record.memo};
    });
    if (new Set(history.map(r=>r.id)).size!==history.length) throw Error('記録IDが重複しています。');
    return {id:item.id,name:item.name.trim(),history};
  });
  if (!ids.has(raw.active)) throw Error('デフォルトのカウンターが不正です。');
  return {version:2,items,active:raw.active,theme:['auto','light','dark'].includes(raw.theme)?raw.theme:'auto',resume:typeof raw.resume==='boolean'?raw.resume:true};
}
function status(message) {
  $('status').textContent = message;
  $('menu-status').textContent = message;
}
try {
  const stored = localStorage.getItem(KEY);
  if (stored !== null) state = normalize(JSON.parse(stored));
} catch (error) {
  storageBroken = true;
  status('保存データを読み込めません。バックアップから復元してください。');
}

function current(s = state) { return s.items.find(item => item.id === s.active); }
function commit(change, {restore=false,top=false}={}) {
  if (storageBroken && !restore) {
    status('保存領域に問題があります。バックアップから復元してください。');
    return false;
  }
  try {
    const next = JSON.parse(JSON.stringify(state));
    const updated = change(next) || next;
    localStorage.setItem(KEY, JSON.stringify(updated));
    state = updated;
    storageBroken = false;
    status('');
    render(top);
    return true;
  } catch (error) {
    status('保存できませんでした。空き容量やブラウザの保存設定を確認してください。');
    return false;
  }
}
function make(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
const pad = num => String(num).padStart(2,'0');
function format(t) {
  const d = new Date(t);
  return d.getFullYear()+'/'+pad(d.getMonth()+1)+'/'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes());
}
const media = matchMedia('(prefers-color-scheme: dark)');
function renderTheme() {
  document.documentElement.dataset.theme = state.theme;
  const dark = state.theme === 'dark' || (state.theme === 'auto' && media.matches);
  $('theme').textContent = dark ? '☀' : '☾';
  $('theme').setAttribute('aria-label', dark ? 'ライトモードに切り替え' : 'ダークモードに切り替え');
  document.querySelector('meta[name=theme-color]').content = dark ? '#141416' : '#f5f5f7';
  $('theme-select').value = state.theme;
}
media.addEventListener('change',renderTheme);

function render(top=false) {
  const c = current();
  $('title').textContent = c.name;
  $('count').textContent = c.history.length.toLocaleString('ja-JP');
  $('total').textContent = '全'+c.history.length.toLocaleString('ja-JP')+'件';
  $('default').textContent = '次回起動時の記録対象：'+c.name;
  $('hint').hidden = c.history.length <= 5;
  const history = $('history');
  const scroll = history.scrollTop;
  const fragment = document.createDocumentFragment();
  for(let i=c.history.length-1;i>=0;i--) {
    const row=make('li',undefined,'entry');
    const record=c.history[i];
    const number=make('button',(i+1)+'回目','record-number'+(record.memo?' has-memo':''));
    number.type='button';
    number.setAttribute('aria-label',(i+1)+'回目のメモ'+(record.memo?'（保存済み）':''));
    if(record.memo){
      const mark=make('span','✎','memo-mark');mark.setAttribute('aria-hidden','true');number.append(mark);
    }
    number.onclick=()=>showDialog({
      title:(i+1)+'回目のメモ',message:format(record.time),memo:record.memo,ok:'メモを保存',
      action:()=>commit(s=>{findRecord(s,c.id,record.id).memo=$('dialog-memo').value;})
    });
    const rating=make('button',undefined,'record-status');
    rating.append(statusIcon(record.status));
    rating.type='button';
    rating.setAttribute('aria-label',(i+1)+'回目のステータス：'+record.status);
    rating.onclick=()=>showDialog({
      title:'ステータスを変更',message:(i+1)+'回目　'+format(record.time),rating:record.status,
      action:value=>commit(s=>{findRecord(s,c.id,record.id).status=value;})
    });
    const time=make('time',format(record.time));
    time.dateTime=new Date(record.time).toISOString();
    const timeButton=make('button',undefined,'record-time');
    timeButton.type='button';
    timeButton.append(time);
    timeButton.setAttribute('aria-label',(i+1)+'回目の日時を編集：'+format(record.time));
    timeButton.onclick=()=>showDialog({
      title:'日時を変更',message:(i+1)+'回目',timestamp:record.time,ok:'日時を保存',
      action:()=>commitEditedTime(c.id,record.id,record.time)
    });
    const del=make('button','×','record-delete');
    del.type='button';
    del.setAttribute('aria-label',(i+1)+'回目の記録を削除');
    del.addEventListener('click',()=>showDialog({
      title:'記録を削除',
      message:(i+1)+'回目の記録（'+format(record.time)+'）を削除しますか？',
      ok:'削除',action:()=>commit(s=>{
        const target=s.items.find(x=>x.id===c.id);
        const index=target?.history.findIndex(r=>r.id===record.id);
        if(index>=0) target.history.splice(index,1);
      })
    }));
    row.append(number,rating,timeButton,del);
    fragment.append(row);
  }
  if(!c.history.length) fragment.append(make('li','まだ記録がありません','empty'));
  history.replaceChildren(fragment);
  history.scrollTop=top?0:scroll;
  const choices=$('choices');
  choices.replaceChildren();
  for(const item of state.items) {
    const b=make('button',undefined,'choice'+(item.id===state.active?' selected':''));
    b.type='button';
    const label=make('span',item.name);
    if(item.id===state.active) {
      b.setAttribute('aria-current','true');
      label.append(make('span','現在のデフォルト','sub'));
    }
    b.append(label,make('span',item.history.length.toLocaleString('ja-JP')+' 回'));
    b.onclick=()=>{if(commit(s=>{s.active=item.id},{top:true})) toggleMenu(false)};
    choices.append(b);
  }
  $('remove').disabled=state.items.length===1;
  $('resume').checked=state.resume;
  renderTheme();
}
function findRecord(s,counterId,recordId) {
  const record=s.items.find(x=>x.id===counterId)?.history.find(r=>r.id===recordId);
  if(!record) throw Error('記録が見つかりません。');
  return record;
}
function add() {
  return commit(s=>{
    const time=Date.now();
    const id=globalThis.crypto?.randomUUID?.() || time+'-'+Math.random().toString(36).slice(2);
    current(s).history.push({id,time,status:'〇',memo:''});
  },{top:true});
}
function toggleMenu(open) {
  menuOpen=open;
  $('drawer').classList.toggle('open',open);
  $('drawer').inert=!open;
  $('drawer').setAttribute('aria-hidden',String(!open));
  $('main').inert=open;
  $('open').setAttribute('aria-expanded',String(open));
  document.body.classList.toggle('menu-open',open);
  if(open) { $('drawer').scrollTop=0; $('close').focus({preventScroll:true}); }
  else $('open').focus({preventScroll:true});
}
$('open').onclick=()=>toggleMenu(true);
$('close').onclick=()=>toggleMenu(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menuOpen&&!$('dialog').open)toggleMenu(false)});
$('add').onclick=add;
$('theme').onclick=()=>commit(s=>{s.theme=(s.theme==='dark'||(s.theme==='auto'&&media.matches))?'light':'dark'});
$('theme-select').onchange=e=>commit(s=>{s.theme=e.target.value});
$('resume').onchange=e=>commit(s=>{s.resume=e.target.checked});
$('create-form').onsubmit=e=>{
  e.preventDefault();
  const name=$('new-name').value.trim();
  if(!name)return;
  if(commit(s=>{
    let id=1; const used=new Set(s.items.map(x=>x.id)); while(used.has(id)) id++;
    s.items.push({id,name,history:[]});s.active=id;
  },{top:true})){
    $('new-name').value='';
    toggleMenu(false);
  }
};

// 日時は端末のローカル時刻で編集。記録ID・回数順・評価・メモは変更しない。
const timeLabels=['年','月','日','時','分'];
const wheelRow=36;
let timeDraft=[],timeMode='wheel';
const dateParts=d=>[d.getFullYear(),d.getMonth()+1,d.getDate(),d.getHours(),d.getMinutes()];
function daysInMonth(year,month){
  const d=new Date(0);
  d.setFullYear(year,month,0);
  return d.getDate();
}
function selectedDate(){
  const [year,month,day,hour,minute]=timeDraft;
  const d=new Date(0);
  d.setFullYear(year,month-1,day);
  d.setHours(hour,minute,0,0);
  return d;
}
function refreshTimeEditor(){
  const d=selectedDate();
  const valid=validTime(d.getTime())&&dateParts(d).every((value,i)=>value===timeDraft[i]);
  $('time-preview').textContent=valid?format(d.getTime()):'有効な日時を選択してください';
  $('ok').disabled=!valid;
  return valid;
}
function syncDirectInputs(){
  const [year,month,day,hour,minute]=timeDraft;
  $('time-date').value=String(year).padStart(4,'0')+'-'+pad(month)+'-'+pad(day);
  $('time-clock').value=pad(hour)+':'+pad(minute);
}
function readDirectInputs(){
  const date=$('time-date'), clock=$('time-clock');
  if(!date.value||!clock.value||!date.validity.valid||!clock.validity.valid){
    $('time-preview').textContent='日付と時刻を入力してください';
    $('ok').disabled=true;
    return false;
  }
  timeDraft=[...date.value.split('-').map(Number),...clock.value.split(':').map(Number).slice(0,2)];
  return refreshTimeEditor();
}
function wheelLimits(i){
  const year=timeDraft[0];
  return [[year<1900||year>2100?year-50:1900,year<1900||year>2100?year+50:2100],[1,12],[1,daysInMonth(timeDraft[0],timeDraft[1])],[0,23],[0,59]][i];
}
function buildTimeWheel(i){
  const [min,max]=wheelLimits(i);
  const column=make('div',undefined,'time-wheel-column');
  const label=make('div',timeLabels[i],'time-wheel-label');
  const frame=make('div',undefined,'time-wheel-frame');
  const marker=make('div',undefined,'time-wheel-marker');marker.setAttribute('aria-hidden','true');
  const wheel=make('div',undefined,'time-wheel');
  wheel.tabIndex=0;wheel.setAttribute('role','spinbutton');wheel.setAttribute('aria-label',timeLabels[i]);
  wheel.setAttribute('aria-valuemin',min);wheel.setAttribute('aria-valuemax',max);
  wheel.setAttribute('aria-valuenow',timeDraft[i]);wheel.dataset.index=i;
  for(let n=min;n<=max;n++){
    const item=make('div',i>=3?pad(n):String(n),'time-wheel-item');
    item.setAttribute('aria-hidden','true');
    item.classList.toggle('selected',n===timeDraft[i]);
    item.onclick=()=>{wheel.scrollTop=(n-min)*wheelRow;update(n)};
    wheel.append(item);
  }
  function update(n){
    if(!wheel.isConnected||timeMode!=='wheel'||!$('dialog').open)return;
    n=Math.max(min,Math.min(max,n));
    const previous=timeDraft[i];
    if(previous===n)return;
    timeDraft[i]=n;
    wheel.children[previous-min]?.classList.remove('selected');
    wheel.children[n-min]?.classList.add('selected');
    wheel.setAttribute('aria-valuenow',n);
    if(i<2){
      const maxDay=daysInMonth(timeDraft[0],timeDraft[1]);
      timeDraft[2]=Math.min(timeDraft[2],maxDay);
      const old=$('time-fields').children[2];
      if(old&&Number(old.querySelector('.time-wheel').getAttribute('aria-valuemax'))!==maxDay){
        const next=buildTimeWheel(2);
        old.replaceWith(next);
        positionWheel(next,2);
      }
    }
    refreshTimeEditor();
  }
  wheel.addEventListener('scroll',()=>{
    if(wheel.clientHeight)update(Math.round(wheel.scrollTop/wheelRow)+min);
  },{passive:true});
  wheel.onkeydown=e=>{
    let n=timeDraft[i];
    if(e.key==='ArrowUp'||e.key==='ArrowDown')n+=e.key==='ArrowUp'?-1:1;
    else if(e.key==='Home')n=min;
    else if(e.key==='End')n=max;
    else return;
    e.preventDefault();n=Math.max(min,Math.min(max,n));
    wheel.scrollTop=(n-min)*wheelRow;update(n);
  };
  frame.append(marker,wheel);column.append(label,frame);return column;
}
function positionWheel(column,i){
  const wheel=column.querySelector('.time-wheel');
  wheel.scrollTop=(timeDraft[i]-Number(wheel.getAttribute('aria-valuemin')))*wheelRow;
}
function renderTimeWheels(){
  const fields=$('time-fields');
  fields.replaceChildren(...timeLabels.map((_,i)=>buildTimeWheel(i)));
  Array.from(fields.children).forEach(positionWheel);
}
function setTimeMode(mode){
  timeMode=mode;
  $('time-wheel-mode').setAttribute('aria-pressed',String(mode==='wheel'));
  $('time-direct-mode').setAttribute('aria-pressed',String(mode==='direct'));
  $('time-wheel-view').hidden=mode!=='wheel';
  $('time-direct-view').hidden=mode!=='direct';
  if(mode==='wheel')renderTimeWheels();
  else syncDirectInputs();
  refreshTimeEditor();
}
function initTimeEditor(timestamp){
  timeDraft=dateParts(new Date(timestamp));
  setTimeMode('wheel');
}
$('time-wheel-mode').onclick=()=>setTimeMode('wheel');
$('time-direct-mode').onclick=()=>setTimeMode('direct');
$('time-date').oninput=readDirectInputs;
$('time-clock').oninput=readDirectInputs;
$('time-date').onchange=readDirectInputs;
$('time-clock').onchange=readDirectInputs;
for(const [id,offset] of [['time-today',0],['time-yesterday',1],['time-before',2]]){
  $(id).onclick=()=>{
    const now=new Date();
    // 24時間の引き算ではなく、端末の暦の日付で移動する。
    const date=new Date(now.getFullYear(),now.getMonth(),now.getDate()-offset);
    timeDraft.splice(0,3,...dateParts(date).slice(0,3));
    setTimeMode(timeMode);
  };
}
function commitEditedTime(counterId,recordId,original){
  if(timeMode==='direct'&&!readDirectInputs())throw Error('有効な日時を選択してください。');
  if(!refreshTimeEditor())throw Error('有効な日時を選択してください。');
  const d=selectedDate();
  // 同じ分を保存した場合は元の秒・ミリ秒も保持する。
  const time=format(d.getTime())===format(original)?original:d.getTime();
  return commit(s=>{findRecord(s,counterId,recordId).time=time});
}

function showDialog({title,message='',value,json=false,memo,rating,timestamp,ok='保存',action}) {
  dialogReturn=document.activeElement;
  $('dialog').classList.toggle('memo-sheet',memo!==undefined);
  $('dialog').classList.toggle('rating-dialog',rating!==undefined);
  $('dialog').classList.toggle('time-dialog',timestamp!==undefined);
  $('time-editor').hidden=timestamp===undefined;
  $('ok').disabled=false;
  $('dialog-memo').hidden=memo===undefined;
  $('dialog-memo').value=memo??'';
  $('rating-options').hidden=rating===undefined;
  $('rating-options').replaceChildren();
  $('ok').hidden=rating!==undefined;
  if(rating!==undefined) {
    for(const symbol of STATUSES) {
      const button=make('button',undefined,'rating-option');
      button.append(statusIcon(symbol));
      button.type='button';
      button.setAttribute('aria-label',symbol);
      button.setAttribute('aria-pressed',String(symbol===rating));
      button.onclick=()=>{
        if(action(symbol)) $('dialog').close();
        else $('dialog-error').textContent='保存できませんでした。';
      };
      $('rating-options').append(button);
    }
  }
  $('dialog-title').textContent=title;
  $('dialog-message').textContent=message;
  $('dialog-input').hidden=value===undefined;
  $('dialog-input').value=value??'';
  $('dialog-json').hidden=!json;
  $('dialog-json').value='';
  $('pick').hidden=!json;
  $('file').value='';
  $('dialog-error').textContent='';
  $('ok').textContent=ok;
  dialogAction=action;
  $('dialog').showModal();
  if(timestamp!==undefined)initTimeEditor(timestamp);
  if(memo!==undefined||timestamp!==undefined) $('cancel').focus({preventScroll:true});
  if(value!==undefined) {$('dialog-input').focus();$('dialog-input').select();}
}
$('dialog-form').onsubmit=e=>{
  e.preventDefault();
  try {
    const result=dialogAction();
    if(result!==false) $('dialog').close();
    else $('dialog-error').textContent='保存できませんでした。';
  }catch(error){$('dialog-error').textContent=error.message||'操作できませんでした。'}
};
$('dialog').addEventListener('close',()=>{dialogAction=null;if(dialogReturn?.isConnected)dialogReturn.focus({preventScroll:true})});
$('cancel').onclick=()=>$('dialog').close();
$('title').onclick=()=>showDialog({
  title:'カウンター名を編集',value:current().name,
  action:()=>{const name=$('dialog-input').value.trim();if(!name)throw Error('名前を入力してください。');return commit(s=>{current(s).name=name})}
});
$('reset').onclick=()=>showDialog({
 title:'履歴をリセット',message:'「'+current().name+'」のすべての記録を削除します。',ok:'削除',
 action:()=>commit(s=>{current(s).history=[]},{top:true})
});
$('remove').onclick=()=>{
 if(state.items.length<=1)return;
 showDialog({title:'カウンターを削除',message:'「'+current().name+'」とその履歴を削除します。',ok:'削除',
 action:()=>commit(s=>{s.items=s.items.filter(x=>x.id!==s.active);s.active=s.items[0].id},{top:true})});
};
$('export').onclick=()=>{
 if(storageBroken){status('保存データが読み込めないため、バックアップできません。');return}
 const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob);
 const a=make('a');a.href=url;a.download='counter-backup-'+new Date().toISOString().slice(0,10)+'.json';
 document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
};
$('import').onclick=()=>showDialog({
 title:'バックアップから復元',message:'現在の全カウンターを置き換えます。必要なら先にバックアップしてください。JSONを貼り付けるかファイルを選択できます。',json:true,ok:'復元',
 action:()=>{let next;try{next=normalize(JSON.parse($('dialog-json').value))}catch(error){throw Error('JSONを確認してください。 '+error.message)}return commit(()=>next,{restore:true,top:true});}
});
$('pick').onclick=()=>$('file').click();
$('file').onchange=async()=>{
 const f=$('file').files[0];if(!f)return;
 try{$('dialog-json').value=await f.text();$('dialog-error').textContent=''}catch(e){$('dialog-error').textContent='ファイルを読み込めませんでした。'}
};

// 最初の表示と非表示からの復帰を1回ずつ記録。
// iOSではホーム画面からの復帰とロック解除は区別できない。
let seenVisible=false;
let wasVisible=false;
function syncVisibility(){
 const visible=document.visibilityState==='visible';
 if(!visible){wasVisible=false;return}
 if(wasVisible)return;
 wasVisible=true;
 const first=!seenVisible;
 seenVisible=true;
 if(first||(state.resume&&!$('dialog').open))add();
}
document.addEventListener('visibilitychange',syncVisibility);
window.addEventListener('pagehide',()=>{wasVisible=false});
window.addEventListener('pageshow',syncVisibility);
// 複数タブで更新された場合、次の操作前に最新の値を反映します。
window.addEventListener('storage',event=>{
 if(event.key!==KEY)return;
 if(event.newValue===null){storageBroken=true;status('保存データが外部から削除されました。復元してください。');return;}
 try{state=normalize(JSON.parse(event.newValue));storageBroken=false;render();status('')}catch(e){storageBroken=true;status('保存データが不正です。')}
});
render();
syncVisibility();
if('serviceWorker' in navigator && location.protocol!=='file:'){
 navigator.serviceWorker.register('./sw.js').catch(error=>{
  console.warn('オフライン準備ができませんでした。',error);
  status('オフライン準備に失敗しました。オンラインで再度開いてください。');
 });
}
