"use client"

import { useEffect, useState } from "react"
import type { Profile } from "@/components/dashboard/types"
import { ResumeWorkspace } from "@/components/resumes/ResumeWorkspace"
import styles from "@/components/resumes/resumes.module.css"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { fetchProfile } from "@/lib/profile"
import { CareerProfilePanel } from "./_components/CareerProfilePanel"

const settingsTabClass = "h-11 flex-none cursor-pointer rounded-md border-muted-foreground/45 bg-card px-3.5 font-semibold text-foreground shadow-xs hover:border-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:hover:bg-primary"

export default function SettingsPage() {
  const [account, setAccount] = useState<Profile | null>(null)
  const [accountError, setAccountError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let ignore = false
    fetchProfile().then((profile: Profile | null) => {
      if (ignore) return
      if (profile) setAccount((current) => current ?? profile)
      else setAccountError(true)
    }).catch(() => {
      if (!ignore) setAccountError(true)
    })
    return () => { ignore = true }
  }, [attempt])

  return (
    <ResumeWorkspace accountProfile={account}>
      <div className={styles.library}>
        <header className={styles.heading}>
          <div><h1>Settings</h1><p>Manage your account and career information.</p></div>
        </header>
        <Tabs defaultValue="career" className="max-w-4xl gap-4">
          <TabsList aria-label="Settings sections" className="!h-auto max-w-full flex-wrap justify-start gap-2 bg-transparent p-0">
            <TabsTrigger value="account" className={settingsTabClass}>Account</TabsTrigger>
            <TabsTrigger value="career" className={settingsTabClass}>Career Profile</TabsTrigger>
            <TabsTrigger value="preferences" className={settingsTabClass}>Preferences</TabsTrigger>
            <TabsTrigger value="privacy" className={settingsTabClass}>Privacy &amp; Data</TabsTrigger>
          </TabsList>
          <TabsContent value="account" className="space-y-3 rounded-lg border border-border bg-card p-4 sm:p-5">
            <h2 className="text-base font-semibold">Account</h2>
            {account ? (
              <>
                <dl className="space-y-2 break-words">
                  <div><dt className="text-xs text-muted-foreground">Full name</dt><dd>{account.full_name || "Not set"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Sign-in email</dt><dd>{account.email}</dd></div>
                </dl>
                <p className="text-muted-foreground">Edit your display name and contact email in Career Profile.</p>
              </>
            ) : accountError ? (
              <div className="space-y-2"><p role="alert">Couldn’t load your account.</p>
                <Button variant="outline" onClick={() => { setAccountError(false); setAttempt(attempt + 1) }}>Retry</Button></div>
            ) : <p role="status">Loading account…</p>}
          </TabsContent>
          <TabsContent value="career" forceMount className="data-[state=inactive]:hidden">
            <CareerProfilePanel onIdentitySaved={setAccount} />
          </TabsContent>
          <TabsContent value="preferences" className="space-y-2 rounded-lg border border-border bg-card p-4 sm:p-5">
            <h2 className="text-base font-semibold">Preferences</h2>
            <p className="text-muted-foreground">There are no configurable preferences yet.</p>
          </TabsContent>
          <TabsContent value="privacy" className="space-y-2 rounded-lg border border-border bg-card p-4 sm:p-5">
            <h2 className="text-base font-semibold">Privacy &amp; Data</h2>
            <p className="text-muted-foreground">Your career profile is private to your account. You can remove individual records and clear your reference resume selection in Career Profile.</p>
          </TabsContent>
        </Tabs>
      </div>
    </ResumeWorkspace>
  )
}
