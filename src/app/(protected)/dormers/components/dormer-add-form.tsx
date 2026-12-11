import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldSeparator,
  FieldTitle,
} from "@/components/ui/field"
import React from "react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dormer } from "@/types"
import { createClient } from "@/lib/supabase/client"
import { updateDormerStatus } from "@/lib/dormer-status"
import { useForm } from "react-hook-form"
import { Input } from "@/components/ui/input"
import { toast } from "sonner"

export function DormerAddForm({ trigger, onSuccess }: { trigger: React.ReactNode, onSuccess?: () => void }) {
    const supabase = createClient()
    const [open, setOpen] = React.useState(false)
    const [roleType, setRoleType] = React.useState<"active" | "exempt">("active")

    const form = useForm<Omit<Dormer, "id">>({
        defaultValues: {
            first_name: "",
            last_name: "",
            email: "",
            room: "",
        }
    })

    const handleSubmit = async (data: Omit<Dormer, "id">) => {
        try {
            const payload = {
                first_name: data.first_name.trim(),
                last_name: data.last_name.trim(),
                email: data.email.trim(),
                room: data.room.trim() || (roleType === "exempt" ? "Staff" : ""),
            }
            if (!payload.room) {
                toast.error("Room is required for active dormers.")
                return
            }

            const { data: inserted, error } = await supabase.from("dormers").insert([payload]).select()
            if (error || !inserted || inserted.length === 0) {
                console.error("Error adding dormer:", error)
                toast.error("Failed to add dormer. Please try again.")
                return
            }

            if (roleType === "exempt") {
                await updateDormerStatus([inserted[0].id], "exempt")
            }

            toast.success(
                roleType === "exempt"
                    ? "Exempt evaluator added successfully!"
                    : "Dormer added successfully!"
            )
            form.reset()
            setRoleType("active")
            setOpen(false)
            onSuccess?.()
        } catch (error) {
            console.error("Unexpected error adding dormer:", error)
            toast.error("An unexpected error occurred.")
        }
    }
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                {trigger}
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Add Dormer</DialogTitle>   
                    <DialogDescription>
                        Fill in the form below to add a new dormer.
                    </DialogDescription>    
                </DialogHeader>
                <form onSubmit={form.handleSubmit(handleSubmit)} className="grid gap-4 py-4">
                    <Field>
                        <FieldLabel>
                            <FieldTitle>First Name</FieldTitle>
                            <FieldDescription>Enter the first name of the dormer.</FieldDescription>
                            <FieldError />
                        </FieldLabel>
                        <FieldContent>
                            <Input
                                type="text"
                                placeholder="Juan"
                                {...form.register("first_name", { required: true })}
                                className="w-full rounded-md border border-input bg-transparent px-3 py-2 placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                        </FieldContent>
                        <FieldError />
                        <FieldLabel>
                            <FieldTitle>Last Name</FieldTitle>
                            <FieldDescription>Enter the last name of the dormer.</FieldDescription>
                            <FieldError />
                        </FieldLabel>
                        <FieldContent>
                            <Input
                                type="text"
                                placeholder="Dela Cruz"
                                {...form.register("last_name", { required: true })}
                                className="w-full rounded-md border border-input bg-transparent px-3 py-2 placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                        </FieldContent>
                        <FieldError />
                        <FieldLabel>
                            <FieldTitle>Role / Evaluation Status</FieldTitle>
                            <FieldDescription>Choose whether this person is evaluated as a resident or only acts as an evaluator.</FieldDescription>
                        </FieldLabel>
                        <FieldContent>
                            <Select value={roleType} onValueChange={(v) => setRoleType(v as "active" | "exempt")}>
                                <SelectTrigger className="w-full">
                                    <SelectValue placeholder="Select role" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="active">Active Resident (Evaluated &amp; Can Evaluate)</SelectItem>
                                    <SelectItem value="exempt">Exempt — Evaluator Only (Adviser / SA / Officer)</SelectItem>
                                </SelectContent>
                            </Select>
                        </FieldContent>
                        <FieldLabel>
                            <FieldTitle>Room {roleType === "exempt" ? "(Optional)" : ""}</FieldTitle>
                            <FieldDescription>
                                {roleType === "exempt"
                                    ? "Enter room or office label (defaults to \"Staff\" if left blank)."
                                    : "Enter the room number of the dormer."}
                            </FieldDescription>
                            <FieldError />
                        </FieldLabel>
                        <FieldContent>
                            <Input
                                type="text"
                                placeholder={roleType === "exempt" ? "e.g., Staff / Office" : "101"}
                                {...form.register("room", { required: roleType === "active" })}
                                className="w-full rounded-md border border-input bg-transparent px-3 py-2 placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                        </FieldContent>
                        <FieldError />
                        <FieldLabel>
                            <FieldTitle>Email</FieldTitle>
                            <FieldDescription>Enter the email address of the dormer.</FieldDescription>
                            <FieldError />
                        </FieldLabel>
                        <FieldContent>
                            <Input
                                type="email"
                                placeholder="juan@example.com"
                                {...form.register("email", { required: true })}
                                className="w-full rounded-md border border-input bg-transparent px-3 py-2 placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                        </FieldContent>
                        <FieldError />
                        <FieldSeparator />
                        <Button type="submit" className="ml-auto">
                            {roleType === "exempt" ? "Add Exempt Evaluator" : "Add Dormer"}
                        </Button>
                    </Field>
                </form>
            </DialogContent>
        </Dialog>
    )
}