"use client"

import React from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { createClient } from "@/lib/supabase/client"
import {
  analyzeEvaluatorAnomalies,
  type EvaluatorAuditReport,
} from "@/lib/evaluator-audit"
import type {
  Dormer,
  ExtendedPeriodCriteria,
  PeriodEvaluators,
  SubjectiveScores,
} from "@/types"
import { ShieldAlert, CheckCircle2, AlertTriangle } from "lucide-react"

export function EvaluatorAuditDialog({
  evaluationId,
  evaluationTitle,
  open,
  onOpenChange,
}: {
  evaluationId: string
  evaluationTitle?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const supabase = React.useMemo(() => createClient(), [])
  const [loading, setLoading] = React.useState(true)
  const [reports, setReports] = React.useState<EvaluatorAuditReport[]>([])

  React.useEffect(() => {
    if (!open || !evaluationId) return
    let active = true

    const runAudit = async () => {
      setLoading(true)
      try {
        const [evRes, dormersRes, criteriaRes, scoresRes] = await Promise.all([
          supabase
            .from("period_evaluators")
            .select("*")
            .eq("evaluation_period_id", evaluationId),
          supabase.from("dormers").select("*"),
          supabase
            .from("period_criteria")
            .select(`*, criteria!inner (id, name, description, type)`)
            .eq("evaluation_period_id", evaluationId)
            .eq("criteria.type", "subjective"),
          supabase
            .from("subjective_scores")
            .select("*")
            .eq("evaluation_period_id", evaluationId),
        ])

        if (!active) return

        const analyzed = analyzeEvaluatorAnomalies({
          evaluators: (evRes.data ?? []) as PeriodEvaluators[],
          dormers: (dormersRes.data ?? []) as Dormer[],
          criteria: (criteriaRes.data ?? []) as unknown as ExtendedPeriodCriteria[],
          scores: (scoresRes.data ?? []) as SubjectiveScores[],
        })
        setReports(analyzed)
      } catch (err) {
        console.error("Failed to run evaluator audit:", err)
        if (active) setReports([])
      } finally {
        if (active) setLoading(false)
      }
    }

    void runAudit()
    return () => {
      active = false
    }
  }, [open, evaluationId, supabase])

  const flaggedCount = reports.filter((r) => r.flags.length > 0).length
  const cleanCount = reports.length - flaggedCount

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!w-[92vw] !max-w-[780px] max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
        <div className="p-6 pb-4 border-b">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-600" />
              Evaluator Bias &amp; Anomaly Audit
            </DialogTitle>
            <DialogDescription>
              {evaluationTitle ? `${evaluationTitle} — ` : ""}
              Detects uniform voting, roommate bias, and extreme outlier scores relative to peer medians.
            </DialogDescription>
          </DialogHeader>

          {!loading && reports.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 mt-4">
              <Badge variant="secondary">{reports.length} Evaluators</Badge>
              {flaggedCount > 0 ? (
                <Badge variant="outline" className="bg-amber-500/15 text-amber-700 border-amber-300 gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {flaggedCount} Flagged
                </Badge>
              ) : (
                <Badge variant="outline" className="bg-emerald-500/15 text-emerald-700 border-emerald-200 gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  No anomalies detected
                </Badge>
              )}
              <Badge variant="outline" className="text-muted-foreground">
                {cleanCount} Clean
              </Badge>
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-6">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="rounded-lg border p-4 space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-72" />
                </div>
              ))}
            </div>
          ) : reports.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No evaluators assigned to this evaluation session yet.
            </div>
          ) : (
            <div className="space-y-3">
              {reports.map((report) => {
                const isFlagged = report.flags.length > 0
                return (
                  <div
                    key={report.periodEvaluatorId}
                    className={`rounded-lg border p-4 space-y-3 ${
                      isFlagged
                        ? "border-amber-300/80 bg-amber-50/40 dark:bg-amber-950/20 dark:border-amber-800/60"
                        : "bg-card"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">{report.evaluatorName}</p>
                        <p className="text-xs text-muted-foreground">
                          {report.evaluatorRoom ? `Room ${report.evaluatorRoom} · ` : ""}
                          {report.dormersScoredCount} dormer{report.dormersScoredCount !== 1 ? "s" : ""} scored
                          {report.averagePct !== null ? ` · Avg ${report.averagePct}%` : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isFlagged ? (
                          report.flags.map((flag) => (
                            <Badge
                              key={flag.type}
                              variant={flag.severity === "high" ? "destructive" : "outline"}
                              className={
                                flag.severity === "warning"
                                  ? "bg-amber-500/15 text-amber-700 border-amber-300"
                                  : ""
                              }
                            >
                              {flag.label}
                            </Badge>
                          ))
                        ) : (
                          <Badge variant="outline" className="bg-emerald-500/15 text-emerald-700 border-emerald-200 gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Clean
                          </Badge>
                        )}
                      </div>
                    </div>

                    {isFlagged && (
                      <div className="space-y-2 pt-1 border-t border-amber-200/60 dark:border-amber-800/40">
                        <ul className="space-y-1 text-xs text-muted-foreground">
                          {report.flags.map((flag) => (
                            <li key={flag.type}>• {flag.description}</li>
                          ))}
                        </ul>

                        {report.outliers.length > 0 && (
                          <div className="rounded-md bg-background/80 border p-2.5 space-y-1.5">
                            <p className="text-[11px] font-semibold text-foreground">
                              Extreme Outlier Votes (vs Peer Median):
                            </p>
                            {report.outliers.slice(0, 6).map((o, idx) => (
                              <div
                                key={idx}
                                className="flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <span>
                                  <span className="font-medium">{o.dormerName}</span>{" "}
                                  <span className="text-muted-foreground">({o.criteriaName})</span>
                                </span>
                                <span className="tabular-nums">
                                  Gave{" "}
                                  <span
                                    className={
                                      o.direction === "low"
                                        ? "font-semibold text-destructive"
                                        : "font-semibold text-amber-600"
                                    }
                                  >
                                    {o.givenScore}/{o.maxScore}
                                  </span>{" "}
                                  <span className="text-muted-foreground">
                                    (median {o.peerMedian})
                                  </span>
                                </span>
                              </div>
                            ))}
                            {report.outliers.length > 6 && (
                              <p className="text-[11px] text-muted-foreground">
                                +{report.outliers.length - 6} more outlier vote(s)
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
