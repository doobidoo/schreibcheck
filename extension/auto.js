(() => {
  if (location.protocol!=='https:' || location.port || globalThis.stopSchreibcheck) return;
  const handler=new AbortController();
  const {signal}=handler;
  let pending, generation=0;
  function reset() {
    generation++;
    clearTimeout(pending);
    globalThis.closeSchreibcheck?.();
  }
  function stop(message) {
    if (message?.type!=='off') return;
    reset();
    handler.abort();
    chrome.runtime.onMessage.removeListener(stop);
    delete globalThis.stopSchreibcheck;
  }
  globalThis.stopSchreibcheck=stop;
  chrome.runtime.onMessage.addListener(stop);
  document.addEventListener('focusin',event=>{
    if (!globalThis.applyingSchreibcheck && event.target!==globalThis.panelSchreibcheck) reset();
  },{capture:true,signal});
  document.addEventListener('focusout',event=>{
    if (!globalThis.applyingSchreibcheck && event.relatedTarget!==globalThis.panelSchreibcheck) reset();
  },{capture:true,signal});
  document.addEventListener('input',event=>{
    const field=event.target;
    if (!event.isTrusted || globalThis.applyingSchreibcheck || field!==document.activeElement) return;
    reset();
    if (event.isComposing || !(field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement || field.isContentEditable)) return;
    const version=generation;
    pending=setTimeout(async()=>{
      const current=()=>version===generation && document.visibilityState==='visible' &&
          field===document.activeElement && field.isConnected;
      if (!current() || !chrome.runtime?.id) return;
      try {
        const result=await chrome.runtime.sendMessage({type:'allowed'});
        if (!result?.enabled) return stop({type:'off'});
        if (current()) globalThis.runSchreibcheck();
      } catch { reset(); }
    },1200);
  },{capture:true,signal});
})();
