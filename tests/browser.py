"""Chromium extension smoke tests with an isolated, temporary profile."""
from pathlib import Path
import shutil, json
from tempfile import TemporaryDirectory
import sys
from playwright.sync_api import sync_playwright, expect

extension = Path(__file__).resolve().parents[1] / 'extension'
assert (extension / 'manifest.json').is_file(), 'Manifest fehlt'
live = '--live' in sys.argv
with TemporaryDirectory() as profile, sync_playwright() as pw:
    # Only the temporary test copy has a pre-granted host, so there is no native
    # consent dialog in headless mode. The real extension must start with no sites.
    original = extension
    extension = Path(profile) / 'test-extension'
    shutil.copytree(original,extension)
    editor=extension/'editor.js'
    editor.write_text(editor.read_text().replace("mode:'closed'","mode:'open'"))
    # A normal extension page stands in for the toolbar popup. Its active tab
    # would be itself, so use our fake site's URL for that one query.
    popup=extension/'popup.js'
    popup.write_text(popup.read_text().replace('await chrome.tabs.query({active:true,currentWindow:true})',
                                               'await chrome.tabs.query({url:"https://example.test/*"})'))
    manifest = json.loads((extension/'manifest.json').read_text())
    assert manifest['host_permissions'] == ['http://127.0.0.1/*']
    manifest['host_permissions'].append('https://example.test/*')
    (extension/'manifest.json').write_text(json.dumps(manifest))
    binaries=sorted((Path.home()/'Library/Caches/ms-playwright').glob('chromium-*/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'))
    ctx = pw.chromium.launch_persistent_context(
        profile, channel='chromium', headless=True, executable_path=str(binaries[-1]) if binaries else None,
        args=[f'--disable-extensions-except={extension}', f'--load-extension={extension}',
              '--disable-background-networking', '--no-proxy-server'])
    try:
        page = ctx.pages[0]
        page.route('https://example.test/**', lambda route: route.fulfill(
            content_type='text/html; charset=utf-8', body="""
            <style>body{margin:80px;font:20px system-ui} textarea,div{display:block;
            font:inherit; width:500px;min-height:100px; padding:12px;margin:16px;border:1px solid silver}</style>
            <textarea id="plain"></textarea><div id="rich" contenteditable><p>Ich <b>habbe</b> Zeit.</p><p>Ein Tesst.</p></div>
            <input id="secret" type="password" value="privat"><input id="line" type="text">"""))
        page.goto('https://example.test/')
        worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
        def start(selector):
            target = page.locator(selector)
            target.focus()
            page.keyboard.press('End')
            page.keyboard.type('x')
            page.keyboard.press('Backspace')
        def toggle(on):
            menu=ctx.new_page()
            menu.goto(worker.url.rsplit('/',1)[0]+'/popup.html')
            control=menu.locator('button')
            expect(control).to_have_attribute('aria-pressed',str(not on).lower())
            control.click()
            expect(control).to_have_attribute('aria-pressed',str(on).lower())
            menu.close()
            page.bring_to_front()

        panel = page.locator('schreib-check')
        plain = page.locator('#plain')
        plain.fill('Ich habbe einen Fehller gemacht.')
        page.wait_for_timeout(1500)
        expect(panel).to_have_count(0)
        toggle(True)
        page.reload()
        plain.fill('Ich habbe einen Fehller gemacht.')
        if not live:
            worker.evaluate("""() => {globalThis.calls=0;globalThis.fetch=async (url,o)=>{
              calls++;
              const text=globalThis.lastText=JSON.parse(o.body).messages.at(-1).content;
              return Response.json({choices:[{finish_reason:'stop',message:{content:
                text.replace('habbe','habe').replace('Fehller','Fehler').replace('Tesst','Test')}}]});
            }}""")
        start('#plain')
        page.wait_for_timeout(450)
        expect(panel).to_have_count(0)
        expect(panel.get_by_text('Alle übernehmen',exact=True)).to_be_visible(timeout=30000)
        if '--preview' in sys.argv:
            page.screenshot(path=str(original.parent / 'Vorschau.png'))
        panel.get_by_text('Alle übernehmen',exact=True).click()
        expect(plain).to_have_value('Ich habe einen Fehler gemacht.')
        print('OK Formular und alle Vorschläge' + (' mit Kapitsa' if live else ''))
        if not live:
            page.evaluate('''()=>{
                const dialog=document.body.appendChild(document.createElement("dialog"));
                dialog.style.cssText="padding:60px;width:700px;transform:translateZ(0)";
                dialog.innerHTML='<div id="compose" role="textbox" contenteditable="true"></div>';
                dialog.showModal();
            }''')
            composer=page.locator('#compose')
            composer.fill('Ich habbe einen Fehller gemacht.')
            accept=panel.get_by_text('Alle übernehmen',exact=True)
            expect(accept).to_be_visible()
            accept.click(timeout=1800)
            expect(composer).to_have_text('Ich habe einen Fehler gemacht.')
            print('OK modaler Editor mit anklickbaren Vorschlägen')
            worker.evaluate('''() => {globalThis.normal=globalThis.fetch;
                globalThis.fetch=async (...args)=>{await new Promise(r=>setTimeout(r,850));return normal(...args)}}''')
            composer.fill('Alles richtig.')
            expect(panel).to_contain_text('Prüfe',timeout=3000)
            expect(panel).to_contain_text('Keine Korrekturvorschläge')
            print('OK sichtbare Prüfung und Rückmeldung bei unverändertem Text')
            worker.evaluate('() => {globalThis.fetch=normal}')
            page.locator('dialog').evaluate('el=>el.close()')
            start('#rich')
            panel.get_by_text('habe',exact=True).click()
            expect(page.locator('#rich b')).to_have_text('habe')
            expect(page.locator('#rich')).to_contain_text('Tesst')
            panel.get_by_text('Test',exact=True).click()
            expect(page.locator('#rich p').last).to_have_text('Ein Test.')
            print('OK Einzelkorrektur und Formatierung')
            start('#secret')
            page.wait_for_timeout(1500)
            expect(panel).to_have_count(0)
            assert worker.evaluate('calls') == 4
            print('OK Passwort übersprungen')
            page.locator('#line').evaluate("(el)=>el.autocomplete='cc-number'")
            page.locator('#line').fill('1234')
            start('#line')
            page.wait_for_timeout(1550)
            assert worker.evaluate('calls')==4
            page.locator('#line').evaluate("(el)=>el.removeAttribute('autocomplete')")
            print('OK Kreditkartenfeld übersprungen')
            field=page.locator('#line')
            field.fill('Ein Tesst.')
            start('#line')
            expect(panel.get_by_text('Test',exact=True)).to_be_visible()
            field.fill('Neuer Entwurf')
            expect(panel).to_have_count(0)
            expect(field).to_have_value('Neuer Entwurf')
            print('OK veraltete Vorschläge entfernt')
            field.fill('Ein Tesst.')
            expect(panel.get_by_text('Test',exact=True)).to_be_visible()
            field.blur()
            expect(panel).to_have_count(0,timeout=1000)
            print('OK geschlossen bei Fokusverlust')
            page.locator('#rich').evaluate('''el=>{el.innerHTML='<p><span contenteditable="false">@Name</span> Ein Tesst.</p>'}''')
            start('#rich')
            panel.get_by_text('Test',exact=True).click()
            expect(page.locator('#rich span')).to_have_text('@Name')
            expect(page.locator('#rich p')).to_have_text('@Name Ein Test.')
            assert '@Name' not in worker.evaluate('lastText')
            print('OK geschützte Erwähnung ausgelassen')
            worker.evaluate('() => {globalThis.fetch=async()=>{throw Error()}}')
            start('#line')
            expect(panel).to_contain_text('Kapitsa')
            expect(field).to_have_value('Ein Tesst.')
            print('OK Ausfall ohne Änderung')
            toggle(False)
            start('#line')
            page.wait_for_timeout(1500)
            expect(panel).to_have_count(0)
            print('OK Aktivierung, Tipp-Pause und Widerruf')
            toggle(True)
            worker.evaluate('''async()=>{globalThis.received=[];
                chrome.runtime.onMessage.addListener(msg=>{received.push(msg.type)});
                await chrome.scripting.unregisterContentScripts();
            }''')
            start('#line')
            page.wait_for_timeout(1700)
            assert worker.evaluate('received')==['allowed'],worker.evaluate('received')
            print('OK offener Tab nach Entzug ohne Textübermittlung')
    finally:
        ctx.close()
