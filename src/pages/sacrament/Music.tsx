import { useCallback, useId, useMemo, useState, type ReactNode } from 'react'
import { CalendarRange, FileDown, Mic, Music2, Plus } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useData } from '@/contexts/DataContext'
import { useToast } from '@/contexts/ToastContext'
import { useAllSacramentMeetings, useTalks } from '@/hooks/useFirestore'
import { useUrlState } from '@/hooks/useUrlState'
import { MemberPicker } from '@/components/ui/Pickers'
import { HymnField } from '@/components/sacrament/HymnField'
import { MusicExportDialog } from '@/components/sacrament/MusicExport'
import { MusicPersonField } from '@/components/sacrament/MusicPersonField'
import { ReorderControls, useReorder, type ReorderRow } from '@/components/sacrament/Reorder'
import { ConflictNotice, SectionHeader, useSacrament } from '@/components/sacrament/SacramentLayout'
import { SundayProgramBadge } from '@/components/sacrament/SundayProgram'
import { useAutoDraft } from '@/components/sacrament/useDraft'
import { formatDateLong } from '@/lib/dates'
import {
  hymnLines,
  MUSIC_ROLE_LABELS,
  MUSIC_ROLE_PLURAL,
  MUSIC_ROLE_VERB,
  MUSIC_ROLES,
  scheduledMusicPeople,
  sundaysOf,
  type MusicRow,
} from '@/lib/musicRoles'
import { cn } from '@/lib/utils'
import { sundayProgram } from '@/lib/sunday'
import { formatHymn } from '@/services/hymns'
import {
  buildProgram,
  fixedHymnsOf,
  intermediateHymnsOf,
  newIntermediateHymn,
  newMusicalNumber,
  plannedTalksFor,
  replaceInList,
  saveProgramPlacement,
  saveSacramentMeeting,
  talksForDate,
  type ProgramEntry,
} from '@/services/sacrament'
import {
  HYMN_SLOTS,
  HYMN_SLOT_LABELS,
  INTERMEDIATE_HYMN_LABEL,
  type HymnChoice,
  type HymnSlot,
  type IntermediateHymn,
  type MusicalNumber,
} from '@/lib/types'

interface MusicDraft {
  /** Die drei festen Lieder: Anfang, Abendmahl, Schluss */
  hymns: Partial<Record<HymnSlot, HymnChoice>>
  /** Die Zwischenlieder – keines, eines oder mehrere */
  intermediates: IntermediateHymn[]
  numbers: MusicalNumber[]
}

/** Ein angelegtes Zwischenlied, dessen Felder gerade leer sind. */
const BLANK_HYMN: HymnChoice = { number: null, code: '', title: '' }

/**
 * Musik einer Abendmahlsversammlung.
 *
 * Zuoberst stehen die beiden, die sie tragen: **ein** Organist und **ein**
 * Dirigent je Sonntag, beide für die ganze Versammlung. Darunter die drei
 * Lieder, die immer dazugehören (Anfang, Abendmahl, Schluss), und der Teil
 * **zwischen den Ansprachen**: beliebig viele Zwischenlieder und
 * Musikeinlagen, mit den Mitgliedern, die vortragen. Dort stehen sie in der
 * Folge der Versammlung, die Ansprachen dazwischen – und lassen sich mit den
 * Pfeilen oder durch Ziehen an ihren Platz schieben. Dieselbe Reihenfolge
 * zeigt «Leitung».
 *
 * Über allem liegt ein Filter: Wer eine Person wählt, sieht statt des einen
 * Sonntags deren sämtliche Sonntage mit den Liedern – die Antwort auf «wann
 * bin ich eingeteilt?». Er steht auch dem offen, der bloss nachschaut.
 * Denselben Ausschnitt gibt der Knopf **Exportieren** aufs Papier.
 *
 * Gespeichert wird laufend, wie überall in diesem Bereich: kurz nach der
 * letzten Eingabe und spätestens beim Verlassen der Seite.
 */
export function Music() {
  const { date, setDate, meeting } = useSacrament()
  const { canEditSacramentArea, canSeeSacramentArea } = useAuth()
  const { membersById, settings } = useData()
  const { data: meetings } = useAllSacramentMeetings()
  const { data: talks } = useTalks(400)
  const toast = useToast()
  const filterId = useId()

  /* Die gewählte Person steht in der Adresse – so führt «Zurück» dorthin
     zurück, wo man war (siehe `hooks/useUrlState`). */
  const [filter, setFilter] = useUrlState<string>('person', '')
  const [exportOpen, setExportOpen] = useState(false)

  /*
   * Eine Assistenz kann diesen Bereich auch bloss zum Nachschauen haben
   * (siehe `AuthContext`). Dann steht alles da, was dasteht – wer spielt,
   * wer dirigiert und alle Lieder –, nur ohne die Knöpfe, die etwas daran
   * ändern. Filter und Ausdruck bleiben offen: Beide lesen bloss.
   */
  const readOnly = !canEditSacramentArea('music')

  /*
   * Geschrieben wird, was dasteht – auch das eben angelegte, noch leere
   * Zwischenlied und die leere Musikeinlage. Sie beim Speichern wegzulassen
   * hiesse, sie eine Sekunde nach dem Anlegen wieder verschwinden zu lassen.
   *
   * Das eine Zwischenlied früherer Fassungen steht bereits in der Liste
   * (siehe `intermediateHymnsOf`); mit dem ersten Speichern wandert es
   * dorthin, und an seinem Platz im Ablauf ändert sich nichts.
   */
  const draft = useAutoDraft<MusicDraft>(
    {
      hymns: fixedHymnsOf(meeting?.hymns),
      intermediates: intermediateHymnsOf(meeting),
      numbers: meeting?.musicalNumbers ?? [],
    },
    (value) =>
      saveSacramentMeeting(date, {
        hymns: value.hymns,
        intermediateHymns: value.intermediates,
        musicalNumbers: value.numbers,
      }),
    { onError: () => toast.error('Speichern fehlgeschlagen.') },
  )

  const current = draft.value

  /** Der heutige Name eines Mitglieds – er gewinnt über den am Sonntag. */
  const resolveName = useCallback(
    (id: string) => {
      const member = membersById.get(id)
      return member ? `${member.firstName} ${member.lastName}` : undefined
    },
    [membersById],
  )

  /** Zur Wahl steht, wer irgendwann einmal eingeteilt ist – sonst niemand. */
  const people = useMemo(
    () => scheduledMusicPeople(meetings, MUSIC_ROLES, resolveName),
    [meetings, resolveName],
  )

  const chosen = people.find((entry) => entry.key === filter) ?? null
  const filtered = useMemo(
    () => (chosen ? sundaysOf(meetings, [chosen.key], resolveName) : []),
    [chosen, meetings, resolveName],
  )

  const setHymn = (slot: HymnSlot, choice: HymnChoice | undefined) => {
    const hymnChoices = { ...current.hymns }
    // Firestore lehnt `undefined` ab – ein geleertes Lied wird deshalb
    // aus dem Objekt entfernt statt auf `undefined` gesetzt.
    if (choice) hymnChoices[slot] = choice
    else delete hymnChoices[slot]
    draft.set({ ...current, hymns: hymnChoices })
  }

  const changeNumbers = (next: MusicalNumber[]) => draft.set({ ...current, numbers: next })

  /*
   * Ein geleertes Feld entfernt das Zwischenlied nicht: Wer die Nummer
   * löscht, um eine andere einzutippen, soll die Zeile behalten. Weg ist es
   * über den Papierkorb.
   */
  const changeIntermediate = (hymn: IntermediateHymn, next: HymnChoice | undefined) =>
    draft.set({
      ...current,
      intermediates: replaceInList(current.intermediates, { ...(next ?? BLANK_HYMN), id: hymn.id }),
    })

  /*
   * Löschen ohne Rückfrage, aber mit Reue: «Rückgängig» in der Meldung stellt
   * den Stand von unmittelbar vor dem Löschen wieder her.
   */
  const removeNumber = (entry: MusicalNumber) => {
    const before = current
    changeNumbers(current.numbers.filter((n) => n.id !== entry.id))
    toast.undo('Musikeinlage entfernt.', () => draft.set(before))
  }

  const removeIntermediate = (hymn: IntermediateHymn) => {
    const before = current
    draft.set({ ...current, intermediates: current.intermediates.filter((h) => h.id !== hymn.id) })
    toast.undo('Zwischenlied entfernt.', () => draft.set(before))
  }

  /* ---------------- Zwischen den Ansprachen ------------------------- */

  /*
   * Die Ansprachen stehen hier nur als Wegmarken: Zwischen ihnen wird
   * geschoben, sie selbst bleiben, wo sie sind – geordnet werden sie unter
   * «Ansprachen» und «Leitung». Wer die Ansprachen nicht sehen darf, sieht
   * ihre Plätze trotzdem, nur ohne Namen.
   */
  const canSeeTalks = canSeeSacramentArea('talks')
  const sundayTalks = useMemo(
    () => (canSeeTalks ? talksForDate(talks, date) : []),
    [canSeeTalks, talks, date],
  )
  const planned = plannedTalksFor(date, meeting, settings.talksPerSunday)
  const programOrder = meeting?.programOrder

  /** Derselbe Ablauf wie unter «Leitung» – mit dem, was hier gerade erfasst wird. */
  const program = useMemo(
    () =>
      buildProgram(
        {
          intermediateHymns: current.intermediates,
          musicalNumbers: current.numbers,
          programOrder: programOrder ?? [],
        },
        sundayTalks,
        formatHymn,
        planned,
      ),
    [current.intermediates, current.numbers, programOrder, sundayTalks, planned],
  )

  const hasExtras = program.some((entry) => entry.kind === 'hymn' || entry.kind === 'music')

  /*
   * Geschoben wird sofort geschrieben und nicht erst mit dem Entwurf – wie
   * unter «Leitung». Die Reihenfolge ist ein eigenes Feld; ein Entwurf
   * darüber käme jedem Verschieben auf dem anderen Gerät in die Quere.
   */
  const reorder = useReorder(
    program,
    (entry) => entry.key,
    (next) => {
      void saveProgramPlacement(
        date,
        next.map((entry) => entry.key),
        sundayTalks,
      ).catch((error: unknown) => {
        console.error(error)
        toast.error('Reihenfolge konnte nicht gespeichert werden.')
      })
    },
  )

  const intermediateById = new Map(current.intermediates.map((hymn) => [hymn.id, hymn]))
  const numberById = new Map(current.numbers.map((entry) => [entry.id, entry]))
  const hymnCount = program.filter((entry) => entry.kind === 'hymn').length

  /**
   * Einen Sonntag aus der gefilterten Liste öffnen – und den Filter lösen.
   *
   * Beides in einem Schritt: Sonntag und Filter stehen in derselben
   * Adresse, und zwei getrennte Aufrufe gingen vom selben Stand aus – der
   * zweite überschriebe den ersten (siehe `setDate` in `SacramentLayout`).
   */
  const open = (next: Date) => setDate(next, (params) => params.delete('person'))

  return (
    <>
      <SectionHeader
        title="Musik"
        actions={
          <button type="button" className="btn-secondary" onClick={() => setExportOpen(true)}>
            <FileDown className="size-4" aria-hidden />
            Exportieren
          </button>
        }
      />

      {/* Der Filter steht unter dem Datum und über allem Übrigen: Er
          entscheidet, ob hier ein Sonntag steht oder die Sonntage einer
          Person. Am Telefon liegt der Hinweis unter dem Feld, ab dem Tablet
          daneben – dafür der Umbruch und die Mindestbreiten. */}
      <div className="no-print card mb-4 flex flex-wrap items-end gap-x-4 gap-y-2 p-3">
        <div className="min-w-56 flex-1">
          <label className="label" htmlFor={filterId}>
            Organist oder Dirigent
          </label>
          <select
            id={filterId}
            className="input"
            /* Nicht `filter` selbst: Steht in der Adresse noch der
               Schlüssel von jemandem, der inzwischen nirgends mehr
               eingeteilt ist, gäbe es dazu keinen Eintrag – und das Feld
               stünde leer statt auf «Alle». */
            value={chosen?.key ?? ''}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="">Alle – dieser Sonntag</option>
            {MUSIC_ROLES.map((role) => {
              const group = people.filter((entry) => entry.role === role)
              if (group.length === 0) return null
              return (
                <optgroup key={role} label={MUSIC_ROLE_PLURAL[role]}>
                  {group.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.name}
                    </option>
                  ))}
                </optgroup>
              )
            })}
          </select>
        </div>
        <p className="hint mt-0 min-w-48 flex-1">
          {chosen
            ? `Alle Sonntage, an denen ${chosen.name} ${MUSIC_ROLE_VERB[chosen.role]}.`
            : 'Eine Person wählen, um deren Sonntage und Lieder zu sehen.'}
        </p>
      </div>

      {chosen ? (
        <PersonSundays rows={filtered} name={chosen.name} onOpen={open} />
      ) : (
        <>
          {draft.conflict && <ConflictNotice onDiscard={draft.reset} />}

          {/* Zwei Angaben derselben Art – am Telefon untereinander, ab dem
              Tablet nebeneinander. Wie die beiden Gebetsplätze. */}
          <div className="mb-4 grid items-start gap-4 md:grid-cols-2">
            {MUSIC_ROLES.map((role) => (
              <section key={role} className="card p-4">
                <h3 className="mb-3 text-sm font-semibold">{MUSIC_ROLE_LABELS[role]}</h3>
                <MusicPersonField role={role} date={date} meeting={meeting} readOnly={readOnly} />
              </section>
            ))}
          </div>

          <section className="card mb-4 space-y-3 p-4">
            <h3 className="text-sm font-semibold">Gemeindelieder</h3>
            {HYMN_SLOTS.map((slot) => (
              <HymnField
                key={slot}
                label={HYMN_SLOT_LABELS[slot]}
                value={current.hymns[slot]}
                onChange={(next) => setHymn(slot, next)}
                readOnly={readOnly}
                hint={
                  slot === 'sacrament'
                    ? 'Das Abendmahlslied handelt vom Erlöser und seinem Opfer.'
                    : undefined
                }
              />
            ))}
          </section>

          <section className="card p-4">
            <div className="mb-3">
              <h3 className="text-sm font-semibold">Zwischen den Ansprachen</h3>
              <p className="hint">
                {readOnly
                  ? 'Zwischenlieder und Musikeinlagen in der Folge der Versammlung.'
                  : 'Zwischenlieder und Musikeinlagen – mit den Pfeilen oder durch Ziehen an ihren Platz zwischen den Ansprachen schieben.'}
              </p>
            </div>

            {!hasExtras ? (
              <p className="flex items-center gap-2 py-3 text-sm text-slate-500 dark:text-slate-400">
                <Music2 className="size-4" aria-hidden />
                Kein Zwischenlied und keine Musikeinlage vorgesehen.
              </p>
            ) : (
              <ol className="space-y-2">
                {program.map((entry, index) => {
                  const { dragProps, dragging, dropTarget } = reorder.row(entry.key)
                  const id = entry.key.slice(entry.key.indexOf(':') + 1)
                  const hymn = entry.kind === 'hymn' ? intermediateById.get(id) : undefined
                  const number = entry.kind === 'music' ? numberById.get(id) : undefined

                  /* Eine Ansprache: Wegmarke, nicht verschiebbar – aber ein
                     Ziel zum Ablegen. */
                  if (!hymn && !number) {
                    return (
                      <TalkMarker
                        key={entry.key}
                        entry={entry}
                        showName={canSeeTalks}
                        dragProps={readOnly ? undefined : dragProps}
                        dropTarget={dropTarget}
                      />
                    )
                  }

                  const hymnIndex = program
                    .slice(0, index + 1)
                    .filter((item) => item.kind === 'hymn').length
                  const label = hymn
                    ? hymnCount > 1
                      ? `${hymnIndex}. ${INTERMEDIATE_HYMN_LABEL}`
                      : INTERMEDIATE_HYMN_LABEL
                    : 'Musikeinlage'

                  return (
                    <li
                      key={entry.key}
                      {...(readOnly ? {} : dragProps)}
                      className={cn(
                        'flex items-start gap-2 rounded-lg transition',
                        dragging && 'opacity-40',
                        dropTarget && 'outline-brand-500 outline-2 outline-offset-2 outline-dashed',
                      )}
                    >
                      {!readOnly && (
                        <ReorderControls
                          label={label}
                          first={index === 0}
                          last={index === program.length - 1}
                          onMove={(delta) => reorder.move(index, delta)}
                          onGrab={() => reorder.grab(entry.key)}
                          onRemove={() =>
                            hymn ? removeIntermediate(hymn) : number && removeNumber(number)
                          }
                          removeLabel={`${label} entfernen`}
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        {hymn ? (
                          <HymnField
                            label={label}
                            value={hymn}
                            onChange={(next) => changeIntermediate(hymn, next)}
                            readOnly={readOnly}
                          />
                        ) : (
                          number && (
                            <MusicalNumberFields
                              entry={number}
                              label={label}
                              readOnly={readOnly}
                              onChange={(next) =>
                                changeNumbers(replaceInList(current.numbers, next))
                              }
                            />
                          )
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}

            {!readOnly && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() =>
                    draft.set({
                      ...current,
                      intermediates: [...current.intermediates, newIntermediateHymn()],
                    })
                  }
                >
                  <Plus className="size-3.5" aria-hidden />
                  Zwischenlied
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => changeNumbers([...current.numbers, newMusicalNumber()])}
                  title="Chor, Solo oder Instrumentalstück statt eines Gemeindeliedes"
                >
                  <Plus className="size-3.5" aria-hidden />
                  Musikeinlage
                </button>
              </div>
            )}
          </section>

          {draft.saving && (
            <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-400">
              Wird gespeichert …
            </p>
          )}
        </>
      )}

      {/* Bleibt eingehängt, auch wenn der Dialog zu ist: Beim Drucken
          schliesst er sich, das Blatt dahinter muss stehen bleiben. */}
      <MusicExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        date={date}
        meetings={meetings}
        preselect={chosen?.key ?? ''}
      />
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Zwischen den Ansprachen                                             */
/* ------------------------------------------------------------------ */

/**
 * Eine Ansprache im Ablauf – als Wegmarke zwischen der Musik.
 *
 * Verschieben lässt sie sich hier nicht, aber auf ihr ablegen: Wer ein
 * Zwischenlied von oben auf sie zieht, landet dahinter, wer von unten
 * zieht, davor (siehe `useReorder`). Ein noch offener Platz steht in Orange
 * da – sofern die Ansprachen überhaupt gesehen werden dürfen; sonst bleibt
 * es bei der Art des Platzes.
 */
function TalkMarker({
  entry,
  showName,
  dragProps,
  dropTarget,
}: {
  entry: ProgramEntry
  showName: boolean
  dragProps?: ReorderRow['dragProps']
  dropTarget: boolean
}) {
  return (
    <li
      {...dragProps}
      className={cn(
        'flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/60',
        dropTarget && 'outline-brand-500 outline-2 outline-offset-2 outline-dashed',
      )}
    >
      <Mic className="size-4 shrink-0 text-slate-400" aria-hidden />
      <span className="shrink-0 text-slate-500 dark:text-slate-400">{entry.label}</span>
      {showName && (
        <span
          className={cn(
            'min-w-0 truncate font-medium',
            !entry.title && 'text-amber-600 dark:text-amber-400',
          )}
        >
          {entry.title || 'noch offen'}
        </span>
      )}
    </li>
  )
}

/** Titel und Mitwirkende einer Musikeinlage. */
function MusicalNumberFields({
  entry,
  label,
  readOnly,
  onChange,
}: {
  entry: MusicalNumber
  label: string
  readOnly: boolean
  onChange: (next: MusicalNumber) => void
}) {
  const titleId = useId()
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      {readOnly ? (
        <p className="text-sm">
          <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>{' '}
          <span className="font-medium">
            {entry.title || <span className="text-slate-400">Ohne Titel</span>}
          </span>
        </p>
      ) : (
        <div>
          <label className="label" htmlFor={titleId}>
            {label}
          </label>
          <input
            id={titleId}
            className="input"
            value={entry.title}
            onChange={(event) => onChange({ ...entry, title: event.target.value })}
            placeholder="Titel des Stücks"
          />
        </div>
      )}

      <MemberPicker
        value={entry.memberIds}
        onChange={(next) => onChange({ ...entry, memberIds: next })}
        label="Wer trägt vor?"
        placeholder="Mitglied suchen …"
        readOnly={readOnly}
      />

      {readOnly ? (
        entry.performers && (
          <p className="text-sm text-slate-600 dark:text-slate-300">{entry.performers}</p>
        )
      ) : (
        <input
          className="input text-sm"
          value={entry.performers ?? ''}
          onChange={(event) => onChange({ ...entry, performers: event.target.value })}
          placeholder="Weitere Mitwirkende"
          aria-label={`Weitere Mitwirkende: ${label}`}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Die Sonntage einer Person                                           */
/* ------------------------------------------------------------------ */

/**
 * Was der Filter zeigt: jeder Sonntag dieser Person, mit den Liedern und mit
 * dem, wer sonst noch dran ist.
 *
 * Vergangene Sonntage bleiben stehen, nur zurückgenommen – die Frage lautet
 * «wann bin ich eingeteilt?», und die Antwort beginnt nicht bei null, bloss
 * weil ein Monat vorbei ist.
 */
function PersonSundays({
  rows,
  name,
  onOpen,
}: {
  rows: MusicRow[]
  name: string
  onOpen: (date: Date) => void
}) {
  const { hymnLabel } = useData()
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  if (rows.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-slate-500 dark:text-slate-400">
        Für {name} ist zurzeit kein Sonntag eingeteilt.
      </div>
    )
  }

  return (
    <section className="card">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <CalendarRange className="size-4 shrink-0 text-slate-400" aria-hidden />
        <h3 className="text-sm font-semibold">{name}</h3>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {rows.length} {rows.length === 1 ? 'Sonntag' : 'Sonntage'}
        </span>
      </header>

      <ul className="divide-list">
        {rows.map((row) => {
          const past = row.date < today
          const program = sundayProgram(row.date, row.meeting)
          const lines = hymnLines(row)
          return (
            <li key={row.dateKey} className={cn('px-4 py-3', past && 'opacity-60')}>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="text-left text-sm font-medium hover:underline"
                  onClick={() => onOpen(row.date)}
                  title="Diesen Sonntag öffnen"
                >
                  {formatDateLong(row.date)}
                </button>
                <SundayProgramBadge program={program} />
              </div>

              {/* Beschriftung und Wert – am Telefon untereinander, ab dem
                  Tablet in zwei Spalten. Wer und was stehen in derselben
                  Aufstellung: Es ist dieselbe Frage. */}
              <dl className="mt-1.5 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {MUSIC_ROLES.map((role) => {
                  const person = row.people[role]
                  if (!person) return null
                  return (
                    <Line key={role} label={MUSIC_ROLE_LABELS[role]}>
                      {person.name}
                    </Line>
                  )
                })}

                {lines.map(({ key, label, choice }) => {
                  const code = choice.code ?? (choice.number != null ? String(choice.number) : '')
                  return (
                    <Line key={key} label={label}>
                      <span className="tabular font-medium">{code}</span>
                      {code && hymnLabel(choice) && ' · '}
                      {hymnLabel(choice)}
                    </Line>
                  )
                })}
              </dl>

              {lines.length === 0 && (
                <p className="mt-1 text-sm text-slate-400">Noch keine Lieder erfasst.</p>
              )}

              {row.numbers.length > 0 && (
                <p className="mt-1.5 flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Music2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    {row.numbers
                      .map((entry) =>
                        [entry.title.trim() || 'Musikeinlage', entry.performers?.trim()]
                          .filter(Boolean)
                          .join(' – '),
                      )
                      .join(' · ')}
                  </span>
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Eine Zeile der Aufstellung: Beschriftung links, Wert rechts daneben. */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2 text-sm">
      <dt className="w-28 shrink-0 text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  )
}
