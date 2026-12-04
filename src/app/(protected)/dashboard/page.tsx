"use client"

import React, { useEffect, useState } from 'react'
import {
    Card,
    CardAction,
    CardContent,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/components/ui/card"
import { createClient } from "@/lib/supabase/client"
import { Dormer, EvaluationPeriod, Results } from "@/types"
import { isDormerActive } from "@/lib/dormer-status"
import { Users, CheckCircle2, Clock, Trophy, Medal, Award, ArrowRight } from "lucide-react"
import Link from "next/link"
import { Skeleton } from "@/components/ui/skeleton"
import { Progress } from "@/components/ui/progress"
import { Badge } from "@/components/ui/badge"

export default function DashboardPage() {
    const supabase = createClient()
    const [isLoading, setIsLoading] = useState(true)
    const [dormers, setDormers] = useState<Dormer[]>([])
    const [results, setResults] = useState<Results[]>([])
    const [latestPeriod, setLatestPeriod] = useState<EvaluationPeriod | null>(null)

    useEffect(() => {
        const fetchData = async () => {
            try {
                setIsLoading(true)

                const { data: dormersData } = await supabase
                    .from('dormers')
                    .select('*')

                if (dormersData) setDormers(dormersData as Dormer[])
                const { data: periodData } = await supabase
                    .from('evaluation_period')
                    .select('*')
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .single()

                if (periodData) {
                    setLatestPeriod(periodData as EvaluationPeriod)

                    // Fetch Results for this period
                    const { data: resultsData } = await supabase
                        .from('results')
                        .select('*')
                        .eq('evaluation_period_id', periodData.id)
                        .order('total_weighted_score', { ascending: false })

                    if (resultsData) setResults(resultsData as Results[])
                }

            } catch (error) {
                console.error("Error fetching dashboard data:", error)
            } finally {
                setIsLoading(false)
            }
        }

        fetchData()
    }, [])

    const getDormerName = (dormerId: string) => {
        const dormer = dormers.find(d => d.id === dormerId)
        return dormer ? `${dormer.first_name} ${dormer.last_name}` : 'Unknown Dormer'
    }

    const activeDormers = dormers.filter(isDormerActive)
    const totalDormers = activeDormers.length
    const evaluatedCount = results.length
    const pendingCount = Math.max(0, totalDormers - evaluatedCount)
    const completionPct = totalDormers > 0 ? Math.min(100, Math.round((evaluatedCount / totalDormers) * 100)) : 0

    if (isLoading) {
        return (
            <div className="p-6 sm:p-8 lg:p-10 w-full space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <Skeleton className="h-8 w-48 mb-2" />
                        <Skeleton className="h-4 w-64" />
                    </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[1, 2, 3].map((i) => (
                        <Card key={i} className="w-full h-48 flex flex-col">
                            <CardHeader>
                                <Skeleton className="h-6 w-32" />
                            </CardHeader>
                            <CardContent className="flex-1 flex flex-col justify-center space-y-2">
                                <Skeleton className="h-10 w-16" />
                                <Skeleton className="h-4 w-24" />
                            </CardContent>
                            <CardFooter>
                                <Skeleton className="h-4 w-20" />
                            </CardFooter>
                        </Card>
                    ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {[1, 2].map((i) => (
                        <Card key={i} className="w-full h-[22rem] flex flex-col">
                            <CardHeader>
                                <Skeleton className="h-6 w-40" />
                            </CardHeader>
                            <CardContent className="flex-1 p-6 space-y-4">
                                <Skeleton className="h-12 w-full" />
                                <Skeleton className="h-12 w-full" />
                                <Skeleton className="h-12 w-full" />
                            </CardContent>
                        </Card>
                    ))}
                </div>
            </div>
        )
    }

    return (
        <div className="p-6 sm:p-8 lg:p-10 w-full space-y-6">
            <div>
                <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-foreground">Dashboard</h1>
                <p className="text-sm text-muted-foreground mt-0.5">
                    {latestPeriod ? `Overview for ${latestPeriod.title}` : 'Overview of dormitory evaluations'}
                </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <Card className="flex flex-col shadow-xs hover:shadow-md transition-shadow">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Active Dormers</CardTitle>
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
                            <Users className="h-4 w-4" />
                        </div>
                    </CardHeader>
                    <CardContent className="flex-1">
                        <p className="text-3xl font-bold tracking-tight">{totalDormers}</p>
                        <p className="text-xs text-muted-foreground mt-1">Currently active residents</p>
                    </CardContent>
                    <CardFooter className="pt-0">
                        <Link href="/dormers" className="text-primary hover:underline text-xs font-medium inline-flex items-center gap-1">
                            Manage Dormers <ArrowRight className="h-3 w-3" />
                        </Link>
                    </CardFooter>
                </Card>

                <Card className="flex flex-col shadow-xs hover:shadow-md transition-shadow">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Evaluated</CardTitle>
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" />
                        </div>
                    </CardHeader>
                    <CardContent className="flex-1">
                        <p className="text-3xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">{evaluatedCount}</p>
                        <p className="text-xs text-muted-foreground mt-1">Dormers with recorded results</p>
                    </CardContent>
                    <CardFooter className="pt-0">
                        <Link href="/results" className="text-primary hover:underline text-xs font-medium inline-flex items-center gap-1">
                            View Rankings <ArrowRight className="h-3 w-3" />
                        </Link>
                    </CardFooter>
                </Card>

                <Card className="flex flex-col shadow-xs hover:shadow-md transition-shadow sm:col-span-2 lg:col-span-1">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Pending</CardTitle>
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                            <Clock className="h-4 w-4" />
                        </div>
                    </CardHeader>
                    <CardContent className="flex-1">
                        <p className="text-3xl font-bold tracking-tight text-amber-600 dark:text-amber-400">{pendingCount}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                            {pendingCount === 0 ? "All active dormers evaluated!" : "Awaiting evaluation scores"}
                        </p>
                    </CardContent>
                    <CardFooter className="pt-0">
                        <Link href="/evaluation" className="text-primary hover:underline text-xs font-medium inline-flex items-center gap-1">
                            Go to Sessions <ArrowRight className="h-3 w-3" />
                        </Link>
                    </CardFooter>
                </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card className="flex flex-col shadow-xs">
                    <CardHeader className="pb-3">
                        <CardTitle className="flex items-center gap-2 text-base">
                            <Trophy className="h-4 w-4 text-yellow-500" />
                            Top Performers
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="flex-1 overflow-auto">
                        {results.length > 0 ? (
                            <ul className="space-y-3">
                                {results.slice(0, 5).map((result, index) => {
                                    const badgeStyle =
                                        index === 0
                                            ? "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-300/60"
                                            : index === 1
                                                ? "bg-slate-400/15 text-slate-700 dark:text-slate-300 border-slate-300/60"
                                                : index === 2
                                                    ? "bg-amber-600/15 text-amber-700 dark:text-amber-400 border-amber-400/60"
                                                    : "bg-muted text-muted-foreground border-transparent"
                                    return (
                                        <li key={result.id} className="flex items-center justify-between rounded-lg border bg-background/60 p-3 transition-colors hover:bg-muted/40">
                                            <div className="flex items-center gap-3">
                                                <div className={`flex h-9 w-9 items-center justify-center rounded-full border font-bold text-xs ${badgeStyle}`}>
                                                    {index === 0 ? <Trophy className="h-4 w-4" /> : index === 1 ? <Medal className="h-4 w-4" /> : index === 2 ? <Award className="h-4 w-4" /> : `#${index + 1}`}
                                                </div>
                                                <div>
                                                    <div className="font-medium text-sm">{getDormerName(result.target_dormer_id)}</div>
                                                    <div className="text-xs text-muted-foreground">Rank #{index + 1}</div>
                                                </div>
                                            </div>
                                            <div className="text-sm font-bold text-primary tabular-nums">
                                                {result.total_weighted_score.toFixed(2)}
                                            </div>
                                        </li>
                                    )
                                })}
                            </ul>
                        ) : (
                            <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
                                No results available yet.
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card className="flex flex-col shadow-xs">
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base">Evaluation Progress</CardTitle>
                    </CardHeader>
                    <CardContent className="flex-1 flex flex-col justify-center space-y-5 p-6">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between text-sm">
                                <span className="font-medium text-foreground">
                                    {latestPeriod ? latestPeriod.title : "No active evaluation period"}
                                </span>
                                <span className="font-bold text-primary tabular-nums">{completionPct}%</span>
                            </div>
                            <Progress value={completionPct} className="h-2.5" />
                            <p className="text-xs text-muted-foreground">
                                {evaluatedCount} of {totalDormers} active dormers have scored results.
                            </p>
                        </div>

                        {latestPeriod && (
                            <div className="rounded-lg border bg-muted/40 p-4 flex items-center justify-between text-xs">
                                <span className="text-muted-foreground">Current Session Status</span>
                                <Badge variant="outline" className="capitalize bg-background">
                                    {latestPeriod.status}
                                </Badge>
                            </div>
                        )}
                    </CardContent>
                    <CardFooter className="justify-between border-t pt-4">
                        <Link href="/evaluation" className="text-xs text-muted-foreground hover:text-foreground">
                            Manage Sessions
                        </Link>
                        <Link href="/results">
                            <CardAction className="text-primary hover:underline text-xs font-medium inline-flex items-center gap-1">
                                Go to Results <ArrowRight className="h-3 w-3" />
                            </CardAction>
                        </Link>
                    </CardFooter>
                </Card>
            </div>
        </div>
    )
}
