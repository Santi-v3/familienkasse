# Familienkasse

Eine Web-App im Stil von iOS für die gemeinsame Haushaltskasse einer Familie. Man trägt Ausgaben ein, teilt sie fair auf, scannt Kassenbons und sieht jederzeit, wer wem wie viel schuldet. Die App ist für iPhone und iPad gebaut und lässt sich wie eine App auf den Home-Bildschirm legen. Sie läuft dann im Vollbild und bleibt angemeldet. Große Schrift und klare Beschriftungen machen sie auch für ältere Familienmitglieder leicht bedienbar.

**[Demo mit Beispieldaten ansehen](https://santi-v3.github.io/familienkasse/?demo)**: ohne Anmeldung, nichts wird gespeichert.

<p>
  <img src="docs/uebersicht.jpg" width="200" alt="Übersicht mit eigenem Kontostand">
  <img src="docs/aufteilen.jpg" width="200" alt="Ausgabe nach Anteilen und Artikeln aufteilen">
  <img src="docs/ausgaben.jpg" width="200" alt="Liste aller Ausgaben mit Suche und Filtern">
  <img src="docs/statistik.jpg" width="200" alt="Statistik nach Monat und Kategorie">
</p>

## Funktionen

- **Fair aufteilen:** gleichmäßig, nach Anteilen (z. B. Mama 2, Papa 1, Jonas 1, für jede Ausgabe neu einstellbar), nach festen Beträgen oder **Artikel für Artikel**. Jeder Artikel lässt sich ein- oder ausschalten und bestimmten Personen zuordnen.
- **Kassenbon scannen:** Händler, Datum, Summe und einzelne Artikel werden direkt auf dem Gerät erkannt. Es läuft kein KI-Dienst, und das Foto verlässt das Gerät nur als Beleg in eurer Datenbank.
- **Wer schuldet wem:** Die App zeigt deinen eigenen Stand groß an, dazu den Kontostand jeder Person und einen Vorschlag mit möglichst wenigen Ausgleichszahlungen. Ein Tipp trägt die Zahlung ein.
- **Daueraufträge:** Miete, Strom oder Abos legt man einmal mit „Jeden Monat“ an, danach werden sie automatisch eingetragen. Einzelne Monate lassen sich löschen.
- **Fotos und Notizen** zu jeder Ausgabe, etwa für Bons, Garantiebelege oder Hinweise
- **Statistik:** Monatsverlauf, Kategorien, bezahlt und Anteil pro Person, größte Ausgaben
- **Gruppen** wie „Haushalt“ oder „Urlaub 2026“, dazu Suche und Filter
- **Teilen über das iPhone-Menü:** Einladung samt Installations-Anleitung, Anleitungs-Video, Export als CSV-Tabelle
- **Live für alle:** Änderungen erscheinen sofort auf allen Geräten der Familie
- **Sicher:** Anmeldung per E-Mail und Beitritt nur mit Einladungscode. Die Datenbank erzwingt per Row Level Security, dass jede Familie nur ihre eigenen Daten sieht.
- **Bedienbar für alle:** Die Schrift folgt der iPhone-Einstellung „Textgröße“ (Dynamic Type). Dazu gibt es Dunkelmodus, große Tippflächen und Bedienung per Tastatur und Screenreader.

## Technik

| Bereich | Umsetzung |
|---|---|
| Oberfläche | HTML, CSS und JavaScript-Module ohne Framework und ohne Build-Schritt. Eigenes Designsystem nach Apples Human Interface Guidelines, als PWA installierbar |
| Daten & Login | [Supabase](https://supabase.com): PostgreSQL mit Row Level Security, Auth, Realtime und Storage |
| Bon-Scan | [Tesseract.js](https://tesseract.projectnaptha.com/) (OCR im Browser) und ein eigener Parser für deutsche Kassenbons |
| Qualität | Unit-Tests mit `node:test`, ESLint, GitHub Actions |
| Hosting | GitHub Pages (kostenlos). Ein geplanter Workflow hält das kostenlose Supabase-Projekt aktiv. |

### Aufbau

```
index.html            App-Gerüst (Navigationsleiste, Tabs, Dialoge)
styles.css            Designsystem im iOS-Stil (hell/dunkel, Dynamic Type)
js/
  app.js              Einstieg: Navigation, Aktionen, Start, Daueraufträge nachtragen
  state.js            zentraler Zustand und abgeleitete Werte
  views.js            die vier Tabs: Übersicht, Ausgaben, Statistik, Familie
  editor.js           Ausgabe anlegen/bearbeiten, Aufteilung, Bon-Scan, Fotos
  detail.js           Detailansicht, Ausgleichszahlungen
  ui.js               iOS-Bausteine: Sheet, Alert, Action Sheet, Toast
  money.js            Rechenlogik (pur, getestet)
  receipt.js          Bon-Parser (pur, getestet)
  backend.js          Supabase-Anbindung hinter einer kleinen Dokument-Schnittstelle, Demo-Modus
  install.js          animierte Anleitung „Zum Home-Bildschirm“
tests/                Tests für Rechenlogik und Bon-Parser
supabase.sql          Tabellen, Zugriffsregeln (RLS), Funktionen, Foto-Speicher
media/                Anleitungs-Video (aufgenommen mit tools/record-video.js)
```

### Ein paar Details

- **Beträge in Cent:** Alle Beträge sind ganze Cent, so entstehen keine Rundungsfehler durch Kommazahlen. Aufgeteilt wird nach dem Verfahren des größten Rests (Hare-Niemeyer). Dadurch ergeben die Anteile immer exakt den Gesamtbetrag.
- **Artikel-Aufteilung:** Gerundet wird erst am Ende. Die Differenz zwischen Artikelsumme und Bon-Betrag, etwa durch Rabatt oder Pfand, wird anteilig verteilt.
- **Schuldenausgleich:** Ein Greedy-Verfahren schlägt möglichst wenige Überweisungen vor. Der größte Schuldner zahlt an den größten Gläubiger.
- **Daueraufträge ohne Server-Job:** Jede Wiederholung hat eine feste ID (`<Vorlage>~<JJJJ-MM>`). Öffnen zwei Geräte gleichzeitig die App, schreiben beide denselben Eintrag, und es entstehen keine Duplikate. Gelöschte Monate merkt sich die Vorlage.
- **Optimistische Updates:** Änderungen erscheinen sofort und werden bei einem Fehler zurückgenommen. Live-Updates kommen über Supabase Realtime, als Absicherung wird zusätzlich regelmäßig abgeglichen.

## Einrichtung (ca. 15 Minuten, kostenlos)

1. **Supabase-Projekt anlegen:** Auf [supabase.com](https://supabase.com) mit GitHub anmelden und ein neues Projekt anlegen. Tarif *Free*, Region *Central EU (Frankfurt)*.
2. **Datenbank einrichten:** Im *SQL Editor* den Inhalt von [`supabase.sql`](supabase.sql) einfügen und auf *Run* drücken.
3. **Zugangsdaten eintragen:** Unter *Project Settings → API Keys* die *Project URL* und den *Publishable key* kopieren und in [`config.js`](config.js) eintragen. Der Schlüssel darf öffentlich sein.
4. **Login einstellen:**
   - Unter *Authentication → Sign In / Providers → Email* die Option *Confirm email* ausschalten. Der Gratis-Mailversand erreicht nur Teammitglieder.
   - Unter *URL Configuration* die Adresse der App als *Site URL* und als *Redirect URL* eintragen.
5. **Veröffentlichen:** *Settings → Pages* öffnen und *Deploy from a branch* mit `main` und `/ (root)` wählen.
6. **Familie einladen:**
   - Registrieren und „Neue Familienkasse anlegen“ wählen.
   - Im Tab *Familie* auf *Einladung senden* tippen.
   - Wenn alle dabei sind, die Registrierung in Supabase schließen: *Allow new users to sign up* ausschalten.

## Entwickeln

```bash
python3 -m http.server 8000     # dann http://localhost:8000/?demo öffnen
npm test                        # Tests
npx eslint .                    # Code-Prüfung
```

## Entstehung

Mit Unterstützung von KI (Claude) entwickelt.

## Lizenz

MIT
