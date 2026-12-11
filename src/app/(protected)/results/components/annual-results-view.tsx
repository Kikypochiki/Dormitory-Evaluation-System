"use client"

import React from "react"
import { Dormer, EvaluationPeriod, Results, SchoolYear } from "@/types"
import { createClient } from "@/lib/supabase/client"
import { computeRankMap, getEvictionStatus } from "@/lib/ranking"
import { getSchoolYearEvictedCount, saveSchoolYearEvictedCount } from "@/lib/evicted-count"
import { isDormerActive, isDormerExempt, updateDormerStatus } from "@/lib/dormer-status"
import { getAnnualResultsEmail } from "@/lib/email-templates"
import { downloadResultsCsv, printResultsReport } from "@/lib/export-results"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Trophy, Medal, Award, Filter, AlertTriangle, Mail, Send, Loader2, UserMinus, SlidersHorizontal, Download, Printer } from "lucide-react"
import { toast } from "sonner"

interface AnnualRow {
    id: string
    target_dormer_id: string
    sem1Score: number | null
    sem2Score: number | null
    total_weighted_score: number
    evaluation_period_id: string
    singleSemesterOnly: boolean
}

export function AnnualResultsView({
    dormers,
    evaluationPeriods,
    onDormersUpdated,
}: {
    dormers: Dormer[]
    evaluationPeriods: EvaluationPeriod[]
    onDormersUpdated: () => void
}) {
    const supabase = React.useMemo(() => createClient(), [])
    const [schoolYears, setSchoolYears] = React.useState<SchoolYear[]>([])
    const [selectedSchoolYearId, setSelectedSchoolYearId] = React.useState<string>("")
    const [isLoading, setIsLoading] = React.useState(false)
    const [annualRows, setAnnualRows] = React.useState<AnnualRow[]>([])
    const [excludedArchivedCount, setExcludedArchivedCount] = React.useState(0)
    const [selectedRoom, setSelectedRoom] = React.useState<string>("all")
    const [sortOrder, setSortOrder] = React.useState<"asc" | "desc">("desc")
    const [searchQuery, setSearchQuery] = React.useState("")

    const [editEvictedOpen, setEditEvictedOpen] = React.useState(false)
    const [evictedInput, setEvictedInput] = React.useState("0")
    const [isSavingEvicted, setIsSavingEvicted] = React.useState(false)

    const [confirmArchiveOpen, setConfirmArchiveOpen] = React.useState(false)
    const [isArchiving, setIsArchiving] = React.useState(false)

    const [sendingDormerId, setSendingDormerId] = React.useState<string | null>(null)
    const [confirmBatchOpen, setConfirmBatchOpen] = React.useState(false)
    const [isBatchSending, setIsBatchSending] = React.useState(false)
    const [batchProgress, setBatchProgress] = React.useState({ current: 0, total: 0 })

    React.useEffect(() => {
        const fetchSchoolYears = async () => {
            const { data, error } = await supabase
                .from("school_year")
                .select("*")
                .order("year", { ascending: false })
            if (error) {
                console.error("Error fetching school years:", error)
                return
            }
            setSchoolYears((data ?? []) as SchoolYear[])
        }
        fetchSchoolYears()
    }, [supabase])

    const selectedSchoolYear = React.useMemo(
        () => schoolYears.find((sy) => sy.id === selectedSchoolYearId) ?? null,
        [schoolYears, selectedSchoolYearId]
    )

    const evictedCount = React.useMemo(
        () => getSchoolYearEvictedCount(selectedSchoolYear),
        [selectedSchoolYear]
    )

    React.useEffect(() => {
        const fetchCombinedResults = async () => {
            if (!selectedSchoolYearId) {
                setAnnualRows([])
                setExcludedArchivedCount(0)
                return
            }
            setIsLoading(true)
            try {
                const periodsForYear = evaluationPeriods.filter(
                    (p) => p.school_year_id === selectedSchoolYearId
                )
                const sem1Period = periodsForYear.find((p) => p.semester === "1")
                const sem2Period = periodsForYear.find((p) => p.semester === "2")
                const periodIds = [sem1Period?.id, sem2Period?.id].filter(
                    (id): id is string => Boolean(id)
                )

                if (periodIds.length === 0) {
                    setAnnualRows([])
                    setExcludedArchivedCount(0)
                    return
                }

                const { data, error } = await supabase
                    .from("results")
                    .select("*")
                    .in("evaluation_period_id", periodIds)

                if (error) throw error
                const allSemResults = (data ?? []) as Results[]

                const sem1Map = new Map<string, number>()
                const sem2Map = new Map<string, number>()

                for (const r of allSemResults) {
                    if (sem1Period && r.evaluation_period_id === sem1Period.id) {
                        sem1Map.set(r.target_dormer_id, r.total_weighted_score)
                    } else if (sem2Period && r.evaluation_period_id === sem2Period.id) {
                        sem2Map.set(r.target_dormer_id, r.total_weighted_score)
                    }
                }

                const allDormerIds = new Set<string>([...sem1Map.keys(), ...sem2Map.keys()])
                const combined: AnnualRow[] = []
                let archivedSkipped = 0

                for (const dormerId of allDormerIds) {
                    const dormer = dormers.find((d) => d.id === dormerId)
                    if (dormer && isDormerExempt(dormer)) {
                        continue
                    }
                    if (dormer && !isDormerActive(dormer)) {
                        archivedSkipped++
                        continue
                    }

                    const s1 = sem1Map.has(dormerId) ? sem1Map.get(dormerId)! : null
                    const s2 = sem2Map.has(dormerId) ? sem2Map.get(dormerId)! : null

                    let avg = 0
                    let singleSemesterOnly = false

                    if (s1 !== null && s2 !== null) {
                        avg = Number(((s1 + s2) / 2).toFixed(4))
                    } else if (s1 !== null) {
                        avg = s1
                        singleSemesterOnly = true
                    } else if (s2 !== null) {
                        avg = s2
                        singleSemesterOnly = true
                    }

                    combined.push({
                        id: `${selectedSchoolYearId}:${dormerId}`,
                        target_dormer_id: dormerId,
                        sem1Score: s1,
                        sem2Score: s2,
                        total_weighted_score: avg,
                        evaluation_period_id: selectedSchoolYearId,
                        singleSemesterOnly,
                    })
                }

                setExcludedArchivedCount(archivedSkipped)
                setAnnualRows(combined)
            } catch (error) {
                console.error("Error computing annual results:", error)
                toast.error("Failed to load combined school year results")
                setAnnualRows([])
            } finally {
                setIsLoading(false)
            }
        }

        fetchCombinedResults()
    }, [selectedSchoolYearId, evaluationPeriods, dormers, supabase])

    const rankMap = React.useMemo(() => computeRankMap(annualRows), [annualRows])

    const uniqueRooms = React.useMemo(() => {
        const rooms = new Set<string>()
        dormers.forEach((d) => {
            if (d.room) rooms.add(d.room)
        })
        return Array.from(rooms).sort()
    }, [dormers])

    const filteredRows = React.useMemo(() => {
        let processed = [...annualRows]

        if (selectedRoom !== "all") {
            processed = processed.filter((r) => {
                const d = dormers.find((x) => x.id === r.target_dormer_id)
                return d?.room === selectedRoom
            })
        }

        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase()
            processed = processed.filter((r) => {
                const d = dormers.find((x) => x.id === r.target_dormer_id)
                if (!d) return false
                return (
                    d.first_name.toLowerCase().includes(q) ||
                    d.last_name.toLowerCase().includes(q) ||
                    d.room.toLowerCase().includes(q)
                )
            })
        }

        processed.sort((a, b) =>
            sortOrder === "asc"
                ? a.total_weighted_score - b.total_weighted_score
                : b.total_weighted_score - a.total_weighted_score
        )

        return processed
    }, [annualRows, selectedRoom, searchQuery, sortOrder, dormers])

    const evictedDormerIds = React.useMemo(() => {
        return annualRows
            .filter((r) => getEvictionStatus(r.id, annualRows, evictedCount).isEvicted)
            .map((r) => r.target_dormer_id)
    }, [annualRows, evictedCount])

    const handleSaveEvictedCount = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!selectedSchoolYear) return
        const parsed = parseInt(evictedInput, 10)
        const safeCount = Number.isNaN(parsed) || parsed < 0 ? 0 : parsed
        setIsSavingEvicted(true)
        try {
            const { savedToDb, missingColumn } = await saveSchoolYearEvictedCount(
                selectedSchoolYear.id,
                safeCount
            )
            setSchoolYears((prev) =>
                prev.map((sy) =>
                    sy.id === selectedSchoolYear.id ? { ...sy, evicted_count: safeCount } : sy
                )
            )
            if (savedToDb) {
                toast.success(`School year evicted count set to ${safeCount}`)
            } else if (missingColumn) {
                toast.success(
                    `School year evicted count set to ${safeCount} (saved locally — add evicted_count column to school_year in Supabase to persist across devices)`
                )
            } else {
                toast.error("Failed to save school year evicted count")
                return
            }
            setEditEvictedOpen(false)
        } finally {
            setIsSavingEvicted(false)
        }
    }

    const handleArchiveEvicted = async () => {
        if (evictedDormerIds.length === 0) return
        setIsArchiving(true)
        try {
            const { savedToDb, missingColumn } = await updateDormerStatus(
                evictedDormerIds,
                "evicted"
            )
            if (savedToDb) {
                toast.success(`Marked ${evictedDormerIds.length} dormer(s) as evicted`)
            } else if (missingColumn) {
                toast.success(
                    `Marked ${evictedDormerIds.length} dormer(s) as evicted (saved locally — add status column to dormers in Supabase to persist across devices)`
                )
            } else {
                toast.error("Failed to archive evicted dormers")
                return
            }
            setConfirmArchiveOpen(false)
            onDormersUpdated()
        } finally {
            setIsArchiving(false)
        }
    }

    const sendAnnualEmail = async (row: AnnualRow) => {
        const dormer = dormers.find((d) => d.id === row.target_dormer_id)
        if (!dormer?.email || !selectedSchoolYear) {
            toast.error("Dormer email or school year is missing.")
            return false
        }
        const rank = rankMap.get(row.id) ?? 0
        const { isEvicted } = getEvictionStatus(row.id, annualRows, evictedCount)
        const html = getAnnualResultsEmail(
            `${dormer.first_name} ${dormer.last_name}`,
            row.sem1Score,
            row.sem2Score,
            row.total_weighted_score,
            rank,
            selectedSchoolYear.year,
            isEvicted
        )
        const response = await fetch("/api/send-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                to: dormer.email,
                subject: `Dormitory Annual Evaluation Results (AY ${selectedSchoolYear.year})`,
                html,
            }),
        })
        return response.ok
    }

    const handleSendSingle = async (row: AnnualRow) => {
        setSendingDormerId(row.target_dormer_id)
        try {
            const ok = await sendAnnualEmail(row)
            if (ok) toast.success("Annual result email sent")
            else toast.error("Failed to send annual result email")
        } finally {
            setSendingDormerId(null)
        }
    }

    const handleBatchSend = async () => {
        setIsBatchSending(true)
        setBatchProgress({ current: 0, total: filteredRows.length })
        let successCount = 0
        let failCount = 0

        for (const row of filteredRows) {
            setBatchProgress((prev) => ({ ...prev, current: prev.current + 1 }))
            try {
                const ok = await sendAnnualEmail(row)
                if (ok) successCount++
                else failCount++
            } catch {
                failCount++
            }
        }

        setIsBatchSending(false)
        setConfirmBatchOpen(false)
        if (successCount > 0) toast.success(`Sent ${successCount} annual result email(s)`)
        if (failCount > 0) toast.error(`Failed to send ${failCount} email(s)`)
    }

    const getRankIcon = (rank: number) => {
        if (rank === 1) return <Trophy className="w-5 h-5 text-yellow-500" />
        if (rank === 2) return <Medal className="w-5 h-5 text-gray-400" />
        if (rank === 3) return <Award className="w-5 h-5 text-amber-600" />
        return null
    }

    const handleExportCsv = () => {
        if (!selectedSchoolYear || filteredRows.length === 0) return
        const headers = ["Rank", "First Name", "Last Name", "Room", "1st Sem", "2nd Sem", "Combined Score", "Status"]
        const rows = filteredRows.map((row) => {
            const d = dormers.find((x) => x.id === row.target_dormer_id)
            const rank = rankMap.get(row.id) ?? 0
            const { isEvicted, isTiedAtCutoff } = getEvictionStatus(row.id, annualRows, evictedCount)
            const status = isEvicted ? "Evicted" : isTiedAtCutoff ? "Tie at Cutoff" : "Retained"
            return [
                rank,
                d?.first_name ?? "Unknown",
                d?.last_name ?? "",
                d?.room ?? "N/A",
                row.sem1Score !== null ? row.sem1Score.toFixed(2) : "N/A",
                row.sem2Score !== null ? row.sem2Score.toFixed(2) : "N/A",
                row.total_weighted_score.toFixed(2),
                status,
            ]
        })
        downloadResultsCsv(`annual-results-${selectedSchoolYear.year}.csv`, headers, rows)
        toast.success("Exported annual results to CSV")
    }

    const handlePrintReport = () => {
        if (!selectedSchoolYear || filteredRows.length === 0) return
        const headers = ["Rank", "Dormer Name", "Room", "1st Sem", "2nd Sem", "Combined", "Status"]
        const rows = filteredRows.map((row) => {
            const d = dormers.find((x) => x.id === row.target_dormer_id)
            const rank = rankMap.get(row.id) ?? 0
            const { isEvicted, isTiedAtCutoff } = getEvictionStatus(row.id, annualRows, evictedCount)
            const status = isEvicted ? "Evicted" : isTiedAtCutoff ? "Tie at Cutoff" : "Retained"
            return [
                `#${rank}`,
                d ? `${d.first_name} ${d.last_name}` : "Unknown Dormer",
                d?.room ?? "N/A",
                row.sem1Score !== null ? row.sem1Score.toFixed(2) : "—",
                row.sem2Score !== null ? row.sem2Score.toFixed(2) : "—",
                row.total_weighted_score.toFixed(2),
                status,
            ]
        })
        const ok = printResultsReport({
            title: `Combined Annual Evaluation Results — AY ${selectedSchoolYear.year}`,
            subtitle: `${filteredRows.length} Active Dormers${evictedCount > 0 ? ` · Evicted Cutoff: ${evictedCount}` : ""}`,
            headers,
            rows,
        })
        if (!ok) toast.error("Please allow pop-ups to print the report.")
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 flex-1">
                    <Select value={selectedSchoolYearId} onValueChange={setSelectedSchoolYearId}>
                        <SelectTrigger className="w-[220px]">
                            <SelectValue placeholder="Select School Year" />
                        </SelectTrigger>
                        <SelectContent>
                            {schoolYears.map((sy) => (
                                <SelectItem key={sy.id} value={sy.id}>
                                    AY {sy.year}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <Select value={selectedRoom} onValueChange={setSelectedRoom}>
                        <SelectTrigger className="w-[150px]">
                            <SelectValue placeholder="Filter by Room" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">All Rooms</SelectItem>
                            {uniqueRooms.map((room) => (
                                <SelectItem key={room} value={room}>
                                    Room {room}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <Select value={sortOrder} onValueChange={(v: "asc" | "desc") => setSortOrder(v)}>
                        <SelectTrigger className="w-[180px]">
                            <SelectValue placeholder="Sort Order" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="desc">Highest Score First</SelectItem>
                            <SelectItem value="asc">Lowest Score First</SelectItem>
                        </SelectContent>
                    </Select>

                    <Input
                        placeholder="Search by name or room..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="max-w-xs"
                    />
                </div>

                {selectedSchoolYear && (
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setEvictedInput(String(evictedCount))
                                setEditEvictedOpen(true)
                            }}
                        >
                            <SlidersHorizontal className="w-4 h-4 mr-2" />
                            Edit Year Evicted ({evictedCount})
                        </Button>
                        {evictedDormerIds.length > 0 && (
                            <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => setConfirmArchiveOpen(true)}
                            >
                                <UserMinus className="w-4 h-4 mr-2" />
                                Archive Evicted ({evictedDormerIds.length})
                            </Button>
                        )}
                        {filteredRows.length > 0 && (
                            <>
                                <Button variant="outline" size="sm" onClick={handleExportCsv}>
                                    <Download className="w-4 h-4 mr-2" />
                                    Export CSV
                                </Button>
                                <Button variant="outline" size="sm" onClick={handlePrintReport}>
                                    <Printer className="w-4 h-4 mr-2" />
                                    Print / PDF
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setConfirmBatchOpen(true)}
                                    disabled={isBatchSending}
                                >
                                    {isBatchSending ? (
                                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    ) : (
                                        <Send className="w-4 h-4 mr-2" />
                                    )}
                                    {isBatchSending
                                        ? `Sending ${batchProgress.current}/${batchProgress.total}`
                                        : "Send Annual to All"}
                                </Button>
                            </>
                        )}
                    </div>
                )}
            </div>

            {excludedArchivedCount > 0 && (
                <p className="text-xs text-muted-foreground">
                    Note: {excludedArchivedCount} dormer{excludedArchivedCount > 1 ? "s" : ""} already marked as evicted/inactive (e.g., after 1st semester) {excludedArchivedCount > 1 ? "are" : "is"} excluded from the active year-end ranking.
                </p>
            )}

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center justify-between">
                        <span className="flex items-center gap-2">
                            <Filter className="w-5 h-5" />
                            Combined Annual Rankings (1st + 2nd Sem)
                        </span>
                        {selectedSchoolYearId && (
                            <div className="flex items-center gap-2">
                                {evictedCount > 0 && (
                                    <Badge variant="outline" className="text-destructive border-destructive/30 bg-destructive/5">
                                        Year Evicted Cutoff: {evictedCount}
                                    </Badge>
                                )}
                                <Badge variant="secondary">
                                    {filteredRows.length} Dormer{filteredRows.length !== 1 ? "s" : ""}
                                </Badge>
                            </div>
                        )}
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <ScrollArea className="min-h-[300px] h-[calc(100vh-380px)] pr-4">
                        {!selectedSchoolYearId ? (
                            <div className="flex flex-col items-center justify-center h-40 text-muted-foreground">
                                <Trophy className="w-12 h-12 mb-4 opacity-50" />
                                <p className="font-medium">No school year selected</p>
                                <p className="text-sm">Select a school year to view combined 1st & 2nd semester results</p>
                            </div>
                        ) : isLoading ? (
                            <div className="space-y-3">
                                {[1, 2, 3, 4, 5].map((i) => (
                                    <div key={i} className="flex items-center gap-4 p-4 border rounded-lg">
                                        <Skeleton className="h-10 w-10 rounded-full" />
                                        <div className="flex-1 space-y-2">
                                            <Skeleton className="h-4 w-48" />
                                            <Skeleton className="h-3 w-32" />
                                        </div>
                                        <Skeleton className="h-6 w-20" />
                                    </div>
                                ))}
                            </div>
                        ) : filteredRows.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-40 text-muted-foreground">
                                <Trophy className="w-12 h-12 mb-4 opacity-50" />
                                <p className="font-medium">No combined results found</p>
                                <p className="text-sm">Ensure 1st or 2nd semester evaluations have recorded scores</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {filteredRows.map((row) => {
                                    const rank = rankMap.get(row.id) ?? 0
                                    const dormer = dormers.find((d) => d.id === row.target_dormer_id)
                                    const isTopThree = rank <= 3
                                    const { isEvicted, isTiedAtCutoff } = getEvictionStatus(
                                        row.id,
                                        annualRows,
                                        evictedCount
                                    )

                                    return (
                                        <div
                                            key={row.id}
                                            className={`flex flex-wrap sm:flex-nowrap items-center gap-4 p-4 border rounded-lg transition-all hover:shadow-md ${
                                                isTopThree ? "bg-gradient-to-r from-primary/5 to-transparent border-primary/20" : ""
                                            }`}
                                        >
                                            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-muted font-bold text-lg shrink-0">
                                                {getRankIcon(rank) || `#${rank}`}
                                            </div>

                                            <div className="flex-1 min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="font-semibold text-foreground">
                                                        {dormer ? `${dormer.first_name} ${dormer.last_name}` : "Unknown Dormer"}
                                                    </p>
                                                    {row.singleSemesterOnly && (
                                                        <Badge variant="secondary" className="text-xs">
                                                            1 Sem Only
                                                        </Badge>
                                                    )}
                                                    {isEvicted && <Badge variant="destructive">Evicted</Badge>}
                                                    {isTiedAtCutoff && (
                                                        <Badge variant="outline" className="bg-amber-500/15 text-amber-700 border-amber-300 gap-1">
                                                            <AlertTriangle className="w-3 h-3" />
                                                            Tie at Cutoff
                                                        </Badge>
                                                    )}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground">
                                                    <span>Room {dormer?.room || "N/A"}</span>
                                                    <span>•</span>
                                                    <span>1st Sem: {row.sem1Score !== null ? row.sem1Score.toFixed(2) : "—"}</span>
                                                    <span>•</span>
                                                    <span>2nd Sem: {row.sem2Score !== null ? row.sem2Score.toFixed(2) : "—"}</span>
                                                </div>
                                            </div>

                                            <div className="text-right">
                                                <div className="text-2xl font-bold text-primary">
                                                    {row.total_weighted_score.toFixed(2)}
                                                </div>
                                                <div className="text-xs text-muted-foreground">Combined Score</div>
                                            </div>

                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-8 w-8 text-muted-foreground hover:text-primary"
                                                disabled={sendingDormerId === row.target_dormer_id}
                                                onClick={() => handleSendSingle(row)}
                                                title="Send annual results email"
                                            >
                                                {sendingDormerId === row.target_dormer_id ? (
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : (
                                                    <Mail className="w-4 h-4" />
                                                )}
                                            </Button>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </ScrollArea>
                </CardContent>
            </Card>

            <Dialog open={editEvictedOpen} onOpenChange={setEditEvictedOpen}>
                <DialogContent className="sm:max-w-[400px]">
                    <form onSubmit={handleSaveEvictedCount}>
                        <DialogHeader>
                            <DialogTitle>Edit School Year Evicted Count</DialogTitle>
                            <DialogDescription>
                                Number of lowest-ranked active dormers to mark for eviction at the end of AY{" "}
                                {selectedSchoolYear?.year}.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="py-4 space-y-2">
                            <Label htmlFor="sy-evicted-count">Dormers to Evict</Label>
                            <Input
                                id="sy-evicted-count"
                                type="number"
                                min={0}
                                value={evictedInput}
                                onChange={(e) => setEvictedInput(e.target.value)}
                            />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setEditEvictedOpen(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={isSavingEvicted}>
                                {isSavingEvicted ? "Saving..." : "Save"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <AlertDialog open={confirmArchiveOpen} onOpenChange={setConfirmArchiveOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Archive Evicted Dormers?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will mark <b>{evictedDormerIds.length}</b> evicted dormer{evictedDormerIds.length !== 1 ? "s" : ""} as <b>evicted</b> so they no longer appear in future evaluation lists while keeping their past scores intact.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isArchiving}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={isArchiving}
                            onClick={(e) => {
                                e.preventDefault()
                                handleArchiveEvicted()
                            }}
                            className="bg-destructive hover:bg-destructive/90"
                        >
                            {isArchiving ? "Archiving..." : "Archive Evicted"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={confirmBatchOpen} onOpenChange={setConfirmBatchOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Send Annual Results to All?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will email combined 1st & 2nd semester results to <b>{filteredRows.length}</b> active dormer{filteredRows.length !== 1 ? "s" : ""}.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isBatchSending}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={isBatchSending}
                            onClick={(e) => {
                                e.preventDefault()
                                handleBatchSend()
                            }}
                        >
                            {isBatchSending ? "Sending..." : "Start Sending"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
