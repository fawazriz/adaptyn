import { useEffect, useState } from "react"
import { IconFileTypePdf } from "@tabler/icons-react"
import { Button } from "@/components/ui/button"

export function ApplicationResume({ applicationId, resumeVersionId }: { applicationId: string; resumeVersionId?: string }) {
  const url = `/api/applications/${encodeURIComponent(applicationId)}/resume`
  const [filename, setFilename] = useState<string | null>()
  const [loadError, setLoadError] = useState("")
  const [downloadError, setDownloadError] = useState("")
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    if (!resumeVersionId) return
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch(`${url}?mode=metadata`, {
          credentials: "include", cache: "no-store", signal: controller.signal,
        })
        if (!response.ok) throw new Error("Resume metadata unavailable")
        const { attachment }: { attachment: { filename: string } | null } = await response.json()
        if (!controller.signal.aborted) setFilename(attachment?.filename ?? null)
      } catch {
        if (!controller.signal.aborted) setLoadError("Couldn’t load the attached resume.")
      }
    }

    void load()
    return () => controller.abort()
  }, [url, resumeVersionId])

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

  return (
    <section className="space-y-2 border-t border-border pt-3">
      <h3 className="text-[11px] text-muted-foreground">Resume</h3>
      {loadError ? (
        <p role="alert" className="text-xs text-destructive">{loadError}</p>
      ) : !resumeVersionId || filename === null ? (
        <p className="text-xs text-muted-foreground">No resume attached.</p>
      ) : filename === undefined ? (
        <p role="status" className="text-xs text-muted-foreground">Loading resume…</p>
      ) : (
        <>
          <div className="flex items-center gap-2 text-xs">
            <IconFileTypePdf size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 wrap-anywhere">{filename}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <a href={`${url}?mode=view`} target="_blank" rel="noopener noreferrer">View</a>
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={downloading} onClick={download}>
              {downloading ? "Downloading…" : "Download"}
            </Button>
          </div>
          {downloadError && <p role="alert" className="text-xs text-destructive">{downloadError}</p>}
        </>
      )}
    </section>
  )
}
