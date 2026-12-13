"use client"

import { useEffect, useRef, useState } from "react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { Profile } from "@/components/dashboard/types"
import {
  deleteCareerRecord, fetchCareerProfile, saveCareerPersonal, saveCareerRecord,
  type CareerProfile, type CareerRecord, type CareerValues, type ReferenceResume,
} from "@/lib/career-profile"
import { CareerEditor } from "./CareerEditor"
import { credentialTypes, personalFields, recordSections, type CareerField, type RecordSection } from "./career-fields"
import { ReferenceResumeSection } from "./ReferenceResume"

type Editor = { kind: "personal" } | { kind: "record"; section: RecordSection; record?: CareerRecord }

function Details({ fields, values }: { fields: CareerField[]; values: CareerValues }) {
  return (
    <dl className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
      {fields.map(({ name, label, type }) => {
        const value = values[name]
        if (value == null || value === "" || value === false) return null
        const display = value === true ? "Yes"
          : type === "credential-type" ? credentialTypes[value as keyof typeof credentialTypes] ?? value : value
        return (
          <div key={name} className={type === "textarea" ? "min-w-0 sm:col-span-2" : "min-w-0"}>
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{display}</dd>
          </div>
        )
      })}
    </dl>
  )
}

export function CareerProfilePanel({ onIdentitySaved }: { onIdentitySaved: (profile: Profile) => void }) {
  const [profile, setProfile] = useState<CareerProfile | null>(null)
  const [loadError, setLoadError] = useState("")
  const [attempt, setAttempt] = useState(0)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [deletion, setDeletion] = useState<{ section: RecordSection; record: CareerRecord } | null>(null)
  const [notice, setNotice] = useState("")
  const [deleteError, setDeleteError] = useState("")
  const [deleting, setDeleting] = useState(false)
  const pendingDelete = useRef(false)
  const opener = useRef<HTMLButtonElement | null>(null)
  const sectionAdd = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchCareerProfile(controller.signal).then((value) => {
      if (!controller.signal.aborted) setProfile(value)
    }).catch((error) => {
      if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Couldn’t load your career profile.")
    })
    return () => controller.abort()
  }, [attempt])

  async function save(values: CareerValues) {
    if (!editor) return
    if (editor.kind === "personal") {
      const personal = await saveCareerPersonal(values)
      setProfile((current) => current && { ...current, personal })
      onIdentitySaved(personal)
      setNotice("Personal information saved.")
    } else {
      const { section, record } = editor
      const saved = await saveCareerRecord(section.key, values, record?.id)
      setProfile((current) => current && {
        ...current,
        [section.key]: record ? current[section.key].map((row) => row.id === record.id ? saved : row) : [...current[section.key], saved],
      })
      setNotice(record ? "Record updated." : "Record added.")
    }
  }

  function openEditor(next: Editor, button: HTMLButtonElement) {
    opener.current = button
    setNotice("")
    setEditor(next)
  }

  function closeFocus(event: Event) {
    event.preventDefault()
    const target = opener.current?.isConnected ? opener.current : sectionAdd.current
    target?.focus()
  }

  async function remove() {
    if (!deletion || pendingDelete.current) return
    pendingDelete.current = true
    setDeleting(true)
    setDeleteError("")
    const { section, record } = deletion
    try {
      await deleteCareerRecord(section.key, record.id)
      setProfile((current) => current && { ...current, [section.key]: current[section.key].filter(({ id }) => id !== record.id) })
      setDeletion(null)
      setNotice("Record deleted.")
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : "Couldn’t delete this record.")
    } finally {
      pendingDelete.current = false
      setDeleting(false)
    }
  }

  function referenceSaved(resume: ReferenceResume | null) {
    setProfile((current) => current && { ...current, reference_resume: resume })
    setNotice(resume ? "Reference resume saved." : "Reference resume removed.")
  }

  if (loadError) {
    return <div className="space-y-2"><p role="alert">{loadError}</p>
      <Button variant="outline" onClick={() => { setLoadError(""); setAttempt(attempt + 1) }}>Retry</Button></div>
  }
  if (!profile) return <p role="status" className="text-muted-foreground">Loading career profile…</p>

  return (
    <>
      <p className="text-sm text-muted-foreground">Manage the professional information you want to keep in your career profile.</p>
      <p role="status" className={notice ? "mt-2 text-sm text-foreground" : "sr-only"}>{notice}</p>
      <Accordion type="single" collapsible defaultValue="personal" className="mt-4 rounded-lg border border-border bg-card px-4 sm:px-5">
        <AccordionItem value="personal">
          <AccordionTrigger>Personal Information</AccordionTrigger>
          <AccordionContent className="space-y-3">
            <Details fields={personalFields} values={{ ...profile.personal, contact_email: profile.personal.contact_email || profile.personal.email }} />
            <Button variant="outline" onClick={(event) => openEditor({ kind: "personal" }, event.currentTarget)}>Edit personal information</Button>
          </AccordionContent>
        </AccordionItem>
        {recordSections.map((section) => (
          <AccordionItem key={section.key} value={section.key}>
            <AccordionTrigger>{section.label}</AccordionTrigger>
            <AccordionContent className="space-y-3">
              {!profile[section.key].length && <p className="text-muted-foreground">{section.empty}</p>}
              {profile[section.key].map((record) => {
                const title = String(record[section.title])
                const subtitle = section.subtitle.map((key) => record[key]).filter(Boolean).join(" · ")
                return (
                  <div key={record.id} className="space-y-2 rounded-md border border-border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        <h3 className="font-medium">{title}</h3>
                        {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
                      </div>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" aria-label={`Edit ${title}`}
                          onClick={(event) => openEditor({ kind: "record", section, record }, event.currentTarget)}>Edit</Button>
                        <Button variant="ghost" size="sm" aria-label={`Delete ${title}`} onClick={(event) => {
                          opener.current = event.currentTarget
                          setNotice("")
                          setDeleteError("")
                          setDeletion({ section, record })
                        }}>Delete</Button>
                      </div>
                    </div>
                    <details>
                      <summary className="w-fit cursor-pointer text-primary">Record details</summary>
                      <div className="mt-3"><Details fields={section.fields} values={record} /></div>
                    </details>
                  </div>
                )
              })}
              <Button ref={sectionAdd} variant="outline"
                onClick={(event) => openEditor({ kind: "record", section }, event.currentTarget)}>Add {section.singular}</Button>
            </AccordionContent>
          </AccordionItem>
        ))}
        <AccordionItem value="resume">
          <AccordionTrigger>Current Resume</AccordionTrigger>
          <AccordionContent>
            <ReferenceResumeSection resume={profile.reference_resume} onSaved={referenceSaved} />
          </AccordionContent>
        </AccordionItem>
      </Accordion>
      {editor && (editor.kind === "personal" ? (
        <CareerEditor title="Edit personal information" fields={personalFields} initial={profile.personal} accountEmail={profile.personal.email}
          onSave={save} onClose={() => setEditor(null)} onCloseAutoFocus={closeFocus} />
      ) : (
        <CareerEditor title={`${editor.record ? "Edit" : "Add"} ${editor.section.singular}`} fields={editor.section.fields} initial={editor.record}
          onSave={save} onClose={() => setEditor(null)} onCloseAutoFocus={closeFocus} />
      ))}
      {deletion && (
        <Dialog open onOpenChange={(open) => { if (!open && !pendingDelete.current) setDeletion(null) }}>
          <DialogContent onCloseAutoFocus={closeFocus}>
            <DialogHeader>
              <DialogTitle>Delete {deletion.section.singular}?</DialogTitle>
              <DialogDescription>{String(deletion.record[deletion.section.title])} will be removed from your career profile.</DialogDescription>
            </DialogHeader>
            {deleteError && <p role="alert" className="text-destructive">{deleteError}</p>}
            <DialogFooter>
              <Button variant="outline" disabled={deleting} onClick={() => setDeletion(null)}>Cancel</Button>
              <Button variant="destructive" disabled={deleting} onClick={() => void remove()}>{deleting ? "Deleting…" : "Delete record"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
