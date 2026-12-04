"use client"

import React from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Upload, FileSpreadsheet, Download, AlertCircle, CheckCircle2, Loader2 } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { toast } from "sonner"
import type { Dormer } from "@/types"
import {
  autoDetectMapping,
  getSampleDormersCsv,
  parseCsvText,
  splitFullName,
  type DormerColumnMapping,
  type ParsedCsv,
} from "@/lib/csv-dormers"

const UNMAPPED = "__unmapped__"
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface PreviewRow {
  rowNumber: number
  first_name: string
  last_name: string
  email: string
  room: string
  course_year: string
  status: "ready" | "duplicate_db" | "duplicate_csv" | "invalid"
  reason?: string
}

export function DormerCsvImport({
  existingDormers,
  onSuccess,
  trigger,
}: {
  existingDormers: Dormer[]
  onSuccess?: () => void
  trigger: React.ReactNode
}) {
  const supabase = React.useMemo(() => createClient(), [])
  const [open, setOpen] = React.useState(false)
  const [fileName, setFileName] = React.useState<string>("")
  const [parsed, setParsed] = React.useState<ParsedCsv | null>(null)
  const [mapping, setMapping] = React.useState<DormerColumnMapping>({
    nameMode: "separate",
    firstNameCol: "",
    lastNameCol: "",
    fullNameCol: "",
    emailCol: "",
    roomCol: "",
    courseYearCol: "",
  })
  const [isImporting, setIsImporting] = React.useState(false)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)

  const existingEmails = React.useMemo(
    () => new Set(existingDormers.map((d) => (d.email || "").trim().toLowerCase())),
    [existingDormers]
  )

  const resetState = () => {
    setFileName("")
    setParsed(null)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      const text = await file.text()
      const csv = parseCsvText(text)
      if (csv.headers.length === 0 || csv.rows.length === 0) {
        toast.error("The CSV file appears to be empty or has no data rows.")
        return
      }
      setFileName(file.name)
      setParsed(csv)
      setMapping(autoDetectMapping(csv.headers))
    } catch (error) {
      console.error("Failed to read CSV file:", error)
      toast.error("Failed to read CSV file.")
    }
  }

  const handleDownloadSample = () => {
    const blob = new Blob([getSampleDormersCsv()], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "dormers-sample.csv"
    link.click()
    URL.revokeObjectURL(url)
  }

  const previewRows = React.useMemo<PreviewRow[]>(() => {
    if (!parsed) return []

    const headerIndex = new Map<string, number>()
    parsed.headers.forEach((h, i) => headerIndex.set(h, i))

    const getCell = (row: string[], colName: string) => {
      if (!colName) return ""
      const idx = headerIndex.get(colName)
      if (idx === undefined || idx >= row.length) return ""
      return (row[idx] ?? "").trim()
    }

    const seenInCsv = new Set<string>()

    return parsed.rows.map((row, idx) => {
      let first_name = ""
      let last_name = ""

      if (mapping.nameMode === "full") {
        const split = splitFullName(getCell(row, mapping.fullNameCol))
        first_name = split.first_name
        last_name = split.last_name
      } else {
        first_name = getCell(row, mapping.firstNameCol)
        last_name = getCell(row, mapping.lastNameCol)
      }

      const email = getCell(row, mapping.emailCol)
      const room = getCell(row, mapping.roomCol)
      const course_year = getCell(row, mapping.courseYearCol)

      const normalizedEmail = email.toLowerCase()

      if (!first_name || !last_name || !email) {
        return {
          rowNumber: idx + 2,
          first_name,
          last_name,
          email,
          room,
          course_year,
          status: "invalid",
          reason: "Missing name or email",
        }
      }

      if (!EMAIL_REGEX.test(email)) {
        return {
          rowNumber: idx + 2,
          first_name,
          last_name,
          email,
          room,
          course_year,
          status: "invalid",
          reason: "Invalid email format",
        }
      }

      if (existingEmails.has(normalizedEmail)) {
        return {
          rowNumber: idx + 2,
          first_name,
          last_name,
          email,
          room,
          course_year,
          status: "duplicate_db",
          reason: "Already exists",
        }
      }

      if (seenInCsv.has(normalizedEmail)) {
        return {
          rowNumber: idx + 2,
          first_name,
          last_name,
          email,
          room,
          course_year,
          status: "duplicate_csv",
          reason: "Duplicate in CSV",
        }
      }

      seenInCsv.add(normalizedEmail)

      return {
        rowNumber: idx + 2,
        first_name,
        last_name,
        email,
        room,
        course_year,
        status: "ready",
      }
    })
  }, [parsed, mapping, existingEmails])

  const readyRows = React.useMemo(
    () => previewRows.filter((r) => r.status === "ready"),
    [previewRows]
  )
  const skippedCount = previewRows.length - readyRows.length

  const extraColumnsCount = React.useMemo(() => {
    if (!parsed) return 0
    const usedCols = new Set(
      [
        mapping.nameMode === "separate" ? mapping.firstNameCol : "",
        mapping.nameMode === "separate" ? mapping.lastNameCol : "",
        mapping.nameMode === "full" ? mapping.fullNameCol : "",
        mapping.emailCol,
        mapping.roomCol,
        mapping.courseYearCol,
      ].filter(Boolean)
    )
    return Math.max(0, parsed.headers.length - usedCols.size)
  }, [parsed, mapping])

  const handleImport = async () => {
    if (readyRows.length === 0) {
      toast.error("No valid dormers to import.")
      return
    }

    setIsImporting(true)
    try {
      const payload = readyRows.map((r) => ({
        first_name: r.first_name,
        last_name: r.last_name,
        email: r.email,
        room: r.room,
        course_year: r.course_year,
      }))

      const { error } = await supabase.from("dormers").insert(payload)
      if (error) {
        console.error("CSV import error:", error)
        toast.error("Failed to import dormers: " + error.message)
        return
      }

      toast.success(
        `Imported ${readyRows.length} dormer${readyRows.length !== 1 ? "s" : ""}` +
          (skippedCount > 0 ? ` (${skippedCount} skipped)` : "")
      )
      resetState()
      setOpen(false)
      onSuccess?.()
    } finally {
      setIsImporting(false)
    }
  }

  const renderColumnSelect = (
    label: string,
    value: string,
    onChange: (val: string) => void,
    required = false
  ) => (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      <Select
        value={value || UNMAPPED}
        onValueChange={(v) => onChange(v === UNMAPPED ? "" : v)}
      >
        <SelectTrigger className="h-9 text-xs">
          <SelectValue placeholder="Ignore / Not mapped" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={UNMAPPED}>— Ignore / Not mapped —</SelectItem>
          {(parsed?.headers ?? []).map((h) => (
            <SelectItem key={h} value={h}>
              {h}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) resetState()
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="!w-[92vw] !max-w-[860px] max-h-[88vh] flex flex-col p-0 gap-0 overflow-hidden">
        <div className="p-6 pb-4 border-b">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-primary flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5" />
              Import Dormers from CSV
            </DialogTitle>
            <DialogDescription>
              Upload a CSV file, map your columns (extra columns are ignored automatically), and preview before importing.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-2 border-dashed rounded-lg bg-muted/30">
            <div className="flex items-center gap-3">
              <Upload className="w-5 h-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">
                  {fileName ? fileName : "Choose a .csv file to upload"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Supports separate First/Last Name columns or a single Full Name column.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleDownloadSample}
              >
                <Download className="w-4 h-4 mr-1.5" />
                Sample CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                {fileName ? "Change File" : "Select CSV"}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
          </div>

          {parsed && (
            <>
              <div className="space-y-4 p-4 border rounded-lg bg-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">Column Mapping</span>
                    {extraColumnsCount > 0 && (
                      <Badge variant="secondary" className="text-xs">
                        {extraColumnsCount} extra column{extraColumnsCount !== 1 ? "s" : ""} ignored
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs text-muted-foreground">Name format:</Label>
                    <Select
                      value={mapping.nameMode}
                      onValueChange={(v) =>
                        setMapping((prev) => ({
                          ...prev,
                          nameMode: v as "separate" | "full",
                        }))
                      }
                    >
                      <SelectTrigger className="h-8 w-[190px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="separate">Separate First & Last Name</SelectItem>
                        <SelectItem value="full">Single Full Name column</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {mapping.nameMode === "separate" ? (
                    <>
                      {renderColumnSelect(
                        "First Name",
                        mapping.firstNameCol,
                        (v) => setMapping((p) => ({ ...p, firstNameCol: v })),
                        true
                      )}
                      {renderColumnSelect(
                        "Last Name",
                        mapping.lastNameCol,
                        (v) => setMapping((p) => ({ ...p, lastNameCol: v })),
                        true
                      )}
                    </>
                  ) : (
                    renderColumnSelect(
                      "Full Name (auto-splits)",
                      mapping.fullNameCol,
                      (v) => setMapping((p) => ({ ...p, fullNameCol: v })),
                      true
                    )
                  )}
                  {renderColumnSelect(
                    "Email",
                    mapping.emailCol,
                    (v) => setMapping((p) => ({ ...p, emailCol: v })),
                    true
                  )}
                  {renderColumnSelect(
                    "Room",
                    mapping.roomCol,
                    (v) => setMapping((p) => ({ ...p, roomCol: v }))
                  )}
                  {renderColumnSelect(
                    "Course & Year",
                    mapping.courseYearCol,
                    (v) => setMapping((p) => ({ ...p, courseYearCol: v }))
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    Preview ({previewRows.length} row{previewRows.length !== 1 ? "s" : ""})
                  </span>
                  <div className="flex items-center gap-2 text-xs">
                    <Badge variant="outline" className="bg-emerald-500/15 text-emerald-700 border-emerald-200 gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      {readyRows.length} Ready
                    </Badge>
                    {skippedCount > 0 && (
                      <Badge variant="outline" className="bg-amber-500/15 text-amber-700 border-amber-200 gap-1">
                        <AlertCircle className="w-3 h-3" />
                        {skippedCount} Skipped
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="border rounded-md overflow-hidden">
                  <ScrollArea className="h-[240px] w-full">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 border-b sticky top-0">
                        <tr className="text-left text-muted-foreground">
                          <th className="p-2 font-medium">#</th>
                          <th className="p-2 font-medium">First Name</th>
                          <th className="p-2 font-medium">Last Name</th>
                          <th className="p-2 font-medium">Email</th>
                          <th className="p-2 font-medium">Room</th>
                          <th className="p-2 font-medium">Course & Year</th>
                          <th className="p-2 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {previewRows.map((row) => (
                          <tr
                            key={row.rowNumber}
                            className={row.status !== "ready" ? "bg-muted/40 opacity-75" : ""}
                          >
                            <td className="p-2 text-muted-foreground">{row.rowNumber}</td>
                            <td className="p-2">{row.first_name || "—"}</td>
                            <td className="p-2">{row.last_name || "—"}</td>
                            <td className="p-2 max-w-[180px] truncate">{row.email || "—"}</td>
                            <td className="p-2">{row.room || "—"}</td>
                            <td className="p-2">{row.course_year || "—"}</td>
                            <td className="p-2">
                              {row.status === "ready" ? (
                                <Badge variant="outline" className="bg-emerald-500/15 text-emerald-700 border-emerald-200 text-[10px]">
                                  Ready
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="bg-amber-500/15 text-amber-700 border-amber-200 text-[10px]">
                                  {row.reason}
                                </Badge>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollArea>
                </div>
              </div>
            </>
          )}
        </div>

        <DialogFooter className="p-4 px-6 border-t bg-muted/20">
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isImporting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleImport}
            disabled={isImporting || readyRows.length === 0}
          >
            {isImporting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {isImporting
              ? "Importing..."
              : `Import ${readyRows.length} Dormer${readyRows.length !== 1 ? "s" : ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
