"use client"

import { useEffect, useState, useMemo } from "react"
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { ExtendedPeriodCriteria, SubjectiveScores, Dormer } from "@/types"
import { createClient } from "@/lib/supabase/client"
import { storeResultsPerDormer } from "@/lib/store-results"
import { fetchFeedbackByEvaluator, saveEvaluatorFeedback } from "@/lib/evaluator-feedback"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

export function EvaluationEdit({
    trigger,
    evaluatorId,
    targetDormerId,
    evaluationPeriodId,
    onSuccessAction,
    open,
    onOpenChangeAction,
}: {
    trigger?: React.ReactNode
    evaluatorId: string
    targetDormerId: string
    evaluationPeriodId: string
    onSuccessAction?: () => void
    open?: boolean
    onOpenChangeAction?: (open: boolean) => void
}) {
    const supabase = useMemo(() => createClient(), [])
    const [isLoading, setIsLoading] = useState(false)
    const [isFetching, setIsFetching] = useState(false)
    const [scoresMap, setScoresMap] = useState<Record<string, string>>({})
    const [feedbackComment, setFeedbackComment] = useState("")
    const [dormer, setDormer] = useState<Dormer | null>(null)
    const [periodCriteria, setPeriodCriteria] = useState<ExtendedPeriodCriteria[]>([])

    useEffect(() => {
        if (!evaluationPeriodId) return
        let active = true
        const fetchPeriodCriteria = async () => {
            try {
                const { data, error } = await supabase
                    .from("period_criteria")
                    .select(`
                        *,
                        criteria!inner (
                            id, name, description, type
                        )
                    `)
                    .eq("evaluation_period_id", evaluationPeriodId)
                    .eq("criteria.type", "subjective")
                if (error) throw error
                if (active) setPeriodCriteria(data as ExtendedPeriodCriteria[])
            } catch (error) {
                console.error("Error fetching period criteria:", error)
                toast.error("Failed to load evaluation criteria.")
            }
        }
        void fetchPeriodCriteria()
        return () => {
            active = false
        }
    }, [evaluationPeriodId, supabase])

    useEffect(() => {
        if (!targetDormerId) return
        let active = true
        const fetchDormer = async () => {
            try {
                const { data, error } = await supabase
                    .from("dormers")
                    .select("*")
                    .eq("id", targetDormerId)
                    .single()
                if (error) throw error
                if (active) setDormer(data)
            } catch (error) {
                console.error("Error fetching dormer:", error)
                toast.error("Failed to load dormer information.")
            }
        }
        void fetchDormer()
        return () => {
            active = false
        }
    }, [targetDormerId, supabase])

    useEffect(() => {
        if (!targetDormerId || !evaluationPeriodId || !evaluatorId) return
        let active = true
        const fetchScores = async () => {
            setIsFetching(true)
            try {
                const [scoresRes, fbMap] = await Promise.all([
                    supabase
                        .from("subjective_scores")
                        .select("*")
                        .eq("period_evaluator_id", evaluatorId)
                        .eq("target_dormer_id", targetDormerId)
                        .eq("evaluation_period_id", evaluationPeriodId),
                    fetchFeedbackByEvaluator(evaluationPeriodId, evaluatorId),
                ])

                if (scoresRes.error) throw scoresRes.error
                if (!active) return

                const fetched = (scoresRes.data ?? []) as SubjectiveScores[]
                const mapping: Record<string, string> = {}
                fetched.forEach((s) => {
                    if (s && s.period_criteria_id) {
                        mapping[String(s.period_criteria_id)] = String(s.score ?? "")
                    }
                })
                setScoresMap(mapping)
                setFeedbackComment(fbMap[targetDormerId] ?? "")
            } catch (error) {
                console.error("Error fetching scores:", error)
                toast.error("Failed to load existing scores.")
            } finally {
                if (active) setIsFetching(false)
            }
        }
        void fetchScores()
        return () => {
            active = false
        }
    }, [evaluatorId, targetDormerId, evaluationPeriodId, supabase])

    const handleScoreChange = (criteriaId: string, value: string) => {
        if (!/^\d*\.?\d*$/.test(value)) return

        const pc = periodCriteria.find((ec) => String(ec.id) === criteriaId)
        const max = pc?.max_score

        if (value === "") {
            setScoresMap((prev) => ({ ...prev, [criteriaId]: "" }))
            return
        }

        const numeric = Number(value)
        if (typeof max === "number" && !Number.isNaN(numeric) && numeric > max) {
            setScoresMap((prev) => ({ ...prev, [criteriaId]: String(max) }))
            return
        }

        setScoresMap((prev) => ({
            ...prev,
            [criteriaId]: value,
        }))
    }

    const handleSave = async () => {
        for (const pc of periodCriteria) {
            const raw = scoresMap[String(pc.id)]
            if (raw === "" || raw === undefined || raw === null) {
                toast.error(`Please input a score for "${pc.criteria.name}".`)
                return
            }
            const numeric = Number(raw)
            if (Number.isNaN(numeric) || numeric < 0) {
                toast.error(`Please input a valid non-negative score for "${pc.criteria.name}".`)
                return
            }
            if (typeof pc.max_score === "number" && numeric > pc.max_score) {
                toast.error(`Score for "${pc.criteria.name}" exceeds max of ${pc.max_score}.`)
                return
            }
        }

        setIsLoading(true)
        try {
            for (const pc of periodCriteria) {
                const value = Number(scoresMap[String(pc.id)])
                const { data: existing } = await supabase
                    .from("subjective_scores")
                    .select("id")
                    .eq("period_criteria_id", pc.id)
                    .eq("period_evaluator_id", evaluatorId)
                    .eq("target_dormer_id", targetDormerId)
                    .eq("evaluation_period_id", evaluationPeriodId)
                    .maybeSingle()

                if (existing) {
                    const { error } = await supabase
                        .from("subjective_scores")
                        .update({ score: value })
                        .eq("id", existing.id)
                    if (error) throw error
                } else {
                    const { error } = await supabase
                        .from("subjective_scores")
                        .insert({
                            period_criteria_id: pc.id,
                            period_evaluator_id: evaluatorId,
                            target_dormer_id: targetDormerId,
                            evaluation_period_id: evaluationPeriodId,
                            score: value,
                        })
                    if (error) throw error
                }
            }

            if (evaluationPeriodId && evaluatorId && targetDormerId) {
                await saveEvaluatorFeedback({
                    evaluationPeriodId,
                    periodEvaluatorId: evaluatorId,
                    targetDormerId,
                    comment: feedbackComment,
                })
            }

            if (evaluationPeriodId) {
                try {
                    await storeResultsPerDormer(evaluationPeriodId)
                } catch (calcErr) {
                    console.error("Failed to auto-recalculate results:", calcErr)
                }
            }

            toast.success("Scores updated successfully!")
            onSuccessAction?.()
        } catch (error) {
            console.error("Error saving scores:", error)
            toast.error("Failed to save scores.")
        } finally {
            setIsLoading(false)
        }
    }

    const isControlled = typeof open === "boolean"

    return (
        <Dialog open={open} onOpenChange={onOpenChangeAction}>
            {!isControlled && trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
            <DialogContent className="sm:max-w-lg w-[95vw] max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl">
                <DialogHeader className="p-6 pb-4 border-b bg-muted/10 shrink-0">
                    <DialogTitle className="text-xl flex flex-col gap-1">
                        <span>Edit Evaluation</span>
                        {dormer && (
                            <span className="text-base font-normal text-muted-foreground">
                                for {dormer.first_name} {dormer.last_name}
                            </span>
                        )}
                    </DialogTitle>
                </DialogHeader>

                <div className="flex-1 min-h-0 overflow-y-auto p-6">
                    {dormer && !isFetching ? (
                        <div className="space-y-6">
                            {periodCriteria.map((pc) => {
                                const cid = String(pc.id)
                                const currentVal = scoresMap[cid] ?? ""
                                return (
                                    <div key={pc.id} className="space-y-2">
                                        <div className="flex justify-between items-baseline">
                                            <label
                                                htmlFor={`edit-criteria-${pc.id}`}
                                                className="text-sm font-semibold leading-none"
                                            >
                                                {pc.criteria.name}
                                            </label>
                                            <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded">
                                                Max: {pc.max_score}
                                            </span>
                                        </div>

                                        {pc.criteria.description && (
                                            <p className="text-xs text-muted-foreground leading-snug">
                                                {pc.criteria.description}
                                            </p>
                                        )}

                                        <div className="space-y-2.5 mt-1.5">
                                            {typeof pc.max_score === "number" &&
                                            pc.max_score >= 1 &&
                                            pc.max_score <= 10 ? (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {Array.from({ length: pc.max_score }, (_, i) => i + 1).map((n) => {
                                                        const selected =
                                                            Number(currentVal) === n && currentVal !== ""
                                                        return (
                                                            <Button
                                                                key={n}
                                                                type="button"
                                                                size="sm"
                                                                variant={selected ? "default" : "outline"}
                                                                className="h-9 min-w-[2.25rem] px-2.5 font-semibold tabular-nums"
                                                                onClick={() => handleScoreChange(cid, String(n))}
                                                            >
                                                                {n}
                                                            </Button>
                                                        )
                                                    })}
                                                </div>
                                            ) : typeof pc.max_score === "number" && pc.max_score > 10 ? (
                                                <input
                                                    type="range"
                                                    min={0}
                                                    max={pc.max_score}
                                                    step={1}
                                                    value={currentVal !== "" ? Number(currentVal) : 0}
                                                    onChange={(e) => handleScoreChange(cid, e.target.value)}
                                                    className="w-full accent-primary cursor-pointer"
                                                />
                                            ) : null}
                                            <Input
                                                id={`edit-criteria-${pc.id}`}
                                                type="text"
                                                inputMode="decimal"
                                                placeholder={`0 - ${pc.max_score}`}
                                                value={currentVal}
                                                onChange={(e) => handleScoreChange(cid, e.target.value)}
                                                className="h-11 text-base font-medium tabular-nums pl-4"
                                            />
                                        </div>
                                    </div>
                                )
                            })}

                            <div className="space-y-2 pt-2 border-t">
                                <div className="flex justify-between items-baseline">
                                    <label htmlFor="edit-evaluator-feedback" className="text-sm font-semibold leading-none">
                                        Optional Remarks / Feedback
                                    </label>
                                    <span className="text-xs text-muted-foreground">
                                        {feedbackComment.length}/500
                                    </span>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    Share constructive notes (anonymous to the dormer).
                                </p>
                                <textarea
                                    id="edit-evaluator-feedback"
                                    rows={3}
                                    maxLength={500}
                                    placeholder="e.g., Keeps room tidy, respects quiet hours..."
                                    value={feedbackComment}
                                    onChange={(e) => setFeedbackComment(e.target.value)}
                                    className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-2xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                />
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-center justify-center p-8 text-muted-foreground">
                            <Spinner />
                        </div>
                    )}
                </div>

                <DialogFooter className="p-6 pt-3 border-t bg-muted/10 shrink-0">
                    <Button
                        size="lg"
                        className="w-full text-base font-semibold shadow-sm"
                        onClick={handleSave}
                        disabled={isLoading || isFetching}
                    >
                        {isLoading ? <Spinner className="mr-2" /> : "Save Changes"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
