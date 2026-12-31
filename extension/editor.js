globalThis.runSchreibcheck = () => {
  'use strict';
  globalThis.closeSchreibcheck?.();
  const field = document.activeElement;
  const simple = field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement;
  const sensitive = /password|one-time-code|cc-|transaction-|webauthn|cardnumber|cvc|cvv|otp|pin\b|secret|token|passwort/i;
  function allowed() {
    if (!field?.isConnected || field.closest('[inert],[aria-disabled=true],[aria-readonly=true]')) return false;
    if (sensitive.test([field.autocomplete,field.getAttribute('placeholder'),field.id,field.getAttribute('name'),field.getAttribute('aria-label')].join(' '))) return false;
    if (getComputedStyle(field).webkitTextSecurity !== 'none') return false;
    if (simple) return !field.disabled && !field.readOnly &&
      (field instanceof HTMLTextAreaElement || ['text','search'].includes(field.type));
    if (field === document.body || field === document.documentElement) return false;
    return field.isContentEditable && !field.querySelector('input,textarea,script,style,iframe');
  }

  // Map visible blocks to lines and retain text-node boundaries for safe edits.
  function read() {
    if (simple) return {text:field.value,parts:[]};
    let text='', breakPending=false;
    const parts=[];
    function visit(node) {
      if (node.nodeType===Node.TEXT_NODE) {
        if (!node.data) return;
        if (breakPending && text && !text.endsWith('\n')) text+='\n';
        breakPending=false;
        parts.push({node,start:text.length,end:text.length+node.data.length});
        text+=node.data;
        return;
      }
      if (!(node instanceof Element)) return;
      // Do not send non-editable mention chips or map edits across them.
      if (node.contentEditable==='false') {breakPending=true;return;}
      const style=getComputedStyle(node);
      if (style.display==='none' || style.visibility==='hidden' || node.hidden) return;
      if (node.tagName==='BR') {text+='\n';breakPending=false;return;}
      const block=['block','list-item','flex','grid'].includes(style.display);
      if (block) breakPending=true;
      for (const child of node.childNodes) visit(child);
      if (block) breakPending=true;
    }
    visit(field);
    return {text,parts};
  }
  function rangeFor(edit,parts) {
    const part=parts.find(p=>p.start<=edit.start && p.end>=edit.end);
    if (!part) return null;
    const range=new Range();
    range.setStart(part.node,edit.start-part.start);
    range.setEnd(part.node,edit.end-part.start);
    return range;
  }

  const host=document.createElement('schreib-check');
  host.style.cssText='all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important';
  const root=host.attachShadow({mode:'closed'});
  function element(tag,parent,content,cls) {
    const node=document.createElement(tag);
    if (content!==undefined) node.textContent=content;
    if (cls) node.className=cls;
    parent.append(node);
    return node;
  }
  element('style',root,[
    '*{box-sizing:border-box} section{position:fixed;width:min(352px,calc(100vw - 24px));pointer-events:auto;background:#19232e;color:#f5f9fd;border:1px solid #43515e;border-radius:16px;font:14px/1.45 system-ui;text-align:left;box-shadow:0 12px 32px #07132138;overflow:auto;max-height:80vh;color-scheme:dark}',
    'header,footer,.row{display:flex;align-items:center;gap:12px;padding:12px 16px} header{font-size:15px;font-weight:650;border-bottom:1px solid #ffffff18} header strong{flex:1} footer{color:#c3ced9;font-size:12px;border-top:1px solid #ffffff18;justify-content:space-between}',
    '.local{color:#87dacb} button{font:inherit;cursor:pointer;background:none;border:0;color:inherit;padding:0} button:focus-visible{outline:2px solid #7be6d6;outline-offset:-2px} header button{font-size:22px;color:#bbc7d2;padding:0 4px}',
    '.all{font-size:12px;background:#82e4d0;color:#082d29;font-weight:650;padding:8px 12px;border-radius:8px} .all:hover{background:#acf7e7}',
    'main{max-height:44vh;overflow:auto;overscroll-behavior:contain} p{margin:16px} .row{width:100%;text-align:left;flex-wrap:wrap;overflow-wrap:anywhere} .row:hover{background:#283744} del{color:#bdc8d1;text-decoration-color:#fd9e9a} b{color:#82e4d0} span{white-space:pre-wrap} .arrow{color:#8b9aab}',
    '.mark{position:fixed;border-bottom:2px solid #e74b60;background:#ff718317;border-radius:2px}.mark.active{background:#ffd65b55;border-color:#e28a11}'
  ].join('\n'));
  const marks=element('div',root);
  const box=element('section',root);
  box.setAttribute('role','region');
  box.setAttribute('aria-label','Schreibcheck');
  const header=element('header',box);
  element('strong',header,'Schreibcheck');
  const badge=element('span',header,'','local');
  const x=element('button',header,'×');
  x.setAttribute('aria-label','Schliessen');
  const list=element('main',box);
  list.setAttribute('aria-live','polite');
  const footer=element('footer',box);
  element('span',footer,'Lokal · Qwen · DE-CH');
  const all=element('button',footer,'Alle übernehmen','all');
  all.hidden=true;
  globalThis.panelSchreibcheck=host;
  // A modal makes all elements outside it inert, even at the highest z-index.
  // The top layer also avoids clipping and transforms on the dialog itself.
  const modal=field.closest('dialog:modal') || field.closest('[role="dialog"],[aria-modal="true"]');
  const mount=modal && !modal.isContentEditable ? modal : document.documentElement;
  mount.append(host);
  if (host.showPopover) {
    host.popover='manual';
    host.style.setProperty('overflow','visible','important');
    try { host.showPopover(); } catch { host.removeAttribute('popover'); }
  }
  const controller=new AbortController();
  const {signal}=controller;
  let snapshot='', edits=[], applying=false, frame=0, timer, partial=false;
  function close() {
    controller.abort();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    host.remove();
    delete globalThis.panelSchreibcheck;
    if (globalThis.closeSchreibcheck===close) delete globalThis.closeSchreibcheck;
  }
  globalThis.closeSchreibcheck=close;
  x.onclick=close;
  box.addEventListener('mousedown',e=>e.preventDefault());
  window.addEventListener('keydown',e=>{if(e.key==='Escape')close();},{signal,capture:true});
  field?.addEventListener('input',()=>{if (!applying) close();},{signal});
  window.addEventListener('pagehide',close,{signal});
  function place() {
    const r=field?.getBoundingClientRect() ?? {right:0,bottom:0,top:0};
    const w=box.offsetWidth,h=box.offsetHeight;
    const beside=r.right+w+24<=innerWidth;
    const left=beside?r.right+12:r.right-w;
    const top=beside?r.top:r.bottom+h+20<innerHeight?r.bottom+10:r.top-h-10;
    box.style.left=Math.max(12,Math.min(left,innerWidth-w-12))+'px';
    box.style.top=Math.max(12,Math.min(top,innerHeight-h-12))+'px';
  }
  function status(text) {
    box.hidden=false;
    edits=[];
    badge.textContent='';
    all.hidden=true;
    marks.replaceChildren();
    list.replaceChildren();
    element('p',list,text);
    place();
  }

  // Inputs have no DOM Range. Measure a temporary, invisible copy in the shadow root.
  function draw() {
    place();
    marks.replaceChildren();
    if (!edits.length) return;
    if (!allowed()) return close();
    const data=read();
    if (data.text!==snapshot) return close();
    const r=field.getBoundingClientRect();
    let mirror;
    if (simple) {
      mirror=element('div',root);
      const style=getComputedStyle(field);
      for (const prop of ['font','fontKerning','lineHeight','textAlign','textIndent','letterSpacing',
        'wordSpacing','direction','padding','tabSize','textTransform','whiteSpace','overflowWrap','wordBreak'])
        mirror.style[prop]=style[prop];
      Object.assign(mirror.style,{position:'fixed',visibility:'hidden',width:field.clientWidth+'px',
        left:r.left+field.clientLeft-field.scrollLeft+'px',top:r.top+field.clientTop-field.scrollTop+'px'});
      if (field instanceof HTMLInputElement) {
        mirror.style.whiteSpace='pre';
        mirror.style.lineHeight=(field.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom))+'px';
      }
      const node=mirror.appendChild(document.createTextNode(snapshot));
      data.parts=[{start:0,end:snapshot.length,node}];
    }
    for (const [i,edit] of edits.entries()) {
      const range=rangeFor(edit,data.parts);
      if (!range) continue;
      for (const rect of range.getClientRects()) {
        const left=Math.max(rect.left,r.left),right=Math.min(r.right,rect.right+(!edit.before?5:0));
        if (rect.bottom>r.bottom || rect.top<r.top || right<=left) continue;
        const mark=element('div',marks,'','mark');
        mark.dataset.index=String(i);
        Object.assign(mark.style,{left:left+'px',top:rect.top+'px',width:right-left+'px',height:rect.height+'px'});
      }
    }
    mirror?.remove();
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(draw);
  }
  window.addEventListener('scroll',refresh,{signal,capture:true});
  window.addEventListener('resize',refresh,{signal});
  function show() {
    if (!edits.length) {
      status(partial?'Einige Stellen liegen über Formatgrenzen. Bitte prüfe sie manuell.':'Keine weiteren Vorschläge.');
      if (!partial) timer=setTimeout(close,2400);
      return;
    }
    badge.textContent=String(edits.length);
    all.hidden=false;
    list.replaceChildren();
    for (const [i,edit] of edits.entries()) {
      const row=element('button',list,'','row');
      const context=edit.before?'':snapshot.slice(0,edit.start).match(/[\p{L}\p{N}]+$/u)?.[0]||'';
      element('del',row,edit.before||context||'Einfügen');
      element('span',row,'→','arrow');
      element('b',row,edit.after?context+edit.after:'Entfernen');
      row.title=snapshot.slice(Math.max(0,edit.start-22),edit.end+22);
      row.onmouseenter=()=>marks.querySelectorAll('.mark').forEach(el=>el.classList.toggle('active',+el.dataset.index===i));
      row.onmouseleave=()=>marks.querySelectorAll('.mark').forEach(el=>el.classList.remove('active'));
      row.onclick=e=>{if(e.isTrusted) apply([edit]);};
    }
    draw();
  }
  // Use the native editing path to preserve formatting, undo and editor input events.
  function apply(selected) {
    if (applying || signal.aborted) return;
    applying=globalThis.applyingSchreibcheck=true;
    try {
      field.focus({preventScroll:true});
      for (const edit of [...selected].reverse()) {
        if (!allowed() || document.activeElement!==field) return close();
        const data=read();
        if (data.text!==snapshot) return status('Text geändert. Bitte erneut prüfen.');
        const next=snapshot.slice(0,edit.start)+edit.after+snapshot.slice(edit.end);
        if (simple) field.setSelectionRange(edit.start,edit.end);
        else {
          const range=rangeFor(edit,data.parts);
          if (!range) return status('Formatierung geändert. Bitte erneut prüfen.');
          const selection=window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        }
        if (simple && field.maxLength>=0 && next.length>field.maxLength)
          return status('Die Änderung überschreitet die maximale Feldlänge.');
        document.execCommand(edit.after?'insertText':'delete',false,edit.after);
        if (read().text!==next) return status('Der Editor hat den Text verändert. Bitte Ergebnis prüfen.');
        snapshot=next;
        edits=edits.filter(item=>item!==edit);
        const delta=edit.after.length-edit.before.length;
        for (const item of edits) if (item.start>=edit.end) {
          item.start+=delta;
          item.end+=delta;
        }
      }
      show();
    } finally { applying=globalThis.applyingSchreibcheck=false; }
  }
  all.onclick=e=>{if(e.isTrusted) apply(edits);};
  if (!allowed()) return close();
  snapshot=read().text;
  if (!snapshot.trim()) return close();
  if (snapshot.length>3000) return status('Bitte prüfe höchstens 3000 Zeichen auf einmal.');
  status('Prüfe Text lokal …');
  chrome.runtime.sendMessage({type:'check',text:snapshot}).then(result=>{
    if (signal.aborted) return;
    if (!allowed() || read().text!==snapshot) return close();
    box.hidden=false;
    if (result.disabled) return close();
    if (result.edits?.length===0) {
      status('Keine Korrekturvorschläge.');
      timer=setTimeout(close,2800);
      return;
    }
    if (result.error) return status(result.error);
    const {parts}=read();
    edits=result.edits.filter(edit=>simple || rangeFor(edit,parts));
    partial=edits.length!==result.edits.length;
    show();
  }).catch(()=>{if (!signal.aborted) status('Schreibcheck ist nicht erreichbar. Bitte lade den Tab neu.');});
};
