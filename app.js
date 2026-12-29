'use strict';
const $ = id => document.getElementById(id);
const MAX_NAME = 80;
const KEY = 'counter-pwa:v1:' + new URL('.', location.href).pathname;
const initial = () => ({version:1,active:1,items:[{id:1,name:'カウンター',history:[]}],theme:'auto',resume:true});
let state = initial();
let storageBroken = false;
let menuOpen = false;
let dialogAction = null;
let dialogReturn = null;
const validTime = t => typeof t === 'number' && Number.isFinite(new Date(t).getTime());

// バックアップは検証してから復元する（HTMLとして描画しない）。
function normalize(raw) {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.items) || !raw.items.length) throw Error('未対応のバックアップ形式です。');
  const ids = new Set();
  const items = raw.items.map(item => {
    if (!item || !Number.isSafeInteger(item.id) || item.id < 1 || ids.has(item.id) ||
        typeof item.name !== 'string' || !item.name.trim() || item.name.length > MAX_NAME ||
        !Array.isArray(item.history) || !item.history.every(validTime)) throw Error('カウンターのデータが不正です。');
    ids.add(item.id);
    return {id:item.id,name:item.name.trim(),history:[...item.history]};
  });
  if (!ids.has(raw.active)) throw Error('デフォルトのカウンターが不正です。');
  return {version:1,items,active:raw.active,theme:['auto','light','dark'].includes(raw.theme)?raw.theme:'auto',resume:typeof raw.resume==='boolean'?raw.resume:true};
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
    const time=make('time',format(c.history[i]));
    time.dateTime=new Date(c.history[i]).toISOString();
    const del=make('button','×');
    del.type='button';
    del.setAttribute('aria-label',(i+1)+'回目の記録を削除');
    del.addEventListener('click',()=>showDialog({
      title:'記録を削除',
      message:(i+1)+'回目の記録（'+format(c.history[i])+'）を削除しますか？',
      ok:'削除', action:()=>commit(s=>{const target=s.items.find(x=>x.id===c.id);if(target && target.history[i]===c.history[i]) target.history.splice(i,1);})
    }));
    row.append(make('span',(i+1)+'回目'),time,del);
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
function add() {
  return commit(s=>{current(s).history.push(Date.now());},{top:true});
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

function showDialog({title,message='',value,json=false,ok='保存',action}) {
  dialogReturn=document.activeElement;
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
