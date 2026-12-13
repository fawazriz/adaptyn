"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"
import {
  IconLayoutKanban,
  IconLayoutDashboard,
  IconFileText,
  IconChartBar,
  IconUsersGroup,
  IconSettings,
  IconChevronLeft,
  IconChevronRight,
  IconLogout,
} from "@tabler/icons-react"
import { cn } from "@/lib/utils"
import { Separator } from "@/components/ui/separator"
import { useState, useEffect, useId } from "react"
import { fetchProfile, intiialsFromProfile } from "@/lib/profile"
import { Profile } from "@/components/dashboard/types"
import styles from "@/components/dashboard/dashboard.module.css"


const DASHBOARD_ITEMS = [
  { icon: IconLayoutDashboard, label: "Dashboard", href: "/dashboard" },
  { icon: IconLayoutKanban, label: "Applications", href: "/dashboard/applications" },
  { icon: IconFileText, label: "Resumes", href: "/dashboard/resumes" },
] as const

const NAV_ITEMS = [
  ...DASHBOARD_ITEMS,
  { icon: IconChartBar, label: "Analytics", href: "/dashboard/analytics" },
  { icon: IconUsersGroup, label: "Recruiters", href: "/dashboard/recruiters" },
] as const

interface Props {
  collapsed: boolean
  onToggle: () => void
  dashboardStyle?: boolean
  accountProfile?: Profile | null
}

export function Sidebar({ collapsed, onToggle, dashboardStyle, accountProfile }: Props) {
  const pathname = usePathname()
  const profileDetailsId = useId()
  const [loadedProfile, setProfile] = useState<Profile | null>(null)
  const profile = accountProfile === undefined ? loadedProfile : accountProfile
  const settingsActive = pathname === "/settings" || pathname.startsWith("/settings/")

  useEffect(() => {
    if (accountProfile !== undefined) return
    let ignore = false
    fetchProfile().then((value) => {
      if (!ignore) setProfile(value)
    }).catch(console.error)
    return () => { ignore = true }
  }, [accountProfile])

  return (
    <aside
      className={cn(
        "flex flex-col h-screen border-r border-border bg-card shrink-0 transition-all duration-200 overflow-hidden",
        collapsed ? "w-14" : "w-56",
        dashboardStyle && styles.sidebar
      )}
    >
      {/* Logo */}
      <div
        className={cn(
          "flex items-center h-14 border-b border-border shrink-0 px-4 gap-2.5",
          collapsed && "justify-center px-0",
          dashboardStyle && styles.sidebarBrand
        )}
      >
        {dashboardStyle ? (
          <Image src="/adaptyn-logo.svg" width={28} height={28} alt="" />
        ) : (
          <div className="w-6 h-6 rounded-md bg-primary flex items-center justify-center shrink-0">
            <span className="text-primary-foreground text-[11px] font-bold">A</span>
          </div>
        )}
        {(!collapsed || dashboardStyle) && (
          <span className={cn("font-semibold text-sm text-foreground tracking-tight", collapsed && (dashboardStyle ? styles.collapsedLabel : "sr-only"))}>Adaptyn</span>
        )}
      </div>

      {/* Primary nav */}
      <nav aria-label="Workspace" className={cn("flex-1 min-h-0 overflow-y-auto px-2 py-3 space-y-0.5", dashboardStyle && styles.sidebarNav)}>
        {(dashboardStyle ? DASHBOARD_ITEMS : NAV_ITEMS).map(({ icon: Icon, label, href }) => {
          const active = pathname === href || (href === "/dashboard/resumes" && pathname.startsWith(`${href}/`))
          return (
            <Link
              key={label}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors",
                active
                  ? "bg-primary/10 text-primary font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted",
                collapsed && "justify-center px-0 w-full"
              )}
              title={collapsed ? label : undefined}
              aria-label={collapsed ? label : undefined}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={15} className="shrink-0" aria-hidden="true" />
              <span className={cn(collapsed && (dashboardStyle ? styles.collapsedLabel : "sr-only"))}>{label}</span>
            </Link>
          )
        })}
      </nav>

      {/* Bottom section */}
      <div className={cn("shrink-0 px-2 pb-3 space-y-0.5", dashboardStyle && styles.sidebarAccount)}>
        <Separator className={cn("mb-2", dashboardStyle && styles.sidebarAccountSeparator)} />
        <Link
          href="/settings"
          aria-label="Settings"
          aria-describedby={collapsed ? undefined : profileDetailsId}
          aria-current={settingsActive ? "page" : undefined}
          title={collapsed ? "Settings" : undefined}
          className={cn(
            "mt-1 flex min-w-0 items-center gap-2.5 rounded-md px-2.5 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            settingsActive && "bg-primary/10 text-primary hover:bg-primary/15",
            collapsed && "justify-center px-0",
            dashboardStyle && styles.sidebarProfileLink
          )}
        >
          {!collapsed && <>
            <div className={cn("w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0", dashboardStyle && styles.sidebarInitials)}>
              <span aria-hidden="true" className="text-[9px] font-semibold text-primary">{intiialsFromProfile(profile)}</span>
            </div>
            <div id={profileDetailsId} className="min-w-0 flex-1">
              <p className="text-xs font-medium text-foreground truncate">{profile?.full_name || "Profile"}</p>
              <p className="text-[10px] text-muted-foreground truncate">{profile?.email}</p>
            </div>
          </>}
          <IconSettings size={collapsed ? 16 : 14} className="shrink-0" aria-hidden="true" />
        </Link>

        <form action="/api/auth/logout" method="post">
          <button
            type="submit"
            aria-label="Log out"
            title={collapsed ? "Log out" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors w-full",
              collapsed && "justify-center px-0"
            )}
          >
            <IconLogout size={14} aria-hidden="true" />
            {!collapsed && "Log out"}
          </button>
        </form>

        {/* Collapse toggle */}
        <button
          type="button"
          onClick={onToggle}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors w-full",
            collapsed && "justify-center px-0"
          )}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <IconChevronRight size={14} />
          ) : (
            <>
              <IconChevronLeft size={14} />
              Collapse
            </>
          )}
        </button>
      </div>
    </aside>
  )
}
