import { useEffect, useRef, useState } from "react"
import { IconFileTypePdf } from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { validateResumePdfFile } from "@/lib/resume"
import styles from "@/components/dashboard/dashboard.module.css"

type Attachment = { filename: string }
type ResumeDetails = { attachment: Attachment | null; resume_version_id: string | null }

export function ApplicationResume({ applicationId }: { applicationId: string }) {
  const url = `/api/applications/${encodeURIComponent(applicationId)}/resume`
  const [details, setDetails] = useState<ResumeDetails>()
  const [loadError, setLoadError] = useState("")
  const [downloadError, setDownloadError] = useState("")
  const [downloading, setDownloading] = useState(false)
  const [action, setAction] = useState<"upload" | "remove" | null>(null)
  const [selection, setSelection] = useState<{ file: File; requestId: string }>()
  const [actionError, setActionError] = useState("")
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState("")
  const [cleanupWarning, setCleanupWarning] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const primaryAction = useRef<HTMLButtonElement>(null)
  const removeAction = useRef<HTMLButtonElement>(null)
  const confirmationTrigger = useRef<"upload" | "remove">("upload")
  const pending = useRef(false)
  const filename = details?.attachment?.filename

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch(`${url}?mode=metadata`, {
          credentials: "include", cache: "no-store", signal: controller.signal,
        })
        if (!response.ok) throw new Error("Resume metadata unavailable")
        const snapshot: ResumeDetails = await response.json()
        if (!controller.signal.aborted) setDetails(snapshot)
      } catch {
        if (!controller.signal.aborted) setLoadError("Couldn’t load the attached resume.")
      }
    }

    void load()
    return () => controller.abort()
  }, [url])

  async function download() {
    setDownloading(true)
    setDownloadError("")
    try {
      const response = await fetch(`${url}?mode=download`, { credentials: "include", cache: "no-store" })
      if (response.status === 404) {
        setDownloadError("The attached PDF is no longer available.")
        return
      }
      if (!response.ok) throw new Error("Download unavailable")
      const { url: signedUrl }: { url: string } = await response.json()
      const link = document.createElement("a")
      link.href = signedUrl
      link.rel = "noreferrer"
      link.click()
    } catch {
      setDownloadError("Couldn’t download the attached PDF. Try again.")
    } finally {
      setDownloading(false)
    }
  }

  function closeConfirmation() {
    if (pending.current) return
    setAction(null)
    setActionError("")
    setSelection(undefined)
  }

  function selectPdf(file: File) {
    const error = validateResumePdfFile(file)
    setActionError(error)
    setSelection(error ? undefined : { file, requestId: crypto.randomUUID() })
    confirmationTrigger.current = "upload"
    setAction("upload")
  }

  async function confirmChange() {
    if (!action || !details || pending.current || (action === "upload" && !selection)) return
    pending.current = true
    setSaving(true)
    setActionError("")
    setNotice("")
    setCleanupWarning("")

    const expected = { expected_resume_version_id: details.resume_version_id }
    const options: RequestInit = { method: action === "upload" ? "PATCH" : "DELETE", credentials: "include" }
    if (action === "upload" && selection) {
      const fields = new FormData()
      fields.set("attachment", JSON.stringify(expected))
      fields.set("resume", selection.file)
      fields.set("requestId", selection.requestId)
      options.body = fields
    } else {
      options.headers = { "Content-Type": "application/json" }
      options.body = JSON.stringify(expected)
    }

    try {
      const response = await fetch(url, options)
      const result = await response.json().catch(() => null)
      if (!response.ok || !result) {
        throw new Error(result?.error ?? (response.status === 413 ? "Choose a PDF no larger than 5 MB." : "Couldn’t change the resume attachment. Try again."))
      }
      setDetails({ attachment: result.attachment, resume_version_id: result.application.resume_version_id })
      setNotice(action === "remove" ? "Resume removed." : filename ? "Resume replaced." : "Resume attached.")
      setCleanupWarning(result.cleanup_warning ?? "")
      setDownloadError("")
      setAction(null)
      setSelection(undefined)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Couldn’t change the resume attachment.")
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  return (
    <section className="space-y-2 border-t border-border pt-3">
      <h3 className="text-[11px] text-muted-foreground">Resume</h3>
      <Input
        ref={input}
        type="file"
        accept=".pdf,application/pdf"
        aria-label="Choose a PDF resume"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          if (file) selectPdf(file)
          event.currentTarget.value = ""
        }}
      />
      {loadError ? (
        <p role="alert" className="text-xs text-destructive">{loadError}</p>
      ) : !details ? (
        <p role="status" className="text-xs text-muted-foreground">Loading resume…</p>
      ) : !filename ? (
        <>
          <p className="text-xs text-muted-foreground">No resume attached.</p>
          <Button ref={primaryAction} type="button" size="sm" variant="outline" onClick={() => input.current?.click()}>Attach Resume</Button>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2 text-xs">
            <IconFileTypePdf size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 wrap-anywhere">{filename}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <a href={`${url}?mode=view`} target="_blank" rel="noopener noreferrer">View Resume</a>
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={downloading} onClick={download}>
              {downloading ? "Downloading…" : "Download Resume"}
            </Button>
            <Button ref={primaryAction} type="button" size="sm" variant="outline" onClick={() => input.current?.click()}>Replace Resume</Button>
            <Button ref={removeAction} type="button" size="sm" variant="outline" onClick={() => {
              confirmationTrigger.current = "remove"
              setActionError("")
              setAction("remove")
            }}>Remove Resume</Button>
          </div>
          {downloadError && <p role="alert" className="text-xs text-destructive">{downloadError}</p>}
        </>
      )}
      {notice && <p role="status" className="text-xs">{notice}</p>}
      {cleanupWarning && <p role="alert" className="text-xs text-destructive">{cleanupWarning}</p>}
      <Dialog open={action !== null} onOpenChange={(open) => { if (!open) closeConfirmation() }}>
        <DialogContent className={styles.dialog} showCloseButton={!saving} onCloseAutoFocus={(event) => {
          event.preventDefault()
          const trigger = confirmationTrigger.current === "remove" ? removeAction.current : primaryAction.current
          const button = trigger ?? primaryAction.current
          button?.focus()
        }}>
          <DialogHeader>
            <DialogTitle>{action === "remove" ? "Remove resume" : filename ? "Replace resume" : "Attach resume"}</DialogTitle>
            <DialogDescription>
              {action === "remove" ? "Detach this PDF from the application. Other applications that use it will keep it."
                : filename ? "Use this PDF in place of the application’s current attachment."
                  : "Save this PDF as a read-only attachment for the application."}
            </DialogDescription>
          </DialogHeader>
          {action === "upload" && (
            <>
              {selection && <p className="min-w-0 wrap-anywhere text-sm">{selection.file.name}</p>}
              <Button type="button" variant="outline" disabled={saving} onClick={() => input.current?.click()}>Choose another PDF</Button>
            </>
          )}
          {actionError && <p role="alert" className={styles.dialogError}>{actionError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={closeConfirmation}>Cancel</Button>
            <Button type="button" variant={action === "remove" ? "destructive" : "default"}
              onClick={confirmChange} disabled={saving || (action === "upload" && !selection)}>
              {saving ? (action === "remove" ? "Removing…" : "Uploading…")
                : action === "remove" ? "Confirm removal" : filename ? "Confirm replacement" : "Confirm attachment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
