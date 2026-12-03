/**
 * Prüft die Zugriffsregeln aus `firestore.rules` gegen den Firestore-Emulator.
 *
 * Diese Tests sind die Absicherung dafür, dass Personendaten nicht an die
 * falschen Augen geraten. Sie laufen bei jeder Änderung an den Regeln in der
 * CI – und erst wenn sie grün sind, werden die Regeln ausgerollt.
 *
 * Die entscheidende Trennlinie verläuft zwischen `pending` und allen übrigen
 * Rollen: Wer freigeschaltet ist, sieht und darf alles. Wer wartet, sieht nichts.
 * Ein neues Konto beginnt ohne Freigabe mit dem Standardzugang – AP-Kalender
 * lesen und «Anti Doom» – und kommt damit an keine Personendaten.
 *
 * Ausführen:  npm run test:rules
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore'

/** Status, die als «noch offen» gelten – wie in src/lib/types.ts. */
const OPEN = ['new', 'pending']

const BISHOP = 'uid-bischof'
const COUNSELOR1 = 'uid-ratgeber-1'
const COUNSELOR2 = 'uid-ratgeber-2'
const LEGACY_COUNSELOR = 'uid-ratgeber-alt'
const SECRETARY = 'uid-sekretaer'
const AP_EDITOR = 'uid-ap-schreibend'
const AP_VIEWER = 'uid-ap-lesend'
const IMPULSE_AP = 'uid-impuls-ap'
/** Die Rolle «Nur Anti Doom» – der Bereich gehört zur Rolle, ohne Schalter. */
const IMPULSE_ONLY = 'uid-nur-anti-doom'
/** Dieselbe Rolle, deaktiviert. */
const IMPULSE_ONLY_INACTIVE = 'uid-nur-anti-doom-inaktiv'
/** Assistenz mit allen drei Bereichen. */
const ASSISTANT_ALL = 'uid-assistenz-alle'
/** Assistenz allein für die Musik – die Probe aufs Exempel. */
const ASSISTANT_MUSIC = 'uid-assistenz-musik'
/** Assistenz ohne einen einzigen Bereich – der entzogene Zugang. */
const ASSISTANT_NONE = 'uid-assistenz-ohne'
/** Assistenz, die alle drei Bereiche sieht und keinen davon ändern darf. */
const ASSISTANT_READER = 'uid-assistenz-lesend'
/** Assistenz, die die Musik bearbeitet und die Ansprachen nur mitliest. */
const ASSISTANT_MIXED = 'uid-assistenz-gemischt'
const PENDING = 'uid-wartend'

/** Die Anmelde-E-Mail des Administrator-Kontos – wie in firestore.rules. */
const ADMIN_EMAIL = 'alain.sc2@gmail.com'

let testEnv

/** Legt einen Datenbestand an, ohne dass die Regeln greifen. */
async function seed() {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()

    const users = [
      [BISHOP, 'bishop', 'Bischof'],
      [COUNSELOR1, 'counselor1', '1. Ratgeber'],
      [COUNSELOR2, 'counselor2', '2. Ratgeber'],
      [LEGACY_COUNSELOR, 'counselor', 'Ratgeber (alte Rolle)'],
      [SECRETARY, 'secretary', 'Sekretär'],
      [AP_EDITOR, 'ap_editor', 'Berater (schreibend)'],
      [AP_VIEWER, 'ap_viewer', 'Berater (lesend)'],
      [PENDING, 'pending', 'Wartend'],
    ]
    for (const [uid, role, displayName] of users) {
      await setDoc(doc(db, 'users', uid), {
        email: `${uid}@example.ch`,
        displayName,
        role,
        active: true,
      })
    }

    /*
     * Die Assistenz der Abendmahlsversammlung.
     *
     * Drei Konten, weil drei Fragen zu beantworten sind: Was sieht eine
     * Assistenz mit allen Bereichen? Was sieht eine mit nur einem – und was
     * gerade nicht? Und was sieht eine, der alle Haken genommen wurden?
     */
    await setDoc(doc(db, 'users', ASSISTANT_ALL), {
      email: `${ASSISTANT_ALL}@example.ch`,
      displayName: 'Assistenz (alles)',
      role: 'assistant',
      active: true,
      assistantAreas: ['talks', 'music', 'prayers'],
    })
    await setDoc(doc(db, 'users', ASSISTANT_MUSIC), {
      email: `${ASSISTANT_MUSIC}@example.ch`,
      displayName: 'Assistenz (Musik)',
      role: 'assistant',
      active: true,
      assistantAreas: ['music'],
    })
    await setDoc(doc(db, 'users', ASSISTANT_NONE), {
      email: `${ASSISTANT_NONE}@example.ch`,
      displayName: 'Assistenz (ohne Bereich)',
      role: 'assistant',
      active: true,
      assistantAreas: [],
    })

    /*
     * Und zwei Konten für die zweite Frage: nicht «welcher Bereich?»,
     * sondern «und wie viel darin?». Das eine sieht alles und ändert
     * nichts, das andere arbeitet an der Musik und liest bei den
     * Ansprachen bloss mit. Die drei Konten oben tragen bewusst **kein**
     * Feld `assistantWrite` – sie sind zugleich die Probe darauf, dass der
     * Altbestand weiterhin arbeiten darf.
     */
    await setDoc(doc(db, 'users', ASSISTANT_READER), {
      email: `${ASSISTANT_READER}@example.ch`,
      displayName: 'Assistenz (nur lesend)',
      role: 'assistant',
      active: true,
      assistantAreas: ['talks', 'music', 'prayers'],
      assistantWrite: [],
    })
    await setDoc(doc(db, 'users', ASSISTANT_MIXED), {
      email: `${ASSISTANT_MIXED}@example.ch`,
      displayName: 'Assistenz (Musik schreibend, Ansprachen lesend)',
      role: 'assistant',
      active: true,
      assistantAreas: ['talks', 'music'],
      assistantWrite: ['music'],
    })

    // Ein AP mit dem Impuls-Schalter – das Konto, für das der Bereich da ist.
    await setDoc(doc(db, 'users', IMPULSE_AP), {
      email: `${IMPULSE_AP}@example.ch`,
      displayName: 'AP mit Impuls',
      role: 'ap_viewer',
      active: true,
      impulse: true,
    })

    // Die Rolle «Nur Anti Doom»: ohne Schalter – den Bereich bringt die Rolle mit.
    await setDoc(doc(db, 'users', IMPULSE_ONLY), {
      email: `${IMPULSE_ONLY}@example.ch`,
      displayName: 'Nur Anti Doom',
      role: 'impulse_only',
      active: true,
    })
    await setDoc(doc(db, 'users', IMPULSE_ONLY_INACTIVE), {
      email: `${IMPULSE_ONLY_INACTIVE}@example.ch`,
      displayName: 'Nur Anti Doom (deaktiviert)',
      role: 'impulse_only',
      active: false,
    })

    // Inhalte des Bereichs «Impuls»: eine bereite Woche und ein Entwurf.
    await setDoc(doc(db, 'impulseItems', 'impuls-woche'), {
      week: '2026-W33',
      kind: 'impuls',
      status: 'ready',
      title: 'Kraft aus den Schriften',
      body: '',
      source: { label: '1 Nephi 3:7', url: '' },
    })
    await setDoc(doc(db, 'impulseItems', 'frage-1'), {
      week: '2026-W33',
      kind: 'quiz',
      status: 'ready',
      title: 'In welchem Buch stehen die 2000 jungen Krieger?',
      quiz: {
        form: 'choice',
        options: ['1 Nephi', 'Alma', 'Ether'],
        answerIndex: 1,
        answerText: '',
        explanation: 'Alma 53 und 56.',
      },
      source: { label: 'Alma 53', url: '' },
    })
    await setDoc(doc(db, 'impulseItems', 'impuls-entwurf'), {
      week: null,
      kind: 'quiz',
      status: 'draft',
      title: 'Noch eine Idee',
    })

    const baseItem = {
      meetingId: null,
      kind: 'traktandum',
      status: 'pending',
      order: 100,
      assignees: [],
      memberRefs: [],
      deferCount: 0,
      history: [],
    }

    await setDoc(doc(db, 'agendaItems', 'offen'), {
      ...baseItem,
      title: 'Jugendlager Budget',
    })
    await setDoc(doc(db, 'agendaItems', 'seelsorge'), {
      ...baseItem,
      kind: 'pendenz',
      title: 'Seelsorgerisches Anliegen',
    })

    await setDoc(doc(db, 'members', 'mitglied-1'), {
      firstName: 'Peter',
      lastName: 'Meier',
      status: 'active',
    })

    await setDoc(doc(db, 'sacramentMeetings', '2026-08-09'), {
      kind: 'regular',
      announcements: [],
      business: [],
      musicalNumbers: [],
      hymns: {},
      programOrder: [],
    })
    await setDoc(doc(db, 'prayers', '2026-08-09_opening'), {
      slot: 'opening',
      memberId: 'mitglied-1',
      memberName: 'Peter Meier',
    })
    await setDoc(doc(db, 'hymns', '2'), { number: 2, title: 'Der Geist aus den Höhen' })

    await setDoc(doc(db, 'notes', 'notiz-1'), {
      title: 'Gemeindeausflug',
      body: 'Termin mit der JD absprechen.',
    })

    await setDoc(doc(db, 'announcementSeries', 'serie-1'), {
      text: 'Tempeltag der Gemeinde',
      rhythm: 'monthly',
      weeks: [3],
      startDate: '2026-01-01',
      endDate: null,
      skipDates: [],
      source: 'manual',
    })

    await setDoc(doc(db, 'monthlyDuties', 'monatspendenz-1'), {
      title: 'Ansprachen für den Monat anfragen',
      description: '',
      startMonth: '2026-01',
      endMonth: null,
    })

    await setDoc(doc(db, 'cleaningWeeks', '2026-06-29'), {
      startDate: '2026-06-29',
      endDate: '2026-07-04',
      group: 'Gruppe 2',
      team: 'Muster Hans & Anna',
      note: '',
    })

    await setDoc(doc(db, 'cleaningGroups', '2'), {
      number: 2,
      entries: [{ id: 'e1', label: 'Muster Hans & Anna', memberIds: ['mitglied-1'] }],
    })

    await setDoc(doc(db, 'apActivities', 'aktivitaet-1'), {
      date: '2026-01-07',
      endDate: null,
      kind: 'activity',
      title: 'Bouldern',
      location: 'Gemeindehaus',
      leader: 'Carden',
      bishopric: '',
      advisor: '',
      note: '',
    })
    await setDoc(doc(db, 'apMonths', '2026-01'), {
      month: '2026-01',
      leadership: 'Leitung Lehrer',
    })

    await setDoc(doc(db, 'calendarFeeds', 'abo-berater'), {
      token: 'geheimes-token',
      label: 'Berater',
      kinds: [],
      active: true,
    })

    await setDoc(doc(db, 'settings', 'app'), { wardName: 'Burgdorf' })

    // Zugriffsprotokoll: ein Besuch und eine Änderung des Sekretärs.
    await setDoc(doc(db, 'accessLog', 'besuch-sekretaer'), {
      kind: 'session',
      uid: SECRETARY,
      email: `${SECRETARY}@example.ch`,
      displayName: 'Sekretär',
      at: new Date('2026-08-11T19:00:00Z'),
      endedAt: new Date('2026-08-11T19:30:00Z'),
      views: 3,
    })
    await setDoc(doc(db, 'accessLog', 'aenderung-sekretaer'), {
      kind: 'change',
      uid: SECRETARY,
      email: `${SECRETARY}@example.ch`,
      displayName: 'Sekretär',
      at: new Date('2026-08-11T19:05:00Z'),
      collectionId: 'agendaItems',
      op: 'update',
      label: 'Jugendlager Budget',
      fields: ['Titel'],
      count: 1,
    })
  })
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'bss-rules-test',
    firestore: {
      rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  })
  await testEnv.clearFirestore()
  await seed()
})

after(async () => {
  await testEnv?.cleanup()
})

// Der Bischof ist zugleich das Administrator-Konto: Sein Token trägt die
// Admin-E-Mail. Nur sie zählt für die Benutzerverwaltung – nicht die Rolle.
const asBishop = () => testEnv.authenticatedContext(BISHOP, { email: ADMIN_EMAIL }).firestore()
const asCounselor1 = () => testEnv.authenticatedContext(COUNSELOR1).firestore()
const asCounselor2 = () => testEnv.authenticatedContext(COUNSELOR2).firestore()
const asLegacyCounselor = () => testEnv.authenticatedContext(LEGACY_COUNSELOR).firestore()
const asSecretary = () => testEnv.authenticatedContext(SECRETARY).firestore()
const asApEditor = () => testEnv.authenticatedContext(AP_EDITOR).firestore()
const asApViewer = () => testEnv.authenticatedContext(AP_VIEWER).firestore()
const asImpulseAp = () => testEnv.authenticatedContext(IMPULSE_AP).firestore()
const asImpulseOnly = () => testEnv.authenticatedContext(IMPULSE_ONLY).firestore()
const asImpulseOnlyInactive = () => testEnv.authenticatedContext(IMPULSE_ONLY_INACTIVE).firestore()
const asAssistant = () => testEnv.authenticatedContext(ASSISTANT_ALL).firestore()
const asMusicAssistant = () => testEnv.authenticatedContext(ASSISTANT_MUSIC).firestore()
const asAssistantWithoutArea = () => testEnv.authenticatedContext(ASSISTANT_NONE).firestore()
const asReadingAssistant = () => testEnv.authenticatedContext(ASSISTANT_READER).firestore()
const asMixedAssistant = () => testEnv.authenticatedContext(ASSISTANT_MIXED).firestore()
const asPending = () => testEnv.authenticatedContext(PENDING).firestore()
const asAnonymous = () => testEnv.unauthenticatedContext().firestore()

/* ------------------------------------------------------------------ */

describe('Grundlegender Zugang', () => {
  it('weist nicht angemeldete Zugriffe ab', async () => {
    await assertFails(getDocs(collection(asAnonymous(), 'members')))
    await assertFails(getDocs(collection(asAnonymous(), 'agendaItems')))
    await assertFails(getDocs(collection(asAnonymous(), 'sacramentMeetings')))
  })

  it('gibt einem Konto mit der Rolle «pending» keine Daten', async () => {
    await assertFails(getDocs(collection(asPending(), 'members')))
    await assertFails(getDoc(doc(asPending(), 'agendaItems', 'offen')))
    await assertFails(getDoc(doc(asPending(), 'sacramentMeetings', '2026-08-09')))
    await assertFails(getDocs(collection(asPending(), 'prayers')))
    await assertFails(getDocs(collection(asPending(), 'hymns')))
  })

  it('lässt ein wartendes Konto trotzdem sein eigenes Profil lesen', async () => {
    // Nötig, damit die App überhaupt merken kann, dass sie warten muss.
    await assertSucceeds(getDoc(doc(asPending(), 'users', PENDING)))
  })

  it('lässt jede freigeschaltete Rolle Mitglieder lesen', async () => {
    for (const as of [asBishop, asCounselor1, asCounselor2, asLegacyCounselor, asSecretary]) {
      await assertSucceeds(getDocs(collection(as(), 'members')))
    }
  })
})

describe('Alle Rollen sehen denselben Bestand', () => {
  it('lässt auch Sekretäre seelsorgerische Traktanden lesen', async () => {
    await assertSucceeds(getDoc(doc(asSecretary(), 'agendaItems', 'seelsorge')))
    await assertSucceeds(getDoc(doc(asCounselor2(), 'agendaItems', 'seelsorge')))
  })

  it('lässt ungefilterte Abfragen für jede Rolle zu', async () => {
    for (const as of [asBishop, asCounselor1, asSecretary]) {
      const snapshot = await assertSucceeds(
        getDocs(query(collection(as(), 'agendaItems'), where('status', 'in', OPEN))),
      )
      if (snapshot.size !== 2) {
        throw new Error(`Erwartet: 2 Traktanden. Erhalten: ${snapshot.size}`)
      }
    }
  })

  it('lässt Sekretäre Traktanden anlegen und bearbeiten', async () => {
    await assertSucceeds(
      setDoc(doc(asSecretary(), 'agendaItems', 'neu'), {
        title: 'Neuer Eintrag',
        kind: 'traktandum',
        status: 'new',
        meetingId: null,
        order: 1,
      }),
    )
    await assertSucceeds(
      updateDoc(doc(asSecretary(), 'agendaItems', 'offen'), { title: 'Budget angepasst' }),
    )
  })

  it('lässt jede Rolle Einstellungen ändern', async () => {
    await assertSucceeds(setDoc(doc(asSecretary(), 'settings', 'app'), { wardName: 'Gemeinde' }))
    await assertSucceeds(setDoc(doc(asBishop(), 'settings', 'app'), { wardName: 'Gemeinde' }))
  })

  it('verwehrt wartenden Konten das Schreiben', async () => {
    await assertFails(setDoc(doc(asPending(), 'settings', 'app'), { wardName: 'Test' }))
    await assertFails(updateDoc(doc(asPending(), 'members', 'mitglied-1'), { city: 'Bern' }))
  })

  it('lässt jede Rolle Notizen lesen und schreiben – und wartende Konten nicht', async () => {
    // Notizen gehören der ganzen Bischofschaft; es gibt keine private Notiz.
    await assertSucceeds(getDoc(doc(asSecretary(), 'notes', 'notiz-1')))
    await assertSucceeds(updateDoc(doc(asCounselor2(), 'notes', 'notiz-1'), { body: 'Erledigt.' }))
    await assertFails(getDocs(collection(asPending(), 'notes')))
    await assertFails(setDoc(doc(asPending(), 'notes', 'notiz-2'), { title: 'Versuch', body: '' }))
    await assertFails(getDocs(collection(asAnonymous(), 'notes')))
  })

  it('lässt jede Rolle wiederkehrende Bekanntmachungen führen – und wartende Konten nicht', async () => {
    // Eine Serie gilt für viele Sonntage zugleich; sie gehört wie die
    // Programme selbst der ganzen Bischofschaft.
    await assertSucceeds(getDoc(doc(asSecretary(), 'announcementSeries', 'serie-1')))
    await assertSucceeds(
      updateDoc(doc(asCounselor2(), 'announcementSeries', 'serie-1'), {
        skipDates: ['2026-08-16'],
      }),
    )
    await assertFails(getDocs(collection(asPending(), 'announcementSeries')))
    await assertFails(setDoc(doc(asPending(), 'announcementSeries', 'serie-2'), { text: 'x' }))
    await assertFails(getDocs(collection(asAnonymous(), 'announcementSeries')))
  })

  it('lässt jede Rolle die Monatspendenzen führen – und wartende Konten nicht', async () => {
    // Die Vorlage gilt für jeden Monat und für jede Person, die einen
    // führt; sie gehört wie die Pendenzen selbst der ganzen Bischofschaft.
    await assertSucceeds(getDoc(doc(asSecretary(), 'monthlyDuties', 'monatspendenz-1')))
    await assertSucceeds(
      updateDoc(doc(asCounselor2(), 'monthlyDuties', 'monatspendenz-1'), { endMonth: '2026-09' }),
    )
    await assertFails(getDocs(collection(asPending(), 'monthlyDuties')))
    await assertFails(setDoc(doc(asPending(), 'monthlyDuties', 'versuch'), { title: 'x' }))
    await assertFails(getDocs(collection(asAnonymous(), 'monthlyDuties')))
  })

  it('lässt jede Rolle den Putzplan führen – wartende Konten nur lesen', async () => {
    await assertSucceeds(getDoc(doc(asSecretary(), 'cleaningWeeks', '2026-06-29')))
    await assertSucceeds(
      updateDoc(doc(asBishop(), 'cleaningWeeks', '2026-06-29'), { note: 'Generalkonf.' }),
    )
    // Lesen darf ihn jeder (siehe «Der Putzplan steht offen») – ändern nicht.
    await assertSucceeds(getDocs(collection(asPending(), 'cleaningWeeks')))
    await assertFails(setDoc(doc(asPending(), 'cleaningWeeks', '2026-07-06'), { team: 'Versuch' }))
  })

  it('lässt Sekretäre Mitglieder bearbeiten und löschen', async () => {
    await assertSucceeds(updateDoc(doc(asSecretary(), 'members', 'mitglied-1'), { city: 'Bern' }))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'members', 'mitglied-weg'), { lastName: 'Test' })
    })
    await assertSucceeds(deleteDoc(doc(asSecretary(), 'members', 'mitglied-weg')))
  })
})

describe('Abendmahlsversammlung', () => {
  it('lässt jede freigeschaltete Rolle das Programm lesen und schreiben', async () => {
    await assertSucceeds(getDoc(doc(asSecretary(), 'sacramentMeetings', '2026-08-09')))
    await assertSucceeds(
      setDoc(
        doc(asCounselor1(), 'sacramentMeetings', '2026-08-16'),
        { kind: 'fast_testimony' },
        { merge: true },
      ),
    )
  })

  it('lässt Gebete und Lieder pflegen', async () => {
    await assertSucceeds(
      setDoc(
        doc(asSecretary(), 'prayers', '2026-08-09_closing'),
        { slot: 'closing', memberId: 'mitglied-1', memberName: 'Peter Meier' },
        { merge: true },
      ),
    )
    await assertSucceeds(
      setDoc(doc(asSecretary(), 'hymns', '3'), { number: 3, title: 'Kommt, Heilige' }),
    )
    await assertFails(setDoc(doc(asPending(), 'hymns', '4'), { number: 4, title: 'Versuch' }))
  })
})

describe('Assistenz der Abendmahlsversammlung', () => {
  it('lässt sie lesen, was alle drei Bereiche brauchen', async () => {
    for (const as of [asAssistant, asMusicAssistant]) {
      await assertSucceeds(getDoc(doc(as(), 'sacramentMeetings', '2026-08-09')))
      await assertSucceeds(getDocs(collection(as(), 'members')))
      await assertSucceeds(getDocs(collection(as(), 'hymns')))
      await assertSucceeds(getDocs(collection(as(), 'users')))
      await assertSucceeds(getDoc(doc(as(), 'settings', 'app')))
    }
  })

  it('hält sie aus allem heraus, was nicht der Sonntag ist', async () => {
    for (const as of [asAssistant, asMusicAssistant]) {
      await assertFails(getDocs(collection(as(), 'agendaItems')))
      await assertFails(getDocs(collection(as(), 'meetings')))
      await assertFails(getDocs(collection(as(), 'notes')))
      await assertFails(getDocs(collection(as(), 'callings')))
      await assertFails(getDocs(collection(as(), 'monthlyDuties')))
      await assertFails(getDocs(collection(as(), 'announcementSeries')))
      // `apActivities` und `cleaningWeeks` stehen hier bewusst nicht mehr:
      // Beide Pläne sind öffentlich (siehe «Der Plan steht offen» und «Der
      // Putzplan steht offen»), und was die ganze Welt lesen darf, ist der
      // Assistenz nicht vorzuenthalten.
      await assertFails(getDocs(collection(as(), 'impulseItems')))
      await assertFails(getDocs(collection(as(), 'accessLog')))
    }
  })

  it('gibt einem Konto ohne einen einzigen Bereich gar nichts', async () => {
    await assertFails(getDoc(doc(asAssistantWithoutArea(), 'sacramentMeetings', '2026-08-09')))
    await assertFails(getDocs(collection(asAssistantWithoutArea(), 'members')))
    await assertFails(getDocs(collection(asAssistantWithoutArea(), 'talks')))
    await assertFails(getDocs(collection(asAssistantWithoutArea(), 'prayers')))
    // Das eigene Profil bleibt lesbar – sonst wüsste die App nicht, warum.
    await assertSucceeds(getDoc(doc(asAssistantWithoutArea(), 'users', ASSISTANT_NONE)))
  })

  it('öffnet Ansprachen und Gebete nur mit dem passenden Haken', async () => {
    await assertSucceeds(getDocs(collection(asAssistant(), 'talks')))
    await assertSucceeds(getDocs(collection(asAssistant(), 'prayers')))

    await assertFails(getDocs(collection(asMusicAssistant(), 'talks')))
    await assertFails(getDocs(collection(asMusicAssistant(), 'prayers')))
  })

  it('lässt die Musik-Assistenz Lieder setzen – und sonst nichts am Sonntag', async () => {
    await assertSucceeds(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { hymns: { opening: { number: 2, title: 'Der Geist aus den Höhen' } }, musicalNumbers: [] },
        { merge: true },
      ),
    )

    // Mehrere Zwischenlieder – und wo sie zwischen den Ansprachen stehen.
    // Das alte, einzelne Zwischenlied fällt dabei aus den Liedern heraus.
    await assertSucceeds(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        {
          hymns: { opening: { number: 2, title: 'Der Geist aus den Höhen' } },
          intermediateHymns: [
            { id: 'intermediate', number: 100, code: '100', title: 'Lied' },
            { id: 'z2', number: 85, code: '85', title: 'Ein anderes Lied' },
          ],
          musicalNumbers: [],
        },
        { merge: true },
      ),
    )
    await assertSucceeds(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { programOrder: ['slot:1', 'hymn:intermediate', 'slot:2', 'hymn:z2', 'slot:3'] },
        { merge: true },
      ),
    )

    // Organist und Dirigent gehören zur Musik: Beide tragen die Lieder, und
    // wer die Lieder aussucht, teilt sie ein – als Mitglied oder als
    // blosser Name.
    await assertSucceeds(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { organistId: 'mitglied-1', organistName: 'Muster, Max' },
        { merge: true },
      ),
    )
    await assertSucceeds(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { choristerId: null, choristerName: 'Besuch aus Thun' },
        { merge: true },
      ),
    )
    await assertSucceeds(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { organistId: null, organistName: null, choristerId: 'mitglied-1', choristerName: 'Muster, Max' },
        { merge: true },
      ),
    )

    // `conductingId` sieht aus wie der Dirigent, ist aber die Leitung der
    // Versammlung – die bleibt dem Vollzugriff vorbehalten.
    await assertFails(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { conductingId: BISHOP },
        { merge: true },
      ),
    )

    // Die Bekanntmachungen und die Angelegenheiten stehen im selben
    // Dokument – anfassen darf sie die Assistenz trotzdem nicht.
    await assertFails(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { announcements: [{ id: 'a1', text: 'Eingeschmuggelt' }] },
        { merge: true },
      ),
    )
    await assertFails(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { business: [{ id: 'b1', kind: 'calling' }] },
        { merge: true },
      ),
    )
    // Auch nicht versteckt neben einer erlaubten Änderung.
    await assertFails(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { hymns: {}, notes: 'heimlich' },
        { merge: true },
      ),
    )
    // Die Reihenfolge darf sie legen, die Zahl der Ansprachen nicht.
    await assertFails(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { programOrder: ['hymn:z2'], talkSlots: 5 },
        { merge: true },
      ),
    )
    await assertFails(deleteDoc(doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09')))
  })

  it('lässt die Ansprachen-Assistenz die Programmangaben setzen', async () => {
    await assertSucceeds(
      setDoc(
        doc(asAssistant(), 'sacramentMeetings', '2026-08-09'),
        { talkSlots: 4, kind: 'regular', responsibleId: BISHOP },
        { merge: true },
      ),
    )
    // Die Lieder gehören zur Musik – die hat dieses Konto zwar auch, die
    // Musik-Assistenz darf umgekehrt aber keine Programmangaben setzen.
    await assertFails(
      setDoc(
        doc(asMusicAssistant(), 'sacramentMeetings', '2026-08-09'),
        { talkSlots: 5 },
        { merge: true },
      ),
    )
  })

  it('lässt sie am Mitglied nur nachführen, was aus ihrer Arbeit entsteht', async () => {
    await assertSucceeds(
      updateDoc(doc(asAssistant(), 'members', 'mitglied-1'), {
        availableForTalks: false,
        talkHoldUntil: null,
      }),
    )
    await assertSucceeds(
      updateDoc(doc(asAssistant(), 'members', 'mitglied-1'), { availableForPrayers: false }),
    )

    // Stammdaten sind tabu – und ein Mitglied anlegen oder löschen auch.
    await assertFails(updateDoc(doc(asAssistant(), 'members', 'mitglied-1'), { lastName: 'Neu' }))
    await assertFails(
      updateDoc(doc(asAssistant(), 'members', 'mitglied-1'), {
        availableForTalks: true,
        notes: 'heimlich',
      }),
    )
    await assertFails(deleteDoc(doc(asAssistant(), 'members', 'mitglied-1')))

    // Ohne den Haken «Ansprachen» geht auch das Nachführen nicht.
    await assertFails(
      updateDoc(doc(asMusicAssistant(), 'members', 'mitglied-1'), { availableForTalks: true }),
    )
  })

  it('lässt sie das Monatsthema lesen, aber nicht setzen', async () => {
    await assertSucceeds(getDoc(doc(asAssistant(), 'settings', 'app')))
    await assertFails(
      setDoc(
        doc(asAssistant(), 'settings', 'app'),
        { sacramentThemes: { '2026-09': 'Selbst gesetzt' } },
        { merge: true },
      ),
    )
    await assertSucceeds(
      setDoc(
        doc(asBishop(), 'settings', 'app'),
        { sacramentThemes: { '2026-09': 'Glaube an Jesus Christus' } },
        { merge: true },
      ),
    )
  })

  it('hindert sie daran, sich selbst Bereiche zu geben', async () => {
    await assertFails(
      updateDoc(doc(asMusicAssistant(), 'users', ASSISTANT_MUSIC), {
        assistantAreas: ['talks', 'music', 'prayers'],
      }),
    )
    // Auch nicht versteckt neben einer erlaubten Änderung.
    await assertFails(
      updateDoc(doc(asMusicAssistant(), 'users', ASSISTANT_MUSIC), {
        displayName: 'Neuer Name',
        assistantAreas: ['talks'],
      }),
    )
    // Und den eigenen Namen darf sie weiterhin ändern.
    await assertSucceeds(
      updateDoc(doc(asMusicAssistant(), 'users', ASSISTANT_MUSIC), { displayName: 'Neuer Name' }),
    )
  })

  it('lässt allein den Administrator die Bereiche setzen', async () => {
    await assertFails(
      updateDoc(doc(asSecretary(), 'users', ASSISTANT_MUSIC), { assistantAreas: ['talks'] }),
    )
    await assertSucceeds(
      updateDoc(doc(asBishop(), 'users', ASSISTANT_MUSIC), { assistantAreas: ['music'] }),
    )
  })
})

describe('Assistenz: lesen oder auch schreiben', () => {
  it('lässt die nur lesende Assistenz alles sehen', async () => {
    await assertSucceeds(getDoc(doc(asReadingAssistant(), 'sacramentMeetings', '2026-08-09')))
    await assertSucceeds(getDocs(collection(asReadingAssistant(), 'talks')))
    await assertSucceeds(getDocs(collection(asReadingAssistant(), 'prayers')))
    await assertSucceeds(getDocs(collection(asReadingAssistant(), 'members')))
    await assertSucceeds(getDocs(collection(asReadingAssistant(), 'hymns')))
  })

  it('hält sie von jeder Änderung ab – in allen drei Bereichen', async () => {
    /*
     * Die Werte weichen bewusst von dem ab, was schon dasteht: Ein
     * Schreibvorgang, der nichts ändert, fasst kein einziges Feld an – die
     * Regeln lassen ihn deshalb durch, ohne dass daraus etwas folgt.
     * Geprüft werden soll hier aber die verweigerte Änderung.
     */
    await assertFails(
      setDoc(
        doc(asReadingAssistant(), 'sacramentMeetings', '2026-08-09'),
        { hymns: { opening: { number: 19, title: 'Wir danken dir, Herr, für Propheten' } } },
        { merge: true },
      ),
    )
    await assertFails(
      setDoc(
        doc(asReadingAssistant(), 'sacramentMeetings', '2026-08-09'),
        { talkSlots: 6 },
        { merge: true },
      ),
    )
    await assertFails(
      setDoc(doc(asReadingAssistant(), 'talks', 'ansprache-neu'), {
        date: '2026-08-09',
        slot: 1,
        memberId: 'mitglied-1',
        status: 'asked',
      }),
    )
    await assertFails(
      setDoc(doc(asReadingAssistant(), 'prayers', 'gebet-neu'), {
        date: '2026-08-09',
        slot: 'opening',
        memberId: 'mitglied-1',
      }),
    )
    await assertFails(
      updateDoc(doc(asReadingAssistant(), 'members', 'mitglied-1'), { availableForTalks: true }),
    )
  })

  it('trennt die Sparten: Musik bearbeiten, Ansprachen bloss mitlesen', async () => {
    await assertSucceeds(
      setDoc(
        doc(asMixedAssistant(), 'sacramentMeetings', '2026-08-09'),
        { hymns: { closing: { number: 100, title: 'Ich weiss, mein Gott lebt' } } },
        { merge: true },
      ),
    )

    // Sehen darf sie die Ansprachen – ändern nicht.
    await assertSucceeds(getDocs(collection(asMixedAssistant(), 'talks')))
    await assertFails(
      setDoc(
        doc(asMixedAssistant(), 'sacramentMeetings', '2026-08-09'),
        { talkSlots: 7 },
        { merge: true },
      ),
    )
    await assertFails(
      updateDoc(doc(asMixedAssistant(), 'members', 'mitglied-1'), { availableForTalks: true }),
    )
  })

  it('lässt «Merken» fehlende Lieder ergänzen – aber keine überschreiben', async () => {
    // So, wie `saveHymn` schreibt: mit `merge`, die ID aus `hymnDocId`.
    const remember = (as, id, data) =>
      setDoc(doc(as(), 'hymns', id), { ...data, updatedAt: serverTimestamp() }, { merge: true })
    const song = { number: 1203, code: '1203', book: 'home_church', title: 'Wen wiegt Maria?' }

    // Wer die Musik schreibt, ergänzt eine fehlende Nummer …
    await assertSucceeds(remember(asMixedAssistant, '1203', song))
    await assertSucceeds(
      remember(asAssistant, 'pv-18a', {
        number: 18,
        code: 'PV 18a',
        book: 'children',
        title: 'Dankkanon',
      }),
    )

    // … überschreibt aber weder einen Titel noch löscht sie ein Lied.
    await assertFails(remember(asMixedAssistant, '1203', { ...song, title: 'Anders' }))
    await assertFails(
      remember(asMixedAssistant, '2', { number: 2, code: '2', book: 'hymns', title: 'X' }),
    )
    await assertFails(deleteDoc(doc(asMixedAssistant(), 'hymns', '1203')))

    // Nur die Felder, die `saveHymn` schreibt, und eine ID in der Form des Codes.
    await assertFails(
      remember(asMixedAssistant, '1204', { ...song, number: 1204, code: '1204', extra: 1 }),
    )
    await assertFails(
      remember(asMixedAssistant, '1205', { ...song, number: 1205, code: '1205', title: '' }),
    )
    await assertFails(remember(asMixedAssistant, 'irgendwas', { ...song, code: 'irgendwas' }))

    // Wer die Musik nur liest, ergänzt auch nichts.
    await assertFails(remember(asReadingAssistant, '1206', { ...song, number: 1206, code: '1206' }))
    await assertFails(remember(asPending, '1207', { ...song, number: 1207, code: '1207' }))

    // Der Vollzugriff pflegt die Liste wie bisher – auch Korrekturen.
    await assertSucceeds(
      remember(asSecretary, '1203', { ...song, title: 'Wen wiegt Maria sanft im Arm?' }),
    )
  })

  it('hindert sie daran, sich das Schreibrecht selbst zu geben', async () => {
    await assertFails(
      updateDoc(doc(asReadingAssistant(), 'users', ASSISTANT_READER), {
        assistantWrite: ['talks', 'music', 'prayers'],
      }),
    )
    // Auch nicht versteckt neben einer erlaubten Änderung.
    await assertFails(
      updateDoc(doc(asReadingAssistant(), 'users', ASSISTANT_READER), {
        displayName: 'Neuer Name',
        assistantWrite: ['music'],
      }),
    )
    await assertFails(
      updateDoc(doc(asSecretary(), 'users', ASSISTANT_READER), { assistantWrite: ['music'] }),
    )
    await assertSucceeds(
      updateDoc(doc(asBishop(), 'users', ASSISTANT_READER), { assistantWrite: [] }),
    )
  })
})

describe('Rollen und Rechteausweitung', () => {
  it('hindert ein wartendes Konto daran, sich selbst freizuschalten', async () => {
    await assertFails(updateDoc(doc(asPending(), 'users', PENDING), { role: 'bishop' }))
    await assertFails(
      updateDoc(doc(asPending(), 'users', PENDING), { active: true, role: 'secretary' }),
    )
  })

  it('lässt ein wartendes Konto den eigenen Namen ändern', async () => {
    await assertSucceeds(
      updateDoc(doc(asPending(), 'users', PENDING), { displayName: 'Wartend B' }),
    )
  })

  it('lässt nur den Administrator Rollen ändern – auch die eigene nicht', async () => {
    // Benutzerverwaltung ist dem Administrator-Konto vorbehalten. Ein
    // freigeschaltetes Konto kann weder die eigene noch eine fremde Rolle
    // setzen – sonst genügte ein kompromittiertes Konto, um alle zu übernehmen.
    await assertFails(updateDoc(doc(asSecretary(), 'users', SECRETARY), { role: 'counselor2' }))
    await assertFails(updateDoc(doc(asSecretary(), 'users', PENDING), { role: 'secretary' }))
    await assertFails(updateDoc(doc(asCounselor1(), 'users', BISHOP), { active: false }))
  })

  /*
   * Die Bischofschaft – Bischof und Ratgeber – verwaltet die Zugänge ohne
   * Vollzugriff: freischalten, zwischen Assistenz, AP-Kalender und «Nur Anti
   * Doom» wechseln, Bereiche und «Anti Doom» zulassen. Was Vollzugriff hat
   * oder bekommen soll, bleibt dem Administrator-Konto.
   */
  it('lässt die Bischofschaft Zugänge ohne Vollzugriff vergeben und ändern', async () => {
    await assertSucceeds(updateDoc(doc(asCounselor1(), 'users', PENDING), { role: 'ap_viewer' }))
    await assertSucceeds(
      updateDoc(doc(asCounselor2(), 'users', PENDING), {
        role: 'ap_editor',
        impulse: true,
        impulseEditor: false,
      }),
    )
    await assertSucceeds(
      updateDoc(doc(asLegacyCounselor(), 'users', PENDING), {
        role: 'assistant',
        assistantAreas: ['music'],
        assistantWrite: ['music'],
      }),
    )
    await assertSucceeds(updateDoc(doc(asCounselor1(), 'users', AP_VIEWER), { role: 'ap_editor' }))
    await assertSucceeds(updateDoc(doc(asCounselor1(), 'users', AP_VIEWER), { role: 'pending' }))

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      for (const [uid, role, displayName] of [
        [PENDING, 'pending', 'Wartend'],
        [AP_VIEWER, 'ap_viewer', 'Berater (lesend)'],
      ]) {
        await setDoc(doc(db, 'users', uid), {
          email: `${uid}@example.ch`,
          displayName,
          role,
          active: true,
        })
      }
    })
  })

  it('lässt der Bischofschaft den Vollzugriff verschlossen', async () => {
    // Niemand bekommt von ihr Vollzugriff …
    await assertFails(updateDoc(doc(asCounselor1(), 'users', PENDING), { role: 'secretary' }))
    await assertFails(updateDoc(doc(asCounselor2(), 'users', AP_VIEWER), { role: 'bishop' }))
    // … und kein Konto mit Vollzugriff wird angefasst – weder die Rolle
    // noch «Anti Doom», auch das eigene nicht.
    await assertFails(updateDoc(doc(asCounselor1(), 'users', SECRETARY), { role: 'ap_viewer' }))
    await assertFails(updateDoc(doc(asCounselor1(), 'users', SECRETARY), { impulse: true }))
    await assertFails(updateDoc(doc(asCounselor1(), 'users', COUNSELOR1), { role: 'counselor2' }))
    // Aktivstatus, Name und Löschen bleiben dem Administrator-Konto.
    await assertFails(updateDoc(doc(asCounselor1(), 'users', AP_VIEWER), { active: false }))
    await assertFails(
      updateDoc(doc(asCounselor1(), 'users', AP_VIEWER), { displayName: 'Umbenannt' }),
    )
    await assertFails(deleteDoc(doc(asCounselor1(), 'users', AP_VIEWER)))
    // Sekretäre und AP-Zugänge verwalten niemanden.
    await assertFails(updateDoc(doc(asSecretary(), 'users', AP_VIEWER), { role: 'ap_editor' }))
    await assertFails(updateDoc(doc(asSecretary(), 'users', PENDING), { role: 'ap_viewer' }))
    await assertFails(updateDoc(doc(asApEditor(), 'users', AP_VIEWER), { role: 'ap_editor' }))

    // Das Administrator-Konto bleibt unberührt – auch wenn es einmal eine
    // Rolle ohne Vollzugriff trüge.
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'uid-admin-zweitkonto'), {
        email: ADMIN_EMAIL.toUpperCase(),
        displayName: 'Admin',
        role: 'ap_viewer',
        active: true,
      })
    })
    await assertFails(
      updateDoc(doc(asCounselor1(), 'users', 'uid-admin-zweitkonto'), { role: 'pending' }),
    )
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await deleteDoc(doc(context.firestore(), 'users', 'uid-admin-zweitkonto'))
    })
  })

  it('lässt den Administrator freischalten, Rollen ändern und deaktivieren', async () => {
    await assertSucceeds(updateDoc(doc(asBishop(), 'users', PENDING), { role: 'secretary' }))
    await assertSucceeds(updateDoc(doc(asBishop(), 'users', SECRETARY), { active: false }))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'users', PENDING), { role: 'pending' })
      await updateDoc(doc(context.firestore(), 'users', SECRETARY), { active: true })
    })
  })

  it('lässt nur den Administrator Profile löschen', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'uid-weg'), {
        email: 'weg@example.ch',
        displayName: 'Weg',
        role: 'pending',
        active: true,
      })
    })
    await assertFails(deleteDoc(doc(asSecretary(), 'users', 'uid-weg')))
    await assertFails(deleteDoc(doc(asPending(), 'users', PENDING)))
    await assertSucceeds(deleteDoc(doc(asBishop(), 'users', 'uid-weg')))
  })

  it('lässt Freigeschaltete das eigene Profil pflegen, ohne Rolle und Status', async () => {
    // Name, Mitglieder-Verknüpfung und Ansichts-Einstellungen bleiben
    // Selbstbedienung – nur Rolle und Aktivstatus sind tabu.
    await assertSucceeds(
      updateDoc(doc(asSecretary(), 'users', SECRETARY), { displayName: 'Sekretär B' }),
    )
    await assertFails(updateDoc(doc(asSecretary(), 'users', SECRETARY), { active: false }))
  })

  /*
   * Der Standardzugang eines neuen Kontos: AP-Kalender lesen und «Anti
   * Doom» – ohne Freigabe, aber auch nicht mehr. Dazu der Hinweis an die
   * Bischofschaft, der sich beim Anlegen nicht weglassen lässt.
   */
  it('lässt ein neues Konto nur den Standardzugang anlegen', async () => {
    const neu = testEnv.authenticatedContext('uid-neu').firestore()
    // `undefined` heisst: Das Feld fehlt ganz.
    const profile = (patch) => {
      const data = {
        email: 'neu@example.ch',
        displayName: 'Neu',
        active: true,
        role: 'ap_viewer',
        impulse: true,
        newAccount: true,
        ...patch,
      }
      for (const key of Object.keys(data)) if (data[key] === undefined) delete data[key]
      return setDoc(doc(neu, 'users', 'uid-neu'), data)
    }
    // Mehr als der Standardzugang geht nicht …
    await assertFails(profile({ role: 'bishop' }))
    await assertFails(profile({ role: 'ap_editor' }))
    await assertFails(profile({ role: 'impulse_only' }))
    await assertFails(profile({ role: 'assistant' }))
    await assertFails(profile({ impulseEditor: true }))
    await assertFails(profile({ assistantAreas: ['music'] }))
    // … und ohne Hinweis an die Bischofschaft auch nicht.
    await assertFails(profile({ newAccount: false }))
    await assertFails(profile({ newAccount: undefined }))
    await assertFails(profile({ impulse: false }))
    await assertFails(profile({ impulse: undefined }))
    await assertFails(profile({ active: false }))
    await assertSucceeds(profile({}))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await deleteDoc(doc(context.firestore(), 'users', 'uid-neu'))
    })
  })

  it('lässt ältere Fassungen der App ein neues Konto weiterhin als «pending» anlegen', async () => {
    const neu = testEnv.authenticatedContext('uid-neu-alt').firestore()
    const profile = (patch) =>
      setDoc(doc(neu, 'users', 'uid-neu-alt'), {
        email: 'neu-alt@example.ch',
        displayName: 'Neu (alte App)',
        role: 'pending',
        active: true,
        ...patch,
      })
    // Ein wartendes Konto bringt weder den Schalter noch den Hinweis mit.
    await assertFails(profile({ impulse: true }))
    await assertFails(profile({ newAccount: true }))
    await assertSucceeds(profile({}))
  })

  /*
   * Ein Konto, das eine ältere Fassung der App als «pending» angelegt hat,
   * holt sich den Standardzugang nach – solange es so ist, wie die alte
   * Fassung es anlegte (siehe `isLegacyPendingAccount`).
   */
  describe('Standardzugang für Konten älterer Fassungen', () => {
    const uid = 'uid-alt-wartend'
    const as = () => testEnv.authenticatedContext(uid).firestore()
    /**
     * So legt die alte Fassung ein Konto an – `createdAt` gleich `updatedAt`.
     * `undefined` heisst: Das Feld fehlt ganz.
     */
    const seedLegacy = (patch = {}) =>
      testEnv.withSecurityRulesDisabled(async (context) => {
        const data = {
          email: 'alt-wartend@example.ch',
          displayName: 'Alt',
          initials: 'A',
          role: 'pending',
          active: true,
          memberId: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
          ...patch,
        }
        for (const key of Object.keys(data)) if (data[key] === undefined) delete data[key]
        await setDoc(doc(context.firestore(), 'users', uid), data)
      })
    const upgrade = (db, patch = {}) =>
      updateDoc(doc(db, 'users', uid), {
        role: 'ap_viewer',
        impulse: true,
        newAccount: true,
        updatedAt: serverTimestamp(),
        ...patch,
      })
    const cleanup = () =>
      testEnv.withSecurityRulesDisabled(async (context) => {
        await deleteDoc(doc(context.firestore(), 'users', uid))
      })

    it('holt genau den Standardzugang nach – nicht mehr', async () => {
      try {
        await seedLegacy()
        await assertFails(upgrade(as(), { role: 'ap_editor' }))
        await assertFails(upgrade(as(), { role: 'impulse_only' }))
        await assertFails(upgrade(as(), { role: 'bishop' }))
        await assertFails(upgrade(as(), { impulseEditor: true }))
        await assertFails(upgrade(as(), { assistantAreas: ['music'] }))
        await assertFails(upgrade(as(), { newAccount: false }))
        await assertFails(upgrade(as(), { impulse: false }))
        // In derselben Änderung nichts anderes …
        await assertFails(upgrade(as(), { displayName: 'Anders' }))
        await assertFails(upgrade(as(), { active: false }))
        // … und nicht ohne neuen Zeitstempel: Sonst bliebe die Marke stehen.
        await assertFails(
          updateDoc(doc(as(), 'users', uid), {
            role: 'ap_viewer',
            impulse: true,
            newAccount: true,
          }),
        )
        // Ein fremdes Konto hebt niemand auf diesem Weg an.
        await assertFails(upgrade(asSecretary()))
        await assertFails(upgrade(asPending()))

        await assertSucceeds(upgrade(as()))
        const after = (await getDoc(doc(as(), 'users', uid))).data()
        assert.equal(after.role, 'ap_viewer')
        assert.equal(after.impulse, true)
        assert.equal(after.newAccount, true)
        // Danach ist es ein gewöhnliches neues Konto: Mehr gibt es nicht.
        await assertFails(updateDoc(doc(as(), 'users', uid), { role: 'ap_editor' }))
        await assertFails(updateDoc(doc(as(), 'users', uid), { impulseEditor: true }))
        // Und es sieht, was ein neues Konto sieht.
        await assertSucceeds(getDoc(doc(as(), 'impulseItems', 'impuls-woche')))
        await assertFails(getDocs(collection(as(), 'members')))
      } finally {
        await cleanup()
      }
    })

    it('lässt ein bewusst auf «wartet» gesetztes Konto, wo es ist', async () => {
      try {
        // Die Rolle wurde später geändert – `updatedAt` ist neuer.
        await seedLegacy({
          createdAt: Timestamp.fromMillis(1_700_000_000_000),
          updatedAt: Timestamp.fromMillis(1_700_000_500_000),
        })
        await assertFails(upgrade(as()))
        // Ein Konto mit Schalter war schon einmal etwas anderes.
        await seedLegacy({ impulse: false })
        await assertFails(upgrade(as()))
        await seedLegacy({ assistantAreas: [] })
        await assertFails(upgrade(as()))
        await seedLegacy({ newAccount: true })
        await assertFails(upgrade(as()))
        // Deaktiviert bleibt deaktiviert.
        await seedLegacy({ active: false })
        await assertFails(upgrade(as()))
        // Ohne Zeitstempel lässt sich nichts beurteilen.
        await seedLegacy({ createdAt: undefined, updatedAt: undefined })
        await assertFails(upgrade(as()))
        // Wer schon eine Rolle hat, braucht diesen Weg nicht.
        await seedLegacy({ role: 'impulse_only' })
        await assertFails(upgrade(as()))
      } finally {
        await cleanup()
      }
    })

    it('lässt das wartende Konto aus dem Bestand nicht durch (ohne Zeitstempel)', async () => {
      await assertFails(
        updateDoc(doc(asPending(), 'users', PENDING), {
          role: 'ap_viewer',
          impulse: true,
          newAccount: true,
          updatedAt: serverTimestamp(),
        }),
      )
    })
  })

  it('gibt dem Standardzugang den AP-Kalender zum Lesen und «Anti Doom» – sonst nichts', async () => {
    const uid = 'uid-standard'
    const as = () => testEnv.authenticatedContext(uid).firestore()
    await assertSucceeds(
      setDoc(doc(as(), 'users', uid), {
        email: 'standard@example.ch',
        displayName: 'Standard',
        role: 'ap_viewer',
        impulse: true,
        newAccount: true,
        active: true,
        memberId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      }),
    )
    try {
      // Der Kalender und «Anti Doom» stehen offen …
      await assertSucceeds(getDocs(collection(as(), 'apActivities')))
      await assertSucceeds(getDocs(collection(as(), 'calendarFeeds')))
      await assertSucceeds(getDoc(doc(as(), 'impulseItems', 'impuls-woche')))
      await assertSucceeds(getDocs(collection(as(), 'impulseProgress')))
      await assertSucceeds(
        setDoc(doc(as(), 'impulseProgress', uid), {
          uid,
          firstName: 'Standard',
          weeks: { '2026-W42': { goal: true, days: ['2026-10-16'] } },
        }),
      )
      // … geändert wird darin nur das Eigene: kein Kalender, keine Inhalte.
      await assertFails(
        updateDoc(doc(as(), 'apActivities', 'aktivitaet-1'), { title: 'Umbenannt' }),
      )
      await assertFails(
        updateDoc(doc(as(), 'impulseItems', 'impuls-woche'), { title: 'Umbenannt' }),
      )
      // Personendaten bleiben zu.
      for (const name of ['members', 'callings', 'agendaItems', 'meetings', 'talks', 'users']) {
        await assertFails(getDocs(collection(as(), name)))
      }
      await assertFails(getDoc(doc(as(), 'members', 'mitglied-1')))
      // Und der Zugang lässt sich nicht selbst erweitern.
      await assertFails(updateDoc(doc(as(), 'users', uid), { role: 'ap_editor' }))
      await assertFails(updateDoc(doc(as(), 'users', uid), { impulseEditor: true }))
    } finally {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await deleteDoc(doc(context.firestore(), 'impulseProgress', uid))
        await deleteDoc(doc(context.firestore(), 'users', uid))
      })
    }
  })

  /*
   * Der Hinweis auf ein neues Konto ist für die Bischofschaft da: Sie klickt
   * ihn weg, wie sie früher die Freigabe erteilt hat. Die Person selbst
   * kann ihn nicht verschwinden lassen – auch nicht, indem sie das Feld
   * entfernt.
   */
  it('lässt den Hinweis auf ein neues Konto nur die Bischofschaft wegklicken', async () => {
    const uid = 'uid-hinweis'
    const seedNew = () =>
      testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), 'users', uid), {
          email: 'hinweis@example.ch',
          displayName: 'Hinweis',
          role: 'ap_viewer',
          impulse: true,
          newAccount: true,
          active: true,
        })
      })
    const dismiss = (db) =>
      updateDoc(doc(db, 'users', uid), { newAccount: deleteField(), updatedAt: serverTimestamp() })
    const self = () => testEnv.authenticatedContext(uid).firestore()
    try {
      await seedNew()
      // Die Person selbst nicht – weder entfernt noch umgestellt.
      await assertFails(dismiss(self()))
      await assertFails(updateDoc(doc(self(), 'users', uid), { newAccount: false }))
      // Den eigenen Namen pflegt sie weiterhin selbst.
      await assertSucceeds(updateDoc(doc(self(), 'users', uid), { displayName: 'Hinweis B' }))
      // Sekretäre und AP-Zugänge verwalten keine Konten.
      await assertFails(dismiss(asSecretary()))
      await assertFails(dismiss(asApEditor()))
      // Die Bischofschaft und das Administrator-Konto schon.
      await assertSucceeds(dismiss(asCounselor1()))
      await seedNew()
      await assertSucceeds(dismiss(asBishop()))
    } finally {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await deleteDoc(doc(context.firestore(), 'users', uid))
      })
    }
  })

  it('lässt niemanden das Profil einer anderen Person anlegen', async () => {
    const fremd = testEnv.authenticatedContext('uid-fremd').firestore()
    await assertFails(
      setDoc(doc(fremd, 'users', 'uid-opfer'), {
        email: 'opfer@example.ch',
        displayName: 'Opfer',
        role: 'pending',
        active: true,
      }),
    )
  })
})

/* ------------------------------------------------------------------ */

/*
 * Die beiden Impuls-Schalter am Benutzer.
 *
 * Der Bereich «Impuls» wird pro Konto freigegeben (`impulse`), die
 * Redaktion ebenso (`impulseEditor`). Beides vergibt allein der
 * Administrator: Die Selbst-Update-Regel lässt das eigene Profil zu,
 * sperrt aber diese Felder wie Rolle und Aktivstatus – sonst schaltete
 * sich jedes Konto den Bereich selbst auf. Und ein neues Profil darf die
 * Schalter nicht mitbringen, sonst lägen sie als schlafender Zugang
 * bereit und erwachten mit der Freischaltung.
 */
describe('Impuls-Schalter', () => {
  it('hindert jedes Konto daran, sich den Zugang selbst zu geben', async () => {
    await assertFails(updateDoc(doc(asSecretary(), 'users', SECRETARY), { impulse: true }))
    await assertFails(updateDoc(doc(asApViewer(), 'users', AP_VIEWER), { impulse: true }))
    await assertFails(updateDoc(doc(asPending(), 'users', PENDING), { impulse: true }))
  })

  it('hindert jedes Konto daran, sich die Redaktion selbst zu geben', async () => {
    await assertFails(updateDoc(doc(asSecretary(), 'users', SECRETARY), { impulseEditor: true }))
    await assertFails(updateDoc(doc(asApViewer(), 'users', AP_VIEWER), { impulseEditor: true }))
  })

  it('auch nicht versteckt neben einer erlaubten Änderung', async () => {
    await assertFails(
      updateDoc(doc(asApViewer(), 'users', AP_VIEWER), {
        displayName: 'Berater B',
        impulse: true,
      }),
    )
  })

  it('lässt den Administrator die Schalter setzen und wieder wegnehmen', async () => {
    await assertSucceeds(updateDoc(doc(asBishop(), 'users', AP_VIEWER), { impulse: true }))
    await assertSucceeds(updateDoc(doc(asBishop(), 'users', AP_VIEWER), { impulse: false }))
    await assertSucceeds(updateDoc(doc(asBishop(), 'users', SECRETARY), { impulseEditor: true }))
    // Aufräumen, damit die übrigen Tests den Ausgangszustand vorfinden.
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'users', SECRETARY), { impulseEditor: false })
    })
  })

  it('lässt ein gesetztes Feld beim Pflegen des eigenen Profils stehen', async () => {
    // Ein merge-Schreibvorgang trägt das bestehende Feld unverändert mit –
    // das muss erlaubt bleiben, sonst könnte ein freigeschaltetes Konto
    // sein eigenes Profil nicht mehr pflegen.
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'users', AP_VIEWER), { impulse: true })
    })
    await assertSucceeds(
      setDoc(
        doc(asApViewer(), 'users', AP_VIEWER),
        { displayName: 'Berater C', impulse: true },
        { merge: true },
      ),
    )
    // Mit einem anderen Wert bleibt es verboten.
    await assertFails(
      setDoc(doc(asApViewer(), 'users', AP_VIEWER), { impulse: false }, { merge: true }),
    )
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'users', AP_VIEWER), { impulse: false })
    })
  })

  it('lässt ein neues Konto sein Profil nicht mit Impuls-Zugang anlegen', async () => {
    const neu = testEnv.authenticatedContext('uid-impuls-neu').firestore()
    await assertFails(
      setDoc(doc(neu, 'users', 'uid-impuls-neu'), {
        email: 'impuls-neu@example.ch',
        displayName: 'Neu',
        role: 'pending',
        active: true,
        impulse: true,
      }),
    )
    await assertFails(
      setDoc(doc(neu, 'users', 'uid-impuls-neu'), {
        email: 'impuls-neu@example.ch',
        displayName: 'Neu',
        role: 'pending',
        active: true,
        impulseEditor: true,
      }),
    )
  })

  it('lässt ein neues Konto sein Profil nicht mit Bereichen anlegen', async () => {
    const neu = testEnv.authenticatedContext('uid-bereich-neu').firestore()
    for (const patch of [
      { assistantAreas: ['music'] },
      { assistantWrite: ['music'] },
      { assistantAreas: [], assistantWrite: ['talks'] },
    ]) {
      await assertFails(
        setDoc(doc(neu, 'users', 'uid-bereich-neu'), {
          email: 'bereich-neu@example.ch',
          displayName: 'Neu',
          role: 'pending',
          active: true,
          ...patch,
        }),
      )
    }
  })
})

/* ------------------------------------------------------------------ */

/*
 * Der Bereich «Impuls» – die zweite Insel neben dem AP-Kalender.
 *
 * Auch hier müssen die Regeln zwei Dinge zugleich leisten: den Bereich für
 * die Konten mit Schalter öffnen und ihn für alle anderen zuhalten – auch
 * für Vollzugriff und AP-Rollen ohne Schalter, denn der Zugang hängt am
 * Konto, nicht an der Rolle. Dazu die Antworten: eine pro Person und
 * Frage, auf den eigenen Namen, ohne Korrektur.
 */
describe('Impuls', () => {
  it('lässt Konten mit Schalter die Inhalte lesen', async () => {
    await assertSucceeds(getDocs(collection(asImpulseAp(), 'impulseItems')))
    await assertSucceeds(getDoc(doc(asImpulseAp(), 'impulseItems', 'impuls-woche')))
    await assertSucceeds(getDocs(collection(asImpulseAp(), 'impulseAnswers')))
  })

  it('hält Konten ohne Schalter fern – auch die mit Vollzugriff', async () => {
    for (const as of [asSecretary, asCounselor1, asApEditor, asApViewer]) {
      await assertFails(getDocs(collection(as(), 'impulseItems')))
      await assertFails(getDoc(doc(as(), 'impulseItems', 'impuls-woche')))
      await assertFails(getDocs(collection(as(), 'impulseAnswers')))
      await assertFails(getDocs(collection(as(), 'impulseProgress')))
    }
    await assertFails(getDocs(collection(asPending(), 'impulseItems')))
    await assertFails(getDocs(collection(asAnonymous(), 'impulseItems')))
  })

  it('lässt das Administrator-Konto auch ohne Schalter lesen und pflegen', async () => {
    await assertSucceeds(getDocs(collection(asBishop(), 'impulseItems')))
    await assertSucceeds(
      setDoc(doc(asBishop(), 'impulseItems', 'impuls-neu'), {
        week: '2026-W34',
        kind: 'impuls',
        status: 'draft',
        title: 'Nächste Woche',
      }),
    )
    await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseItems', 'impuls-neu')))
  })

  it('lässt Konten mit Schalter keine Inhalte schreiben', async () => {
    await assertFails(
      setDoc(doc(asImpulseAp(), 'impulseItems', 'versuch'), {
        week: '2026-W33',
        kind: 'impuls',
        status: 'ready',
        title: 'Selbst gemacht',
      }),
    )
    await assertFails(
      updateDoc(doc(asImpulseAp(), 'impulseItems', 'impuls-woche'), { title: 'Umbenannt' }),
    )
    await assertFails(deleteDoc(doc(asImpulseAp(), 'impulseItems', 'impuls-woche')))
  })

  it('die Redaktion pflegt Inhalte – und sieht den Bereich auch ohne zweiten Schalter', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'users', SECRETARY), { impulseEditor: true })
    })
    await assertSucceeds(getDocs(collection(asSecretary(), 'impulseItems')))
    await assertSucceeds(
      setDoc(doc(asSecretary(), 'impulseItems', 'redaktion-neu'), {
        week: null,
        kind: 'quiz',
        status: 'draft',
        title: 'Aus dem Fragenpool',
      }),
    )
    await assertSucceeds(deleteDoc(doc(asSecretary(), 'impulseItems', 'redaktion-neu')))
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'users', SECRETARY), { impulseEditor: false })
    })
  })

  describe('Antworten', () => {
    const answer = (uid, extra = {}) => ({
      itemId: 'frage-1',
      uid,
      firstName: 'Levin',
      choiceIndex: 1,
      correct: true,
      ...extra,
    })

    it('eine Antwort auf den eigenen Namen – die ID trägt Frage und Konto', async () => {
      await assertSucceeds(
        setDoc(doc(asImpulseAp(), 'impulseAnswers', `frage-1_${IMPULSE_AP}`), answer(IMPULSE_AP)),
      )
    })

    it('ein Versuch: Die zweite Antwort auf dieselbe Frage scheitert', async () => {
      await assertFails(
        setDoc(
          doc(asImpulseAp(), 'impulseAnswers', `frage-1_${IMPULSE_AP}`),
          answer(IMPULSE_AP, { choiceIndex: 2 }),
        ),
      )
      await assertFails(
        updateDoc(doc(asImpulseAp(), 'impulseAnswers', `frage-1_${IMPULSE_AP}`), {
          choiceIndex: 0,
        }),
      )
    })

    it('keine Antwort auf fremden Namen oder unter fremder ID', async () => {
      // Die ID nennt ein anderes Konto …
      await assertFails(
        setDoc(doc(asImpulseAp(), 'impulseAnswers', 'frage-1_uid-fremd'), answer(IMPULSE_AP)),
      )
      // … die Daten nennen ein anderes Konto (die ID selbst würde passen) …
      await assertFails(
        setDoc(
          doc(asImpulseAp(), 'impulseAnswers', `frage-2_${IMPULSE_AP}`),
          answer(BISHOP, { itemId: 'frage-2' }),
        ),
      )
      // … oder die ID passt nicht zur genannten Frage.
      await assertFails(
        setDoc(
          doc(asImpulseAp(), 'impulseAnswers', `frage-2_${IMPULSE_AP}`),
          answer(IMPULSE_AP, { itemId: 'frage-1' }),
        ),
      )
    })

    /*
     * Die eigene Antwort in der Umfrage braucht keine eigene Regel: Sie ist
     * eine gewöhnliche Stimme, nur mit Text statt Index (lib/impulsePoll) –
     * und ausgeblendet wird am Inhalt, wo ohnehin allein die Redaktion
     * schreibt.
     */
    it('Umfrage: eigene Antwort als gewöhnliche Stimme – ausblenden nur die Redaktion', async () => {
      const vote = doc(asImpulseAp(), 'impulseAnswers', `umfrage-1_${IMPULSE_AP}`)
      await assertSucceeds(
        setDoc(vote, {
          itemId: 'umfrage-1',
          uid: IMPULSE_AP,
          firstName: '',
          choiceIndex: null,
          text: 'Mit den Eltern reden',
          correct: null,
        }),
      )
      // Umentscheiden gibt es auch mit eigener Antwort nicht.
      await assertFails(updateDoc(vote, { text: 'Doch etwas anderes' }))

      await assertSucceeds(
        setDoc(doc(asBishop(), 'impulseItems', 'umfrage-1'), {
          week: '2026-W33',
          kind: 'umfrage',
          status: 'ready',
          title: 'Was würdest du tun?',
        }),
      )
      await assertFails(
        updateDoc(doc(asImpulseAp(), 'impulseItems', 'umfrage-1'), {
          hiddenPollAnswers: arrayUnion('Mit den Eltern reden'),
        }),
      )
      await assertSucceeds(
        updateDoc(doc(asBishop(), 'impulseItems', 'umfrage-1'), {
          hiddenPollAnswers: arrayUnion('Mit den Eltern reden'),
        }),
      )
      await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseItems', 'umfrage-1')))
      await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseAnswers', `umfrage-1_${IMPULSE_AP}`)))
    })

    /*
     * Die Umfrage ist eine Meinung und kein Versuch: Die eigene Stimme darf
     * man zurücknehmen und neu wählen. Fremde Stimmen bleiben tabu, und
     * beim Quiz bleibt der Versuch, wie er war.
     */
    it('Umfrage: die eigene Stimme zurücknehmen und neu wählen – beim Quiz nicht', async () => {
      const item = (id, kind) =>
        setDoc(doc(asBishop(), 'impulseItems', id), {
          week: '2026-W33',
          kind,
          status: 'ready',
          title: 'Eine Frage',
        })
      const vote = (db, uid, itemId, extra = {}) =>
        setDoc(doc(db, 'impulseAnswers', `${itemId}_${uid}`), {
          itemId,
          uid,
          firstName: '',
          choiceIndex: 0,
          text: '',
          correct: null,
          ...extra,
        })
      await assertSucceeds(item('umfrage-2', 'umfrage'))
      await assertSucceeds(item('quiz-2', 'quiz'))

      await assertSucceeds(vote(asImpulseAp(), IMPULSE_AP, 'umfrage-2'))
      await assertSucceeds(vote(asImpulseOnly(), IMPULSE_ONLY, 'umfrage-2'))
      // Die Stimme einer anderen Person nimmt niemand zurück.
      await assertFails(
        deleteDoc(doc(asImpulseAp(), 'impulseAnswers', `umfrage-2_${IMPULSE_ONLY}`)),
      )
      // Die eigene schon – und danach lässt sich neu wählen.
      await assertSucceeds(
        deleteDoc(doc(asImpulseAp(), 'impulseAnswers', `umfrage-2_${IMPULSE_AP}`)),
      )
      await assertSucceeds(vote(asImpulseAp(), IMPULSE_AP, 'umfrage-2', { choiceIndex: 2 }))

      // Ein Quizversuch lässt sich nicht zurücknehmen und wiederholen.
      await assertSucceeds(vote(asImpulseAp(), IMPULSE_AP, 'quiz-2', { correct: false }))
      await assertFails(deleteDoc(doc(asImpulseAp(), 'impulseAnswers', `quiz-2_${IMPULSE_AP}`)))

      for (const id of [
        `umfrage-2_${IMPULSE_AP}`,
        `umfrage-2_${IMPULSE_ONLY}`,
        `quiz-2_${IMPULSE_AP}`,
      ]) {
        await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseAnswers', id)))
      }
      await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseItems', 'umfrage-2')))
      await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseItems', 'quiz-2')))
    })

    it('wegräumen darf allein die Redaktion', async () => {
      await assertFails(deleteDoc(doc(asImpulseAp(), 'impulseAnswers', `frage-1_${IMPULSE_AP}`)))
      // Das Administrator-Konto ist die Redaktion – und räumt zugleich auf.
      await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseAnswers', `frage-1_${IMPULSE_AP}`)))
    })
  })

  /*
   * Der persönliche Fortschritt: Wochenziel und Tages-Challenge sind
   * Selbstauskunft – niemand hakt für jemand anderen ab. Anders als bei
   * den Antworten darf umgehakt werden: Ein Versehen beim Ziel ist kein
   * Quizversuch.
   */
  describe('Fortschritt', () => {
    it('schreibt jede Person nur für sich selbst – und darf umhaken', async () => {
      await assertSucceeds(
        setDoc(doc(asImpulseAp(), 'impulseProgress', IMPULSE_AP), {
          uid: IMPULSE_AP,
          firstName: 'Levin',
          weeks: { '2026-W33': { goal: true, days: ['2026-08-12'] } },
        }),
      )
      await assertSucceeds(
        setDoc(
          doc(asImpulseAp(), 'impulseProgress', IMPULSE_AP),
          { uid: IMPULSE_AP, weeks: { '2026-W33': { goal: false } } },
          { merge: true },
        ),
      )
    })

    it('niemand hakt für jemand anderen ab', async () => {
      // Fremde Dokument-ID …
      await assertFails(
        setDoc(doc(asImpulseAp(), 'impulseProgress', BISHOP), {
          uid: BISHOP,
          firstName: 'Fremd',
        }),
      )
      // … und die eigene ID mit fremder UID im Datensatz.
      await assertFails(
        setDoc(doc(asImpulseAp(), 'impulseProgress', IMPULSE_AP), {
          uid: BISHOP,
          firstName: 'Fremd',
        }),
      )
    })

    it('lesen dürfen alle im Bereich – die Gruppenleiste lebt davon', async () => {
      await assertSucceeds(getDocs(collection(asImpulseAp(), 'impulseProgress')))
      await assertSucceeds(getDoc(doc(asBishop(), 'impulseProgress', IMPULSE_AP)))
    })

    it('wegräumen darf allein die Redaktion', async () => {
      await assertFails(deleteDoc(doc(asImpulseAp(), 'impulseProgress', IMPULSE_AP)))
      await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseProgress', IMPULSE_AP)))
    })

    /*
     * Eine Woche zurücksetzen: Die Redaktion darf am fremden Fortschritt
     * nur wegnehmen – eine ganze Woche, Einträge aus Amen, Gemerktem und
     * Meldungen, und die Felder der zuletzt und zuerst gesehenen Woche und
     * den Spielnamen. Eintragen kann sie nichts: Selbstauskunft gilt weiter.
     */
    const seedProgress = () =>
      testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), 'impulseProgress', IMPULSE_AP), {
          uid: IMPULSE_AP,
          firstName: 'Levin',
          weeks: {
            '2026-W41': { goal: true, cards: ['quiz'], crest: '2026-10-06' },
            '2026-W40': { goal: true },
          },
          amens: ['quiz', 'feed', 'frage_mia'],
          favorites: ['quiz', 'alt'],
          reports: ['frage_mia'],
          lastSeenWeek: '2026-W41',
          firstSeenWeek: '2026-W41',
          gameName: 'Blitz',
        })
      })

    it('die Redaktion setzt eine Woche zurück – sie nimmt nur weg', async () => {
      await seedProgress()
      await assertSucceeds(
        updateDoc(doc(asBishop(), 'impulseProgress', IMPULSE_AP), {
          'weeks.2026-W41': deleteField(),
          amens: arrayRemove('quiz', 'frage_mia'),
          favorites: arrayRemove('quiz'),
          reports: arrayRemove('frage_mia'),
          lastSeenWeek: deleteField(),
          firstSeenWeek: deleteField(),
          gameName: deleteField(),
          updatedAt: serverTimestamp(),
        }),
      )
      const after = await getDoc(doc(asBishop(), 'impulseProgress', IMPULSE_AP))
      assert.deepEqual(Object.keys(after.get('weeks')), ['2026-W40'])
      assert.deepEqual(after.get('amens'), ['feed'])
      assert.equal(after.get('firstName'), 'Levin')
    })

    it('… und trägt dabei nichts ein: kein Haken, keine Woche, kein Amen, kein Name', async () => {
      await seedProgress()
      const ref = doc(asBishop(), 'impulseProgress', IMPULSE_AP)
      // Ein Haken mehr oder weniger in einer bestehenden Woche
      await assertFails(updateDoc(ref, { 'weeks.2026-W41.share': true }))
      await assertFails(updateDoc(ref, { 'weeks.2026-W40.goal': false }))
      // Eine neue Woche
      await assertFails(updateDoc(ref, { 'weeks.2026-W42': { goal: true } }))
      // Ein Amen, ein Gemerktes, eine Meldung dazu
      await assertFails(updateDoc(ref, { amens: arrayUnion('neu') }))
      await assertFails(updateDoc(ref, { favorites: arrayUnion('neu') }))
      await assertFails(updateDoc(ref, { reports: arrayUnion('frage_levin') }))
      // Eine andere Woche, ein anderer Name – statt sie bloss zu entfernen
      await assertFails(updateDoc(ref, { lastSeenWeek: '2026-W39' }))
      await assertFails(updateDoc(ref, { firstSeenWeek: '2026-W39' }))
      await assertFails(updateDoc(ref, { gameName: 'Anders' }))
      // Konto, Vorname und neue Felder bleiben tabu
      await assertFails(updateDoc(ref, { firstName: 'Fremd' }))
      await assertFails(updateDoc(ref, { uid: BISHOP }))
      await assertFails(updateDoc(ref, { notiz: 'von der Redaktion' }))
    })

    it('zurücksetzen darf allein die Redaktion – auch mit dem Schalter, ohne Admin', async () => {
      await seedProgress()
      // Jemand anderes im Bereich darf es nicht …
      await assertFails(
        updateDoc(doc(asImpulseOnly(), 'impulseProgress', IMPULSE_AP), {
          'weeks.2026-W41': deleteField(),
        }),
      )
      // … die Redaktion mit dem Schalter «Anti Doom + Redaktion» schon.
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await updateDoc(doc(context.firestore(), 'users', SECRETARY), { impulseEditor: true })
      })
      await assertSucceeds(
        updateDoc(doc(asSecretary(), 'impulseProgress', IMPULSE_AP), {
          'weeks.2026-W41': deleteField(),
          updatedAt: serverTimestamp(),
        }),
      )
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await updateDoc(doc(context.firestore(), 'users', SECRETARY), { impulseEditor: false })
      })
    })
  })

  /*
   * Die Frage der Woche: eine Antwort pro Person, auf den eigenen Namen,
   * nachbesserbar – und moderierbar allein durch die Redaktion. Dass die
   * Antworten der anderen erst nach der eigenen erscheinen, setzt die
   * Ansicht durch, nicht diese Regeln.
   */
  describe('Frage der Woche', () => {
    const comment = (uid, extra = {}) => ({
      itemId: 'frage-woche-1',
      uid,
      firstName: 'Levin',
      text: 'Beten hilft mir am meisten.',
      hidden: false,
      ...extra,
    })

    it('ein Beitrag auf den eigenen Namen – und nachbessern erlaubt', async () => {
      await assertSucceeds(
        setDoc(
          doc(asImpulseAp(), 'impulseComments', `frage-woche-1_${IMPULSE_AP}`),
          comment(IMPULSE_AP),
        ),
      )
      await assertSucceeds(
        updateDoc(doc(asImpulseAp(), 'impulseComments', `frage-woche-1_${IMPULSE_AP}`), {
          text: 'Beten – und die Schriften.',
        }),
      )
    })

    it('kein Beitrag auf fremden Namen, unter fremder ID oder schon ausgeblendet', async () => {
      await assertFails(
        setDoc(
          doc(asImpulseAp(), 'impulseComments', 'frage-woche-1_uid-fremd'),
          comment(IMPULSE_AP),
        ),
      )
      await assertFails(
        setDoc(
          doc(asImpulseAp(), 'impulseComments', `frage-woche-2_${IMPULSE_AP}`),
          comment(BISHOP, { itemId: 'frage-woche-2' }),
        ),
      )
      // «Schon ausgeblendet anlegen» wäre der Trick, der Moderation
      // zuvorzukommen – die Regel lässt ihn nicht zu.
      await assertFails(
        setDoc(
          doc(asImpulseAp(), 'impulseComments', `frage-woche-2_${IMPULSE_AP}`),
          comment(IMPULSE_AP, { itemId: 'frage-woche-2', hidden: true }),
        ),
      )
    })

    it('ausblenden und wieder zeigen kann allein die Redaktion', async () => {
      await assertFails(
        updateDoc(doc(asImpulseAp(), 'impulseComments', `frage-woche-1_${IMPULSE_AP}`), {
          hidden: true,
        }),
      )
      await assertSucceeds(
        updateDoc(doc(asBishop(), 'impulseComments', `frage-woche-1_${IMPULSE_AP}`), {
          hidden: true,
        }),
      )
      await assertSucceeds(
        updateDoc(doc(asBishop(), 'impulseComments', `frage-woche-1_${IMPULSE_AP}`), {
          hidden: false,
        }),
      )
    })

    it('fremde Beiträge bleiben fremd – auch mit Schalter', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), 'impulseComments', 'frage-woche-1_uid-zweiter'),
          comment('uid-zweiter', { firstName: 'Dario' }),
        )
      })
      await assertFails(
        updateDoc(doc(asImpulseAp(), 'impulseComments', 'frage-woche-1_uid-zweiter'), {
          text: 'Umgeschrieben',
        }),
      )
      await assertFails(
        deleteDoc(doc(asImpulseAp(), 'impulseComments', 'frage-woche-1_uid-zweiter')),
      )
    })

    it('löschen: den eigenen Beitrag selbst, fremde die Redaktion', async () => {
      await assertSucceeds(
        deleteDoc(doc(asImpulseAp(), 'impulseComments', `frage-woche-1_${IMPULSE_AP}`)),
      )
      await assertSucceeds(
        deleteDoc(doc(asBishop(), 'impulseComments', 'frage-woche-1_uid-zweiter')),
      )
    })

    it('ohne Schalter kein Blick auf die Beiträge', async () => {
      await assertSucceeds(getDocs(collection(asImpulseAp(), 'impulseComments')))
      await assertFails(getDocs(collection(asSecretary(), 'impulseComments')))
      await assertFails(getDocs(collection(asPending(), 'impulseComments')))
      await assertFails(getDocs(collection(asAnonymous(), 'impulseComments')))
    })
  })

  /*
   * Die Mitmach-Ecke: Einreichungen entstehen nur auf den eigenen Namen
   * und nur als «offen» – übernehmen kann allein die Redaktion, und der
   * Zustand ist für die einreichende Person tabu.
   */
  describe('Mitmach-Ecke', () => {
    const submission = (uid, extra = {}) => ({
      uid,
      firstName: 'Levin',
      kind: 'gedanke',
      text: 'Alma 37:6 – durch Kleines und Einfaches …',
      sourceLabel: 'Alma 37:6',
      sourceUrl: '',
      status: 'open',
      ...extra,
    })

    it('einreichen: auf den eigenen Namen, offen – und nachbessern erlaubt', async () => {
      await assertSucceeds(
        setDoc(doc(asImpulseAp(), 'impulseSubmissions', 'einreichung-1'), submission(IMPULSE_AP)),
      )
      await assertSucceeds(
        updateDoc(doc(asImpulseAp(), 'impulseSubmissions', 'einreichung-1'), {
          text: 'Alma 37:6-7 – durch Kleines und Einfaches wird Grosses zustande gebracht.',
        }),
      )
    })

    it('nicht auf fremden Namen und nicht schon als «übernommen»', async () => {
      await assertFails(
        setDoc(doc(asImpulseAp(), 'impulseSubmissions', 'einreichung-2'), submission(BISHOP)),
      )
      await assertFails(
        setDoc(
          doc(asImpulseAp(), 'impulseSubmissions', 'einreichung-2'),
          submission(IMPULSE_AP, { status: 'accepted' }),
        ),
      )
    })

    it('den Zustand spricht allein die Redaktion aus', async () => {
      await assertFails(
        updateDoc(doc(asImpulseAp(), 'impulseSubmissions', 'einreichung-1'), {
          status: 'accepted',
        }),
      )
      await assertSucceeds(
        updateDoc(doc(asBishop(), 'impulseSubmissions', 'einreichung-1'), {
          status: 'accepted',
        }),
      )
    })

    it('fremde Einreichungen bleiben fremd', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), 'impulseSubmissions', 'einreichung-fremd'),
          submission('uid-zweiter', { firstName: 'Dario' }),
        )
      })
      await assertFails(
        updateDoc(doc(asImpulseAp(), 'impulseSubmissions', 'einreichung-fremd'), {
          text: 'Umgeschrieben',
        }),
      )
      await assertFails(deleteDoc(doc(asImpulseAp(), 'impulseSubmissions', 'einreichung-fremd')))
    })

    it('zurückziehen darf die Person selbst, aufräumen die Redaktion', async () => {
      await assertSucceeds(deleteDoc(doc(asImpulseAp(), 'impulseSubmissions', 'einreichung-1')))
      await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseSubmissions', 'einreichung-fremd')))
    })

    it('ohne Schalter keine Sicht auf die Mitmach-Ecke', async () => {
      await assertSucceeds(getDocs(collection(asImpulseAp(), 'impulseSubmissions')))
      await assertFails(getDocs(collection(asSecretary(), 'impulseSubmissions')))
      await assertFails(getDocs(collection(asPending(), 'impulseSubmissions')))
      await assertFails(getDocs(collection(asAnonymous(), 'impulseSubmissions')))
    })
  })

  /*
   * Die Ranglisten der Minispiele: je Spiel und Konto ein Eintrag, der
   * beste Lauf. Er entsteht nur auf den eigenen Namen, sinkt nie, und
   * ausblenden kann allein die Redaktion.
   */
  describe('Minispiele', () => {
    const score = (uid, extra = {}) => ({
      itemId: 'spiel-1',
      uid,
      week: '2026-W41',
      game: 'sortieren',
      name: '',
      best: 12,
      ...extra,
    })
    const mine = () => doc(asImpulseAp(), 'impulseGameScores', `spiel-1_${IMPULSE_AP}`)

    it('der erste Lauf auf den eigenen Namen – noch ohne Namen in der Liste', async () => {
      await assertSucceeds(setDoc(mine(), score(IMPULSE_AP)))
    })

    it('ein besserer Lauf und ein Name – ein schlechterer nie', async () => {
      await assertSucceeds(updateDoc(mine(), { best: 30, name: 'Levin' }))
      // Ein neuer Name lässt den Bestwert stehen.
      await assertSucceeds(updateDoc(mine(), { name: 'Levin der Schnelle' }))
      await assertFails(updateDoc(mine(), { best: 29 }))
      await assertFails(updateDoc(mine(), { best: -1 }))
    })

    it('Grenzen: ganze Zahl bis 9999, Name höchstens 20 Zeichen', async () => {
      await assertFails(updateDoc(mine(), { best: 10000 }))
      await assertFails(updateDoc(mine(), { best: 31.5 }))
      await assertFails(updateDoc(mine(), { name: 'x'.repeat(21) }))
      await assertFails(updateDoc(mine(), { name: 42 }))
      await assertSucceeds(updateDoc(mine(), { best: 9999, name: 'x'.repeat(20) }))
    })

    it('kein Eintrag auf fremden Namen, unter fremder ID oder schon ausgeblendet', async () => {
      await assertFails(
        setDoc(doc(asImpulseAp(), 'impulseGameScores', 'spiel-2_uid-fremd'), score(IMPULSE_AP)),
      )
      await assertFails(
        setDoc(
          doc(asImpulseAp(), 'impulseGameScores', `spiel-2_${IMPULSE_AP}`),
          score(BISHOP, { itemId: 'spiel-2' }),
        ),
      )
      await assertFails(
        setDoc(
          doc(asImpulseAp(), 'impulseGameScores', `spiel-2_${IMPULSE_AP}`),
          score(IMPULSE_AP, { itemId: 'spiel-2', hidden: true }),
        ),
      )
    })

    it('Konto, Spiel und Moderation bleiben, wie sie sind', async () => {
      await assertFails(updateDoc(mine(), { uid: 'uid-fremd' }))
      await assertFails(updateDoc(mine(), { itemId: 'spiel-9' }))
      await assertFails(updateDoc(mine(), { hidden: true }))
    })

    it('fremde Einträge bleiben fremd – löschen kann allein die Redaktion', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), 'impulseGameScores', 'spiel-1_uid-zweiter'),
          score('uid-zweiter', { name: 'Dario', best: 50 }),
        )
      })
      const other = (db) => doc(db, 'impulseGameScores', 'spiel-1_uid-zweiter')
      await assertFails(updateDoc(other(asImpulseAp()), { best: 51 }))
      await assertFails(updateDoc(other(asImpulseAp()), { name: 'Umbenannt' }))
      await assertFails(deleteDoc(other(asImpulseAp())))
      await assertFails(deleteDoc(mine()))
    })

    it('die Redaktion blendet aus und wieder ein – und räumt auf', async () => {
      const mineAsEditor = doc(asBishop(), 'impulseGameScores', `spiel-1_${IMPULSE_AP}`)
      await assertSucceeds(updateDoc(mineAsEditor, { hidden: true }))
      // Ein neuer Bestwert holt den Eintrag nicht zurück – selbst einblenden geht nicht.
      await assertSucceeds(updateDoc(mine(), { best: 9999 }))
      await assertFails(updateDoc(mine(), { hidden: false }))
      await assertSucceeds(updateDoc(mineAsEditor, { hidden: false }))
      await assertSucceeds(deleteDoc(doc(asBishop(), 'impulseGameScores', 'spiel-1_uid-zweiter')))
    })

    it('ohne Schalter kein Blick auf die Ranglisten – und kein Lauf', async () => {
      await assertSucceeds(getDocs(collection(asImpulseAp(), 'impulseGameScores')))
      await assertSucceeds(getDocs(collection(asImpulseOnly(), 'impulseGameScores')))
      for (const as of [asSecretary, asApViewer, asPending, asAnonymous]) {
        await assertFails(getDocs(collection(as(), 'impulseGameScores')))
      }
      await assertFails(
        setDoc(doc(asSecretary(), 'impulseGameScores', `spiel-1_${SECRETARY}`), score(SECRETARY)),
      )
    })
  })
})

/* ------------------------------------------------------------------ */

/*
 * Die Rolle «Nur Anti Doom» – für die AP's, die allein diesen Bereich
 * sehen sollen.
 *
 * Bei allen anderen Rollen hängt «Anti Doom» am Schalter `impulse`; diese
 * Rolle bringt den Bereich von sich aus mit. Dafür bleibt alles andere zu –
 * die Gemeinde, die Benutzerliste, die Einstellungen und alles, was hinter
 * der Anmeldung am AP-Kalender hängt. Offen bleibt nur, was ohnehin der
 * ganzen Welt offensteht (die beiden Pläne). Und wie überall heisst
 * deaktiviert: draussen.
 */
describe('Rolle «Nur Anti Doom»', () => {
  it('sieht den Bereich ohne Schalter', async () => {
    for (const name of [
      'impulseItems',
      'impulseAnswers',
      'impulseProgress',
      'impulseComments',
      'impulseSubmissions',
      'impulseGameScores',
    ]) {
      await assertSucceeds(getDocs(collection(asImpulseOnly(), name)))
    }
    await assertSucceeds(getDoc(doc(asImpulseOnly(), 'impulseItems', 'impuls-woche')))
  })

  it('macht mit wie jedes Konto im Bereich – auf den eigenen Namen', async () => {
    await assertSucceeds(
      setDoc(doc(asImpulseOnly(), 'impulseAnswers', `frage-1_${IMPULSE_ONLY}`), {
        itemId: 'frage-1',
        uid: IMPULSE_ONLY,
        firstName: 'Mia',
        choiceIndex: 1,
        correct: true,
      }),
    )
    await assertSucceeds(
      setDoc(doc(asImpulseOnly(), 'impulseProgress', IMPULSE_ONLY), {
        uid: IMPULSE_ONLY,
        firstName: 'Mia',
        weeks: { '2026-W33': { goal: true, days: ['2026-08-12'] } },
      }),
    )
    // Für jemand anderen bleibt es verboten.
    await assertFails(
      setDoc(doc(asImpulseOnly(), 'impulseProgress', IMPULSE_AP), {
        uid: IMPULSE_AP,
        firstName: 'Fremd',
      }),
    )
    // Aufräumen, damit die übrigen Tests den Ausgangszustand vorfinden.
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await deleteDoc(doc(context.firestore(), 'impulseAnswers', `frage-1_${IMPULSE_ONLY}`))
      await deleteDoc(doc(context.firestore(), 'impulseProgress', IMPULSE_ONLY))
    })
  })

  it('pflegt keine Inhalte – die Redaktion bleibt am eigenen Schalter', async () => {
    await assertFails(
      setDoc(doc(asImpulseOnly(), 'impulseItems', 'versuch'), {
        week: '2026-W33',
        kind: 'impuls',
        status: 'ready',
        title: 'Selbst gemacht',
      }),
    )
    await assertFails(
      updateDoc(doc(asImpulseOnly(), 'impulseItems', 'impuls-woche'), { title: 'Umbenannt' }),
    )
    await assertFails(deleteDoc(doc(asImpulseOnly(), 'impulseItems', 'impuls-woche')))
  })

  it('mit dem Redaktions-Schalter pflegt sie Inhalte', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'users', IMPULSE_ONLY), { impulseEditor: true })
    })
    // Aufgeräumt wird auch, wenn eine Prüfung scheitert – sonst trüge das
    // Konto den Schalter in die folgenden Tests hinein.
    try {
      await assertSucceeds(
        setDoc(doc(asImpulseOnly(), 'impulseItems', 'nur-anti-doom-neu'), {
          week: null,
          kind: 'quiz',
          status: 'draft',
          title: 'Aus dem Fragenpool',
        }),
      )
      await assertSucceeds(deleteDoc(doc(asImpulseOnly(), 'impulseItems', 'nur-anti-doom-neu')))
    } finally {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await updateDoc(doc(context.firestore(), 'users', IMPULSE_ONLY), { impulseEditor: false })
      })
    }
  })

  it('sieht sonst nichts – auch nicht, was am AP-Kalender hinter der Anmeldung hängt', async () => {
    const as = asImpulseOnly
    for (const name of [
      'members',
      'callings',
      'agendaItems',
      'meetings',
      'notes',
      'talks',
      'prayers',
      'hymns',
      'sacramentMeetings',
      'announcementSeries',
      'monthlyDuties',
      'calendarFeeds',
      'accessLog',
      'pushTokens',
    ]) {
      await assertFails(getDocs(collection(as(), name)))
    }
    await assertFails(getDoc(doc(as(), 'members', 'mitglied-1')))
    await assertFails(getDoc(doc(as(), 'agendaItems', 'offen')))
    await assertFails(getDoc(doc(as(), 'sacramentMeetings', '2026-08-09')))
    await assertFails(getDoc(doc(as(), 'settings', 'app')))
    // Die Benutzerliste bleibt zu – das eigene Profil bleibt lesbar.
    await assertFails(getDocs(collection(as(), 'users')))
    await assertFails(getDoc(doc(as(), 'users', BISHOP)))
    await assertSucceeds(getDoc(doc(as(), 'users', IMPULSE_ONLY)))
  })

  it('schreibt nirgends ausserhalb des Bereichs', async () => {
    const as = asImpulseOnly
    await assertFails(
      setDoc(doc(as(), 'agendaItems', 'nur-anti-doom'), {
        title: 'Versuch',
        kind: 'traktandum',
        status: 'new',
        meetingId: null,
        order: 1,
      }),
    )
    await assertFails(updateDoc(doc(as(), 'members', 'mitglied-1'), { city: 'Bern' }))
    await assertFails(setDoc(doc(as(), 'settings', 'app'), { wardName: 'Versuch' }))
    await assertFails(updateDoc(doc(as(), 'apActivities', 'aktivitaet-1'), { title: 'Umbenannt' }))
    await assertFails(updateDoc(doc(as(), 'cleaningWeeks', '2026-06-29'), { note: 'Versuch' }))
  })

  it('gibt sich weder eine andere Rolle noch einen Schalter', async () => {
    const own = () => doc(asImpulseOnly(), 'users', IMPULSE_ONLY)
    await assertFails(updateDoc(own(), { role: 'secretary' }))
    await assertFails(updateDoc(own(), { role: 'ap_viewer' }))
    await assertFails(updateDoc(own(), { impulseEditor: true }))
    await assertFails(updateDoc(own(), { active: false }))
    // Der eigene Name bleibt Selbstbedienung.
    await assertSucceeds(updateDoc(own(), { displayName: 'Nur Anti Doom B' }))
  })

  it('vergibt allein der Administrator – ein neues Konto bringt sie nicht mit', async () => {
    try {
      await assertFails(updateDoc(doc(asSecretary(), 'users', PENDING), { role: 'impulse_only' }))
      await assertSucceeds(updateDoc(doc(asBishop(), 'users', PENDING), { role: 'impulse_only' }))
    } finally {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await updateDoc(doc(context.firestore(), 'users', PENDING), { role: 'pending' })
      })
    }
    const neu = testEnv.authenticatedContext('uid-nur-anti-doom-neu').firestore()
    await assertFails(
      setDoc(doc(neu, 'users', 'uid-nur-anti-doom-neu'), {
        email: 'nur-anti-doom-neu@example.ch',
        displayName: 'Neu',
        role: 'impulse_only',
        active: true,
      }),
    )
  })

  it('lässt sich an «Anti Doom» erinnern', async () => {
    await assertSucceeds(
      setDoc(doc(asImpulseOnly(), 'pushTokens', 'geraet-nur-anti-doom'), {
        uid: IMPULSE_ONLY,
        token: 'geraet-nur-anti-doom',
      }),
    )
    await assertSucceeds(deleteDoc(doc(asImpulseOnly(), 'pushTokens', 'geraet-nur-anti-doom')))
    await assertSucceeds(
      setDoc(doc(asImpulseOnly(), 'notificationSettings', IMPULSE_ONLY), {
        uid: IMPULSE_ONLY,
        impuls: { on: true, mode: 'weekly', weekday: 1, time: '08:00' },
        agenda: { on: false },
        meeting: { on: false },
        ap: { on: false, hoursBefore: 24, scope: 'alle' },
      }),
    )
    await assertSucceeds(getDoc(doc(asImpulseOnly(), 'notificationSettings', IMPULSE_ONLY)))
  })

  it('deaktiviert heisst draussen', async () => {
    const as = asImpulseOnlyInactive
    await assertFails(getDocs(collection(as(), 'impulseItems')))
    await assertFails(getDoc(doc(as(), 'impulseItems', 'impuls-woche')))
    await assertFails(
      setDoc(doc(as(), 'impulseAnswers', `frage-1_${IMPULSE_ONLY_INACTIVE}`), {
        itemId: 'frage-1',
        uid: IMPULSE_ONLY_INACTIVE,
        firstName: 'Noa',
        choiceIndex: 1,
        correct: true,
      }),
    )
    await assertFails(
      setDoc(doc(as(), 'pushTokens', 'geraet-inaktiv'), {
        uid: IMPULSE_ONLY_INACTIVE,
        token: 'geraet-inaktiv',
      }),
    )
    await assertFails(
      setDoc(doc(as(), 'notificationSettings', IMPULSE_ONLY_INACTIVE), {
        uid: IMPULSE_ONLY_INACTIVE,
        impuls: { on: true, mode: 'weekly', weekday: 1, time: '08:00' },
      }),
    )
  })
})

/* ------------------------------------------------------------------ */

/*
 * Benachrichtigungen: Geräte-Adressen hinterlegt jede Person nur für sich,
 * und die Einstellungen sieht ausser ihr niemand. Verschickt wird über das
 * Dienstkonto, das an den Regeln vorbei liest – für Konten gibt es bei den
 * Adressen nichts zu lesen.
 */
describe('Benachrichtigungen', () => {
  describe('Geräte-Adressen', () => {
    it('die eigene Adresse hinterlegen und wieder entfernen', async () => {
      await assertSucceeds(
        setDoc(doc(asImpulseAp(), 'pushTokens', 'geraet-1'), {
          uid: IMPULSE_AP,
          token: 'geraet-1',
        }),
      )
      await assertSucceeds(deleteDoc(doc(asImpulseAp(), 'pushTokens', 'geraet-1')))
    })

    it('auch ohne Impuls-Schalter – Benachrichtigungen gibt es für alle Bereiche', async () => {
      await assertSucceeds(
        setDoc(doc(asSecretary(), 'pushTokens', 'geraet-sekretaer'), {
          uid: SECRETARY,
          token: 'geraet-sekretaer',
        }),
      )
      await assertSucceeds(
        setDoc(doc(asApViewer(), 'pushTokens', 'geraet-berater'), {
          uid: AP_VIEWER,
          token: 'geraet-berater',
        }),
      )
    })

    it('wer noch auf Freigabe wartet, hinterlegt nichts', async () => {
      await assertFails(
        setDoc(doc(asPending(), 'pushTokens', 'geraet-wartend'), {
          uid: PENDING,
          token: 'geraet-wartend',
        }),
      )
      await assertFails(
        setDoc(doc(asAnonymous(), 'pushTokens', 'geraet-fremd'), { uid: 'x', token: 'y' }),
      )
    })

    it('keine Adresse auf fremden Namen – und fremde bleiben fremd', async () => {
      await assertFails(
        setDoc(doc(asImpulseAp(), 'pushTokens', 'geraet-2'), {
          uid: BISHOP,
          token: 'geraet-2',
        }),
      )
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), 'pushTokens', 'geraet-fremd'), {
          uid: 'uid-zweiter',
          token: 'geraet-fremd',
        })
      })
      await assertFails(deleteDoc(doc(asImpulseAp(), 'pushTokens', 'geraet-fremd')))
      await assertSucceeds(deleteDoc(doc(asBishop(), 'pushTokens', 'geraet-fremd')))
    })

    it('lesen darf allein der Administrator', async () => {
      await assertSucceeds(getDocs(collection(asBishop(), 'pushTokens')))
      await assertFails(getDocs(collection(asImpulseAp(), 'pushTokens')))
      await assertFails(getDocs(collection(asSecretary(), 'pushTokens')))
      await assertFails(getDocs(collection(asAnonymous(), 'pushTokens')))
    })
  })

  describe('Einstellungen', () => {
    const settings = (uid) => ({
      uid,
      impuls: { on: true, mode: 'weekly', weekday: 1, time: '08:00' },
      agenda: { on: false },
      meeting: { on: false },
      ap: { on: true, hoursBefore: 24, scope: 'alle' },
    })

    it('die eigenen Einstellungen anlegen, ändern und lesen', async () => {
      await assertSucceeds(
        setDoc(doc(asSecretary(), 'notificationSettings', SECRETARY), settings(SECRETARY)),
      )
      await assertSucceeds(
        updateDoc(doc(asSecretary(), 'notificationSettings', SECRETARY), {
          agenda: { on: true },
        }),
      )
      await assertSucceeds(getDoc(doc(asSecretary(), 'notificationSettings', SECRETARY)))
    })

    it('fremde Einstellungen bleiben fremd – auch für den Administrator', async () => {
      await assertFails(
        setDoc(doc(asImpulseAp(), 'notificationSettings', SECRETARY), settings(SECRETARY)),
      )
      await assertFails(getDoc(doc(asImpulseAp(), 'notificationSettings', SECRETARY)))
      await assertFails(getDoc(doc(asBishop(), 'notificationSettings', SECRETARY)))
    })

    it('die UID im Dokument muss zur Person passen', async () => {
      await assertFails(
        setDoc(doc(asApEditor(), 'notificationSettings', AP_EDITOR), settings(BISHOP)),
      )
    })

    /*
     * Der Kern: Die Marken des Versands gehören dem Versand. Wer sie
     * zurückstellen könnte, liesse sich dieselbe Nachricht beliebig oft
     * schicken.
     */
    it('die Marken des Versands lassen sich nicht selbst setzen', async () => {
      await assertFails(
        setDoc(doc(asApEditor(), 'notificationSettings', AP_EDITOR), {
          ...settings(AP_EDITOR),
          impulsSentAt: new Date('2020-01-01'),
        }),
      )
      await assertFails(
        setDoc(doc(asApEditor(), 'notificationSettings', AP_EDITOR), {
          ...settings(AP_EDITOR),
          meetingsNotified: [],
        }),
      )
      await assertFails(
        setDoc(doc(asApEditor(), 'notificationSettings', AP_EDITOR), {
          ...settings(AP_EDITOR),
          apNotified: [],
        }),
      )
    })

    it('die Marken des Versands lassen sich auch nicht nachträglich ändern', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), 'notificationSettings', AP_VIEWER), {
          ...settings(AP_VIEWER),
          impulsSentAt: new Date('2026-08-10T06:00:00Z'),
          agendaSentAt: new Date('2026-08-10T06:00:00Z'),
          meetingsNotified: ['sitzung-1'],
          apNotified: ['ap-1'],
        })
      })

      await assertFails(
        updateDoc(doc(asApViewer(), 'notificationSettings', AP_VIEWER), {
          impulsSentAt: new Date('2020-01-01'),
        }),
      )
      await assertFails(
        updateDoc(doc(asApViewer(), 'notificationSettings', AP_VIEWER), {
          meetingsNotified: [],
        }),
      )
      await assertFails(
        updateDoc(doc(asApViewer(), 'notificationSettings', AP_VIEWER), {
          apNotified: [],
        }),
      )
      // Die eigenen Felder bleiben daneben ganz normal änderbar.
      await assertSucceeds(
        updateDoc(doc(asApViewer(), 'notificationSettings', AP_VIEWER), {
          impuls: { on: true, mode: 'daily', weekday: 1, time: '07:30' },
        }),
      )
    })

    it('wer noch auf Freigabe wartet, stellt nichts ein', async () => {
      await assertFails(
        setDoc(doc(asPending(), 'notificationSettings', PENDING), settings(PENDING)),
      )
    })
  })
})

/* ------------------------------------------------------------------ */

/*
 * Der AP-Kalender ist der einzige Bereich, der über die Bischofschaft
 * hinaus geteilt wird – seit der Plan unter `/ap` öffentlich ist, sogar
 * ohne jede Anmeldung. Die Regeln müssen deshalb zwei Dinge zugleich
 * leisten: den Kalender öffnen und alles andere zuhalten. Genau das prüfen
 * die folgenden Tests – und zwar in beide Richtungen, denn ein Zugang, der
 * versehentlich die Mitgliederliste mitbringt, wäre der teuerste Fehler in
 * dieser Datenbank. Was ohne Konto offensteht und was nicht, steht zuunterst
 * unter «Der Plan steht offen».
 */
describe('Aktivitäten AP', () => {
  it('lässt beide AP-Rollen den Kalender lesen', async () => {
    for (const as of [asApEditor, asApViewer]) {
      await assertSucceeds(getDocs(collection(as(), 'apActivities')))
      await assertSucceeds(getDoc(doc(as(), 'apActivities', 'aktivitaet-1')))
      await assertSucceeds(getDocs(collection(as(), 'apMonths')))
    }
  })

  it('lässt die schreibende AP-Rolle Termine anlegen und ändern', async () => {
    await assertSucceeds(
      setDoc(doc(asApEditor(), 'apActivities', 'aktivitaet-2'), {
        date: '2026-01-14',
        endDate: null,
        kind: 'activity',
        title: 'Gamenight',
      }),
    )
    await assertSucceeds(
      updateDoc(doc(asApEditor(), 'apActivities', 'aktivitaet-1'), { title: 'Klettern' }),
    )
    await assertSucceeds(
      setDoc(
        doc(asApEditor(), 'apMonths', '2026-02'),
        { month: '2026-02', leadership: 'Leitung Priester' },
        { merge: true },
      ),
    )
    await assertSucceeds(deleteDoc(doc(asApEditor(), 'apActivities', 'aktivitaet-2')))
  })

  it('verwehrt der lesenden AP-Rolle jedes Schreiben', async () => {
    await assertFails(
      updateDoc(doc(asApViewer(), 'apActivities', 'aktivitaet-1'), { title: 'Umbenannt' }),
    )
    await assertFails(
      setDoc(doc(asApViewer(), 'apActivities', 'neu'), { date: '2026-03-04', kind: 'activity' }),
    )
    await assertFails(deleteDoc(doc(asApViewer(), 'apActivities', 'aktivitaet-1')))
    await assertFails(
      setDoc(doc(asApViewer(), 'apMonths', '2026-03'), { month: '2026-03', leadership: 'Versuch' }),
    )
  })

  it('hält beide AP-Rollen von allem Übrigen fern', async () => {
    for (const as of [asApEditor, asApViewer]) {
      await assertFails(getDocs(collection(as(), 'members')))
      await assertFails(getDoc(doc(as(), 'members', 'mitglied-1')))
      await assertFails(getDoc(doc(as(), 'agendaItems', 'offen')))
      await assertFails(getDocs(collection(as(), 'talks')))
      await assertFails(getDoc(doc(as(), 'sacramentMeetings', '2026-08-09')))
      await assertFails(getDocs(collection(as(), 'prayers')))
      await assertFails(getDocs(collection(as(), 'callings')))
      await assertFails(getDocs(collection(as(), 'notes')))
      // Der Putzplan nicht: Er ist öffentlich (siehe «Der Putzplan steht offen»).
      await assertFails(getDocs(collection(as(), 'monthlyDuties')))
      await assertFails(getDocs(collection(as(), 'meetings')))
      // Die Benutzerliste bleibt zu – das eigene Profil bleibt lesbar.
      await assertFails(getDocs(collection(as(), 'users')))
      await assertFails(getDoc(doc(as(), 'users', BISHOP)))
    }
    await assertSucceeds(getDoc(doc(asApEditor(), 'users', AP_EDITOR)))
  })

  /*
   * Bei den Kalender-Abos verläuft die Grenze zwischen Lesen und Schreiben.
   *
   * Lesen darf beides, was den Plan sieht: Wer ihn ansehen darf, darf ihn
   * sich auch in den eigenen Kalender holen, und dafür braucht er den Link.
   * Vergeben, widerrufen und löschen bleibt dem Schreibrecht – ein Link
   * trägt die Berechtigung im Token, und wer bloss zusieht, soll keine neuen
   * ausstellen und keine bestehenden abschalten können.
   */
  describe('Kalender-Abos', () => {
    it('lässt die schreibende AP-Rolle Links lesen und vergeben', async () => {
      await assertSucceeds(getDocs(collection(asApEditor(), 'calendarFeeds')))
      await assertSucceeds(
        setDoc(doc(asApEditor(), 'calendarFeeds', 'abo-neu'), {
          token: 'noch-ein-token',
          label: 'Jugendführung',
          kinds: ['special'],
          active: true,
        }),
      )
      await assertSucceeds(
        updateDoc(doc(asApEditor(), 'calendarFeeds', 'abo-neu'), { active: false }),
      )
      await assertSucceeds(deleteDoc(doc(asApEditor(), 'calendarFeeds', 'abo-neu')))
    })

    it('lässt die nur lesende AP-Rolle bestehende Links lesen', async () => {
      // Damit sie sich einen kopieren und im eigenen Kalender einrichten kann.
      await assertSucceeds(getDocs(collection(asApViewer(), 'calendarFeeds')))
      await assertSucceeds(getDoc(doc(asApViewer(), 'calendarFeeds', 'abo-berater')))
    })

    it('lässt die nur lesende AP-Rolle keine Links ausstellen oder abschalten', async () => {
      await assertFails(
        setDoc(doc(asApViewer(), 'calendarFeeds', 'versuch'), {
          token: 'selbst-gemacht',
          label: 'Versuch',
          active: true,
        }),
      )
      await assertFails(
        updateDoc(doc(asApViewer(), 'calendarFeeds', 'abo-berater'), { active: false }),
      )
      // Auch nicht bloss umbenennen – Schreiben ist Schreiben.
      await assertFails(
        updateDoc(doc(asApViewer(), 'calendarFeeds', 'abo-berater'), { label: 'Meiner' }),
      )
      await assertFails(deleteDoc(doc(asApViewer(), 'calendarFeeds', 'abo-berater')))
    })

    it('lässt den Vollzugriff die Links ebenfalls führen', async () => {
      await assertSucceeds(getDocs(collection(asBishop(), 'calendarFeeds')))
      await assertSucceeds(
        updateDoc(doc(asSecretary(), 'calendarFeeds', 'abo-berater'), { label: 'Berater AP' }),
      )
    })

    it('gibt wartenden und angemeldeten Fremden gar nichts', async () => {
      await assertFails(getDocs(collection(asPending(), 'calendarFeeds')))
      await assertFails(getDoc(doc(asPending(), 'calendarFeeds', 'abo-berater')))
      await assertFails(getDocs(collection(asAnonymous(), 'calendarFeeds')))
      await assertFails(getDoc(doc(asAnonymous(), 'calendarFeeds', 'abo-berater')))
    })

    it('lässt Nichtangemeldete kein Token über eine Abfrage erraten', async () => {
      // Der Weg, den die Function geht – aber ohne Dienstkonto verschlossen.
      await assertFails(
        getDocs(
          query(collection(asAnonymous(), 'calendarFeeds'), where('token', '==', 'geheimes-token')),
        ),
      )
      await assertFails(
        getDocs(
          query(collection(asPending(), 'calendarFeeds'), where('token', '==', 'geheimes-token')),
        ),
      )
    })
  })

  it('lässt die AP-Rollen die Einstellungen lesen, aber nicht ändern', async () => {
    // Der Name der Gemeinde steht in der Kopfzeile der App.
    await assertSucceeds(getDoc(doc(asApViewer(), 'settings', 'app')))
    await assertFails(setDoc(doc(asApEditor(), 'settings', 'app'), { wardName: 'Anders' }))
  })

  it('lässt ein wartendes Konto den Plan lesen, aber nichts daran ändern', async () => {
    // Lesen darf ihn jeder – auch ohne Konto. Ein wartendes Konto deshalb
    // erst recht; die Schranke steht beim Schreiben.
    await assertSucceeds(getDocs(collection(asPending(), 'apActivities')))
    await assertFails(
      setDoc(doc(asPending(), 'apActivities', 'versuch'), { date: '2026-01-07', kind: 'activity' }),
    )
  })

  it('lässt den Vollzugriff den Kalender ebenfalls führen', async () => {
    await assertSucceeds(getDocs(collection(asBishop(), 'apActivities')))
    await assertSucceeds(
      updateDoc(doc(asSecretary(), 'apActivities', 'aktivitaet-1'), { title: 'Bouldern' }),
    )
  })

  it('hindert eine AP-Rolle daran, sich selbst mehr Rechte zu geben', async () => {
    await assertFails(updateDoc(doc(asApEditor(), 'users', AP_EDITOR), { role: 'bishop' }))
    await assertFails(updateDoc(doc(asApViewer(), 'users', AP_VIEWER), { role: 'ap_editor' }))
    // Auch nicht bei jemand anderem.
    await assertFails(updateDoc(doc(asApEditor(), 'users', PENDING), { role: 'secretary' }))
  })

  /*
   * Der Plan steht offen – und sonst nichts.
   *
   * `/ap` ist die eine Seite, die ohne Anmeldung erreichbar ist: das
   * Anschlagbrett der AP's. Das ist eine Entscheidung der Bischofschaft und
   * hier bloss festgehalten. Die Tests darunter prüfen deshalb beides, und
   * das zweite ist das wichtigere: Was offensteht, ist der Plan – nicht die
   * Tür daneben.
   */
  describe('Der Plan steht offen', () => {
    it('lässt jeden ohne Anmeldung den Plan lesen', async () => {
      await assertSucceeds(getDocs(collection(asAnonymous(), 'apActivities')))
      await assertSucceeds(getDoc(doc(asAnonymous(), 'apActivities', 'aktivitaet-1')))
      await assertSucceeds(getDocs(collection(asAnonymous(), 'apMonths')))
      await assertSucceeds(getDoc(doc(asAnonymous(), 'apMonths', '2026-01')))
    })

    it('lässt ohne Anmeldung nichts daran ändern', async () => {
      await assertFails(
        setDoc(doc(asAnonymous(), 'apActivities', 'eingeschmuggelt'), {
          date: '2026-04-01',
          kind: 'activity',
          title: 'Von aussen',
        }),
      )
      await assertFails(
        updateDoc(doc(asAnonymous(), 'apActivities', 'aktivitaet-1'), { title: 'Umbenannt' }),
      )
      await assertFails(deleteDoc(doc(asAnonymous(), 'apActivities', 'aktivitaet-1')))
      await assertFails(
        setDoc(doc(asAnonymous(), 'apMonths', '2026-05'), {
          month: '2026-05',
          leadership: 'Von aussen',
        }),
      )
    })

    it('gibt ohne Anmeldung ausser den beiden Plänen gar nichts heraus', async () => {
      // Die eigentliche Zusage: Die Pläne sind offen, die Gemeinde ist es nicht.
      for (const name of [
        'members',
        'users',
        'callings',
        'agendaItems',
        'meetings',
        'notes',
        'talks',
        'prayers',
        'sacramentMeetings',
        'announcementSeries',
        'monthlyDuties',
        'impulseItems',
        'calendarFeeds',
        'accessLog',
      ]) {
        await assertFails(getDocs(collection(asAnonymous(), name)))
      }
      // Auch die Einstellungen nicht: Der Gemeindename in der Kopfzeile ist
      // kein Grund, den Rest davon der Öffentlichkeit hinzulegen. Die Seiten
      // schreiben dort «Aktivitätenplan» bzw. «Putzplan» und kommen ohne aus.
      await assertFails(getDoc(doc(asAnonymous(), 'settings', 'app')))
    })
  })
})

/* ------------------------------------------------------------------ */

/*
 * Der Putzplan steht offen – lesen ja, ändern nein.
 *
 * Der ausgedruckte Plan hängt am Anschlagbrett, sein QR-Code führt auf
 * `/putzplan`. Wer davor steht, soll ihn ohne Konto lesen können – geändert
 * wird er weiterhin nur mit Vollzugriff. Dass sonst nichts mitkommt, prüft
 * «gibt ohne Anmeldung ausser den beiden Plänen gar nichts heraus».
 */
describe('Der Putzplan steht offen', () => {
  it('lässt jeden ohne Anmeldung den Putzplan lesen', async () => {
    await assertSucceeds(getDocs(collection(asAnonymous(), 'cleaningWeeks')))
    await assertSucceeds(getDoc(doc(asAnonymous(), 'cleaningWeeks', '2026-06-29')))
  })

  it('lässt jeden die Gruppeneinteilung lesen – eingeteilt wird nur mit Vollzugriff', async () => {
    await assertSucceeds(getDocs(collection(asAnonymous(), 'cleaningGroups')))
    await assertSucceeds(getDoc(doc(asAnonymous(), 'cleaningGroups', '2')))
    await assertSucceeds(
      setDoc(doc(asSecretary(), 'cleaningGroups', '3'), { number: 3, entries: [] }),
    )
    for (const as of [asAnonymous, asPending, asApEditor, asAssistant]) {
      await assertFails(
        updateDoc(doc(as(), 'cleaningGroups', '2'), { entries: [] }),
      )
      await assertFails(setDoc(doc(as(), 'cleaningGroups', '11'), { number: 11, entries: [] }))
      await assertFails(deleteDoc(doc(as(), 'cleaningGroups', '2')))
    }
  })

  it('lässt ohne Anmeldung nichts daran ändern', async () => {
    await assertFails(
      setDoc(doc(asAnonymous(), 'cleaningWeeks', '2026-07-06'), {
        startDate: '2026-07-06',
        endDate: '2026-07-11',
        group: 'Gruppe 3',
        team: 'Von aussen',
      }),
    )
    await assertFails(
      updateDoc(doc(asAnonymous(), 'cleaningWeeks', '2026-06-29'), { team: 'Umbenannt' }),
    )
    await assertFails(deleteDoc(doc(asAnonymous(), 'cleaningWeeks', '2026-06-29')))
  })

  it('lässt Konten ohne Vollzugriff lesen, aber nicht schreiben', async () => {
    for (const as of [asApEditor, asApViewer, asAssistant, asMusicAssistant, asPending]) {
      await assertSucceeds(getDocs(collection(as(), 'cleaningWeeks')))
      await assertFails(updateDoc(doc(as(), 'cleaningWeeks', '2026-06-29'), { team: 'Getauscht' }))
      await assertFails(deleteDoc(doc(as(), 'cleaningWeeks', '2026-06-29')))
    }
  })

  /*
   * Die Erinnerungen ohne Konto (`cleaningReminders`) schreibt allein die
   * Function `putzplan-erinnerung` mit dem Dienstkonto. Darin stehen die
   * Adressen der Geräte – an die kommt in der App niemand heran, auch nicht
   * das Administrator-Konto.
   */
  it('hält die Erinnerungen ohne Konto für alle geschlossen', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'cleaningReminders', 'geraet-1'), {
        token: 'adresse-1',
        group: 5,
        day: -1,
        time: '18:00',
      })
    })
    for (const as of [asAnonymous, asPending, asAssistant, asApViewer, asSecretary, asBishop]) {
      await assertFails(getDocs(collection(as(), 'cleaningReminders')))
      await assertFails(getDoc(doc(as(), 'cleaningReminders', 'geraet-1')))
      await assertFails(
        setDoc(doc(as(), 'cleaningReminders', 'geraet-2'), {
          token: 'adresse-2',
          group: 1,
          day: 0,
          time: '08:00',
        }),
      )
      await assertFails(deleteDoc(doc(as(), 'cleaningReminders', 'geraet-1')))
    }
  })
})

/* ------------------------------------------------------------------ */

/*
 * Das Zugriffsprotokoll.
 *
 * Es hat als einzige Sammlung eine Regel, die es sonst nirgends gibt: Jedes
 * angemeldete Konto darf hineinschreiben – auch ein wartendes, denn dass
 * jemand sich anmeldet und nichts zu sehen bekommt, ist die interessanteste
 * Zeile darin. Lesen darf dafür nur der Administrator, und niemand darf einen
 * Eintrag auf einen fremden Namen legen oder einen bestehenden umschreiben.
 *
 * Die Konten hier tragen ihre E-Mail im Token: Die Regel vergleicht sie mit
 * der im Eintrag, damit sich niemand fremde Spuren ausdenken kann.
 */
describe('Zugriffsprotokoll', () => {
  const withEmail = (uid) =>
    testEnv.authenticatedContext(uid, { email: `${uid}@example.ch` }).firestore()

  const entry = (uid, extra = {}) => ({
    kind: 'session',
    uid,
    email: `${uid}@example.ch`,
    displayName: 'Wer auch immer',
    at: new Date('2026-08-12T08:00:00Z'),
    endedAt: new Date('2026-08-12T08:00:00Z'),
    views: 1,
    ...extra,
  })

  it('lässt allein den Administrator das Protokoll lesen', async () => {
    await assertSucceeds(getDocs(collection(asBishop(), 'accessLog')))
    await assertSucceeds(getDoc(doc(asBishop(), 'accessLog', 'besuch-sekretaer')))
  })

  it('gibt es niemandem sonst – auch nicht der übrigen Bischofschaft', async () => {
    for (const as of [asCounselor1, asCounselor2, asSecretary, asApEditor, asApViewer]) {
      await assertFails(getDocs(collection(as(), 'accessLog')))
      await assertFails(getDoc(doc(as(), 'accessLog', 'besuch-sekretaer')))
    }
    await assertFails(getDocs(collection(asPending(), 'accessLog')))
    await assertFails(getDocs(collection(asAnonymous(), 'accessLog')))
  })

  it('lässt jedes angemeldete Konto seinen eigenen Zugriff festhalten', async () => {
    await assertSucceeds(
      setDoc(doc(withEmail(SECRETARY), 'accessLog', 'neu-sekretaer'), entry(SECRETARY)),
    )
    // Auch ein wartendes Konto: Es sieht nichts, aber es war da.
    await assertSucceeds(
      setDoc(doc(withEmail(PENDING), 'accessLog', 'neu-wartend'), entry(PENDING)),
    )
  })

  it('lässt Nichtangemeldete gar nichts schreiben', async () => {
    await assertFails(setDoc(doc(asAnonymous(), 'accessLog', 'neu-anonym'), entry('irgendwer')))
  })

  it('hindert jeden daran, einen Eintrag auf einen fremden Namen zu legen', async () => {
    // Fremde UID …
    await assertFails(setDoc(doc(withEmail(SECRETARY), 'accessLog', 'gefaelscht-1'), entry(BISHOP)))
    // … und die eigene UID mit fremder Adresse.
    await assertFails(
      setDoc(
        doc(withEmail(SECRETARY), 'accessLog', 'gefaelscht-2'),
        entry(SECRETARY, { email: 'bischof@example.ch' }),
      ),
    )
  })

  it('lässt den eigenen laufenden Besuch fortschreiben', async () => {
    await assertSucceeds(
      updateDoc(doc(withEmail(SECRETARY), 'accessLog', 'besuch-sekretaer'), {
        endedAt: new Date('2026-08-11T19:45:00Z'),
        views: 8,
        city: 'Burgdorf',
      }),
    )
  })

  it('lässt niemanden den Besuch eines anderen anfassen', async () => {
    await assertFails(
      updateDoc(doc(withEmail(COUNSELOR1), 'accessLog', 'besuch-sekretaer'), { views: 99 }),
    )
  })

  it('lässt einen Besuch nicht auf ein anderes Konto oder einen anderen Beginn umschreiben', async () => {
    const ref = () => doc(withEmail(SECRETARY), 'accessLog', 'besuch-sekretaer')
    await assertFails(updateDoc(ref(), { uid: BISHOP }))
    await assertFails(updateDoc(ref(), { email: 'bischof@example.ch' }))
    await assertFails(updateDoc(ref(), { at: new Date('2020-01-01T00:00:00Z') }))
    // Auch nicht in eine Änderung verwandeln, um sie danach zu überschreiben.
    await assertFails(updateDoc(ref(), { kind: 'change' }))
  })

  it('lässt eine festgehaltene Änderung nicht nachträglich umschreiben', async () => {
    await assertFails(
      updateDoc(doc(withEmail(SECRETARY), 'accessLog', 'aenderung-sekretaer'), {
        label: 'Etwas ganz anderes',
      }),
    )
  })

  it('lässt allein den Administrator aufräumen', async () => {
    await assertFails(deleteDoc(doc(withEmail(SECRETARY), 'accessLog', 'aenderung-sekretaer')))
    await assertFails(deleteDoc(doc(withEmail(BISHOP), 'accessLog', 'aenderung-sekretaer')))
    await assertSucceeds(deleteDoc(doc(asBishop(), 'accessLog', 'aenderung-sekretaer')))
  })
})
