const button=document.querySelector('button');
const status=document.querySelector('#status');
const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
const url=new URL(tab?.url || 'about:blank');
const origin=url.origin;
const pattern='https://'+url.hostname+'/*';
function render(enabled) {
  button.hidden=false;
  button.setAttribute('aria-pressed',String(enabled));
  button.textContent=enabled?'Für diese Website ausschalten':'Diese Website freigeben';
  status.textContent=enabled?'Automatische Prüfung aktiv':'Automatische Prüfung aus';
}
if (url.protocol!=='https:' || url.port || url.hostname==='chromewebstore.google.com') {
  status.textContent='Öffne eine normale HTTPS-Website auf dem Standardport.';
  document.querySelector('#info').hidden=true;
} else {
  document.querySelector('#site').textContent=url.hostname;
  const current=await chrome.runtime.sendMessage({type:'state',origin});
  render(current.enabled);
  button.onclick=async()=>{
    button.disabled=true;
    try {
      const on=button.getAttribute('aria-pressed')!=='true';
      if (on && !await chrome.permissions.request({origins:[pattern]})) {
        status.textContent='Keine Freigabe erteilt.';
        return;
      }
      const result=await chrome.runtime.sendMessage({type:'toggle',origin,on});
      if (result.error) throw Error();
      render(result.enabled);
      if (!on) await chrome.permissions.remove({origins:[pattern]});
      if (on && result.reload) status.textContent='Aktiv. Lade diese Website einmal neu.';
    } catch {
      status.textContent='Bitte prüfe die Website-Berechtigung in Chrome.';
    } finally {button.disabled=false;}
  };
}
