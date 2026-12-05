"use client"

import React, { useEffect, useState } from "react"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Dormer } from "@/types"
import { createClient } from "@/lib/supabase/client"
import { fetchAnonymousFeedbackForDormer } from "@/lib/evaluator-feedback"
import { Loader2, Copy, MessageSquare } from "lucide-react"
import { toast } from "sonner"
import { ScrollArea } from "@/components/ui/scroll-area"

interface CriteriaScoreRow {
    total_score: number
    period_criteria?: {
        weight?: number | null
        criteria?: {
            name?: string | null
            description?: string | null
        } | null
    } | null
}

interface RawSubjectiveRow {
    score: number
    period_evaluator?: {
        dormer_id?: string | null
    } | null
    period_criteria?: {
        criteria?: {
            name?: string | null
        } | null
    } | null
}

interface RawObjectiveRow {
    score: number
    period_criteria?: {
        criteria?: {
            name?: string | null
        } | null
    } | null
}

export function ViewRawScore({ dormer, trigger, evaluation_period_id }: { dormer: Dormer, trigger: React.ReactNode, evaluation_period_id: string }) {
    const [open, setOpen] = useState(false)
    const [scores, setScores] = useState<CriteriaScoreRow[]>([])
    const [rawSubjective, setRawSubjective] = useState<RawSubjectiveRow[]>([])
    const [rawObjective, setRawObjective] = useState<RawObjectiveRow[]>([])
    const [feedbackComments, setFeedbackComments] = useState<string[]>([])
    const [loading, setLoading] = useState(false)
    const supabase = React.useMemo(() => createClient(), [])

    useEffect(() => {
        if (!open || !evaluation_period_id || !dormer.id) return
        let cancelled = false

        const fetchScores = async () => {
            setLoading(true)
            const [criteriaRes, subRes, objRes, comments] = await Promise.all([
                supabase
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
                    .eq('evaluation_period_id', evaluation_period_id),
                supabase
                    .from('subjective_scores')
                    .select(`
                        score,
                        period_evaluator:period_evaluator_id (
                            dormer_id
                        ),
                        period_criteria:period_criteria_id (
                            criteria:criterion_id (name)
                        )
                    `)
                    .eq('target_dormer_id', dormer.id)
                    .eq('evaluation_period_id', evaluation_period_id),
                supabase
                    .from('objective_scores')
                    .select(`
                        score,
                        period_criteria:period_criteria_id (
                            criteria:criterion_id (name)
                        )
                    `)
                    .eq('target_dormer_id', dormer.id)
                    .eq('evaluation_period_id', evaluation_period_id),
                fetchAnonymousFeedbackForDormer(evaluation_period_id, dormer.id),
            ])

            if (cancelled) return

            if (!criteriaRes.error && criteriaRes.data) {
                setScores(criteriaRes.data as unknown as CriteriaScoreRow[])
            }
            if (!subRes.error && subRes.data) {
                setRawSubjective(subRes.data as unknown as RawSubjectiveRow[])
            }
            if (!objRes.error && objRes.data) {
                setRawObjective(objRes.data as unknown as RawObjectiveRow[])
            }
            setFeedbackComments(comments)

            setLoading(false)
        }

        void fetchScores()
        return () => {
            cancelled = true
        }
    }, [open, dormer.id, evaluation_period_id, supabase])

    const groupedSubjective = React.useMemo(() => {
        const grouped: Record<string, RawSubjectiveRow[]> = {}
        rawSubjective.forEach(score => {
            const evaluatorId = score.period_evaluator?.dormer_id || 'Unknown'
            if (!grouped[evaluatorId]) {
                grouped[evaluatorId] = []
            }
            grouped[evaluatorId].push(score)
        })
        return grouped
    }, [rawSubjective])

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                {trigger}
            </DialogTrigger>
            <DialogContent className="sm:max-w-xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Score Breakdown</DialogTitle>
                    <DialogDescription>
                        Detailed scores for {dormer.first_name} {dormer.last_name}
                    </DialogDescription>
                </DialogHeader>

                <Tabs defaultValue="criteria" className="w-full mt-4">
                    <TabsList className="grid w-full grid-cols-3">
                        <TabsTrigger value="criteria">Criteria Scores</TabsTrigger>
                        <TabsTrigger value="raw">Evaluator Scores</TabsTrigger>
                        <TabsTrigger value="feedback">
                            Remarks ({feedbackComments.length})
                        </TabsTrigger>
                    </TabsList>

                    <div className="mt-4">
                        {loading ? (
                            <div className="flex justify-center p-8">
                                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                            </div>
                        ) : (
                            <>
                                <TabsContent value="criteria" className="space-y-4">
                                    <ScrollArea className="h-[300px] pr-4">
                                        {scores.length === 0 ? (
                                            <p className="text-center text-muted-foreground py-8">No criteria scores available.</p>
                                        ) : (
                                            <div className="space-y-4">
                                                {scores.map((item, idx) => (
                                                    <div key={idx} className="flex items-start justify-between border-b pb-3 last:border-0">
                                                        <div className="space-y-1">
                                                            <p className="font-medium text-sm">
                                                                {item.period_criteria?.criteria?.name || 'Unknown Criteria'}
                                                            </p>
                                                            <p className="text-xs text-muted-foreground max-w-[250px]">
                                                                {item.period_criteria?.criteria?.description}
                                                            </p>
                                                        </div>
                                                        <div className="text-right">
                                                            <p className="font-bold text-primary">
                                                                {typeof item.total_score === 'number' ? item.total_score.toFixed(2) : item.total_score}
                                                            </p>
                                                            <p className="text-xs text-muted-foreground">
                                                                Weight: {item.period_criteria?.weight}%
                                                            </p>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </ScrollArea>
                                </TabsContent>

                                <TabsContent value="raw" className="space-y-6">
                                    <ScrollArea className="h-[300px] pr-4">
                                        {rawObjective.length > 0 && (
                                            <div className="space-y-3">
                                                <h4 className="font-semibold text-sm text-foreground/80 border-b pb-2">Objective Scores</h4>
                                                {rawObjective.map((score, idx) => (
                                                    <div key={idx} className="flex justify-between items-center text-sm">
                                                        <span>{score.period_criteria?.criteria?.name}</span>
                                                        <span className="font-mono bg-muted px-2 py-0.5 rounded">{score.score}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {Object.keys(groupedSubjective).length > 0 ? (
                                            <div className="space-y-4">
                                                <h4 className="font-semibold text-sm text-foreground/80 border-b pb-2">Peer Evaluations</h4>
                                                {Object.entries(groupedSubjective).map(([evaluatorId, evalScores], idx) => (
                                                    <div key={idx} className="bg-muted/30 p-3 rounded-lg space-y-2">
                                                        <button
                                                            onClick={() => {
                                                                if (evaluatorId !== 'Unknown') {
                                                                    navigator.clipboard.writeText(evaluatorId)
                                                                    toast.success("Evaluator ID copied")
                                                                }
                                                            }}
                                                            className="flex items-center gap-2 hover:text-primary transition-colors text-left group/copy"
                                                            title="Click to copy ID"
                                                        >
                                                            <p className="font-medium text-sm text-primary font-mono">
                                                                {evaluatorId === 'Unknown' ? 'Unknown Evaluator' : evaluatorId.slice(0, 8) + '...'}
                                                            </p>
                                                            {evaluatorId !== 'Unknown' && <Copy className="h-3 w-3 opacity-50 group-hover/copy:opacity-100 transition-opacity" />}
                                                        </button>
                                                        <div className="space-y-1 pl-2">
                                                            {evalScores.map((score, sIdx) => (
                                                                <div key={sIdx} className="flex justify-between items-center text-xs text-muted-foreground">
                                                                    <span>{score.period_criteria?.criteria?.name}</span>
                                                                    <span className="font-mono text-foreground">{score.score}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            rawObjective.length === 0 && (
                                                <p className="text-center text-muted-foreground py-8">No raw evaluator scores available.</p>
                                            )
                                        )}
                                    </ScrollArea>
                                </TabsContent>

                                <TabsContent value="feedback" className="space-y-4">
                                    <ScrollArea className="h-[300px] pr-4">
                                        {feedbackComments.length === 0 ? (
                                            <div className="flex flex-col items-center justify-center py-10 text-muted-foreground text-sm gap-2">
                                                <MessageSquare className="h-6 w-6 opacity-40" />
                                                <p>No qualitative remarks submitted for this dormer.</p>
                                            </div>
                                        ) : (
                                            <div className="space-y-3">
                                                {feedbackComments.map((comment, idx) => (
                                                    <div key={idx} className="rounded-lg border bg-muted/30 p-3.5 text-sm leading-relaxed">
                                                        <p className="text-xs font-medium text-muted-foreground mb-1">
                                                            Anonymous Remark #{idx + 1}
                                                        </p>
                                                        <p className="text-foreground">{comment}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </ScrollArea>
                                </TabsContent>
                            </>
                        )}
                    </div>
                </Tabs>
            </DialogContent>
        </Dialog>
    )
}
