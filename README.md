# Schreibcheck für Chrome

Lokale Korrektur mit Schweizer Rechtschreibung. Nach einer Tipp-Pause von 1,2 Sekunden erscheint die Liste der Vorschläge direkt am Schreibfeld. Du kannst eine Zeile oder „Alle übernehmen“ anklicken. Mit Escape oder dem Schliessknopf verschwindet die Liste.

![Vorschläge im Testeditor mit Qwen](Vorschau.png)

## Einmal einrichten

Schreibcheck erwartet Kapitsa mit dem Modell `qwen3.6-35b-a3b` auf `http://127.0.0.1:11437`. Modell und Server werden separat eingerichtet. Für die Erweiterung ist kein Build nötig.

1. Öffne in Google Chrome `chrome://extensions` und aktiviere oben rechts den Entwicklermodus.
2. Wähle „Entpackte Erweiterung laden“. Wähle im heruntergeladenen oder geklonten Projekt den Unterordner `extension/` aus. Er muss an diesem Ort bleiben.
3. Öffne die gewünschte Website, etwa `https://www.linkedin.com`. Klicke im Erweiterungsmenü auf **Schreibcheck** und dann auf **Diese Website freigeben**. Bestätige die Website-Berechtigung in Chrome. Du kannst das Symbol im Erweiterungsmenü anheften.
4. Tippe in einem neuen, ungesendeten Beitrag „Ich habbe einen Fehller gemacht.“ und warte kurz. Je nach Auslastung des Mac mini braucht das Modell nach der Tipp-Pause etwas Zeit.

Die Liste der Websites ist anfangs leer. Im selben Menü beendet **Für diese Website ausschalten** die Automatik auch in offenen Tabs. Einzelne Subdomains müssen getrennt freigegeben werden. Nur HTTPS auf dem Standardport wird unterstützt.

## Welche Daten verarbeitet werden

Bei einer Eingabe prüft die Erweiterung nach der Pause die Freigabe und liest anschliessend den gesamten Inhalt des aktiven Schreibfelds. Die Prüfung gilt für die ganze freigegebene Website einschliesslich privater Nachrichten. Gib nur Websites frei, auf denen du das möchtest. Ein bereits an Kapitsa übergebener Auftrag kann beim Weitertippen oder nach dem Widerruf noch zu Ende laufen. Veraltete Vorschläge werden verworfen.

Der Hintergrunddienst ruft ausschliesslich `http://127.0.0.1:11437/v1/chat/completions` mit `qwen3.6-35b-a3b` auf. Chrome zeigt die Berechtigung für 127.0.0.1 an. Die Erweiterung speichert keine Texte und verwendet keinen externen Ersatzdienst. Die Protokollierung von Kapitsa richtet sich nach dessen eigener Konfiguration.

## Grenzen

- Maximal 3000 Zeichen. Textfelder, Suchfelder und bearbeitbares HTML im Hauptdokument werden unterstützt. Eingebettete Frames, Canvas-Editoren und abgeschottete Eingabekomponenten sind ausgenommen.
- Passwortfelder und erkannte sensible Felder werden übersprungen. Freitext kann trotzdem vertrauliche Daten enthalten. Nicht bearbeitbare Erwähnungen bleiben ausgespart.
- Änderungen über Formatgrenzen können entfallen. Manche Webeditoren verwalten den Text selbst und können Änderungen ablehnen. Vor dem Absenden gegenlesen. Die Erweiterung sendet keine Beiträge ab.
- Während der Prüfung erscheint „Prüfe Text lokal …“. Bei unverändertem Text erscheint kurz „Keine Korrekturvorschläge.“ Bei Verbindungsproblemen den lokalen Dienst prüfen. Ein anderer Rechner benötigt einen eigenen Dienst unter der gleichen Adresse.
- Die [Chrome-Berechtigungen](https://developer.chrome.com/docs/extensions/reference/api/permissions) und [dynamischen Inhaltsskripte](https://developer.chrome.com/docs/extensions/reference/api/scripting) begrenzen die Automatik auf freigegebene Websites.

## Tests

Im Projektordner mit Node und Python mit Playwright und installiertem Chromium ausführen.

```sh
node --test
python3 tests/browser.py
python3 tests/browser.py --live
```

Die Browsertests verwenden ein temporäres Profil, eine lokal simulierte Website und eine Testkopie der Erweiterung. Für die fiktive Domain ist die Chrome-Berechtigung im Test bereits erteilt. Das Menü erhält die Test-URL, und die Vorschlagsliste ist für Playwright einsehbar. Der Live-Test verwendet das echte lokale Modell. Der native Bestätigungsdialog und der LinkedIn-Editor selbst gehören nicht zum Test.
