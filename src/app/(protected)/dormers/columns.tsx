"use client"

import { ColumnDef, Row } from "@tanstack/react-table"
import { Dormer } from "@/types"
import { Button } from "@/components/ui/button"
import { ArrowUpDown, MoreHorizontal, Edit, Delete, UserMinus, UserCheck, ShieldCheck } from "lucide-react"
import React from "react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel} from "@/components/ui/dropdown-menu"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { DormerEditInfo } from "./components/dormer-edit-info"
import { DormerDelete } from "./components/dormer-delete"
import { getDormerStatus, updateDormerStatus } from "@/lib/dormer-status"
import { toast } from "sonner"

const ActionsCell: React.FC<{ dormer: Dormer }> = ({ dormer }) => {
  const [openEdit, setOpenEdit] = React.useState(false)
  const [openDelete, setOpenDelete] = React.useState(false)
  const status = getDormerStatus(dormer)

  const handleStatusToggle = async (nextStatus: "active" | "exempt" | "evicted") => {
    const label = nextStatus === "exempt" ? "exempt (evaluator only)" : nextStatus
    const { savedToDb, missingColumn } = await updateDormerStatus([dormer.id], nextStatus)
    if (savedToDb) {
      toast.success(`${dormer.first_name} marked as ${label}`)
    } else if (missingColumn) {
      toast.success(`${dormer.first_name} marked as ${label} (saved locally — add status column in Supabase to persist across devices)`)
    } else {
      toast.error("Failed to update dormer status")
      return
    }
    window.dispatchEvent(new Event("dormers-status-updated"))
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 p-0">
            <span className="sr-only">Open menu</span>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Actions</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setOpenEdit(true)}>
            <Edit className="ml-2 h-4 w-4 text-primary" />
            Edit
          </DropdownMenuItem>
          {status !== "active" && (
            <DropdownMenuItem onSelect={() => handleStatusToggle("active")}>
              <UserCheck className="ml-2 h-4 w-4 text-emerald-600" />
              Set as Active Resident
            </DropdownMenuItem>
          )}
          {status !== "exempt" && (
            <DropdownMenuItem onSelect={() => handleStatusToggle("exempt")}>
              <ShieldCheck className="ml-2 h-4 w-4 text-sky-600" />
              Mark as Exempt (Evaluator Only)
            </DropdownMenuItem>
          )}
          {status !== "evicted" && (
            <DropdownMenuItem onSelect={() => handleStatusToggle("evicted")}>
              <UserMinus className="ml-2 h-4 w-4 text-amber-600" />
              Mark as Evicted
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setOpenDelete(true)}>
            <Delete className="ml-2 h-4 w-4 text-red-500" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DormerEditInfo dormer={dormer} open={openEdit} onOpenChange={setOpenEdit} onSuccess={() => setOpenEdit(false)} />
      <DormerDelete dormer={dormer} open={openDelete} onOpenChange={setOpenDelete} onSuccess={() => setOpenDelete(false)} />
    </>
  )
}

export const columns: ColumnDef<Dormer>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() && "indeterminate")
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    accessorKey: "first_name",
    header: ({ column }) => {
      return (
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        >
          First Name
          <ArrowUpDown className="ml-2 h-4 w-4" />
        </Button>
      )
    },
    cell: ({ row }: { row: Row<Dormer> }) => {
      const d = row.original
      const initials = `${d.first_name?.[0] ?? ""}${d.last_name?.[0] ?? ""}`.toUpperCase()
      return (
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-[11px] font-semibold">
            {initials || "?"}
          </div>
          <span className="font-medium">{d.first_name}</span>
        </div>
      )
    },
  },
  {
    accessorKey: "last_name",
    header: ({ column }) => {
      return (
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        >
          Last Name
          <ArrowUpDown className="ml-2 h-4 w-4" />
        </Button>
      )
    }
  },
  {
    accessorKey: "email",
    header: ({ column }) => {
      return (
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        >
          Email
          <ArrowUpDown className="ml-2 h-4 w-4" />
        </Button>
      )
    },
    cell: ({ row }: { row: Row<Dormer> }) => {
      return <div className="max-w-[200px] truncate">{row.getValue("email")}</div>
    },
  },
  {
    accessorKey: "room",
    header: "Room",
    cell: ({ row }: { row: Row<Dormer> }) => {
      const room = row.original.room
      return room ? (
        <Badge variant="secondary" className="font-normal">
          Room {room}
        </Badge>
      ) : (
        <span className="text-muted-foreground text-xs">—</span>
      )
    },
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }: { row: Row<Dormer> }) => {
      const status = getDormerStatus(row.original)
      if (status === "exempt") {
        return (
          <Badge variant="outline" className="bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800">
            Exempt (Evaluator)
          </Badge>
        )
      }
      if (status === "evicted") {
        return <Badge variant="destructive">Evicted</Badge>
      }
      if (status === "inactive") {
        return <Badge variant="secondary">Inactive</Badge>
      }
      return (
        <Badge variant="outline" className="bg-emerald-500/15 text-emerald-700 border-emerald-200">
          Active
        </Badge>
      )
    },
  },
  {
    accessorKey: "actions",
    header: "Actions",
    cell: ({ row }: { row: Row<Dormer> }) => <ActionsCell dormer={row.original} />,
  }
]