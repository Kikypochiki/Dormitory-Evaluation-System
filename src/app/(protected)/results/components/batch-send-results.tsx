"use client"

import React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Loader2, Send } from "lucide-react"
import { getResultsEmail, getEvictedResultsEmail } from "@/lib/email-templates"
import { fetchAnonymousFeedbackForDormer } from "@/lib/evaluator-feedback"
import { getSentIdsForScope, markEmailSent } from "@/lib/email-tracking"
import { getEvictionStatus } from "@/lib/ranking"
import { Dormer, Results } from "@/types"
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

interface BatchSendResultsProps {
    evaluationPeriodId: string
    results: Results[]
    allResults: Results[]
    dormers: Dormer[]
    getRank: (resultId: string) => number
    evictedCount: number
}

export function BatchSendResults({
    evaluationPeriodId,
    results,
    allResults,
    dormers,
    getRank,
    evictedCount,
}: BatchSendResultsProps) {
    const [sending, setSending] = React.useState(false)
    const [dialogOpen, setDialogOpen] = React.useState(false)
    const [subject, setSubject] = React.useState("Dormitory Evaluation Results")
    const [adminNote, setAdminNote] = React.useState("")
    const [includeRemarks, setIncludeRemarks] = React.useState(false)
    const [skipAlreadySent, setSkipAlreadySent] = React.useState(true)
    const [sentIds, setSentIds] = React.useState<Set<string>>(() =>
        getSentIdsForScope("result", evaluationPeriodId)
    )
    const supabase = React.useMemo(() => createClient(), [])
    const [progress, setProgress] = React.useState({ current: 0, total: 0, success: 0, failed: 0 })

    React.useEffect(() => {
        const refresh = () => setSentIds(getSentIdsForScope("result", evaluationPeriodId))
        refresh()
        window.addEventListener("email-tracking-updated", refresh)
        return () => window.removeEventListener("email-tracking-updated", refresh)
    }, [evaluationPeriodId])

    const alreadySentCount = React.useMemo(
        () => results.filter((r) => sentIds.has(r.target_dormer_id)).length,
        [results, sentIds]
    )

    const targetResults = React.useMemo(
        () =>
            skipAlreadySent
                ? results.filter((r) => !sentIds.has(r.target_dormer_id))
                : results,
        [results, sentIds, skipAlreadySent]
    )

    const handleBatchSend = async () => {
        if (targetResults.length === 0) {
            toast.info("All listed dormers have already been emailed.")
            setDialogOpen(false)
            return
        }
        setSending(true)
        setProgress({ current: 0, total: targetResults.length, success: 0, failed: 0 })

        let successCount = 0
        let failCount = 0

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
            toast.error("Failed to fetch evaluation period details")
            setSending(false)
            return
        }

        const rawSchoolYear = (periodData as { school_year?: { year?: string } | { year?: string }[] | null }).school_year
        const schoolYear = (Array.isArray(rawSchoolYear) ? rawSchoolYear[0]?.year : rawSchoolYear?.year) || "Unknown Year"
        const semester = periodData.semester || "Unknown Semester"

        for (const result of targetResults) {
            setProgress(prev => ({ ...prev, current: prev.current + 1 }))

            const dormer = dormers.find(d => d.id === result.target_dormer_id)
            if (!dormer || !dormer.email) {
                failCount++;
                continue;
            }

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

                if (error || !criteriaData) {
                    console.error(`Error fetching criteria for ${dormer.email}`, error);
                    failCount++;
                    continue;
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

                const remarks = includeRemarks
                    ? await fetchAnonymousFeedbackForDormer(evaluationPeriodId, dormer.id)
                    : []

                const emailOptions = {
                    adminNote: adminNote.trim() || undefined,
                    remarks,
                }

                const { isEvicted } = getEvictionStatus(result.id, allResults, evictedCount)
                const emailHtml = isEvicted
                    ? getEvictedResultsEmail(
                        `${dormer.first_name} ${dormer.last_name}`,
                        formattedResults,
                        result.total_weighted_score,
                        getRank(result.id),
                        schoolYear,
                        semester,
                        emailOptions
                    )
                    : getResultsEmail(
                        `${dormer.first_name} ${dormer.last_name}`,
                        formattedResults,
                        result.total_weighted_score,
                        getRank(result.id),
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
                    failCount++;
                } else {
                    markEmailSent("result", evaluationPeriodId, dormer.id)
                    successCount++;
                }
            } catch (err) {
                console.error(`Failed to send to ${dormer.email}`, err);
                failCount++;
            }
        }

        setSending(false)
        setDialogOpen(false)

        if (successCount > 0) toast.success(`Successfully sent ${successCount} emails.`)
        if (failCount > 0) toast.error(`Failed to send ${failCount} emails.`)
    }

    return (
        <>
            <Button
                variant="outline"
                size="sm"
                onClick={() => setDialogOpen(true)}
                disabled={sending}
            >
                {sending ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                    <Send className="w-4 h-4 mr-2" />
                )}
                {sending ? `Sending ${progress.current}/${progress.total}` : "Send to All"}
            </Button>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-[500px] max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
                    <DialogHeader className="p-6 pb-4 border-b shrink-0">
                        <DialogTitle>Batch Send Evaluation Results</DialogTitle>
                        <DialogDescription>
                            Customize the email before sending to <b>{targetResults.length}</b> dormer{targetResults.length !== 1 ? "s" : ""}
                            {alreadySentCount > 0 ? ` (${alreadySentCount} already emailed)` : ""}.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="batch-email-subject">Email Subject</Label>
                            <Input
                                id="batch-email-subject"
                                value={subject}
                                onChange={(e) => setSubject(e.target.value)}
                                placeholder="Dormitory Evaluation Results"
                                disabled={sending}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="batch-admin-note">Admin Note for All Recipients (Optional)</Label>
                            <textarea
                                id="batch-admin-note"
                                rows={3}
                                value={adminNote}
                                onChange={(e) => setAdminNote(e.target.value)}
                                placeholder="e.g., Clearance schedule, appeal window, or important reminders..."
                                disabled={sending}
                                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-2xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                        </div>

                        {alreadySentCount > 0 && (
                            <div className="flex items-start gap-2 pt-2 border-t">
                                <Checkbox
                                    id="batch-skip-sent"
                                    checked={skipAlreadySent}
                                    onCheckedChange={(checked) => setSkipAlreadySent(Boolean(checked))}
                                    disabled={sending}
                                    className="mt-0.5"
                                />
                                <div className="space-y-0.5">
                                    <Label htmlFor="batch-skip-sent" className="text-sm font-medium cursor-pointer">
                                        Skip {alreadySentCount} dormer{alreadySentCount !== 1 ? "s" : ""} already emailed
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                        Prevents double-emailing when retrying failed deliveries.
                                    </p>
                                </div>
                            </div>
                        )}

                        <div className="flex items-start gap-2 pt-2 border-t">
                            <Checkbox
                                id="batch-include-remarks"
                                checked={includeRemarks}
                                onCheckedChange={(checked) => setIncludeRemarks(Boolean(checked))}
                                disabled={sending}
                                className="mt-0.5"
                            />
                            <div className="space-y-0.5">
                                <Label htmlFor="batch-include-remarks" className="text-sm font-medium cursor-pointer">
                                    Include each dormer&apos;s anonymous peer remarks
                                </Label>
                                <p className="text-xs text-muted-foreground">
                                    Leave unchecked if you prefer to review remarks individually before sharing.
                                </p>
                            </div>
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
                        <Button type="button" onClick={handleBatchSend} disabled={sending}>
                            {sending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                            {sending ? `Sending ${progress.current}/${progress.total}...` : "Start Sending"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
