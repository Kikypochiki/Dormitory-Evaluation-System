"use client"

import { useEffect, useState } from "react"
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
import { ScrollArea } from "@/components/ui/scroll-area"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
    const supabase = createClient()
    const [isLoading, setIsLoading] = useState(false)
    const [scoresMap, setScoresMap] = useState<Record<string, number | "">>({})
    const [feedbackComment, setFeedbackComment] = useState("")
    const [dormer, setDormer] = useState<Dormer | null>(null)
    const [periodCriteria, setPeriodCriteria] = useState<ExtendedPeriodCriteria[]>([])
    useEffect(() => {
        const fetchPeriodCriteria = async () => {
            if (!evaluationPeriodId) return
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
                if (error) {
                    throw error
                }
                setPeriodCriteria(data as ExtendedPeriodCriteria[])
            } catch (error) {
                console.error("Error fetching period criteria:", error)
                toast.error("Failed to load evaluation criteria.")
            }
        }
        fetchPeriodCriteria()
    }, [evaluationPeriodId])

    useEffect(() => {
        const fetchDormer = async () => {
            if (!targetDormerId) return
            try {
                const { data, error } = await supabase
                    .from("dormers")
                    .select("*")
                    .eq("id", targetDormerId)
                    .single()
                if (error) {
                    throw error
                }
                setDormer(data)
            } catch (error) {
                console.error("Error fetching dormer:", error)
                toast.error("Failed to load dormer information.")
            }
        }
        fetchDormer()
    }, [targetDormerId])
    useEffect(() => {
        const fetchScores = async () => {
            if (!targetDormerId || !evaluationPeriodId) return
            try {
                const { data, error } = await supabase
                    .from("subjective_scores")
                    .select("*")
                    .eq("period_evaluator_id", evaluatorId)
                    .eq("target_dormer_id", targetDormerId)
                    .eq("evaluation_period_id", evaluationPeriodId)

                if (error) {
                    throw error
                }
                const fetched = data as SubjectiveScores[]
                const mapping: Record<string, number> = {}
                fetched.forEach((s) => {
                    if (s && s.period_criteria_id) mapping[String(s.period_criteria_id)] = s.score ?? 0
                })
                setScoresMap(mapping)
                const fbMap = await fetchFeedbackByEvaluator(evaluationPeriodId, evaluatorId)
                setFeedbackComment(fbMap[targetDormerId] ?? "")
            } catch (error) {
                console.error("Error fetching scores:", error)
                toast.error("Failed to load existing scores.")
            } finally {
                setIsLoading(false)
            }
        }
        fetchScores()
    }, [evaluatorId, targetDormerId, evaluationPeriodId])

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
                const { error } = await supabase
                    .from("subjective_scores")
                    .update({ score: value })
                    .eq("period_criteria_id", pc.id)
                    .eq("period_evaluator_id", evaluatorId)
                    .eq("target_dormer_id", targetDormerId)
                    .eq("evaluation_period_id", evaluationPeriodId)

                if (error) {
                    throw error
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

            toast.success("Scores saved successfully.")
            if (onSuccessAction) {
                onSuccessAction()
            }
        } catch (error) {
            console.error("Error saving scores:", error)
            toast.error("Failed to save scores.")
        } finally {
            setIsLoading(false)
        }
    }

    const handleScoreChange = (criteriaId: string, value: string | number) => {
        const pc = periodCriteria.find((ec) => String(ec.id) === criteriaId)
        const max = pc?.max_score

        if (value === "") {
            setScoresMap((prev) => ({ ...prev, [criteriaId]: "" }))
            return
        }

        const numeric = Number(value)
        if (Number.isNaN(numeric)) {
            setScoresMap((prev) => ({ ...prev, [criteriaId]: "" }))
            return
        }

        let v = numeric
        if (typeof max === "number") {
            v = Math.max(0, Math.min(v, max))
        } else {
            v = Math.max(0, v)
        }

        setScoresMap((prevScores) => ({
            ...prevScores,
            [criteriaId]: v,
        }))
    }

    const isControlled = typeof open === "boolean"

    return (
        <Dialog open={open} onOpenChange={onOpenChangeAction}>
            {!isControlled && trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
            <DialogContent>
                <DialogHeader>
                    <DialogTitle className="text-primary">Edit Evaluation for {dormer && `${dormer.first_name} ${dormer.last_name}`}</DialogTitle>
                </DialogHeader>
                <ScrollArea className="max-h-[70vh]">
                    {dormer ? (
                        <div className="space-y-4 p-4">
                            {periodCriteria.map((pc) => (
                                <Card key={pc.id}>
                                    <CardHeader className="pb-2">
                                        <CardTitle className="text-base font-medium flex justify-between">
                                            <span>{pc.criteria.name}</span>
                                            <span className="text-xs text-muted-foreground font-normal">
                                                Max: {pc.max_score}
                                            </span>
                                        </CardTitle>
                                        <p className="text-sm text-muted-foreground">
                                            {pc.criteria.description}
                                        </p>
                                    </CardHeader>

                                    <CardContent>
                                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
                                            <label className="text-sm font-medium">Score:</label>
                                            <Input
                                                key={pc.id}
                                                type="number"
                                                value={scoresMap[String(pc.id)] ?? ""}
                                                onChange={(e) => handleScoreChange(String(pc.id), e.target.value)}
                                                min={0}
                                                max={pc.max_score}
                                                className="w-full sm:max-w-[200px]"
                                            />
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}

                            <div className="space-y-2 pt-2">
                                <div className="flex justify-between items-baseline">
                                    <label htmlFor="edit-evaluator-feedback" className="text-sm font-medium">
                                        Optional Remarks / Feedback
                                    </label>
                                    <span className="text-xs text-muted-foreground">
                                        {feedbackComment.length}/500
                                    </span>
                                </div>
                                <textarea
                                    id="edit-evaluator-feedback"
                                    rows={3}
                                    maxLength={500}
                                    placeholder="Share constructive notes (anonymous to the dormer)..."
                                    value={feedbackComment}
                                    onChange={(e) => setFeedbackComment(e.target.value)}
                                    className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-2xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                />
                            </div>
                        </div>
                    ) : (
                        <div>Loading dormer information...</div>
                    )}
                </ScrollArea>
                <DialogFooter>
                    <Button onClick={handleSave} disabled={isLoading}>
                        {isLoading ? <Spinner /> : "Save"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
