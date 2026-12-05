"use client"

import React from 'react'
import { Button } from '@/components/ui/button'
import { Plus, MoreHorizontal, Calendar, Users, FileText, Trash2, CheckCircle2, Clock, AlertCircle, UserMinus, ShieldAlert } from 'lucide-react'
import { EvaluationAddForm } from '../evaluation/components/evaluation-add-form'
import { EvaluationPeriod } from '@/types'
import { createClient } from '@/lib/supabase/client'
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/components/ui/card"
import { Badge } from '@/components/ui/badge'
import { EvaluationDelete } from '../evaluation/components/evaluation-delete'
import { ManageEvaluators } from '../evaluation/components/manage-evaluators'
import { CriteriaAdd } from './components/criteria-add'
import { EvaluationObjectiveInput } from './components/evaluation-objective-input'
import { EvaluatorAuditDialog } from './components/evaluator-audit-dialog'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { storeResultsPerDormer } from "@/lib/store-results"
import { getSessionEvictedCount, saveSessionEvictedCount } from "@/lib/evicted-count"

export default function EvaluationPage() {
    const supabase = React.useMemo(() => createClient(), [])
    const [evaluations, setEvaluations] = React.useState<EvaluationPeriod[]>([])
    const [isLoading, setIsLoading] = React.useState(true)
    const [updatingStatusId, setUpdatingStatusId] = React.useState<string | null>(null)
    const [activeDialog, setActiveDialog] = React.useState<
        { type: "criteria" | "evaluators" | "objective" | "audit" | "delete"; evaluation: EvaluationPeriod } | null
    >(null)
    const [editingEvictedPeriod, setEditingEvictedPeriod] = React.useState<EvaluationPeriod | null>(null)
    const [evictedCountInput, setEvictedCountInput] = React.useState<string>("0")
    const [isSavingEvicted, setIsSavingEvicted] = React.useState(false)

    const openEvictedDialog = (evaluation: EvaluationPeriod) => {
        setEditingEvictedPeriod(evaluation)
        setEvictedCountInput(String(getSessionEvictedCount(evaluation)))
    }

    const handleEvictedCountSave = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editingEvictedPeriod) return

        const parsed = parseInt(evictedCountInput, 10)
        const safeCount = Number.isNaN(parsed) || parsed < 0 ? 0 : parsed
        setIsSavingEvicted(true)
        try {
            const { savedToDb, missingColumn } = await saveSessionEvictedCount(
                editingEvictedPeriod.id,
                safeCount
            )
            setEvaluations((prev) =>
                prev.map((ev) =>
                    ev.id === editingEvictedPeriod.id
                        ? { ...ev, evicted_count: safeCount }
                        : ev
                )
            )
            if (savedToDb) {
                toast.success(`Evicted count updated to ${safeCount}`)
            } else if (missingColumn) {
                toast.success(`Evicted count updated to ${safeCount} (saved locally — add evicted_count column in Supabase to persist across devices)`)
            } else {
                toast.error("Failed to save evicted count to database")
                return
            }
            setEditingEvictedPeriod(null)
        } finally {
            setIsSavingEvicted(false)
        }
    }

    const handleStatusChange = async (
        evaluationId: string,
        newStatus: EvaluationPeriod['status']
    ) => {
        setUpdatingStatusId(evaluationId)
        try {
            // Pre-launch readiness check before activating an evaluation session
            if (newStatus === "active") {
                const [criteriaRes, evaluatorsRes] = await Promise.all([
                    supabase
                        .from("period_criteria")
                        .select("weight")
                        .eq("evaluation_period_id", evaluationId),
                    supabase
                        .from("period_evaluators")
                        .select("id")
                        .eq("evaluation_period_id", evaluationId),
                ])

                if (criteriaRes.error || evaluatorsRes.error) {
                    console.error("Readiness check failed:", criteriaRes.error ?? evaluatorsRes.error)
                    toast.error("Could not verify session readiness. Please try again.")
                    return
                }

                const totalWeight = Number(
                    (criteriaRes.data ?? [])
                        .reduce((sum, c: { weight: number }) => sum + (Number(c.weight) || 0), 0)
                        .toFixed(2)
                )
                const evaluatorCount = (evaluatorsRes.data ?? []).length

                const issues: string[] = []
                if (Math.abs(totalWeight - 100) >= 0.01) {
                    issues.push(`criteria weights total ${totalWeight}% (must be 100%)`)
                }
                if (evaluatorCount === 0) {
                    issues.push("at least 1 evaluator must be assigned")
                }

                if (issues.length > 0) {
                    toast.error(`Cannot activate session: ${issues.join(" and ")}.`)
                    return
                }
            }

            const { error } = await supabase
                .from("evaluation_period")
                .update({ status: newStatus })
                .eq("id", evaluationId)

            if (error) {
                console.error("Error updating evaluation status:", error)
                toast.error("Failed to update session status")
                return
            }

            setEvaluations((prev) =>
                prev.map((ev) =>
                    ev.id === evaluationId ? { ...ev, status: newStatus } : ev
                )
            )
            if (newStatus === "closed") {
                try {
                    await storeResultsPerDormer(evaluationId)
                    toast.success("Session closed and final results calculated")
                } catch (calcErr) {
                    console.error("Error calculating results on close:", calcErr)
                    toast.success("Session status updated to closed")
                }
            } else {
                toast.success(`Session status updated to ${newStatus}`)
            }
        } catch (error) {
            console.error("Unexpected error updating status:", error)
            toast.error("Failed to update session status")
        } finally {
            setUpdatingStatusId(null)
        }
    }

    const fetchEvaluations = React.useCallback(async () => {
        setIsLoading(true)
        try {
            const { data, error } = await supabase
                .from("evaluation_period")
                .select("*")
                .order('created_at', { ascending: false })

            if (error) {
                console.error("Error fetching evaluations:", error)
                setEvaluations([])
            } else {
                setEvaluations(data as EvaluationPeriod[])
            }
        } catch (error) {
            console.error("Unexpected error fetching evaluations:", error)
            setEvaluations([])
        } finally {
            setIsLoading(false)
        }
    }, [supabase])

    React.useEffect(() => {
        let active = true
        const loadInitial = async () => {
            try {
                const { data, error } = await supabase
                    .from("evaluation_period")
                    .select("*")
                    .order('created_at', { ascending: false })
                if (!active) return
                if (error) {
                    console.error("Error fetching evaluations:", error)
                    setEvaluations([])
                } else {
                    setEvaluations(data as EvaluationPeriod[])
                }
            } catch (error) {
                console.error("Unexpected error fetching evaluations:", error)
                if (active) setEvaluations([])
            } finally {
                if (active) setIsLoading(false)
            }
        }
        void loadInitial()
        const channel = supabase.channel('realtime-evaluations')
            .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'evaluation_period',
            }, () => {
                void fetchEvaluations();
            })
            .subscribe();
        return () => {
            active = false
            supabase.removeChannel(channel);
        };
    }, [fetchEvaluations, supabase]);

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'active': return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/25 border-emerald-200'
            case 'pending': return 'bg-amber-500/15 text-amber-700 dark:text-amber-400 hover:bg-amber-500/25 border-amber-200'
            case 'closed': return 'bg-slate-500/15 text-slate-700 dark:text-slate-400 hover:bg-slate-500/25 border-slate-200'
            default: return 'bg-slate-100 text-slate-800'
        }
    }

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'active': return <CheckCircle2 className="w-3 h-3 mr-1" />
            case 'pending': return <Clock className="w-3 h-3 mr-1" />
            case 'closed': return <AlertCircle className="w-3 h-3 mr-1" />
            default: return null
        }
    }

    if (isLoading) {
        return (
            <div className="p-6 sm:p-8 lg:p-10 w-full space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <Skeleton className="h-8 w-48 mb-2" />
                        <Skeleton className="h-4 w-64" />
                    </div>
                    <Skeleton className="h-10 w-40" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                        <Card key={i} className="overflow-hidden">
                            <CardHeader className="pb-4">
                                <div className="flex justify-between items-start">
                                    <Skeleton className="h-6 w-3/4" />
                                    <Skeleton className="h-8 w-8 rounded-full" />
                                </div>
                                <Skeleton className="h-4 w-1/2 mt-2" />
                            </CardHeader>
                            <CardContent className="pb-4">
                                <div className="space-y-2">
                                    <Skeleton className="h-4 w-full" />
                                    <Skeleton className="h-4 w-2/3" />
                                </div>
                            </CardContent>
                            <CardFooter className="bg-muted/50 p-4">
                                <Skeleton className="h-4 w-1/3" />
                            </CardFooter>
                        </Card>
                    ))}
                </div>
            </div>
        )
    }

    return (
        <div className="p-6 sm:p-8 lg:p-10 w-full space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-foreground">Evaluation Sessions</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">Manage evaluation periods, criteria, and results</p>
                </div>
                <EvaluationAddForm onSuccess={fetchEvaluations} trigger={
                    <Button className="w-full sm:w-auto shadow-sm">
                        <Plus className="mr-2 h-4 w-4" /> Create Session
                    </Button>
                } />
            </div>

            {evaluations.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed rounded-xl bg-muted/30">
                    <div className="bg-background p-4 rounded-full shadow-sm mb-4">
                        <Calendar className="h-8 w-8 text-muted-foreground" />
                    </div>
                    <h3 className="text-lg font-semibold">No evaluation sessions</h3>
                    <p className="text-muted-foreground max-w-sm mt-2 mb-6">
                        Get started by creating a new evaluation session for the upcoming semester.
                    </p>
                    <EvaluationAddForm onSuccess={fetchEvaluations} trigger={
                        <Button variant="outline">Create Session</Button>
                    } />
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                    {evaluations.map((evaluation) => (
                        <Card key={evaluation.id} className="group hover:shadow-md transition-all duration-200 border-muted/60 shadow-xs">
                            <CardHeader className="pb-3">
                                <div className="flex justify-between items-start gap-2">
                                    <div className="space-y-1">
                                        <CardTitle className="text-lg font-semibold leading-tight text-primary">
                                            {evaluation.title}
                                        </CardTitle>
                                        <CardDescription className="flex items-center text-xs">
                                            <Calendar className="w-3 h-3 mr-1" />
                                            {new Date(evaluation.created_at).toLocaleDateString()}
                                        </CardDescription>
                                    </div>
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon" className="h-8 w-8 -mr-2 text-muted-foreground hover:text-foreground">
                                                <MoreHorizontal className="h-4 w-4" />
                                                <span className="sr-only">Actions</span>
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="w-48">
                                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                                            <DropdownMenuSeparator />

                                            <DropdownMenuItem
                                                onSelect={() => setActiveDialog({ type: "criteria", evaluation })}
                                                className="cursor-pointer"
                                            >
                                                <FileText className="mr-2 h-4 w-4" />
                                                <span>Manage Criteria</span>
                                            </DropdownMenuItem>

                                            <DropdownMenuItem
                                                onSelect={() => setActiveDialog({ type: "evaluators", evaluation })}
                                                className="cursor-pointer"
                                            >
                                                <Users className="mr-2 h-4 w-4" />
                                                <span>Manage Evaluators</span>
                                            </DropdownMenuItem>

                                            <DropdownMenuItem
                                                onSelect={() => setActiveDialog({ type: "objective", evaluation })}
                                                className="cursor-pointer"
                                            >
                                                <FileText className="mr-2 h-4 w-4" />
                                                <span>Input Objective</span>
                                            </DropdownMenuItem>

                                            <DropdownMenuItem
                                                onSelect={() => setActiveDialog({ type: "audit", evaluation })}
                                                className="cursor-pointer"
                                            >
                                                <ShieldAlert className="mr-2 h-4 w-4 text-amber-600" />
                                                <span>Bias / Anomaly Audit</span>
                                            </DropdownMenuItem>

                                            {evaluation.semester === '1' && (
                                                <DropdownMenuItem
                                                    onSelect={() => openEvictedDialog(evaluation)}
                                                    className="cursor-pointer"
                                                >
                                                    <UserMinus className="mr-2 h-4 w-4" />
                                                    <span>Edit Evicted Count</span>
                                                </DropdownMenuItem>
                                            )}

                                            <DropdownMenuSeparator />

                                            <DropdownMenuItem
                                                onSelect={() => setActiveDialog({ type: "delete", evaluation })}
                                                className="cursor-pointer text-destructive focus:bg-destructive focus:text-destructive-foreground"
                                            >
                                                <Trash2 className="mr-2 h-4 w-4" />
                                                <span>Delete Session</span>
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </div>
                            </CardHeader>
                            <CardContent className="pb-3 space-y-4">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Select
                                        value={evaluation.status}
                                        onValueChange={(value) =>
                                            handleStatusChange(
                                                evaluation.id,
                                                value as EvaluationPeriod['status']
                                            )
                                        }
                                        disabled={updatingStatusId === evaluation.id}
                                    >
                                        <SelectTrigger
                                            size="sm"
                                            className={`h-7 w-auto gap-1.5 rounded-full px-2.5 text-xs font-medium border shadow-none ${getStatusColor(evaluation.status)}`}
                                        >
                                            {getStatusIcon(evaluation.status)}
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="pending">Pending</SelectItem>
                                            <SelectItem value="active">Active</SelectItem>
                                            <SelectItem value="closed">Closed</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Badge variant="secondary" className="bg-secondary/70">
                                        {evaluation.semester === '1' ? '1st Semester' : evaluation.semester === '2' ? '2nd Semester' : 'Unknown Semester'}
                                    </Badge>
                                </div>
                                <div className="grid grid-cols-3 gap-1.5 pt-1">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-8 text-xs px-2"
                                        onClick={() => setActiveDialog({ type: "criteria", evaluation })}
                                    >
                                        <FileText className="h-3.5 w-3.5 mr-1 text-primary" />
                                        Criteria
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-8 text-xs px-2"
                                        onClick={() => setActiveDialog({ type: "evaluators", evaluation })}
                                    >
                                        <Users className="h-3.5 w-3.5 mr-1 text-sky-600" />
                                        Evaluators
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-8 text-xs px-2"
                                        onClick={() => setActiveDialog({ type: "objective", evaluation })}
                                    >
                                        <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-amber-600" />
                                        Objective
                                    </Button>
                                </div>
                            </CardContent>
                            <CardFooter className="pt-2 pb-4 text-xs text-muted-foreground border-t bg-muted/20">
                                <div className="flex items-center w-full justify-between gap-2">
                                    <span>ID: {evaluation.id.substring(0, 8)}...</span>
                                    {evaluation.semester === '1' && (
                                        <span>Evicted Cutoff: {getSessionEvictedCount(evaluation)}</span>
                                    )}
                                </div>
                            </CardFooter>
                        </Card>
                    ))}
                </div>
            )}

            {activeDialog?.type === "criteria" && (
                <CriteriaAdd
                    evaluationId={activeDialog.evaluation.id}
                    open
                    onOpenChange={(open) => {
                        if (!open) setActiveDialog(null)
                    }}
                />
            )}

            {activeDialog?.type === "evaluators" && (
                <ManageEvaluators
                    evaluationId={activeDialog.evaluation.id}
                    onSuccess={fetchEvaluations}
                    open
                    onOpenChange={(open) => {
                        if (!open) setActiveDialog(null)
                    }}
                />
            )}

            {activeDialog?.type === "objective" && (
                <EvaluationObjectiveInput
                    evaluationId={activeDialog.evaluation.id}
                    onSuccess={fetchEvaluations}
                    open
                    onOpenChange={(open) => {
                        if (!open) setActiveDialog(null)
                    }}
                />
            )}

            {activeDialog?.type === "audit" && (
                <EvaluatorAuditDialog
                    evaluationId={activeDialog.evaluation.id}
                    evaluationTitle={activeDialog.evaluation.title}
                    open
                    onOpenChange={(open) => {
                        if (!open) setActiveDialog(null)
                    }}
                />
            )}

            {activeDialog?.type === "delete" && (
                <EvaluationDelete
                    evaluationId={activeDialog.evaluation.id}
                    onSuccess={fetchEvaluations}
                    open
                    onOpenChange={(open) => {
                        if (!open) setActiveDialog(null)
                    }}
                />
            )}

            <Dialog
                open={Boolean(editingEvictedPeriod)}
                onOpenChange={(open) => {
                    if (!open) setEditingEvictedPeriod(null)
                }}
            >
                <DialogContent className="sm:max-w-[400px]">
                    <form onSubmit={handleEvictedCountSave}>
                        <DialogHeader>
                            <DialogTitle>Edit Evicted Count</DialogTitle>
                            <DialogDescription>
                                Set the number of lowest-ranked dormers to mark for eviction in{" "}
                                <span className="font-medium text-foreground">
                                    {editingEvictedPeriod?.title}
                                </span>
                                .
                            </DialogDescription>
                        </DialogHeader>
                        <div className="py-4 space-y-2">
                            <Label htmlFor="evicted-count-input">Dormers to Evict</Label>
                            <Input
                                id="evicted-count-input"
                                type="number"
                                min={0}
                                value={evictedCountInput}
                                onChange={(e) => setEvictedCountInput(e.target.value)}
                                placeholder="0"
                            />
                            <p className="text-xs text-muted-foreground">
                                Enter 0 if no dormers should be marked for eviction.
                            </p>
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setEditingEvictedPeriod(null)}
                                disabled={isSavingEvicted}
                            >
                                Cancel
                            </Button>
                            <Button type="submit" disabled={isSavingEvicted}>
                                {isSavingEvicted ? "Saving..." : "Save"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    )
}