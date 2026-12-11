"use client"
import React from "react"
import { EvaluationPeriod, Results, Dormer } from "@/types"
import { createClient } from "@/lib/supabase/client"
import { storeResultsPerDormer } from '@/lib/store-results'
import { computeRankMap, getEvictionStatus } from '@/lib/ranking'
import { getSessionEvictedCount } from '@/lib/evicted-count'
import { isDormerExempt, updateDormerStatus } from '@/lib/dormer-status'
import { downloadResultsCsv, printResultsReport } from '@/lib/export-results'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Trophy, Medal, Award, TrendingUp, Filter, Eye, RefreshCw, AlertTriangle, UserMinus, Download, Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
import { AnnualResultsView } from "./components/annual-results-view"
import { ViewRawScore } from "./components/view-raw-score"
import { SendResults } from "./components/send-results"
import { BatchSendResults } from "./components/batch-send-results"
import { toast } from "sonner"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"

export default function ResultsPage() {
    const supabase = createClient()
    const [isLoading, setIsLoading] = React.useState(false)
    const [isRecalculating, setIsRecalculating] = React.useState(false)
    const [evaluationPeriods, setEvaluationPeriods] = React.useState<EvaluationPeriod[]>([])
    const [selectedPeriodId, setSelectedPeriodId] = React.useState<string>("")
    const [results, setResults] = React.useState<Results[]>([])
    const [dormers, setDormers] = React.useState<Dormer[]>([])
    const [selectedRoom, setSelectedRoom] = React.useState<string>("all")
    const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('desc')
    const [searchQuery, setSearchQuery] = React.useState("")
    const [confirmArchiveOpen, setConfirmArchiveOpen] = React.useState(false)
    const [isArchiving, setIsArchiving] = React.useState(false)

    const selectedPeriod = React.useMemo(
        () => evaluationPeriods.find((p) => p.id === selectedPeriodId) ?? null,
        [evaluationPeriods, selectedPeriodId]
    )
    // Only 1st semester has a standalone eviction count; 2nd semester evictions happen via the Full School Year combined view
    const evictedCount = React.useMemo(
        () => (selectedPeriod?.semester === "1" ? getSessionEvictedCount(selectedPeriod) : 0),
        [selectedPeriod]
    )

    const exemptDormerIds = React.useMemo(
        () => new Set(dormers.filter(isDormerExempt).map((d) => d.id)),
        [dormers]
    )

    const eligibleResults = React.useMemo(
        () => results.filter((r) => !exemptDormerIds.has(r.target_dormer_id)),
        [results, exemptDormerIds]
    )

    const evictedDormerIds = React.useMemo(() => {
        if (evictedCount <= 0) return []
        return eligibleResults
            .filter((r) => getEvictionStatus(r.id, eligibleResults, evictedCount).isEvicted)
            .map((r) => r.target_dormer_id)
    }, [eligibleResults, evictedCount])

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
            await fetchDormers()
        } finally {
            setIsArchiving(false)
        }
    }

    const fetchEvaluationPeriods = async () => {
        const { data, error } = await supabase
            .from('evaluation_period')
            .select('*')
            .order('created_at', { ascending: false })
        if (error) {
            console.error("Error fetching periods:", error)
            toast.error("Failed to fetch evaluation periods")
            return
        }
        setEvaluationPeriods(data as EvaluationPeriod[])
    }

    const fetchDormers = async () => {
        const { data, error } = await supabase
            .from('dormers')
            .select('*')
        if (error) {
            console.error("Error fetching dormers:", error)
            return
        }
        setDormers(data as Dormer[])
    }

    React.useEffect(() => {
        const fetchExistingResults = async () => {
            if (!selectedPeriodId) {
                setResults([])
                return
            }
            setIsLoading(true)
            try {
                const { data, error } = await supabase
                    .from('results')
                    .select('*')
                    .eq('evaluation_period_id', selectedPeriodId)

                if (error) throw error
                setResults((data ?? []) as Results[])
            } catch (error) {
                console.error("Error fetching results:", error)
                toast.error("Failed to fetch results")
                setResults([])
            } finally {
                setIsLoading(false)
            }
        }

        fetchExistingResults()
    }, [selectedPeriodId, supabase])

    const handleRecalculate = async () => {
        if (!selectedPeriodId) return
        setIsRecalculating(true)
        try {
            const { results: updatedResults } = await storeResultsPerDormer(selectedPeriodId)
            setResults(updatedResults)
            toast.success("Results recalculated successfully")
        } catch (error) {
            console.error("Error recalculating results:", error)
            toast.error("Failed to recalculate results")
        } finally {
            setIsRecalculating(false)
        }
    }

    React.useEffect(() => {
        let active = true
        const load = async () => {
            const [periodsRes, dormersRes] = await Promise.all([
                supabase
                    .from('evaluation_period')
                    .select('*')
                    .order('created_at', { ascending: false }),
                supabase.from('dormers').select('*'),
            ])
            if (!active) return
            if (periodsRes.error) {
                console.error("Error fetching periods:", periodsRes.error)
                toast.error("Failed to fetch evaluation periods")
            } else {
                setEvaluationPeriods((periodsRes.data ?? []) as EvaluationPeriod[])
            }
            if (dormersRes.error) {
                console.error("Error fetching dormers:", dormersRes.error)
            } else {
                setDormers((dormersRes.data ?? []) as Dormer[])
            }
        }
        void load()
        return () => {
            active = false
        }
    }, [supabase])

    const uniqueRooms = React.useMemo(() => {
        const rooms = new Set<string>()
        dormers.forEach(d => {
            if (d.room) rooms.add(d.room)
        })
        return Array.from(rooms).sort()
    }, [dormers])

    const filteredAndSortedResults = React.useMemo(() => {
        let processed = [...eligibleResults]

        if (selectedRoom && selectedRoom !== "all") {
            processed = processed.filter(r => {
                const dormer = dormers.find(d => d.id === r.target_dormer_id)
                return dormer?.room === selectedRoom
            })
        }

        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase()
            processed = processed.filter(r => {
                const dormer = dormers.find(d => d.id === r.target_dormer_id)
                if (!dormer) return false
                return (
                    dormer.first_name.toLowerCase().includes(query) ||
                    dormer.last_name.toLowerCase().includes(query) ||
                    dormer.room.toLowerCase().includes(query)
                )
            })
        }

        processed.sort((a, b) => {
            if (sortOrder === 'asc') {
                return a.total_weighted_score - b.total_weighted_score
            } else {
                return b.total_weighted_score - a.total_weighted_score
            }
        })

        return processed
    }, [eligibleResults, selectedRoom, sortOrder, dormers, searchQuery])

    const getDormerInfo = (dormerId: string) => {
        const dormer = dormers.find(d => d.id === dormerId)
        return dormer || null
    }

    // Standard competition ranking (1, 1, 3...) for tied scores
    const rankMap = React.useMemo(() => computeRankMap(eligibleResults), [eligibleResults])

    const getActualRank = (resultId: string) => {
        return rankMap.get(resultId) ?? 0
    }

    const getRankIcon = (rank: number) => {
        if (rank === 1) return <Trophy className="w-5 h-5 text-yellow-500" />
        if (rank === 2) return <Medal className="w-5 h-5 text-gray-400" />
        if (rank === 3) return <Award className="w-5 h-5 text-amber-600" />
        return null
    }

    const getRankBadge = (rank: number) => {
        if (rank === 1) return <Badge className="bg-yellow-500 hover:bg-yellow-600">Top Dormer</Badge>
        if (rank === 2) return <Badge className="bg-gray-400 hover:bg-gray-500">2nd Top Dormer</Badge>
        if (rank === 3) return <Badge className="bg-amber-600 hover:bg-amber-700">3rd Top Dormer</Badge>
        return <Badge variant="outline">#{rank}</Badge>
    }

    const handleExportCsv = () => {
        if (!selectedPeriod || filteredAndSortedResults.length === 0) return
        const headers = ["Rank", "First Name", "Last Name", "Room", "Email", "Total Score", "Status"]
        const rows = filteredAndSortedResults.map((r) => {
            const d = getDormerInfo(r.target_dormer_id)
            const rank = getActualRank(r.id)
            const { isEvicted, isTiedAtCutoff } = getEvictionStatus(r.id, eligibleResults, evictedCount)
            const status = isEvicted ? "Evicted" : isTiedAtCutoff ? "Tie at Cutoff" : "Retained"
            return [
                rank,
                d?.first_name ?? "Unknown",
                d?.last_name ?? "",
                d?.room ?? "N/A",
                d?.email ?? "",
                r.total_weighted_score.toFixed(2),
                status,
            ]
        })
        const safeName = selectedPeriod.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")
        downloadResultsCsv(`results-${safeName}.csv`, headers, rows)
        toast.success("Exported results to CSV")
    }

    const handlePrintReport = () => {
        if (!selectedPeriod || filteredAndSortedResults.length === 0) return
        const headers = ["Rank", "Dormer Name", "Room", "Total Score", "Status"]
        const rows = filteredAndSortedResults.map((r) => {
            const d = getDormerInfo(r.target_dormer_id)
            const rank = getActualRank(r.id)
            const { isEvicted, isTiedAtCutoff } = getEvictionStatus(r.id, eligibleResults, evictedCount)
            const status = isEvicted ? "Evicted" : isTiedAtCutoff ? "Tie at Cutoff" : "Retained"
            return [
                `#${rank}`,
                d ? `${d.first_name} ${d.last_name}` : "Unknown Dormer",
                d?.room ?? "N/A",
                r.total_weighted_score.toFixed(2),
                status,
            ]
        })
        const ok = printResultsReport({
            title: `Evaluation Results — ${selectedPeriod.title}`,
            subtitle: `${filteredAndSortedResults.length} Dormers${evictedCount > 0 ? ` · Evicted Cutoff: ${evictedCount}` : ""}`,
            headers,
            rows,
        })
        if (!ok) toast.error("Please allow pop-ups to print the report.")
    }

    return (
        <div className="p-6 sm:p-8 lg:p-10 w-full space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2">
                        <TrendingUp className="w-7 h-7 text-primary" />
                        Evaluation Results
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">View per-semester and combined full school year rankings</p>
                </div>
            </div>

            <Tabs defaultValue="semester" className="space-y-6">
                <TabsList>
                    <TabsTrigger value="semester">Per Semester</TabsTrigger>
                    <TabsTrigger value="annual">Full School Year (Combined)</TabsTrigger>
                </TabsList>

                <TabsContent value="semester" className="space-y-6">
                    {selectedPeriodId && (
                        <div className="flex flex-wrap justify-end gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleRecalculate}
                                disabled={isRecalculating || isLoading}
                            >
                                <RefreshCw className={`w-4 h-4 mr-2 ${isRecalculating ? 'animate-spin' : ''}`} />
                                {isRecalculating ? 'Recalculating...' : 'Recalculate'}
                            </Button>
                            {selectedPeriod?.semester === "1" && evictedDormerIds.length > 0 && (
                                <Button
                                    variant="destructive"
                                    size="sm"
                                    onClick={() => setConfirmArchiveOpen(true)}
                                >
                                    <UserMinus className="w-4 h-4 mr-2" />
                                    Archive Evicted ({evictedDormerIds.length})
                                </Button>
                            )}
                            {filteredAndSortedResults.length > 0 && (
                                <>
                                    <Button variant="outline" size="sm" onClick={handleExportCsv}>
                                        <Download className="w-4 h-4 mr-2" />
                                        Export CSV
                                    </Button>
                                    <Button variant="outline" size="sm" onClick={handlePrintReport}>
                                        <Printer className="w-4 h-4 mr-2" />
                                        Print / PDF
                                    </Button>
                                    <BatchSendResults
                                        evaluationPeriodId={selectedPeriodId}
                                        results={filteredAndSortedResults}
                                        allResults={eligibleResults}
                                        dormers={dormers}
                                        getRank={getActualRank}
                                        evictedCount={evictedCount}
                                    />
                                </>
                            )}
                        </div>
                    )}

            <div className="flex flex-wrap items-center gap-3">
                <Select value={selectedPeriodId} onValueChange={setSelectedPeriodId}>
                    <SelectTrigger className="w-full sm:w-[240px]">
                        <SelectValue placeholder="Select Evaluation Period" />
                    </SelectTrigger>
                    <SelectContent>
                        {evaluationPeriods.map((period) => (
                            <SelectItem key={period.id} value={period.id}>
                                {period.title}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>

                <Select value={selectedRoom} onValueChange={setSelectedRoom}>
                    <SelectTrigger className="w-full sm:w-[150px]">
                        <SelectValue placeholder="Filter by Room" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">All Rooms</SelectItem>
                        {uniqueRooms.map(room => (
                            <SelectItem key={room} value={room}>Room {room}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>

                <Select value={sortOrder} onValueChange={(v: 'asc' | 'desc') => setSortOrder(v)}>
                    <SelectTrigger className="w-full sm:w-[180px]">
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
                    className="w-full sm:flex-1 sm:min-w-[200px]"
                />
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center justify-between">
                        <span className="flex items-center gap-2">
                            <Filter className="w-5 h-5" />
                            Rankings
                        </span>
                        {selectedPeriodId && (
                            <div className="flex items-center gap-2">
                                {evictedCount > 0 && (
                                    <Badge variant="outline" className="text-destructive border-destructive/30 bg-destructive/5">
                                        Evicted Cutoff: {evictedCount}
                                    </Badge>
                                )}
                                <Badge variant="secondary">
                                    {filteredAndSortedResults.length} Result{filteredAndSortedResults.length !== 1 ? 's' : ''}
                                </Badge>
                            </div>
                        )}
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <ScrollArea className="min-h-[300px] h-[calc(100vh-360px)] pr-4">
                        {!selectedPeriodId ? (
                            <div className="flex flex-col items-center justify-center h-40 text-muted-foreground">
                                <TrendingUp className="w-12 h-12 mb-4 opacity-50" />
                                <p className="font-medium">No evaluation period selected</p>
                                <p className="text-sm">Please select an evaluation period to view results</p>
                            </div>
                        ) : isLoading ? (
                            <div className="space-y-3">
                                {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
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
                        ) : filteredAndSortedResults.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-40 text-muted-foreground">
                                <Trophy className="w-12 h-12 mb-4 opacity-50" />
                                <p className="font-medium">No results found</p>
                                <p className="text-sm">Try adjusting your filters or search query</p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {filteredAndSortedResults.map((result) => {
                                    const rank = getActualRank(result.id)
                                    const dormer = getDormerInfo(result.target_dormer_id)
                                    const isTopThree = rank <= 3
                                    const { isEvicted, isTiedAtCutoff } = getEvictionStatus(result.id, eligibleResults, evictedCount)

                                    return (
                                        <div
                                            key={result.id}
                                            className={`flex items-center gap-4 p-4 border rounded-lg transition-all hover:shadow-md ${isTopThree ? 'bg-gradient-to-r from-primary/5 to-transparent border-primary/20' : ''
                                                }`}
                                        >
                                            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-muted font-bold text-lg">
                                                {getRankIcon(rank) || `#${rank}`}
                                            </div>

                                            <div className="flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="font-semibold text-foreground">
                                                        {dormer ? `${dormer.first_name} ${dormer.last_name}` : 'Unknown Dormer'}
                                                    </p>
                                                    {isTopThree && getRankBadge(rank)}
                                                    {isEvicted && (
                                                        <Badge variant="destructive">Evicted</Badge>
                                                    )}
                                                    {isTiedAtCutoff && (
                                                        <Badge variant="outline" className="bg-amber-500/15 text-amber-700 border-amber-300 gap-1">
                                                            <AlertTriangle className="w-3 h-3" />
                                                            Tie at Cutoff
                                                        </Badge>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                                                    <span>Room {dormer?.room || 'N/A'}</span>
                                                    <span>•</span>
                                                    <span>{dormer?.email || 'N/A'}</span>
                                                </div>
                                            </div>

                                            <div className="text-right min-w-[90px]">
                                                <div className="text-2xl font-bold text-primary tabular-nums">
                                                    {result.total_weighted_score.toFixed(2)}
                                                </div>
                                                <div className="mt-1 h-1.5 w-20 ml-auto rounded-full bg-muted overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full ${isEvicted ? "bg-destructive" : "bg-primary"}`}
                                                        style={{
                                                            width: `${Math.min(100, Math.max(4, Math.round(result.total_weighted_score)))}%`,
                                                        }}
                                                    />
                                                </div>
                                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                                    Total Score
                                                </div>
                                            </div>
                                            <div className="ml-2">
                                                {dormer && (
                                                    <ViewRawScore
                                                        dormer={dormer}
                                                        evaluation_period_id={selectedPeriodId}
                                                        trigger={
                                                            <Button variant="ghost" size="icon" className="h-8 w-8">
                                                                <Eye className="w-4 h-4 text-muted-foreground hover:text-primary transition-colors" />
                                                            </Button>
                                                        }
                                                    />
                                                )}
                                                {dormer && (
                                                    <SendResults
                                                        dormer={dormer}
                                                        evaluationPeriodId={selectedPeriodId}
                                                        totalScore={result.total_weighted_score}
                                                        rank={rank}
                                                        isEvicted={isEvicted}
                                                        isTiedAtCutoff={isTiedAtCutoff}
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </ScrollArea>
                </CardContent>
            </Card>
                </TabsContent>

                <TabsContent value="annual">
                    <AnnualResultsView
                        dormers={dormers}
                        evaluationPeriods={evaluationPeriods}
                        onDormersUpdated={fetchDormers}
                    />
                </TabsContent>
            </Tabs>

            <AlertDialog open={confirmArchiveOpen} onOpenChange={setConfirmArchiveOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Archive 1st Semester Evicted Dormers?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will mark <b>{evictedDormerIds.length}</b> evicted dormer{evictedDormerIds.length !== 1 ? "s" : ""} as <b>evicted</b> so they no longer appear in 2nd semester evaluation lists while keeping their 1st semester scores intact.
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
        </div>
    )
}
