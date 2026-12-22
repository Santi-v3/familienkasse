# Familienkasse

Eine Web-App für die gemeinsame Haushaltskasse einer Familie: Ausgaben eintragen, fair aufteilen, Kassenbons scannen und jederzeit sehen, wer wem wie viel schuldet. Gebaut fürs iPhone und iPad, lässt sich wie eine App auf den Home-Bildschirm legen.

**[Demo mit Beispieldaten ansehen](https://santi-v3.github.io/familienkasse/?demo)**: ohne Anmeldung, nichts wird gespeichert.

<p>
  <img src="docs/uebersicht.jpg" width="200" alt="Übersicht mit Kontostand je Person">
  <img src="docs/aufteilen.jpg" width="200" alt="Ausgabe nach Anteilen und Artikeln aufteilen">
  <img src="docs/ausgaben.jpg" width="200" alt="Liste aller Ausgaben">
  <img src="docs/statistik.jpg" width="200" alt="Statistik nach Monat, Kategorie und Person">
</p>

## Funktionen

- **Ausgaben fair aufteilen:** gleichmäßig, nach Anteilen pro Ausgabe (z. B. Mama 2, Papa 1, Jonas 1), nach festen Beträgen, nach Prozent oder **Artikel für Artikel**
- **Kassenbon scannen:** Händler, Datum, Summe und einzelne Artikel werden direkt auf dem Gerät erkannt, ohne Cloud-KI. Jeder Artikel lässt sich ein- oder ausschließen und bestimmten Personen zuordnen.
- **Wer schuldet wem:** Kontostand je Person und ein Vorschlag mit möglichst wenigen Ausgleichszahlungen. Antippen trägt die Zahlung ein.
- **Fotos und Notizen** zu jeder Ausgabe (Bons, Garantiebelege, Hinweise)
- **Statistik:** Ausgaben pro Monat, nach Kategorie, pro Person (bezahlt und Anteil), größte Posten
- **Gruppen** wie „Haushalt“ oder „Urlaub 2026“, Suche und Filter, Export als CSV für Excel
- **Live für alle:** Änderungen erscheinen sofort auf allen Geräten der Familie
- **Sicher:** Anmeldung per E-Mail. Familien treten mit einem Einladungscode bei, und jede Familie sieht nur ihre eigenen Daten.

## Technik

| Bereich | Umsetzung |
|---|---|
| Oberfläche | HTML, CSS und JavaScript ohne Framework und ohne Build-Schritt. Mobile first, als PWA installierbar, Dark Mode |
| Daten und Login | [Supabase](https://supabase.com): PostgreSQL mit Row Level Security, Auth, Realtime und Storage |
| Bon-Scan | [Tesseract.js](https://tesseract.projectnaptha.com/) (OCR im Browser) plus eigener Parser für deutsche Kassenbons (`backend.js`, `parseReceipt`) |
| Hosting | GitHub Pages, kostenlos |
| Betrieb | GitHub Action, die das kostenlose Supabase-Projekt aktiv hält |

**Aufbau**

- `app.js`: Oberfläche und Rechenlogik
  - Aufteilung mit Cent-genauer Rundung nach dem Verfahren des größten Rests
  - Aufteilung nach Artikeln mit gewichteten Anteilen
  - Schuldenausgleich mit einem Greedy-Verfahren für möglichst wenige Zahlungen
- `backend.js`: Anbindung an Supabase hinter einer kleinen Dokument-Schnittstelle (`collection().onSnapshot()`, `doc().set()`), dazu Login, Einladungscodes, private Fotos, OCR und Demo-Modus
- `supabase.sql`: Tabellen, Zugriffsregeln (RLS), Funktionen für Familie anlegen und beitreten, Foto-Speicher

Alle Beträge werden intern in Cent gespeichert, damit keine Rundungsfehler durch Kommazahlen entstehen.

## Einrichtung (ca. 15 Minuten, kostenlos)

1. **Supabase-Projekt anlegen:** Auf [supabase.com](https://supabase.com) mit GitHub anmelden und ein neues Projekt anlegen. Tarif *Free*, Region *Central EU (Frankfurt)*.
2. **Datenbank einrichten:** Im Projekt den *SQL Editor* öffnen und auf *New query* klicken. Den Inhalt von [`supabase.sql`](supabase.sql) einfügen und *Run* drücken.
3. **Zugangsdaten eintragen:** Unter *Project Settings → API* die *Project URL* und den *Publishable key* (früher *anon public key*) kopieren und in [`config.js`](config.js) eintragen.
4. **Login einstellen:** Unter *Authentication → URL Configuration* als *Site URL* die Adresse der App eintragen, z. B. `https://santi-v3.github.io/familienkasse/`.
5. **Veröffentlichen:** Im GitHub-Repository unter *Settings → Pages* bei *Source* „Deploy from a branch“ wählen, Branch `main`, Ordner `/ (root)`. Nach etwa einer Minute ist die App online.
6. **Aufs iPhone legen:** Die Adresse in Safari öffnen, dann *Teilen → Zum Home-Bildschirm*. Danach über das neue Symbol anmelden: Die Home-Bildschirm-App hat einen eigenen Speicher und bleibt dauerhaft angemeldet.
7. **Familie einladen:** Selbst registrieren und „Neue Familienkasse anlegen“ wählen. Im Tab *Familie* die Einladung kopieren und per WhatsApp verschicken.
8. **Registrierung schließen:** Wenn alle dabei sind, unter *Authentication → Sign In / Providers* die Option *Allow new users to sign up* ausschalten.

> Der öffentliche Schlüssel (Publishable/anon) in `config.js` ist dafür gedacht, öffentlich zu sein. Die Daten schützt die Datenbank selbst über Row Level Security: Ohne Einladungscode sieht niemand fremde Daten.

## Lokal starten

```bash
python3 -m http.server 8000
# dann http://localhost:8000/?demo öffnen
```

## Entstehung

Mit Unterstützung von KI (Claude) entwickelt.

## Lizenz

MIT
