"use client"
import React from "react";
import { DataTable } from "./data-table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dormer } from "@/types";
import { createClient } from "@/lib/supabase/client"
import { columns } from "./columns";
import { DormerAddForm } from "./components/dormer-add-form";
import { DormerCsvImport } from "./components/dormer-csv-import";
import { Upload } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getDormerStatus } from "@/lib/dormer-status";

export default function DormersPage() {
    const supabase = React.useMemo(() => createClient(), [])
    const [dormersAll, setDormersAll] = React.useState<Dormer[]>([])
    const [loading, setLoading] = React.useState(true)
    const [selectedRoom, setSelectedRoom] = React.useState<string>("all")
    const [statusFilter, setStatusFilter] = React.useState<"active" | "archived" | "all">("active")
    const [searchTerm, setSearchTerm] = React.useState("")
    const [debouncedSearch, setDebouncedSearch] = React.useState("")

    const rooms = React.useMemo(() => {
        return Array.from(
            new Set(dormersAll.map((d) => d.room).filter((r): r is string => !!r))
        ).sort()
    }, [dormersAll])

    const fetchDormers = React.useCallback(async () => {
        setLoading(true)
        try {
            const { data, error } = await supabase.from("dormers").select("*")
            if (error) {
                console.error("Error fetching dormers:", error)
                setDormersAll([])
            } else {
                const all = (data ?? []) as Dormer[]
                setDormersAll(all)
            }
        } catch (error) {
            console.error("Unexpected error fetching dormers:", error)
            setDormersAll([])
        } finally {
            setLoading(false)
        }
    }, [supabase])

    React.useEffect(() => {
        let active = true
        const load = async () => {
            try {
                const { data, error } = await supabase.from("dormers").select("*")
                if (!active) return
                if (error) {
                    console.error("Error fetching dormers:", error)
                    setDormersAll([])
                } else {
                    setDormersAll((data ?? []) as Dormer[])
                }
            } catch (error) {
                console.error("Unexpected error fetching dormers:", error)
                if (active) setDormersAll([])
            } finally {
                if (active) setLoading(false)
            }
        }
        void load()
        const onStatusUpdated = () => { void fetchDormers() }
        window.addEventListener("dormers-status-updated", onStatusUpdated)
        return () => {
            active = false
            window.removeEventListener("dormers-status-updated", onStatusUpdated)
        }
    }, [fetchDormers, supabase])

    const displayedDormers = React.useMemo(() => {
        return dormersAll.filter((d) => {
            const status = getDormerStatus(d)
            if (statusFilter === "active" && status !== "active") return false
            if (statusFilter === "archived" && status === "active") return false
            if (selectedRoom && selectedRoom !== "all" && d.room !== selectedRoom) return false
            return true
        })
    }, [dormersAll, selectedRoom, statusFilter])

    React.useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(searchTerm.trim().toLowerCase()), 300)
        return () => clearTimeout(t)
    }, [searchTerm])

    const finalDormers = React.useMemo(() => {
        if (!debouncedSearch) return displayedDormers
        return displayedDormers.filter((d) => {
            const fullName = `${d.first_name ?? ""} ${d.last_name ?? ""}`.toLowerCase()
            const email = (d.email ?? "").toLowerCase()
            const room = (d.room ?? "").toLowerCase()
            return (
                fullName.includes(debouncedSearch) ||
                email.includes(debouncedSearch) ||
                room.includes(debouncedSearch)
            )
        })
    }, [displayedDormers, debouncedSearch])

    const activeCount = React.useMemo(
        () => dormersAll.filter((d) => getDormerStatus(d) === "active").length,
        [dormersAll]
    )
    const archivedCount = dormersAll.length - activeCount

    if (loading) {
        return (
            <div className="p-6 sm:p-8 lg:p-10 w-full space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <Skeleton className="h-8 w-48 mb-2" />
                        <Skeleton className="h-4 w-64" />
                    </div>
                </div>
                <div className="flex flex-row justify-between gap-2">
                    <Skeleton className="h-10 w-full max-w-sm" />
                    <div className="grid grid-cols-2 gap-2">
                        <Skeleton className="h-10 w-[120px]" />
                        <Skeleton className="h-10 w-[120px]" />
                    </div>
                </div>
                <div className="w-full space-y-4">
                    <div className="flex items-center justify-between mb-2">
                        <Skeleton className="h-4 w-24" />
                        <Skeleton className="h-8 w-20" />
                    </div>
                    <div className="border rounded-md">
                        <div className="h-12 border-b px-4 flex items-center gap-4">
                            <Skeleton className="h-4 w-full" />
                        </div>
                        {[1, 2, 3, 4, 5].map((i) => (
                            <div key={i} className="h-16 border-b px-4 flex items-center gap-4 last:border-0">
                                <Skeleton className="h-4 w-1/4" />
                                <Skeleton className="h-4 w-1/4" />
                                <Skeleton className="h-4 w-1/4" />
                                <Skeleton className="h-4 w-1/4" />
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        )
    }

    return (
        <div className="p-6 sm:p-8 lg:p-10 w-full space-y-6">
            <div>
                <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-foreground">Dormers</h1>
                <p className="text-sm text-muted-foreground mt-0.5">
                    {activeCount} active resident{activeCount !== 1 ? "s" : ""} across {rooms.length} room{rooms.length !== 1 ? "s" : ""}
                    {archivedCount > 0 ? ` · ${archivedCount} archived` : ""}
                </p>
            </div>
            <div className="flex flex-row justify-between gap-2">
                <Input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search dormers..." className="max-w-sm" />
                <div className="flex flex-wrap items-center gap-2">
                    <Select
                        value={statusFilter}
                        onValueChange={(v) => setStatusFilter(v as "active" | "archived" | "all")}
                    >
                        <SelectTrigger className="w-[140px]">
                            <SelectValue placeholder="Status" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="active">Active</SelectItem>
                            <SelectItem value="archived">Evicted / Former</SelectItem>
                            <SelectItem value="all">All Dormers</SelectItem>
                        </SelectContent>
                    </Select>
                    <Select value={selectedRoom} onValueChange={setSelectedRoom}>
                        <SelectTrigger className="w-[120px]">
                            <SelectValue placeholder="Room" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">All Rooms</SelectItem>
                            {rooms.map((room) => (
                                <SelectItem key={room} value={room}>
                                    {room}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <DormerCsvImport
                        existingDormers={dormersAll}
                        onSuccess={fetchDormers}
                        trigger={
                            <Button variant="outline" className="flex items-center gap-1.5">
                                <Upload className="h-4 w-4" />
                                <span className="hidden sm:inline">Import CSV</span>
                            </Button>
                        }
                    />
                    <DormerAddForm onSuccess={fetchDormers} trigger={
                        <Button className="w-full sm:w-auto flex items-center justify-center gap-1">
                            <span className="block sm:hidden">
                                <svg
                                    className="h-5 w-5"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth={2}
                                    viewBox="0 0 24 24"
                                    xmlns="http://www.w3.org/2000/svg"
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                                </svg>
                            </span>
                            <span className="hidden sm:block">Add Dormer</span>
                        </Button>
                    } />
                </div>
            </div>
            <div className="w-full">
                <div className="flex items-center justify-between mb-2">
                    <div className="text-sm text-muted-foreground">{finalDormers.length} dormers</div>
                    <div>
                        <Button onClick={fetchDormers} variant="ghost" className="text-sm">
                            Refresh
                        </Button>
                    </div>
                </div>
                <DataTable columns={columns} data={finalDormers} />
            </div>
        </div>
    );
}