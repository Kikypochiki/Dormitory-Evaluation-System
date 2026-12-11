"use client"

import { useEffect, useState, useMemo } from "react"
import Image from "next/image"
import { useParams, useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { storeResultsPerDormer } from "@/lib/store-results"
import { isDormerActive } from "@/lib/dormer-status"
import { fetchFeedbackByEvaluator, saveEvaluatorFeedback } from "@/lib/evaluator-feedback"
import { toast } from "sonner"
import { Dormer, ExtendedPeriodCriteria } from "@/types"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Check, Edit, NotebookText, X, Search } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { Progress } from "@/components/ui/progress"
import { ThemeToggle } from "@/components/theme-toggle"
import { EvaluationEdit } from "../components/evaluation-edit"
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

export default function EvaluatorPage() {
  const supabase = createClient()
  const params = useParams() as { evaluatorId?: string }
  const periodEvaluatorId = params?.evaluatorId ?? null
  const [evaluationPeriodId, setEvaluationPeriodId] = useState<string | null>(null)
  const [evaluatorDormerId, setEvaluatorDormerId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [isDormersLoading, setIsDormersLoading] = useState(true)
  const [dormers, setDormers] = useState<Dormer[]>([])
  const [allDormersRaw, setAllDormersRaw] = useState<Dormer[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedDormer, setSelectedDormer] = useState<Dormer | null>(null)
  const [extendedCriteria, setExtendedCriteria] = useState<ExtendedPeriodCriteria[]>([])
  const [scores, setScores] = useState<Record<string, string>>({})
  const [feedbackComment, setFeedbackComment] = useState("")
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({})
  const [submittedScoresByDormer, setSubmittedScoresByDormer] = useState<
    Record<string, Record<string, number>>
  >({})
  const [isLoading, setIsLoading] = useState(false)
  const [evaluatedDormers, setEvaluatedDormers] = useState<string[]>([])
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [editTargetDormerId, setEditTargetDormerId] = useState<string | null>(null)
  const [exitDialogOpen, setExitDialogOpen] = useState(false)
  const [isExiting, setIsExiting] = useState(false)

  const [currentPage, setCurrentPage] = useState(1)
  const [selectedRoom, setSelectedRoom] = useState<string>("all")
  const itemsPerPage = 6
  const router = useRouter()

  const handleScoreChange = (criteriaId: string, value: string) => {
    if (!/^\d*\.?\d*$/.test(value)) return

    const pc = extendedCriteria.find((ec) => ec.id === criteriaId)
    const max = pc?.max_score

    if (value === "") {
      setScores((prev) => ({ ...prev, [criteriaId]: "" }))
      return
    }

    const numeric = Number(value)

    if (typeof max === "number" && !Number.isNaN(numeric)) {
      if (numeric > max) {
        setScores((prevScores) => ({ ...prevScores, [criteriaId]: max.toString() }))
        return
      }
    }

    setScores((prevScores) => ({
      ...prevScores,
      [criteriaId]: value,
    }))
  }

  const filteredDormers = useMemo(() => {
    let filtered = dormers

    const q = searchQuery.trim().toLowerCase()
    if (q) {
      filtered = filtered.filter((d) => {
        const fullName = `${d.first_name} ${d.last_name}`.toLowerCase()
        return (
          fullName.includes(q) ||
          (d.email ?? "").toLowerCase().includes(q) ||
          (d.room ?? "").toLowerCase().includes(q) ||
          (d.id ?? "").toLowerCase().includes(q)
        )
      })
    }

    if (selectedRoom && selectedRoom !== "all") {
      filtered = filtered.filter((d) => d.room === selectedRoom)
    }

    return filtered
  }, [dormers, searchQuery, selectedRoom])

  const paginatedDormers = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage
    return filteredDormers.slice(startIndex, startIndex + itemsPerPage)
  }, [filteredDormers, currentPage])

  const totalPages = Math.ceil(filteredDormers.length / itemsPerPage)

  const rooms = useMemo(
    () => Array.from(new Set(dormers.map((d) => d.room).filter(Boolean))).sort(),
    [dormers]
  )

  const safeCurrentPage = Math.min(currentPage, Math.max(1, totalPages))

  useEffect(() => {
    const fetchSubjectiveCriteria = async () => {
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

        if (error) throw error

        setExtendedCriteria((data as unknown) as ExtendedPeriodCriteria[])
      } catch (error) {
        toast.error("Failed to fetch criteria.")
        console.error(error)
      }
    }

    fetchSubjectiveCriteria()
  }, [evaluationPeriodId, supabase])

  const reloadEvaluatorProgress = async (periodId: string, evaluatorId: string) => {
    try {
      const [scoresRes, fbMap] = await Promise.all([
        supabase
          .from("subjective_scores")
          .select("target_dormer_id, period_criteria_id, score")
          .eq("period_evaluator_id", evaluatorId)
          .eq("evaluation_period_id", periodId),
        fetchFeedbackByEvaluator(periodId, evaluatorId),
      ])

      if (scoresRes.error) throw scoresRes.error

      const rows = (scoresRes.data ?? []) as {
        target_dormer_id: string
        period_criteria_id: string
        score: number
      }[]
      const ids = Array.from(new Set(rows.map((r) => r.target_dormer_id)))
      const byDormer: Record<string, Record<string, number>> = {}
      for (const r of rows) {
        if (!byDormer[r.target_dormer_id]) byDormer[r.target_dormer_id] = {}
        byDormer[r.target_dormer_id][r.period_criteria_id] = r.score
      }
      setEvaluatedDormers(ids)
      setSubmittedScoresByDormer(byDormer)
      setFeedbackMap(fbMap)
    } catch (error) {
      console.error("Failed to fetch evaluated dormers:", error)
    }
  }

  useEffect(() => {
    if (!evaluationPeriodId || !periodEvaluatorId) return
    let active = true
    const load = async () => {
      try {
        const [scoresRes, fbMap] = await Promise.all([
          supabase
            .from("subjective_scores")
            .select("target_dormer_id, period_criteria_id, score")
            .eq("period_evaluator_id", periodEvaluatorId)
            .eq("evaluation_period_id", evaluationPeriodId),
          fetchFeedbackByEvaluator(evaluationPeriodId, periodEvaluatorId),
        ])
        if (!active || scoresRes.error) return
        const rows = (scoresRes.data ?? []) as {
          target_dormer_id: string
          period_criteria_id: string
          score: number
        }[]
        const ids = Array.from(new Set(rows.map((r) => r.target_dormer_id)))
        const byDormer: Record<string, Record<string, number>> = {}
        for (const r of rows) {
          if (!byDormer[r.target_dormer_id]) byDormer[r.target_dormer_id] = {}
          byDormer[r.target_dormer_id][r.period_criteria_id] = r.score
        }
        setEvaluatedDormers(ids)
        setSubmittedScoresByDormer(byDormer)
        setFeedbackMap(fbMap)
      } catch (error) {
        console.error("Failed to fetch evaluated dormers:", error)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [evaluationPeriodId, periodEvaluatorId, supabase])

  useEffect(() => {
    const fetchDormers = async () => {
      try {
        const { data, error } = await supabase
          .from("dormers")
          .select("*")
        if (data) {
          const raw = data as Dormer[]
          setAllDormersRaw(raw)
          setDormers(raw.filter(isDormerActive))
        }
        if (error) {
          toast.error("Failed to fetch dormers.")
          console.error("Error fetching dormers:", error)
          return
        }
      } catch (error) {
        toast.error("Failed to fetch dormers.")
        console.error("Error fetching dormers:", error)
      } finally {
        setIsDormersLoading(false)
      }
    }
    fetchDormers()
  }, [supabase])

  useEffect(() => {
    let active = true
    const loadInfo = async () => {
      if (!periodEvaluatorId) {
        if (active) setLoading(false)
        return
      }
      try {
        const { data, error } = await supabase
          .from("period_evaluators")
          .select("evaluation_period_id, dormer_id")
          .eq("id", periodEvaluatorId)
          .single()
        if (!active) return
        if (error) {
          toast.error("Failed to fetch evaluator info.")
          console.error("Error fetching evaluator info:", error)
          return
        }
        setEvaluationPeriodId(data.evaluation_period_id)
        setEvaluatorDormerId(data.dormer_id ?? null)
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadInfo()
    return () => {
      active = false
    }
  }, [periodEvaluatorId, supabase])

  const handleSave = async () => {
    if (!selectedDormer || !periodEvaluatorId || !evaluationPeriodId) return

    setIsLoading(true)
    for (const item of extendedCriteria) {
      const hasScore = Object.prototype.hasOwnProperty.call(scores, item.id)
      const currentScore = scores[item.id]
      if (!hasScore || currentScore === undefined || currentScore === null || currentScore === "") {
        toast.error(`Please input a score for "${item.criteria.name}".`)
        setIsLoading(false)
        return
      }

      const numeric = Number(currentScore)
      if (Number.isNaN(numeric)) {
        toast.error(`Please input a valid numeric score for "${item.criteria.name}".`)
        setIsLoading(false)
        return
      }

      if (numeric < 0) {
        toast.error(`Score for "${item.criteria.name}" cannot be negative.`)
        setIsLoading(false)
        return
      }

      if (typeof item.max_score === "number" && numeric > item.max_score) {
        toast.error(`Score for "${item.criteria.name}" exceeds max of ${item.max_score}`)
        setIsLoading(false)
        return
      }
    }

    const scoresToProcess = extendedCriteria.map((item) => ({
      period_criteria_id: item.id,
      period_evaluator_id: periodEvaluatorId,
      target_dormer_id: selectedDormer.id,
      evaluation_period_id: evaluationPeriodId,
      score: Number(scores[item.id]),
    }))

    try {
      for (const item of scoresToProcess) {
        const { data: existing } = await supabase
          .from("subjective_scores")
          .select("id")
          .eq("period_evaluator_id", item.period_evaluator_id)
          .eq("target_dormer_id", item.target_dormer_id)
          .eq("period_criteria_id", item.period_criteria_id)
          .maybeSingle()

        if (existing) {
          const { error: updateError } = await supabase
            .from("subjective_scores")
            .update({ score: item.score })
            .eq("id", existing.id)

          if (updateError) throw updateError
        } else {
          const { error: insertError } = await supabase
            .from("subjective_scores")
            .insert(item)

          if (insertError) throw insertError
        }
      }

      if (feedbackComment.trim()) {
        await saveEvaluatorFeedback({
          evaluationPeriodId,
          periodEvaluatorId,
          targetDormerId: selectedDormer.id,
          comment: feedbackComment,
        })
      }

      try {
        await storeResultsPerDormer(evaluationPeriodId)
      } catch (calcErr) {
        console.error("Failed to auto-recalculate results:", calcErr)
      }

      toast.success("Evaluation submitted successfully!")
      const dormerId = selectedDormer.id
      setEvaluatedDormers((prev) => Array.from(new Set([...prev, dormerId])))
      setSubmittedScoresByDormer((prev) => ({
        ...prev,
        [dormerId]: Object.fromEntries(
          scoresToProcess.map((s) => [s.period_criteria_id, s.score])
        ),
      }))
      if (feedbackComment.trim()) {
        setFeedbackMap((prev) => ({ ...prev, [dormerId]: feedbackComment.trim() }))
      }
      setDialogOpen(false)
      setScores({})
      setFeedbackComment("")
      setSelectedDormer(null)
    } catch (error) {
      toast.error("Failed to save evaluation")
      console.error(error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleExit = async () => {
    if (!periodEvaluatorId) {
      toast.error("Evaluator session not available.")
      return
    }

    const pending = dormers.filter((d) => d.id !== evaluatorDormerId && !evaluatedDormers.includes(d.id))
    if (pending.length > 0) {
      toast.error(`You must evaluate ${pending.length} more dormer(s) before exiting.`)
      return
    }

    setIsExiting(true)
    try {
      const { error } = await supabase
        .from("period_evaluators")
        .update({ evaluator_status: 'completed' })
        .eq("id", periodEvaluatorId)

      if (error) throw error

      if (evaluationPeriodId) {
        try {
          await storeResultsPerDormer(evaluationPeriodId)
        } catch (calcErr) {
          console.error("Failed to recalculate results on exit:", calcErr)
        }
      }

      toast.success("Exit confirmed. You will be redirected.")
      router.push("/")
    } catch (error) {
      toast.error("Failed to update status.")
      console.error("Error updating status:", error)
    } finally {
      setIsExiting(false)
    }
  }

  const targetDormers = useMemo(
    () => dormers.filter((d) => d.id !== evaluatorDormerId),
    [dormers, evaluatorDormerId]
  )
  const targetDormerIds = useMemo(
    () => new Set(targetDormers.map((d) => d.id)),
    [targetDormers]
  )
  const totalToEvaluate = targetDormers.length
  const evaluatedCount = useMemo(
    () => evaluatedDormers.filter((id) => targetDormerIds.has(id)).length,
    [evaluatedDormers, targetDormerIds]
  )
  const progressPercent =
    totalToEvaluate > 0 ? Math.min(100, Math.round((evaluatedCount / totalToEvaluate) * 100)) : 0
  const allCompleted = totalToEvaluate > 0 && evaluatedCount >= totalToEvaluate
  const evaluatorDormer = useMemo(
    () => allDormersRaw.find((d) => d.id === evaluatorDormerId) ?? null,
    [allDormersRaw, evaluatorDormerId]
  )

  if (loading || isDormersLoading) {
    return (
      <div className="flex h-[100dvh] w-full items-center justify-center bg-muted/30">
        <Spinner className="size-10 text-primary" />
      </div>
    )
  }

  return (
    <div className="min-h-[100dvh] bg-muted/35 pb-8 relative font-sans selection:bg-primary/10">
      <div className="sticky top-0 z-20 backdrop-blur-md bg-background/85 border-b shadow-2xs supports-[backdrop-filter]:bg-background/70">
        <div className="max-w-3xl mx-auto p-4 pb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Image
              src="/logo.png"
              alt="Dormitory Evaluation System logo"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-lg"
              priority
            />
            <div className="flex flex-col min-w-0">
              <h1 className="text-base sm:text-xl font-bold leading-snug tracking-tight text-foreground">
                Dormitory Evaluation System
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-muted-foreground mt-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="inline-block size-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-foreground font-medium">
                    {evaluatorDormer
                      ? `${evaluatorDormer.first_name} ${evaluatorDormer.last_name}`
                      : "Evaluator"}
                  </span>
                </div>
                <span className="text-muted-foreground/40">•</span>
                <div className="flex items-center gap-1">
                  <span className="text-foreground font-semibold tabular-nums">
                    {evaluatedCount} / {totalToEvaluate}
                  </span>
                  <span>evaluated ({progressPercent}%)</span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeToggle />
            <Button
              size="sm"
              variant={allCompleted ? "default" : "outline"}
              onClick={() => setExitDialogOpen(true)}
              className={
                allCompleted
                  ? "shadow-xs"
                  : "hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors"
              }
            >
              {allCompleted ? "Finish & Exit" : "Exit"}
            </Button>
          </div>
        </div>

        <div className="max-w-3xl mx-auto px-4 pb-3">
          <Progress value={progressPercent} className="h-2" />
        </div>

        <div className="max-w-3xl mx-auto px-4 pb-3 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Input
              type="text"
              placeholder="Search name, room, email..."
              className="pl-9 bg-muted/50 border-muted-foreground/20 focus:bg-background transition-all"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
                setCurrentPage(1)
              }}
            />
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground opacity-50" />
            {searchQuery && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSearchQuery("")}
                className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0 hover:bg-transparent text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          <div className="w-full sm:w-[150px]">
            <Select
              value={selectedRoom}
              onValueChange={(value) => {
                setSelectedRoom(value)
                setCurrentPage(1)
              }}
            >
              <SelectTrigger className="bg-muted/50 border-muted-foreground/20">
                <SelectValue placeholder="All Rooms" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Rooms</SelectItem>
                {rooms.map((room) => (
                  <SelectItem key={room} value={room}>{room}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <main className="max-w-3xl mx-auto p-4">
        <ul className="grid gap-3 sm:grid-cols-1 mb-6">
          {paginatedDormers.length === 0 ? (
            <li className="flex flex-col items-center justify-center py-12 text-center border-2 border-dashed rounded-xl border-muted">
              <div className="bg-muted/50 p-4 rounded-full mb-3">
                <NotebookText className="h-8 w-8 text-muted-foreground/50" />
              </div>
              <p className="text-sm font-medium text-muted-foreground">No dormers found matching your search.</p>
            </li>
          ) : (
            paginatedDormers.map((d) => {
              const alreadyEvaluated = evaluatedDormers.includes(d.id)
              const isSelf = evaluatorDormerId === d.id

              return (
                <li
                  key={d.id}
                  className={`
                        group relative flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl border bg-card shadow-sm hover:shadow-md transition-all duration-200
                        ${alreadyEvaluated ? "bg-muted/30 border-muted-foreground/10" : "border-border"}
                        ${isSelf ? "opacity-75" : ""}
                    `}
                >
                  <div className="flex items-center gap-4 mb-3 sm:mb-0">
                    <div className={`
                        h-12 w-12 shrink-0 rounded-full flex items-center justify-center text-sm font-bold shadow-inner
                        ${isSelf
                        ? "bg-muted text-muted-foreground"
                        : (alreadyEvaluated
                          ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                          : "bg-primary/10 text-primary")
                      }
                      `}>
                      {(d.first_name?.[0] ?? "").toUpperCase()}{(d.last_name?.[0] ?? "").toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <div className="font-semibold truncate text-base">{d.first_name} {d.last_name}</div>
                        {isSelf && <Badge variant="outline" className="text-[10px] h-5 px-1.5 gap-0.5"><Check className="h-2 w-2" /> You</Badge>}
                      </div>
                      <div className="text-sm text-muted-foreground truncate flex items-center gap-2">
                        <span className="bg-muted px-1.5 rounded text-xs font-medium text-muted-foreground/80">Room {d.room}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto pl-[4rem] sm:pl-0">
                    {!isSelf && (
                      alreadyEvaluated ? (
                        <>
                          <Badge variant="outline" className="text-emerald-600 border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-800 dark:text-emerald-400 gap-1 pr-2.5">
                            <Check className="h-3 w-3" /> Done
                          </Badge>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1.5 text-xs"
                            onClick={() => {
                              setEditTargetDormerId(d.id)
                              setEditDialogOpen(true)
                            }}
                          >
                            <Edit className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          className="h-8 gap-1.5 text-xs shadow-2xs"
                          onClick={() => {
                            setSelectedDormer(d)
                            setDialogOpen(true)
                          }}
                        >
                          <NotebookText className="h-3.5 w-3.5" />
                          Evaluate
                        </Button>
                      )
                    )}
                  </div>
                </li>
              )
            })
          )}
        </ul>

        {totalPages > 1 && (
          <Pagination className="pb-6">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  href="#"
                  onClick={(e) => { e.preventDefault(); if (currentPage > 1) setCurrentPage(currentPage - 1) }}
                  className={currentPage <= 1 ? "pointer-events-none opacity-50" : ""}
                />
              </PaginationItem>

              <PaginationItem>
                <span className="text-sm font-medium px-4">
                  Page {safeCurrentPage} of {totalPages}
                </span>
              </PaginationItem>

              <PaginationItem>
                <PaginationNext
                  href="#"
                  onClick={(e) => { e.preventDefault(); if (currentPage < totalPages) setCurrentPage(currentPage + 1) }}
                  className={currentPage >= totalPages ? "pointer-events-none opacity-50" : ""}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        )}
      </main>

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) { setSelectedDormer(null); setFeedbackComment(""); } setDialogOpen(open); }}>
        <DialogContent className="sm:max-w-lg w-[95vw] max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl">
          <DialogHeader className="p-6 pb-4 border-b bg-muted/10 shrink-0">
            <DialogTitle className="text-xl flex flex-col gap-1">
              <span>Evaluation</span>
              {selectedDormer && <span className="text-base font-normal text-muted-foreground">for {selectedDormer.first_name} {selectedDormer.last_name}</span>}
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto p-6">
            {selectedDormer ? (
              <div className="space-y-6">
                {extendedCriteria.map((pc) => (
                  <div key={pc.id} className="space-y-2">
                    <div className="flex justify-between items-baseline">
                      <label htmlFor={`criteria-${pc.id}`} className="text-sm font-semibold leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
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
                      {typeof pc.max_score === "number" && pc.max_score >= 1 && pc.max_score <= 10 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {Array.from({ length: pc.max_score }, (_, i) => i + 1).map((n) => {
                            const selected = Number(scores[pc.id]) === n && scores[pc.id] !== ""
                            return (
                              <Button
                                key={n}
                                type="button"
                                size="sm"
                                variant={selected ? "default" : "outline"}
                                className="h-9 min-w-[2.25rem] px-2.5 font-semibold tabular-nums"
                                onClick={() => handleScoreChange(pc.id, String(n))}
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
                          value={scores[pc.id] !== undefined && scores[pc.id] !== "" ? Number(scores[pc.id]) : 0}
                          onChange={(e) => handleScoreChange(pc.id, e.target.value)}
                          className="w-full accent-primary cursor-pointer"
                        />
                      ) : null}
                      <Input
                        id={`criteria-${pc.id}`}
                        type="text"
                        inputMode="decimal"
                        placeholder={`0 - ${pc.max_score}`}
                        value={scores[pc.id] !== undefined ? scores[pc.id] : ""}
                        onChange={(e) => handleScoreChange(pc.id, e.target.value)}
                        className="h-11 text-base font-medium tabular-nums pl-4"
                      />
                    </div>
                  </div>
                ))}

                <div className="space-y-2 pt-2 border-t">
                  <div className="flex justify-between items-baseline">
                    <label htmlFor="evaluator-feedback" className="text-sm font-semibold leading-none">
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
                    id="evaluator-feedback"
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
            <Button size="lg" className="w-full text-base font-semibold shadow-sm" onClick={() => handleSave()} disabled={isLoading}>
              {isLoading ? <Spinner className="mr-2" /> : "Submit Evaluation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <EvaluationEdit
        evaluatorId={periodEvaluatorId ?? ""}
        targetDormerId={editTargetDormerId ?? ""}
        evaluationPeriodId={evaluationPeriodId ?? ""}
        open={editDialogOpen}
        onSuccessAction={() => {
          setEditDialogOpen(false)
          if (evaluationPeriodId && periodEvaluatorId) {
            void reloadEvaluatorProgress(evaluationPeriodId, periodEvaluatorId)
          }
        }}
        onOpenChangeAction={(o) => {
          if (!o) setEditTargetDormerId(null)
          setEditDialogOpen(o)
        }}
      />

      <Dialog open={exitDialogOpen} onOpenChange={setExitDialogOpen}>
        <DialogContent className="w-[95vw] sm:max-w-2xl max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden rounded-2xl">
          <DialogHeader className="p-6 pb-4 border-b bg-muted/20 shrink-0">
            <DialogTitle className="text-xl">Review &amp; Finalize Evaluation</DialogTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Review all scores and remarks before locking your submission. Once locked, you cannot re-open this link.
            </p>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto p-6">
            {!allCompleted && (
              <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-300">
                You still have <b>{Math.max(0, totalToEvaluate - evaluatedCount)}</b> unevaluated dormer(s). Complete all evaluations before locking in.
              </div>
            )}

            <div className="space-y-3">
              {dormers
                .filter((d) => d.id !== evaluatorDormerId)
                .map((d) => {
                  const dormerScores = submittedScoresByDormer[d.id]
                  const done = evaluatedDormers.includes(d.id)
                  const remark = feedbackMap[d.id]
                  return (
                    <div
                      key={d.id}
                      className="rounded-lg border p-3.5 bg-card flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sm">
                            {d.first_name} {d.last_name}
                          </p>
                          <p className="text-xs text-muted-foreground">Room {d.room}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {done ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs px-2.5"
                              onClick={() => {
                                setExitDialogOpen(false)
                                setEditTargetDormerId(d.id)
                                setEditDialogOpen(true)
                              }}
                            >
                              <Edit className="h-3 w-3 mr-1" />
                              Edit
                            </Button>
                          ) : (
                            <Badge variant="secondary" className="text-xs">Pending</Badge>
                          )}
                        </div>
                      </div>

                      {done && dormerScores && (
                        <div className="flex flex-wrap gap-1.5">
                          {extendedCriteria.map((pc) => (
                            <Badge key={pc.id} variant="outline" className="text-xs font-normal">
                              {pc.criteria.name}:{" "}
                              <span className="font-semibold ml-1 tabular-nums">
                                {dormerScores[pc.id] ?? "—"} / {pc.max_score}
                              </span>
                            </Badge>
                          ))}
                        </div>
                      )}

                      {remark && (
                        <p className="text-xs text-muted-foreground italic border-l-2 border-primary/40 pl-2">
                          &ldquo;{remark}&rdquo;
                        </p>
                      )}
                    </div>
                  )
                })}
            </div>
          </div>

          <DialogFooter className="p-4 px-6 border-t bg-muted/20 shrink-0 flex flex-col-reverse sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setExitDialogOpen(false)}
              disabled={isExiting}
            >
              Back to List
            </Button>
            <Button
              type="button"
              onClick={handleExit}
              disabled={isExiting || !allCompleted}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {isExiting ? <Spinner className="mr-2 h-4 w-4" /> : null}
              {isExiting ? "Submitting..." : "Confirm & Lock Submission"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
