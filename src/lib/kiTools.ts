/**
 * Womit der KI Assistent in der App nachsehen und etwas tun kann.
 *
 * Hier steht nur die Beschreibung – sie geht mit jeder Runde an den Anbieter.
 * Die Function (`netlify/functions/ki.mts`) nimmt sie von hier und nicht aus
 * der Anfrage des Browsers; ausgeführt werden die Werkzeuge im Browser, mit den
 * Rechten des angemeldeten Kontos (`services/kiTools`).
 *
 * Die Liste ist bewusst kurz. Löschen gibt es nicht: Der Assistent kann nur
 * zurücknehmen, was er im selben Gespräch angelegt hat.
 */

interface TextField {
  type: 'string'
  description?: string
  enum?: readonly string[]
  maxLength?: number
  /** Ein Tag als «JJJJ-MM-TT» – wird beim Prüfen auch als Datum gelesen. */
  format?: 'date'
}

interface NumberField {
  type: 'integer'
  description?: string
  minimum?: number
  maximum?: number
}

interface FlagField {
  type: 'boolean'
  description?: string
}

interface ListField {
  type: 'array'
  description?: string
  items: TextField
  maxItems?: number
}

export type KiField = TextField | NumberField | FlagField | ListField

export interface KiInputSchema {
  type: 'object'
  properties: Record<string, KiField>
  required: string[]
  additionalProperties: false
}

export interface KiTool {
  name: string
  description: string
  /** «read» sieht nur nach, «write» wird zu einer Karte. */
  mode: 'read' | 'write'
  input: KiInputSchema
}

function input(properties: Record<string, KiField>, required: string[] = []): KiInputSchema {
  return { type: 'object', properties, required, additionalProperties: false }
}

const day = (description: string): TextField => ({
  type: 'string',
  format: 'date',
  description: `${description} Als JJJJ-MM-TT.`,
})

const text = (description: string, maxLength: number): TextField => ({
  type: 'string',
  description,
  maxLength,
})

const oneOf = (values: readonly string[], description: string): TextField => ({
  type: 'string',
  enum: values,
  description,
})

const ids = (description: string): ListField => ({
  type: 'array',
  items: { type: 'string', maxLength: 200 },
  maxItems: 20,
  description,
})

const id = (description: string) => text(description, 200)

export const KI_TOOLS: readonly KiTool[] = [
  /* ---------------------------------------------------------------- */
  /* Nachsehen                                                         */
  /* ---------------------------------------------------------------- */
  {
    name: 'mitglieder_suchen',
    mode: 'read',
    description:
      'Findet Mitglieder der Gemeinde nach Namen, Ort, Organisation oder Status und liefert id, Name, Alter und wann jemand zuletzt gesprochen und gebetet hat. Ohne Angaben kommt die ganze Liste. Damit bekommst du auch die id einer Person für alle anderen Werkzeuge.',
    input: input({
      suche: text('Name oder Teil davon, auch der Ort. Mehrere Wörter müssen alle vorkommen.', 100),
      organisation: oneOf(
        ['pv', 'jdap', 'jae', 'ae'],
        'pv Primarvereinigung, jdap Junge Damen und Aaronisches Priestertum, jae Junge Alleinstehende Erwachsene, ae Alleinstehende Erwachsene.',
      ),
      status: oneOf(['active', 'inactive'], 'Aktiv oder inaktiv. Ohne Angabe beide.'),
    }),
  },
  {
    name: 'mitglied_lesen',
    mode: 'read',
    description:
      'Alles zu einer Person: Kontakt, Geburtsdatum, Berufungen, Ansprachen, Gebete, wem sie dient, Notizen. Nur aufrufen, wenn diese Angaben gebraucht werden.',
    input: input({ id: id('id der Person aus mitglieder_suchen.') }, ['id']),
  },
  {
    name: 'vorschlaege_lesen',
    mode: 'read',
    description:
      'Wer als Nächstes für eine Ansprache oder ein Gebet in Frage kommt, in der Reihenfolge der App: wer noch nie dran war und wessen letztes Mal am längsten zurückliegt, zuerst. Bereits Eingeplante und Zurückgestellte fehlen.',
    input: input(
      {
        wofuer: oneOf(['ansprache', 'gebet'], 'Wofür jemand gesucht wird.'),
        geschlecht: oneOf(['m', 'f'], 'Nur Männer oder nur Frauen.'),
        anzahl: { type: 'integer', minimum: 1, maximum: 40, description: 'Vorgabe 10.' },
      },
      ['wofuer'],
    ),
  },
  {
    name: 'berufungen_lesen',
    mode: 'read',
    description:
      'Berufungen mit Person, Organisation, Stand und Daten. Sucht in Berufung, Organisation und Name.',
    input: input({
      suche: text('Zum Beispiel «Organist», «Sonntagsschule» oder ein Name.', 100),
      auch_fruehere: { type: 'boolean', description: 'Auch entlassene und abgelehnte.' },
    }),
  },
  {
    name: 'sitzungen_lesen',
    mode: 'read',
    description:
      'Sitzungen der Bischofschaft mit id, Datum, Stand und Anzahl Einträgen. Ohne Zeitraum: die letzten 30 Tage und alles Kommende.',
    input: input({ von: day('Erster Tag.'), bis: day('Letzter Tag.') }),
  },
  {
    name: 'traktanden_lesen',
    mode: 'read',
    description:
      'Traktanden und Pendenzen mit id, Titel, Beschreibung, Stand, Zuständigen und Sitzung. Ohne Angaben: alles Offene.',
    input: input({
      suche: text('Wort aus Titel oder Beschreibung.', 100),
      art: oneOf(['traktandum', 'pendenz'], 'Nur eine Art.'),
      sitzung_id: id('Nur die Einträge dieser Sitzung, auch die erledigten.'),
      zustaendig: id('id des Kontos (steht im <stand>), dem etwas zugewiesen ist.'),
      auch_erledigte: { type: 'boolean', description: 'Auch Erledigtes, neueste zuerst.' },
    }),
  },
  {
    name: 'sonntage_lesen',
    mode: 'read',
    description:
      'Das Programm der Abendmahlsversammlung je Sonntag: Art, Leitung, Lieder, Ansprachen, Gebete, Musik, Bekanntmachungen und Angelegenheiten. Zeigt auch, was noch offen ist. Höchstens 12 Sonntage auf einmal.',
    input: input({ von: day('Erster Tag.'), bis: day('Letzter Tag.') }, ['von', 'bis']),
  },
  {
    name: 'ansprachen_lesen',
    mode: 'read',
    description:
      'Ansprachen und Zeugnisse mit id, Datum, Person, Thema und Stand, neueste zuerst. Für die Frage, wer wann worüber gesprochen hat.',
    input: input({
      mitglied_id: id('Nur diese Person.'),
      suche: text('Wort aus Thema oder Name.', 100),
      von: day('Erster Tag.'),
      bis: day('Letzter Tag.'),
    }),
  },
  {
    name: 'notizen_lesen',
    mode: 'read',
    description:
      'Die gemeinsamen Notizen der Bischofschaft. Mit id oder Suchwort kommt der ganze Text, sonst nur Titel und Anfang.',
    input: input({
      id: id('Eine bestimmte Notiz.'),
      suche: text('Wort aus Titel oder Text.', 100),
    }),
  },
  {
    name: 'aktivitaeten_lesen',
    mode: 'read',
    description:
      'Der Aktivitätenplan des Aaronischen Priestertums mit id, Datum, Zeit, Ort und Zuständigen. Ohne Zeitraum: die nächsten drei Monate.',
    input: input({
      von: day('Erster Tag.'),
      bis: day('Letzter Tag.'),
      suche: text('Wort aus Titel, Ort oder Zuständigen.', 100),
    }),
  },
  {
    name: 'putzplan_lesen',
    mode: 'read',
    description:
      'Welche Gruppe wann das Gemeindehaus putzt. Ohne Zeitraum: die nächsten drei Monate.',
    input: input({ von: day('Erster Tag.'), bis: day('Letzter Tag.') }),
  },
  {
    name: 'lieder_suchen',
    mode: 'read',
    description:
      'Findet Lieder im Gesangbuch und im PV-Liederbuch nach Nummer oder Wörtern aus dem Titel.',
    input: input(
      { suche: text('Nummer wie «6» oder «PV 18», oder ein Wort aus dem Titel.', 100) },
      ['suche'],
    ),
  },

  /* ---------------------------------------------------------------- */
  /* Erledigen                                                         */
  /* ---------------------------------------------------------------- */
  {
    name: 'eintrag_anlegen',
    mode: 'write',
    description:
      'Legt ein Traktandum oder eine Pendenz an. Ein Traktandum ist zu besprechen, eine Pendenz ist zu erledigen. Ohne Sitzung landet der Eintrag im Sammelkorb und kommt von selbst in die nächste.',
    input: input(
      {
        art: oneOf(['traktandum', 'pendenz'], 'Im Zweifel: zu besprechen heisst traktandum.'),
        titel: text('Kurz, ohne Punkt am Schluss.', 200),
        beschreibung: text('Nur was über den Titel hinausgeht.', 5000),
        sitzung_id: id('id aus sitzungen_lesen, nur wenn eine Sitzung genannt ist.'),
        zustaendige: ids('ids der Konten aus dem <stand>, nicht von Mitgliedern.'),
        mitglieder: ids('ids der Mitglieder, um die es geht.'),
      },
      ['art', 'titel'],
    ),
  },
  {
    name: 'eintrag_aendern',
    mode: 'write',
    description:
      'Ändert ein Traktandum oder eine Pendenz oder hakt sie ab. Nur angeben, was sich ändert.',
    input: input(
      {
        id: id('id aus traktanden_lesen.'),
        titel: text('Neuer Titel.', 200),
        beschreibung: text('Der ganze neue Text, er ersetzt den bisherigen.', 5000),
        erledigt: { type: 'boolean', description: 'true hakt ab, false öffnet wieder.' },
        sitzung_id: text('id der Sitzung, leer nimmt den Eintrag aus der Sitzung.', 200),
        zustaendige: ids('Alle Zuständigen danach, als ids der Konten. Leer entfernt alle.'),
        mitglieder: ids('Alle verknüpften Mitglieder danach. Leer entfernt alle.'),
      },
      ['id'],
    ),
  },
  {
    name: 'notiz_speichern',
    mode: 'write',
    description:
      'Legt eine gemeinsame Notiz an oder ergänzt eine bestehende. Mit id wird der Text unten angehängt; der bisherige bleibt stehen.',
    input: input({
      id: id('Nur zum Ergänzen: id aus notizen_lesen.'),
      titel: text('Titel, bei einer neuen Notiz nötig.', 200),
      text: text('Der Text, oder was angehängt wird.', 20000),
    }),
  },
  {
    name: 'ansprache_speichern',
    mode: 'write',
    description:
      'Trägt eine Ansprache oder ein Zeugnis ein oder ändert einen Eintrag. Neu ohne id, dann ist das Datum nötig; der nächste freie Platz des Sonntags wird genommen. Mit id nur angeben, was sich ändert.',
    input: input({
      id: id('Nur zum Ändern: id aus ansprachen_lesen oder sonntage_lesen.'),
      datum: day('Der Sonntag, nur beim Anlegen.'),
      art: oneOf(['talk', 'testimony'], 'Ansprache oder Zeugnis. Vorgabe talk.'),
      mitglied_id: id('Wer spricht.'),
      name: text('Nur für Gäste, die nicht Mitglied der Gemeinde sind.', 120),
      thema: text('Das Thema.', 300),
      minuten: { type: 'integer', minimum: 1, maximum: 60, description: 'Dauer in Minuten.' },
      stand: oneOf(
        ['planned', 'asked', 'confirmed'],
        'planned vorgesehen, asked angefragt, confirmed zugesagt. Vorgabe planned.',
      ),
    }),
  },
  {
    name: 'gebet_setzen',
    mode: 'write',
    description: 'Teilt das Anfangs- oder Schlussgebet eines Sonntags einer Person zu.',
    input: input(
      {
        datum: day('Der Sonntag.'),
        platz: oneOf(['opening', 'closing'], 'Anfangsgebet oder Schlussgebet.'),
        mitglied_id: id('Wer betet.'),
      },
      ['datum', 'platz', 'mitglied_id'],
    ),
  },
  {
    name: 'lied_setzen',
    mode: 'write',
    description: 'Setzt das Anfangs-, Abendmahls- oder Schlusslied eines Sonntags.',
    input: input(
      {
        datum: day('Der Sonntag.'),
        platz: oneOf(
          ['opening', 'sacrament', 'closing'],
          'Anfangs-, Abendmahls- oder Schlusslied.',
        ),
        lied: text('Nummer genau wie aus lieder_suchen, zum Beispiel «6» oder «PV 18».', 20),
      },
      ['datum', 'platz', 'lied'],
    ),
  },
  {
    name: 'bekanntmachung_hinzufuegen',
    mode: 'write',
    description: 'Fügt einem Sonntag eine Bekanntmachung hinzu.',
    input: input(
      {
        datum: day('Der Sonntag, an dem sie vorgelesen wird.'),
        text: text('So, wie sie vorgelesen wird.', 1000),
        details: text('Zusatzangaben, die darunter stehen.', 2000),
      },
      ['datum', 'text'],
    ),
  },
  {
    name: 'aktivitaet_speichern',
    mode: 'write',
    description:
      'Trägt einen Termin in den Aktivitätenplan des Aaronischen Priestertums ein oder ändert ihn. Der Plan ist öffentlich lesbar. Mit id nur angeben, was sich ändert.',
    input: input({
      id: id('Nur zum Ändern: id aus aktivitaeten_lesen.'),
      datum: day('Beim Anlegen nötig.'),
      bis_datum: day('Letzter Tag, nur bei mehrtägigen Anlässen.'),
      art: oneOf(
        ['activity', 'class', 'special', 'cancelled'],
        'Aktivität, AP-Klasse, besonderer Anlass oder «findet nicht statt». Vorgabe activity.',
      ),
      titel: text('Was stattfindet, beim Anlegen nötig.', 200),
      zeit: text('Beginn als HH:MM.', 5),
      zeit_bis: text('Ende als HH:MM.', 5),
      ort: text('Wo.', 200),
      zustaendig: text('Wer zuständig ist, als Name.', 200),
      notiz: text('Hinweis dazu.', 1000),
    }),
  },
  {
    name: 'rueckgaengig',
    mode: 'write',
    description:
      'Zieht einen offenen Vorschlag zurück oder macht eine ausgeführte Aktion dieses Gesprächs rückgängig. Wirkt sofort.',
    input: input({ nr: text('Nummer der Aktion, zum Beispiel «V3».', 8) }, ['nr']),
  },
]

export function findKiTool(name: string): KiTool | undefined {
  return KI_TOOLS.find((tool) => tool.name === name)
}

/* ------------------------------------------------------------------ */
/* Prüfen                                                              */
/* ------------------------------------------------------------------ */

/** Gibt es diesen Tag? «2026-02-30» sieht aus wie ein Datum und ist keines. */
export function isRealDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

function checkField(name: string, field: KiField, value: unknown): string | null {
  switch (field.type) {
    case 'string':
      if (typeof value !== 'string') return `«${name}» muss Text sein.`
      if (field.enum && !field.enum.includes(value)) {
        return `«${name}» muss eines davon sein: ${field.enum.join(', ')}.`
      }
      if (field.maxLength && value.length > field.maxLength) {
        return `«${name}» ist zu lang, höchstens ${field.maxLength} Zeichen.`
      }
      if (field.format === 'date' && !isRealDay(value)) {
        return `«${name}» muss ein Datum sein, als JJJJ-MM-TT.`
      }
      return null
    case 'integer':
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        return `«${name}» muss eine ganze Zahl sein.`
      }
      if (field.minimum !== undefined && value < field.minimum) {
        return `«${name}» muss mindestens ${field.minimum} sein.`
      }
      if (field.maximum !== undefined && value > field.maximum) {
        return `«${name}» darf höchstens ${field.maximum} sein.`
      }
      return null
    case 'boolean':
      return typeof value === 'boolean' ? null : `«${name}» muss true oder false sein.`
    case 'array': {
      if (!Array.isArray(value)) return `«${name}» muss eine Liste sein.`
      if (field.maxItems && value.length > field.maxItems) {
        return `«${name}» darf höchstens ${field.maxItems} Einträge haben.`
      }
      for (const entry of value) {
        const problem = checkField(name, field.items, entry)
        if (problem) return problem
      }
      return null
    }
  }
}

/**
 * Prüft, was das Modell einem Werkzeug mitgibt – `null` heisst in Ordnung.
 *
 * Die Eingaben kommen gestreamt und ungeprüft an; ein abgeschnittener Text
 * oder ein erfundenes Feld soll als Fehlermeldung zurückgehen und nicht in der
 * Datenbank landen.
 */
export function checkKiInput(schema: KiInputSchema, value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return 'Die Eingabe muss ein Objekt sein.'
  }
  const given = value as Record<string, unknown>
  for (const name of schema.required) {
    if (given[name] === undefined) return `«${name}» fehlt.`
  }
  for (const [name, entry] of Object.entries(given)) {
    const field = Object.hasOwn(schema.properties, name) ? schema.properties[name] : undefined
    if (!field) return `«${name}» gibt es bei diesem Werkzeug nicht.`
    const problem = checkField(name, field, entry)
    if (problem) return problem
  }
  return null
}
