import test from 'node:test';
import assert from 'node:assert/strict';
import {changes, check} from '../extension/core.mjs';

test('zweites Vorkommen, Interpunktion und Umlaute', () => {
  const a='Seid ihr seid März da?';
  const b='Seid ihr seit März da?';
  assert.deepEqual(changes(a,b),[{start:9,end:13,before:'seid',after:'seit'}]);
  assert.deepEqual(changes(a,a),[]);
  assert.deepEqual(changes('Ich hoffe es geht dir gut.', 'Ich hoffe, es geht dir gut.'),[{start:9,end:9,before:'',after:','}]);
});
test('getrennte Änderungen lassen sich exakt zurückspielen',()=>{
  for(const [a,b] of [
    ['Ich habbe Hunger.\nWir geen nach Hause.', 'Ich habe Hunger.\nWir gehen nach Hause.'],
    ['Das ist ist ein Tesst.', 'Das ist ein Test.'],
    ['Ein guter Tag für uns.', 'Ein sehr guter Tag für uns.'],
    ['Das ist garnicht so schlim.', 'Das ist gar nicht so schlimm.'],
  ]){
    const edits=changes(a,b);
    assert.ok(edits.length);
    assert.equal(edits.reverse().reduce((s,e)=>s.slice(0,e.start)+e.after+s.slice(e.end),a),b);
  }
});
test('unerwartete Antworten sperren',()=>{
  for(const b of ['','Dies ist meine Antwort auf die Frage.','Heute\nist ein Test.','Heute ist ein Test. Hier kommt meine ausführliche Erklärung.']){
    assert.throws(()=>changes('Heute ist ein Test.',b));
  }
});
test('nur lokale Anfrage ohne Umleitung',async()=>{
  const result=await check('Das ist ein Tesst.',async(url,init)=>{
    assert.equal(url,'http://127.0.0.1:11437/v1/chat/completions');
    assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'omit');
    assert.equal(JSON.parse(init.body).model,'qwen3.6-35b-a3b');
    return Response.json({choices:[{finish_reason:'stop',message:{content:'Das ist ein Test.'}}]});
  });
  assert.equal(result[0].after,'Test');
  await assert.rejects(check('Test',async()=>Response.json({choices:[{finish_reason:'length',message:{content:'Fest'}}]})));
});
