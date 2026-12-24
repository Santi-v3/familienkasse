# Familienkasse

<img src="icons/icon-192.png" width="96" align="right" alt="Einstein, der Kater mit Goldkette, ist das App-Symbol">

Eine Web-App im Stil von iOS für die gemeinsame Haushaltskasse einer Familie. Man trägt Ausgaben ein, teilt sie fair auf, scannt Kassenbons und sieht jederzeit, wer wem wie viel schuldet. Die App ist für iPhone und iPad gebaut und lässt sich wie eine App auf den Home-Bildschirm legen. Sie läuft dann im Vollbild und bleibt angemeldet. Große Schrift und klare Beschriftungen machen sie auch für ältere Familienmitglieder leicht bedienbar.

<p>
  <img src="docs/willkommen.jpg" width="160" alt="Begrüßung durch Einstein mit Neuigkeiten">
  <img src="docs/uebersicht.jpg" width="160" alt="Übersicht mit eigenem Stand">
  <img src="docs/abrechnung.jpg" width="160" alt="Monatsabrechnung mit Kindergeld">
  <img src="docs/aufteilen.jpg" width="160" alt="Aufteilung nach Anteilen und Artikeln">
  <img src="docs/nachrichten.jpg" width="160" alt="Nachrichten zu einer Ausgabe">
  <img src="docs/statistik.jpg" width="160" alt="Statistik zum Blättern">
  <img src="docs/chat.jpg" width="160" alt="Chat mit Einstein über die Ausgaben">
  <img src="docs/einstellungen.jpg" width="160" alt="Einstellungen mit Profil">
</p>

## Funktionen

- **Fair aufteilen:** gleichmäßig, nach Anteilen (z. B. Mama 2, Papa 1, Jonas 1, für jede Ausgabe neu einstellbar), nach festen Beträgen oder **Artikel für Artikel**. Jeder Artikel lässt sich ein- oder ausschalten und bestimmten Personen zuordnen.
- **Kassenbon scannen:** Händler, Datum, Summe und einzelne Artikel werden direkt auf dem Gerät erkannt. Es läuft kein KI-Dienst, und das Foto verlässt das Gerät nur als Beleg in eurer Datenbank.
- **Nachrichten zu jeder Ausgabe:** kurz nachfragen oder etwas anmerken, direkt am Eintrag. Alle lesen mit, Ungelesenes steht auf der Übersicht, und aufs Handy kommt eine Mitteilung.
- **Wer schuldet wem:** Jeder sieht seinen Stand und direkt daneben, an wen er zahlt. Auf Wunsch fasst die App Schulden über mehrere Personen zusammen.
- **Monatsabrechnung:** erklärt jeden Stand: Anfang, ausgelegt, eigener Anteil, Geldbewegungen, Ende. Monat für Monat zum Blättern.
- **Geldübergabe und Geldeingang:** Geld zurückgeben, oder Geld verrechnen, das bei jemand anderem ankommt (z. B. Kindergeld bei Mama, das dem Kind gehört).
- **Daueraufträge** für Geld, das jeden Monat gleich kommt oder geht, z. B. Kindergeld, mit festem Tag und optionalem Ende. Eine Erhöhung gilt „ab diesem Monat“, frühere Monate bleiben unverändert.
- **Statistik:** animierter Ring nach Personen und der Verlauf in denselben Farben, für Monat, Jahr oder gesamt. Personen lassen sich an- und abwählen, z. B. nur Mama und Papa zusammen
- **Einstein**, der Hauskater und das Maskottchen: miaut beim Öffnen (echte Aufnahme), zeigt, was sich seit dem letzten Besuch geändert hat, klatscht zum Öffnen auf den Finger, der den Knopf hält, jubelt, wenn alle Schulden beglichen sind, und erklärt Stand und Statistik in einfachen Sätzen. Tippt man ihn an, redet er weiter, meist über Würstchen. Diese Sätze entstehen nach festen Regeln auf dem Gerät. In den Einstellungen abschaltbar.
- **Einstein fragen:** Von oben nach unten ziehen, und der Chat ist da: „Wie viel haben wir im Oktober bei Edeka ausgegeben?“, „Was schulde ich Papa?“, „Wie scanne ich einen Bon?“ Eine kostenlose KI versteht die Frage und schlägt mit Werkzeugen nach, die nur lesen können. Neue Einträge kennt er sofort. Ohne Internet oder ohne KI antworten feste Regeln. Und weil er ein Kater ist, fragt er zwischendurch nach Würstchen.
- **Begleichen:** den letzten Monat, alles bis heute oder einen freien Zeitraum abrechnen und alle Zahlungen mit einem Tipp eintragen. Wer den Oktober erst im November bezahlt, startet trotzdem bei null in den November. Auf Wunsch erinnert die App an einem festen Tag im Monat.
- **Übliche Anteile:** Wer z. B. für ein Kind mitzahlt, bekommt in jeder neuen Ausgabe von selbst zwei Anteile.
- **Mitteilungen** aufs Handy, wenn einen ein neuer Eintrag betrifft, und Erinnerungen an offene Beträge
- **Gruppen mit Einladungslink:** Link antippen, Konto erstellen, dabei. Eine offene Einladung merkt sich das Konto, auch nach einem Neustart. Jedes Konto ist fest mit genau einer Person der Gruppe verbunden. Man kann in mehreren Gruppen sein, z. B. Familie und WG.
- **Profil** mit Name, Foto und Farbe. Es gehört zum Konto, gilt in allen Gruppen und bleibt, auch wenn man eine Gruppe verlässt oder löscht. Ohne Gruppe bleibt man angemeldet und in der App.
- **Nichts geht aus Versehen verloren:** Gelöschte Gruppen lassen sich 7 Tage lang zurückholen. Dazu sichert die Datenbank jeden Sonntag, was neu oder geändert ist, und hebt alte Fassungen 90 Tage auf.
- **Läuft auch im Funkloch:** startet mit den letzten Daten, neue Einträge werden später nachgereicht
- **Hilfe-Bereich:** Fehler und Wünsche melden, mit Status und Antwort
- **Fotos, Notizen, Anlässe (z. B. „Urlaub“), Suche, Filter, Export als CSV**
- **Sicher:** Anmeldung per E-Mail und Beitritt nur mit Einladungslink, der sich jederzeit erneuern lässt. Die Datenbank erzwingt per Row Level Security, dass jede Gruppe nur ihre eigenen Daten sieht, und per Trigger, dass niemand das Profil eines anderen ändert, in seinem Namen schreibt oder sich als jemand anderes ausgibt.
- **Bedienbar für alle:** Die Schrift folgt der iPhone-Einstellung „Textgröße“ (Dynamic Type). Dazu gibt es Dunkelmodus, große Tippflächen und Wischgesten wie auf dem iPhone und Bedienung per Tastatur und Screenreader.

## Technik

| Bereich | Umsetzung |
|---|---|
| Oberfläche | HTML, CSS und JavaScript-Module ohne Framework und ohne Build-Schritt. Eigenes Designsystem nach Apples Human Interface Guidelines, als PWA installierbar |
| Daten & Login | [Supabase](https://supabase.com): PostgreSQL mit Row Level Security, Auth, Realtime und Storage |
| Bon-Scan | [Tesseract.js](https://tesseract.projectnaptha.com/) (OCR im Browser) und ein eigener Parser für deutsche Kassenbons |
| Einsteins Chat | Offenes KI-Modell über [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/) im Gratis-Kontingent, angebunden über eine Supabase Edge Function |
| Qualität | Unit-Tests mit `node:test`, ESLint, GitHub Actions |
| Hosting | GitHub Pages (kostenlos). Ein geplanter Workflow hält das kostenlose Supabase-Projekt aktiv. |

### Aufbau

```
index.html      App-Gerüst, dazu ein Rettungsschirm, falls die App nicht startet
styles.css      Designsystem im iOS-Stil (hell/dunkel, Dynamic Type)
sw.js           Service Worker: App-Dateien offline, Mitteilungen
js/
  app.js        Einstieg: Navigation, Aktionen, Start
  state.js      zentraler Zustand und abgeleitete Werte
  views.js      Übersicht, Einträge, Gruppe       stats.js      Statistik
  settings.js   Einstellungen und Profil          support.js    Hilfe, Fehlerberichte
  editor.js     Ausgabe, Aufteilung, Bon-Scan     detail.js     Detailansicht mit Nachrichten
  messages.js   Nachrichten schreiben, Gelesenes merken
  transfer.js   Geldübergabe, Geldeingang         statement.js  Monatsabrechnung
  recurring.js  Daueraufträge in der Oberfläche   push.js       Mitteilungen
  settlement.js Monat oder Zeitraum begleichen, Abrechnungstag
  ui.js         iOS-Bausteine: Sheet, Alert, Action Sheet, Toast
  greeting.js   Begrüßung: Miauen, Neuigkeiten    story.js      was neu ist, seit man weg war
  talk.js       Einstein antippen: er redet      swipe.js      Wischgesten (schließen, zurück, Chat)
  chat.js       Einsteins Chat
  clap.js       Knopf halten: er klatscht ab     cheer.js      alle quitt: er jubelt
  gate.js       Anmelden, Einladung annehmen
  backend.js    Supabase: Start, Gruppen, Daten, Fotos
  money.js      Rechenlogik          \
  settle.js     Zeitraum begleichen   |
  series.js     Daueraufträge         |
  receipt.js    Bon-Parser            | pur und
  scanimage.js  Bon-Foto aufbereiten  | getestet
  guess.js      Titel vorschlagen     |
  thread.js     Nachrichten sortieren |
  einstein.js   Sätze von Einstein    |
  ai.js         Gespräch mit der KI   |
  lookup.js     Werkzeuge der KI      |
  answers.js    Antworten ohne KI     |
  help.js       was die App kann      |
  limits.js     Auslastung, Grenzen   |
  store.js      Cache, Warteschlange /
  ring.js       Ring: oben rechnen (getestet), unten zeichnen und animieren
  admin.js      Admin-Dashboard: Speicher, Kosten, GitHub (nur für Admin-Konten)
  appinfo.js    App-Info: wo die Daten liegen, wer Zugriff hat (pur, getestet)
supabase.sql    Tabellen, Zugriffsregeln (RLS), Funktionen
supabase/functions/notify/   Versand der Mitteilungen (Web Push ohne Bibliotheken)
supabase/functions/cleanup/  löscht Gruppen nach 7 Tagen endgültig, samt Fotos
supabase/functions/einstein/ verbindet den Chat mit der KI, ohne etwas zu speichern
supabase/functions/reset-link/  Link für vergessene Passwörter
tools/          erzeugt Maskottchen, App-Symbole und Anleitungsvideo
tests/          Tests, auch gegen das Prüfbeispiel aus RFC 8291; app/ startet die App mit erfundener Familie
```

### Ein paar Details

- **Beträge in Cent:** Alle Beträge sind ganze Cent, so entstehen keine Rundungsfehler durch Kommazahlen. Aufgeteilt wird nach dem Verfahren des größten Rests (Hare-Niemeyer). Dadurch ergeben die Anteile immer exakt den Gesamtbetrag.
- **Artikel-Aufteilung:** Gerundet wird erst am Ende. Die Differenz zwischen Artikelsumme und Bon-Betrag, etwa durch Rabatt oder Pfand, wird anteilig verteilt.
- **Abrechnung nach Zeitraum:** Eine Zahlung aus einer Abrechnung merkt sich, wofür sie ist, und zählt zu diesem Zeitraum. Spätere Zahlungen ohne Abrechnung tilgen zuerst alte Schulden. Die Kennung ist auf jedem Gerät dieselbe: Tippen zwei gleichzeitig, entsteht nichts doppelt.
- **Eine KI, die nicht rechnet:** Sie bekommt keinen Zugriff auf die Datenbank, sondern sechs Werkzeuge, die auf dem Gerät nachschlagen und mit denselben Funktionen rechnen wie der Rest der App. Danach prüft die App, ob jeder Betrag der Antwort aus der Kasse stammt. Wenn nicht, muss die KI noch einmal nachsehen, und bleibt sie dabei, steht ein Hinweis darunter. Ein Werkzeug zum Ändern gibt es nicht, darum richtet auch ein Eintrag mit versteckten Anweisungen nichts an.
- **Schlecht lesbare Bons:** Das Foto wird aufbereitet und, wenn nötig, gedreht mehrfach gelesen. Ist die Summe nicht sicher lesbar, bleibt der Betrag leer, statt falsch dazustehen.
- **Daueraufträge ohne Server-Job:** Jede Wiederholung hat eine feste ID (`<Vorlage>~<JJJJ-MM>`) und wird nur angelegt, wenn es sie noch nicht gibt. Zwei Geräte gleichzeitig erzeugen deshalb keine Duplikate.
- **Nichts geht verloren:** Änderungen erscheinen sofort. Ohne Internet warten sie in einer Warteschlange, die einen Neustart übersteht. Lehnt der Server etwas ab, wird es zurückgenommen und gemeldet, nicht endlos wiederholt.
- **Keine Anmelde-Schleife:** Ein Funkloch meldet niemanden ab, jede Anfrage hat ein Zeitlimit, und die App lädt nie zweimal kurz hintereinander von selbst neu.

## Einrichtung (ca. 15 Minuten, kostenlos)

1. **Supabase-Projekt anlegen:** Auf [supabase.com](https://supabase.com) mit GitHub anmelden und ein neues Projekt anlegen. Tarif *Free*, Region *Central EU (Frankfurt)*.
2. **Datenbank einrichten:** Im *SQL Editor* den Inhalt von [`supabase.sql`](supabase.sql) einfügen und auf *Run* drücken. Nach Updates das Skript einfach erneut ausführen, vorhandene Daten bleiben erhalten.
3. **Zugangsdaten eintragen:** Unter *Project Settings → API Keys* die *Project URL* und den *Publishable key* kopieren und in [`config.js`](config.js) eintragen. Der Schlüssel darf öffentlich sein.
4. **Login einstellen:**
   - Unter *Authentication → Sign In / Providers → Email* die Option *Confirm email* ausschalten. Der Gratis-Mailversand erreicht nur Teammitglieder.
   - Unter *URL Configuration* die Adresse der App als *Site URL* und als *Redirect URL* eintragen.
5. **Veröffentlichen:** *Settings → Pages* öffnen und *Deploy from a branch* mit `main` und `/ (root)` wählen.
6. **Mitteilungen einrichten** (optional): Unter *Edge Functions* auf *Deploy a new function → Via Editor*, als Namen `notify` eingeben, den Inhalt von [`supabase/functions/notify/index.ts`](supabase/functions/notify/index.ts) einfügen und *Deploy* drücken. Die Schlüssel erzeugt die Funktion selbst. Auf dem iPhone klappt es ab iOS 16.4 in der App vom Home-Bildschirm. Für die Erinnerung am Abrechnungstag in den Einstellungen der Funktion *Verify JWT* ausschalten (sie prüft jeden Aufruf selbst) und im *SQL Editor* einmal ausführen: `select public.schedule_reminders('https://DEIN-PROJEKT.supabase.co');`
7. **Passwort-Hilfe einrichten** (optional): Genauso die Funktion `reset-link` anlegen, mit dem Inhalt von [`supabase/functions/reset-link/index.ts`](supabase/functions/reset-link/index.ts). Der Gratis-Mailversand von Supabase erreicht nur Teammitglieder. Hat jemand das Passwort vergessen, erstellt der Admin damit im Dashboard einen Link und verschickt ihn selbst.
8. **Aufräumen einrichten:** Ebenso die Funktion `cleanup` anlegen, mit dem Inhalt von [`supabase/functions/cleanup/index.ts`](supabase/functions/cleanup/index.ts), und in ihren Einstellungen *Verify JWT* ausschalten (sie prüft den Aufruf selbst). Dann im *SQL Editor*: `select public.schedule_cleanup('https://DEIN-PROJEKT.supabase.co');`. Sie löscht Gruppen samt Fotos endgültig, wenn die 7 Tage zum Zurückholen vorbei sind.
9. **Einsteins Chat einrichten** (optional, kostenlos): Ohne diesen Schritt antwortet Einstein nach festen Regeln.
   - Bei [Cloudflare](https://dash.cloudflare.com/sign-up) ein kostenloses Konto anlegen. Dort *Workers AI → Use REST API* öffnen, *Create a Workers AI API Token* wählen und den Schlüssel sowie die *Account ID* kopieren.
   - In Supabase die Funktion `einstein` anlegen, mit dem Inhalt von [`supabase/functions/einstein/index.ts`](supabase/functions/einstein/index.ts).
   - Unter *Edge Functions → Secrets* beides eintragen: `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID`.
   - Gratis sind 10.000 „Neurons“ am Tag. Sind sie aufgebraucht, lehnt Cloudflare im Gratis-Tarif weitere Fragen bis zum nächsten Tag ab, statt etwas zu berechnen. Laut [Cloudflare](https://developers.cloudflare.com/workers-ai/platform/data-usage/) werden die Inhalte nicht zum Trainieren verwendet und nach der Antwort nicht aufbewahrt.
10. **Familie einladen:**
   - Konto erstellen und eine Gruppe anlegen.
   - Im Tab *Gruppe* auf *Mitglied einladen* tippen und den Link verschicken.
   - Wenn alle dabei sind, die Registrierung in Supabase schließen: *Allow new users to sign up* ausschalten.
11. **Admin-Dashboard (optional):** Nach dem Erstellen des eigenen Kontos im *SQL Editor* ausführen: `insert into public.admins select id from auth.users where email = 'DEINE ADRESSE';`. Danach steht es unten in den Einstellungen, nur bei diesem Konto.

## Entwickeln

```bash
node tests/app/server.js        # App mit erfundener Familie, ohne Anmeldung: http://localhost:8000
npm test                        # Tests
npx eslint .                    # Code-Prüfung
```

## Entstehung

Mit Unterstützung von KI (Claude) entwickelt.

## Lizenz

MIT
