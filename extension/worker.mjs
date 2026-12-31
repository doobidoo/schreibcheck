import {check} from './core.mjs';

const pattern=origin=>origin+'/*';
const key=origin=>'site-'+new URL(origin).hostname;
const files=['editor.js','auto.js'];
function valid(origin) {
  try {
    const url=new URL(origin);
    return url.protocol==='https:' && url.origin===origin && !url.port;
  } catch { return false; }
}
async function enabled(origin) {
  if (!valid(origin) || !await chrome.permissions.contains({origins:[pattern(origin)]})) return false;
  return (await chrome.scripting.getRegisteredContentScripts({ids:[key(origin)]})).length===1;
}

async function setSite(origin,on) {
  if (!valid(origin)) throw Error('Ungültige Website');
  const id=key(origin), matches=[pattern(origin)];
  const registered=(await chrome.scripting.getRegisteredContentScripts({ids:[id]})).length;
  if (on) {
    if (!await chrome.permissions.contains({origins:matches})) throw Error('Keine Freigabe');
    if (!registered) await chrome.scripting.registerContentScripts([{
      id,matches,js:files,runAt:'document_idle',persistAcrossSessions:true
    }]);
  } else if (registered) {
    await chrome.scripting.unregisterContentScripts({ids:[id]});
  }
  const tabs=await chrome.tabs.query({url:matches});
  const results=await Promise.allSettled(tabs.filter(t=>new URL(t.url).origin===origin).map(t=>on
    ? chrome.scripting.executeScript({target:{tabId:t.id},files})
    : chrome.tabs.sendMessage(t.id,{type:'off'})));
  return {enabled:on,reload:results.some(r=>r.status==='rejected')};
}

chrome.permissions.onRemoved.addListener(async()=>{
  for (const script of await chrome.scripting.getRegisteredContentScripts()) {
    const origin=new URL(script.matches[0]).origin;
    if (!await enabled(origin)) await setSite(origin,false);
  }
});
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if (sender.id!==chrome.runtime.id) return;
  let task;
  if (sender.url===chrome.runtime.getURL('popup.html')) {
    if (msg.type==='state') task=enabled(msg.origin).then(enabled=>({enabled}));
    if (msg.type==='toggle') task=setSite(msg.origin,msg.on===true);
  } else if (sender.tab && sender.frameId===0 && msg.type==='allowed') {
    task=enabled(sender.origin).then(enabled=>({enabled}));
  } else if (sender.tab && sender.frameId===0 && msg.type==='check') {
    task=enabled(sender.origin).then(async ok=>ok ? {edits:await check(msg.text)} : {disabled:true});
  }
  if (!task) return;
  task.then(respond,err=>respond({error:err.message}));
  return true;
});