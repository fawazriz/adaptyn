"use client"

import {
  IconDots,
  IconPencil,
  IconArrowRight,
  IconArchive,
  IconExternalLink,
  IconBuilding,
  IconBriefcase,
  IconCalendar,
  IconCurrencyDollar,
  IconHash,
  IconMapPin,
} from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import type { Application, ApplicationStatus, WorkType } from "@/components/dashboard/types"
import styles from "@/components/dashboard/dashboard.module.css"
import { ApplicationResume } from "./ApplicationResume"

const STATUS_ORDER: ApplicationStatus[] = [
  "saved",
  "applied",
  "phone_screen",
  "interview",
  "offer",
  "rejected",
];

const NEXT_STAGE_LABEL: Partial<Record<ApplicationStatus, string>> = {
  saved: "Move to Applied",
  applied: "Move to Screening",
  phone_screen: "Move to Interview",
  interview: "Move to Offer",
  offer: "Move to Rejected",
};

const STATUS_LABEL: Record<ApplicationStatus, string> = {
  saved: "Saved",
  applied: "Applied",
  phone_screen: "Screening", // UI label stays nice
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

const STATUS_CLASSES: Record<ApplicationStatus, string> = {
  saved: "bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-500/10 dark:text-slate-400 dark:border-slate-500/20",
  applied: "bg-green-50 text-green-700 border-green-200 dark:bg-green-500/10 dark:text-green-400 dark:border-green-500/20",
  phone_screen: "bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-500/10 dark:text-yellow-400 dark:border-yellow-500/20",
  interview: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-400 dark:border-violet-5００/2０",
  offer: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20",
  rejected: "bg-red-50 text-red-600 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/20",
}

function tagClasses(tag: string): string {
  const t = tag.toLowerCase()
  if (t.includes("follow"))
    return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
  if (t.includes("technical") || t.includes("onsite"))
    return "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-400 dark:border-violet-500/20"
  if (t.includes("phone") || t.includes("screen") || t.includes("scheduled"))
    return "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/20"
  if (t.includes("offer") || t.includes("received"))
    return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
  if (t.includes("hr") || t.includes("done"))
    return "bg-green-50 text-green-700 border-green-200 dark:bg-green-500/10 dark:text-green-400 dark:border-green-500/20"
  return "bg-muted text-muted-foreground border-border"
}

function workTypeLabel(workType: WorkType) {
  if (workType === "in_person") return "In-person"
  return workType.charAt(0).toUpperCase() + workType.slice(1)
}

function salaryLabel(min?: number, max?: number) {
  if (min != null && max != null) return `$${min}k–$${max}k`
  if (min != null) return `From $${min}k`
  if (max != null) return `Up to $${max}k`
}

interface Props {
  app: Application
  onMoveNext: (id: string) => void
  onEdit: (app: Application) => void
  onArchive: (id: string) => void
}

export function ApplicationCard({ app, onMoveNext, onEdit, onArchive }: Props) {
  const currentIdx = STATUS_ORDER.indexOf(app.status)
  const canMoveNext = currentIdx < STATUS_ORDER.length - 1
  const nextLabel = NEXT_STAGE_LABEL[app.status]
  const salary = salaryLabel(app.salaryMin, app.salaryMax)
  const jobDescription = app.jobDescription

  return (
    <Dialog>
      <div className={styles.kanbanCard}>
        <DialogTrigger asChild>
          <button type="button" className={styles.kanbanDetails}>
            <strong>{app.role}</strong>
            <span>{app.company}</span>
          </button>
        </DialogTrigger>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className={styles.kanbanMenu}
              aria-label={`Actions for ${app.role} at ${app.company}`}
            >
              <IconDots size={13} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem
              className="gap-2 text-xs cursor-pointer"
              onClick={() => onEdit(app)}
            >
              <IconPencil size={12} />
              Edit
            </DropdownMenuItem>
            {canMoveNext && nextLabel && (
              <DropdownMenuItem
                className="gap-2 text-xs cursor-pointer"
                onClick={() => onMoveNext(app.id)}
              >
                <IconArrowRight size={12} />
                {nextLabel}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="gap-2 text-xs text-destructive focus:text-destructive cursor-pointer"
              onClick={() => onArchive(app.id)}
            >
              <IconArchive size={12} />
              Archive
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Detail dialog */}
      <DialogContent className={styles.dialog}>
        <DialogHeader>
          <div className="flex items-start justify-between gap-3 pr-6">
            <div className="min-w-0">
              <DialogTitle className="text-base font-semibold leading-tight">
                {app.company}
              </DialogTitle>
              <DialogDescription className="mt-0.5">{app.role}</DialogDescription>
            </div>
            <span className={`text-[11px] px-2 py-0.5 rounded-full border shrink-0 mt-0.5 ${STATUS_CLASSES[app.status]}`}>
              {STATUS_LABEL[app.status]}
            </span>
          </div>
        </DialogHeader>

        <div className="space-y-4 mt-1">
          {/* Metadata grid */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-3">
            <DetailField icon={<IconCalendar size={13} />} label="Date applied" value={app.dateApplied} />
            {app.location && <DetailField icon={<IconMapPin size={13} />} label="Location" value={app.location} />}
            {app.workType && (
              <DetailField icon={<IconMapPin size={13} />} label="Work type" value={workTypeLabel(app.workType)} />
            )}
            {salary && (
              <DetailField icon={<IconCurrencyDollar size={13} />} label="Salary" value={salary} />
            )}
            {app.referenceNumber && (
              <DetailField icon={<IconHash size={13} />} label="Reference Number" value={app.referenceNumber} mono />
            )}
            <DetailField icon={<IconBuilding size={13} />} label="Company" value={app.company} />
            <DetailField icon={<IconBriefcase size={13} />} label="Role" value={app.role} />
          </div>

          {/* URL */}
          <div className="pt-3 border-t border-border">
            <p className="text-[11px] text-muted-foreground mb-1">Job posting</p>
            {app.url ? (
              <a
                href={app.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs text-primary hover:underline truncate"
                  >
                <IconExternalLink size={12} className="shrink-0" />
                <span className="truncate">{app.url}</span>
              </a>
            ) : (
              <p className="text-xs text-muted-foreground">No URL provided</p>
            )}
          </div>

          <section className="space-y-1 border-t border-border pt-3">
            <h3 className="text-[11px] text-muted-foreground">Job Description</h3>
            {jobDescription && (jobDescription.length > 600 || jobDescription.split("\n", 9).length > 8) ? (
              <details>
                <summary className="cursor-pointer text-xs font-medium">Read job description</summary>
                <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-xs leading-relaxed">{jobDescription}</p>
              </details>
            ) : (
              <p className="whitespace-pre-wrap wrap-anywhere text-xs leading-relaxed">{jobDescription || "No job description saved."}</p>
            )}
          </section>

          <ApplicationResume applicationId={app.id} />

          {/* Status tag */}
          {app.statusTag && (
            <div className="pt-3 border-t border-border">
              <p className="text-[11px] text-muted-foreground mb-1.5">Status tag</p>
              <span className={`text-xs px-2 py-0.5 rounded border ${tagClasses(app.statusTag)}`}>
                {app.statusTag}
              </span>
            </div>
          )}

          {/* Note */}
          {app.note && (
            <div className="pt-3 border-t border-border">
              <p className="text-[11px] text-muted-foreground mb-1">Notes</p>
              <p className="text-xs text-foreground leading-relaxed whitespace-pre-wrap wrap-anywhere">{app.note}</p>
            </div>
          )}

          {/* Last activity */}
          <div className="pt-3 border-t border-border flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground">Last activity</span>
            <span className="text-[11px] text-muted-foreground">{app.lastActivity}</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function DetailField({
  icon,
  label,
  value,
  mono = false,
}: {
  icon: React.ReactNode
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div>
      <div className="flex items-center gap-1 text-muted-foreground mb-0.5">
        {icon}
        <span className="text-[11px]">{label}</span>
      </div>
      <p className={`text-xs text-foreground ${mono ? "font-mono" : ""}`}>{value}</p>
    </div>
  )
}
