"use client"

import React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Mail, Loader2, MailCheck } from "lucide-react"
import { getResultsEmail, getEvictedResultsEmail } from "@/lib/email-templates"
import { fetchAnonymousFeedbackForDormer } from "@/lib/evaluator-feedback"
import { getEmailSentAt, markEmailSent } from "@/lib/email-tracking"
import { Dormer } from "@/types"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"

interface SendResultsProps {
    dormer: Dormer
    evaluationPeriodId: string
    totalScore: number
    rank: number
    isEvicted: boolean
    isTiedAtCutoff?: boolean
}

export function SendResults({
    dormer,
    evaluationPeriodId,
    totalScore,
    rank,
    isEvicted,
    isTiedAtCutoff,
}: SendResultsProps) {
    const [sending, setSending] = React.useState(false)
    const [dialogOpen, setDialogOpen] = React.useState(false)
    const [subject, setSubject] = React.useState("Dormitory Evaluation Results")
    const [adminNote, setAdminNote] = React.useState("")
    const [includeRemarks, setIncludeRemarks] = React.useState(false)
    const [remarksText, setRemarksText] = React.useState("")
    const [loadingRemarks, setLoadingRemarks] = React.useState(false)
    const [sentAt, setSentAt] = React.useState<string | null>(() =>
        getEmailSentAt("result", evaluationPeriodId, dormer.id)
    )
    const supabase = React.useMemo(() => createClient(), [])

    React.useEffect(() => {
        const refresh = () => setSentAt(getEmailSentAt("result", evaluationPeriodId, dormer.id))
        refresh()
        window.addEventListener("email-tracking-updated", refresh)
        return () => window.removeEventListener("email-tracking-updated", refresh)
    }, [evaluationPeriodId, dormer.id])

    React.useEffect(() => {
        if (!dialogOpen) return
        let active = true
        const loadRemarks = async () => {
            setLoadingRemarks(true)
            try {
                const comments = await fetchAnonymousFeedbackForDormer(
                    evaluationPeriodId,
                    dormer.id
                )
                if (!active) return
                setRemarksText(comments.join("\n"))
                setIncludeRemarks(comments.length > 0)
            } finally {
                if (active) setLoadingRemarks(false)
            }
        }
        void loadRemarks()
        return () => {
            active = false
        }
    }, [dialogOpen, evaluationPeriodId, dormer.id])

    const handleSend = async () => {
        if (!dormer.email) {
            toast.error("This dormer has no email address.")
            return
        }

        setSending(true)
        try {
            const { data: criteriaData, error } = await supabase
                .from('results_per_criteria')
                .select(`
                    total_score,
                    period_criteria:period_criteria_id (
                        weight,
                        criteria:criterion_id (
                            name,
                            description
                        )
                    )
                `)
                .eq('target_dormer_id', dormer.id)
                .eq('evaluation_period_id', evaluationPeriodId)

            if (error) throw error
            if (!criteriaData || criteriaData.length === 0) {
                toast.error("No criteria results found for this dormer.")
                setSending(false)
                return
            }

            type CriteriaScoreRow = {
                total_score?: number | null
                period_criteria?: {
                    weight?: number | null
                    criteria?: { name?: string | null; description?: string | null } | null
                } | null
            }

            const formattedResults = (criteriaData as unknown as CriteriaScoreRow[]).map((item) => ({
                name: item.period_criteria?.criteria?.name || "Unknown Criteria",
                description: item.period_criteria?.criteria?.description || "",
                weight: item.period_criteria?.weight || 0,
                score: typeof item.total_score === 'number' ? item.total_score : 0
            }))

            const { data: periodData, error: periodError } = await supabase
                .from('evaluation_period')
                .select(`
                    semester,
                    school_year:school_year_id (
                        year
                    )
                `)
                .eq('id', evaluationPeriodId)
                .single()

            if (periodError || !periodData) {
                console.error("Error fetching period data:", periodError)
                throw new Error("Failed to fetch evaluation period details")
            }

            const rawSchoolYear = (periodData as { school_year?: { year?: string } | { year?: string }[] | null }).school_year
            const schoolYear = (Array.isArray(rawSchoolYear) ? rawSchoolYear[0]?.year : rawSchoolYear?.year) || "Unknown Year"
            const semester = periodData.semester || "Unknown Semester"

            const parsedRemarks = includeRemarks
                ? remarksText
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean)
                : []

            const emailOptions = {
                adminNote: adminNote.trim() || undefined,
                remarks: parsedRemarks,
            }

            const emailHtml = isEvicted
                ? getEvictedResultsEmail(
                    `${dormer.first_name} ${dormer.last_name}`,
                    formattedResults,
                    totalScore,
                    rank,
                    schoolYear,
                    semester,
                    emailOptions
                )
                : getResultsEmail(
                    `${dormer.first_name} ${dormer.last_name}`,
                    formattedResults,
                    totalScore,
                    rank,
                    schoolYear,
                    semester,
                    emailOptions
                )

            const response = await fetch("/api/send-email", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    to: dormer.email,
                    subject: subject.trim() || "Dormitory Evaluation Results",
                    html: emailHtml,
                }),
            });

            if (!response.ok) {
                const data = await response.json();
                console.error("Email send error:", data);
                throw new Error("Failed to send email");
            }

            const ts = markEmailSent("result", evaluationPeriodId, dormer.id)
            setSentAt(ts)
            toast.success(`Results sent to ${dormer.email}`)
            setDialogOpen(false)
        } catch (error) {
            console.error("Error sending results:", error)
            toast.error("Failed to send results email")
        } finally {
            setSending(false)
        }
    }

    return (
        <>
            <Button
                variant="ghost"
                size="icon"
                className={`h-8 w-8 transition-colors ${
                    sentAt ? "text-emerald-600 hover:text-emerald-700" : "text-muted-foreground hover:text-primary"
                }`}
                onClick={() => setDialogOpen(true)}
                disabled={sending}
                title={
                    sentAt
                        ? `Already sent to ${dormer.email} (${new Date(sentAt).toLocaleString()}) — click to resend`
                        : `Send results to ${dormer.email}`
                }
            >
                {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                ) : sentAt ? (
                    <MailCheck className="w-4 h-4" />
                ) : (
                    <Mail className="w-4 h-4" />
                )}
            </Button>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-[520px] max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
                    <DialogHeader className="p-6 pb-4 border-b shrink-0">
                        <DialogTitle>Customize &amp; Send Result Email</DialogTitle>
                        <DialogDescription>
                            Recipient: <b>{dormer.first_name} {dormer.last_name}</b> ({dormer.email}) · Rank #{rank}
                            {isTiedAtCutoff && (
                                <span className="block mt-1.5 text-amber-600 font-medium">
                                    Note: This dormer is tied at the eviction cutoff and is currently treated as retained.
                                </span>
                            )}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor={`subject-${dormer.id}`}>Email Subject</Label>
                            <Input
                                id={`subject-${dormer.id}`}
                                value={subject}
                                onChange={(e) => setSubject(e.target.value)}
                                placeholder="Dormitory Evaluation Results"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor={`note-${dormer.id}`}>Admin Note (Optional)</Label>
                            <textarea
                                id={`note-${dormer.id}`}
                                rows={3}
                                value={adminNote}
                                onChange={(e) => setAdminNote(e.target.value)}
                                placeholder="e.g., Clearance deadline, appeal office hours, or move-out instructions..."
                                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-2xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                        </div>

                        <div className="space-y-2.5 pt-2 border-t">
                            <div className="flex items-center gap-2">
                                <Checkbox
                                    id={`include-remarks-${dormer.id}`}
                                    checked={includeRemarks}
                                    onCheckedChange={(checked) => setIncludeRemarks(Boolean(checked))}
                                />
                                <Label htmlFor={`include-remarks-${dormer.id}`} className="text-sm font-medium cursor-pointer">
                                    Include anonymous peer remarks
                                </Label>
                            </div>

                            {includeRemarks && (
                                <div className="space-y-1">
                                    <p className="text-xs text-muted-foreground">
                                        {loadingRemarks
                                            ? "Loading remarks..."
                                            : "Edit or remove remarks below (one remark per line) before sending:"}
                                    </p>
                                    <textarea
                                        rows={4}
                                        value={remarksText}
                                        onChange={(e) => setRemarksText(e.target.value)}
                                        placeholder="No peer remarks found. You can type remarks here if desired..."
                                        className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-2xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    />
                                </div>
                            )}
                        </div>
                    </div>

                    <DialogFooter className="p-4 px-6 border-t bg-muted/20 shrink-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDialogOpen(false)}
                            disabled={sending}
                        >
                            Cancel
                        </Button>
                        <Button type="button" onClick={handleSend} disabled={sending}>
                            {sending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                            {sending ? "Sending..." : "Send Email"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
