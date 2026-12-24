/* App-Info für Admins: wo die Daten liegen, wer sie sehen kann und was andere Dienste bekommen. Pures Modul, gezeichnet in admin.js.
   Ändert sich etwas daran, hier anpassen, samt Datum. Der Test meldet sich, wenn ein neuer Dienst dazukommt oder eine Frist nicht mehr stimmt. */

export const CHECKED = '24.12.2026';

const and = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : names[0] || '');

/**
 * @param {{ group?: string, names?: string[], admins?: number, signupOpen?: boolean }} o
 *   names: wer in der offenen Gruppe ein Konto hat; admins und signupOpen fehlen, solange sie nicht geladen sind
 * @returns {{ title: string, foot?: string, rows: { title: string, text: string }[] }[]}
 */
export function appInfo({ group = '', names = [], admins, signupOpen } = {}) {
  const row = (title, text) => ({ title, text });
  return [
    { title: 'Wo eure Daten liegen', foot: 'Supabase ist der Anbieter der Datenbank. Die Firma sitzt in Singapur, euer Server steht in Deutschland. Laut Supabase sind die Daten dort und auf dem Weg dorthin verschlüsselt.', rows: [
      row('Einträge und Nachrichten', 'In der Datenbank bei Supabase, auf einem Server in Frankfurt.'),
      row('Fotos und Belege', 'Auch bei Supabase in Frankfurt. Ohne Anmeldung kommt niemand an sie heran.'),
      row('E-Mail und Passwort', 'Ebenfalls dort. Das Passwort ist so gespeichert, dass es niemand lesen kann, auch du nicht.'),
      row('Sicherung', 'Jede Woche in derselben Datenbank, ohne Fotos. Alte Fassungen bleiben 90 Tage.'),
      row('Auf jedem Handy', 'Eine Kopie der Einträge, damit die App auch ohne Internet startet. Beim Abmelden wird sie gelöscht.'),
      row('Programm der App', 'Öffentlich auf GitHub, aber ohne eure Daten.'),
    ] },
    { title: 'Wer Zugriff hat', foot: signupOpen ? 'Die Registrierung ist offen: Fremde können ein Konto anlegen, kommen aber ohne euren Einladungslink in keine eurer Gruppen.' : '', rows: [
      ...(group ? [row(`Gruppe „${group}“`, `${and(names) || 'Niemand'} ${names.length > 1 ? 'sehen' : 'sieht'} alle Einträge, Fotos und Nachrichten der Gruppe und ${names.length > 1 ? 'können' : 'kann'} Einträge ändern.`)] : []),
      row('Alle anderen', 'Nichts. Auch wer ein Konto hat, sieht nur die eigenen Gruppen. Das prüft die Datenbank bei jedem Zugriff.'),
      row('Admin-Dashboard', `Zeigt nur Zahlen, keine Einträge. ${admins === undefined ? '' : admins === 1 ? 'Das sieht nur dein Konto.' : `Das sehen ${admins} Konten.`}`.trim()),
      row('Dein Supabase-Konto', 'Wer sich dort anmelden kann, sieht und ändert alles, auch in fremden Gruppen. Nur Passwörter nicht. Schütze es darum mit der Zwei-Faktor-Anmeldung.'),
      row('Dein GitHub-Konto', 'Das Programm lesen kann jeder. Ändern kann es nur, wem du es auf GitHub erlaubst.'),
      row('Supabase selbst', 'Laut Supabase sehen Mitarbeiter nur so viel, wie ihre Arbeit verlangt, und jeder Zugriff wird festgehalten.'),
      row('Claude', 'Der tägliche Wächter liest nur Meldungen aus „Fehler oder Wunsch melden“. Arbeitet Claude in deinem Auftrag an der Datenbank, sieht Claude so viel wie dein Supabase-Konto.'),
    ] },
    { title: 'Was andere Dienste bekommen', foot: 'Keine Werbung und kein Tracking. Kassenbons liest das Handy selbst, dafür geht kein Foto an einen anderen Dienst.', rows: [
      row('Cloudflare', 'Die KI hinter Einsteins Chat. Bekommt nur etwas, wenn jemand ihn fragt: die Frage und die Einträge, die er dafür braucht, nie Fotos oder Nachrichten. Laut Cloudflare wird das danach nicht aufgehoben und nicht zum Lernen benutzt.'),
      row('Apple', 'Stellt die Mitteilungen zu. Der Text ist verschlüsselt, Apple kann ihn nicht lesen.'),
      row('GitHub und jsDelivr', 'Liefern das Programm der App aus. Sie sehen dabei die Internet-Adresse des Handys, aber keine Einträge.'),
    ] },
    { title: 'Was beim Löschen passiert', rows: [
      row('Eintrag', 'Ist sofort weg. In der Sicherung bleibt er noch etwa drei Monate.'),
      row('Gruppe', 'Lässt sich 7 Tage lang zurückholen. Danach ist sie endgültig weg, samt Fotos und Sicherung.'),
      row('Konto', 'E-Mail, Passwort und Profil sind sofort weg. Der Name bleibt an den Einträgen der Gruppe stehen, sonst stimmt die Abrechnung nicht mehr.'),
    ] },
  ];
}
