"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { saveCareerReference, type ReferenceResume } from "@/lib/career-profile"
import { fetchResumes, resumePath } from "@/lib/resume"

export function ReferenceResumeSection({ resume, onSaved }: {
  resume: ReferenceResume | null
  onSaved: (resume: ReferenceResume | null) => void
}) {
  const [mode, setMode] = useState<"choose" | "remove" | null>(null)
  const [options, setOptions] = useState<ReferenceResume[] | null>(null)
  const [choice, setChoice] = useState("")
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const opener = useRef<HTMLButtonElement | null>(null)
  const chooseButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (mode !== "choose") return
    let ignore = false
    fetchResumes().then((resumes) => {
      if (!ignore) setOptions(resumes.map(({ id, name }) => ({ id, name })))
    }).catch(() => {
      if (!ignore) setLoadError(true)
    })
    return () => { ignore = true }
  }, [mode, attempt])

  function open(next: "choose" | "remove", button: HTMLButtonElement) {
    opener.current = button
    setOptions(null)
    setChoice(resume?.id ?? "")
    setLoadError(false)
    setError("")
    setMode(next)
  }

  async function save() {
    if (pending.current) return
    pending.current = true
    setError("")
    setSaving(true)
    try {
      const result = await saveCareerReference(mode === "remove" ? null : choice)
      onSaved(result.reference_resume)
      setMode(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn’t save your reference resume.")
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">Choose the editable resume you use as your primary reference.</p>
      {resume ? (
        <Link href={resumePath(resume.id)} className="inline-block break-all font-medium text-primary underline underline-offset-4">{resume.name}</Link>
      ) : <p>No reference resume selected.</p>}
      <div className="flex flex-wrap gap-2">
        <Button ref={chooseButton} variant="outline" onClick={(event) => open("choose", event.currentTarget)}>{resume ? "Change reference resume" : "Select reference resume"}</Button>
        {resume && <Button variant="ghost" onClick={(event) => open("remove", event.currentTarget)}>Remove selection</Button>}
      </div>
      {mode && (
        <Dialog open onOpenChange={(open) => { if (!open && !pending.current) setMode(null) }}>
          <DialogContent onCloseAutoFocus={(event) => {
            event.preventDefault()
            const target = opener.current?.isConnected ? opener.current : chooseButton.current
            target?.focus()
          }}>
            <DialogHeader>
              <DialogTitle>{mode === "remove" ? "Remove reference resume?" : "Select reference resume"}</DialogTitle>
              <DialogDescription>{mode === "remove" ? "The resume will remain in your library." : "Select an editable resume from your library."}</DialogDescription>
            </DialogHeader>
            {mode === "choose" && (
              loadError ? (
                <div className="space-y-2">
                  <p role="alert" className="text-destructive">Couldn’t load your resumes.</p>
                  <Button variant="outline" onClick={() => { setLoadError(false); setAttempt(attempt + 1) }}>Retry</Button>
                </div>
              ) : !options ? <p role="status">Loading resumes…</p>
                : options.length === 0 ? <p>No editable resumes yet. <Link className="text-primary underline" href="/dashboard/resumes">Go to Resumes</Link></p>
                  : <div className="space-y-2">
                    <Label htmlFor="career-reference-resume">Editable resume</Label>
                    <select id="career-reference-resume" value={choice} disabled={saving}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
                      onChange={(event) => setChoice(event.target.value)}>
                      <option value="">Choose a resume</option>
                      {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                    </select>
                    {choice && choice !== resume?.id && <p className="text-xs text-muted-foreground">Unsaved selection</p>}
                  </div>
            )}
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <DialogFooter>
              <Button variant="outline" disabled={saving} onClick={() => setMode(null)}>Cancel</Button>
              <Button variant={mode === "remove" ? "destructive" : "default"}
                disabled={saving || (mode === "choose" && (choice === resume?.id || !options?.some(({ id }) => id === choice)))}
                onClick={() => void save()}>
                {saving ? "Saving…" : mode === "remove" ? "Remove reference" : "Save selection"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
