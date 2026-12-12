"use client"

import { useEffect, useRef, useState } from "react"
import { IconLayoutKanban, IconListDetails, IconPlus } from "@tabler/icons-react"
import { ApplicationList } from "@/app/dashboard/applications/_components/ApplicationList"
import { DashboardOverview } from "@/app/dashboard/_components/DashboardOverview"
import styles from "./dashboard.module.css"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ApplicationColumn, type ColumnConfig } from "@/app/dashboard/applications/_components/ApplicationColumn"
import type { Application, ApplicationStatus, WorkType } from "./types"

const COLUMNS: ColumnConfig[] = [
  { id: "saved", label: "Saved" },
  { id: "applied", label: "Applied" },
  { id: "phone_screen", label: "Phone screen" },
  { id: "interview", label: "Interview" },
  { id: "offer", label: "Offer" },
  { id: "rejected", label: "Rejected" },
]

interface ApiApplication {
  id: string
  company: string
  role: string
  status: ApplicationStatus
  job_url: string | null
  reference_number: string | null
  resume_version_id?: string | null
  resume_attachment?: { id: string; filename: string; size: number }
  work_type: WorkType | null
  location: string | null
  applied_date: string | null
  salary_min: number | null
  salary_max: number | null
  notes: string | null
  created_at: string | null
  updated_at?: string | null
}

const applicationsUrl = "/api/applications"

function toApplication(app: ApiApplication): Application {
  return {
    id: app.id,
    company: app.company,
    referenceNumber: app.reference_number ?? undefined,
    hasResumeAttachment: app.resume_version_id === app.id,
    role: app.role,
    status: app.status,
    dateApplied: app.applied_date ?? "",
    url: app.job_url ?? "",
    location: app.location ?? undefined,
    workType: app.work_type ?? undefined,
    salaryMin: app.salary_min ?? undefined,
    salaryMax: app.salary_max ?? undefined,
    note: app.notes ?? undefined,
    createdAt: app.created_at ?? undefined,
    updatedAt: app.updated_at ?? undefined,
    lastActivity: app.updated_at ?? app.created_at ?? "",
  }
}

async function fetchApplications(signal: AbortSignal): Promise<Application[]> {
  const res = await fetch(applicationsUrl, { credentials: "include", signal })
  if (!res.ok) throw new Error("Failed to fetch applications")
  const data: ApiApplication[] = await res.json()
  return data.map(toApplication)
}

// ─── Form helpers ─────────────────────────────────────────────────────────────

// Utility CSS class for select inputs to maintain consistent styling across the form
const selectCls =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"

// Utility to get today's date in YYYY-MM-DD format for default date values in forms
function today() {
  return new Date().toISOString().split("T")[0]
}

// Form data structure for both adding and editing applications. This allows us to reuse the same form component for both actions.
const EMPTY_FORM = {
  company: "",
  referenceNumber: "",
  role: "",
  location: "",
  workType: "" as WorkType | "",
  salaryMin: "",
  salaryMax: "",
  url: "",
  notes: "",
  dateApplied: today(),
  status: "applied" as ApplicationStatus,
}

type FormState = typeof EMPTY_FORM
type ResumeSelection = { file: File; requestId: string }
type SaveResult = { saved: true; attachment?: ApiApplication["resume_attachment"] } | { saved: false; error?: string }
const maximumResumeSize = 5 * 1024 * 1024

const maximumSalaryValue = 2_147_483_647

function salaryValues(form: FormState) {
  // Send the entered thousands directly, matching the existing salary field.
  return {
    salary_min: form.salaryMin === "" ? null : Number(form.salaryMin),
    salary_max: form.salaryMax === "" ? null : Number(form.salaryMax),
  }
}

function salaryValidationError({ salary_min, salary_max }: ReturnType<typeof salaryValues>, existing?: Application) {
  if (existing && salary_min === (existing.salaryMin ?? null) && salary_max === (existing.salaryMax ?? null)) return ""
  if ([salary_min, salary_max].some((amount) => amount != null && (
    !Number.isInteger(amount) || amount < 0 || amount > maximumSalaryValue
  ))) return "Enter non-negative whole numbers within the allowed range."
  if (salary_min != null && salary_max != null && salary_min > salary_max) {
    return "Minimum salary must be less than or equal to maximum salary."
  }
  return ""
}

// ─── Reusable form fields ─────────────────────────────────────────────────────

/**
 * ApplicationForm
 *
 * Reusable form component for adding or editing job applications.
 * Renders the shared application fields, including optional notes.
 * Used in both the "Add Application" and "Edit Application" dialogs.
 *
 * @param form - Current form state object
 * @param onChange - Callback fired when any field changes (receives partial update)
 */
function ApplicationForm({
  form,
  onChange,
  dateRequired = true,
  salaryError,
}: {
  form: FormState
  dateRequired?: boolean
  salaryError: string
  onChange: (patch: Partial<FormState>) => void
}) {
  return (
    <div className="space-y-4 py-1">
      {/* Company + reference number */}
      <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_9rem] gap-3 items-end">
        <div className="space-y-1.5">
          <Label htmlFor="f-company">
            Company <span className="text-destructive">*</span>
          </Label>
          <Input
            id="f-company"
            placeholder="Stripe"
            value={form.company}
            onChange={(e) => onChange({ company: e.target.value })}
          />
        </div>
        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="f-ref" className="text-muted-foreground">
            Reference Number
          </Label>
          <Input
            id="f-ref"
            type="text"
            placeholder="REQ-1234"
            value={form.referenceNumber}
            onChange={(e) => onChange({ referenceNumber: e.target.value })}
          />
        </div>
      </div>

      {/* Job title */}
      <div className="space-y-1.5">
        <Label htmlFor="f-role">
          Job title <span className="text-destructive">*</span>
        </Label>
        <Input
          id="f-role"
          placeholder="Software Engineer Intern"
          value={form.role}
          onChange={(e) => onChange({ role: e.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="f-location" className="text-muted-foreground">Location</Label>
        <Input
          id="f-location"
          placeholder="Toronto, ON"
          value={form.location}
          onChange={(e) => onChange({ location: e.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="f-worktype" className="text-muted-foreground">Work type</Label>
        <select
          id="f-worktype"
          className={selectCls}
          value={form.workType}
          onChange={(e) => onChange({ workType: e.target.value as WorkType | "" })}
        >
          <option value="">Not specified</option>
          <option value="in_person">In-person</option>
          <option value="hybrid">Hybrid</option>
          <option value="remote">Remote</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="f-salary-min" className="text-muted-foreground">Minimum Salary (k)</Label>
            <Input
              id="f-salary-min"
              type="number"
              placeholder="80"
              min={0}
              max={maximumSalaryValue}
              value={form.salaryMin}
              onChange={(e) => onChange({ salaryMin: e.target.value })}
              aria-invalid={Boolean(salaryError)}
              aria-describedby={salaryError ? "f-salary-error" : undefined}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-salary-max" className="text-muted-foreground">Maximum Salary (k)</Label>
            <Input
              id="f-salary-max"
              type="number"
              placeholder="120"
              min={0}
              max={maximumSalaryValue}
              value={form.salaryMax}
              onChange={(e) => onChange({ salaryMax: e.target.value })}
              aria-invalid={Boolean(salaryError)}
              aria-describedby={salaryError ? "f-salary-error" : undefined}
            />
          </div>
        </div>
        {salaryError && <p id="f-salary-error" role="alert" className={styles.dialogError}>{salaryError}</p>}
      </div>

      {/* URL */}
      <div className="space-y-1.5">
        <Label htmlFor="f-url">URL</Label>
        <Input
          id="f-url"
          type="url"
          placeholder="https://company.com/jobs/..."
          value={form.url}
          onChange={(e) => onChange({ url: e.target.value })}
        />
      </div>

      {/* Date applied + Status */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="f-date">
            Date applied {dateRequired && <span className="text-destructive">*</span>}
          </Label>
          <Input
            id="f-date"
            type="date"
            value={form.dateApplied}
            onChange={(e) => onChange({ dateApplied: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-status">
            Status <span className="text-destructive">*</span>
          </Label>
          <select
            id="f-status"
            className={selectCls}
            value={form.status}
            onChange={(e) => onChange({ status: e.target.value as ApplicationStatus })}
          >
            {COLUMNS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="f-notes" className="text-muted-foreground">Notes</Label>
        <Textarea
          id="f-notes"
          rows={3}
          value={form.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
        />
      </div>
    </div>
  )
}


function isFormValid(form: FormState, dateRequired = true) {
  return Boolean(form.company.trim() && form.role.trim() && (!dateRequired || form.dateApplied))
}

// ─── Component ───────────────────────────────────────────────────────────────

// Props for the ApplicationBoard component, which manages the state and interactions for the main application board. This includes the open state of the add dialog, the default status for new applications, and callbacks for opening the add dialog from columns.
interface Props {
  showApplications: boolean
  addOpen: boolean
  addDefaultStatus: ApplicationStatus
  onAddOpenChange: (open: boolean) => void
  onColumnAddClick: (status: ApplicationStatus) => void
}

export function ApplicationBoard({
  showApplications,
  addOpen,
  addDefaultStatus,
  onAddOpenChange,
  onColumnAddClick,
}: Props) {
  const [view, setView] = useState<"board" | "list">("board")
  const [applications, setApplications] = useState<Application[]>([])
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading")
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [hiddenIds, setHiddenIds] = useState<string[]>([])
  const [addForm, setAddForm] = useState<FormState>(EMPTY_FORM)
  const [editingApp, setEditingApp] = useState<Application | null>(null)
  const [editForm, setEditForm] = useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [dialogError, setDialogError] = useState("")
  const [boardError, setBoardError] = useState("")
  const [resumeSelection, setResumeSelection] = useState<ResumeSelection>()
  const [resumeError, setResumeError] = useState("")
  const [attachmentSuccess, setAttachmentSuccess] = useState("")
  const savingRef = useRef(false)
  const dialogTrigger = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchApplications(controller.signal).then((records) => {
      if (controller.signal.aborted) return
      setApplications(records)
      setLoadState("ready")
    }).catch(() => {
      if (!controller.signal.aborted) setLoadState("error")
    })
    return () => controller.abort()
  }, [loadAttempt])

  useEffect(() => {
    if (addOpen) {
      setDialogError("")
      setResumeSelection(undefined)
      setResumeError("")
      setAttachmentSuccess("")
      setAddForm({ ...EMPTY_FORM, status: addDefaultStatus, dateApplied: today() })
    }
  }, [addOpen, addDefaultStatus])

  function retry() {
    setLoadState("loading")
    setLoadAttempt((attempt) => attempt + 1)
  }

  async function saveApplication(
    payload: Record<string, unknown>,
    id?: string,
    attachment?: ResumeSelection,
  ): Promise<SaveResult> {
    if (loadState !== "ready" || savingRef.current) return { saved: false }
    savingRef.current = true
    setSaving(true)
    try {
      let body: string | FormData
      if (attachment) {
        const fields = new FormData()
        fields.set("application", JSON.stringify(payload))
        fields.set("resume", attachment.file)
        fields.set("requestId", attachment.requestId)
        body = fields
      } else {
        body = JSON.stringify(payload)
      }
      const res = await fetch(id ? `${applicationsUrl}/${encodeURIComponent(id)}` : applicationsUrl, {
        method: id ? "PUT" : "POST",
        headers: attachment ? undefined : { "Content-Type": "application/json" },
        credentials: "include",
        body,
      })

      if (!res.ok) {
        if (!attachment) return { saved: false }
        const error = await res.json().then((data) => typeof data?.error === "string" ? data.error : undefined).catch(() => undefined)
        return { saved: false, error: error ?? (res.status === 413 ? "The PDF is too large for this server." : "Couldn’t upload the resume. Try again.") }
      }
      const record: ApiApplication = await res.json()
      const app = toApplication(record)
      setApplications((records) => records.some((item) => item.id === app.id)
        ? records.map((item) => item.id === app.id ? app : item)
        : [...records, app])
      return { saved: true, attachment: record.resume_attachment }
    } catch {
      return { saved: false }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  function selectResume(file?: File) {
    setResumeSelection(undefined)
    setResumeError("")
    setDialogError("")
    if (!file) return
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setResumeError("Choose a PDF resume.")
    } else if (!file.size || file.size > maximumResumeSize) {
      setResumeError("Choose a nonempty PDF no larger than 5 MB.")
    } else {
      setResumeSelection({ file, requestId: crypto.randomUUID() })
    }
  }

  async function saveForm(form: FormState, existing?: Application) {
    const { salary_min, salary_max } = salaryValues(form)
    if (!isFormValid(form, !existing) || salaryValidationError({ salary_min, salary_max }, existing) || savingRef.current) return
    setDialogError("")
    if (!existing && resumeError) return
    const result = await saveApplication({
      company: form.company.trim(),
      role: form.role.trim(),
      location: form.location.trim() || null,
      reference_number: form.referenceNumber.trim() || null,
      work_type: form.workType || null,
      job_url: form.url.trim() || null,
      notes: form.notes.trim() ? form.notes : null,
      status: form.status,
      applied_date: form.dateApplied || null,
      ...(!existing || salary_min !== (existing.salaryMin ?? null) ? { salary_min } : {}),
      ...(!existing || salary_max !== (existing.salaryMax ?? null) ? { salary_max } : {}),
    }, existing?.id, existing ? undefined : resumeSelection)
    if (!result.saved) {
      setDialogError(result.error ?? (existing ? "Couldn’t save your changes. Try again." : "Couldn’t add this application. Try again."))
    } else if (existing) {
      setEditingApp(null)
    } else {
      if (result.attachment) setAttachmentSuccess(`Application added with ${result.attachment.filename}.`)
      onAddOpenChange(false)
    }
  }

  function handleEdit(app: Application) {
    if (savingRef.current) return
    setDialogError("")
    setEditForm({
      company: app.company,
      referenceNumber: app.referenceNumber ?? "",
      role: app.role,
      location: app.location ?? "",
      workType: app.workType ?? "",
      salaryMin: app.salaryMin?.toString() ?? "",
      salaryMax: app.salaryMax?.toString() ?? "",
      url: app.url ?? "",
      notes: app.note ?? "",
      dateApplied: app.dateApplied,
      status: app.status,
    })
    setEditingApp(app)
  }

  async function handleMoveNext(id: string) {
    const app = applications.find((record) => record.id === id)
    if (!app || savingRef.current) return
    const index = COLUMNS.findIndex(({ id }) => id === app.status)
    const status = COLUMNS[index + 1]?.id
    if (index < 0 || !status) return

    setBoardError("")
    if (!(await saveApplication({ status }, id)).saved) {
      setBoardError("Couldn’t move this application. Try again.")
    }
  }

  function rememberTrigger() {
    dialogTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }

  function restoreFocus(event: Event) {
    if (!dialogTrigger.current?.isConnected) return
    event.preventDefault()
    dialogTrigger.current.focus()
  }

  const visibleApplications = applications.filter(({ id }) => !hiddenIds.includes(id))
  const addSalaryError = salaryValidationError(salaryValues(addForm))
  const editSalaryError = salaryValidationError(salaryValues(editForm), editingApp ?? undefined)

  return (
    <>
      {showApplications ? (
        <main id="applications" className={styles.surface}>
          <div className={styles.content}>
            <header className={styles.heading}>
              <div className={styles.applicationsTitle}>
                <h1>{view === "board" ? "Kanban board" : "Applications list"}</h1>
                {loadState === "ready" && (
                  <p>{visibleApplications.length} {visibleApplications.length === 1 ? "application" : "applications"}</p>
                )}
              </div>
              <button type="button" className={styles.primary} onClick={() => onColumnAddClick("applied")} disabled={loadState !== "ready" || saving}>
                <IconPlus size={17} aria-hidden="true" /> Add application
              </button>
            </header>
            {attachmentSuccess && <p role="status" className="mb-4 text-sm">{attachmentSuccess}</p>}
            <div className={styles.viewSwitch} role="group" aria-label="Applications view">
              <button type="button" aria-pressed={view === "board"} onClick={() => setView("board")}>
                <IconLayoutKanban size={16} aria-hidden="true" /> Kanban
              </button>
              <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
                <IconListDetails size={16} aria-hidden="true" /> List
              </button>
            </div>
            {boardError && <p role="alert" className={styles.notice}>{boardError}</p>}
            {loadState === "error" && (
              <div className={styles.notice}>
                <p role="alert">Couldn’t load your applications.</p>
                <button type="button" className={styles.textLink} onClick={retry}>Retry</button>
              </div>
            )}
            {loadState === "loading" && <p role="status">Loading applications…</p>}
            {loadState === "ready" && view === "board" && (
              <div className={styles.boardScroll} role="region" aria-label="Application board" tabIndex={0}>
                {COLUMNS.map((column) => (
                  <ApplicationColumn
                    key={column.id}
                    config={column}
                    cards={visibleApplications.filter(({ status }) => status === column.id)}
                    onAddClick={() => {
                      if (!savingRef.current) onColumnAddClick(column.id)
                    }}
                    onMoveNext={handleMoveNext}
                    onEdit={handleEdit}
                    onArchive={(id) => setHiddenIds((ids) => [...ids, id])}
                  />
                ))}
              </div>
            )}
            {loadState === "ready" && view === "list" && (
              <ApplicationList applications={visibleApplications} stages={COLUMNS} onReview={handleEdit} />
            )}
          </div>
        </main>
      ) : (
        <DashboardOverview
          applications={applications}
          state={loadState}
          attachmentSuccess={attachmentSuccess}
          onAdd={() => {
            if (!savingRef.current) onColumnAddClick("applied")
          }}
          onReview={handleEdit}
          onRetry={retry}
        />
      )}

      {/* ── Add Dialog ── */}
      <Dialog open={addOpen} onOpenChange={(open) => {
        if (!savingRef.current) onAddOpenChange(open)
      }}>
        <DialogContent className={styles.dialog} onOpenAutoFocus={rememberTrigger} onCloseAutoFocus={restoreFocus}>
          <DialogHeader>
            <DialogTitle>Add application</DialogTitle>
            <DialogDescription>
              Track a new role.{" "}
              <span className="text-destructive">*</span> Required.
            </DialogDescription>
          </DialogHeader>
          <ApplicationForm
            form={addForm}
            salaryError={addSalaryError}
            onChange={(patch) => setAddForm((f) => ({ ...f, ...patch }))}
          />
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="application-resume">Attach Resume (Optional)</Label>
            <Input
              id="application-resume"
              type="file"
              accept=".pdf,application/pdf"
              disabled={saving}
              aria-describedby="application-resume-help"
              aria-invalid={Boolean(resumeError)}
              onChange={(event) => {
                selectResume(event.currentTarget.files?.[0])
                event.currentTarget.value = ""
              }}
            />
            <p id="application-resume-help" className="text-xs text-muted-foreground">PDF up to 5 MB.</p>
            {resumeSelection && (
              <p className="text-sm [overflow-wrap:anywhere]">
                {resumeSelection.file.name} · {Math.max(1, Math.ceil(resumeSelection.file.size / 1024))} KB
              </p>
            )}
            {(resumeSelection || resumeError) && (
              <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => selectResume()}>
                Remove selection
              </Button>
            )}
            {resumeError && <p role="alert" className={styles.dialogError}>{resumeError}</p>}
            {saving && resumeSelection && <p role="status">Uploading resume and saving application…</p>}
          </div>
          {dialogError && <p role="alert" className={styles.dialogError}>{dialogError}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => onAddOpenChange(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => saveForm(addForm)}
              disabled={saving || Boolean(addSalaryError || resumeError) || !isFormValid(addForm)}
              className={styles.primary}
            >
              {saving ? "Adding…" : "Add application"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit Dialog ── */}
      <Dialog open={Boolean(editingApp)} onOpenChange={(open) => {
        if (!open && !savingRef.current) setEditingApp(null)
      }}>
        <DialogContent className={styles.dialog} onOpenAutoFocus={rememberTrigger} onCloseAutoFocus={restoreFocus}>
          <DialogHeader>
            <DialogTitle>Edit application</DialogTitle>
            <DialogDescription>
              Update the details for this role.{" "}
              <span className="text-destructive">*</span> Required.
            </DialogDescription>
          </DialogHeader>
          <ApplicationForm
            form={editForm}
            salaryError={editSalaryError}
            dateRequired={false}
            onChange={(patch) => setEditForm((f) => ({ ...f, ...patch }))}
          />
          {dialogError && <p role="alert" className={styles.dialogError}>{dialogError}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setEditingApp(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (editingApp) void saveForm(editForm, editingApp)
              }}
              disabled={saving || Boolean(editSalaryError) || !isFormValid(editForm, false)}
              className={styles.primary}
            >
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
