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
import { Upload, DoorOpen, UserMinus, UserCheck, ShieldCheck, Trash2, X } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getDormerStatus, updateDormerStatus } from "@/lib/dormer-status";
import type { RowSelectionState } from "@tanstack/react-table";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export default function DormersPage() {
    const supabase = React.useMemo(() => createClient(), [])
    const [dormersAll, setDormersAll] = React.useState<Dormer[]>([])
    const [loading, setLoading] = React.useState(true)
    const [selectedRoom, setSelectedRoom] = React.useState<string>("all")
    const [statusFilter, setStatusFilter] = React.useState<"active" | "exempt" | "archived" | "all">("active")
    const [searchTerm, setSearchTerm] = React.useState("")
    const [debouncedSearch, setDebouncedSearch] = React.useState("")
    const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({})
    const [bulkRoomOpen, setBulkRoomOpen] = React.useState(false)
    const [bulkRoomValue, setBulkRoomValue] = React.useState("")
    const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false)
    const [isBulkUpdating, setIsBulkUpdating] = React.useState(false)

    const selectedDormerIds = React.useMemo(
        () => Object.keys(rowSelection).filter((id) => rowSelection[id]),
        [rowSelection]
    )

    const handleBulkStatus = async (status: "active" | "exempt" | "evicted") => {
        if (selectedDormerIds.length === 0) return
        setIsBulkUpdating(true)
        const label = status === "exempt" ? "exempt (evaluator only)" : status
        try {
            const { savedToDb, missingColumn } = await updateDormerStatus(selectedDormerIds, status)
            if (savedToDb) {
                toast.success(`Updated ${selectedDormerIds.length} person(s) to ${label}`)
            } else if (missingColumn) {
                toast.success(`Updated ${selectedDormerIds.length} person(s) to ${label} (saved locally)`)
            } else {
                toast.error("Failed to update dormer status")
                return
            }
            setRowSelection({})
            await fetchDormers()
        } finally {
            setIsBulkUpdating(false)
        }
    }

    const handleBulkDelete = async () => {
        if (selectedDormerIds.length === 0) return
        setIsBulkUpdating(true)
        try {
            const { error } = await supabase
                .from("dormers")
                .delete()
                .in("id", selectedDormerIds)
            if (error) {
                console.error("Bulk delete error:", error)
                if (error.code === "23503") {
                    toast.error("Cannot permanently delete dormers who have existing evaluation scores. Use 'Mark Evicted' instead.")
                } else {
                    toast.error("Failed to delete selected dormers")
                }
                return
            }
            toast.success(`Deleted ${selectedDormerIds.length} dormer${selectedDormerIds.length !== 1 ? "s" : ""}`)
            setBulkDeleteOpen(false)
            setRowSelection({})
            await fetchDormers()
        } finally {
            setIsBulkUpdating(false)
        }
    }

    const handleBulkRoomMove = async (e: React.FormEvent) => {
        e.preventDefault()
        if (selectedDormerIds.length === 0 || !bulkRoomValue.trim()) {
            toast.error("Please enter a target room number.")
            return
        }
        setIsBulkUpdating(true)
        try {
            const { error } = await supabase
                .from("dormers")
                .update({ room: bulkRoomValue.trim() })
                .in("id", selectedDormerIds)
            if (error) {
                console.error("Bulk room update error:", error)
                toast.error("Failed to reassign rooms")
                return
            }
            toast.success(`Moved ${selectedDormerIds.length} dormer(s) to Room ${bulkRoomValue.trim()}`)
            setBulkRoomOpen(false)
            setBulkRoomValue("")
            setRowSelection({})
            await fetchDormers()
        } finally {
            setIsBulkUpdating(false)
        }
    }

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
            if (statusFilter === "exempt" && status !== "exempt") return false
            if (statusFilter === "archived" && status !== "evicted" && status !== "inactive") return false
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
    const exemptCount = React.useMemo(
        () => dormersAll.filter((d) => getDormerStatus(d) === "exempt").length,
        [dormersAll]
    )
    const archivedCount = dormersAll.length - activeCount - exemptCount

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
                    {exemptCount > 0 ? ` · ${exemptCount} exempt evaluator${exemptCount !== 1 ? "s" : ""}` : ""}
                    {archivedCount > 0 ? ` · ${archivedCount} archived` : ""}
                </p>
            </div>
            <div className="flex flex-row justify-between gap-2">
                <Input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search dormers..." className="max-w-sm" />
                <div className="flex flex-wrap items-center gap-2">
                    <Select
                        value={statusFilter}
                        onValueChange={(v) => setStatusFilter(v as "active" | "exempt" | "archived" | "all")}
                    >
                        <SelectTrigger className="w-[175px]">
                            <SelectValue placeholder="Status" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="active">Active Residents</SelectItem>
                            <SelectItem value="exempt">Exempt (Evaluators)</SelectItem>
                            <SelectItem value="archived">Evicted / Former</SelectItem>
                            <SelectItem value="all">All People</SelectItem>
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
            {selectedDormerIds.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-2.5 shadow-2xs">
                    <span className="text-sm font-medium">
                        {selectedDormerIds.length} dormer{selectedDormerIds.length !== 1 ? "s" : ""} selected
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={isBulkUpdating}
                            onClick={() => setBulkRoomOpen(true)}
                        >
                            <DoorOpen className="h-3.5 w-3.5 mr-1.5" />
                            Move Room
                        </Button>
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={isBulkUpdating}
                            onClick={() => handleBulkStatus("exempt")}
                        >
                            <ShieldCheck className="h-3.5 w-3.5 mr-1.5 text-sky-600" />
                            Mark Exempt
                        </Button>
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={isBulkUpdating}
                            onClick={() => handleBulkStatus("evicted")}
                        >
                            <UserMinus className="h-3.5 w-3.5 mr-1.5 text-amber-600" />
                            Mark Evicted
                        </Button>
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={isBulkUpdating}
                            onClick={() => handleBulkStatus("active")}
                        >
                            <UserCheck className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                            Restore Active
                        </Button>
                        <Button
                            size="sm"
                            variant="destructive"
                            disabled={isBulkUpdating}
                            onClick={() => setBulkDeleteOpen(true)}
                        >
                            <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                            Delete
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            disabled={isBulkUpdating}
                            onClick={() => setRowSelection({})}
                        >
                            <X className="h-3.5 w-3.5 mr-1" />
                            Clear
                        </Button>
                    </div>
                </div>
            )}

            <div className="w-full">
                <div className="flex items-center justify-between mb-2">
                    <div className="text-sm text-muted-foreground">{finalDormers.length} dormers</div>
                    <div>
                        <Button onClick={fetchDormers} variant="ghost" className="text-sm">
                            Refresh
                        </Button>
                    </div>
                </div>
                <DataTable
                    columns={columns}
                    data={finalDormers}
                    rowSelection={rowSelection}
                    onRowSelectionChange={setRowSelection}
                    getRowId={(row) => row.id}
                />
            </div>

            <Dialog open={bulkRoomOpen} onOpenChange={setBulkRoomOpen}>
                <DialogContent className="sm:max-w-[380px]">
                    <form onSubmit={handleBulkRoomMove}>
                        <DialogHeader>
                            <DialogTitle>Move Selected Dormers</DialogTitle>
                            <DialogDescription>
                                Reassign {selectedDormerIds.length} selected dormer{selectedDormerIds.length !== 1 ? "s" : ""} to a new room.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="py-4 space-y-2">
                            <Label htmlFor="bulk-room-input">New Room Number</Label>
                            <Input
                                id="bulk-room-input"
                                placeholder="e.g., 204"
                                value={bulkRoomValue}
                                onChange={(e) => setBulkRoomValue(e.target.value)}
                            />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setBulkRoomOpen(false)} disabled={isBulkUpdating}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={isBulkUpdating}>
                                {isBulkUpdating ? "Moving..." : "Move Room"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete {selectedDormerIds.length} selected dormer{selectedDormerIds.length !== 1 ? "s" : ""}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone and permanently removes the selected dormer{selectedDormerIds.length !== 1 ? "s" : ""} from the database. If you want to keep their historical evaluation scores, use <b>Mark Evicted</b> instead.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isBulkUpdating}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={isBulkUpdating}
                            onClick={(e) => {
                                e.preventDefault()
                                handleBulkDelete()
                            }}
                            className="bg-destructive text-white hover:bg-destructive/90"
                        >
                            {isBulkUpdating ? "Deleting..." : "Delete Permanently"}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}