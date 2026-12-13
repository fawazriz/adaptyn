"use client"

import { useId, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { CareerValues } from "@/lib/career-profile"
import { credentialTypes, type CareerField } from "./career-fields"

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-ring"

function CareerInput({ field, value, disabled, accountEmail, onChange }: {
  field: CareerField
  value: string | boolean | null
  disabled: boolean
  accountEmail?: string
  onChange: (value: string | boolean) => void
}) {
  const id = useId()
  const text = typeof value === "string" ? value : ""
  if (field.type === "checkbox") {
    return (
      <div className="flex min-h-9 items-center gap-2 sm:col-span-2">
        <input id={id} type="checkbox" className="size-4 shrink-0 accent-primary" checked={value === true} onChange={(event) => onChange(event.target.checked)} />
        <Label htmlFor={id}>{field.label}</Label>
      </div>
    )
  }
  const contact = field.name === "contact_email"
  return (
    <div className={field.type === "textarea" ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
      <Label htmlFor={id}>{field.label}{field.required && <span aria-hidden="true" className="text-destructive">*</span>}</Label>
      {field.type === "textarea" ? (
        <Textarea id={id} rows={3} maxLength={12000} value={text} onChange={(event) => onChange(event.target.value)} />
      ) : field.type === "credential-type" ? (
        <select id={id} className={selectClass} required value={text} onChange={(event) => onChange(event.target.value)}>
          <option value="">Select type</option>
          {Object.entries(credentialTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      ) : (
        <Input id={id} type={field.type ?? "text"} required={field.required} disabled={disabled} value={text}
          placeholder={contact ? accountEmail : undefined}
          aria-describedby={contact ? `${id}-help` : undefined}
          min={field.type === "date" ? "0001-01-01" : undefined}
          max={field.type === "date" ? "9999-12-31" : undefined}
          maxLength={field.type === "url" ? 2048 : contact ? 254 : field.type === "tel" ? 60 : field.name === "gpa" ? 40 : 200}
          onChange={(event) => onChange(event.target.value)} />
      )}
      {contact && <p id={`${id}-help`} className="text-xs text-muted-foreground">Leave blank to use your account email.</p>}
    </div>
  )
}

export function CareerEditor({ title, fields, initial, accountEmail, onSave, onClose, onCloseAutoFocus }: {
  title: string
  fields: CareerField[]
  initial?: CareerValues
  accountEmail?: string
  onSave: (values: CareerValues) => Promise<void>
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const [values, setValues] = useState<CareerValues>(() => Object.fromEntries(fields.map(({ name, type }) => [
    name, initial?.[name] ?? (type === "checkbox" ? false : ""),
  ])))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [discard, setDiscard] = useState(false)
  const pending = useRef(false)
  const dirty = fields.some(({ name, type }) => values[name] !== (initial?.[name] ?? (type === "checkbox" ? false : "")))

  function close() {
    if (pending.current) return
    if (discard) setDiscard(false)
    else if (dirty) setDiscard(true)
    else onClose()
  }

  function change(field: string, value: string | boolean) {
    setValues((current) => {
      const next = { ...current, [field]: value }
      if (value === true) {
        for (const input of fields) {
          if (input.ongoingField === field) next[input.name] = ""
        }
      }
      return next
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    pending.current = true
    setSaving(true)
    setError("")
    try {
      await onSave(values)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn’t save your changes.")
      pending.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent className="max-h-[90dvh] gap-3 overflow-y-auto sm:max-w-2xl" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{discard ? "Discard unsaved changes?" : title}</DialogTitle>
          <DialogDescription>{discard ? "Your saved information will stay as it was."
            : fields.some((field) => field.required) ? "Fields marked with an asterisk are required."
              : "Your changes are saved to your career profile."}</DialogDescription>
        </DialogHeader>
        {discard ? (
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiscard(false)}>Keep editing</Button>
            <Button variant="destructive" onClick={onClose}>Discard changes</Button>
          </DialogFooter>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            <fieldset disabled={saving} className="grid min-w-0 gap-4 sm:grid-cols-2">
              {fields.map((field) => (
                <CareerInput key={field.name} field={field} value={values[field.name]} accountEmail={accountEmail}
                  disabled={!!field.ongoingField && values[field.ongoingField] === true}
                  onChange={(value) => change(field.name, value)} />
              ))}
            </fieldset>
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            <DialogFooter>
              {dirty && <span className="self-center text-xs text-muted-foreground">Unsaved changes</span>}
              <Button type="button" variant="outline" disabled={saving} onClick={close}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
