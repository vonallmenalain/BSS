# Bischofschaft

Progressive Web App für die administrativen Aufgaben einer Bischofschaft:
Sitzungen mit Traktanden- und Pendenzenliste, Programm der
Abendmahlsversammlung, Berufungsverwaltung und Mitgliederdaten.

- **Produktion:** [bss.alae.app](https://bss.alae.app) (Netlify)
- **Konzept:** [`docs/KONZEPT.md`](docs/KONZEPT.md)

---

## Auf einen Blick

| Bereich                   | Was die App leistet                                                                                 |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| **Sitzungen**             | Termin festlegen, Traktanden und Pendenzen sammeln, Sitzungsmodus zum Durchgehen, Protokoll drucken – ständige Pendenzen zuoberst |
| **Pendenzen**             | Was eine Sitzung überstanden hat, ohne erledigt zu werden – alles, das eigene oder das einer bestimmten Person; dazu die ständigen Pendenzen und die Aufgaben der Monatsverantwortung |
| **Notizen**               | Was nicht an eine Sitzung gehört – für alle sichtbar, speichert von selbst                          |
| **Putzplan**              | Die Halbjahrestabelle der Gemeinde als Wochenplan – Grundlage für die Ansage am Sonntag             |
| **Abendmahlsversammlung** | Ganzer Ablauf pro Sonntag: Leitung, Bekanntmachungen, Angelegenheiten, Ansprachen, Musik, Gebet – dazu das Monatsthema, und Ansprachen/Musik/Gebet einzeln abgebbar |
| **Aktivitäten AP's**      | Aktivitätenplan der Priestertumskollegien – öffentlich unter `/ap` zu lesen, geändert nur mit Konto |
| **Berufungen**            | Wer welche Aufgabe hat, gruppiert nach Organisation – und wer keine hat; Stand aus dem LCR          |
| **Mitglieder**            | Stammdaten, Notizen, Suche – gefiltert nach Status, Geschlecht, Organisation (PV, JD/AP, JAE, AE) und Alter, sortiert wonach man will |

**Oben rechts neben dem Profilbild steht der [KI Assistent](#ki-assistent).**
Er beantwortet Fragen zu allem, was in der App steht, und trägt auf Wunsch
gleich ein. Kein Gespräch wird gespeichert.

**Auf jeder Seite oben rechts «Ansicht».** Was die Darstellung betrifft –
welcher Ausschnitt, welche Filter, welche Reihenfolge –, steht dort und
nirgends sonst. Über der Liste bleibt so Platz für die Liste. Am Telefon zieht
das Menü als Blatt von unten auf, ab dem Tablet klappt es unter dem Knopf auf.

**Eine Suche endet nicht am Rand des Filters.** Wo eine Freitextsuche neben
einem Filter steht, führt jede Liste unter dem Ergebnis auf, was sonst noch
passt – siehe [«Weitere Treffer ausserhalb der
Filter»](#weitere-treffer-ausserhalb-der-filter).

Traktandum und Pendenz sind derselbe Datensatz: Was in einer Sitzung offen
bleibt, erscheint automatisch wieder – ohne Umtragen, und in der nächsten
Sitzung unter den **Pendenzen** statt unter den neuen **Traktanden**.

**Ein `@` im Traktandum öffnet die Mitgliederliste.** In Titel und
Beschreibung genügt das Zeichen und der Anfang eines Namens; die Auswahl
setzt den vollen Namen in den Text. Das `@` verschwindet, der Name bleibt
farbig und anklickbar und führt zur Person – und «Zurück» wieder genau zu
dem Punkt, den man gerade gelesen hat. Passt niemand aus der Liste, bleibt
schlicht stehen, was getippt wurde.

**Importe stehen gesammelt unter «Einstellungen → Importe»** und nirgends
sonst. Ein Import ersetzt ganze Bereiche; ein Knopf dafür neben der Arbeit am
einzelnen Eintrag lädt zu Unfällen ein. Was nur beim Einrichten gebraucht
wurde, steht dort abgesetzt als **[Admin-Importe](#admin-importe)** und
erscheint allein im Administrator-Konto.

**Zuunterst in den Einstellungen steht [«Zugriffe»](#zugriffe)** – wer wann in
der App war, von wo aus, und wer was geändert hat. Eine Zeile je Konto, die
Einzelheiten erst beim Ausklappen. Auch das sieht allein das
Administrator-Konto, und zwar nicht bloss in der Oberfläche: Die
Zugriffsregeln geben jedem anderen Konto keine einzige Zeile heraus.

---

## Technik

React 19 · TypeScript · Vite 8 · Tailwind CSS v4 · Firebase (Firestore +
Authentication) · vite-plugin-pwa

---

## Einrichtung

### 1. Repository und Abhängigkeiten

```bash
git clone <repository-url>
cd BSS
npm install
```

### 2. Firebase-Zugangsdaten hinterlegen

```bash
cp .env.example .env
```

Die Werte stehen in der Firebase-Konsole unter
**Projekteinstellungen → Allgemein → Meine Apps → Web-App → SDK-Konfiguration**.

> Diese Schlüssel sind keine Geheimnisse – sie identifizieren nur das Projekt
> und stehen in jeder ausgelieferten Web-App im Klartext. Geschützt werden die
> Daten durch Authentication und die Regeln in `firestore.rules`.

### 3. Firebase-Projekt vorbereiten

In der Firebase-Konsole:

1. **Authentication → Sign-in method → E-Mail/Passwort** aktivieren.
2. **Firestore Database** anlegen (Region: `europe-west6` für Zürich oder
   `eur3` für Multi-Region Europa).

Dann Regeln und Indizes ausrollen:

```bash
npx firebase login
npm run deploy:rules -- --project DEINE-PROJEKT-ID
```

Danach übernimmt das GitHub Actions automatisch – siehe
[Automatisches Ausrollen](#automatisches-ausrollen).

Vor den ersten echten Personendaten fehlt noch ein Handgriff:
**Point-in-time-Recovery einschalten** (ein Befehl, sieben Tage Rückgriff) –
siehe [Sicherung](#sicherung).

### 4. Ersten Benutzer freischalten

Damit sich niemand selbst Zugriff auf Personendaten verschaffen kann, starten
**alle** neuen Konten mit dem Standardzugang – AP-Kalender lesen und «Anti
Doom» (siehe [Neue Konten](#neue-konten)). Beim allerersten Konto gibt es noch
niemanden, der mehr vergeben könnte – dieser eine Schritt läuft deshalb über
die Konsole:

1. In der App registrieren (E-Mail, Passwort, Name).
2. Firebase-Konsole → **Firestore Database** → Sammlung `users` → das eigene
   Dokument öffnen.
3. Feld `role` von `ap_viewer` auf `bishop` ändern.
4. Die App neu laden.

Alle weiteren Konten schaltest du danach in der App frei:
**Einstellungen → Benutzer und Rollen**.

### 5. Starten

```bash
npm run dev          # Entwicklungsserver auf http://localhost:5173
npm run test:import  # Parser, Namensabgleich und Reihenfolge des Ablaufs prüfen
npm run test:rules   # Zugriffsregeln gegen den Emulator prüfen
npm run build        # Produktions-Build nach dist/
npm run preview      # Build lokal prüfen
npm run lint         # ESLint
npx tsc -b           # Typprüfung
```

---

## Netlify

Das Repository enthält bereits eine `netlify.toml` mit Build-Befehl,
SPA-Weiterleitung, Sicherheits-Headern und Cache-Regeln.

Zu erledigen ist nur eines: Unter **Site configuration → Environment
variables** dieselben sechs `VITE_FIREBASE_*`-Variablen eintragen wie in der
lokalen `.env`. Ohne sie zeigt die App einen Hinweis statt des Anmeldeformulars.

Zusätzlich in der Firebase-Konsole unter **Authentication → Settings →
Authorized domains** die beiden Domains eintragen:

```
bss.alae.app
bischofschaft.netlify.app
```

Fehlt das, schlägt die Anmeldung in Produktion fehl.

### Dienstkonto für den Kalender-Feed

Serverseitiges gibt es an zwei Stellen, und nur die erste braucht eine
Einrichtung.

Die eine ist der abonnierbare Aktivitätenplan unter `/api/ap.ics` (siehe [Im
eigenen Kalender abonnieren](#im-eigenen-kalender-abonnieren)). Ein
Kalenderprogramm kann sich nirgends anmelden, deshalb meldet sich eine
Netlify-Function stellvertretend bei Firestore an – mit einem Dienstkonto.

Die andere ist `/api/standort` für das [Zugriffsprotokoll](#zugriffe): Sie
gibt dem Browser zurück, von wo aus er gerade zugreift. Sie liest die Angaben
aus den Kopfzeilen, die Netlify ohnehin mitschickt, kennt weder Firestore noch
ein Geheimnis und ist deshalb ohne Zutun einsatzbereit.

1. Firebase-Konsole → **Projekteinstellungen → Dienstkonten** →
   **Neuen privaten Schlüssel generieren**. Es lädt eine JSON-Datei herunter.
2. In Netlify unter **Site configuration → Environment variables** eine
   Variable `FIREBASE_SERVICE_ACCOUNT` anlegen und den **ganzen Inhalt** der
   JSON-Datei als Wert einsetzen.
3. Neu ausrollen.

Gehen dabei die Zeilenumbrüche im privaten Schlüssel verloren – das kommt
beim Kopieren vor –, hilft die Base64-Schreibweise; die Function nimmt beide
an:

```bash
base64 -w0 dienstkonto.json
```

> **Dieser Wert ist ein echtes Geheimnis** – anders als die
> `VITE_FIREBASE_*`-Werte, die in jeder ausgelieferten Seite im Klartext
> stehen. Er trägt bewusst kein `VITE_` im Namen: Nur so bleibt er aus dem
> Browser-Bundle heraus. Er gehört nie ins Repository. Ist er einmal
> abhandengekommen, lässt sich der Schlüssel in der Firebase-Konsole
> zurückziehen und ein neuer erzeugen.

Ohne diesen Wert läuft die App vollständig – nur der Kalender antwortet mit
einer Fehlermeldung, der Link für alle wie die vergebenen.

Dasselbe Dienstkonto braucht der Versand der
[Benachrichtigungen](#benachrichtigungen), die Anmeldung zur
Putzplan-Erinnerung (`netlify/functions/putzplan-erinnerung.mts`) und der
Kalender des Putzplans (`netlify/functions/putzplan-ics.mts`); ohne es bleiben
die ersten beiden still, und der Kalender antwortet mit einer Fehlermeldung.
Auch der [KI Assistent](#ki-assistent) braucht es, um seinen Verbrauch zu
zählen.

### Schlüssel für den KI Assistenten

1. Auf <https://platform.claude.com> im Arbeitsbereich **BSS** unter **API
   keys** einen Schlüssel erstellen.
2. In Netlify unter **Site configuration → Environment variables** eine
   Variable `KI_ANTHROPIC_KEY` anlegen, als geheim markieren und den Schlüssel
   als Wert einsetzen.
3. Neu ausrollen.

Der Name ist nicht `ANTHROPIC_API_KEY`, weil Netlify diesen von sich aus
belegt – die Fragen liefen dann über Netlify statt über den eigenen
Arbeitsbereich. Der Schlüssel ist ein echtes Geheimnis wie das Dienstkonto.

`KI_LIMIT_USD` legt fest, bei welchem Betrag der Assistent für den Rest des
Monats Pause macht; ohne Angabe sind es 50 Dollar. Das Limit im Arbeitsbereich
bleibt davon unberührt und gilt zusätzlich.

---

## Automatisches Ausrollen

Änderungen an `firestore.rules` oder `firestore.indexes.json` werden von
GitHub Actions selbst ausgerollt, sobald sie auf `main` landen. Der Workflow
liegt in [`.github/workflows/firestore.yml`](.github/workflows/firestore.yml)
und arbeitet in zwei Schritten:

1. **Prüfen** – startet den Firestore-Emulator und lässt die Tests aus
   `tests/` gegen die Regeln laufen. Das passiert bei jedem Pull Request und
   bei jedem Push.
2. **Ausrollen** – nur bei einem Push auf `main` und nur, wenn Schritt 1 grün
   ist. So kann keine Regel produktiv werden, die den Zugriff auf
   Personendaten öffnet.

Der Reiter **Actions** auf GitHub erlaubt zusätzlich das Ausrollen von Hand
(_Firestore-Regeln → Run workflow_), etwa nach einem Wechsel des Projekts.

### Einmalige Einrichtung

Damit die Action im Namen des Projekts handeln darf, braucht sie ein
Dienstkonto. Das ist einmal aufzusetzen, danach läuft es von selbst.

**1. Schlüssel erzeugen.** Firebase-Konsole → Zahnrad → **Projekteinstellungen**
→ Reiter **Dienstkonten** → **Neuen privaten Schlüssel generieren**. Es lädt
eine JSON-Datei herunter. Diese Datei ist ein echtes Geheimnis – sie gehört
nicht ins Repository und nicht in eine Chat-Nachricht.

**2. Berechtigungen vergeben.** Das frisch erzeugte Konto darf standardmässig
noch keine Regeln ausrollen. In der
[Google-Cloud-Konsole](https://console.cloud.google.com/iam-admin/iam) das
richtige Projekt wählen, in der Liste den Eintrag
`firebase-adminsdk-…@dein-projekt.iam.gserviceaccount.com` suchen, auf das
Stift-Symbol klicken und zwei Rollen ergänzen:

| Rolle                           | Wofür                             |
| ------------------------------- | --------------------------------- |
| **Firebase Rules Admin**        | `firestore.rules` veröffentlichen |
| **Cloud Datastore Index Admin** | Indizes anlegen und ändern        |

**3. Zwei Secrets hinterlegen.** GitHub → Repository → **Settings** →
**Secrets and variables** → **Actions** → **New repository secret**:

| Name                       | Inhalt                                                       |
| -------------------------- | ------------------------------------------------------------ |
| `FIREBASE_SERVICE_ACCOUNT` | der **gesamte** Inhalt der JSON-Datei aus Schritt 1          |
| `FIREBASE_PROJECT_ID`      | die Projekt-ID, derselbe Wert wie `VITE_FIREBASE_PROJECT_ID` |

Beim JSON die komplette Datei einfügen, von der ersten geschweiften Klammer
bis zur letzten. Fehlt eines der beiden Secrets, bricht der Workflow mit einer
Meldung ab, die genau darauf hinweist.

**4. Löschen nicht vergessen.** Die heruntergeladene JSON-Datei vom eigenen
Rechner entfernen, sobald sie in GitHub hinterlegt ist.

### Wenn das Ausrollen scheitert

- _«Missing permissions»_ → Schritt 2 wurde übersprungen oder betraf das
  falsche Dienstkonto.
- _Indizes können nicht gelöscht werden_ → Der Workflow entfernt bewusst keine
  Indizes, die aus `firestore.indexes.json` verschwunden sind. Das wäre ein
  Eingriff, der laufende Abfragen brechen kann, und passiert deshalb nur von
  Hand über die Firebase-Konsole.

---

## Lokale Entwicklung mit Emulatoren

Zum Ausprobieren mit Testdaten – ohne echte Personendaten anzufassen:

```bash
npx firebase emulators:start --only auth,firestore
```

Dann in der `.env` ergänzen:

```
VITE_USE_EMULATOR=true
```

Die App verbindet sich anschliessend mit `127.0.0.1:9099` (Auth) und
`127.0.0.1:8080` (Firestore). Die Oberfläche der Emulatoren liegt auf
<http://127.0.0.1:4000>. Die Sicherheitsregeln aus `firestore.rules` gelten
dort ebenfalls – Änderungen daran lassen sich also lokal prüfen.

### Zugriffsregeln testen

```bash
npm run test:rules
```

Startet den Emulator, führt die Tests aus `tests/` aus und fährt ihn wieder
herunter. Die entscheidende Trennlinie verläuft zwischen `pending` und allen
übrigen Rollen. Geprüft wird deshalb vor allem, dass ein wartendes Konto
nichts liest, nichts schreibt und sich nicht selbst freischalten kann – und
dass umgekehrt jede freigeschaltete Rolle auf denselben Bestand kommt,
einschliesslich Programm der Abendmahlsversammlung, Gebete, Liederliste und
Notizen. Dazu der Standardzugang eines neuen Kontos: dass er genau den
AP-Kalender zum Lesen und «Anti Doom» öffnet, sich beim Anlegen nicht
erweitern lässt und den Hinweis an die Bischofschaft nicht weglassen kann.

Dieselben Tests laufen in der CI, bevor Regeln ausgerollt werden.

### Den Kalender-Feed lokal prüfen

Der abonnierbare Kalender läuft als Netlify-Function und lässt sich gegen den
Emulator ausprobieren, ohne ein Dienstkonto anzulegen:

```bash
npx netlify dev
```

Dazu in der `.env` ergänzen:

```
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
```

Ist dieser Wert gesetzt, spricht die Function mit dem Emulator statt mit dem
Produktivprojekt und braucht kein `FIREBASE_SERVICE_ACCOUNT`. Der Link für
alle geht sofort:

```bash
curl "http://localhost:8888/api/ap.ics"
```

Für einen zugeschnittenen Link vorher in der App einen anlegen
(**Aktivitäten AP's → Abonnieren**) und ihn mitgeben:

```bash
curl "http://localhost:8888/api/ap.ics?token=DEIN-TOKEN"
```

Ohne Token kommt der ganze Plan; ein unbekanntes oder widerrufenes Token
bekommt `404`, ein gültiges den Kalender als `text/calendar`. In der
Produktion ist die Variable nicht gesetzt, und dann führt kein Weg am
Dienstkonto vorbei.

Der Kalender des Putzplans geht genauso, je Gruppe:

```bash
curl "http://localhost:8888/.netlify/functions/putzplan-ics?gruppe=5"
```

---

## Übersicht

Die Startseite besteht aus **Kacheln**: nächste Sitzung, Zahlen, Ansprachen,
Aktivitäten AP's, Geburtstage, eigene Pendenzen. Was jemanden zuerst
interessiert, ist von Person zu Person verschieden – deshalb sagt **Ansicht**
oben rechts, was davon erscheint:

- **Begrüssung und Gemeinde** ein- oder ausblenden. Abgewählt beginnt die Seite
  gleich mit der ersten Kachel – am Telefon zwei gewonnene Zeilen.
- Je Kachel: **Haken** blendet ein, die **Pfeile** ordnen, und **Haupt / Seite /
  Breit** bestimmt den Platz – die breite Hauptspalte, die schmale daneben oder
  die ganze Breite.
- Wo etwas gezählt wird, steht dort auch, **wie viele** es sein sollen.

Die **Reihenfolge gilt immer**, unabhängig vom Platz: Wer «Nächste Sitzung»
nach oben stellt, findet sie oben – auch als breite Kachel. Die Seite geht die
Liste von oben nach unten durch und beginnt bei jedem Wechsel zwischen «breit»
und «zweispaltig» ein neues Band; nebeneinander steht damit nur, was in der
Liste auch nebeneinander eingereiht ist.

Die Wahl liegt im Browser: Sie gehört zum Gerät, an dem man sitzt, und ist
schon da, bevor der erste Schnappschuss aus Firestore eintrifft.

**Jede Zahl führt auf die Liste, die sie gezählt hat.** _Pendenzen_ öffnet die
Pendenzenliste unter _Pendent_, _Meine_ öffnet sie unter _Meine_, _Ansprachen
offen_ führt zu den Ansprachen. Der Ausschnitt steht dafür in der Adresse
(`/pendenzen?ansicht=meine`); ohne ihn landete «Meine» auf der Liste, die
zuletzt offen war. Dasselbe Ziel hat «Alle anzeigen» in der Kachel **Meine
Pendenzen** – «alle» heisst dort: alle meine.

---

## Weitere Treffer ausserhalb der Filter

**Ein Filter und eine Suche beantworten zwei verschiedene Fragen.** Der Filter
sagt, welchen Ausschnitt man **gerade liest** – die offenen Pendenzen, die
aktiven Mitglieder, die kommenden Wochen des Putzplans. Die Suche fragt
dagegen, **wo etwas steht**, und diese Frage endet nicht am Rand des
Ausschnitts.

Bisher tat sie es doch: Wer unter _Pendent_ nach «Taufe» suchte, bekam nur die
offenen Punkte dazu; dass letztes Jahr schon einmal etwas darüber besprochen
und abgehakt wurde, erfuhr er nicht – er hätte erst den Filter zurückstellen
müssen, um es überhaupt zu ahnen. Dasselbe bei den Mitgliedern: «Meier» blieb
leer, solange nur die Aktiven eingestellt waren und Meier als inaktiv geführt
wird.

**Jetzt steht es darunter.** Sobald etwas im Suchfeld steht, führt die Liste
unter dem Ergebnis einen abgesetzten Abschnitt:

> **Weitere Treffer ausserhalb der Filter** · 3
> Diese Einträge passen zur Suche, werden aber durch die Filter ausgeblendet.

Getrennt durch eine gestrichelte Linie, mit einer Zahl daran und einem Satz,
der **benennt, welcher Filter** es wegnimmt – «weil sie nicht als aktiv geführt
sind», «weil sie in der Vergangenheit liegen», «weil sie jemand anderem
gehören». Die Zeilen selbst sind dieselben wie oben und lassen sich genauso
öffnen und bearbeiten. Sind es viele, kommt der Rest wie überall auf Knopfdruck
nach.

**Ohne Suchbegriff bleibt der Abschnitt weg.** Ein Filter ohne Suche ist genau
das, worum gebeten wurde; alles Weggefilterte darunter aufzuführen hiesse, ihn
wieder aufzuheben.

Das gilt überall, wo eine Freitextsuche neben einem Filter steht:

| Liste                       | Was unter dem Ergebnis erscheint                                                       |
| --------------------------- | -------------------------------------------------------------------------------------- |
| **Pendenzen**               | Was ausserhalb des Ausschnitts liegt – Erledigtes unter _Pendent_, Offenes unter _Erledigt_ – und was einer anderen Person gehört |
| **Mitglieder**              | Wer durch Status, Geschlecht, Organisation oder Alter herausfällt – vor allem die Inaktiven |
| **Berufungen**              | Entlassene Berufungen, andere Organisationen, Personen ausserhalb der Auswahl. Unter _Ohne Berufung_: wer bereits eine hat – mit der Berufung dabei |
| **Sitzungen**               | Sitzungen und Traktanden ausserhalb des gewählten Zeitraums, meist im Archiv           |
| **Putzplan**                | Wochen ausserhalb von _Kommend_ bzw. _Vergangen_ – etwa, wann dieselbe Gruppe zuletzt dran war |
| **Ansprachen → Vorschläge** | Wer durch «nur Aktive», das Mindestalter, ein Jahr oder «nicht anfragen» herausfällt   |
| **Berufungsrunde**          | Zeilen, die der Farbfilter oder «Nur meine» wegnimmt – abgesetzt unter der Tabelle     |
| **`@`-Erwähnung**           | Namen, die nicht in der Vorauswahl der Aktiven stehen, mit dem Vermerk «inaktiv»       |

---

## Sitzungen, Traktanden und Pendenzen

**Sitzungen** in der Seitenleiste. Eine Sitzung wird geplant, gestartet,
durchgeführt und abgeschlossen; danach lässt sich das Protokoll drucken.

**Unter «Anstehend» steht, was noch kommt.** Eine laufende Sitzung immer,
eine abgeschlossene nie: Mit «Abschliessen» wechselt sie im selben Augenblick
unter «Vergangen». Eine geplante bleibt bis zum Ende ihres Tages stehen – hat
sie niemand abgeschlossen, rückt sie am nächsten Tag von selbst nach.

**Spätestens 24 Stunden nach ihrem Beginn schliesst sich eine Sitzung selbst
ab** – gestartet oder nicht, genau so, als hätte jemand «Abschliessen»
gedrückt: Was offen ist, rutscht als Pendenz in die nächste geplante Sitzung.
Das erledigt die App im Hintergrund, sobald jemand mit Vollzugriff sie öffnet
(siehe [`src/hooks/useMeetingUpkeep.ts`](src/hooks/useMeetingUpkeep.ts) und
[`src/lib/meetingUpkeep.ts`](src/lib/meetingUpkeep.ts)). Bleiben mehrere
Sitzungen liegen, kommt die älteste zuerst dran; ihr Offenes wandert so durch
bis in die nächste, die noch bevorsteht.

**Die Liste zeigt auf Wunsch den Inhalt mit** – «Ansicht» oben rechts stellt
je Gruppe ein, ob die Titel genügen oder der ganze Eintrag zu lesen sein soll.
Damit wird die Sitzungsliste zum Programm mehrerer Sitzungen. Ein Griff auf
einen Eintrag öffnet ihn dort in einem Fenster und lässt ihn ändern, ohne dass
die Liste verlassen werden muss; erledigen, verschieben und löschen stehen
darin ebenfalls. Ein «@»-Name im Eintrag führt weiterhin zur Person.

**Wer den Punkt eingetragen hat, steht in der Fusszeile des Fensters** – klein
und grau, links neben «Löschen»: _Erstellt von Alain · 14.08.2026, 19:30_ und,
falls seither jemand daran war, _Zuletzt bearbeitet von Josh · 20.08.2026,
09:12_. Die Frage kommt im Sitzungszimmer regelmässig auf, und sie war bisher
nur im aufgeklappten Eintrag zu beantworten. Blieb der Punkt seit dem Erfassen
unangetastet, steht die zweite Hälfte nicht da – sie sagte zweimal dasselbe.
Bei Einträgen aus der Zeit vor dieser Angabe fehlt der Name des Bearbeiters;
nachträglich lässt sich nicht ermitteln, wer damals getippt hat, und ein
geratener Name wäre schlimmer als keiner.

**Zuoberst stehen die vier Angaben, die zu Beginn festgehalten werden**:
Anwesenheit, Anfangsgebet, Schlussgebet und geistiger Gedanke – je eine Zeile
mit den Konten der Bischofschaft und der Sekretäre als Knöpfe. Ein Griff je
Person, gespeichert wird sofort; ein Fenster dafür gibt es nicht. Bei der
Anwesenheit sind mehrere möglich, bei den übrigen dreien genau eine, und ein
zweiter Griff nimmt die Wahl wieder zurück.

**Eine Person ist ihr Kreis** – zwei Buchstaben in ihrer Farbe, wie überall in
der App (siehe [«Die Farbe einer Person»](#die-farbe-einer-person)). Der Name
steht nicht daneben: In einer Reihe aus fünf Knöpfen sagte er
dasselbe ein zweites Mal und kostete dafür die halbe Breite. Gewählt ist, wer
einen Rand in der Betonfarbe trägt; die übrigen Kreise sind zurückgenommen,
behalten aber ihre Farbe. Ausgeschrieben steht der Name im Tooltip, für
Bildschirmleser und im Ausdruck. Das gilt auch dort, wo eine abgeschlossene
Sitzung bloss noch zu lesen ist.

### Traktandum oder Pendenz

Beides ist derselbe Datensatz, aber nicht dasselbe Wort:

- **Traktandum** – neu auf die Liste gesetzt, in dieser Sitzung zum ersten Mal
  dran.
- **Pendenz** – hat eine frühere Sitzung überstanden, ohne erledigt zu werden.

Der Weg führt nur in eine Richtung. Wird eine Sitzung abgeschlossen, wandert
alles Unerledigte **auf die nächste geplante Sitzung** und ist von da an eine
Pendenz; dort steht es unter **Pendenzen** und nicht unter den neuen
Traktanden. Steht noch keine nächste Sitzung fest, bleibt es im Sammelkorb und
erscheint so lange unter «Pendenzen» – unter «Sitzungen» sagt eine gelbe
Meldung, wie viele Punkte auf eine Sitzung warten. **Sobald die nächste
Sitzung geplant ist, wandert der Sammelkorb von selbst hinein**; niemand muss
dafür die Sitzung öffnen. Zurück in eine Sitzung, aus der ein Punkt eben
verschoben oder in der eine ständige Pendenz eben abgehakt wurde, wandert
dabei nichts – erst in eine spätere. Der Knopf «_n_ Pendenzen» in der
Werkzeugleiste bleibt für den Fall, dass etwas von Hand geholt werden soll.
Angeschrieben wird nur die Pendenz: dass sie pendent ist, sagt schon das Wort.

Ein Traktandum, das erfasst wurde, als keine Sitzung geplant war, steht bis
dahin ebenfalls unter «Pendenzen» – es hat sonst keinen Ort, an dem es zu
sehen wäre.

**Eine Sitzung hat drei Abschnitte, und sie stehen in der Reihenfolge, in der
sie durchgegangen werden:**

1. **Ständige Pendenzen** – was in jeder Sitzung drankommt (siehe
   [«Ständige Pendenzen»](#ständige-pendenzen)).
2. **Traktanden** – für diese Sitzung neu erfasst.
3. **Pendenzen** – aus früheren Sitzungen liegengeblieben.

Zuoberst steht der feste Teil: Er ist kurz, er kommt jedes Mal dran, und er
wird abgearbeitet, bevor das Gespräch beginnt – zwischen den übrigen Pendenzen
käme man an manchen Abenden gar nicht mehr zu ihm. Danach folgt das Neue, und
zuletzt das Liegengebliebene; umgekehrt wäre der erste Teil jeder Sitzung eine
Wiederholung der letzten. Dieselbe Folge gilt in der Listenansicht, im
Sitzungsmodus und im gedruckten Protokoll; ein Abschnitt ohne Einträge steht
gar nicht erst da.

### Ständige Pendenzen

Manches steht in **jeder** Sitzung: die Ansprachen für den nächsten Monat, die
Liste der Kranken, die Zahlen des Kollegiums. Bisher hiess das entweder «jedes
Mal neu erfassen» – zwanzig gleichlautende Einträge im Archiv – oder «nie
abhaken», womit an der Pendenz kein Fortschritt mehr abzulesen war.

**Eine ständige Pendenz wird nicht abgeschlossen, sondern rückt weiter.** Ein
Griff auf **Erledigt** setzt sie nicht auf «erledigt», sondern auf ihre
nächste Runde: auf die nächste geplante Sitzung oder auf den nächsten
eingestellten Zeitraum. Es bleibt derselbe Eintrag, mit demselben Titel,
derselben Beschreibung, denselben Zuständigen und demselben Verlauf – in dem
nun eine Zeile mehr steht.

**In der Sitzung, in der sie abgehakt wurde, bleibt sie stehen** – mit dem
grünen Haken, wie jede erledigte Pendenz, auch später im Protokoll. Offen ist
sie erst wieder in der Sitzung, in die sie gewandert ist. So verschwindet
mitten in der Sitzung nichts aus der Liste, und ob der Griff gewirkt hat, ist
auf einen Blick zu sehen. **Wieder offen** an diesem Eintrag nimmt den Haken
zurück: Die Pendenz kehrt in diese Sitzung zurück, mit Datum und Zähler von
vorher. Das geht mit der letzten Runde – wurde sie seither erneut abgehakt,
ist der ältere Haken Geschichte.

**Wie oft, sagen drei Knöpfe:**

| Wahl                  | Was sie bedeutet                                             |
| --------------------- | ------------------------------------------------------------ |
| **Jede Sitzung**      | die nächste geplante Sitzung – gleich, wann sie stattfindet  |
| **1× pro Monat**      | einen Monat später, und dort die erste Sitzung ab diesem Tag |
| **Benutzerdefiniert** | alle _n_ Tage, Wochen oder Monate                            |

Für Sitzungen gibt es bewusst nur «jede Sitzung». Alles Seltenere ist ein
Zeitraum, und der lässt sich rechnen, ohne zu wissen, wann die übernächste
Sitzung angesetzt wird – die ist im Augenblick des Abhakens meist noch gar
nicht geplant.

**Erfasst** wird sie im Fenster **+ Pendenz**, mit dem Haken **Ständige
Pendenz** unter der Monatsverantwortung. Beide Haken schliessen einander aus:
Sie beantworten dieselbe Frage – was geschieht beim Abhaken? – und geben
verschiedene Antworten.

**Beide Richtungen stehen offen.** Am aufgeklappten Eintrag (und im
Sitzungsmodus) steht der Knopf **Ständige Pendenz**: Er macht aus einer
gewöhnlichen Pendenz eine ständige, ändert den Takt einer bestehenden – und
**Aufheben** darin macht daraus wieder eine gewöhnliche Pendenz, die sich
abschliessen lässt. Gelöscht wird dabei nie etwas; Titel, Beschreibung,
Zuständige und Verlauf bleiben, wie sie sind. Eine ständige Pendenz taucht nie
im Archiv auf – wer sie wirklich abschliessen will, hebt zuerst den Takt auf
und hakt sie dann ab.

**Solange sie wartet, steht sie nirgends im Weg.** Eine monatliche Pendenz,
die eben abgehakt wurde, wandert entweder gleich in die erste Sitzung, die
spät genug liegt, oder sie wartet im Sammelkorb – dort bleibt sie liegen,
bis eine Sitzung geplant ist, die spät genug liegt, und sie zählt
auch nicht zu den offenen Punkten auf der Übersicht. In der Pendenzenliste
steht sie weiterhin, mit ihrem Takt und dem Tag daneben: «↻ Jeden Monat ab
01.10.2026».

**Der Unterschied zur Monatspendenz** (siehe [«Monatspendenzen»](#monatspendenzen-was-zur-leitung-des-monats-gehört)):

|                     | Ständige Pendenz              | Monatspendenz         |
| ------------------- | ----------------------------- | --------------------- |
| **Was wiederkehrt** | derselbe Eintrag              | jeden Monat ein neuer |
| **Zuständig**       | wer ausgewählt wurde          | wer den Monat führt   |
| **Sitzung**         | ja – zuoberst                 | keine                 |
| **Im Protokoll**    | ja                            | nein                  |
| **Takt**            | Sitzung, Tage, Wochen, Monate | immer der Monat       |

### Drei Status

| Status       | Wann                                                 |
| ------------ | ---------------------------------------------------- |
| **Neu**      | eingetragen, bevor die Sitzung gestartet wurde       |
| **Pendent**  | die Sitzung läuft, der Punkt ist noch nicht abgehakt |
| **Erledigt** | als erledigt markiert                                |

Der Start der Sitzung macht aus allem, was «Neu» ist, «Pendent». Mehr
Abstufungen gibt es nicht: Am Sitzungstisch zählt einzig, ob ein Punkt
erledigt ist. Frühere Fassungen kannten «Offen», «In Arbeit»,
«Zurückgestellt» und «Verworfen» – was in der Datenbank noch so dasteht, liest
sich heute als «Pendent» bzw. «Erledigt».

### Sitzungsmodus: schreiben, während gesprochen wird

Ein Punkt gross im Bild, darüber die Sprungleiste, darunter die Statusknöpfe.
**Es gibt keinen Bearbeiten-Stift und kein Bearbeiten-Fenster mehr** – der
Eintrag selbst ist das Formular:

- **Titel und Beschreibung** sind Text, in den man hineingreift. Gespeichert
  wird kurz nach dem letzten Tastendruck und noch einmal beim Weiterblättern.
  Gemeldet wird nur, was zu tun ist – ein fehlender Titel oder ein Schreiben,
  das nicht durchkam.
- **Zuständig** (niemand vorausgewählt) steht unmittelbar darunter. Zur Wahl
  stehen der Bischof, beide Ratgeber und die Sekretäre – ein Klick genügt. Auch
  hier steht je Person ihr Kreis mit dem Kürzel und sonst nichts; wer gesetzt
  ist, trägt den Rand in der Betonfarbe.
- Sonst nichts. Bereich, betroffene Mitglieder, **Priorität**, **Erledigen
  bis**, das Kennzeichen «vertraulich» und die eigene Notizliste je Traktandum
  sind weggefallen: Was besprochen wurde, gehört in die Beschreibung.

**Der Cursor bleibt, wo er war.** Früher ging jede Änderung kurz nach dem
letzten Tastendruck zu Firestore – und kam im selben Atemzug als Änderung
zurück: Die Liste ordnete sich um, ein Eintrag fiel für einen Augenblick ganz
aus ihr heraus, und die App baute ihn neu auf. Für den Browser war das ein
anderes Feld: Der Cursor war weg, und wer weiterschreiben wollte, musste erst
wieder hineinklicken – mitten im Satz. Fünf Dinge halten jetzt dagegen:

- **Gespeichert wird beim Verlassen des Eintrags, nicht beim Tippen.** Der
  Fokus darf zwischen den Feldern eines Traktandums wandern, ohne dass etwas
  geschrieben wird; erst wenn er den Eintrag verlässt – ein anderes Traktandum,
  ein Knopf daneben, eine andere Seite, das Weglegen des Geräts – geht der
  Stand zu Firestore. Ein Zeitgeber von einer halben Minute liegt als Netz
  darunter.
- **Ein eigener, noch nicht bestätigter Schreibvorgang wirft den Eintrag nicht
  mehr aus der Liste.** Die Sammlung wird als «alles, was neuer ist als …»
  nachgeführt; ein `serverTimestamp()` steht im Moment des Schreibens aber noch
  nicht fest, und der Eintrag fiel deshalb für zwei Zehntelsekunden aus dieser
  Menge – der aufgeklappte Punkt verschwand und baute sich neu auf. Genau das
  war das «dauernde Neuladen».
- Die **Pendenzenliste ordnet sich nicht um**, solange in ihr geschrieben wird
  (siehe unten).
- Ein Zeitstempel, der noch beim Server liegt, wird mit der **lokalen Uhr
  geschätzt** statt als «fehlt» gelesen. Vorher verschwand mit jedem Speichern
  für einen Augenblick das Bearbeitungsdatum, und die halbe Seite ruckte zweimal.
- Wird ein Feld trotzdem neu aufgebaut, nimmt es **Schreibmodus und
  Cursorposition wieder auf** (siehe [`src/lib/writing.ts`](src/lib/writing.ts)).

**Kein Fälligkeitsdatum und keine Priorität.** Beide sagten dasselbe noch
einmal und meist anders: Eine Pendenz gehört in eine Sitzung, und die hat
bereits ein Datum; was zuerst drankommt, sagt die Reihenfolge der Liste, und
die lässt sich von Hand festlegen.

**Verschieben – auf die nächste Sitzung, um Wochen oder auf ein Datum.** Der
Knopf **«Verschieben»** öffnet ein kleines Fenster mit sechs Zielen: **nächste
Sitzung**, **1, 2, 3 oder 4 Wochen später** und **auf ein Datum**. Bei jedem
steht, wo der Punkt damit landet («In die Sitzung vom Fr, 27.11.2026»); ein
Griff auf eines der festen Ziele verschiebt sofort. Die Wochen zählen ab der
Sitzung, in der der Punkt steht, sofern sie noch bevorsteht – sonst ab heute.

Das Datum ist kein Fälligkeitsdatum, sondern der Tag, **ab dem der Punkt
wieder in eine Sitzung gehört**: Wer auf den 1. Januar verschiebt, findet ihn
in der ersten Sitzung an oder nach dem 1. Januar, etwa am 5. Januar. Ist so
spät noch keine geplant, wartet er unter «Pendenzen» mit dem Etikett «ab
_Datum_». Einer früheren Sitzung wird er weder angeboten noch in sie
mitgenommen; die erste Sitzung, die spät genug liegt, nimmt ihn von selbst
auf – genau wie eine ständige Pendenz, die auf ihre nächste Runde wartet.
Festgehalten wird der Tag am Eintrag (`deferredUntil`, siehe
[`src/lib/defer.ts`](src/lib/defer.ts)). Die früheren Ziele «um eine Woche»,
«um einen Monat», «eigenes Datum» setzten dagegen bloss einen Termin, an dem
nichts geschah – deshalb ist es ein neues Feld und nicht das alte.

**Verschoben bleibt sichtbar.** Der Punkt steht sofort in der nächsten Sitzung
(dort als Pendenz) – in der laufenden aber weiterhin, an seinem Platz und
unter seiner Überschrift: grau, in der Sprungleiste mit einem **grauen Pfeil
nach rechts** statt der Nummer, so wie der grüne Haken das Erledigte anzeigt,
und im Eintrag mit dem Etikett «Verschoben auf _Datum_». Der Fortschrittsbalken
füllt sich dafür grau, und oben steht «_n_ erledigt · _n_ verschoben · _n_
offen». Wer sich vertan hat, drückt **«Rückgängig»** in der Meldung oder
später **«Zurückholen»** am Punkt; dann steht er wieder wie vorher in dieser
Sitzung. Festgehalten wird das am Eintrag (`deferredFrom`, siehe
[`src/lib/standing.ts`](src/lib/standing.ts)), nicht an der Sitzung – auch im
Ausdruck steht der Punkt mit «→ verschoben».

Oben steht, wo man innerhalb der eigenen Gruppe ist – «2 von 5 Traktanden»,
später «1 von 8 Pendenzen». Auch die Sprungleiste zählt je Gruppe von vorn und
lässt zwischen ihnen eine Lücke. Nach «Erledigt» und nach «Verschieben»
rückt die App von selbst zum nächsten Punkt; am Laptop blättern die Pfeiltasten.

### Variables Layout

Nicht jedes Traktandum ist ein Absatz Text. Manches ist eine kleine Tabelle –
Aufgabe, wer, bis wann. Der Haken **Variables Layout** stellt beim Erfassen an
die Stelle der Beschreibung ein Raster, das sich selbst zusammenstellen lässt.

Der Haken steht **nur im Fenster «Neues Traktandum»**. Ob ein Punkt Text ist
oder Tabelle, entscheidet sich einmal; über zwanzig Pendenzen hinweg stand er
sonst überall, wo ihn niemand brauchte. Ein Raster, das einmal gebaut ist,
lässt sich weiterhin überall ausfüllen und ändern – es tritt schlicht an die
Stelle der Beschreibung.

### Berufungsänderung

Daneben steht ein zweiter Haken: **Berufungsänderung**. Er stellt an dieselbe
Stelle nicht ein leeres Raster, sondern die eine Runde, die jede
Bischofschaft regelmässig dreht – zwei Tabellen untereinander:

| Tabelle               | Spalten                                          | Wofür                           |
| --------------------- | ------------------------------------------------ | ------------------------------- |
| **Neue Berufungen**   | Name · Berufung · Ideen und weiteres Vorgehen    | Wer eine neue Aufgabe bekommt   |
| **Offene Berufungen** | Berufung · Name (Vorschläge) · Weiteres Vorgehen | Welche Aufgabe jemanden braucht |

Die beiden Haken schliessen einander aus – beide füllen die Stelle, an der
sonst die Beschreibung steht. Über den Tabellen steht nur ihr Titel; ein
Erklärsatz darunter wiederholte ihn bloss mit anderen Worten.

In der Spalte **Name** steht **genau eine Person je Zeile**, gewählt aus dem
Verzeichnis. Geht es um ein Ehepaar, sind es zwei Zeilen: Zwei Namen in einer
Zeile machten aus der Tabelle eine Liste von Listen. Steht der Name da, ist er
zugleich ein **Verweis auf das Profil** – auch beim Ausfüllen; dort steht, was
die Person bisher getan hat, und genau das fragt man in einer Runde als
Nächstes. Ein Griff auf das «×» daneben gibt das Feld wieder zum Suchen frei.
Was früher zu zweit erfasst wurde, bleibt stehen und lässt sich einzeln
entfernen.

Alle übrigen Felder sind Freitext und dürfen mehrere Zeilen tragen:
«PV-Lehrerin, möchte entlassen werden», «Braucht eine Berufung», oder gar
nichts. In jedem davon öffnet ein `@` die Mitgliederliste, und der eingesetzte
Name bleibt anklickbar.

Ein Griff auf einen Namen führt zur Person, ein Griff daneben ins Schreiben.
Steht in einem Feld **nichts als Namen** – in «Name (Vorschläge)» der
Normalfall –, trifft am Telefon jeder Griff auf den Text einen Namen, und die
freie Fläche daneben ist ohne Zeiger nicht zu sehen. Dort steht deshalb rechts
im Feld ein kleiner **Stift**: Wer ihn antippt, schreibt. Am Bildschirm bleibt
er weg; dort umrahmt der Zeiger das Feld.

**Es ändert nichts.** Was hier steht, ist eine Ideenliste – kein Eintrag wirkt
auf eine Berufung, ein Mitglied oder die Liste unter «Berufungen». Wer welche
Berufung hat, sagt weiterhin allein das LCR und der Import von dort.

**Drei Farben je Zeile.** Rot heisst dringend, Orange mitteldringend, Grün
nicht so dringend; ein zweiter Griff auf dieselbe Farbe nimmt sie wieder weg.
Gefärbt wird der linke Rand kräftig und der Hintergrund nur schwach – so
lassen sich die Stufen nebeneinander auseinanderhalten, ohne dass der Text an
Kontrast verliert. Der Name der Stufe steht an jedem Knopf, im Ausdruck und in
der gelesenen Ansicht: Eine Farbe allein sagt nichts, wenn man sie nicht
unterscheiden kann.

**Oben rechts stehen dieselben drei Kreise als Filter**, angeschrieben mit
**Priorität**. Alle drei an heisst: kein Filter – dann stehen auch die Zeilen
da, die noch keine Farbe haben. Wer Grün und Orange wegklickt, sieht genau die
roten. Was dabei wegfällt, steht als Zahl unter der Tabelle («_n_ Zeilen sind
ausgeblendet»); still verschwinden soll nichts. Die Wahl gehört dem Gerät und
nicht den Daten: Sie beginnt bei jedem Öffnen wieder bei «alle», und wer eine
Zeile hinzufügt, sieht sie – der Filter geht dabei auf.

**Farbe, Zuständigkeit und Papierkorb stehen in einer vierten, schmalen
Spalte** – hinter einem Knopf, der zugleich anschreibt, was gesetzt ist: der
Farbpunkt der Zeile und die Kreise der Zuständigen. Ein Griff darauf öffnet ein
kleines Menü mit den drei Kreisen, der Bischofschaft als Knopfleiste und
«Zeile löschen». Ausgeschrieben brauchte das je Zeile eine eigene Zeile unter
den Feldern; bei zwanzig Einträgen war das die halbe Ansicht für etwas, das man
ein-, zweimal anfasst.

**Löschen wirkt auch beim Speichern.** Gespeichert wird die Runde zeilenweise
zusammengeführt, damit mehrere Personen gleichzeitig darin arbeiten können:
Unangetastete Zeilen folgen dem Server, eine selbst gelöschte bleibt nur dann
erhalten, wenn jemand anders sie in der Zwischenzeit geändert hat. Verglichen
wird dabei der **Inhalt** einer Zeile, nicht ihre Schreibweise – Firestore
liefert dieselben Felder in anderer Reihenfolge zurück, und ein Vergleich des
rohen Texts hielt früher jede Zeile für «drüben geändert». Eine gelöschte
Zeile kam deshalb beim nächsten Speichern samt Inhalt zurück, am Laptop wie am
Telefon (geprüft in [`tests/calling-changes.test.ts`](tests/calling-changes.test.ts)).

Dass die Zuständigkeit an der **Zeile** hängt und nicht am Traktandum, liegt an
der Runde selbst: Sie geht zwanzig Namen durch, und die verteilt man
untereinander. Deshalb steht unter einer Berufungsrunde auch **keine**
Zuständigkeit für den ganzen Eintrag mehr: Sie sagte dasselbe ein zweites Mal
und meinte etwas anderes. Was früher dort gesetzt wurde, bleibt gespeichert
und wirkt weiter.

**Erledigt wird zeilenweise.** Im selben kleinen Menü steht **«Erledigt»**;
ein Griff darauf räumt die Zeile weg – die Tabelle zeigt, was noch aussteht.
Ganz unten sammelt sie ein Knopf: **«Erledigte anzeigen · _n_ Zeilen»** holt
sie zurück, blass und mit einem Haken statt der Farbe angeschrieben, und
«Wieder offen» im Menü macht die Zeile zur Aufgabe zurück. Gelöscht wird dabei
nichts; im Protokoll steht die Zeile weiterhin, dort mit dem Vermerk
«Erledigt».

Blass ist die hervorgeholte Zeile nur in Ruhe: Wer ihr Menü aufmacht, hat sie
gerade wieder vor sich, und dann steht sie – samt Menü – voll da. Anders ginge
es auch nicht, denn eine abgeblendete Zeile blendet alles mit ab, was in ihr
steht.

Deshalb hat eine Berufungsrunde **keinen grünen Knopf «Erledigt» am ganzen
Eintrag** – solange noch eine Zeile offen ist. An seiner Stelle steht nichts;
erst wenn keine Zeile mehr aussteht, erscheint der Knopf: Die Runde ist
fertig, wenn die Arbeit darin fertig ist, und nicht schon dann, wenn jemand
sie für fertig hält. Wieder öffnen lässt sich der Eintrag jederzeit.

Wessen letzte Zeile abgehakt ist, für den fällt die Runde damit auch von der
Liste **Pendenzen → Meine** – sie ist dort ja gerade wegen dieser Zeile
gestanden.

**Die Zeilen sind so flach wie ihr Inhalt.** Ein Feld beginnt einzeilig und
wächst mit dem Text – vorher stand jede Zeile zwei Zeilen hoch da, auch wenn
in ihr ein Halbsatz stand.

**Oben steht ein Suchfeld.** Wer «PV» eintippt, sieht genau die Zeilen, in
denen «PV» vorkommt – gleich in welcher Spalte, im Namen so gut wie im
Freitext. Was dabei wegfällt, steht als Zahl unter der Tabelle. Die Suche
gehört wie der Farbfilter dem Gerät und nicht den Daten: Sie ändert nichts und
beginnt bei jedem Öffnen wieder leer. Eine neu angelegte Zeile ist leer und
gehört noch niemandem – deshalb räumt «+ Zeile» alle drei Filter weg.

**Daneben steht «Nur meine».** Eine Runde wird zeilenweise verteilt: zwanzig
Namen, und jeder in der Bischofschaft nimmt ein paar davon mit. Der Knopf zeigt
genau diese – die Zeilen, an denen das eigene Konto unter «Zuständig» steht
oder in denen das verknüpfte Mitglied genannt bzw. erwähnt ist. Er erscheint
nur, wenn es solche Zeilen gibt, und was er wegnimmt, steht als Zahl unter der
Tabelle. **Unter «Pendenzen → Meine» ist er von Anfang an gedrückt**: Dort
steht die Runde ja, weil eine ihrer Zeilen mich angeht (siehe [«Wann ein
Eintrag _meiner_ ist»](#wann-ein-eintrag-meiner-ist)) – und dann sind auch
diese Zeilen gemeint und nicht die ganze Runde. Ein Griff darauf holt die
übrigen zurück; überall sonst beginnt die Runde vollständig.

**Abgehakt bleibt meine Zeile meine.** Der Knopf fragt, _wessen_ Zeile es ist,
und nicht, ob sie noch aussteht – ob das Erledigte überhaupt dasteht, sagt der
Schalter ganz unten. Wer also eine eigene Zeile erledigt, sieht sie
verschwinden und mit «Erledigte anzeigen» wieder auftauchen, ohne «Nur meine»
dafür aufmachen zu müssen. Aus demselben Grund verschwindet auch der Knopf
nicht unter einem, wenn man seine letzte Zeile abhakt.

**Die Reihenfolge lässt sich von Hand legen.** Neue Zeilen kommen unten dazu,
und so bleibt es, bis jemand sie umstellt: **Reihenfolge** oben rechts stellt
an jede Zeile zwei Pfeile und links davon einen Griff zum Ziehen. Verschoben
wird nur innerhalb einer Tabelle – eine Person ist keine offene Aufgabe.
Solange umsortiert wird, stehen Suche und Farbfilter nicht zur Verfügung: Ein
Ausschnitt sagt nichts darüber, wo das Ausgeblendete steht. Die neue Anordnung
gehört zum Eintrag und gilt damit für alle, die ihn öffnen.

### Potentielle Berufungsänderungen im Profil

Was in einer Runde über eine Person notiert wird, steht auch in ihrem Profil –
unter den Berufungen als eigene Kachel **«Potentielle Berufungsänderungen»**.
Sie erscheint nur, wenn es etwas zu zeigen gibt: die Zeilen, in denen die
Person genannt (Spalte «Name») oder mit «@» erwähnt ist, mit Farbe, Feldern und
Zuständigen wie in der Runde. Darüber steht der Eintrag, aus dem sie stammt,
und ein Griff darauf führt dorthin – in die Sitzung oder in die Pendenzenliste.

Sie steht bewusst **unter** den Berufungen und heisst «potentiell»: Was hier
steht, ist eine Idee der Bischofschaft und keine Berufung. Wer welche hat, sagt
die Kachel darüber – und die kommt allein aus dem LCR.

### Wann ein Eintrag «meiner» ist

Unter **Pendenzen → Meine** und in der Kachel «Meine Pendenzen» steht bisher,
was dem eigenen Konto zugewiesen ist. Bei einer Berufungsrunde kommen zwei
Wege dazu, und alle drei zählen gleich:

1. Das eigene Konto steht am **Traktandum** unter «Zuständig».
2. Das eigene Konto steht an **einer Zeile** unter «Zuständig».
3. Eine Zeile **nennt das Mitglied**, das mit dem eigenen Konto verknüpft ist –
   als Name in der Spalte «Name» oder als «@»-Erwähnung in einem der
   Freitextfelder.

Der dritte Weg setzt voraus, dass unter **Einstellungen → Benutzer und Rollen**
festgehalten ist, welches Mitglied zum Konto gehört. Ohne diese Verknüpfung
ist ein Name im Text bloss ein Name, und die App hat keinen Anhaltspunkt, wer
gemeint ist.

**Unter «Meine» geöffnet, zeigt eine Runde die eigenen Zeilen.** Sie steht dort
wegen des zweiten oder dritten Weges – also wegen einzelner Zeilen –, und
genau die stehen dann da; der Knopf «Nur meine» oben ist gedrückt und holt mit
einem Griff die ganze Runde zurück. Steht sie wegen des ersten Weges dort
(zugewiesen ist das **Traktandum**, keine einzelne Zeile), bleibt sie
vollständig: Dann ist die ganze Runde meine Sache, und eine leere Tabelle wäre
die falsche Auskunft. Unter «Pendent», in der Sitzung und überall sonst ändert
sich nichts.

**Eine erledigte Zeile zählt nicht mehr mit.** Sie ist keine Aufgabe, und wer
sie abhakt, hat sie hinter sich: Sind alle eigenen Zeilen einer Runde
erledigt, verschwindet sie aus «Meine» – auch aus der Kachel «Meine
Pendenzen». Unter «Pendent» steht sie weiter, bis die letzte Zeile fertig ist.

Das gilt für die **Liste** und nicht für den Knopf «Nur meine» in der Runde
selbst: Ob eine Zeile noch eine Aufgabe ist, und wem sie gehört, sind zwei
Fragen. Drinnen zählt die zweite – sonst fiele die eben abgehakte Zeile aus
der eigenen Auswahl heraus und käme auch mit «Erledigte anzeigen» nicht
zurück.

### Liste: Reihenfolge festlegen

Die Listenansicht ist zum Vorbereiten da. Jede Zeile ist zugeklappt schmal und
zeigt Titel und das Nötigste; ein Klick klappt sie auf, und dann steht der
ganze Inhalt da – und lässt sich gleich dort ändern. Anklickbar ist dabei die
**ganze Kopfzeile**, nicht bloss der Titel: zugeklappt die Zeile, aufgeklappt
der Bereich bis zur Trennlinie. Die Knöpfe darin (Pfeile, Haken) behalten
ihren Klick bei sich.

Aufgeklappt stehen unter dem Eintrag die vier Daten, die ihn einordnen:
**nächste Sitzung** (wann er das nächste Mal drankommt), **erfasst**,
**ursprünglich** (die Sitzung, in der er zum ersten Mal stand) und **zuletzt
bearbeitet**. Was fehlt, steht nicht da – ein «–» hinter einer Beschriftung
sagt nichts, das die leere Stelle nicht auch sagt.

Umsortiert wird innerhalb einer Gruppe, auf zwei Wegen: mit den **Pfeilen** an
jeder Zeile (auch am Handy) oder durch **Ziehen und Ablegen** am Zeigergerät.
Die Reihenfolge gilt für alle und bestimmt auch, in welcher Folge der
Sitzungsmodus durchgeht. Zwischen den Gruppen wird nicht verschoben – eine
Pendenz zu den neuen Traktanden zu ziehen hiesse, sie zurückzudatieren.

### Pendenzenliste: Ausschnitt, Zuständigkeit, Sortierung, Reihenfolge

**Pendenzen** in der Seitenleiste sammelt, was über alle Sitzungen hinweg
offen ist – in vier Ausschnitten:

| Ausschnitt   | Was darin steht                                                            |
| ------------ | -------------------------------------------------------------------------- |
| **Pendent**  | die Arbeitsliste: was eine Sitzung überstanden hat, ohne erledigt zu werden |
| **Meine**    | derselbe Ausschnitt, eingeschränkt auf das eigene Konto                     |
| **Erledigt** | das Archiv: was abgehakt wurde – auch das versehentlich Abgehakte           |
| **Alle**     | beides zusammen, wirklich alles, was je als Pendenz erfasst wurde           |

_Alle_ beantwortet die Frage, für die es bisher zwei Listen brauchte: «gab es
dazu schon einmal etwas – gleich in welchem Zustand?» Von Hand sortiert wird
dort nicht: Die Position hängt an der offenen Pendenz, und das Erledigte trägt
keine (siehe unten).

Wonach die Liste geordnet ist, steht unter **Ansicht** oben rechts:

| Sortieren nach          | Was die Liste tut                                                     |
| ----------------------- | --------------------------------------------------------------------- |
| **Erfassungsdatum**     | Tag für Tag, das Datum als Zwischentitel – neuste oder älteste zuerst |
| **Bearbeitungsdatum**   | dasselbe, nach dem Tag, an dem zuletzt am Eintrag gearbeitet wurde    |
| **Manuelle Sortierung** | die von Hand gelegte Reihenfolge – eine Liste, ohne Zwischentitel     |

**Der Ausschnitt steht in der Adresse** (`?ansicht=pendent`, `?ansicht=meine`,
`?ansicht=erledigt`, `?ansicht=alle`) und lässt sich damit verlinken: Auf der Übersicht führen
die Zahl **Meine** und das «Alle anzeigen» der Kachel **Meine Pendenzen**
geradewegs nach _Meine_, die Zahl **Pendenzen** nach _Pendent_. Ohne Angabe
gilt, was das Gerät sich zuletzt gemerkt hat – wer die Seite in der
Seitenleiste aufruft, findet die Liste vor, die er verlassen hat. Ein Verweis
ist eine einmalige Anweisung und keine Einstellung: Er schreibt das Gemerkte
nicht um.

**Neben der Suche steht, wessen Pendenzen gemeint sind.** Ein Auswahlfeld mit
_Alle Zuständigen_ und darunter den Konten mit **Vollzugriff** – Bischof,
beide Ratgeber und die Sekretäre –, mit der Zahl dahinter, die sagt, was einen
erwartet: «Bischof · 7». Ein AP-Zugang oder eine Assistenz der
Abendmahlsversammlung steht nicht zur Wahl: Sie erreichen diese Liste gar
nicht, und ein Name, hinter dem nie etwas steht, ist keine Auswahl. Es beantwortet dieselbe
Frage wie _Meine_, bloss für jemand anderen: Wer wissen will, was beim Bischof
liegt, wählt ihn und liest seine Liste. Gefragt wird dabei nicht nur, wer als
zuständig eingetragen ist – eine Berufungsrunde gehört auch dem, der darin eine
Zeile trägt oder namentlich vorkommt (siehe [«Wann ein Eintrag ‹meiner›
ist»](#wann-ein-eintrag-meiner-ist)).

Die Auswahl wirkt in jedem Ausschnitt: _Erledigt_ mit einem Namen zeigt, was
diese Person abgehakt hat, _Alle_ mit einem Namen alles, was je bei ihr lag.
Das eigene Konto trägt den Zusatz **(ich)** – so ist sichtbar, dass der Knopf
_Meine_ und dieses Feld dieselbe Frage stellen. Steht _Meine_ offen und wird
jemand anderes gewählt, wechselt der Ausschnitt auf _Pendent_: Der Knopf trüge
sonst einen Namen, den die Liste nicht mehr zeigt.

Auch diese Wahl steht in der Adresse (`?person=<Konto>`), damit sich eine
solche Liste verlinken lässt und «Zurück» aus einem Eintrag sie wiederfindet.
Gemerkt wird sie nicht: Eine Zuständigkeit schaut man nach und ist danach
wieder bei der ganzen Liste.

**Die Sortierung gilt für alle.** Sie steht in den Einstellungen und nicht im
Browser: Die Bischofschaft geht die Pendenzen gemeinsam durch, und «der dritte
Punkt» ist nur dann eine Angabe, wenn er bei allen der dritte ist. Wer
umstellt, stellt deshalb für alle um – so wie die Reihenfolge einer
Traktandenliste auch für alle gilt. Wie viel ein Eintrag von sich zeigt (_Nur
Titel_ oder _Alles_), bleibt dagegen beim Gerät: Das ist eine Frage des
Bildschirms, vor dem man sitzt.

**Manuelle Sortierung bringt einen Haken mit: «Reihenfolge anpassen».** Er ist
zu Beginn ausgeschaltet; eingeschaltet stehen an jeder Zeile die beiden Pfeile
und links der Griff zum Ziehen, und die Einträge sind durchnummeriert.
Ausgeschaltet verschwinden die Griffe wieder – die gelegte Reihenfolge bleibt,
solange «Manuelle Sortierung» gewählt ist. Sie überlebt auch den Ausflug zu
einer Sortierung nach Datum: Die Position hängt am Eintrag, nicht an der
Ansicht.

**Die Liste bleibt stehen, solange jemand in ihr schreibt.** Sobald der Fokus
in einem Feld der Liste steht, gilt für Reihenfolge und Zwischentitel der Stand
von diesem Augenblick – auch wenn das automatische Speichern das
Bearbeitungsdatum inzwischen hochgesetzt hat. Was geschrieben wird, steht
trotzdem sofort da; eingefroren ist die Gliederung, nicht der Inhalt. Beim
Verlassen des Feldes ordnet sich die Liste in einem Zug neu.

Eine neu erfasste Pendenz ist noch nicht einsortiert und steht **zuoberst** –
dort, wo sie auch nach Erfassungsdatum stünde; ein Griff auf den Pfeil setzt
sie an ihren Platz. Umsortiert wird nur unter _Pendent_, ohne Suche und ohne
Einschränkung auf eine Person: Ein Ausschnitt sagt nichts darüber, wo das
Ausgeblendete steht. Unter _Erledigt_ und _Alle_ steht die Wahl gar nicht erst
zur Verfügung – was erledigt ist, wird nachgeschlagen und nicht mehr geordnet.

**Die gelegte Reihenfolge gilt auch in der Sitzung.** Steht «Manuelle
Sortierung», folgt ihr die Pendenzengruppe jeder Sitzung – in der
Sitzungsansicht, im Sitzungsmodus, in der kompakten Sitzungsliste und in der
Übersicht. Es ist dieselbe Liste, bloss auf eine Sitzung eingeschränkt; «der
dritte Punkt» wäre keine Angabe, wenn er am Sitzungstisch ein anderer wäre.
Die neuen Traktanden stehen unberührt davor, in ihrer eigenen Reihenfolge.

Wer in der Sitzung an den Pendenzen zieht, verschiebt sie damit in der
gemeinsamen Liste: Die Punkte dieser Sitzung tauschen ihre Plätze
untereinander, alles Übrige bleibt liegen, wo es liegt. Ist die Liste nach
einem Datum sortiert, bleibt es beim Bisherigen – dann hat jede Sitzung ihre
eigene Reihenfolge.

### Monatspendenzen: was zur Leitung des Monats gehört

Die Bischofschaft teilt die Monate unter sich auf – einer nimmt den August,
der nächste den September (siehe [«Wer sich um diesen Sonntag
kümmert»](#wer-sich-um-diesen-sonntag-kümmert)). Mit dem Monat kommt jedes Mal
dasselbe Häufchen Arbeit: Ansprachen anfragen, Gebete verteilen, den Ablauf
beisammenhalten. Das ist keine Pendenz, die einmal anfällt und dann erledigt
ist, sondern eine, die **jeden Monat wiederkehrt – nur bei einer anderen
Person**.

**Erfasst wird sie dort, wo man an sie denkt.** Im Fenster «+ Pendenz» steht
unter der Wahl zwischen Traktandum und Pendenz ein Haken: **Gehört zur
Monatsverantwortung**. Er stellt das ganze Fenster um – der Titel wird zu
«Neue Monatspendenz», und darunter steht, wer den laufenden Monat führt. Die
Gestaltfelder (variables Layout, Berufungsänderung) und die Liste der
Zuständigen fallen weg: Ein Raster, das jeden Monat leer neu dastünde, wäre
keine Aufgabe, und zuständig ist ohnehin, wer den Monat hat.

Gespeichert wird damit nicht die Pendenz, sondern die **Vorlage** dazu. Die
Pendenz entsteht daraus Monat für Monat, sobald jemand die App öffnet – mit
dem Titel, der Beschreibung und dem Monat, für den sie gilt.

|                      | Gewöhnliche Pendenz  | Monatspendenz                |
| -------------------- | -------------------- | ---------------------------- |
| **Zuständig**        | wer ausgewählt wurde | wer den Monat führt          |
| **Sitzung**          | die nächste          | keine                        |
| **Im Protokoll**     | ja                   | nein                         |
| **Nach dem Abhaken** | erledigt             | im nächsten Monat wieder da  |

> Soll eine Aufgabe wiederkehren, aber bei denselben Leuten bleiben und in der
> Sitzung stehen, ist die [ständige Pendenz](#ständige-pendenzen) das Richtige.
> Die Monatsverantwortung ist für das gedacht, was **mit dem Monat die Person
> wechselt**.

**Sie steht in keiner Sitzung.** Nicht auf der Traktandenliste, nicht im
Sitzungsmodus, nicht im gedruckten Protokoll – und wenn der Sammelkorb in die
nächste Sitzung wandert, bleibt sie liegen. Sie gehört dem Monat und nicht dem Sitzungstisch; deshalb
fehlt an ihr auch «Verschieben». Wo sie erscheint, ist die Pendenzenliste:
unter **Meine** bei dem, der den Monat führt, und unter **Pendent** bei allen,
mit dem Monat als Etikett («↻ August 2026»).

**Wechselt die Leitung mitten im Monat, wandert die Pendenz mit.** Getauscht
wird dabei genau eine Person – wer von Hand dazugeschrieben wurde («ich helfe
mit»), bleibt stehen. Eine bereits abgehakte Pendenz wird nicht mehr
angefasst: Sie gehört dem, der sie erledigt hat.

**Die Liste der Vorlagen** steht hinter dem Knopf **Monatlich** oben auf der
Pendenzenseite. Dort steht, wer den laufenden Monat führt, was jeden Monat
anfällt und seit wann – und dort lässt sich der Wortlaut ändern (das gilt ab
dem nächsten Monat; was schon dasteht, bleibt, wie es ist).

**«Erledigt» und «Löschen» sind zweierlei**, und das ist der ganze
Unterschied: Abgehakt ist die Aufgabe für diesen Monat vom Tisch und steht im
nächsten wieder da, bei dem, der ihn führt. Gelöscht ist sie ganz weg – auch
für die kommenden Monate.

Zum Aufhören gibt es drei Wege, und sie meinen Verschiedenes:

- **Beenden** – dieser Monat läuft noch zu Ende, danach kommt nichts mehr
  nach. Alles Bisherige bleibt stehen, samt allem, was darin notiert wurde.
  Das ist der Normalfall; **Weiterführen** nimmt es wieder zurück.
- **Löschen** (in der Liste der Vorlagen) – nur für das, was von Anfang an ein
  Versehen war. Die bereits entstandenen Pendenzen bleiben auch dann erhalten.
- **Löschen an der Pendenz selbst** – der kurze Weg, und er meint dasselbe:
  Wer die Monatspendenz des laufenden Monats in der Pendenzenliste löscht,
  löscht die Aufgabe mit. Anders ginge es nicht – angelegt wird ja, was für
  diesen Monat fehlt, und die Pendenz stünde im selben Augenblick wieder da.
  Die Rückfrage sagt es vorher. Eine Pendenz aus einem **früheren** Monat
  verschwindet dagegen für sich allein: Ihr kommt ohnehin nichts nach, und die
  Aufgabe fällt weiterhin jeden Monat an.

> **Ohne eingetragene Zuständigkeit** entsteht die Pendenz trotzdem – sie
> wartet dann ohne Zuständigen unter «Pendent» und findet ihre Person, sobald
> unter «Abendmahl → Leitung → Zuständig» jemand für den Monat eingetragen
> ist. Weicht ein einzelner Sonntag ab (Ferien, Vertretung), zählt für den
> Monat, wer die meisten Sonntage hält.

### Bekanntmachung und Angelegenheit aus der Sitzung heraus

Neben **+ Traktandum** stehen **+ Bekanntmachung** und **+ Angelegenheit**.
Beides fällt in der Sitzung laufend an – «das sagen wir am Sonntag an», «den
bestätigen wir» –, und bis anhin hiess das: die Sitzung verlassen, den Sonntag
suchen, zurückfinden. Drei Handgriffe für einen Satz.

Ein Klick öffnet stattdessen ein Fenster über der Sitzung. Gefragt wird zuerst
nach dem **Sonntag** – vorgeschlagen ist der nächste, zur Wahl stehen die
nächsten acht –, danach folgen die Felder. Der Eintrag wird beim gewählten
Sonntag **angehängt**; alles, was dort schon steht, bleibt unberührt, auch
wenn jemand anders gleichzeitig daran arbeitet. Wer mehr als den einen Satz
braucht, findet unten den Weg zum ganzen Sonntag.

### Namen im Text

Ein `@` mitten im Satz öffnet die Mitgliederliste. Nach der Auswahl steht der
volle Name im Text, das `@` verschwindet – und der Name steht da wie überall
sonst in der App: **ein Kreis mit den Initialen, daneben der Name**, anklickbar
und ohne weiteres Beiwerk. Vorher war eine Erwähnung blau hinterlegt und
gepunktet unterstrichen; das schrie mitten im Satz nach Aufmerksamkeit und sah
anders aus als dieselbe Person zwei Zeilen weiter oben. Der Kreis sagt dasselbe
ruhiger: Hier ist eine Person gemeint.

Der Weg zurück führt nicht in die Mitgliederliste, sondern genau zu dem Punkt,
den man gerade gelesen hat; die Adresse merkt sich dafür den offenen Eintrag
(`…/sitzungen/<id>?traktandum=<id>`).

### Der Weg zurück

Das gilt überall: **Zurück führt einen Schritt zurück, nicht zwei.** Wer unter
«Ansprachen» im Reiter «Vorschläge» steht, ein Mitglied öffnet und zurückgeht,
landet wieder bei den Vorschlägen – nicht beim Programm und nicht in der
Mitgliederliste.

Zwei Dinge zusammen machen das aus (siehe
[`src/hooks/useBack.ts`](src/hooks/useBack.ts) und
[`src/hooks/useUrlState.ts`](src/hooks/useUrlState.ts)):

- Der Zurück-Knopf geht **einen Eintrag im Browserverlauf zurück**, wie die
  Zurück-Geste des Telefons. Damit steht die vorige Adresse wieder da. Er
  schreibt sich auch selbst an, wohin er führt – die App merkt sich beim
  Seitenwechsel, wo man war.
- Was eine Ansicht umschaltet, steht **in der Adresse**: der Reiter
  (`?ansicht=vorschlaege`), die Suche (`?suche=…`), der Ausschnitt der
  Berufungen und der Pendenzen (`?ansicht=meine`), der aufgeklappte Eintrag.
  Nur dann gibt es überhaupt etwas, wohin man zurückkehren könnte. Das
  Umschalten selbst legt keinen neuen Verlaufseintrag an – man müsste sich
  sonst durch jede Zwischeneinstellung zurücktippen, bevor man die Seite
  verlässt.

---

## Abendmahlsversammlung

Ein Bereich, sechs Unterpunkte – oben wird der Sonntag gewählt, und er gilt
für alle Unterpunkte.

| Unterpunkt           | Wofür                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| **Leitung**          | Der ganze Ablauf auf einer Seite – zum Leiten am Pult, auf Knopfdruck änderbar                      |
| **Bekanntmachungen** | Liste pro Sonntag und wiederkehrende Serien in **einer** Reihenfolge, von Hand zu legen             |
| **Angelegenheiten**  | Bestätigungen, Entlassungen, Segnungen, Konfirmierungen – ebenfalls in gelegter Reihenfolge        |
| **Ansprachen**       | Programmplätze vergeben, Vorschlagsliste, Verlauf                                                   |
| **Musik**            | Organist und Dirigent, die drei festen Lieder, beliebig viele Zwischenlieder und Musikeinlagen – zwischen die Ansprachen zu schieben, mit Filter nach Person und Ausdruck |
| **Gebet**            | Anfangs- und Schlussgebet, mit «zuletzt gebetet»                                                    |

Die letzten drei lassen sich einzeln abgeben – siehe
[«Assistenz der Abendmahlsversammlung»](#assistenz-der-abendmahlsversammlung).

### Das Monatsthema

**Ein Satz, der über dem ganzen Monat steht.** Die Bischofschaft gibt dem
Monat ein Thema, und alle Sonntage darunter tragen es: Wer die Ansprachen
anfragt, hat es beim Anfragen vor sich; wer die Lieder aussucht, ebenso.

Es steht **unter dem Datum** – im Kopf des Bereichs und damit auf jeder
Unterseite, weil es überall dieselbe Auskunft ist. Festgelegt wird es dort,
wo es steht: Beim Vollzugriff steht neben dem Thema ein **Stift**; ist noch
keines erfasst, steht an derselben Stelle ein unaufdringliches
**«Monatsthema»**. Beides öffnet ein kleines Fenster für den Monat des
gewählten Sonntags – für einen anderen Monat wechselt man den Sonntag, also
dieselbe Bewegung, die man ohnehin macht. Ein leeres Feld entfernt das Thema
wieder.

Gefragt wird immer der **Monat des Sonntags**: Ein Thema für den September
erscheint an jedem Septembersonntag, ohne dass es viermal eingetragen werden
müsste. Gespeichert wird es bei den Einstellungen der Gemeinde – daraus folgt
zugleich das Recht: **Ändern kann es der Vollzugriff, die Assistenz sieht es
nur.**

### Wer sich um diesen Sonntag kümmert

Neben **Programm** steht **Zuständig** – unter «Leitung» oben rechts, unter
«Ansprachen» bei jedem Sonntag. Zur Wahl stehen der Bischof und seine beiden
Ratgeber. Gemeint ist die Vorbereitung: Ansprachen anfragen, Gebete verteilen,
den Ablauf beisammenhalten. Wer am Pult präsidiert und wer leitet, steht
weiterhin im Ablauf selbst – das ist eine andere Frage und oft eine andere
Person.

Aufgeteilt wird das üblicherweise monatsweise, und genau so fragt der Dialog:
**Für den ganzen August** steht mit Haken da und schreibt die Angabe auf jeden
Sonntag des Monats. Ohne Haken gilt sie nur für diesen einen – für den
Sonntag, an dem jemand in den Ferien ist. Ein zweiter Griff auf denselben
Namen nimmt die Zuständigkeit wieder weg.

Sobald jemand eingetragen ist, steht der Name im Kopf jeder Unterseite der
Abendmahlsversammlung, gleich neben dem Datum.

Diese eine Angabe beantwortet zugleich die Frage «wer führt diesen Monat?» –
eine zweite Liste dafür gibt es bewusst nicht. Daran hängen die
[Monatspendenzen](#monatspendenzen-was-zur-leitung-des-monats-gehört): die
Aufgaben, die jeden Monat anfallen und immer dem gehören, der den Monat
führt.

### Was an diesem Sonntag stattfindet

Nicht jeder Sonntag ist eine gewöhnliche Abendmahlsversammlung, und die
Abweichungen haben Folgen für die Planung. Der Knopf **Programm** – unter
**Leitung** oben rechts, unter **Ansprachen** bei jedem Sonntag – legt fest,
was ansteht. Es ist dieselbe Angabe an beiden Orten: Wer sie unter
«Ansprachen» setzt, hat sie auch unter «Leitung» gesetzt.

| Art                              | Versammlung | Ansprachen |
| -------------------------------- | ----------- | ---------- |
| **Abendmahlsversammlung**        | ja          | ja         |
| **Fast- und Zeugnisversammlung** | ja          | nein       |
| **Darbietung der Kinder (DKA)**  | ja          | nein       |
| **JAE-Sonntag**                  | ja          | nein       |
| **Besondere Versammlung**        | ja          | ja         |
| **Pfahlkonferenz**               | nein        | nein       |
| **Generalkonferenz**             | nein        | nein       |

Ohne Versammlung fällt unter «Leitung» der ganze Ablauf weg und es steht
der Grund da; ohne Ansprachen bleibt der Sonntag unter «Ansprachen» ohne
offene Plätze, und die Übersicht meldet dort nichts als fehlend. Bereits
vergebene Ansprachen bleiben in beiden Fällen stehen – eine Zusage
verschwindet nicht, weil der Sonntag umgewidmet wurde.

Zwei Haken decken den Einzelfall ab, für den es keine eigene Art braucht:
**Es findet eine Versammlung statt** und **Es werden Ansprachen
eingeplant**. Sie stehen auf dem, was die Art vorgibt, und werden nur
festgehalten, wenn sie davon abweichen – eine Pfahlkonferenz, die
ausnahmsweise in der Gemeinde stattfindet, oder eine besondere Versammlung
ohne Ansprachen.

**Eigene Gründe.** Reicht die Liste nicht, steht in der Auswahl zuunterst
**＋ Neuer Grund …**: Bezeichnung eintragen, die beiden Haken setzen,
speichern. Der Grund gilt sofort für diesen Sonntag und steht danach an jedem
weiteren zur Wahl – eine Taufversammlung, ein Gemeindetag, ein Besuch der
Missionspräsidentschaft. Wer ihn nicht mehr braucht, nimmt ihn mit **Grund
entfernen** aus der Auswahl; die Sonntage, an denen er steht, behalten ihre
Bezeichnung, denn sie ist dort mitgeschrieben. Genau wie bei den Personen
unter «Es präsidiert».

**Automatisch** ist der Normalzustand und steht in der Auswahl zuoberst:

- der **erste Sonntag im Monat** ist die Fast- und Zeugnisversammlung,
- im **April und Oktober** ist an diesem Tag Generalkonferenz – dann findet
  in der Gemeinde nichts statt,
- alle übrigen Sonntage sind gewöhnliche Abendmahlsversammlungen.

Die Pfahlkonferenz steht an wechselnden Daten und wird deshalb von Hand
gesetzt. Und weil «Automatisch» eine eigene Wahl ist und kein geratener
Wert, ist jedes Festlegen mit einem Griff wieder rückgängig: **Wieder
automatisch** im selben Dialog.

**Leitung** zeigt den ganzen Ablauf – und alles darin lässt sich hier ändern:
Vorsitz und Begrüssung, Bekanntmachungen, Angelegenheiten, Lieder, Gebete,
Ansprachen und Musikeinlagen. Bei **Es präsidiert** und **Es leitet** stehen
die freigeschalteten Konten zur Wahl – und mit **Person hinzufügen** jede
weitere Person: Ist Besuch aus der Pfahlführung da, präsidiert er, und ein
Konto in der App hat er nicht. Ein einmal erfasster Name ist an jedem Sonntag
wählbar und lässt sich im selben Fenster wieder aus der Auswahl nehmen, ohne
aus schon erfassten Programmen zu verschwinden. Der Knopf **Bearbeiten**
blendet die Eingabefelder ein; gespeichert wird laufend, ohne Speichern-Knopf.

Beim Bearbeiten lassen sich **Bekanntmachungen und Angelegenheiten auch hier
umsortieren** – mit den Pfeilen an jeder Zeile oder durch Ziehen am Griff. Bei
den Bekanntmachungen zählen die wiederkehrenden mit: Ihr Wortlaut gehört der
Serie und wird unter «Bekanntmachungen» geändert, ihre Stelle im Ablauf gehört
dem Sonntag und lässt sich hier legen (siehe
[«Bekanntmachungen: die Reihenfolge»](#bekanntmachungen-die-reihenfolge)).
Jede wiederkehrende trägt dort ausserdem den Knopf **Verschieben**: Soll sie an
diesem Sonntag nicht angesagt werden, rückt sie damit auf den nächsten Termin
oder auf ein späteres Datum – oder sie wird nur diesmal auf einen anderen
Sonntag verlegt, auch auf einen früheren (siehe
[«Wiederkehrende Bekanntmachungen»](#wiederkehrende-bekanntmachungen)).

Ohne **Bearbeiten** steht da nur der Ablauf – so, wie er in der Versammlung
gebraucht wird: keine erklärenden Sätze, keine Verweise in andere Bereiche und
kein Punkt, zu dem nichts ansteht. Sind keine Bekanntmachungen oder
Angelegenheiten erfasst, fehlen sie in dieser Ansicht ganz und erscheinen erst
beim Bearbeiten wieder. Was noch offen ist, steht in Orange an seiner Stelle im
Ablauf. Ein Auswahlfeld daneben stellt mit **Kompakt · Mittel · Weit** ein, wie
gross Schrift und Abstände sind – am Pult wird aus Distanz gelesen, am
Schreibtisch zählt die Übersicht.

Oben rechts im Blatt sitzt der **Vollbild**-Knopf. Ein Klick, und alles
andere verschwindet: Kopfzeile, Navigation und Sonntagswahl weichen dem
Ablauf, der allein den Bildschirm füllt. Damit trotzdem klar bleibt, worum
es geht, steht im Vollbild zuoberst die Versammlung selbst –
«Abendmahlsversammlung» oder «Fast- und Zeugnisversammlung» – und darunter
der Sonntag; erst dann folgt der Ablauf, mit Luft zum oberen Bildschirmrand.
Derselbe Knopf – oder die Escape-Taste – holt alles zurück. Wo der Browser es zulässt, wird zusätzlich
sein echtes Vollbild angefordert, sodass auf dem Tablet auch die Adresszeile
verschwindet; wo nicht (auf dem iPhone etwa), genügt die Überlagerung. Die
Grössenwahl steht im Vollbild neben dem Knopf, weil die Kopfzeile dann weg
ist. Wer aus dem Bearbeiten heraus ins Vollbild geht, verlässt es dabei – was
noch offen war, wird vorher geschrieben.

Neben **Bearbeiten** steht **Drucken**. Aufs Papier kommt genau das Blatt des
Vollbilds: zuoberst die Versammlung und der Sonntag, darunter der Ablauf –
ohne Kopfzeile, Sonntagswahl und Knöpfe, denn auf Papier sind sie nichts als
Rand. Gedruckt wird immer die Leseansicht; wer beim Bearbeiten druckt,
verlässt es dabei, und was noch offen war, wird vorher geschrieben. Auch die
dunkle Darstellung bleibt aussen vor: Papier ist weiss.

Die Grösse fürs Papier ist eine eigene und nicht die am Bildschirm gewählte –
am Pult zählt der Abstand zum Gerät, auf dem Blatt zählt, dass alles auf eine
A4-Seite passt. An einem vollen Sonntag – viele Bekanntmachungen, mehrere
Berufungen, dazu Notizen – rückt der Satz so weit zusammen, wie es dafür
nötig ist, und keinen Schritt weiter; unter drei Viertel geht er nicht, denn
was sich nicht mehr vorlesen lässt, ist auf einer Seite nicht gewonnen. Ein
gewöhnlicher Sonntag wird gar nicht erst angetastet. Strg+P druckt dasselbe
Blatt, dann allerdings in der Grösse, die gerade eingestellt ist.

Erfasst wird trotzdem nichts doppelt: Es sind dieselben Daten wie in den
übrigen Bereichen. Eine hier eingefügte Ansprache steht auch unter
**Ansprachen**, ein dort gewähltes Lied auch hier – und beide Seiten ordnen
gleich. Die Reihenfolge der Ansprachen ist ihre Position (`slot`), nach der
auch **Ansprachen** sortiert; wird sie auf der einen Seite verschoben, folgt
die andere. Zwischenlieder und Musikeinlagen merken sich, nach wie vielen
Ansprachen sie folgen. Ohne Zutun ergibt das den Normalfall: eine Ansprache,
das Zwischenlied, die Schlussansprache. Ein weiteres Zwischenlied – der Knopf
**Zwischenlied** steht beim Bearbeiten immer da – kommt hinter das erste,
ebenfalls vor die Schlussansprache, und lässt sich von dort weiterschieben.

Beide Seiten bauen ihre Liste aus **derselben** Funktion (`talkPositions` in
`lib/program`) – mit denselben Personen, derselben Folge und denselben
Nummern. Teilen sich zwei Ansprachen eine Nummer, etwa aus einer älteren
Fassung, in der der Zuteilungs-Dialog beim Wechsel des Datums die Position
stehen liess, bleiben beide sichtbar: Wer später erfasst wurde, rückt hinter
den anderen. Beim nächsten Handgriff an diesem Sonntag – verschieben,
eintragen, einen Platz streichen – wird die ganze Folge neu durchnummeriert.
Eine belegte Position im Dialog heisst «davor einfügen»: Wer dort steht,
rückt nach hinten, bis zum nächsten offenen Platz.

Der Ablauf folgt dem Handbuch (Abschnitt 29.2.1), gekürzt auf das, was am Pult
gebraucht wird: Vorspiel, Willkommensgruss und Nachspiel stehen nicht im
Programm, sie ergeben sich von selbst. Die Nummerierung entsteht aus der Liste
– ein zusätzlicher Programmpunkt verschiebt alles Folgende.

**Ansprachen und Zeugnisse.** Wie viele Ansprachen eine Versammlung hat, steht
als Standard in den Einstellungen. Für einen einzelnen Sonntag lässt sich mehr
vorsehen: eine zusätzliche Ansprache, ein Zeugnis oder ein leerer Platz zum
späteren Vergeben. Der Standard bleibt davon unberührt. Ein leerer Platz lässt
sich an seiner Zeile wieder streichen (Papierkorb) – wer dahinter steht,
rückt auf, wie mit «Programmplatz streichen» unter **Leitung**.

**Ein besetzter Platz zählt als vorgesehen.** Zusatzpunkte gibt es nicht: Wer
über den Standard hinaus eingetragen wird, belegt einen Platz wie jeder
andere. Der Standard aus den Einstellungen ist ein Richtwert für die leeren
Plätze eines neuen Sonntags; wer vier Ansprachen einträgt, hat an diesem
Sonntag vier, und nichts meldet das als Abweichung. Sagt die vierte Person
ab, ist ihr Platz offen und erscheint unter «_n_ offen» – er verschwindet
nicht still.
Plätze entstehen durch Eintragen oder «Leeren Platz hinzufügen» und gehen nur
über den Papierkorb weg: **Entfernen** löscht den Eintrag, sein Platz bleibt
offen. Einzig unter **Leitung** nimmt «Programmpunkt entfernen» einen
Platzhalter mitsamt seinem Platz weg – am Sonntag soll das kein zweiter Griff
sein.

**Drei Schritte:** _Vorgesehen → Angefragt → Zugesagt_. Unter «Ansprachen» ist
der Status an jeder Zeile ein Knopf: Ein Tippen führt einen Schritt weiter,
nach der Zusage wieder von vorne, und die Meldung darunter bietet
«Rückgängig» für den Fehlgriff. Ein Platzhalter hat keinen nächsten Schritt –
für niemanden ist nichts anzufragen. Unter **Leitung** steht der Status
bewusst nicht: Dort steht nur, was am Pult gesagt wird. Ein vierter Schritt
«gehalten» wäre ein Klick nach der Versammlung, den niemand macht – und ohne
ihn stimmte die Auswertung «wer war lange nicht dran» nicht mehr. Deshalb
**zählt die Zusage**: Wer zugesagt hat und dessen Eintrag im Programm stehen
bleibt, hat gesprochen. Springt jemand kurzfristig ein, wird der Eintrag unter
«Leitung» geändert oder gelöscht, und die Statistik stimmt wieder. Im Verlauf
erscheint eine Zusage, sobald ihr Sonntag vorbei ist.

«Abgesagt» und «Gestrichen» sind als Status weggefallen: Eine Absage heisst,
dass der Platz wieder frei ist. Wo im Bestand noch einer dieser beiden Werte
steht, wird er nicht mehr angezeigt – der Platz gilt als frei.

**Absage.** Sagt jemand ab, steht dafür im Dialog des Eintrags der Knopf
**Absage**. Der Name geht, der Platz bleibt mit Art, Thema und Dauer als
Platzhalter stehen und zählt wieder als offen; im selben Dialog lässt sich
gleich die nächste Person eintragen. Am Platz bleibt vermerkt, wer schon
abgesagt hat – in der Zeile («Abgesagt: …») und im Dialog mit Datum. Auf
Wunsch fällt die Person danach drei oder sechs Monate aus den Vorschlägen,
über denselben Vermerk wie «Nicht anfragen»: unter «Vorschläge» jederzeit
aufzuheben, und ein bestehender längerer Vermerk wird nie verkürzt. Hatte sie
schon zugesagt, wird die Mitgliederstatistik gleich berichtigt.

**Vollständig ist erst, was zugesagt ist.** Der grüne Haken am Sonntag – in der
Übersicht wie unter «Ansprachen» – erscheint, wenn jeder Platz vergeben **und**
jede Zusage da ist. Fehlt noch jemand, steht dort «_n_ offen»; wer eingetragen
ist, aber noch nicht zugesagt hat, zählt unter «_n_ ohne Zusage». Unter
«Ansprachen» stehen beide nebeneinander. Sonst hiesse ein Sonntag vollständig,
an dem noch drei Anfragen unbeantwortet sind.

**Ein Name von Hand.** Am Pult steht nicht immer jemand aus der eigenen
Gemeinde: ein besuchender Hoher Rat, die Missionare, «Zeugnisse der neuen
Ältesten». In jedes Namensfeld einer Ansprache lässt sich deshalb schreiben,
was dort stehen soll; darunter erscheint **«…» ohne Mitglied eintragen** (die
Eingabetaste tut dasselbe). Der Eintrag belegt seinen Programmplatz wie jeder
andere, ist aber keinem Mitglied zugeordnet und bleibt in der Auswertung «wer
war lange nicht dran» unberücksichtigt. Ein Mitglied wird ausschliesslich dann
zugeordnet, wenn es in der Vorschlagsliste angetippt wird – getippter Text
allein genügt dafür nie.

**Ein Platzhalter.** Manchmal steht die Art des Punktes vor der Person fest: An
diesem Sonntag soll ein Zeugnis stehen, wer es gibt, ist noch offen. Das
Namensfeld darf deshalb leer bleiben – der Knopf heisst dann **Platzhalter
eintragen**. Der Punkt steht mit Art, Dauer und Thema im Ablauf und trägt statt
eines Namens **«Noch offen»**; im Programm am Pult erscheint er wie ein offener
Platz. Der Status ist «Vorgesehen» und lässt sich nicht ändern: Angefragt wird,
sobald jemand feststeht. Bis dahin zählt der Platz weiter unter «_n_ offen» –
sonst käme niemand mehr darauf zurück.

Nachgetragen wird der Name dort, wo der Punkt steht: unter **Ansprachen** im
Eintrag selbst oder unter **Leitung** im Ablauf. Umgekehrt macht ein geleertes
Namensfeld aus einem vergebenen Punkt wieder einen Platzhalter – Art, Dauer und
Thema bleiben stehen. Weg ist er über **Entfernen** (unter «Ansprachen») bzw.
**Programmpunkt entfernen** (unter «Leitung»).

**Liederliste.** Unter **Einstellungen → Importe → [Admin-Importe](#admin-importe) → Liederlisten**
einlesen, dann genügt beim Erfassen der Musik die Nummer – der Titel erscheint automatisch. Nur die Zahl, aus dem
PV-Liederbuch mit dem Kürzel davor: **«PV 6»**; es zählt wie das Gesangbuch ab
1, ohne das Kürzel wäre nicht zu sagen, welches gemeint ist. Doppelnummern
behalten ihren Buchstaben: «PV 18a». Eine Nummer, die nicht in der Liste steht,
lässt sich von Hand ergänzen: Titel eintippen, dann nimmt **Merken** das Lied
samt diesem Titel in die gemeinsame Liederliste auf, und von da an erscheint
er überall von selbst. Das darf jeder, der die Musik bearbeitet – auch die
Assistenz «Musik». Aufgenommen wird dabei nur, was fehlt: Einen Titel, der
schon in der Liste steht, ändert allein der Import. Der Titel
wird im Programm mitgespeichert, damit ein bereits verteiltes Programm nach
einem Neuimport gleich bleibt.

**Gebet.** Oben stehen die beiden Plätze – Anfangs- und Schlussgebet –, jeder
mit einem Feld zum Suchen oder Eintippen. Darunter steht **eine**
Vorschlagsliste für beide: zwanzig Namen, geordnet nach Dringlichkeit, bei
jedem, wann die Person zuletzt gebetet hat; zuoberst, wer noch nie an der
Reihe war. Ein Griff auf **Anfang** oder **Schluss** teilt zu.

Zwei Listen standen hier einmal nebeneinander – dieselben Namen in derselben
Reihenfolge, zweimal untereinander. Sie beantworteten dieselbe Frage und
verdoppelten bloss die Höhe der Seite.

**«Heute nicht»** neben jedem Namen nimmt die Person für 30 Tage aus der
Liste – jemand ist krank, verreist, oder das Gespräch steht noch aus. Ohne das
blieben die immer gleichen drei Namen zuoberst stehen. Der Vermerk steht am
Mitglied und gilt damit für die ganze Bischofschaft; wer gerade übersprungen
wird, steht unter der Liste hinter «_n_ übersprungen» und lässt sich mit einem
Griff wieder aufnehmen. Ein anderes «bis wann» – oder gar keines – trägt ein,
wer das Profil öffnet (siehe **Ansprachen und Gebete** unter «Mitglieder»).

### Vorschläge: wer als Nächstes angefragt wird

Der Reiter **Vorschläge** ordnet die Gemeinde nach Dringlichkeit: Wer noch nie
gesprochen hat, steht zuoberst, danach der längste Abstand. Bereits
eingeplante und ausgenommene Personen rutschen ans Ende, statt zu
verschwinden – so bleibt sichtbar, warum sie gerade nicht in Frage kommen.

**«Bereits eingeplant» hört mit dem Sonntag auf.** Gemeint ist ein Platz, der
noch bevorsteht, und nicht eine Ansprache, die vor vier Jahren gehalten wurde.
Beides steht in derselben Sammlung – eine Zusage bleibt am Eintrag stehen,
denn sie **ist** der Verlauf –, unterschieden werden sie am Datum. Zählte auch
die Vergangenheit als Einplanung, wäre nach ein paar Jahren die halbe Gemeinde
gesperrt, und zwar ausgerechnet die Hälfte, die schon einmal gesprochen hat.
Gerechnet wird ab Tagesbeginn: Am Sonntag selbst fragt man ohnehin niemanden
mehr an.

**Wer eingetragen ist, reiht sich beim Sonntag seiner Ansprache ein.** Statt
«Noch nie gesprochen» oder «Zuletzt vor 21 Monaten» steht dann der Status mit
dem Datum – «Vorgesehen», «Angefragt» oder «Zugesagt für 8. November 2026» –,
und gezählt wird, als hätte die Person an diesem Sonntag schon gesprochen: Sie
ist nicht mehr überfällig (der Filter «Nur seit über X Monaten» blendet sie
aus, die Suche findet sie darunter) und steht im Jahr der Ansprache statt
unter «noch nie». Das gilt auch für einen Sonntag, der schon vorbei ist, aber
nie auf «Zugesagt» gestellt wurde – «Vorgesehen für 18. Oktober 2026» –,
solange der Eintrag jünger ist als die letzte gehaltene Ansprache. Gesperrt
(«Anfragen» ausgegraut) ist nur, wer für einen kommenden Sonntag eingetragen
ist. Wird der Eintrag gelöscht oder die Person ausgetauscht, erscheint wieder
die letzte gehaltene Ansprache. Auch ein Eintrag, der nur den Namen trägt –
getippt und mit der Eingabetaste übernommen –, zählt, wenn der Name genau
einem Mitglied gehört; tragen zwei denselben Namen, wird nicht geraten.

**Der Filter.** Neben der Namenssuche steht **Filter**; die Zahl am Knopf sagt,
wie viele Einstellungen von der Voreinstellung abweichen, auch wenn das Menü
zu ist. Darin:

| Filter                      | Was er tut                                                        |
| --------------------------- | ----------------------------------------------------------------- |
| **Nur seit über X Monaten** | Blendet aus, wer erst kürzlich dran war (Schwelle: Einstellungen) |
| **Erst ab X Jahren**        | Hält die Kinder heraus – sie haben ja noch nie gesprochen         |
| **Nur Aktive**              | Ohne diesen Haken stehen auch Inaktive zur Auswahl                |
| **Geschlecht**              | Alle, nur Frauen oder nur Männer                                  |
| **Zuletzt gesprochen**      | Eine oder mehrere Jahrzahlen, dazu «noch nie»                     |
| **Ausgenommene zeigen**     | Holt zurück, was «Nicht anfragen» ausgeblendet hat                |

Zur Wahl stehen nur Jahre, die im Bestand auch vorkommen – eine Jahrzahl, die
zu niemandem führt, wäre eine Auswahl ohne Antwort. Eine gewählte Jahrzahl
**sticht** dabei «nur seit über X Monaten»: Wer letztes Jahr gesprochen hat,
ist per Definition nicht überfällig, und die Frage «wer sprach 2025?» liesse
sich sonst gar nicht stellen.

**Nicht anfragen.** Neben **+ Anfragen** steht **Nicht anfragen**. Ein Griff
darauf nimmt jemanden heraus: Die Person verschwindet aus den Vorschlägen und
kommt mit dem Haken **Ausgenommene zeigen** wieder zum Vorschein – dort heisst
der Knopf dann **Wieder anfragen**.

**Aus zwei Haken ist einer geworden.** Am Mitglied standen früher zwei:
«Kann für Ansprachen angefragt werden» für das grundsätzliche «gar nicht» und
daneben «vorerst nicht anfragen» für das «im Moment nicht». Sie stellten
dieselbe Frage zweimal, und beide zugleich angehakt ergaben keinen Sinn.
Geblieben ist eine Entscheidung – und ein Datum, das sagt, wie lange sie gilt:
ohne Datum auf Weiteres, mit Datum läuft der Vermerk von selbst ab. Der Knopf
hier trägt kein Datum ein; wer weiss, wie lange es dauert, trägt es im Profil
nach.

Gesperrt ist damit nichts: Wer im Zuteilungsfenster ausdrücklich nach einer
ausgenommenen Person sucht, findet sie samt Vermerk und kann sie eintragen.
Der Vermerk hält sie aus den **Vorschlägen** heraus, nicht aus dem Programm.

### Musik: wer spielt, wer dirigiert – Filter und Ausdruck

**Zwischen den Ansprachen.** Unter den drei festen Liedern (Anfang, Abendmahl,
Schluss) steht der Teil, der sich jeden Sonntag anders zusammensetzt: **beliebig
viele Zwischenlieder und Musikeinlagen**, mit den Ansprachen dazwischen – in
der Folge, in der die Versammlung abläuft. Die Knöpfe **Zwischenlied** und
**Musikeinlage** fügen je einen Punkt hinzu; er kommt vor die
Schlussansprache. Von dort wird er mit den Pfeilen oder – am Zeigergerät –
am Griff an seinen Platz geschoben, auch zwischen zwei Ansprachen. Die
Ansprachen selbst sind hier nur Wegmarken: Sie stehen grau da und bleiben, wo
sie sind; geordnet werden sie unter «Ansprachen» und «Leitung». Die
Reihenfolge ist dieselbe wie unter «Leitung» und wird beim Verschieben sofort
geschrieben. Wer die Ansprachen nicht sehen darf – die Assistenz, die nur die
Musik hat –, sieht ihre Plätze trotzdem, bloss ohne Namen.

Ein geleertes Liedfeld entfernt ein Zwischenlied nicht – wer die Nummer
löscht, um eine andere einzutippen, behält die Zeile. Weg ist es über den
Papierkorb, mit «Rückgängig» in der Meldung.

> Früher gab es genau ein Zwischenlied, gespeichert als `hymns.intermediate`.
> Es wird weiterhin gelesen und steht als erstes in der Liste
> (`intermediateHymns`), unter seiner alten Kennung – sein Platz zwischen den
> Ansprachen bleibt damit derselbe. Mit dem nächsten Speichern des Sonntags
> wandert es ganz in die Liste.

**Zwei Personen je Sonntag: ein Organist und ein Dirigent.** Beide tragen die
ganze Versammlung – deshalb stehen sie zuoberst unter «Musik» und nicht bei
jedem einzelnen Lied. Nebeneinander am Bildschirm, untereinander am Telefon.

> Der **Dirigent** ist nicht, wer die Versammlung leitet. Das steht weiterhin
> unter «Leitung» und ist meist eine andere Person; im Datensatz heissen die
> beiden deshalb `choristerId` und `conductingId` und haben nichts miteinander
> zu tun.

Das Feld ist dasselbe wie bei «Wer trägt vor?»: Ein Griff hinein zeigt die
Vorschläge, ohne dass etwas getippt werden müsste. Zuoberst stehen die
Mitglieder mit der passenden **Berufung** – gesucht wird nach dem Wortstamm,
«Organistin», «Musik – Organist» und «Dirigentin» zählen also mit. Darunter,
wer schon einmal eingeteilt war. Gesucht werden kann trotzdem in der ganzen
Gemeinde, und wer gar nicht im Verzeichnis steht – der Besuch, der einspringt
–, lässt sich als **blosser Name** eintragen: Der Knopf darunter heisst dann
**«…» ohne Mitglied eintragen**, und an einem so erfassten Namen hängt keine
Berufung. Ein Mitglied wird ausschliesslich dann zugeordnet, wenn es in der
Vorschlagsliste angetippt wird.

Gespeichert wird sofort, ohne Speichern-Knopf. Mitgeschrieben wird beides: der
Verweis aufs Mitglied und der ausgeschriebene Name – so bleibt ein Programm von
vor zwei Jahren lesbar, auch wenn die Person längst nicht mehr im Verzeichnis
steht, und «alle Sonntage dieser Person» stimmt weiterhin, wenn sie heiratet
und anders heisst.

**Ändern darf, wer die Musik bearbeiten darf.** Für alle anderen – die
Assistenz «Musik» mit «Nur lesen» – stehen die Namen einfach da, zusammen mit
allen Liedern. Filter und Ausdruck sind auch dort offen: Beide lesen bloss.

> Die **Berufungen** liest nur der Vollzugriff; dort stehen auch laufende
> Berufungsvorgänge, die niemanden ausserhalb der Bischofschaft etwas angehen
> (siehe `firestore.rules`). Einer Assistenz «Musik» werden deshalb die
> bisher Eingeteilten vorgeschlagen statt der Berufenen – dieselbe Suche über
> die ganze Gemeinde hat sie trotzdem.

**Der Filter unter dem Datum.** Über den Liedern steht ein Auswahlfeld
**Organist oder Dirigent**, mit den Eingeteilten in zwei Gruppen. Ohne Auswahl
gilt, was immer galt: Hier steht der eine gewählte Sonntag. Wird eine Person
gewählt, tritt an seine Stelle die Liste **all ihrer Sonntage** – mit beiden
Namen und den Liedern jedes einzelnen. Das ist die Antwort auf «wann bin ich
eingeteilt?». Vergangene Sonntage bleiben darin stehen, nur zurückgenommen.
Ein Griff auf ein Datum öffnet diesen Sonntag und löst den Filter.

Dieselbe Person kann in beiden Gruppen stehen: Wer an einem Sonntag spielt und
an einem anderen dirigiert, hat zwei Einträge – und der Filter beantwortet
beide Fragen getrennt.

Zur Wahl stehen die Personen, die **irgendwann eingeteilt** sind – nicht die
ganze Gemeinde: Ein Name, hinter dem kein einziger Sonntag steht, wäre in
einem Filter nichts als Leerlauf.

**Exportieren.** Der Knopf oben rechts öffnet den Ausdruck: eine Tabelle mit
Datum, den Eingeteilten und den Liedern, eine Zeile je Sonntag – Anfangslied,
Abendmahlslied, Zwischenlied und Schlusslied. Mehrere Zwischenlieder teilen
sich ihre Spalte und stehen darin untereinander, in der Folge, in der sie
gesungen werden. Sie
ist zum Weitergeben gedacht – wer eingeteilt ist, sieht darauf, wann er dran
ist und was gesungen wird.

Drei Angaben bestimmen, was herauskommt:

| Wahl               | Was zur Verfügung steht                                                                      |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| **Zeitraum**       | Nur dieser Sonntag, 1 Monat, 3 Monate, 6 Monate oder 12 Monate – **ab** dem gewählten Sonntag |
| **Welche Spalten** | Beide, nur Organist oder nur Dirigent – die Lieder stehen immer auf dem Blatt                 |
| **Wer genau**      | ohne Auswahl alle; sonst einzelne Personen, nach Aufgabe gruppiert                            |

Die letzten beiden hängen zusammen: Wer nur die Dirigenten druckt, bekommt
auch nur sie zur Auswahl. Ohne Auswahl stehen **alle** Sonntage des Zeitraums
auf dem Blatt, auch die, an denen noch niemand eingeteilt ist – gerade sie
sollen auffallen. Wer den Filter der Seite gesetzt hat und dann exportiert,
findet ihn im Dialog bereits angehakt.

Unter der Wahl steht, was herauskommt: wie viele Sonntage, von wann bis wann
und für wen. Ein Sonntag, an dem in der Gemeinde nichts stattfindet –
Generalkonferenz, Pfahlkonferenz –, steht mit seinem Grund da statt mit leeren
Liedspalten.

**Als PDF** entsteht das Blatt im Druckdialog des Browsers («Als PDF sichern»
bzw. «In Datei drucken»). Eine eigene Bibliothek dafür wäre ein Paket mehr bei
jedem Aufruf der App – für einen Knopf, den man alle drei Monate drückt.
Denselben Weg geht der Ablauf unter «Leitung». Das Blatt liegt quer und
wiederholt seinen Tabellenkopf auf jeder Seite; die Musikeinlage eines
Sonntags steht als eigene Zeile unter seinen Liedern.

### Bekanntmachungen: die Reihenfolge

**Was hier steht, steht in der Folge, in der es am Pult vorgelesen wird** –
unter «Bekanntmachungen» wie unter «Leitung». Die Nummer an jeder Zeile ist
genau diese Stelle im Ablauf.

**Erfasste und wiederkehrende stehen in einer Liste.** Früher waren es zwei
Blöcke untereinander, und zwischen ihnen liess sich nichts verschieben: Eine
Serie blieb hinten, auch wenn sie zuerst gesagt werden sollte. Jetzt ist es
eine Liste – die Serien tragen weiterhin ihr Kennzeichen und den gestrichelten
Rand, stehen aber dort, wo man sie hinlegt.

**Umsortiert wird auf zwei Wegen:** mit den **Pfeilen** unter der Nummer (auch
am Telefon) oder durch **Ziehen** am Griff darüber, am Zeigergerät. Ohne Zutun
gilt die gewohnte Folge – erfasste zuerst, Serien danach; ein neu erfasster
Eintrag und eine neu fällige Serie kommen unten dazu.

**Eine Serie zu verschieben ändert nichts an ihr.** Festgehalten wird nur die
Reihenfolge dieses einen Sonntags; an allen anderen Sonntagen steht die Serie,
wo sie stand. Das ist der Unterschied zu **Nur für diesen Sonntag anpassen**
(dem Sternchen): Dort wird aus der Serie ein gewöhnlicher Eintrag, weil der
_Wortlaut_ abweichen soll. Wer bloss die Stelle im Ablauf ändern will, braucht
das nicht – und der übernommene Eintrag behält übrigens den Platz der Serie.

**Dieselbe Liste steht unter «Leitung».** Der Knopf **Bearbeiten** zeigt sie
mit denselben Pfeilen und demselben Griff; der Wortlaut einer Serie wird
weiterhin unter «Bekanntmachungen» geändert, ihre Stelle im Ablauf hier oder
dort. Wer am Samstagabend das Blatt durchgeht und merkt, dass der Dank ans
Putzteam zuoberst gehört, muss dafür den Bereich nicht wechseln.

Die gelegte Reihenfolge gehört dem Sonntag und gilt damit für alle, die ihn
öffnen.

### Angelegenheiten: Art, Person, Aufgabe

Ein Eintrag hat drei Spalten, mehr braucht er nicht:

| Spalte      | Was darin steht                                                                                       |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| **Art**     | Bestätigung, Entlassung, Ordinierung, Konfirmierung, Segnung, …                                       |
| **Person**  | Aus dem Verzeichnis – tippen genügt, gewählt wird aus den Treffern; sonst «… ohne Mitglied eintragen» |
| **Aufgabe** | Funktion bzw. Berufung: «Lehrer in der Sonntagsschule»                                                |

**Wer nicht im Verzeichnis steht** – ein Gast, jemand aus einer anderen
Gemeinde, ein neues Mitglied, dessen Datensatz noch nicht übertragen ist –,
wird wie bei den Ansprachen von Hand eingetragen: Unter den Treffern steht
**«…» ohne Mitglied eintragen**, und erst dieser Knopf (oder die Eingabetaste)
übernimmt den getippten Namen. Ein so erfasster Name lässt sich mit dem Stift
daneben nachbessern. Das gilt überall, wo Angelegenheiten erfasst werden:
unter «Angelegenheiten», unter «Leitung → Bearbeiten» und im Fenster «Neue
Angelegenheit» aus der Sitzung.

Vorgelesen wird daraus «_Name_ – _Aufgabe_»; genauso steht es unter
«Leitung» im Ablauf. Der Name wird beim Eintrag mitgeschrieben, damit ein
Programm von vor zwei Jahren auch dann lesbar bleibt, wenn der Datensatz
später nicht mehr da ist – wie beim Liedtitel und beim Namen der leitenden
Person.

**An der Berufung ändert das nichts.** Wer welche Berufung hat, sagt allein
das LCR und der Import von dort; diese Liste ist der Wortlaut für den Sonntag
und sonst nichts. Früher liessen sich Einträge aus dem Bereich «Berufungen»
übernehmen und blieben mit ihnen verknüpft – das ist weggefallen, zusammen
mit dem Feld «Betroffene Mitglieder».

**Die Reihenfolge legt die Bischofschaft** – mit den Pfeilen an jeder Zeile
oder durch Ziehen am Griff, unter «Angelegenheiten» wie unter «Leitung →
Bearbeiten». Vorgelesen wird von oben nach unten, und beide Seiten zeigen
dieselbe Folge.

Einträge aus früheren Fassungen tragen statt Person und Aufgabe einen
Freitext. Er bleibt lesbar stehen und wird darunter angezeigt, bis jemand die
beiden Felder ausfüllt – überschrieben wird nichts von selbst.

---

## Wiederkehrende Bekanntmachungen

**Abendmahlsversammlung → Bekanntmachungen → Wiederkehrend**.

Manches wird nicht einmal gesagt, sondern immer wieder: der Tempeltag jeden
dritten Sonntag, der Dank ans Putzteam jede Woche. Eine **Serie** wird einmal
erfasst und erscheint danach von selbst an jedem Sonntag, an dem sie fällig
ist – auch an einem, den noch nie jemand geöffnet hat.

Sie wird **nicht** in die einzelnen Sonntage geschrieben, sondern bei jedem
Aufruf dazugerechnet. Das hat zwei Folgen, und beide sind gewollt: Wer den
Wortlaut ändert, ändert ihn für jeden künftigen Sonntag; und die Serie steht
auch dort, wo sonst noch nichts erfasst ist.

**Ein Feld, nicht zwei.** Der **Wortlaut** ist alles, was erfasst wird – so
lang und so mehrzeilig, wie er sein muss. Daneben stand einmal ein Zusatz
«Einzelheiten für die Person am Pult»; er verlangte eine Einteilung, die
niemand vornehmen wollte, und ist weggefallen. Wo er noch ausgefüllt ist,
wird er weiterhin angezeigt.

**Wie oft.** Entweder jeden Sonntag oder bestimmte Sonntage im Monat – 1. bis 5. und «letzter», auch mehrere zugleich. Gezählt wird im Kalender: Der 3. Sonntag ist der dritte Sonntag dieses Monats, ganz gleich, auf welchen
Wochentag der Monatsanfang fällt. Dazu ein **Ab**-Datum und wahlweise ein
**Bis**.

**Löschen – die Wahl.** Der Papierkorb an einer wiederkehrenden Bekanntmachung
fragt:

| Wahl                          | Was geschieht                                                              |
| ----------------------------- | -------------------------------------------------------------------------- |
| **Nur diesen Sonntag**        | Der Sonntag wird gestrichen, die Serie läuft weiter                        |
| **Diesen und alle künftigen** | Die Serie endet am Vortag; vergangene Sonntage behalten die Bekanntmachung |
| **Ganz löschen** (im Fenster) | Die Bekanntmachung verschwindet auch aus vergangenen Sonntagen             |

Vergangene Sonntage werden in den ersten beiden Fällen nie angetastet: Was
einmal von der Kanzel gesagt wurde, lässt sich nicht nachträglich streichen.

**Auf später verschieben.** «Heute nicht – erst wieder am …»: Der Knopf
**Verschieben** steht an jeder wiederkehrenden Bekanntmachung unter **Leitung →
Bearbeiten** und, als Kalender-Symbol, auch hier. Er bietet drei Ziele:

| Wahl                           | Was geschieht                                                           |
| ------------------------------ | ----------------------------------------------------------------------- |
| **Nächster Termin**            | Nur dieser Sonntag fällt aus, am nächsten Termin ist sie wieder da      |
| **Übernächster Termin**        | Dieser und der nächste Termin fallen aus                                |
| **Erst wieder ab einem Datum** | Sie ruht bis zum gewählten Tag und kommt am ersten Termin danach wieder |

Bei jeder Wahl steht vorher da, an welchem Sonntag sie wieder kommt und wie
oft sie bis dahin ausfällt. Ausserhalb ihres Rhythmus erscheint eine Serie
nie: Wer eine Bekanntmachung für den 1. Sonntag auf den 10. Januar schiebt,
hört sie am 1. Sonntag im Februar wieder. Danach läuft sie weiter wie zuvor –
Wortlaut, Rhythmus und Ende bleiben unberührt; festgehalten wird bloss ein
Zeitraum, in dem sie ruht. Das ist etwas anderes als das Umsortieren mit den
Pfeilen, das nur die Stelle im Ablauf dieses einen Sonntags ändert.

**Nur diesmal an einem anderen Sonntag.** Im selben Fenster lässt sich ein
einzelner Termin **einmalig verlegen – früher oder später**, auch auf einen
Sonntag ausserhalb des Rhythmus. Alle anderen Termine bleiben, wo sie sind.
Beispiel: Der Potluck ist sonst am 4. Sonntag und wird am 3. angekündigt; im
Dezember findet er eine Woche früher statt. Dann am 3. Sonntag die Ankündigung
auf den 2. verlegen und am 4. Sonntag die Erinnerung auf den 3. – im Januar
stehen beide wieder am gewohnten Sonntag. Angeboten werden die Sonntage ein
paar Wochen davor und danach, ohne vergangene und ohne die, an denen die Serie
ohnehin fällig ist. Bei einer Serie, die jeden Sonntag gilt, fehlt dieser Teil.
Am neuen Sonntag steht an der Bekanntmachung «diesmal statt am …», in der
Übersicht der Serien «diesmal hierher verlegt» bzw. «diesmal verlegt auf …».

Gleich danach nimmt **Rückgängig** in der Meldung das Verschieben oder Verlegen
zurück. Später steht es im Fenster der Serie unter **Verschoben** bzw.
**Einmalig verlegt** und lässt sich dort **aufheben** (wirksam mit
**Speichern**). Eine Verschiebung, die noch nicht begonnen hat, fällt ganz weg;
läuft sie schon, ist die Bekanntmachung ab dem gewählten Sonntag wieder da, und
vergangene Sonntage bleiben, wie sie waren. Eine Verlegung lässt sich aufheben,
solange beide Sonntage noch bevorstehen. In der Übersicht der Serien steht an
einem verschobenen Sonntag «verschoben, wieder am …».

**Nur für diesen Sonntag anpassen** (das Sternchen) macht aus der Serie an
diesem einen Sonntag einen gewöhnlichen Eintrag: frei änderbar, während die
Serie an allen anderen Sonntagen bleibt, wie sie war. Den Platz in der Liste
behält er dabei. Fürs blosse Verschieben braucht es das Sternchen nicht – das
geht auch an der Serie selbst. **Zurück zur Serie** neben dem Hinweis «Aus
einer Serie übernommen» verwirft die eigene Fassung wieder: An diesem Sonntag
gilt dann wieder der Wortlaut der Serie, am selben Platz. Den Knopf gibt es
unter «Bekanntmachungen» und unter «Leitung → Bearbeiten».

Ohne Zutun stehen Serien hinter den erfassten Einträgen – was diesen Sonntag
besonders macht, gehört nach vorn. **Festgenagelt sind sie dort nicht:** Die
Liste lässt sich über beide Arten hinweg umstellen (siehe
[«Bekanntmachungen: die Reihenfolge»](#bekanntmachungen-die-reihenfolge)). Sie
erscheinen genauso unter **Leitung** – dort zum Vorlesen und, beim Bearbeiten,
zum Verschieben.

---

## Putzplan

**Putzplan** in der Seitenleiste, gleich unter den Notizen – und für alle
anderen **`bss.alae.app/putzplan`**, ohne Anmeldung (siehe [«Wer den Putzplan
sieht»](#wer-den-putzplan-sieht)).

Die Gemeinde putzt in zehn Gruppen, eine nach der anderen, jede eine Woche von
Sonntag bis Samstag. Der Plan steht als Liste der Wochen da – mit der laufenden
Woche hervorgehoben und, ganz oben, den zwei Zeilen für den nächsten Sonntag:
wem gedankt wird und wer als Nächstes an der Reihe ist. Mit Vollzugriff stehen
oben rechts **Gruppeneinteilung**, **Generieren**, **Export** und **Vorschau
öffentlicher Putzplan** (siehe [«Wer den Putzplan
sieht»](#wer-den-putzplan-sieht)).
Für alle – mit und ohne Konto – stehen daneben **Erinnerung** und **Kalender**
(siehe [«Erinnerung und App»](#erinnerung-und-app) und [«Putzwochen im eigenen
Kalender»](#putzwochen-im-eigenen-kalender)).

**Die Suche** über der Liste kennt alle Namen der Gruppeneinteilung, nicht bloss
die Zuständigen, die in einer Woche stehen. «Lauener» findet jede Woche einer
Gruppe, in der Laueners eingeteilt sind – auch wenn jemand anderes zuständig
ist; die Zeile sagt dann darunter, warum: «In der Gruppe: Lauener Richard &
Katrin». Gesucht wird in den Bezeichnungen der Einträge und, angemeldet, in
den Namen der verknüpften Mitglieder (etwa ein Doppelname, der in der
Bezeichnung fehlt). Die Einteilung gilt, wie sie heute ist: Eine vergangene
Woche findet sich unter den Namen, die heute in ihrer Gruppe stehen.

### Die Gruppeneinteilung

Je Gruppe die Haushalte und Personen, die dazugehören – «Bader Roger &
Sylvie», «Römer David» –, der **zuständige zuoberst**, wie auf der Liste der
Gemeinde. Sein Name steht im Plan unter «An der Reihe». Eingelesen wurde die
Liste einmal aus dem PDF der Gemeinde ([Putzgruppen
importieren](#putzgruppen-importieren)); gepflegt wird sie seither hier.

Jeder Eintrag ist mit den **aktiven Mitgliedern** verknüpft, die dazugehören.
Neben den Gruppen steht unter **Nicht eingeteilt**, wer unter den aktiven
Mitgliedern ab 18 Jahren noch in keiner Gruppe ist – mit einem Griff einer
Gruppe zuzuteilen. Ein Eintrag lässt sich bearbeiten: Bezeichnung,
verknüpfte Mitglieder (Suche über alle aktiven), Gruppe; dazu **Zuständig
machen** und **Entfernen**. «Aus den Mitgliedern» bildet die Bezeichnung neu,
etwa nach einer Heirat. Jede Person steht höchstens einmal in der Einteilung:
Wer einem Eintrag zugeordnet wird, verschwindet aus einem früheren. Gruppen
lassen sich hinzufügen und – leer – entfernen.

**Wer bei den Eltern wohnt**, fehlt unter «Nicht eingeteilt»: Ein Haushalt
steht einmal in der Einteilung, die Eltern genügen. Erkannt wird das an drei
Dingen zusammen – dieselbe Postadresse (Strasse und PLZ aus dem
Mitgliederverzeichnis), ein gemeinsamer Nachname und mindestens 16 Jahre
Altersunterschied zu einem eingeteilten Mitglied dort. Die Adresse allein
genügt nicht: In einem Mehrfamilienhaus wohnen mehrere Familien unter derselben
Hausnummer. Und erst der Altersunterschied macht aus «wohnt dort» ein «wohnt
bei den Eltern» – ist die erwachsene Tochter eingeteilt, die Eltern aber nicht,
stehen die Eltern weiter in der Liste, ebenso Geschwister und ein Ehepartner,
der im Eintrag fehlt. Ohne Adresse oder Geburtsdatum bleibt eine Person
sichtbar. Der Schalter «Auch Kinder und wer bei den Eltern wohnt» zeigt alle,
mit dem Hinweis «bei den Eltern in Gruppe 3».

**Frau zuerst.** Bei einem Ehepaar steht die Frau zuerst – «Bader Sylvie &
Roger», bei verschiedenen Nachnamen «Meier Anna & Muster Hans». So bildet «Aus
den Mitgliedern» die Bezeichnung, so stellt das Speichern eines Eintrags sie
um, und so liest der [Import](#putzgruppen-importieren) die Liste ein.
Getauscht wird nur, was sich den verknüpften Mitgliedern eindeutig zuordnen
lässt: genau zwei Namen, der hintere gehört einer Frau, der vordere nicht.
Alles andere bleibt, wie es dasteht. Was noch mit dem Mann zuerst eingetragen
ist, meldet der Dialog oben, mit dem Knopf **Frau zuerst**: Ein Griff stellt
alle diese Einträge um – und im Plan die Namen der Zuständigen ab der
laufenden Woche; vergangene Wochen bleiben, wie sie waren.

### Generieren

**Generieren** führt den Plan für **3 oder 6 Monate** fort (oder bis zu einem
gewählten Tag): eine Gruppe nach der anderen, nach der letzten wieder die
erste – weiter, wo der Plan steht. Die erste Gruppe ergibt sich aus der Woche
davor und lässt sich ändern.

An einem **Sonntag ohne Versammlung in Burgdorf** putzt die Gruppe der Woche
davor eine Woche länger; der Grund steht als Bemerkung an der zweiten Woche.
Welche Sonntage das sind, sagt das Programm des Sonntags (siehe [Leitung und
Programm](#abendmahlsversammlung)):

- Die **Generalkonferenz** am ersten Sonntag im April und im Oktober steht fest.
- **Pfahlkonferenzen** und **andere Sonntage ohne Versammlung** (selten) lassen
  sich im Dialog festlegen. Sie werden im Programm des Sonntags gespeichert und
  stehen damit auch unter «Abendmahl» – ein eigener Grund wie
  «Gemeindeausflug» steht dort danach ebenfalls zur Wahl.

**Neu generieren** ist derselbe Handgriff mit einem früheren Beginn – etwa wenn
eine Pfahlkonferenz erst später bekannt wird oder falsch eingetragen war.
Reicht der Plan schon weiter als der gewählte Zeitraum, wird bis zu seinem Ende
neu eingeteilt, damit die Reihenfolge danach aufgeht. Die Vorschau zeigt jede
Woche mit «neu» oder «geändert» und was entfällt, bevor etwas gespeichert wird.

Einzelne Wochen lassen sich weiterhin von Hand ändern – wer kurzfristig tauscht,
soll dafür nicht neu generieren müssen; wird derselbe Zeitraum später neu
generiert, gilt allerdings wieder die Einteilung.

### Als PDF zum Ausdrucken

**Export** oben rechts fragt nach dem Zeitraum – vorbelegt mit der laufenden
Woche bis zum Ende des Plans; «Ab dieser Woche» und «Ganzer Plan» stellen ihn
mit einem Griff ein – und lädt eine A4-Seite herunter, die sich im Vorbeigehen
lesen lässt: je Woche die **Kalenderwoche**, das **Datum**, **wer an der Reihe
ist** und die **Gruppe**. Mehr steht bewusst nicht darauf; Bemerkungen bleiben
in der App. Über der Tabelle steht der Name der Gemeinde aus den Einstellungen –
den Zeitraum zeigt die Tabelle selbst –, unten der Stand und die Seitenzahl;
lange Namen brechen auf zwei Zeilen um, und eine lange Liste geht mit ihrer
Kopfzeile auf die nächste Seite über.

**Zweimal hintereinander.** Putzt eine Gruppe zwei Wochen nacheinander, steht
der Grund grau in Klammern hinter den Namen – «Künzli Dominik & Lena
(Pfahlkonferenz)» –, damit es am Anschlagbrett nicht nach einem Fehler im Plan
aussieht. Er kommt zuerst vom Sonntag zwischen den beiden Wochen, wie er unter
**Abendmahl** steht: Die **Generalkonferenz** erkennt der Plan von selbst, eine
**Pfahlkonferenz** oder einen anderen Sonntag ohne Versammlung, sobald er dort
eingetragen ist. Sonst gilt die **Bemerkung** aus der Tabelle, ausgeschrieben
(«Generalkonf.» wird zu «Generalkonferenz»). Fehlt beides, steht nur da, wer
dran ist. Verglichen wird der ganze Plan: Beginnt der Ausdruck mit der zweiten
Woche eines Paares, trägt auch sie ihren Grund.

**Link und QR-Code.** Mit dem Haken «Link und QR-Code integrieren» steht unten
auf jeder Seite `bss.alae.app/putzplan`, daneben ein QR-Code, der zur Seite des
Putzplans führt – wer vor dem Anschlagbrett steht, hat den Plan damit auf dem
Telefon, ohne Konto und immer im neusten Stand. Das Gerät merkt sich den
Haken. Der Code zeigt fest auf die Adresse der App, auch wenn das PDF in einer
Vorschau entsteht; ein halbes Jahr passt trotzdem weiterhin auf eine Seite.

**Wie viele Seiten.** Unter dem Zeitraum steht, wie viele Seiten das Blatt mit
der Auswahl ergibt – «22 Wochen kommen aufs Blatt – 1 Seite» –, bevor etwas
heruntergeladen ist.

**Auf 1 Seite.** Mit dem Haken «Auf 1 Seite darstellen» kommt alles auf ein
Blatt, auch ein ganzes Jahr. Zuerst rücken die Zeilen enger zusammen – so
passen gut zehn Wochen mehr noch in der gewohnten Schrift –, dann wird die
Schrift kleiner, gerade so weit wie nötig und nie so, dass ein Name oder ein
Datum abgeschnitten würde. Bliebe dabei weniger als 7 Punkt, stehen zwei
Hälften nebeneinander, links die erste, rechts die zweite, mit kurzem Datum
(«05.10.–10.10.26»); das ergibt wieder eine grössere Schrift. Ein Jahr steht
so in etwa 7.5 Punkt untereinander, zwei Jahre in zwei Hälften ebenfalls in
etwa 7.5 Punkt (normal: 10.5). Unter dem Haken steht, was herauskommt
(«Schrift 7.5 statt 10.5 Punkt»). Ohne den Haken bleibt das Blatt, wie es war;
das Gerät merkt sich auch diesen Haken.

**Die Gruppeneinteilung.** Oben im Dialog lässt sich statt des Plans die
**Gruppeneinteilung** wählen: alle Gruppen auf einem Blatt, je Gruppe wer
dazugehört, der zuständige Haushalt **fett** zuoberst – wie die Liste der
Gemeinde, aus der sie einmal importiert wurde. Damit zehn Gruppen samt
QR-Code auf eine Seite passen, stehen sie in zwei Spalten, links 1–5, rechts
6–10. Ein Zeitraum spielt dafür keine Rolle; unten steht der Stand von heute,
und der Haken für Link und QR-Code gilt auch hier.

Die Kalenderwoche zählt nach ISO, gemessen an der Mitte der Putzwoche – so
stimmt sie für Wochen ab Montag wie ab Sonntag. Erzeugt wird die Datei in der
App selbst, ohne Bibliothek und ohne Server (`lib/pdf`, der QR-Code in
`lib/qr`): Sie verwendet die PDF-Standardschrift Helvetica und ist ein paar
Kilobyte klein.

### Wer den Putzplan sieht

**Jeder.** Der Plan steht unter `bss.alae.app/putzplan` offen – ohne Anmeldung
und ohne Konto. Dorthin führt der QR-Code auf dem ausgedruckten Plan; ein
Anschlagbrett, für das man sich anmelden muss, wird nicht gelesen. Auf der
Anmeldeseite führt **Putzplan ansehen** hierher, gleich unter «Aktivitätenplan
der AP’s ansehen».

Ohne Konto beginnt die Seite **hell**, wie das Blatt am Brett – auch auf einem
Telefon, das sonst dunkel eingestellt ist. Wer oben umschaltet, behält seine
Wahl für dieses Brett (`bss:putzplan:darstellung`); die übrige Darstellung des
Geräts bleibt davon unberührt, und angemeldete Konten behalten ihre eigene.

Es ist dieselbe Adresse für alle. Wer mit Vollzugriff angemeldet ist, sieht die
Seite wie bisher: oben die Karte für den nächsten Sonntag (wem gedankt wird,
wer als Nächstes dran ist), dazu **Export** und den Stift an jeder Woche. Alle
anderen – ohne Konto, mit einem Zugang nur für den AP-Kalender, als Assistenz
oder noch wartend – sehen die Ansicht fürs Anschlagbrett:

- ganz oben und gross, **wer diese Woche dran ist**, darunter **wer nächste
  Woche dran ist** – gezählt ab heute, nicht ab dem Sonntag. Liegt heute
  zwischen zwei Wochen, rückt die nächste nach oben;
- darunter die **Suche**, die Auswahl **Kommend · Vergangen · Alle**
  (vorgewählt: Kommend) und die **Liste** wie gewohnt – bloss ohne Stift.

Ein Antippen – einer Woche oder der Namen ganz oben – öffnet die **Übersicht
der Gruppe**: zuoberst, wer zuständig ist, darunter der nächste Einsatz (mit
«in 3 Wochen») und die Zahl der Haushalte, wer dazugehört und die kommenden
Termine samt dem Grund einer doppelten Woche; zuunterst die Wege zur
Erinnerung und in den eigenen Kalender.

Ändern, Export und die Sonntagskarte fehlen dort. Oben rechts steht statt des
Benutzermenüs der Knopf **Anmelden**, in der Kopfzeile «Putzplan» statt des
Gemeindenamens – die Einstellungen bleiben angemeldeten Konten vorbehalten.

**Die Vorschau.** Mit Vollzugriff zeigt **Vorschau öffentlicher Putzplan**
dieselbe Seite so, wie sie ohne Konto aussieht – samt der Hülle des
Anschlagbretts: ohne Navigation, hell, «Putzplan» in der Kopfzeile, mit dem
Hinweis zur App. Ein Streifen über dem Plan sagt, dass es die Vorschau ist.
**Zurück zur Bearbeitung** dort oder **Vorschau verlassen** oben rechts – an
der Stelle von «Anmelden» – schliesst sie wieder, ebenso der Zurück-Knopf des
Browsers. Die Vorschau ist die Adresse `/putzplan?vorschau` und wirkt nur mit
Vollzugriff: Ohne Konto zeigt dieselbe Adresse schlicht den öffentlichen Plan,
und einen Weg «zurück zur Bearbeitung» gibt es dort nicht
(`hooks/usePutzplanPreview`).

**Was damit öffentlich ist.** Genau das, was auf dem ausgedruckten Plan am
Brett hängt: Woche, Gruppe, die Namen derer, die putzen – und die Bemerkung zur
Woche. Dazu die Einteilung der Gruppen: wer zuständig ist und wer dazugehört,
so wie die Einträge heissen («Bader Roger & Sylvie»). Wer dort etwas einträgt,
schreibt damit ins Schaufenster. Alles andere
bleibt zu wie bisher. Suchmaschinen nehmen die Seite nicht auf: Die ganze App
ist für sie gesperrt (`robots.txt` und Kopfzeile). Durchgesetzt wird das in
`firestore.rules`: Lesen darf den Plan jeder, ändern nur der Vollzugriff;
`npm run test:rules` prüft beides.

### Erinnerung und App

**Erinnerung.** Über dem Plan steht für alle – mit und ohne Konto – der Knopf
**Erinnerung**: eine Nachricht aufs Gerät, wenn eine Gruppe mit Putzen dran
ist. Gefragt wird nur die **Gruppe**, der **Tag** (vom Samstag davor bis zum
Samstag am Ende der Woche) und die **Uhrzeit** (halbe Stunden, Schweizer
Zeit); vorbelegt ist der Samstag davor um 18:00. Darunter steht, wann die
nächste Erinnerung tatsächlich kommt – am Plan gemessen, nicht beschrieben.
Derselbe Weg führt aus der Übersicht einer Gruppe («Erinnern, wenn Gruppe 5
dran ist»), und Konten mit **Vollzugriff** finden dieselbe Einstellung
zusätzlich unter **Benachrichtigungen**. Ist ein Konto mit einem Mitglied
verknüpft, steht dessen Gruppe aus der Einteilung schon da.

**Jede Rolle sieht genau ihre Bereiche.** Der Putzplan gehört in der App der
Bischofschaft. Wer nur den AP-Kalender, nur Bereiche der
Abendmahlsversammlung oder nur «Anti Doom» sieht, findet ihn weder in der
Navigation noch unter **Benachrichtigungen** – dort steht für «Nur Anti Doom»
allein die Erinnerung an die neue Woche, für einen AP-Zugang allein die
Erinnerung an die Termine (`notificationAreas` in `src/lib/access.ts`, geprüft
in `tests/access.test.ts`). Der öffentliche Plan selbst bleibt, was er ist:
Wer die Adresse oder den QR-Code hat, liest ihn – mit und ohne Konto – und
stellt die Erinnerung am Knopf darüber ein.

Die Nachricht sagt, wer putzt und welche Woche: «Ab morgen putzt Gruppe 5»,
darunter «4.–10. Oktober · zuständig: Bader Roger & Sylvie». Die zweite Woche
um einen Sonntag ohne Versammlung heisst «Gruppe 5 putzt noch eine Woche» und
trägt den Grund. Antippen öffnet den Putzplan.

Die Erinnerung gehört dem **Gerät**, nicht einem Konto: eine je Gerät, ein- und
ausschalten lässt sie sich jederzeit am selben Knopf. Wer die Benachrichtigungen
seines Kontos ausschaltet, behält sie – und umgekehrt.

**Als App.** Wer ohne Konto liest, sieht unter den Namen ganz oben den Hinweis
**«Den Putzplan als App»**: mit dem Knopf **Installieren**, wo der Browser das
erlaubt (Chrome, Edge, Android), auf dem iPhone mit der Anleitung (Teilen →
«Zum Home-Bildschirm»). Installiert wird der Putzplan allein, unter eigenem
Namen und mit eigenem Symbol: Solange jemand ohne Konto die Seite liest,
zeigt sie auf ein eigenes Manifest (`public/putzplan.webmanifest`), das auf
`/putzplan` startet (siehe [PWA](#pwa)). Für
Browser, die beim Manifest der App bleiben, beginnt die installierte App ohne
Konto auf dem Anschlagbrett, das zuletzt offen war, statt bei der Anmeldung.
Der Hinweis lässt sich wegklicken; das Gerät merkt es sich.

Auf dem **iPhone** kommen Erinnerungen nur in der installierten App an (ab
iOS 16.4). Im Safari-Tab sagt der Dialog das und zeigt, wie es geht.

**Was dabei gespeichert wird.** Die Gruppe, Tag und Uhrzeit – und die Adresse,
über die das Gerät Nachrichten empfängt. Kein Name, keine Kennung einer Person.
Wie die Anmeldung ohne Konto läuft, steht unter [«Wie es technisch
läuft»](#wie-es-technisch-läuft).

### Putzwochen im eigenen Kalender

Über dem Plan steht für alle der Knopf **Kalender**, und die Übersicht einer
Gruppe führt mit «Im Kalender eintragen» dorthin. Gewählt wird die Gruppe –
vorbelegt die aus der Übersicht, sonst die der Erinnerung auf diesem Gerät,
sonst die eigene aus der Einteilung. Jede Putzwoche steht als **ein
ganztägiger Termin von Montag bis Samstag** im Kalender, «Putzwoche Gruppe 5»;
in der Beschreibung stehen, wer zuständig ist, der Grund einer doppelten Woche
und der Link zum Plan. Der Termin belegt keine Zeit – sonst wäre man die ganze
Woche als beschäftigt eingetragen.

Zwei Wege, und der erste ist der empfohlene:

- **Abonnieren** – bleibt aktuell. Google und Apple holen die Termine unter der
  Adresse immer wieder selbst; wird der Plan neu generiert oder eine Woche
  getauscht, zieht der Kalender von selbst nach. «Apple Kalender» öffnet am
  iPhone und am Mac den Kalender mit der Frage nach dem Abo (webcal), «Google
  Calendar» öffnet Google mit derselben Frage; die Adresse lässt sich auch
  kopieren, etwa für Outlook. Wann ein Kalender nachsieht, bestimmt er selbst –
  Google meist alle paar Stunden, manchmal seltener.
- **Einmalig herunterladen** – die bekannten Wochen ab heute als Datei
  (`.ics`), für Kalender ohne Abo oder wer die Termine lieber fest eingetragen
  hat. Das ist eine Kopie: Ändert sich der Plan, ändern sich diese Termine
  nicht mit.

Die Adresse je Gruppe ist
`bss.alae.app/.netlify/functions/putzplan-ics?gruppe=5`, ohne Anmeldung und
ohne Token – der Plan steht ohnehin jedem offen, ein Geheimnis in der Adresse
schützte nichts. Die Function (`netlify/functions/putzplan-ics.mts`) liest mit
dem Dienstkonto allein den Putzplan – drei Monate zurück, zwei Jahre voraus –
und den Namen der Gemeinde, und sie merkt sich einen gebauten Kalender je
Gruppe zehn Minuten. Die Termine tragen im Abo wie in der Datei dieselbe
Kennung, je Woche und Gruppe (`lib/cleaningIcs`).

### Die Ansage am Sonntag

Unter **Bekanntmachungen → Wiederkehrend → Aus dem Putzplan** entsteht eine
Serie, deren Text sich jede Woche selbst füllt:

> Herzlichen Dank an **Bader Roger & Sylvie** (Gruppe 2) für das Putzen in der
> vergangenen Woche. In der kommenden Woche ist **Gruppe 3** an der Reihe:
> Nanogjoka Arbi & Melina.

Der Wortlaut lässt sich frei umstellen; gefüllt werden vier Platzhalter:
`{gruppe-vorher}`, `{team-vorher}`, `{gruppe-neu}`, `{team-neu}`.

Welche Woche welche ist, wird nicht gezählt, sondern verglichen: **davor** ist
die zuletzt begonnene Woche, die spätestens am Sonntag endet, **danach** die
erste, die am Sonntag oder später beginnt. Damit stimmt die Ansage auch dort,
wo die Tabelle ihre Zählweise wechselt – der Plan der Gemeinde läuft zuerst von
Montag bis Samstag und ab August von Sonntag bis Samstag.

Findet der Plan zu einem gebrauchten Platzhalter nichts – am Rand des Plans
oder in einer Lücke –, bleibt die Bekanntmachung an diesem Sonntag weg. Ein
Dank an niemanden wäre schlimmer als gar keiner.

---

## Aktivitäten AP's

**Aktivitäten AP's** in der Seitenleiste, unter der Abendmahlsversammlung – und
für alle anderen **`bss.alae.app/ap`**, ohne Anmeldung (siehe [«Wer den Plan
sieht»](#wer-den-plan-sieht)).

Der Jahresplan der Priestertumskollegien – bisher eine Excel-Tabelle, die
herumgereicht wurde. Die Seite beantwortet zuerst die Frage, die sich jede
Woche neu stellt: **Was kommt als Nächstes?** Deshalb steht die Antwort ganz
oben und gross, über die ganze Breite, mit Treffpunkt, Zuständigkeit und den
Teilnehmenden aus der Bischofschaft. Darunter der ganze Plan, nach Monaten
gruppiert wie in der Tabelle – und untereinander steht überall dasselbe:
Datum, Aktivität, Treffpunkt, Zuständig, Teilnahme. Auf schmalen Geräten
rücken die Angaben unter die Aktivität, statt sich in Spalten zu quetschen.

### Ansicht: Liste oder Kacheln

Oben rechts steht ein Knopf, hinter dem alles zur Darstellung zusammenkommt.
Er zeigt den gewählten Zeitraum an; ein Klick öffnet die drei Einstellungen:

| Einstellung     | Wahl                              | Was sie ändert                                                                  |
| --------------- | --------------------------------- | ------------------------------------------------------------------------------- |
| **Zeitraum**    | Kommend · Vergangen · Ganzer Plan | Welcher Ausschnitt gezeigt wird; Vergangenes steht rückwärts, das Letzte zuerst |
| **Darstellung** | Liste · Kacheln                   | Ein Fahrplan von oben nach unten – oder ein Feld aus Kacheln, je Termin eine    |
| **Abstand**     | Kompakt · Normal · Weit           | Polster, Abstände, Schriftgrad – und wie viele Kacheln nebeneinander stehen     |

Die **Liste** ist der Fahrplan: eine Zeile je Termin, ein Blick von oben nach
unten sagt, was der Monat bringt. Die **Kacheln** stellen jeden Termin für
sich hin – mit Datum, Art als angeschriebenem Etikett, Titel, allen Angaben
und der Bemerkung. Es fehlt in keiner der beiden Ansichten etwas.

**Wie viele Kacheln nebeneinander stehen, sagt der Abstand** – und zwar
umgekehrt zum Namen: **Kompakt** stellt auf einem breiten Bildschirm bis zu
drei nebeneinander und lässt viele Wochen auf einmal überblicken, **Normal**
höchstens zwei, **Weit** genau eine über die ganze Breite. Zwei Stufen, die
gleich viele Spalten zeigten, wären zweimal dieselbe Ansicht.

**Der Zeitraum stand früher als breite Knopfleiste über dem Plan.** Er hat
sie nicht verdient: Fast immer bleibt es bei «Kommend», und eine Leiste, die
man einmal im Jahr anfasst, nimmt dem Plan die oberste Zeile weg.

Die getroffene Wahl bleibt – **im Browser und am eigenen Konto**. Im Browser,
damit sie sofort und auch ohne Netz stimmt; am Konto, damit sie auf jedem
Gerät gilt. Wer den Plan am Laptop auf Kacheln gestellt hat, findet ihn am
Telefon genauso vor.

### Der Takt

Der Plan hat einen festen Rhythmus, und die App kennt ihn:

- **jeden Mittwochabend** eine Aktivität,
- **ausser am 3. Mittwoch im Monat** – dann ist FHV, und die AP-Aktivität
  fällt aus,
- **ausser in den Schulferien** – dann ist die halbe Klasse weg, und es
  findet nichts statt,
- **jeden Sonntag** die AP-Klasse, **von 11:35 bis 12:00 Uhr**,
- **ausser am 1. Sonntag im April und im Oktober** – dann ist
  Generalkonferenz, und in der Gemeinde findet nichts statt.

**Die Schulferien gehen der FHV vor.** Fällt der 3. Mittwoch in die Ferien,
steht dort «Schulferien Burgdorf – keine Aktivität» und nicht die FHV: Beide
erklären dieselbe Lücke, und die Ferien sind der Grund, den man sucht. Am
**Sonntag** ändern die Ferien nichts – die AP-Klasse findet auch in den
Sommerferien statt.

Der Ferienplan der Schulen Burgdorf steht in `lib/schoolHolidays.ts`,
Schuljahr für Schuljahr mit dem ersten und dem letzten Ferientag. Er gilt
für die ganze Stadt und ändert sich nie – eine Tabelle in den Einstellungen
wäre ein Formular, das niemand ausfüllt. Erfasst ist er zurzeit bis zu den
**Sommerferien 2029**; wer darüber hinaus plant, wird im Dialog «Termine
erzeugen» darauf hingewiesen. Nachtragen heisst: eine Zeile ergänzen, aus
dem [Ferienplan der Schule Burgdorf](https://www.schuleburgdorf.ch/ferienplan).

**Der Sonntag hat im September 2026 gewechselt.** Bis August war die Klasse
am 2. und 4. Sonntag und dauerte von 11 bis 12 Uhr; seit dem 1. September
2026 ist sie wöchentlich und dafür kürzer. Beides steht nebeneinander im
Code, und welches gilt, entscheidet das Datum des Termins – ein Plan reicht
Jahre zurück, und eine Klasse vom März 2026 war nun einmal eine Stunde
lang. Wer den Plan erzeugt, einen Termin anlegt oder die Themen einliest,
bekommt automatisch die Stunde, die an diesem Tag gilt.

Alles Übrige – Lager, Tempelbesuche, Pfahlanlässe, ein Samstag – ist ein
besonderer Anlass und kann an jedem beliebigen Tag stehen, ein- oder
mehrtägig.

Die vier Arten färben Rand und Symbol der Zeile und sind auf einen Blick
unterscheidbar: Aktivität (blau), AP-Klasse (violett), besonderer Anlass
(gelb), fällt aus (grau, durchgestrichen). Ein ausgefallener Abend bleibt bewusst **im Plan
stehen**: Ein fehlendes Datum sieht aus wie eine Lücke, die noch jemand
füllen muss; steht «FHV – keine Aktivität», «Schulferien Burgdorf – keine
Aktivität» oder «Generalkonferenz – keine Klasse» da, ist die Frage
beantwortet.

Ein Termin ohne Titel heisst «Noch offen» und ist genau das – ein Abend, der
noch zu planen ist. Auch das ist Absicht: Was fehlt, soll man sehen.

### Von wann bis wann

Jeder Termin trägt eine Zeitspanne – **von** und **bis**, beides von Hand
eingetragen. Das ist die Angabe, die im Excel-Plan fehlte, und sie
beantwortet die Frage, die ein Kalender sonst raten muss: wie lange der
Abend geht. Steht sie da, steht der Termin im abonnierten Kalender genau so
lange; bleibt sie leer, sagt der Plan nur, wann es losgeht – und das ist
ehrlicher als eine erfundene Länge.

Die **AP-Klasse** ist die einzige Art mit einer festen Stunde, und die App
kennt sie: Eine neu angelegte Klasse steht auf **11:35 bis 12:00** – vor
September 2026 auf 11 bis 12 –, und eine, bei der nichts erfasst ist, wird
trotzdem so gezeigt, im Plan wie im Kalender. Wer sie ausnahmsweise
verschiebt, trägt die Zeit am Termin ein; erfasst gilt vor üblich, und ihre
Länge nimmt sie mit: Eine Klasse ab 09:15 endet heute um 09:40, früher hätte
sie bis 10:15 gedauert. Wann ein Mittwochabend beginnt und wie lange er
dauert, weiss die App dagegen nicht; dort bleiben die Felder leer, solange
niemand etwas einträgt.

Bei einem **mehrtägigen** Anlass gehört der Beginn zum ersten und das Ende
zum letzten Tag: Das Lager geht von Freitag 18:00 bis Sonntag 14:00. Im
Kalender bleibt es trotzdem ein ganztägiger Balken über alle drei Tage – ein
Block von Freitagabend bis Sonntagmittag sähe aus, als wäre der Samstag
frei. Die beiden Zeiten stehen dort in der Beschreibung.

### Wann ein Termin vorbei ist

Die erfasste Zeit ist nicht bloss eine Angabe zum Lesen – an ihr hängt, was
die App als «kommend» ausgibt. Gerechnet wird deshalb **auf die Minute** und
nicht auf den Tag:

| Wann                     | Was dasteht                                        |
| ------------------------ | -------------------------------------------------- |
| vor dem Beginn           | «Heute», «Morgen», «In 5 Tagen»                    |
| zwischen Beginn und Ende | «Läuft»                                            |
| nach dem Ende            | nichts mehr – der Termin rückt unter **Vergangen** |

Die AP-Klasse von 11 bis 12 Uhr ist damit **um 12 Uhr** vorbei: Sie
verschwindet aus «Als Nächstes», aus dem Zeitraum «Kommend» und aus der
Kachel auf der Übersicht, und an ihre Stelle rückt der nächste Termin.
Vorher stand sie den ganzen Tag als «läuft» da und hielt den Platz besetzt.
Beide Seiten zählen dafür minütlich weiter – niemand muss neu laden.

Wo **keine Zeit** erfasst ist, bleibt es beim Tag: Ein Termin ohne Ende
läuft bis Mitternacht, und ein Termin ohne jede Zeitangabe steht den ganzen
Tag als «Heute» da, ohne zu behaupten, er laufe bereits – der Plan weiss ja
nicht, wann er losgeht. Ein **mehrtägiger** Anlass läuft dazwischen
durchgehend, auch am Samstagmorgen, an dem nichts angeschrieben ist.

### Ansehen und bearbeiten

Der Plan wird hundertmal öfter gelesen als geändert. Deshalb hat die Seite
zwei Zustände, und sie sind sauber getrennt:

- Der **Ansichtsmodus** ist der Normalfall und beim Aufruf immer der
  Ausgangspunkt. Er zeigt den Plan zum Lesen: keine Knöpfe zum Anlegen,
  keine anklickbaren Zeilen, nichts, was sich versehentlich verstellen
  lässt. Bemerkungen stehen hier ganz da, weil kein Klick weiterführt.

  Jeder Termin bekommt dabei so viel Platz, wie er braucht: oben das Datum
  und der **ganze Titel** – er wird nie abgeschnitten und bricht lieber um –,
  darunter **Zeit, Treffpunkt, Zuständig, Teilnahme BSS, Teilnahme
  Berater** und die Bemerkung, jede Angabe mit ihrer Beschriftung und nur,
  wenn sie ausgefüllt ist. Die Zeit steht als Spanne da – «11:00 – 12:00» –,
  und wo kein Ende erfasst ist, als blosse **Startzeit**. **Zuständig** steht bei jeder Art von Termin –
  wer eine Aktivität organisiert, ist die Auskunft, die im Plan gesucht wird.
  Wer das Kollegium des Monats führt, steht daneben über der Gruppe.

- Der **Bearbeitungsmodus** kommt auf Knopfdruck – **Bearbeitungsmodus**
  oben rechts. Erst dort erscheinen **+ Termin** und **Termine erzeugen**,
  erst dort öffnet ein Klick auf eine Zeile den Termin, und erst dort lässt
  sich die Leitung des Monats ändern. Der Knopf **Ansichtsmodus** führt
  zurück.

Den Umschalter sieht nur, wer Schreibrecht hat. Ein Zugang zum Ansehen
bleibt im Ansichtsmodus – nicht, weil ein Knopf fehlt, sondern weil es für
ihn keinen anderen Zustand gibt.

### Termine erzeugen

Der Knopf **Termine erzeugen** legt den Takt für einen Zeitraum an – etwa das
kommende Jahr –, ohne Titel, als Gerüst. Tage, an denen bereits etwas im Plan
steht, bleiben unangetastet; der Knopf lässt sich deshalb gefahrlos ein
zweites Mal drücken und füllt dann nur die Lücken.

Fünf Schalter, jeder mit der Zahl daneben, die er anlegen würde. **Was
angelegt wird:**

- **Aktivität an jedem Mittwoch** – ohne den 3. Mittwoch und ohne die
  Schulferien,
- **AP-Klasse an den Sonntagen** – mit ihrer Stunde, ohne die beiden
  Konferenzsonntage.

**Wann nichts stattfindet** – die drei erklärten Lücken, jede als «fällt
aus» im Plan:

- **«FHV – keine Aktivität»** am 3. Mittwoch im Monat,
- **«Schulferien Burgdorf – keine Aktivität»** an jedem Mittwoch der Ferien,
  auch am 3.,
- **«Generalkonferenz – keine Klasse»** am 1. Sonntag im April und im
  Oktober.

Die Klassen entstehen dabei mit ihrer Stunde, aber ohne Thema – im Plan
steht «Thema noch offen», bis der Import sie füllt. An den beiden
Konferenzsonntagen entsteht gar keine Klasse; auch der Themen-Import lässt
diesen Sonntag dann aus.

### Die Themen der Klasse

**Was in der Klasse behandelt wird, ist vorgegeben.** «Für eine starke
Jugend» gibt für jeden Monat vier Lektionen heraus, und der Plan übernimmt
sie, statt dass jemand sie abtippt: **Einstellungen → Importe → Themen
AP-Klasse**, Monatsseite einfügen, fertig. Wie das im Einzelnen geht, steht
unter [Themen der AP-Klasse importieren](#themen-der-ap-klasse-importieren).

Die vier Lektionen verteilen sich der Reihe nach auf den **ersten bis
vierten** Sonntag des Monats. Hat ein Monat fünf, bleibt der **letzte**
vorerst ohne vorgegebenes Thema; die Klasse findet statt, und im Plan steht
«Thema noch offen», bis jemand eines einträgt.

### Einen Termin ändern

Im Bearbeitungsmodus öffnet jede Zeile alle Felder der bisherigen Tabelle:
Datum (auf Wunsch mehrtägig), **Uhrzeit von – bis**, Art, Aktivität bzw.
Klasse, Treffpunkt, Zuständig, Teilnahme Bischofschaft, Teilnahme Berater
und die Bemerkung. Die Personenfelder sind Freitext wie in der Tabelle – die
Vorschlagsliste kommt aus dem, was schon im Plan steht, und hält die
Schreibweise einheitlich.

Die **Uhrzeit** ist eine Spanne aus zwei Feldern, und beide dürfen leer
bleiben – ein Termin, dessen Ende niemand kennt, soll keines vortäuschen.
Nur ein Ende ohne Beginn geht nicht, und ein Ende vor dem Beginn ebenso
wenig; beides sagt der Dialog beim Speichern. Bei **AP-Klasse** füllen sich
die beiden Felder selbst – 11:00 bis 12:00, und bei verschobenem Beginn eine
Stunde ab dort. Wer die Art wieder wechselt, ohne sie angefasst zu haben,
wird sie ebenso wieder los: Am Mittwochabend stünde sonst eine Zeit, die
niemand eingetragen hat.

Welches Kollegium einen Monat führt, steht neben der Monatsüberschrift
(«März 2026 · Leitung Diakone») und lässt sich dort direkt ändern.

### Wer den Plan sieht

**Jeder.** Der Plan steht unter `bss.alae.app/ap` offen – ohne Anmeldung, ohne
Konto, ohne Link mit Token. Er ist das Anschlagbrett der AP's: Er wird den
Jugendlichen, ihren Eltern und den Beratern geschickt, und ein Anschlagbrett,
für das man sich anmelden muss, wird nicht gelesen.

Es ist dieselbe Adresse für alle. Wer angemeldet ist, ruft `/ap` auf und sieht
den Plan wie bisher – der Link taugt also gleichermassen für die Gruppe der
Jugendführung wie für den Aushang. Wer nicht angemeldet ist, sieht dieselbe
Seite, bloss ohne alles, was ein Konto braucht:

|                                | ohne Anmeldung | AP-Kalender · nur ansehen | AP-Kalender · bearbeiten |
| ------------------------------ | -------------- | ------------------------- | ------------------------ |
| Plan lesen, Ansicht wählen     | ja             | ja                        | ja                       |
| **Abonnieren** (Link für alle) | ja             | ja                        | ja                       |
| Vergebene Links sehen          | –              | ja                        | ja                       |
| Links anlegen und widerrufen   | –              | –                         | ja                       |
| Bearbeitungsmodus              | –              | –                         | ja                       |
| Alles Übrige in der App        | –              | –                         | –                        |

Oben rechts steht statt des Benutzermenüs ein Knopf **Anmelden**; Seitenleiste
und untere Leiste fehlen, denn ohne Konto gibt es nichts, wohin sie führen
könnten. Jede andere Adresse – ausser dem [Putzplan](#wer-den-putzplan-sieht) –
führt weiterhin zur Anmeldung.

**Was damit öffentlich ist.** Genau das, was auf dem ausgedruckten Plan stünde:
Datum, Anlass, Treffpunkt, Zeit, Zuständigkeit, die Bemerkung – und welches
Kollegium den Monat führt. Wer einen Termin erfasst, schreibt damit ins
Schaufenster. Alles andere bleibt zu: Mitgliederliste, Berufungen, Sitzungen,
Ansprachen, sogar die Einstellungen (deshalb steht in der Kopfzeile
«Aktivitätenplan» statt des Gemeindenamens). Durchgesetzt wird das nicht in der
Oberfläche, sondern in `firestore.rules`; `npm run test:rules` prüft beide
Hälften – dass der Plan offen ist und dass sonst nichts mitkommt.

**Abonnieren geht ebenfalls ohne Konto.** Hinter **Abonnieren** steht zuoberst
der Link für alle – `bss.alae.app/api/ap.ics`, ohne Token. Nicht öffentlich ist
die **Liste der vergebenen Links**: Dort steht, wer welchen bekommen hat und
wann er zuletzt abgerufen wurde, und das ist eine Auskunft über Personen. Mehr
dazu unter [«Im eigenen Kalender
abonnieren»](#im-eigenen-kalender-abonnieren).

**Geändert wird weiterhin nur mit Konto.** Berater und Jugendführung, die den
Plan pflegen sollen, bekommen dafür einen Zugang, der **nur** den AP-Kalender
zeigt – wahlweise mit Schreibrecht oder nur zum Ansehen. Wie das eingerichtet
wird, steht unter [Rollen](#rollen). Der Unterschied ist sichtbar und nicht
bloss gemeint: Ohne Schreibrecht gibt es keinen Umschalter, keine Knöpfe zum
Anlegen und keine Zeile, die sich öffnen liesse.

**Suchmaschinen bleibt die Seite verwehrt.** Die App schickt für alle Adressen
`X-Robots-Tag: noindex, nofollow, noarchive` (siehe `netlify.toml`) – öffentlich
heisst hier «wer den Link hat», nicht «wer danach sucht».

### Im eigenen Kalender abonnieren

Der Knopf **Abonnieren** oben rechts gibt den Plan als Link heraus, den sich
Google Calendar, Apple Kalender und Outlook einrichten können. Danach steht
der Aktivitätenplan im eigenen Kalender neben allem anderen – und bleibt dort
aktuell: Neue Termine erscheinen, geänderte rücken, gelöschte verschwinden.
Niemand muss etwas exportieren, verschicken oder einlesen.

**Der Link für alle** steht zuoberst im Dialog und braucht kein Konto:

```
https://bss.alae.app/api/ap.ics
```

Das ist der Link, den man weitergibt – an die AP's, die Eltern, die Berater.
Den Knopf **Abonnieren** sieht deshalb jeder, der den Plan sieht, auch ohne
Anmeldung. Ein Token wäre hier kein Schutz mehr, seit der Plan unter `/ap`
ohnehin offensteht; es machte den Link bloss lang und seine Weitergabe zu
einem Vorgang.

**Ein Abo ist kein Export.** Der Kalender holt sich die Termine unter dem
Link immer wieder selbst. Nur eben nicht sofort: Wann er nachschaut,
bestimmt er selbst. Google meist alle paar Stunden, im ungünstigen Fall erst
am nächsten Tag; das lässt sich weder erzwingen noch einstellen. Apple ist
genügsamer – am Mac lässt sich das Intervall beim Kalender vorgeben, ab fünf
Minuten. Wer eine kurzfristige Änderung verlässlich ankommen lassen will,
sagt sie besser noch dazu.

**Wie lange ein Termin dauert.** So lange, wie am Termin steht: Beginn und
Ende gehen unverändert in den Kalender, und die **AP-Klasse** steht von **11
bis 12 Uhr** (siehe [Von wann bis wann](#von-wann-bis-wann)). Nur wo das
Ende fehlt, wird geschätzt – dann anderthalb Stunden, die übliche Länge
eines Mittwochabends. Und was gar keine Zeit trägt, steht als ganztägiger
Balken über dem Tag; eine erfundene Stunde wäre schlechter als gar keine.

**Wozu es daneben noch eigene Links gibt.** Der Link für alle zeigt den
ganzen Plan und ist anonym – zwei Dinge kann er deshalb nicht, und dafür
lassen sich eigene Links anlegen:

- **Zuschneiden.** Ein Link zeigt wahlweise nur bestimmte Arten. «Fällt aus»
  erklärt im Plan eine Lücke; im eigenen Terminkalender will man sie
  vielleicht nicht sehen.
- **Nachsehen, ob er ankommt.** Zu jedem eigenen Link steht, wann ein
  Kalenderprogramm ihn zuletzt geholt hat – die verlässlichste Antwort auf
  «warum sehe ich den Kalender nicht?». Beim Link für alle gibt es diese
  Zeile nicht; er wird nirgends vermerkt.

Widerrufen lässt sich ein eigener Link ebenfalls, und das war früher sein
eigentlicher Zweck. Heute ist es der kleinere: Der Plan steht ohnehin offen,
ein Widerruf nimmt also niemandem etwas weg, was er nicht anderswo bekäme.

> Einen Link deshalb weiterhin nach der **Person oder Gruppe** benennen, die
> ihn bekommt, und nicht nach seinem Inhalt. Ein Link «Nur Aktivitäten», den
> sich acht Leute teilen, lässt sich nicht einzeln zurücknehmen. Was ein Link
> zeigt, sagt die Auswahl der Arten daneben.

**Wer was darf.** Den Knopf **Abonnieren** sieht jeder, der den Plan sieht –
also alle, auch ohne Anmeldung. Dahinter unterscheidet sich, was er zeigt:

| | Ohne Anmeldung | Ansehen | Pflegen |
|---|---|---|---|
| Den Link für alle kopieren | ✓ | ✓ | ✓ |
| Vergebene Links sehen und kopieren | – | ✓ | ✓ |
| Widerrufene Links sehen | – | – | ✓ |
| Link anlegen, widerrufen, löschen | – | – | ✓ |

Die **Liste** der vergebenen Links bleibt den Konten vorbehalten, und zwar
nicht, weil sie den Plan schützte: Dort steht, wer welchen Link bekommen hat
und wann er zuletzt abgerufen wurde – «Bruder Müller, seit drei Monaten nicht
mehr abgerufen» ist eine Auskunft über eine Person und gehört nicht ins
Schaufenster. Wer bloss abonnieren will, braucht die Liste nicht; er nimmt den
Link zuoberst. Durchgesetzt wird das in den Zugriffsregeln und nicht bloss in
der Oberfläche.

So holt sich ein Berater seinen Link selbst, wenn er ein neues Telefon hat,
ohne dafür jemanden fragen zu müssen – ausstellen kann er aber keinen.

Steht bei einem Link **noch nie abgerufen**, hat das Kalenderprogramm ihn gar
nicht geholt – dann liegt es am Abo und nicht an den Terminen.

Ausgeliefert wird der Kalender von einer kleinen Netlify-Function
(`netlify/functions/ap-ics.mts`) – mit Token wie ohne. Was sie dafür braucht,
steht unter [Netlify](#netlify). Den Link für alle merkt sie sich dabei für
zehn Minuten: Eine Adresse, die jeder abrufen kann, soll nicht bei jedem
Aufruf den ganzen Plan aus der Datenbank lesen. Ein Kalenderprogramm schaut
ohnehin nur alle paar Stunden vorbei.

---

## Notizen

**Notizen** in der Seitenleiste, gleich unter den Pendenzen.

Für alles, was nicht an einer Sitzung, einem Mitglied oder einem Sonntag
hängt: der Gedanke aus einem Telefonat, eine Liste zum Mitdenken, der Entwurf
einer Ansage. Eine Notiz hat einen Titel und einen Text – mehr nicht. Keine
Farben, kein Anheften, keine Checklisten: Wer eine Aufgabe festhalten will,
legt eine Pendenz an; sie kann terminiert und zugewiesen werden und taucht in
der nächsten Sitzung wieder auf.

Jede Notiz gehört der ganzen Bischofschaft. Es gibt keine private Notiz und
darum auch keinen Schalter dafür – wie bei allem Übrigen in dieser App sehen
alle freigeschalteten Rollen denselben Bestand.

**Gespeichert wird laufend**, kurz nach dem letzten Tastendruck und noch
einmal beim Schliessen des Fensters; einen Speichern-Knopf gibt es nicht. Eine
neue Notiz entsteht erst beim ersten Speichern – wer das Fenster ohne Eingabe
wieder schliesst, hinterlässt keine leere Zeile in der Liste.

**Verweise** im Text – `https://…`, `www.…` und E-Mail-Adressen – sind
anklickbar, sobald das Feld verlassen wird. Ein Griff in den Text macht daraus
wieder das Eingabefeld.

Über **Ansicht** lässt sich einstellen, ob die Notizen als Liste oder als
Kacheln erscheinen und wie viel jede von sich zeigt (klein, komprimiert,
alles). Am grossen Bildschirm bestimmt zusätzlich ein Schalter im Fenster, wie
breit eine geöffnete Notiz werden darf. Beides gilt pro Gerät, nicht pro
Notiz. Die Suche durchsucht Titel und Text; zuoberst steht, was zuletzt
bearbeitet wurde – mit Datum und Namen dessen, der es getan hat.

**Reihenfolge.** Ebenfalls unter **Ansicht**: _Zuletzt bearbeitet_ (der
Normalfall) oder _Eigene_. In der eigenen Reihenfolge stehen an jeder Notiz
zwei Pfeile zum Verschieben; anders als Darstellung und Grösse gilt sie für
alle, nicht nur für das eigene Gerät. Eine neue Notiz ist noch nicht
einsortiert und steht zuoberst, bis sie verschoben wird. Während einer Suche
fehlen die Pfeile – sie zeigt nur einen Ausschnitt, und danach liesse sich
keine Reihenfolge festhalten.

---

## Berufungen

**Berufungen** in der Seitenleiste. Die Seite zeigt den Organisationsplan der
Gemeinde: je Organisation, wer welche Aufgabe hat – in der Reihenfolge des
LCR, also Präsident, Ratgeber, dann die übrigen. Was ausserhalb der Einheit
liegt (Pfahl, Seminar, Institut, Mission), steht in einer eigenen Sparte am
Ende.

**Unterkapitel wie im LCR.** Innerhalb einer Organisation steht nicht eine
Liste von sechsundzwanzig Namen, sondern die Einteilung, die das LCR führt: in
der PV _PV-Präsidentschaft_, _Musik_, _Tapfere 10_, _Tapfere 8_, _WDR 6/7_,
_Sonnenstrahlen_, _Kindergarten_, _PV-Aktivitäten_; im Ältestenkollegium
_Präsidentschaft_, _Lehrkräfte_, _Betreuung_, _Aktivitäten_, _Dienst am
Nächsten_ – und so in jeder Organisation. Die Reihenfolge ist die der Quelle,
die Präsidentschaft steht also zuoberst und nicht unter «P».

Das ist der einzige Ort, an dem steht, wer welche Klasse unterrichtet: Die
Bezeichnung «PV-Lehrer(in)» sagt es nicht, «Sonnenstrahlen» schon. Wo das LCR
keine Einteilung führt – die Bischofschaft und die Gemeindemissionare stehen
dort ungeteilt, und aus der übernommenen Berufungshistorie kommt gar keine
mit –, stehen die Berufungen ohne Überschrift an ihrer Stelle statt unter
einer erfundenen.

**Gelesen, nicht geschrieben.** Es gibt keinen Knopf für eine neue Berufung,
kein Bearbeiten und kein Löschen. Der ganze Bestand kommt aus dem LCR und wird
dort gepflegt; erfasst wird er unter **Einstellungen → Importe → Berufungen**,
eingefügt aus der Zwischenablage. Von Hand nachzuführen hiesse, zwei Stände
nebeneinander zu führen – und der eine wäre über kurz oder lang der falsche.
Was in der App entstünde, wäre beim nächsten Import ohnehin wieder weg:
überschrieben oder als «fehlt in der Quelle» entlassen.

**Vier Ausschnitte**, unter **Ansicht** oben rechts:

| Ausschnitt        | Was darin steht                                                     |
| ----------------- | ------------------------------------------------------------------- |
| **Aktuell**       | Alles, was gerade gilt – bestätigt und eingesetzt                   |
| **Ohne Berufung** | Mitglieder, zu denen keine laufende Berufung erfasst ist            |
| **Entlassen**     | Abgegebene Berufungen, mit Zeitraum                                 |
| **Alle**          | Beides zusammen, einschliesslich der übernommenen Berufungshistorie |

**Eine einzelne Organisation**, gleich darunter zum Aufklappen: _Alle
Organisationen_, _Bischofschaft_, _Ältestenkollegium_, _PV
(Primarvereinigung)_ … und zuunterst _Ausserhalb der Einheit_. Damit steht die
PV für sich allein da – mit ihren Unterkapiteln, so wie das LCR sie führt.

Zur Wahl stehen nur Sparten, in denen der gewählte Ausschnitt auch etwas
hergibt; die Zahl dahinter sagt vorher, wie viel. «Ausserhalb der Einheit»
steht neben den Organisationen und nicht darin: Eine Pfahlberufung trägt zwar
auch eine Organisation, gehört aber nicht zum Organisationsplan der Gemeinde –
wer «Sonntagsschule» wählt, meint die eigene. Auf **Ohne Berufung** wirkt die
Wahl nicht: Wer keine Berufung hat, steht in keiner Organisation.

Im selben Menü steht der **Kreis**: _Alle Mitglieder / Nur Aktive_. Er gilt für
alle vier Ausschnitte: Wer inaktiv ist, verschwindet damit samt seinen
Berufungen aus der Liste. Wer im Mitgliederverzeichnis gar nicht (mehr) steht,
bleibt sichtbar – über seinen Status lässt sich nichts sagen, und eine
Berufung stillschweigend verschwinden zu lassen wäre das Schlechtere.

**Geschlecht und Alter** schränken weiter ein: nur Männer, nur Frauen, «ab 18»,
«bis 30» – beide Grenzen freilassbar. Sie beantworten die Frage vor einer
Berufung («wer käme dafür überhaupt in Frage?»), ohne dass man die Liste im
Kopf durchgehen muss. Sobald eine solche Einschränkung gilt, fällt heraus, wer
sich nicht zuordnen lässt: Ohne Datensatz im Verzeichnis ist weder Geschlecht
noch Alter bekannt, und ihn trotzdem zu zeigen hiesse, die Einschränkung
stillschweigend zu übergehen.

**Die Reihenfolge** ist ebenfalls dort wählbar – auf- und absteigend:

| Sortierung       | Wirkung                                                                |
| ---------------- | ---------------------------------------------------------------------- |
| **Organisation** | Die Vorgabe: Sparte für Sparte, darin die Reihenfolge des LCR          |
| **Name**         | Alphabetisch nach der Person                                           |
| **Bezeichnung**  | Alphabetisch nach der Aufgabe                                          |
| **Alter**        | Aufsteigend heisst: die Jüngsten zuerst                                |
| **Bestätigung**  | Nach dem Datum der Bestätigung – wer am längsten dient, steht zuoberst |

Nur **Organisation** hält die Liste in Sparten und Unterkapitel; jede andere
Ordnung macht daraus eine einzige Liste. Anders ginge es nicht – «alle nach
Alter» hat keine Antwort, solange die Sparten dazwischenstehen. Dafür stehen in
der flachen Liste Organisation und Unterkapitel bei jedem Eintrag, damit
unterwegs nicht verloren geht, wohin eine Berufung gehört.

**Alle Filter entfernen** steht zuunterst im Menü und nimmt alles darüber
zurück – Ausschnitt, Organisation, Kreis, Geschlecht, Alter, Sortierung und
das Suchwort. Danach steht wieder die Standardansicht da: _Aktuell_, alle
Mitglieder, alle Organisationen, jedes Geschlecht, keine Altersgrenze, nach
Organisation sortiert. Solange ohnehin die Vorgabe gilt, ist der Knopf
ausgegraut: Einer, der immer bereitsteht und meist nichts tut, lässt einen
jedes Mal nachsehen, ob überhaupt etwas eingeschränkt war.

**Ohne Berufung** beantwortet die Frage, die vor jeder neuen Berufung steht.
Sie beantwortet sie ehrlich: In der Liste steht die ganze Gemeinde, Kinder
eingeschlossen – deshalb steht das Alter dabei, und deshalb gibt es Kreis,
Geschlecht und Altersgrenze. Eine Berufung ausserhalb der Einheit zählt mit;
auch sie ist eine Aufgabe. Wo eine frühere Berufung erfasst ist, steht sie mit Zeitraum daneben:
War da schon einmal etwas, und wie lange ist es her?

**Ein Griff auf eine Zeile führt zur Person.** Was die Seite sonst noch
beantworten könnte – seit wann, wie oft, was davor –, steht im Profil, und
«Zurück» führt von dort wieder hierher. Die Suche greift auf Name, Position,
Organisation und Unterkapitel zu – «Sonnenstrahlen» findet die Lehrerinnen
dieser Klasse –, in der Ansicht «Ohne Berufung» auf den Namen.

**Auch hier reicht die Suche über die Filter hinaus.** Wer einen Namen sucht,
den _Aktuell_ oder _Nur Aktive_ wegnimmt, findet ihn unter dem Ergebnis;
unter _Ohne Berufung_ steht dort, wer bereits eine hat – mit der laufenden
Berufung daneben, denn genau sie ist der Grund, weshalb die Person oben fehlt
(siehe [«Weitere Treffer ausserhalb der
Filter»](#weitere-treffer-ausserhalb-der-filter)).

---

## Mitglieder

**Mitglieder** in der Seitenleiste zeigt das Verzeichnis: Name, Alter, Ort und
wann jemand zuletzt gesprochen hat. Auch hier wird gelesen und nicht
geschrieben – der Bestand kommt aus dem LCR (siehe unten).

Über der Liste steht die **Suche** (Name, E-Mail, Telefon, Ort). Alles andere
steht unter **Ansicht** oben rechts:

- **Status** – Aktiv, Inaktiv, Alle
- **Geschlecht** – nur Männer, nur Frauen
- **Organisation** – PV, JD/AP, JAE, AE (mehrere wählbar)
- **Alter** – «ab», «bis», beides freilassbar
- **Filter zurücksetzen** – nimmt alle vier Einschränkungen weg
- **Sortierung** – Nachname, Vorname, Alter, _Ansprache zuletzt_, _Gebet
  zuletzt_; jeweils auf- und absteigend

«Ansprache zuletzt» und «Gebet zuletzt» sind die beiden Fragen, die vor jedem
Sonntag stehen; wer noch nie an der Reihe war, steht dabei zuoberst. Ist nach
dem Gebet sortiert, steht das Datum auch in der Zeile – eine Liste soll
ausweisen, wonach sie geordnet ist. **Alter aufsteigend** heisst: die Jüngsten
zuerst.

Die Suche steht in der Adresse, die Einstellungen im Browser: Wer ein Profil
öffnet und zurückkommt, findet dieselbe Liste vor, die er verlassen hat.

**Die Suche geht über die Filter hinaus.** Wer «Meier» sucht, während nur die
Aktiven eingestellt sind, findet den inaktiven Meier unter dem Ergebnis –
abgesetzt und benannt (siehe [«Weitere Treffer ausserhalb der
Filter»](#weitere-treffer-ausserhalb-der-filter)).

### Filter nach Organisation

Vier Gruppen, und sie schliessen lückenlos aneinander an:

| Gruppe     | Von                                                | Bis                                              |
| ---------- | -------------------------------------------------- | ------------------------------------------------ |
| **PV**     | genau 1½ Jahre                                     | 31. Dezember des Jahres, in dem das Kind 11 wird |
| **JD / AP** | 1. Januar des Jahres, in dem jemand 12 wird       | 18. Geburtstag                                   |
| **JAE**    | 18. Geburtstag, solange unverheiratet              | –                                                |
| **AE**     | 36. Geburtstag, solange unverheiratet              | –                                                |

**Zwei davon rechnet die App, zwei nicht.** PV und JD/AP hängen allein am
Geburtsdatum – das steht am Mitglied, und daraus ergibt sich die Gruppe von
selbst. Der Wechsel geschieht dabei so, wie er in der Gemeinde auch
geschieht: Wer im laufenden Jahr elf wird, bleibt bis Silvester in der PV, und
am 1. Januar darauf ist er bei JD/AP – nicht erst am zwölften Geburtstag.

Ob jemand verheiratet ist, steht dagegen nirgends in dieser App und soll es
auch nicht: Es ändert sich, ohne dass es jemand meldet. Deshalb kommen **JAE
und AE aus den beiden Listen des LCR** («Einstellungen → Importe →
Alleinstehende») und stehen danach als Schlagwort am Mitglied. Von Hand wird
daran nichts gesetzt.

> **Die Lücke zwischen zwei Importen schliesst die App selbst.** JD/AP endet
> auf den Tag genau mit dem achtzehnten Geburtstag; die Liste wird alle paar
> Monate aufgefrischt. Wer dazwischen achtzehn wird, gilt bis zum nächsten
> Import als JAE – gerechnet aus dem Datum des letzten Imports, ohne dass
> etwas geschrieben oder geraten würde. Sobald die Liste das nächste Mal
> eingelesen ist, zählt wieder allein sie.

**Mehrere Gruppen wirken als «oder», mit den übrigen Filtern als «und».** _JAE_
und _AE_ nebeneinander ergeben beide Listen; _JAE_ zusammen mit _Frauen_ und
_Alter 18–25_ ergibt genau die Liste, nach der am Sitzungstisch gefragt wird.
Nichts gewählt heisst «alle» – das sagt der erste Chip, und ein Griff darauf
stellt es wieder her.

**Filter zurücksetzen** nimmt Status, Geschlecht, Organisation und Alter in
einem Zug weg; danach steht wieder die ganze Gemeinde da. Die **Sortierung
bleibt**: Sie schränkt nichts ein, sondern ordnet nur – wer nach dem Alter
sortiert arbeitet, soll das danach weiterhin tun. Solange nichts eingeschränkt
ist, steht der Knopf ausgegraut da.

Im Profil steht die Gruppe als Etikett neben dem Namen, vor den frei
vergebenen Schlagworten.

### Ansprachen und Gebete im Profil

Im Profil steht eine Kachel **Ansprachen und Gebete** – die beiden Fragen, die
vor jedem Sonntag stehen, und sie stehen beisammen, weil sie zusammen gestellt
werden. Je Hälfte dasselbe: wann die Person zuletzt dran war (und vor wie
vielen Monaten), ob sie im Moment angefragt werden kann, und darunter die
letzten Einträge. Ein Gebet, das noch bevorsteht, ist als **geplant**
angeschrieben; «zuletzt» meint immer das Gewesene.

**Der Stand steht in Worten da**, nicht nur als Etikett: «Nicht für Ansprachen
anfragen bis 31.12.2026 · vermerkt am 02.07.2026». Wann die Entscheidung fiel,
gehört dazu – ein «nicht anfragen» ohne Zeitpunkt lässt offen, ob es von
letzter Woche stammt oder von vor drei Jahren. Läuft der Vermerk ab, steht die
Person wieder als anfragbar da, und das abgelaufene Datum erklärt, warum sie
eine Weile fehlte. Gilt ein Vermerk gerade, steht er zusätzlich als Etikett
oben neben dem Namen.

### Bearbeiten: nur, was die App selbst führt

**Bearbeiten** im Profil öffnet genau das, was das LCR nicht kennt:

| Feld                                     | Wozu                                           |
| ---------------------------------------- | ---------------------------------------------- |
| **Status**                               | Aktiv oder inaktiv                             |
| **Letzte Ansprache**                     | Steuert die Auswertung «lange nicht mehr dran» |
| **Kann für Ansprachen angefragt werden** | Haken, dazu wahlweise ein «nicht anfragen bis» |
| **Kann für Gebete angefragt werden**     | Dasselbe für das Gebet                         |
| **Notiz** und **Schlagworte**            | Freitext zur Person                            |

**JAE und AE stehen nicht im Feld «Schlagworte».** Sie kommen aus den Listen
des LCR und werden dort auch wieder weggenommen; als Text zum Überschreiben
stünden zwei Wahrheiten nebeneinander. Wer die übrigen Schlagworte ändert,
lässt sie deshalb unberührt.

Name, Geschlecht, Geburtsdatum, Adresse, Kontakt und Betreuung stehen
weiterhin im Dialog, lassen sich aber nicht ändern. Sie kommen aus dem LCR und
werden dort gepflegt: Von Hand nachgeführt hiesse, zwei Stände nebeneinander
zu führen – und beim nächsten Import wäre der eine ohnehin überschrieben.

Die beiden Haken tragen ein **«bis wann»**, sobald sie weg sind. Leer heisst
«auf Weiteres»; mit Datum steht die Person am Tag danach von selbst wieder in
den Vorschlägen, ohne dass jemand daran denken müsste. Darunter steht, wann
die Entscheidung zuletzt geändert wurde – und dieser Zeitpunkt wird nur dann
neu gesetzt, wenn sich tatsächlich etwas geändert hat. Ein Datum, das jedes
Speichern erneuert, beantwortete die Frage «seit wann?» nicht mehr.

---

## KI Assistent

Das Zeichen oben rechts neben dem Profilbild öffnet ihn; er steht jedem Konto
mit Vollzugriff offen. Die Seite besteht aus dem Verlauf und einem Feld:
schreiben, Dateien anhängen (Bild, PDF, Word, Text), diktieren – und dem
Schalter **Direkt ausführen**.

- **Aus** (Vorgabe): Was er ändern möchte, steht als Vorschlag unter der
  Antwort und geschieht erst beim **Bestätigen**.
- **Ein**: Er führt es sofort aus. Jede Karte hat ein **Rückgängig**.

Er kann nachsehen (Mitglieder, Berufungen, Sitzungen, Traktanden, Pendenzen,
Sonntage, Ansprachen, Notizen, Aktivitäten, Putzplan, Lieder) und eintragen:
Traktanden und Pendenzen, Notizen, Ansprachen, Gebete, Lieder,
Bekanntmachungen und Aktivitäten. **Löschen kann er nichts**, und Mitglieder,
Berufungen und Einstellungen ändert er nicht. Er arbeitet im Browser mit den
Rechten des angemeldeten Kontos und über dieselben Dienste wie die App selbst;
was er einträgt, steht also ganz normal im [Zugriffsprotokoll](#zugriffe).

### Was gespeichert wird: nichts vom Gespräch

In den Fragen stehen Namen von Mitgliedern. Deshalb:

- **Das Gespräch liegt nur im Arbeitsspeicher des Browsers.** Neu laden,
  abmelden oder «Neues Gespräch», und es ist weg. Weder Firestore noch der
  Browser-Speicher noch ein Protokoll bekommen etwas davon zu sehen. Das Gerät
  merkt sich einzig die Stellung des Schalters.
- **Die Netlify-Function `ki.mts` reicht nur durch.** Sie hält den Schlüssel,
  prüft das Konto und vergisst jede Runde wieder. Im Fehlerfall protokolliert
  sie Status und Art des Fehlers, nie einen Text.
- **Festgehalten wird eine Zahl:** was der Monat gekostet hat
  (`aiUsage/2026-12`). Daraus entsteht «Diesen Monat 3 % verbraucht». Kein
  Browser kann dieses Dokument lesen oder ändern.
- **Der Anbieter** (Anthropic) verarbeitet die Fragen und löscht sie nach
  seinen Bedingungen in der Regel innert dreissig Tagen; trainiert wird damit
  nicht. Das Modell ist bewusst eines, das keine längere Aufbewahrung verlangt
  – siehe `src/lib/kiCosts.ts`, bevor dort eines ausgetauscht wird.
- **Das Diktat** läuft über die Spracherkennung des Browsers. Der Ton geht
  dabei an dessen Hersteller (Google, Apple), nicht an die App und nicht an
  Anthropic. Wer das nicht möchte, tippt.

### Wie es technisch läuft

Die Werkzeuge laufen im Browser, nicht auf dem Server: Das Modell bittet um
eines, `services/kiSession.ts` führt es aus und schickt das Ergebnis mit der
nächsten Runde zurück (`lib/kiLoop.ts`). Eine Function lebt bei Netlify
höchstens 60 Sekunden; dauert eine Antwort länger, wird sie abgeschnitten und
nahtlos fortgesetzt.

Lokal ausprobieren lässt er sich ohne Schlüssel nicht, wohl aber ohne echte
Daten: mit den [Emulatoren](#lokale-entwicklung-mit-emulatoren),
`npx netlify dev` und `KI_ANTHROPIC_KEY` in der `.env`.

---

## Admin-Importe

Fünf Importe haben den Bestand beim Umstieg ein einziges Mal gefüllt und
werden seither nicht mehr gebraucht:

| Import             | Was er einmal getan hat                                     |
| ------------------ | ----------------------------------------------------------- |
| **Aktivitäten AP** | den bisherigen Jahresplan der Priestertumskollegien geholt  |
| **Sitzungen**      | vier Jahre Protokolle als Sitzungsgeschichte nachgetragen   |
| **Verlauf**        | Ansprachen und Gebete aus der bisherigen Tabelle übernommen |
| **Liederlisten**   | die drei Gesangbücher eingelesen                            |
| **Putzgruppen**    | die Gruppeneinteilung fürs Putzen aus dem PDF übernommen    |

Sie stehen deshalb für sich: in der Registerleiste über den Importseiten
hinter einem Strich, in den Einstellungen in einem eigenen Block – und
sichtbar allein für das Administrator-Konto (siehe [Rollen](#rollen)). Wer
die App im Alltag benutzt, sieht nur noch die fünf Importe, die tatsächlich
wiederkehren: Mitglieder, Berufungen, Betreuung, Alleinstehende und die
Themen der AP-Klasse.

Entfernt sind sie nicht – beim Einrichten der nächsten Gemeinde brauchte es
sie wieder. Auch ihre Adressen bestehen weiter; für jedes andere Konto
führen sie zurück auf «Mitglieder importieren».

**Eine Sperre ist das nicht.** Die Zugriffsregeln kennen die Unterscheidung
nicht: Wer Vollzugriff hat, darf diese Sammlungen weiterhin schreiben – und
muss es auch, denn dieselben Daten entstehen im Alltag von Hand. Die
Trennung räumt die Oberfläche auf und hält fünf Gelegenheiten aus dem Weg,
versehentlich einen gepflegten Bestand zu ersetzen. Wo eine echte Grenze
verläuft, steht unter [Rollen](#rollen).

---

## Mitgliederliste importieren

**Einstellungen → Importe → Mitglieder**.

**Der einzige Weg ins Verzeichnis – und wieder heraus.** In der App lässt
sich kein Mitglied von Hand anlegen und keines von Hand löschen; es gibt
weder einen «Neu»- noch einen «Löschen»-Knopf. Das Verzeichnis kommt aus dem
LCR und wird dort gepflegt: Ein von Hand erfasster Datensatz wäre beim
nächsten Import entweder doppelt oder einer, den niemand wiederfindet, und
ein von Hand gelöschter wäre beim übernächsten wieder da, weil er im LCR nie
verschwand. Was die App darüber hinaus führt und das LCR gar nicht kennt –
Status, letzte Ansprache, «kann für Ansprachen und Gebete angefragt werden»,
Notiz, Schlagworte –, wird weiterhin am einzelnen Mitglied gepflegt
(**Bearbeiten** im Profil). Alles Übrige ist dort gesperrt.

Der Assistent führt durch vier Schritte: Quelle wählen, Spalten zuordnen
(wird geraten), Vorschau prüfen, importieren. Als Quelle dienen wahlweise
eine eingefügte Liste oder eine Datei.

**Liste einfügen (der übliche Weg).** Das Mitgliederverzeichnis im LCR lässt
sich nicht herunterladen – kopieren aber schon. Die Seite markieren
(Strg bzw. Cmd + A), kopieren und ins Textfeld einfügen. Kopf- und Fusszeilen
der Seite dürfen mitkommen, sie werden übersprungen. Gelesen werden Name,
Geschlecht und Geburtsdatum aus der Kopfzeile jeder Person, danach Strasse,
PLZ und Ort sowie Telefonnummer und E-Mail; Nummern mit Vorwahl 076–079
landen unter «Mobile», alle übrigen unter «Telefon». Vermerke wie «nicht
getauft» stehen als Spalte «Hinweis» bereit und lassen sich im
Zuordnungsschritt der Notiz zuweisen. Unter dem Textfeld steht laufend, wie
viele Personen erkannt wurden.

**Datei.** Unterstützt werden `.xlsx` und `.csv`, per Auswahl oder
Drag-and-drop. Die erste Zeile mit Inhalt gilt als Spaltenüberschrift.

Beim wiederholten Import erkennt die App bestehende Personen – zuerst über die
Mitglieds-Nummer, sonst über Name und Geburtsdatum, notfalls über den Namen
allein (dann mit Warnung). **Umlaute zählen in beiden Schreibweisen:** «Römer»
ist «Roemer», «Bürge» ist «Buerge» (`lib/memberMatch`, geprüft in
`tests/member-match.test.ts`). Das LCR wechselt die Schreibweise gelegentlich;
ohne diese Regel legte der Import die Person neu an und entfernte die
bisherige samt ihrem Verlauf. Ändert sich die Schreibweise, übernimmt der
Import die neue und sagt es in der Vorschau («Bisher ‹Roemer, Aaron Erich› –
Schreibweise wird übernommen»). Drei Schalter schützen gepflegte Daten:

- **Leere Zellen ignorieren** – ein leeres Feld löscht nichts Bestehendes
- **Notizen behalten** – in der App erfasste Notizen bleiben unangetastet
- **Status behalten** – aktiv/inaktiv wird nicht überschrieben

Damit der Abgleich beim nächsten Mal sicher greift, lohnt es sich, eine Spalte
mit der Mitglieds-Nummer mitzuliefern und als «Mitglieds-Nr.» zuzuordnen.

### Wer in der Quelle fehlt

Die eingefügte LCR-Seite gilt als der **ganze Bestand**: Wer dort nicht mehr
steht, gehört nicht mehr zur Gemeinde und wird beim Import entfernt. Weil
sich in der App niemand von Hand löschen lässt, ist das der einzige Ort, an
dem der Wegzug nachvollzogen wird.

Die Vorschau nennt die Betroffenen deshalb **namentlich** und nicht bloss als
Zahl – ein versehentlich nur halb kopiertes Verzeichnis fällt an den Namen
sofort auf, an einer Zahl erst hinterher. Bei jeder Person stehen Alter, Ort,
Status und letzte Ansprache, und **jede lässt sich einzeln abwählen**: Wer
vorerst bleiben soll, bleibt, die übrigen werden entfernt. Der Haken oben
wählt alle oder keine – wer bewusst nur einen Ausschnitt einliest, nimmt
dort alle weg.

**Die Vorschau zeigt alle Zeilen**, nicht nur die ersten hundert – bei jedem
Import, von den Mitgliedern über Berufungen und Betreuung bis zu den
Liederlisten: Sie lässt sich blättern, und die Zeilenzahl je Seite ist wählbar
(25 bis «Alle»). Beim Mitgliederimport holt zusätzlich ein Filter heraus, was
einen zweiten Blick verdient – «Neu», «Aktualisieren», «Übersprungen», «Mit
Hinweis».

Gelöscht wird erst, wenn alles Übrige geschrieben ist: Bricht der Import in
der Mitte ab, ist zu wenig geschrieben – aber nichts zu viel entfernt.
Erfasste Ansprachen und Berufungen bleiben bestehen; sie tragen den Namen
mitgeschrieben und bleiben lesbar, verlieren aber ihren Bezug zur Person.

---

## Berufungen und Betreuung importieren

Reiter im Import-Bereich führen zu allem, was sich von aussen übernehmen lässt:
**Mitglieder**, **Berufungen**, **Betreuung**, **Putzplan**, **Verlauf** und
**Lieder**. Die drei aus dem LCR gehen denselben Weg wie beim
Mitgliederverzeichnis – Seite markieren, kopieren, einfügen; nur die
Spaltenzuordnung entfällt, weil der Aufbau feststeht.

Die Mitglieder kommen zuerst. Berufungen und Betreuungsaufträge ordnen ihre
Einträge erfassten Personen zu und überspringen, was sie nicht findet – so
entstehen aus einem Tippfehler keine stillen Karteileichen.

Beim Abgleich zählt der Nachname in **beiden Schreibweisen**: «Buerge» findet
«Bürge», «Graeppi» findet «Gräppi», und umgekehrt. Ein Vorname greift auch als
zweiter – steht in der Quelle «Christiane», passt das zu «Anne Christiane» –,
und abgekürzte Zweitnamen («Joshua B.») ebenso. Ein halber Treffer gilt
bewusst nicht als Treffer: Was übrig bleibt, wird gemeldet statt geraten.

**Berufungen.** Drei Sparten stehen zur Wahl. Zwei davon kommen aus dem LCR
und werden dort getrennt geführt: _Berufungen der Gemeinde_ (die Seite
«Organisationen») und _Ausserhalb der Einheit_. Welche vorliegt, wird vor dem
Einfügen gewählt – die zweite Seite trägt kein Merkmal, an dem sie sich
erkennen liesse, und die Wahl entscheidet mit, welcher Bereich ersetzt wird.
Die dritte, die _Berufungshistorie_, kommt aus der eigenen Tabelle der
Gemeinde und ersetzt nichts (siehe [unten](#berufungshistorie-übernehmen)).

Die Trennung ist keine Kosmetik: Der Sonntagsschulpräsident des Pfahls ist
nicht der Sonntagsschulpräsident der Gemeinde. Beide tragen dieselbe
Bezeichnung, und ohne die Unterscheidung überschriebe der eine den anderen.
In der Berufungsliste stehen sie deshalb in eigenen Sparten, im Detail einer
Person sind die auswärtigen als solche gekennzeichnet.

Bestehende Berufungen werden über Person, Rolle, Organisation und Bereich
erkannt und aktualisiert. Offene Berufungen («Berufung offen») werden gezählt,
aber nicht geschrieben.

**Die Unterkapitel kommen mit.** Die Seite «Organisationen» gliedert jede
Organisation weiter – die PV in _PV-Präsidentschaft_, _Musik_, _Tapfere 10_,
_Sonnenstrahlen_ …, das Ältestenkollegium in _Präsidentschaft_, _Lehrkräfte_,
_Betreuung_ … Diese Überschriften werden mitgelesen und stehen in der Vorschau
neben der Organisation; in der Berufungsliste gliedern sie danach die Sparte
(siehe [Berufungen](#berufungen)). Wer die Klasse wechselt, behält denselben
Eintrag – das Unterkapitel gehört zur Berufung und nicht zu ihrer Kennung.

**Betreuung.** Die Seite _Betreuungsaufträge_ mit allen Organisationen und
allen Personen anzeigen lassen, dann kopieren. Pro Person entstehen zwei
Listen: mit wem zusammen betreut wird und wer betreut wird.

### Was dabei wegfällt

Beide Importe **ersetzen** ihren Bereich, statt ihn zu ergänzen: Die LCR-Seite
ist die vollständige Wahrheit über den aktuellen Stand. Wer aus einer
Betreuungspartnerschaft herausfällt, verschwindet auch hier; eine Berufung, die
das LCR nicht mehr führt, wird entlassen.

Entlassen heisst nicht löschen – die Berufung behält ihren Verlauf und steht
weiterhin unter «Entlassen». Wer in der Vorschau prüfen will, was wegfällt,
findet es dort einzeln aufgeführt, bevor etwas geschrieben wird.

Drei Vorkehrungen halten die Ersetzung in Grenzen:

- **Nur so weit wie die Quelle.** Ersetzt wird, was die eingefügte Seite
  abdeckt. Wer bloss die Sonntagsschule kopiert, entlässt niemanden in der FHV,
  und die Seite «ausserhalb der Einheit» rührt die Gemeinde nicht an.
- **Nichts in Vorbereitung.** Vorgeschlagene und ausgesprochene Berufungen
  stehen nicht im LCR und können dort deshalb auch nicht fehlen.
- **Nichts bei leerer Quelle.** Gibt die Kopie nichts her, wird nichts
  entlassen.

Wer bewusst nur einen Ausschnitt einfügt, kann das Entlassen in der Vorschau
zusätzlich abschalten.

### Berufungswechsel

Der Regelfall einer Umberufung: Jemand gibt eine Aufgabe ab und erhält am
selben Sonntag eine neue. Das LCR erzählt davon nichts – dort ist die alte
Berufung schlicht verschwunden, und ohne weiteres Zutun stünde als
Entlassungsdatum der Tag, an dem zufällig importiert wurde.

Fällt bei einer Person eine Berufung weg und kommt zugleich eine neue dazu,
zeigt die Vorschau das deshalb als eigenen Punkt:

> **Cadonau, Rita**
> Neue Berufung: Sonntagsschullehrer · Sonntagsschule · bestätigt 4 Feb 2024
> Wurde entlassen als: JD-Leiterin · Junge Damen
> Entlassung per **04.02.2024**

Das vorgeschlagene Datum ist das Berufungsdatum der neuen Berufung – der Tag,
an dem die bisherige Aufgabe endete. Es lässt sich vor dem Schreiben von Hand
ändern, und wer den Haken entfernt, macht daraus eine gewöhnliche Entlassung
auf den heutigen Tag.

Eine so entlassene Berufung wandert in die **Historie**: Sie ist ein
abgeschlossener Abschnitt und bleibt es. Erhält die Person dieselbe Aufgabe
Jahre später erneut, entsteht ein zweiter Eintrag, und beide Abschnitte stehen
im Profil nebeneinander. Eine gewöhnliche Entlassung ohne neue Berufung lebt
dagegen wieder auf, wenn das LCR die Berufung erneut führt – dort ist meist
eine unvollständige Kopie im Spiel.

Gepaart wird der Reihe nach und höchstens einmal: Wer zwei Berufungen abgibt
und eine neue erhält, hat einen Wechsel und eine gewöhnliche Entlassung –
welche welche ist, weiss die Quelle nicht, und geraten wird nichts. Beides
steht in der Vorschau und lässt sich dort richtigstellen.

---

## Alleinstehende importieren

**Einstellungen → Importe → Alleinstehende**.

Ob jemand verheiratet ist, steht in dieser App nirgends – und soll es auch
nicht: Es ändert sich, ohne dass es jemand meldet, und niemand hier möchte es
pflegen. Das LCR weiss es und führt daraus zwei Listen: **Junger
Alleinstehender Erwachsener** und **Alleinstehende Erwachsene**. Beide lassen
sich markieren und kopieren; danach lässt sich die Mitgliederliste nach
[**JAE** und **AE**](#filter-nach-organisation) filtern.

**Eine Seite für beide Listen.** Sie sehen gleich aus, werden gleich gelesen
und am selben Nachmittag geholt – zwei Unterseiten wären zweimal derselbe Weg.
Welche der beiden eingefügt wurde, sagt der Text selbst: Die Überschrift steht
darin, und sie wird erkannt. Die Wahl oben bleibt trotzdem stehen, denn wer
nur die Tabelle markiert, kopiert die Überschrift nicht mit.

Gelesen wird mit demselben Parser wie das Mitgliederverzeichnis – es ist
dieselbe Tabelle des LCR, nur mit weniger Spalten. Gebraucht werden davon drei
Angaben: Name, Geschlecht, Geburtsdatum. Anschrift, Telefon und E-Mail stehen
ohnehin schon am Mitglied.

**Zugeordnet wird über den Namen, und das Geburtsdatum entscheidet den
Zweifelsfall.** Wo in einer Gemeinde mit drei Familien desselben Namens zwei
Personen gleich heissen, bleibt nach dem Geburtsdatum eine übrig. Was danach
offenbleibt, wird in der Vorschau gemeldet und übersprungen – geraten wird
nicht.

**Die Liste ist die vollständige Wahrheit.** Wer darauf steht, bekommt das
Schlagwort; wer es trägt und nicht mehr darauf steht, verliert es. Anders
ginge es nicht: Wer heiratet, verschwindet aus der Liste des LCR und sonst
nirgends – ein Import, der nur ergänzte, liesse ihn für immer unter den
Alleinstehenden stehen. Wer das Schlagwort verliert, steht vor dem Schreiben
namentlich in der Vorschau.

Angerührt wird dabei nur das eine Schlagwort: Ein Import der JAE nimmt
niemandem das «AE» weg, und die frei vergebenen Schlagworte bleiben, wo sie
sind. Geschrieben wird nur, was sich ändert – bei einer Liste, die alle paar
Monate neu eingelesen wird, ist «unverändert» der Normalfall.

**Der Zeitpunkt wird festgehalten.** Er steht auf der Importseite und ist mehr
als ein Vermerk: Daran hängt, wer seither achtzehn geworden ist und deshalb
bis zum nächsten Import als JAE gilt (siehe
[oben](#filter-nach-organisation)).

---

## Berufungshistorie übernehmen

**Einstellungen → Importe → Berufungen → Berufungshistorie**, einmalig.

Das LCR kennt nur den heutigen Stand. Was jemand vorher schon getan hat –
zwei Jahre PV-Lehrerin, davor Sekretärin der JD –, steht dort nicht, wohl
aber in der Tabelle, welche die Gemeinde seit Jahren führt: eine Zeile je
Vorgang, mit Organisation, Amt, Name und den Daten von Berufung,
Bestätigung und Einsetzung. Dieser Import trägt sie nach. Danach beantwortet
das Profil einer Person die Frage, die vor jeder neuen Berufung kommt: Was
hat sie bisher gemacht?

Die Datei wird als `.xlsx` eingelesen, alle Blätter auf einmal – eine
Entlassung steht oft auf einem anderen Blatt als die Berufung, zu der sie
gehört. Welche Spalte was bedeutet, erkennt der Import an der Überschrift;
die Reihenfolge der Spalten darf sich über die Jahre geändert haben.

**Aus zwei Zeilen wird eine Berufung.** Die Tabelle führt Ereignisse: «B»
beruft, «E» entlässt. Erst beide zusammen ergeben, was die App unter einer
Berufung versteht – eine Aufgabe mit Anfang und Ende. Gesucht wird von der
Entlassung aus, unter den noch offenen Berufungen derselben Person in
derselben Organisation: zuerst beim gleich benannten Amt, dann beim
ähnlichsten, und wenn dort nur eine einzige offen ist, bei dieser. Ämter
werden dafür auf ihren Kern zurückgeführt – «1. Ratgeberin JD» und «Erste
Ratgeberin» meinen dasselbe, «Leherin» ist «Lehrerin».

Drei Eigenheiten der gewachsenen Liste sind berücksichtigt:

- **Das Kennzeichen «B/E» gibt es erst in den neueren Blättern.** Davor
  verrät sich eine Entlassung daran, dass «eingesetzt am» und «eingesetzt
  von» durchgestrichen sind – so hält es die Legende im Kopf der Tabelle
  fest.
- **Datumsangaben stehen in drei Schreibweisen** nebeneinander: als echtes
  Datum, als «24.03.13» und als «3/26/2017» aus der amerikanischen
  Oberfläche des LCR. Der Punkt heisst Tag zuerst, der Schrägstrich Monat
  zuerst. Was sich nicht sicher lesen lässt – «????», «längst» –, bleibt
  leer statt geraten.
- **Die Kürzel der Organisationen wechseln** («SoSch», «Soschu»,
  «Sonntagschule»). Die Hohepriestergruppe zählt zum Ältestenkollegium, das
  Aaronische Priestertum zu den Jungen Männern; was nach Pfahl, Seminar oder
  Institut aussieht, wird als Berufung ausserhalb der Einheit übernommen.
  Unbekannte Kürzel kommen unter «Übrige» mit und werden in der Vorschau
  genannt.

**Namen von Hand zuordnen.** Über zehn Jahre wechselt eine Gemeinde: Die
meisten offenen Namen gehören Weggezogenen. Die Vorschau listet jeden davon
mit seiner Trefferzahl auf und lässt die Person auswählen – oder den Namen
mit **«Kein Mitglied unserer Gemeinde»** weglegen. Weggelegte Namen
verschwinden aus der Liste und werden nirgends geschrieben; zurückholen
lassen sie sich jederzeit. Was offen bleibt, wird übersprungen.

**Der laufende Stand bleibt unangetastet.** Dieser Import schreibt
ausschliesslich abgeschlossene Berufungen. Kein bestehender Datensatz wird
geändert, ergänzt oder entlassen: Wer heute welche Berufung hat, sagt allein
der Import aus dem LCR. Wo ein gelesener Eintrag eine Berufung meint, die im
Bestand noch läuft, wird gar nichts geschrieben – weder ein zweiter Eintrag
noch eine Ergänzung am laufenden. Eine abgeschlossene Berufung ist dagegen
immer ein eigener Abschnitt: Wer eine Aufgabe zweimal innehatte, soll sie
auch zweimal sehen. Übernommene Einträge sind als Vergangenheit
gekennzeichnet; der LCR-Abgleich lässt sie deshalb später in Ruhe, statt
einen alten Abschnitt wiederzubeleben.

**Was nicht erfasst wurde, wird nicht erfunden.** Zu vielen Berufungen steht
keine Entlassung in der Liste. Ob die Person die Aufgabe heute noch hat oder
ob bloss die Entlassung nie eingetragen wurde, weiss die Tabelle nicht –
also wird auch nicht geraten: Solche Einträge kommen als Verlauf mit, ohne
Enddatum und mit dem Vermerk «keine Entlassung erfasst». **Nach dem Import
stehen sie einzeln aufgeführt**, mit dem Weg zur Person, damit sich von Hand
entscheiden lässt, was fehlt: das Datum der Entlassung – oder die Berufung
selbst, die dann ins LCR gehört und von dort importiert wird.

Der Import ist wiederholbar: Die Dokument-IDs entstehen aus Blatt und Zeile
der Quelle. Ein zweiter Durchlauf schreibt deshalb dieselben Berufungen noch
einmal, statt den Verlauf zu verdoppeln – auch dann, wenn beim zweiten Mal
mehr Namen von Hand zugeordnet wurden.

Im Profil einer Person stehen die laufenden Berufungen oben; darunter lässt
sich «Früher» aufklappen, mit Zeitraum je Eintrag.

---

## Bisherige Protokolle übernehmen

**Einstellungen → Importe → [Admin-Importe](#admin-importe) → Sitzungen**,
einmalig beim Umstieg.

Vier Jahre Bischofschaftssitzungen stehen in einem einzigen Word-Dokument:
je Sitzung eine Tabelle, die neuste zuoberst, in der ersten Zeile das Datum
(«Traktanden, 31.07.2025» oder «Protokoll, 05.01.2023»), darunter je Zeile
ein Traktandum und daneben «Wer» und «Bis». Genau so wird es gelesen.

| In der Datei                 | In der App                                   |
| ---------------------------- | -------------------------------------------- |
| eine Tabelle                 | eine Sitzung mit dem Datum aus der Kopfzeile |
| eine Zeile                   | ein Traktandum                               |
| erste Zeile der Zelle        | der Titel                                    |
| alles Weitere in der Zelle   | die Beschreibung                             |
| «Wer» und «Bis»              | eine Zeile in der Beschreibung               |
| Tabelle **Offene Pendenzen** | Pendenzen im Sammelkorb, offen               |

Vergangene Sitzungen gelten als abgeschlossen und ihre Traktanden als
erledigt. Das ist keine Behauptung über die Sache, sondern über den Ort:
Vierhundert Punkte aus vier Jahren als «offen» stünden in der Pendenzenliste
und verdeckten, woran gerade wirklich gearbeitet wird. Offen bleibt, was in
der Tabelle «Offene Pendenzen» steht – die Bischofschaft trägt dort ohnehin
laufend nach, was sie weiterhin beschäftigt.

Drei Eigenheiten der gewachsenen Datei rechnet der Import mit ein:

- **Fehlt das Jahr** in der Kopfzeile («Traktanden 08.06.»), ergibt es sich
  aus der Sitzung darüber – das Dokument ist von der neusten abwärts
  geschrieben.
- **Dasselbe Datum zweimal** – eine Sitzung, einmal als Zwischenstand und
  einmal fertig – wird zu einer Sitzung; gleiche Titel gelten als derselbe
  Punkt, und es bleibt die ausführlichere Fassung.
- **Kein lesbares Datum** («Traktanden, bis Ende November 2025») heisst: Die
  Tabelle wird nicht übernommen. Die Vorschau nennt sie samt Zeilenzahl, und
  diese wenigen Punkte werden von Hand erfasst.

Alles Übernommene ist als Import gekennzeichnet. Deshalb lässt sich der
Vorgang gefahrlos wiederholen: **Einen früheren Import vorher entfernen**
räumt genau das weg, was der Import selbst angelegt hat – von Hand erfasste
Sitzungen und Pendenzen bleiben stehen.

Gelesen wird die `.docx` ohne Zusatzpaket: Eine Word-Datei ist ein
ZIP-Archiv, und der Browser bringt sowohl das Entpacken mit als auch alles,
was zum Lesen des XML nötig ist (`lib/docx.ts`).

---

## Verlauf aus der bisherigen Excel-Tabelle

**Einstellungen → Importe → [Admin-Importe](#admin-importe) → Verlauf**,
einmalig.

Ohne Verlauf beginnt die App bei null: Sie hielte alle für gleich lange nicht
dran und bräuchte Jahre, bis die Vorschlagslisten wieder etwas taugen. Der
Import holt nach, was bisher in der Tabelle _AMV_AnsprGeb_ stand – ein Blatt je
Jahr, eine Zeile je Person, zwei Spalten je Monat: «A» für die Ansprache, «G»
für das Gebet.

Die Datei wird als `.xlsx` eingelesen, alle Jahresblätter auf einmal. Gelesen
wird das Jahr aus dem Blattnamen, der Monat aus der Spaltenüberschrift und der
Termin aus der Zelle. **Die Zählweise hat unterwegs gewechselt:** Bis 2018 stand
dort, der wievielte Sonntag des Monats es war, ab 2019 der Tag selbst. Erkannt
wird das am Inhalt – ein Monat hat höchstens fünf Sonntage, Tagesangaben liegen
zu über vier Fünfteln darüber. Die alte Beschriftung «x-ter Sonntag im entspr.
Monat» steht bis heute im Kopf jedes Blattes und taugt deshalb nicht als
Merkmal.

Was von Hand danebengeschrieben wurde, wird nicht gedeutet: «K» neben dem Tag
kommt als Notiz «Kinderansprache» mit, zwei Termine in einer Zelle («10, 31»)
ergeben zwei Einträge, und Vermerke ohne Datum («v» für vorgesehen, «auf
Mission») erscheinen in der Vorschau als aufklappbare Liste zum Nachschauen.
Zeilen, in denen statt einer Person eine Rolle steht – «Besucher»,
«Pfahlpräsident» –, werden übersprungen.

Zwei Grenzen sind zu kennen:

- **Gebete kennen pro Sonntag nur zwei Plätze**, Anfang und Schluss, und die
  Tabelle sagt nicht, welcher es war. Vergeben wird der Reihe nach; wo an einem
  Sonntag mehr als zwei Personen stehen, meldet die Vorschau die übrigen. Bei
  Ansprachen gibt es diese Grenze nicht.
- **Die Gebets-Auswertung liest die jüngsten 400 Einträge.** Wer länger nicht
  dran war, erscheint dort als «noch nie» – und steht damit ohnehin zuoberst.

**Namen von Hand zuordnen.** Nicht jeder Unterschied lässt sich aus den Namen
ableiten. Nach einer Heirat steht in der alten Tabelle noch der frühere
Nachname, und wo zwei Personen Vor- und Nachname teilen, hilft kein Verfahren.
Die Vorschau listet deshalb jeden offenen Namen mit seiner Trefferzahl auf und
lässt die Person auswählen; die Einträge kommen dann mit. Was offen bleibt,
wird übersprungen – meist zu Recht, denn dahinter stecken Weggezogene und
Besuchende.

Der Import ist wiederholbar: Die Dokument-IDs entstehen aus Datum und Person,
ein zweiter Durchlauf schreibt deshalb dieselben Einträge noch einmal, statt den
Verlauf zu verdoppeln. Was in der App gepflegt wurde, bleibt unangetastet.

---

## Putzgruppen importieren

**Einstellungen → Importe → [Admin-Importe](#admin-importe) → Putzgruppen**,
einmalig. Den Putzplan selbst gibt es nicht mehr als Import – er entsteht unter
**Putzplan → Generieren** (siehe [Putzplan](#putzplan)).

Die «Gruppeneinteilung Putzen» der Gemeinde als **PDF** hochladen, wie sie
verschickt wird: links «Gruppe 1» bis «Gruppe 10», rechts die Haushalte, der
zuständige fett zuoberst. Gelesen wird die Datei selbst, ohne Bibliothek
(`lib/pdfText`): Sie kennt die Lage jedes Wortes und die Schrift – damit stehen
die Zeilen wie auf dem Blatt, und wer fett dasteht, ist zuständig. Kopiert man
den Text dagegen aus einem PDF-Programm, kommt er je nach Programm
spaltenweise, erst alle Gruppen und dann alle Namen; das wird erkannt und
gemeldet. Als Ausweg lässt sich die Tabelle aus Google Docs auch als **Text
einfügen** – ohne Fettdruck gilt dann der erste Eintrag einer Gruppe als
zuständig.

Jeder Eintrag wird den **aktiven Mitgliedern** zugeordnet: «Bader Roger &
Sylvie» Roger und Sylvie Bader, «Den Brower Ruud und Astrid» beiden Den Browers,
«Hansruedi Rothenbühler» auch andersherum. Ein Doppelname auf einer Seite
(«Morales-Römer» und «Römer»), ein fehlender Buchstabe am Ende eines Vornamens
und ausgeschriebene Umlaute finden ebenfalls zusammen. Was mehrdeutig oder
unbekannt bleibt, zeigt die Vorschau als «nicht zugeordnet»; verknüpft wird es
danach unter **Putzplan → Gruppeneinteilung**. Bei einem Ehepaar steht danach
die Frau zuerst – «Bader Roger & Sylvie» wird «Bader Sylvie & Roger» (siehe
[Die Gruppeneinteilung](#die-gruppeneinteilung)). Der Import ersetzt die ganze
Einteilung.

---

## Aktivitäten AP importieren

**Einstellungen → Importe → [Admin-Importe](#admin-importe) → Aktivitäten
AP**, einmalig beim Umstieg.

Den bisherigen Jahresplan als `.xlsx` oder `.csv` einlesen, per Auswahl oder
Drag-and-drop. Gelesen wird das erste Arbeitsblatt: eine Kopfzeile mit
«Datum», «Aktivität / Klasse», «Treffpunkt», «Zuständig AP», den beiden
Teilnahmespalten und «Bemerkung», darunter je Zeile ein Termin. Wo die
Spalten stehen, bestimmt die Kopfzeile; fehlt sie, gilt die gewohnte
Reihenfolge – die Vorschau sagt, welcher Fall eingetreten ist.

Zwei Dinge sind an dieser Tabelle heikel, und beide stecken in der
Datumsspalte. Excel liefert ein echtes Datum als **Zahl** (46029 ist der 7. Januar 2026), und Mehrtägiges wird von Hand hineingeschrieben:
«03. April – 06. April 2026», «Freitag + Samstag, 30.01 -31.01.2026»,
«30. Oktober – 1. November 2026». Die Zelle wird deshalb nicht nach einem
Muster gelesen, sondern durchsucht: Alles, was wie ein Tagesdatum aussieht,
wird eingesammelt; das erste ist der Anfang, das letzte das Ende. Eine Zeile
ohne Datum ist kein Termin – so fallen Titel, Kopfzeile und Leerzeilen von
selbst weg.

Die **Art** ergibt sich aus dem Wochentag: Mittwoch ist Aktivität, Sonntag
ist Klasse, alles Übrige und alles Mehrtägige ist ein besonderer Anlass.
Steht «keine Aktivität» oder «keine Klasse» im Titel, gilt der Termin als
ausgefallen – und bleibt trotzdem im Plan. Die Zwischenüberschriften
(«JANUAR – LEITUNG LEHRER») werden zur Angabe, welches Kollegium den Monat
führt.

Die Vorschau zeigt jeden erkannten Termin mit seiner Zeilennummer aus der
Datei, die Verteilung auf die vier Arten und die Zeilen, die Inhalt haben,
aber kein lesbares Datum – die werden übersprungen und gemeldet.

**Vorhandene Termine im Zeitraum der Datei vorher entfernen** steht
standardmässig an: Die Tabelle **ist** der Plan, und ein zweiter Anlauf nach
einer Korrektur soll nicht jeden Termin doppelt hinterlassen. Ohne den Haken
kommen die Zeilen zum Bestehenden dazu – sinnvoll nur für einen Nachtrag.

---

## Themen der AP-Klasse importieren

**Einstellungen → Importe → Themen AP-Klasse** – der einzige Import, der
**jeden Monat** gebraucht wird.

Seit die AP-Klasse wöchentlich ist, sind ihre Themen vorgegeben: «Für eine
starke Jugend» gibt je Monat ein Thema und vier Lektionen heraus. Sie
stehen als Seite im Netz, herunterladen lässt sich nichts – kopieren schon.
Auf `churchofjesuschrist.org` das Heft für den gewünschten Monat öffnen, die
ganze Seite markieren (Strg bzw. Cmd + A), kopieren, einfügen. Menü,
Artikel und Fusszeile dürfen mitkommen; gelesen werden nur die Abschnitte
«Lektionen am Sonntag».

**Jede Klasse heisst «Thema des Monats – Thema der Woche»:**

| Sonntag         | Titel                                                                          |
| --------------- | ------------------------------------------------------------------------------ |
| 2. Sonntag Okt. | Dein Körper ist heilig – Erfahre mehr über das Wort der Weisheit               |
| 1. Sonntag Nov. | Die Wahrheit befreit dich – Kapitel aus dem Wegweiser „Für eine starke Jugend“ |

Das Monatsthema vorn hält die Sonntage eines Monats im Plan sichtbar
zusammen. Die Nummer der Lektion fällt weg – der wievielte Sonntag es ist,
steht im Plan schon im Datum –, und von der Lektion am Fastsonntag bleibt
nur, worum es geht: «Befasse dich mit dem Kapitel aus dem Wegweiser …» heisst
sie jeden Monat, im Titel steht «Kapitel aus dem Wegweiser …».

**Die Seite gliedert sich nach Monaten.** Jeder Monat hat einen eigenen
Abschnitt, und ein Heft kann mehrere davon enthalten – das vom Oktober 2026
bringt auch die Lektionen für den November mit. Der Import übernimmt alle
auf einmal. Unter jeder Überschrift steht dasselbe Muster:

```
Oktober: Lektionen am Sonntag – Für eine starke Jugend
Oktober                                        ← Rubrik
Dein Körper ist heilig                         ← Thema des Monats
Fastensonntag                                  ← Rubrik
1. Befasse dich mit dem Kapitel aus …          ← Lektion
Zweiter Sonntag
2. Erfahre mehr über das Wort der Weisheit
…
```

Die Lektion erkennt der Import an ihrer Nummer, das Thema des Monats daran,
dass es der erste Eintrag unter der Überschrift ist, der weder Monatsname
noch Beschreibung ist und auf den nicht gleich eine Lektion folgt. Den
Monat nennt die Überschrift, das Jahr das Heft – die Adresse taugt dafür
nicht immer: Die Lektionen für den November liegen im Oktoberheft, unter
`…/ftsoy/2026/10/01-fast-sunday`.

**Mit oder ohne Verweise.** Ins Textfeld kommt in der Regel der blosse Text;
wer über ein Programm einfügt, das die Verweise mitnimmt, bekommt Zeilen wie

```
[2. Erfahre mehr über das Wort der Weisheit](…/ftsoy/2026/10/fsy-lessons/02-second-sunday?lang=deu)
```

Beides geht. Wo die Adresse mitkommt, hilft sie: Sie weist den Einstieg
(`00-intro`) und die Lektionen sicher aus.

| Lektion             | Kommt auf                 |
| ------------------- | ------------------------- |
| 1 – Fastensonntag   | den 1. Sonntag des Monats |
| 2 – Zweiter Sonntag | den 2. Sonntag            |
| 3 – Dritter Sonntag | den 3. Sonntag            |
| 4 – Vierter Sonntag | den 4. Sonntag            |

**Im April und im Oktober fällt die erste Lektion aus.** An diesem Sonntag
ist Generalkonferenz, es findet keine Klasse statt – der Import legt dort
also keinen Termin an und meldet die Lektion in der Vorschau als eine, die
auf einen Sonntag ohne Klasse fällt.

**Ein fünfter Sonntag bleibt frei.** Das Heft nennt die vierte Lektion
«Letzter Sonntag», die Adresse dagegen `04-fourth-sunday`; in vier von fünf
Monaten ist das dasselbe. Wo es das nicht ist, folgt der Plan der Zählung
und nicht dem Wort – so bleiben die vier Lektionen in der Reihenfolge
beieinander, in der sie aufeinander aufbauen, und die Lücke fällt ans
Monatsende. Dort steht dann «Thema noch offen», und wer mag, trägt selbst
etwas ein.

Für die vierte Lektion gilt die Fassung der **Kollegien des Aaronischen
Priestertums** (`04b`) und nicht die der Jungen Damen (`04a`). Ohne
Adresse erkennt der Import sie an der Rubrik darüber («… Kollegien des
Aaronischen Priestertums» bzw. «… Junge Damen»), und wo auch die fehlt, an
der Reihenfolge: Auf der Seite steht die der Jungen Damen zuerst.

**Der Import legt die Klassen gleich mit an.** Wer im September beginnt,
hat für die kommenden Sonntage noch gar keine Termine – ein Sonntag, an dem
Klasse ist und für den ein Thema feststeht, soll nicht zweimal von Hand
erfasst werden müssen. Steht die Klasse dagegen schon im Plan, bleibt alles
daran stehen: Zeit, Treffpunkt, Zuständigkeit; geändert wird nur der Titel,
und nur dort, wo das Heft ein Thema vorgibt.

**Was überschrieben wird, entscheidet die Vorschau.** Sie zeigt jeden
Sonntag mit seiner Lektion, dem Titel und dem, was daraus wird – «wird
angelegt», «wird gesetzt», «steht schon so», «bleibt». Hat eine Klasse
schon einen anderen Titel, steht dort ein Häkchen «überschreiben»: gesetzt,
denn meist ist es der Titel aus einem früheren Import. Wer an einem Sonntag
etwas Eigenes geplant hat, nimmt es weg; «Alle überschreiben» und «Alle
behalten» erledigen das für alle auf einmal. Was danach im Plan steht,
steht oben, das andere durchgestrichen darunter. Darüber die Monate mit
ihrem Thema, die Zählung und, falls eine Lektion auf einen Sonntag ohne
Klasse fällt, ein Hinweis darauf.

---

## Liederlisten importieren

**Einstellungen → Importe → [Admin-Importe](#admin-importe) →
Liederlisten**, einmalig – einmal je Buch.

Zur Auswahl stehen drei Bücher:

| Buch                           | Nummern                  | Kürzel |
| ------------------------------ | ------------------------ | ------ |
| Gesangbuch                     | 1–210                    | –      |
| Liederbuch für Kinder (PV)     | 2–148, mit Doppelnummern | `PV`   |
| Für zuhause und für die Kirche | ab 1001                  | –      |

Jedes wird für sich eingelesen und für sich geleert. Gesangbuch und
PV-Liederbuch zählen beide ab 1 – Nr. 6 ist dort «Israel, der Herr ruft alle»,
hier «Gebet eines Kindes» –, deshalb tragen die PV-Lieder ein Kürzel. Die neue
Sammlung beginnt bei 1001 und braucht keines: Die Kirche zählt dort bewusst
weiter, damit sich ihre Lieder ohne Zusatz ansagen lassen.

Der übliche Weg führt übers **Musikarchiv** der Kirche: dort das gewünschte
Buch öffnen, «Alles einblenden» wählen, die Seite markieren, kopieren und
einfügen. Menü, Filterleiste, Rubriken und das laufende Hörbeispiel dürfen
mitkommen – gelesen wird nur, was wie «Nummer. Titel» aussieht. Der Punkt
hinter der Zahl ist dabei das entscheidende Merkmal: ohne ihn wäre
«210 Ergebnisse» ein Lied.

Zwei Eigenheiten bringen das PV-Liederbuch und die neue Sammlung mit:

- **Doppelnummern.** «18a. Dankkanon» und «18b. Den Kopf geneigt» teilen sich
  die Seite. Der Buchstabe bleibt erhalten.
- **Kopieren als Markdown.** Je nach Browser kommen die Einträge als Liste mit
  Verweisen, und darüber steht ein Brotkrumenpfad – «1. Musikarchiv» –, der
  die Form eines Liedes hat. Er verrät sich am Ziel: Lieder verweisen auf
  `/music/songs/`, der Pfad nicht.

Alternativ lässt sich eine `.xlsx`- oder `.csv`-Datei mit je einer Spalte für
Nummer und Titel einlesen; welche das sind, erkennt der Import selbst.

Beim Gesangbuch meldet die Vorschau Lücken in der Nummernfolge – der übliche
Grund ist, dass «Alles einblenden» vergessen ging und die Seite nur einen Teil
zeigte. Bei den anderen beiden entfällt der Hinweis: Das PV-Liederbuch nennt
Seitenzahlen, und «Für zuhause und für die Kirche» springt zwischen seinen
Abschnitten (1001 ff., dann 1201 ff.) – dort wäre die Warnung nur Lärm.

Der Code ist der Schlüssel: Derselbe Code wird aktualisiert statt doppelt
angelegt. Ein erneuter Import ist deshalb auch der Weg, die Liste
nachzuführen – fehlende Lieder kommen dazu, geänderte Titel werden
übernommen, nichts wird doppelt.

**Die hinterlegte Liste steht unter dem Einfügefeld**, je Buch: alle Lieder
mit Nummer und Titel, zu blättern wie die Vorschau und nach Nummer oder Titel
zu durchsuchen – dieselbe Suche wie im Liedfeld. So lässt sich nach einem
Import nachsehen, ob ein bestimmtes Lied angekommen ist. Lieder, die jemand
im Liedfeld mit **Merken** aufgenommen hat, stehen ebenfalls darin.

---

## Rollen

Innerhalb der Bischofschaft beschreibt die Rolle die **Aufgabe**, nicht den
Umfang der Rechte. Bischof, beide Ratgeber und die Sekretäre arbeiten am
selben Datenbestand und sehen alles – auch vertrauliche Traktanden.

Daneben stehen zwei Zugänge, die **ausschliesslich** den AP-Kalender zeigen.
Sie sind für die Berater und die Jugendführung gedacht: Der Aktivitätenplan
wird mit ihnen geteilt, eine Aufgabe, die Einblick in Personendaten
rechtfertigt, haben sie aber nicht.

Und es gibt den **Assistenten** – für die Vorbereitung der
Abendmahlsversammlung (siehe [«Assistenz»](#assistenz-der-abendmahlsversammlung)).

Zuletzt die Rolle **Nur Anti Doom** – für die AP's selbst, die allein den
geistigen Bereich «Anti Doom» sehen sollen. Bei allen anderen Rollen hängt
«Anti Doom» an der Auswahl neben der Rollenwahl, und zwar in zwei Stufen:
**Anti Doom** heisst ansehen und mitmachen wie alle, **Anti Doom +
Redaktion** heisst dazu Inhalte pflegen und moderieren. Das gilt auch bei
Vollzugriff – wer zur Bischofschaft gehört, bekommt mit «Anti Doom» allein
nur die Ansicht. Die Rolle «Nur Anti Doom» bringt den Bereich von sich aus
mit; bei ihr bleibt nur die Wahl, ob sie auch zur Redaktion gehört. Bei der
Assistenz und bei wartenden Konten fehlt die Auswahl: Die Zugriffsregeln
kennen den Bereich für sie nicht, eine Wahl bewirkte nichts.

| Rolle                         | Zugriff                                                            |
| ----------------------------- | ------------------------------------------------------------------ |
| **Bischof**                   | alles                                                              |
| **1. Ratgeber**               | alles                                                              |
| **2. Ratgeber**               | alles                                                              |
| **Finanzsekretär**            | alles                                                              |
| **Sekretär**                  | alles                                                              |
| **Assistent**                 | nur die angehakten Bereiche: _Ansprachen_, _Musik_, _Gebet_        |
| **AP-Kalender · bearbeiten**  | nur «Aktivitäten AP's», mit Schreibrecht                           |
| **AP-Kalender · nur ansehen** | nur «Aktivitäten AP's», ohne Schreibrecht                          |
| **Nur Anti Doom**             | nur «Anti Doom» – mitmachen wie alle, Inhalte pflegt die Redaktion |
| _Wartet auf Freigabe_         | nichts                                                             |

Ein **neues Konto** beginnt ohne Freigabe als _AP-Kalender · nur ansehen_ mit
«Anti Doom» – siehe [Neue Konten](#neue-konten). _Wartet auf Freigabe_ legen
nur noch ältere Fassungen der App an; die Rolle bleibt, um einem Konto den
Zugang ganz zu entziehen.

**Wo ein Konto beginnt** – nach dem Registrieren, nach dem Anmelden und beim
Öffnen der installierten App: Mit Vollzugriff auf der **Übersicht**. Ohne
Vollzugriff in **«Anti Doom»**, sobald das Konto den Bereich sieht – also auch
jedes neue Konto; «Anti Doom» steht dann in der Seitenleiste und in der
unteren Leiste zuoberst. Sonst im ersten Bereich der Assistenz oder im
AP-Kalender. Die Weiche dafür ist `homePath` in `src/lib/access.ts`.

Wozu dann überhaupt Rollen mit Vollzugriff? Sie halten fest, wer welche
Aufgabe hat – etwa wer die Abendmahlsversammlung leitet oder präsidiert – und
sie steuern, wer mehr bekommt als den Standardzugang.

Daneben steht das **Administrator-Konto**. Es ist keine Rolle, sondern eine
einzelne Anmelde-E-Mail (`ADMIN_EMAIL` in `src/lib/types.ts`, dieselbe
Adresse in `firestore.rules`): Es vergibt jeden Zugang – auch den
Vollzugriff –, deaktiviert und entfernt Konten, lädt die
[Sicherung](#sicherung) herunter und sieht die [Admin-Importe](#admin-importe).

**Die Bischofschaft – Bischof, 1. und 2. Ratgeber – verwaltet die Zugänge
ohne Vollzugriff.** Sie ändert bei Konten ohne Vollzugriff – auch bei neuen –
die Rolle (Assistenz, AP-Kalender, Nur Anti Doom, Wartet auf Freigabe), die
Bereiche der Assistenz und «Anti Doom» samt Redaktion, und sie klickt den
Hinweis auf neue Konten weg. Den Vollzugriff sieht sie dabei ausgegraut: Alles, was ihn hat
oder bekommen soll, bleibt dem Administrator-Konto, ebenso Deaktivieren und
Entfernen. Die Sekretäre verwalten keine Konten. Auch das steht in
`firestore.rules` (`bishopric`, `limitedRole`) und nicht bloss in der
Oberfläche – ein kompromittiertes Konto der Bischofschaft kann so niemandem
den ganzen Bestand öffnen.

Durchgesetzt wird die Trennung in `firestore.rules` und nicht erst in der
Oberfläche: Ein AP-Zugang erreicht genau zwei Sammlungen (`apActivities`,
`apMonths`) sowie lesend die Einstellungen – wegen des Gemeindenamens in der
Kopfzeile. Die Rolle «Nur Anti Doom» erreicht die Sammlungen des Bereichs
(`impulseItems`, `impulseAnswers`, `impulseProgress`, `impulseComments`,
`impulseSubmissions`, `impulseGameScores`), das eigene Profil und die eigenen
Benachrichtigungen –
nicht einmal die Einstellungen; «Anti Doom» braucht den Gemeindenamen nicht.
Jede andere Abfrage lehnt der Server ab. `npm run test:rules` prüft das in
beide Richtungen.

Die beiden AP-Rollen sind deshalb **keine Rollen zum Lesen mehr**: Der Plan
selbst steht unter `/ap` ohnehin jedem offen (siehe [«Wer den Plan
sieht»](#wer-den-plan-sieht)). Was sie hinzugeben, ist das Schreibrecht
(`ap_editor`) und der Zugang zu den Kalender-Abos – für jemanden, der den Plan
bloss lesen will, braucht es heute kein Konto mehr.

### Die Farbe einer Person

**Der Kreis mit den zwei Buchstaben trägt überall denselben Ton** – an einer
Zuweisung, unter einem zugeordneten Textstück, in der Traktandenliste, im
Mitgliederverzeichnis. Genau darum geht es: eine Person auf einen Blick
wiedererkennen, ohne den Namen zu lesen.

Der Ton kam bis anhin aus einer Quersumme über die Kennung des Datensatzes.
Das ist stabil – dieselbe Person, immer dieselbe Farbe –, sagt aber nichts
darüber, welche Farbe sonst noch vergeben ist: Bei acht Tönen und einer
Handvoll Konten trafen sich früher oder später zwei, und dann standen zwei
Kreise in Bernstein nebeneinander.

**Für die Konten wird der Ton deshalb vergeben statt gerechnet.** Zuerst die
Ämter – jedes hat einen festen Ton, und der gehört dem Amt und nicht der
Person:

| Amt                | Ton         |
| ------------------ | ----------- |
| **Bischof**        | Himmelblau  |
| **1. Ratgeber**    | Violett     |
| **2. Ratgeber**    | Grün        |
| **Finanzsekretär** | Bernstein   |
| **Sekretär**       | Rosé        |

Wer den Bischof ablöst, trägt dessen Ton; die Farben der übrigen bleiben, wo
sie waren. Ein **leeres Amt gibt seinen Ton nicht her** – sonst wäre er beim
Besetzen wieder weg. Alle weiteren Konten (Assistenz, AP-Zugänge, ein zweiter
Sekretär, die alte Sammelrolle «Ratgeber») bekommen der Reihe nach den ersten
Ton, den kein Amt für sich beansprucht.

Acht Töne sind acht Töne: Ab dem neunten aktiven Konto fällt der Rest auf die
Rechnung zurück und kann sich wiederholen. Die Bischofschaft kommt in der
Reihenfolge zuerst und behält ihre Töne. Wartende und deaktivierte Konten
zählen nicht mit.

**Konto und Mitglied tragen denselben Ton.** Sobald ein Konto mit einem
Mitglied verknüpft ist, gilt der vergebene Ton für beide Kennungen – der Kreis
rechnet mit dem Mitglied, eine Zuweisung mit dem Konto, und beides soll gleich
aussehen. Mitglieder ohne Konto behalten die Rechnung; für sie gibt es nichts
zu koordinieren.

Geprüft wird das in `tests/person-colors.test.ts` (`npm run test:import`): dass
die fünf Ämter fünf verschiedene Töne haben, dass ein Amtswechsel die übrigen
nicht verschiebt und dass die Vergabe nicht davon abhängt, wer zuerst in der
Liste steht.

### Assistenz der Abendmahlsversammlung

**Die Vorbereitung des Sonntags lässt sich abgeben.** Ansprachen anfragen,
die Lieder aussuchen, die Gebete verteilen – das ist Arbeit, für die man
keinen Einblick in Sitzungen, Pendenzen und Berufungen braucht. Genau dafür
ist die Rolle **Assistent** da.

**Vergeben wird je Sparte einzeln.** Die Rolle allein öffnet nichts; neben ihr
steht für jeden der drei Bereiche eine Auswahl aus dreien – _Kein Zugriff_,
_Nur lesen_ oder _Bearbeiten_:

| Bereich        | Was damit offensteht                                                          |
| -------------- | ----------------------------------------------------------------------------- |
| **Ansprachen** | die ganze Ansprachenplanung – Programm, Vorschläge, Verlauf, Zuständigkeit    |
| **Musik**      | Organist, Dirigent, Gemeindelieder, Zwischenlieder und Musikeinlagen des Sonntags – samt ihrem Platz zwischen den Ansprachen – und Ausdruck |
| **Gebet**      | Anfangs- und Schlussgebet samt Vorschlagsliste und Verlauf                     |

Einer, zwei oder alle drei, und jeder für sich: Der eine sucht die Lieder aus
und liest bei den Ansprachen bloss mit, die andere macht alles ausser der
Musik. **Sind alle drei auf «Kein Zugriff», ist der Zugang entzogen**, ohne
dass die Rolle geändert werden muss: Das Konto sieht dann denselben
Wartebereich wie ein neues, mit einem Satz, der sagt, woran es liegt.

**«Nur lesen» heisst: dieselbe Seite ohne Handgriffe.** Der Bereich steht
vollständig da – Programm, Vorschläge, Verlauf, Filter und Suche –, aber die
Knöpfe zum Zuteilen, Umstellen, Anlegen und Löschen fehlen und Eingabefelder
werden zu Zeilen. Ein Kennzeichen dafür gibt es nicht: Eine Seite ohne einen
einzigen Knopf sagt es deutlicher als ein Schild daneben. Das ist die
Höflichkeit der Oberfläche; die Sperre selbst steht in den Zugriffsregeln
(`assistantWrites`), und sie gilt auch für den, der die Datenbank unmittelbar
anspricht.

> **Bestehende Konten verlieren nichts.** Ein Assistenzkonto aus der Zeit vor
> dieser Unterscheidung trägt das Feld `assistantWrite` gar nicht – und darf
> dann in allen offenen Bereichen arbeiten, genau wie bisher. Erst wer die
> Auswahl einmal anfasst, legt sie fest; eine **leere** Liste heisst
> ausdrücklich «nur lesen» und nicht «alles».

**Was die Assistenz sieht, ist genau das, was der Vollzugriff sieht** – auf
denselben Seiten und mit denselben Filtern; ob sie darin auch arbeitet, sagt
die Auswahl oben.
Was sie **nicht** sieht: _Leitung_, _Bekanntmachungen_ und _Angelegenheiten_.
Diese drei Reiter stehen für sie gar nicht erst da, ihre Adressen führen
zurück in den eigenen Bereich, und die Zugriffsregeln lassen sie nichts
davon ändern. Ebenso wenig sieht sie Übersicht, Sitzungen, Pendenzen,
Notizen, Mitgliederverzeichnis, Berufungen, Einstellungen, AP-Kalender und
Anti Doom – die Seitenleiste trägt für sie einen einzigen Eintrag. Den
Putzplan unter `/putzplan` liest sie wie jeder andere auch, ohne ihn zu
ändern.

Namen aus der Gemeinde liest sie mit: Ohne sie liesse sich weder eine
Ansprache noch ein Gebet vergeben. Ein Klick auf einen Namen führt allerdings
nicht ins Profil – das Verzeichnis gehört ihr nicht, und der Name steht
deshalb ohne Verweis da. Am Mitglied selbst darf sie genau das nachführen,
was aus ihrer Arbeit entsteht: wann jemand zuletzt gesprochen hat und wer
gerade nicht angefragt werden soll. Name, Adresse und Notizen bleiben
unangetastet – auch das steht in den Zugriffsregeln und nicht bloss in der
Oberfläche.

> **Eine Grenze in der Datenbank.** Ein Sonntag ist **ein** Datensatz, und
> darin stehen die Bekanntmachungen und die Angelegenheiten neben den
> Liedern. Firestore kann Leserechte nur je Datensatz vergeben, nicht je
> Feld. In der App bekommt die Assistenz diese beiden Bereiche nirgends zu
> sehen, und ändern kann sie daran nichts; wer die Datenbank mit
> Entwicklerwerkzeugen unmittelbar abfragt, bekommt den Datensatz allerdings
> ganz. Soll auch das ausgeschlossen sein, müssten die beiden Listen in einen
> eigenen Datensatz je Sonntag wandern.

Geprüft wird das alles in `tests/firestore-rules.test.js` (`npm run
test:rules`): dass die Assistenz liest, was sie braucht, dass sie an allem
anderen scheitert, dass ein Konto ohne Bereich nichts bekommt, dass eine nur
lesende Assistenz an jeder Änderung scheitert, während dieselbe Person die
Musik weiterhin pflegt – und dass sich niemand Bereiche oder Schreibrechte
selbst setzen kann.

> **Die Liederliste.** Lesen darf sie jede Assistenz – sonst stünde im
> Liedfeld eine Nummer ohne Titel. Wer die Musik bearbeitet, darf darin
> zudem mit **Merken** ein fehlendes Lied ergänzen. Mehr nicht: Ein
> vorhandenes Lied überschreiben oder entfernen bleibt beim Vollzugriff
> und seinem Import. Die Umrechnung zwischen der Auswahl und den beiden Listen
am Konto steht in `tests/roles.test.ts` (`npm run test:import`).

### Neue Konten

Wer sich registriert, bekommt **ohne Freigabe** den Standardzugang: den
AP-Kalender zum Lesen (er ist ohnehin öffentlich) und «Anti Doom» zum
Mitmachen – die beiden Bereiche, für die sich die AP's ein Konto einrichten,
und keiner davon trägt Personendaten der Gemeinde. In der Datenbank steht das
Konto als `ap_viewer` mit `impulse: true`; mehr kann es sich beim Anlegen
nicht geben, das setzt `firestore.rules` durch.

Damit die Bischofschaft trotzdem davon erfährt, steht das Konto **zuoberst
auf der Übersicht** als Hinweis **«Ein neues Konto wurde erstellt»** – mit
Name und dem, was es sieht. Ein Tipp darauf führt zu **Einstellungen →
Benutzer und Rollen**, wo das Konto mit dem Kennzeichen **neu** steht und
sich der Zugang wie bei jedem anderen ändern lässt. Das **Kreuz** daneben
klickt den Hinweis weg – für die ganze Bischofschaft, wie früher eine
erledigte Freigabe. Am Zugang ändert das nichts. Wegklicken dürfen das
Administrator-Konto sowie Bischof und Ratgeber, die Person selbst nicht
(Feld `newAccount` am Konto, gesperrt gegen die eigene Hand).

Soll ein Konto gar nichts sehen, deaktiviert es das Administrator-Konto.
Entfernen genügt dafür nicht: Meldet sich die Person wieder an, legt die App
ihr Profil neu an – mit dem Standardzugang.

### Ältere Registrierungen freischalten

Ältere Fassungen der App legen ein neues Konto noch mit der Rolle «Wartet auf
Freigabe» an; es sieht nichts. Lief auf dem Gerät noch eine solche Fassung aus
dem Cache, stand das Konto danach so auf dem Server – und kein Neuladen
änderte daran etwas. **Heute holt sich ein solches Konto den Standardzugang
selbst nach**, sobald es mit der aktuellen Fassung geöffnet wird: AP-Kalender
lesen und Anti Doom, samt Hinweis «Ein neues Konto wurde erstellt» auf der
Übersicht – genau das, was es mit der heutigen Fassung von Anfang an bekommen
hätte (`isLegacyPendingAccount` in `src/lib/access.ts`, dieselben Bedingungen
in `firestore.rules`). Das gilt nur, solange das Konto unberührt ist: aktiv,
ohne Anti-Doom-Schalter und Bereiche, `updatedAt` gleich `createdAt`. Ein
Konto, dessen Rolle die Bischofschaft bewusst auf «Wartet auf Freigabe»
gesetzt hat, bleibt dort; wer gar nichts sehen soll, wird wie immer
deaktiviert.

Bleibt ein Konto auf «Wartet auf Freigabe», steht es **zuoberst auf der
Übersicht** – ein Klick darauf führt geradewegs zu **Einstellungen → Benutzer
und Rollen**, wo das Konto in einem Kasten **«Neue Registrierungen»** steht.
Zur Wahl stehen dort fünf Zugriffsstufen – Vollzugriff, Assistenz der
Abendmahlsversammlung, nur AP-Kalender mit
Schreibrecht, nur AP-Kalender zum Ansehen, nur Anti Doom –, bei Vollzugriff
zusätzlich die Aufgabe in der Bischofschaft und bei der Assistenz je Bereich
die Wahl zwischen _Kein Zugriff_, _Nur lesen_ und _Bearbeiten_ (zu Beginn alle
drei zum Bearbeiten). Ein Klick auf **Freischalten** wirkt sofort;
**Ablehnen** entfernt das Profil wieder – meldet sich die Person erneut an,
bekommt sie den Standardzugang eines neuen Kontos.

Freischalten dürfen das Administrator-Konto und die Bischofschaft (Bischof,
1. und 2. Ratgeber). Für die Bischofschaft ist «Vollzugriff» ausgegraut, und
der Kasten beginnt ohne Vorauswahl – sie entscheidet bewusst. «Ablehnen»
bleibt dem Administrator-Konto. Die Zugriffsstufe lässt sich später
jederzeit in der Liste darunter ändern.

Diese Liste ist **nach Zugang gegliedert** – Vollzugriff, Assistenz, nur
AP-Kalender, nur Anti Doom –, je mit Überschrift und Anzahl; innerhalb davon
nach Rolle und dann alphabetisch. So steht beieinander, was dieselben Rechte
hat. Jedes Konto zeigt Name und E-Mail ganz, darunter die beschrifteten
Felder: **Zugang**, bei der Assistenz die **Bereiche**, **Anti Doom**
(«Nein», «Mitmachen», «Mitmachen + Redaktion»; bei «Nur Anti Doom» gehört
der Bereich zur Rolle, dort fehlt «Nein»), **Mitglied** und **Im AP-Plan
als**. Am Telefon stehen die Felder untereinander, am Bildschirm
nebeneinander. Wer ein Konto nicht ändern darf, liest dort in einer Zeile,
was es sieht. Was die Zugänge bedeuten, steht aufgeklappt über der Liste.

Jede und jeder kann die **eigene Rolle** anpassen, unter
**Einstellungen → Mein Profil** oder in der Liste unter **Benutzer und
Rollen**. Wer beim Einrichten versehentlich als Bischof angelegt wurde, trägt
sich also selbst als 1. Ratgeber ein. Nur den eigenen Zugang entziehen kann
man sich nicht – «Wartet auf Freigabe» steht für das eigene Konto nicht zur
Wahl.

Ein Kennzeichen «vertraulich» am einzelnen Traktandum gibt es nicht mehr. Es
schränkte den Zugriff innerhalb der Bischofschaft ohnehin nie ein, und was
niemand sonst sehen soll, gehört nicht in diese Datenbank.

### Konto und Mitglied verknüpfen

Ein **Konto** meldet sich an; ein **Mitglied** steht im Verzeichnis der
Gemeinde und stammt aus dem LCR. Meistens ist das dieselbe Person – nur weiss
die App das nicht, solange es niemand festhält. Deshalb steht unter
**Einstellungen → Benutzer und Rollen** neben der Rolle ein zweites Feld:
**wer im Mitgliederverzeichnis zu diesem Konto gehört**. Tippen genügt,
gewählt wird aus den Treffern, und das Kreuz hebt die Verknüpfung wieder auf.
Gespeichert wird sofort, ohne Speichern-Knopf.

Jedes Konto mit Vollzugriff setzt sie für alle, auch für sich selbst – die
eigene Zeile steht mit «(du)» in derselben Liste. Bei den beiden AP-Zugängen
fehlt das Feld: Sie erreichen das Mitgliederverzeichnis gar nicht, es gäbe
dort nichts zu wählen.

**Ein Mitglied, ein Konto.** Ein bereits verknüpfter Mitgliedersatz lässt sich
kein zweites Mal vergeben; die App sagt stattdessen, bei wem er schon steht.
Sonst zeigte ein Name auf zwei Konten, und «meine Pendenz» wäre die Pendenz
von zweien. Steht umgekehrt ein Verweis da, zu dem kein Mitglied mehr gehört,
erscheint **«Unbekanntes Mitglied»** – ein leeres Suchfeld sähe aus wie «nicht
verknüpft», während in der Datenbank etwas anderes steht.

Am Zugriff ändert die Verknüpfung nichts, und die Rolle bleibt davon
unberührt. Sie hält vorerst nur fest, wer wer ist: Ausgewertet wird sie noch
nirgends.

---

## Zugriffe

**Einstellungen → Zugriffe**, zuunterst und **allein im
[Administrator-Konto](#rollen)**. Die Seite beantwortet zwei Fragen, die sonst
niemand beantworten könnte: Wird die App überhaupt benutzt, und von wem? Und
wenn etwas anders ist als gestern – wer hat es geändert?

### Eine Zeile je Konto

Ein Protokoll ist von Natur aus eine sehr lange Liste, und in dieser Form
beantwortet es keine der beiden Fragen: Man sähe tausend Zeilen und wüsste
hinterher nicht, ob jemand fehlt. Deshalb steht **eine Zeile je Konto**, und
darin das, was man im Vorbeigehen wissen will – wann zuletzt, wie oft, wie
viel geändert, von wo, mit welchem Gerät. Daneben eine Reihe schmaler Balken:
die Zugriffe der letzten vierzehn Tage. Sie sagt, was eine einzelne Zahl nicht
sagen kann – ob jemand täglich kurz hereinschaut oder einmal im Monat eine
Stunde arbeitet.

Aufgeführt sind **alle registrierten Konten**, auch die ohne einen einzigen
Eintrag. «War noch nie da» ist eine Antwort, und zwar oft die interessante.
Wer noch nie da war, steht am Ende der Liste – ausser man sortiert nach Namen.
Konten, deren Profil inzwischen gelöscht wurde, bleiben mit dem Namen stehen,
der beim Zugriff galt, und tragen den Vermerk «ehemalig».

Sortiert wird nach letztem Zugriff, Anzahl Zugriffen, Änderungen, Verweildauer
oder Namen; der Zeitraum reicht von sieben Tagen bis zu einem Jahr.

**Erst das Ausklappen zeigt die Einzelheiten**: ein Zeitstrahl, nach Tagen
gebündelt, mit den Uhrzeiten jedes Besuchs, seiner Dauer, Gerät, Ort und
IP-Adresse – und dazwischen, an der Stelle, an der sie geschah, jede Änderung
mit Bereich, Titel und den Feldern, die anders sind. Drei Knöpfe schränken auf
**Zugriffe** oder **Änderungen** ein.

### Was ein Zugriff ist

Ein **Besuch**, kein Seitenaufruf. Wer eine halbe Stunde nichts tut und dann
weitermacht, war zweimal da; wer zwischendurch die Ansicht wechselt oder das
Telefon weglegt und wieder aufnimmt, war einmal da. Sonst zählte ein
Nachmittag mit der App vierzigmal, und die Zahl in der Übersicht sagte nichts
mehr.

Ein Besuch übersteht das Neuladen der Seite und den Wechsel zwischen App und
Startbildschirm: Seine Kennung liegt im Browser, nicht im Speicher der
laufenden Seite. Geschrieben wird einmal beim Beginn und danach höchstens alle
fünf Minuten – und nur, wenn seither überhaupt etwas geschehen ist. Eine App,
die auf dem Küchentisch offen liegt, schreibt nichts.

Protokolliert wird **jedes angemeldete Konto**, auch eines, das noch auf die
Freigabe wartet und nichts zu sehen bekommt. Gerade das ist eine Zeile, wegen
der man ein solches Protokoll aufschlägt.

### Woher der Ort kommt

Aus der IP-Adresse, zugeordnet von Netlify beim Abruf von `/api/standort`
(`netlify/functions/whereami.mts`). Der Browser könnte das nicht: Er kennt
seine eigene Adresse nicht, und nach dem Standort zu fragen hiesse, jedem
Konto bei jedem Start einen Systemdialog vorzusetzen.

Die Angabe ist **ungefähr**. Sie zeigt, wo der Anschluss registriert ist –
über ein Mobilnetz kann das weit danebenliegen, hinter einem VPN im falschen
Land. Sie taugt für «wie sonst?» und nicht für mehr. Fehlt sie ganz, steht die
Zeitzone des Geräts da; die kommt vom Gerät selbst und ist immer vorhanden.

Beim Entwickeln mit `npm run dev` gibt es diese Adresse nicht. Der Abruf
scheitert dann still, und bei «Ort» steht nichts.

### Wie die Änderungen hereinkommen

An **einer** Stelle: `src/lib/db.ts`. Alle Dienste in `src/services` holen
ihre Firestore-Schreibfunktionen dort statt unmittelbar bei
`firebase/firestore`; sie verhalten sich genau gleich und melden nebenbei, was
sie geschrieben haben. Die Alternative wäre, in jedem Dienst eine
Protokollzeile mitzuschreiben – zwei Dutzend Dateien, in denen sie beim
nächsten neuen Handgriff fehlte.

Was in derselben Sammlung und auf dieselbe Weise geschieht, wird
**zusammengefasst**: Ein Handgriff in der App ist selten ein einzelner
Schreibvorgang – eine umsortierte Traktandenliste schreibt jede verschobene
Zeile, ein Mitgliederimport Hunderte Datensätze. Im Protokoll steht dann «312
× Mitglieder geändert» statt 312-mal dasselbe. Was einzeln bleibt, bleibt
einzeln, mit Titel und geänderten Feldern.

Nicht darüber laufen zwei Dinge, jedes mit Absicht: die **Anmeldung**, die bei
jedem Start den Zeitpunkt ins eigene Profil schreibt – das stünde sonst in
jeder zweiten Zeile und verdeckte, worum es geht –, und das **Protokoll
selbst**, das sich sonst in einer Endlosschleife protokollierte.

### Was das Protokoll nicht ist

Eine Beweissicherung. Aufgeschrieben wird aus der App heraus, also von genau
dem Gerät, über das es Auskunft gibt. Wer die Firestore-Schnittstelle
unmittelbar bediente, käme darin nicht vor. Für «wer hat woran gearbeitet?»
genügt das; für «kann mir das jemand verheimlichen?» nicht. Genau so steht es
auch auf der Seite – ein Protokoll, das mehr verspricht, als es hält, ist
schlimmer als keines.

### Aufräumen

Ein Protokoll, das nie endet, ist irgendwann kein Protokoll mehr, sondern eine
Sammlung über das Verhalten von Leuten, die nichts davon haben. Zuunterst auf
der Seite steht deshalb **Protokoll aufräumen**: Es löscht alles, was älter
ist als 90, 180 oder 365 Tage. Löschen darf ausschliesslich das
Administrator-Konto – auch das eigene Konto kann seine Spur nicht wegräumen.

### Wer was darf

Alles steht in der Sammlung `accessLog`, und die Zugriffsregeln sind für sie
strenger als für jede andere:

| | |
| --- | --- |
| **Lesen** | nur das Administrator-Konto – auch die übrige Bischofschaft nicht |
| **Anlegen** | jedes angemeldete Konto, aber nur Einträge auf die eigene UID **und** die eigene E-Mail aus dem Anmelde-Token |
| **Ändern** | nur der eigene laufende Besuch (Ende, Ansichten, Ort); UID, E-Mail, Art und Beginn bleiben unveränderlich, und eine festgehaltene Änderung lässt sich gar nicht mehr anfassen |
| **Löschen** | nur das Administrator-Konto |

Durchgesetzt wird das in `firestore.rules` und nicht in der Oberfläche;
`npm run test:rules` prüft jede Zeile dieser Tabelle in beide Richtungen. Die
Route `/zugriffe` steht zusätzlich hinter einer Weiche in `App.tsx` – das ist
aber keine Sperre, sondern erspart einem anderen Konto bloss die leere Seite
mit der Fehlermeldung.

In der [Sicherung](#sicherung) ist das Protokoll **nicht** enthalten: Es
gehört zum Betrieb der App und nicht zum Bestand der Gemeinde.

---

## Projektstruktur

```
src/
├── components/
│   ├── agenda/          Traktanden und Pendenzen: Zeile, Karte, Editor,
│   │                    Sitzungsmodus, Erfassen, Verschieben, Herkunft,
│   │                    Monatspendenzen
│   ├── ap/              Aktivitäten AP: Zeile, Formular, Termine erzeugen
│   ├── ki/              KI Assistent: Eingabefeld, Antwort, Vorschläge
│   ├── sacrament/       Abendmahlsversammlung: Rahmen mit Sonntagswahl, Lied- und Personenfelder
│   ├── ui/              Bausteine: Modal, Badges, Avatare, Auswahlfelder,
│   │                    «@»-Feld und «@»-Text
│   └── Layout.tsx       Navigation (Seitenleiste bzw. untere Leiste)
├── contexts/            Anmeldung, Stammdaten, Meldungen
├── hooks/               Sammlungen lesen, Weg zurück, Ansicht in der Adresse,
│                        Bekanntmachungen eines Sonntags, Monatspendenzen,
│                        Zugriffe festhalten, lokale Einstellungen
├── lib/                 Firebase-Anbindung, Sammlungsspeicher (Abgleich), Schreibzugriffe
│                        mit Protokoll (db, audit), Typen, Liste der Importe, Datums-,
│                        Serien-, Monats-, Organisations-, Programm-, Sonntags-,
│                        Vorschlags-, Word- und Hilfsfunktionen, Ferienplan Burgdorf
├── pages/
│   ├── sacrament/       Leitung, Bekanntmachungen, Angelegenheiten, Musik, Gebet
│   └── …                Eine Datei pro übriger Ansicht
└── services/            Schreibzugriffe und Fachlogik pro Sammlung

netlify/functions/       Das Serverseitige: der abonnierbare Kalender, die
                         Ortsangabe fürs Zugriffsprotokoll, der Versand der
                         Benachrichtigungen und der Draht des KI Assistenten
tests/                   Tests der Zugriffsregeln und der Import-Parser (laufen in der CI)
.github/workflows/       Prüfen und Ausrollen der Firestore-Regeln
firestore.rules          Zugriffsregeln (die eigentliche Absicherung)
firestore.indexes.json   Zusammengesetzte Indizes
netlify.toml             Build, Weiterleitungen, Header, Functions
scripts/                 Icon-Generierung
docs/KONZEPT.md          Fachliches Konzept
```

---

## PWA

Die App ist installierbar (Browser-Menü → «Zum Startbildschirm hinzufügen»)
und läuft offline. Firestore hält eine lokale Kopie der Daten vor.

**Neue Versionen kommen von selbst – ohne Hinweis und ohne Knopf.** Früher
wartete eine neue Version, bis jemand «Aktualisieren» antippte, und bis dahin
lieferte der Service Worker die alte aus dem Cache – auch nach mehrmaligem
Neuladen. Wer sich in dieser Lage registrierte, bekam ein Konto nach den
Regeln der alten Fassung («wartet auf Freigabe» statt Anti Doom). Heute
sorgen drei Sicherungen dafür, dass jedes Gerät die neueste Version zeigt
(`vite.config.ts`, `src/lib/appUpdate.ts`):

1. **Seitenaufrufe gehen ans Netz.** Wer die App öffnet oder neu lädt,
   bekommt die `index.html` vom Server und damit die neueste Version. Die
   gespeicherte Seite springt nur ohne Verbindung ein.
2. **Der Service Worker übernimmt sofort** (`registerType: 'autoUpdate'`).
3. **Die App vergleicht ihre Version mit `/version.json`** – beim Start, wenn
   sie wieder in den Vordergrund kommt, und alle fünf Minuten. Liefert der
   Server eine andere, lädt sie still neu. Kommt die neue Version danach
   immer noch nicht an, meldet sie den Service Worker ab, leert alle Caches
   und lädt noch einmal. Nach drei Versuchen für dieselbe Version hört sie
   auf, statt endlos neu zu laden.

Neu geladen wird in einem Moment, in dem es niemand merkt und nichts verloren
geht: gleich beim Start, wenn die App nach mindestens 30 Sekunden im
Hintergrund wieder geöffnet wird, oder beim Wechsel in einen anderen Bereich.
Nie, solange ein Dialog offen ist oder jemand in einem Feld schreibt – dann
wartet die neue Version auf den nächsten solchen Moment. Im **Wartebereich**
wird sofort geladen, und «Neu prüfen» fragt zuerst nach einer neuen Version.
Kennt die App die Rolle nicht, steht dort «Neue Version nötig» statt
«Freigabe ausstehend».

**Welche Version läuft?** Das Administrator-Konto sieht sie im Menü oben
rechts (im Anti-Doom-Vollbild unten in der Navigations-Schublade): «Version
#190» ist die Nummer des Pull Requests, mit dem sie auf `main` kam, darunter
der Zeitpunkt des Builds. In der Netlify-Vorschau eines Pull Requests steht
«Vorschau #191». Dieselbe Auskunft liegt unter `/version.json`.

> Ein Gerät mit einer Fassung **vor** diesem Umbau wechselt einmal noch auf die
> alte Weise: Beim ersten Öffnen danach holt sich der Browser den neuen
> Service Worker, ab dem nächsten Öffnen oder Neuladen läuft die neue Version
> – und ab dann bleibt sie von selbst aktuell.

**Kein Wartebereich beim Anmelden.** Zwischen der Anmeldung und dem ersten
Profil liegt ein Augenblick, in dem das Konto schon bekannt ist, seine Rolle
aber noch nicht. Die App zeigt in dieser Zeit den Ladebildschirm und nicht den
Wartebereich. Dasselbe gilt für ein Profil aus dem Gerätespeicher, das noch
«wartet auf Freigabe» sagt, obwohl die Rolle inzwischen vergeben ist: Gibt der
gespeicherte Stand keinen Zugang, wartet die App bis zu vier Sekunden auf den
Server (`AuthContext`).

**Hoch und quer.** Die App war einmal auf das Hochformat festgelegt; das ist
sie nicht mehr. Am Pult zählt das: Wer die **Leitung** ins Vollbild schaltet
und das Telefon dreht, liest doppelt so lange Zeilen, und Kopf- und Fusszeile
werden im Querformat von selbst flacher. Auf dem Tablet gilt dasselbe für
Pendenzen und Notizen.

> Android liest das Manifest beim Einrichten. Eine **bereits installierte** PWA
> übernimmt die Lage erst mit der nächsten Aktualisierung des Startsymbols –
> sofort geht es, indem man sie einmal entfernt und neu zum Startbildschirm
> hinzufügt.

**Symbol und Name je nach Zugang.** Wer die App installiert, bekommt die
App, die zu seinem Zugang passt (`src/lib/appIdentity.ts`):

| Zugang | Name auf dem Startbildschirm | Symbol | Manifest |
| ------------------------------------------- | ---------------------- | --------------------------------- | -------------------------------- |
| Vollzugriff und Assistenz                   | Bischofschaft          | «BS» in Gemeindeblau (wie bisher) | aus `vite.config.ts`             |
| AP-Rollen (nur AP-Kalender oder Anti Doom)  | AP                     | das Wappen mit «AP»               | `public/ap-app.webmanifest`      |
| ohne Konto auf dem AP-Kalender (`/ap`)      | AP-Kalender            | Kalender, hell                    | `public/ap-kalender.webmanifest` |
| ohne Konto auf dem Putzplan (`/putzplan`)   | Putzplan               | Besen, hell                       | `public/putzplan.webmanifest`    |

Umgeschaltet wird, was der Browser beim Installieren liest: der Link aufs
Manifest und – fürs iPhone, das dafür nicht das Manifest nimmt – Symbol und
Name im Kopf der Seite. Der Zugang geht vor der Adresse: Wer zur
Bischofschaft gehört, installiert auch vom Putzplan aus die App der
Bischofschaft. Die beiden Anschlagbretter installieren sich als eigene kleine
App mit Start auf ihrer Seite – siehe
[«Erinnerung und App»](#erinnerung-und-app). Eine schon installierte App
behält Symbol und Namen, mit denen sie installiert wurde; für das neue Symbol
einmal entfernen und neu hinzufügen. Die Symbole erzeugt
`scripts/generate-icons.mjs`.

**Geteilte Links auf «Anti Doom».** Wer `bss.alae.app/anti-doom` in WhatsApp,
Signal, Telegram oder iMessage teilt, bekommt in der Vorschau das Wappen der
AP's und einen eigenen Text statt «Bischofschaft» mit dem blauen «BS».
Messenger lesen die Vorschau aus dem HTML, ohne die App zu starten – und als
Single-Page-App lieferte sie für jede Adresse dasselbe `index.html`. Darum
legt der Build für `/anti-doom` und jeden seiner Bereiche eine eigene Seite
ab (`anti-doom.html`, `anti-doom/quiz.html` …): dieselbe App mit eigenem
Titel, eigener Beschreibung und `og:*`-Angaben (`src/lib/sharePreview.ts`,
Plugin in `vite.config.ts`). Netlify liefert eine vorhandene Datei vor dem
Rückfall auf `index.html`. Text und Bild stehen in `ANTI_DOOM_PREVIEW`; das
Bild (`public/icons/ap-share-512.png`) erzeugt
`node scripts/generate-icons.mjs teilen`.

> Messenger merken sich eine Vorschau eine Weile. Ein schon geteilter Link
> zeigt das neue Bild erst später – zum Ausprobieren hilft ein angehängtes
> `?v=2`.

---

## Benachrichtigungen

Erreichbar über das Kürzel oben rechts → **«Benachrichtigungen»**, für jedes
Konto. Alles an einem Ort, und der Aufbau folgt der einen Frage, die sich sonst
niemand beantworten kann – «warum kommt bei mir nichts an?»:

**Zuoberst das Gerät.** Die Erlaubnis für Mitteilungen vergibt der Browser,
nicht das Konto. Wer sie auf dem Telefon will und am Laptop nicht, meldet
genau dort an. Auf dem iPhone geht Web-Push erst, wenn die App installiert
ist; steht sie nur im Safari-Tab, sagt der Dialog das, statt still zu
scheitern.

**Darunter, was verschickt wird.** Das gilt fürs Konto und damit für alle
Geräte:

| Anlass | Für wen | Was drinsteht |
| ------------------------------ | ---------------- | -------------------------------------------- |
| Die neue Woche im **Impuls** | Zugang «Impuls» | Takt frei wählbar: täglich oder wöchentlich, Wochentag und Uhrzeit (Standard Montag, 08:00). Eine Woche ohne Inhalt bleibt still. |
| **Neues Traktandum** | Vollzugriff | «Josh hat ein neues Traktandum angelegt.» |
| **Eine Stunde vor der Sitzung** | Vollzugriff | Titel, Zeit, Anzahl Traktanden und Pendenzen |
| **Vor einem Termin im AP-Kalender** | wer den Plan sieht | Vorlauf 1 Stunde bis 1 Tag; Aktivitäten, AP-Klassen oder beides – auf Wunsch **nur, wo man selbst eingetragen ist** |

Standardmässig ist alles aus – eine Benachrichtigung soll man bestellen
müssen, nicht abbestellen.

**Zuunterst der Putzplan.** Die Erinnerung, wenn eine Gruppe mit Putzen dran
ist, steht in jedem Konto – auch in einem, das sonst nichts bestellen kann,
etwa der Assistenz. Sie gehört nicht zum Konto, sondern zum Gerät, und braucht
den Schalter oben nicht: Es ist dieselbe Einstellung wie über dem Putzplan,
wo sie auch ohne Anmeldung zu haben ist (siehe [«Erinnerung und
App»](#erinnerung-und-app)).

**«Nur wo ich eingetragen bin»** beschränkt die AP-Erinnerung auf die Termine,
bei denen einer der eigenen Namen unter **Zuständig**, **Teilnahme
Bischofschaft** oder **Teilnahme Berater** steht. Der Plan führt diese Leute
als Freitext – «Carden», «JM», «Br. Meier & Br. Huber» –, so wie die
Excel-Tabelle sie führt. Mit dem Konto verknüpft ist ein solcher Name erst,
wenn er dort unter **«Im AP-Plan als …»** steht: im selben Dialog, sobald die
Option an ist, oder für jedes Konto unter **Einstellungen → Benutzer und
Rollen** (dort setzt das Administrator-Konto die Namen, jede Person ihre
eigenen). Verglichen wird wortweise und ohne Gross-/Kleinschreibung: «Josh»
trifft «Carden & Josh», nicht aber «Joshua». Wer im Termin «Carden» einträgt,
sieht im Formular gleich darunter, mit welchem Konto der Name verknüpft ist.
Steht noch kein Name am Konto, sagt der Dialog das – sonst bliebe die
Erinnerung stumm, ohne dass jemand wüsste, warum.

Zwei Vorkehrungen halten die Traktanden-Meldung erträglich: Was man **selbst**
anlegt, meldet sich nie, und zwischen zwei Meldungen liegen mindestens
**30 Minuten**. Fünf Traktanden an einem Abend ergeben eine Nachricht mit der
Zahl fünf, nicht fünf Nachrichten.

### Wie es technisch läuft

Ein einziger geplanter Lauf besorgt alles: `netlify/functions/benachrichtigungen.mts`,
alle 15 Minuten. Er liest die Einstellungen (`notificationSettings`, ein
Dokument je Konto), die Geräte-Adressen (`pushTokens`, ein Dokument je Gerät)
und entscheidet je Person, ob etwas fällig ist. Gerechnet wird in **Schweizer
Zeit**: Wer «08:00» einstellt, meint acht Uhr am Frühstückstisch, im Sommer wie
im Winter – die Zeitumstellung geht spurlos vorbei.

Dass nichts doppelt ankommt, sichern drei Marken im Einstellungsdokument
(`impulsSentAt`, `agendaSentAt`, `meetingsNotified`). Sie gehören dem Versand;
die Zugriffsregeln verriegeln sie gegen den Client, denn wer sie zurückstellen
könnte, liesse sich dieselbe Nachricht beliebig oft schicken. Fällt ein Lauf
aus, wird eine fällige Erinnerung noch **zwei Stunden** lang nachgereicht –
danach wäre sie nicht mehr richtig, sondern nur noch spät.

Die Zustellung nimmt ein eigener, schlanker Service Worker entgegen
(`public/push-sw.js`) – mit eigenem Geltungsbereich `/push/`, damit er dem
Service Worker der PWA nicht in die Quere kommt. Eingerichtet wird das Ganze
mit dem **öffentlichen** VAPID-Schlüssel in `VITE_FIREBASE_VAPID_KEY` (siehe
`.env.example`); versendet wird über das Dienstkonto in
`FIREBASE_SERVICE_ACCOUNT`, der private Teil bleibt bei Firebase.

**Die Putzplan-Erinnerung** kommt ohne Konto aus und meldet sich deshalb nicht
in `pushTokens` an – dort prüfen die Regeln, dass ein Gerät auf den eigenen
Namen eingetragen wird, und ohne Konto gibt es keinen. Stattdessen nimmt
`netlify/functions/putzplan-erinnerung.mts` die Anmeldung entgegen
(`POST /.netlify/functions/putzplan-erinnerung`, ohne Umleitung). Die Stelle
prüft die Einstellung, fragt Cloud Messaging mit einer Probe ohne Versand, ob
es die Adresse gibt, nimmt höchstens 500 Geräte an und schreibt mit dem
Dienstkonto nach `cleaningReminders`: ein Dokument je Gerät, die ID ist der
SHA-256 der Adresse, darin Adresse, Gruppe, Tag und Uhrzeit. Lesen kann die
Sammlung niemand, auch kein Konto mit Vollzugriff (`npm run test:rules` prüft
das); abmelden kann nur, wer die Adresse kennt – das Gerät selbst. Derselbe
Lauf alle 15 Minuten verschickt die fälligen Erinnerungen. Die Marke `lastMark`
im Dokument hält jede einmalig, eine abgelaufene Adresse räumt er samt Dokument
weg. Vergibt der Browser eine neue Adresse, meldet sich das Gerät beim nächsten
Öffnen des Putzplans unter der neuen an und räumt die alte weg.

Die Adresse eines Browsers bei Cloud Messaging ist dieselbe für die
Benachrichtigungen des Kontos und für die Putzplan-Erinnerung. Wer das eine
ausschaltet, gibt sie deshalb nur dann an den Browser zurück, wenn das andere
sie nicht mehr braucht. Vergibt der Browser eine neue, zieht die Anmeldung des
Kontos mit – aber nur für das Konto, das das Gerät angemeldet hat.

Eine angetippte Benachrichtigung öffnet ihre Seite: Steht schon ein Fenster
dort, kommt es nach vorn; sonst wird ein offenes Fenster der App dorthin
gebracht. Umleiten darf es nur der Service Worker der PWA, dem es gehört –
der der Benachrichtigungen bittet deshalb die App per Nachricht darum
(`hooks/usePushNavigation`).

---

## Daten laden: einmal ganz, danach nur noch Änderungen

Firestore rechnet **jede gelesene Zeile** ab, und das kostenlose Kontingent
liegt bei 50 000 Lesevorgängen am Tag. Ein gewöhnlicher `onSnapshot()` auf eine
Sammlung ist dabei teurer, als es aussieht: Wer die Ansicht wechselt, meldet
den alten Horcher ab und den neuen an – und war die Verbindung länger als eine
halbe Stunde unterbrochen (also bei jedem neuen Aufruf der App), liest der
neue Horcher **alles noch einmal**. Bei einem Dutzend Sammlungen und ein paar
tausend Datensätzen kommen so schnell Zehntausende Lesevorgänge am Tag
zusammen – für Daten, die sich seit gestern nicht bewegt haben.

[`src/lib/collectionStore.ts`](src/lib/collectionStore.ts) dreht das um. Jede
Sammlung wird **einmal je Sitzung** angemeldet, und zwar in drei Schritten:

1. **Aus dem Zwischenspeicher füllen.** Firestore legt ohnehin eine
   vollständige Kopie in IndexedDB ab. `getDocsFromCache()` liest daraus –
   kostenlos, ohne Netz und ohne Ladebalken. Die Liste steht sofort da.
2. **Nur das Neue nachladen.** Statt der ganzen Sammlung wird ab dem höchsten
   bekannten `updatedAt` abonniert. Der Server schickt, was sich seither
   geändert hat – meist nichts, sonst eine Handvoll Datensätze. Der Horcher
   bleibt offen: Was ein anderes Gerät **jetzt** ändert, ist ebenfalls «neuer»
   und kommt über denselben Weg herein.
3. **Einmal nachzählen.** Eine Zählabfrage kostet einen einzigen Lesevorgang je
   tausend Datensätze und verrät, ob etwas gelöscht wurde – das sähe die
   Teilabfrage sonst nicht. Stimmt die Zahl nicht, wird die Sammlung einmal
   vollständig gelesen. Dasselbe geschieht, wenn der letzte vollständige
   Abgleich über eine Woche her ist.

**Die App ist dadurch nicht weniger aktuell, sondern schneller.** Der Horcher
läuft weiter wie vorher; fremde Änderungen erscheinen unverändert sofort. Neu
ist nur, dass ein Ansichtswechsel gar nichts mehr kostet: Die Hooks in
[`src/hooks/useFirestore.ts`](src/hooks/useFirestore.ts) filtern und sortieren
im Client, statt für jede Ansicht eine eigene Abfrage zu stellen. Der Wechsel
zwischen «Pendent» und «Erledigt», das Öffnen einer Sitzung, der Sprung ins
Mitgliederprofil – alles aus demselben, bereits geladenen Bestand.

Damit das trägt, muss **jeder** Schreibvorgang `updatedAt` setzen. Daneben
steht `editedAt`: Es hält fest, wann zuletzt am Inhalt _gearbeitet_ wurde.
Umsortieren hebt den Stand des Datensatzes (`updatedAt`), ist aber keine
Bearbeitung – sonst sprängen nach jedem Umsortieren einer Sitzung lauter
unveränderte Punkte an den Anfang der Pendenzenliste.

Drei Dinge sieht die Teilabfrage nicht, und für alle drei gibt es einen Weg:

| Fall                                 | Antwort                                                            |
| ------------------------------------ | ------------------------------------------------------------------ |
| Im eigenen Fenster gelöscht          | `forgetDoc()` entfernt den Datensatz sofort aus der Liste          |
| Auf einem anderen Gerät gelöscht     | Die Zählabfrage beim Start findet die Abweichung                   |
| Import (löscht, oder datiert zurück) | `resyncCollections()` liest die betroffenen Sammlungen einmal ganz |

**«Entfernt» heisst bei der Teilabfrage nicht «gelöscht».** Sie lautet «alles,
was neuer ist als …», und `serverTimestamp()` steht im Moment des Schreibens
noch nicht fest: Bis der Server bestätigt, trägt der eigene Datensatz lokal
**kein** `updatedAt` – und was keines hat, erfüllt die Bedingung nicht.
Firestore meldet ihn deshalb als «entfernt» und zwei Zehntelsekunden später,
mit der Bestätigung, wieder als «neu». Für die Oberfläche war das jahrelang
_das_ «dauernde Neuladen»: Wer in einer Berufungsrunde eine Zeile schrieb oder
eine Zuständigkeit setzte, sah beim Speichern den ganzen Eintrag aus der Liste
fallen und sich neu aufbauen – mitsamt Animation, verlorenem Cursor und einer
für einen Augenblick leeren Seite.

Am Datensatz selbst ist das nicht abzulesen: Die Meldung beschreibt die
Abfrage **nach** der Änderung, und darin kommt er nicht mehr vor –
`hasPendingWrites` ist deshalb `false`, genau wie beim wirklich gelöschten
(am Emulator nachgemessen). Unterscheiden lässt es sich am
**Zwischenspeicher**: Er kennt den eigenen, noch nicht bestätigten Stand.
Steht der Datensatz dort noch, ist er bloss aus der Teilabfrage gefallen und
bleibt in der Liste – samt dem Stand von dort, damit auch ohne Netz die eigene
Eingabe in allen Ansichten steht. Fehlt er, ist er wirklich weg
(`forgetIfGone()`).

Fehlt trotzdem einmal etwas, holt «Einstellungen → Daten neu laden» den ganzen
Bestand frisch. Im Alltag wird der Knopf nicht gebraucht.

---

## Offline speichern

**Speichern funktioniert ohne Netz genauso.** Eine Änderung landet sofort in
der lokalen Datenbank des Geräts und wird von dort übertragen, sobald wieder
Verbindung besteht – auch über einen Neustart der App oder des Telefons
hinweg. Firestore behält die Reihenfolge bei.

Die Rückmeldung sagt, woran man ist:

| Anzeige                                                | Bedeutung                                                                        |
| ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| «Gespeichert.»                                         | Der Server hat bestätigt.                                                        |
| «… Wird übertragen, sobald wieder Verbindung besteht.» | Lokal gespeichert, Übertragung steht aus.                                        |
| Wolken-Symbol in der Kopfzeile mit Zahl                | So viele Änderungen sind noch unterwegs. Verschwindet es, ist alles beim Server. |

Technisch löst sich das Versprechen eines Firestore-Schreibvorgangs erst auf,
wenn der Server bestätigt hat – ohne Netz also nie. Deshalb geht jeder
Schreibzugriff durch `commit()` in [`src/lib/sync.ts`](src/lib/sync.ts): Es
wartet höchstens zwei Sekunden auf die Bestätigung und meldet sonst
«zwischengespeichert». Scheitert die Übertragung später doch – etwa weil die
Zugriffsregeln sie ablehnen –, erscheint eine Fehlermeldung, statt dass der
Fehler verschwindet.

**Zwei Ausnahmen brauchen eine Verbindung:** der Mitglieder- und der
Liederimport. Beide schreiben Hunderte Dokumente auf einmal; die gehören nicht
in eine Warteschlange, deren Fortschritt sich nicht ehrlich anzeigen lässt.
Ohne Netz sagt die App das und bricht ab, statt halb zu beginnen.

### Wenn zwei Personen dasselbe ändern

Firestore kennt keine Versionskonflikte: Es gewinnt, wer zuletzt schreibt.
Das ist meistens unproblematisch, weil nur die tatsächlich geänderten Felder
übertragen werden.

- **Verschiedene Felder, gleiches Dokument** – beide Änderungen bleiben
  erhalten. Wer die Anwesenden einträgt, überschreibt keine Notiz.
- **Dasselbe Feld** – die zuletzt eintreffende Fassung gilt. Es gibt keine
  Rückfrage und keinen Fehler.
- **Ganze Listen** (Bekanntmachungen, Angelegenheiten, Musik) sind der heikle
  Fall: Sie werden als Ganzes gespeichert. Ohne Schutz verschwänden fremde
  Einträge stillschweigend.

Deshalb merkt sich jede dieser Seiten, auf welchem Stand der Entwurf aufsetzt.
Ändert jemand denselben Sonntag, während hier noch getippt wird, erscheint ein
Hinweis, die Schaltfläche heisst «Trotzdem speichern», und ein Klick verwirft
die eigenen Änderungen zugunsten der fremden Fassung. Der eigene
Schreibvorgang zählt dabei nicht als fremde Änderung – Firestore meldet ihn
sofort wieder als Schnappschuss zurück, und der Hinweis blitzte sonst bei
jeder Eingabe kurz auf. Solange nichts bearbeitet
wird, zeigen die Seiten ohnehin live, was in Firestore steht – fremde
Änderungen erscheinen dort sofort.

Icons ändern:

```bash
# Vorlage in scripts/generate-icons.mjs anpassen
npm install --no-save sharp
node scripts/generate-icons.mjs
```

---

## Sicherung

Firestore kennt ohne Zutun weder Sicherung noch Papierkorb. Gleichzeitig gibt
es in der App mehrere Wege, viel auf einmal zu verlieren: Der Mitgliederimport
entfernt auf Wunsch alle, die in der Quelle fehlen, der AP-Import ersetzt den
ganzen Jahresplan, und Sitzungen, Notizen und Ansprachen lassen sich einzeln
löschen. Eine falsche Datei genügt.

Dagegen stehen zwei Vorkehrungen: eine im Projekt, eine in der App. Die erste
ist die wichtige.

### 1. Point-in-time-Recovery einschalten

Einmalig, und danach nie wieder daran denken müssen: PITR hält **sieben Tage**
lang jeden Stand der Datenbank vor. Wer um 14:00 den Import mit der falschen
Datei laufen lässt, holt den Stand von 13:59 zurück – ohne dass vorher jemand
an eine Sicherung gedacht haben muss. Das ist die einzige Massnahme, die auch
den Fall abdeckt, an den niemand gedacht hat.

**Wo:** in der Firebase-Konsole bei der Datenbank, Karte
**«Wiederherstellung zu einem bestimmten Zeitpunkt»** – ein Schalter, sonst
nichts. Dieselbe Einstellung steht in der Google-Cloud-Konsole unter
_Firestore → Disaster recovery_ und auf der Kommandozeile:

```bash
gcloud firestore databases update \
  --database='(default)' --enable-pitr --project=DEINE-PROJEKT-ID
```

Kontrolle – in der Antwort muss
`pointInTimeRecoveryEnablement: POINT_IN_TIME_RECOVERY_ENABLED` stehen:

```bash
gcloud firestore databases describe --database='(default)' --project=DEINE-PROJEKT-ID
```

**Das Fenster beginnt beim Einschalten**, nicht rückwirkend. Wie weit es
zurückreicht, steht in der Konsole unter «Zeit der frühesten Version»: am
ersten Tag eine Stunde, nach einer Woche die vollen sieben Tage.

> **Voraussetzung:** ein Projekt mit aktivierter Abrechnung (Blaze). Für
> PITR-Speicher gibt es keinen Gratisrahmen; verrechnet wird die
> **durchschnittliche Datenbankgrösse** mal dem PITR-Preis – Grössenordnung
> 0.15 US-Dollar je GiB und Monat, je nach Region etwas mehr. Der Bestand
> einer Gemeinde liegt im einstelligen Megabyte-Bereich; das sind Bruchteile
> eines Rappens im Monat. Die aktuelle Grösse steht in der Firebase-Konsole
> unter _Firestore → Nutzung_.

**Was PITR nicht abdeckt:** die Konten in Firebase Authentication. Gelöscht
wird dort ohnehin nur von Hand, und das Profil in `users` – das, was die App
sieht – liegt in Firestore und ist damit geschützt.

**Wenn der Ernstfall eintritt.** Der Zeitstempel muss auf die Minute genau
sein und darf höchstens sieben Tage zurückliegen. Zuerst den alten Stand in
einen Cloud-Storage-Bucket exportieren, dann zurückspielen:

```bash
gcloud firestore export gs://DEIN-BUCKET/rueckgriff-2026-08-06 \
  --snapshot-time=2026-08-06T11:59:00.00Z --project=DEINE-PROJEKT-ID

gcloud firestore import gs://DEIN-BUCKET/rueckgriff-2026-08-06 \
  --collection-ids=members --project=DEINE-PROJEKT-ID
```

`--collection-ids` weglassen heisst: alles. Der Import **überschreibt**
Dokumente mit derselben ID und lässt stehen, was seither dazugekommen ist –
gelöschte Datensätze kommen also zurück, ohne dass neue verschwinden. Wer
zuerst hineinsehen statt gleich zurückspielen will: `gcloud firestore
databases clone` legt aus demselben Zeitpunkt eine zweite Datenbank an.

Für länger als sieben Tage gibt es
[geplante Sicherungen](https://firebase.google.com/docs/firestore/backups)
(bis 14 Wochen) und [Exporte](https://firebase.google.com/docs/firestore/manage-data/export-import)
in einen Cloud-Storage-Bucket.

### 2. «Alle Daten als JSON herunterladen»

**Einstellungen → Sicherung**, in der App – der Abschnitt erscheint allein
beim Administrator-Konto, weil die Datei den ganzen Bestand samt
Personendaten aus der App herausträgt. Der Knopf liest jede Sammlung einmal
beim Server und legt alles als **eine** Datei auf das Gerät:
`bss-sicherung-2026-08-06-1830.json`. Vor jedem Import einmal drücken.

Die Datei ist zum Lesen gemacht: eingerückt, je Sammlung eine Liste, die
Firestore-ID als Feld `id`, Zeitstempel als ISO-Zeichenketten
(`2026-08-06T16:30:00.000Z`). Im Kopf stehen Datum, Konto und die Anzahl
Datensätze je Sammlung – und `"source"`: Steht dort `cache` statt `server`,
bestand keine Verbindung; die Sicherung stammt dann aus der lokalen Kopie und
ist womöglich nicht der neueste Stand. Die App sagt das auch in der Meldung.

Sie ersetzt PITR nicht: Zurückspielen lässt sie sich nur mit einem Skript
(`Timestamp.fromDate(new Date(wert))` für die Datumsfelder). Sie ist die
Kopie, die ohne Konsole zu lesen ist, älter als sieben Tage werden darf und
auch dann noch da ist, wenn das Firebase-Projekt selbst abhandenkommt.

**Die Datei enthält Personendaten** – Adressen, Telefonnummern, Notizen. Sie
gehört an einen Ort, der dazu passt, und nicht in einen geteilten Ordner oder
eine Chat-Nachricht.
