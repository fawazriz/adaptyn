import { ResumeEditorShell } from "./_components/ResumeEditorShell"

export default async function ResumeEditorRoutePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <ResumeEditorShell key={id} resumeId={id} />
}
