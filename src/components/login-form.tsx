"use client"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import React, { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { isSignupAllowed } from "@/lib/auth"
import { toast } from "sonner"

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();
  const signupAllowed = isSignupAllowed();
  const isUnauthorized = searchParams.get("error") === "unauthorized";

  useEffect(() => {
    if (isUnauthorized) {
      toast.error("Access denied. Administrator privileges are required.");
    }
  }, [isUnauthorized]);

  const [isResettingPassword, setIsResettingPassword] = useState(false);

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      toast.error("Please enter your email address first to reset your password.");
      return;
    }
    setIsResettingPassword(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) {
        toast.error("Failed to send reset email: " + error.message);
      } else {
        toast.success("Password reset link sent! Check your email inbox.");
      }
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (error) {
      toast.error("Login failed: " + error.message);
    } else {
      toast.success("Login successful!");
      const redirectedFrom = searchParams.get("redirectedFrom");
      const safeDestination =
        redirectedFrom &&
        redirectedFrom.startsWith("/") &&
        !redirectedFrom.startsWith("//")
          ? redirectedFrom
          : "/dashboard";
      setTimeout(() => router.push(safeDestination), 200);
    }
  }

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Welcome back</CardTitle>
          <CardDescription>
            Sign in with your email to continue
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  placeholder="m@example.com"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field>
                <div className="flex items-center">
                  <FieldLabel htmlFor="password">Password</FieldLabel>
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={isResettingPassword}
                    className="ml-auto text-sm underline-offset-4 hover:underline text-muted-foreground hover:text-foreground disabled:opacity-50"
                  >
                    {isResettingPassword ? "Sending..." : "Forgot your password?"}
                  </button>
                </div>
                <Input id="password" type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <Field>
                <Button
                  type="submit"
                  onClick={handleLogin}
                  className="bg-primary hover:bg-green-600  active:bg-green-700 text-white"
                >
                  Login
                </Button>
                {signupAllowed && (
                  <FieldDescription className="text-center">
                    Don&apos;t have an account? <Link href="/signup" className="underline underline-offset-4">Sign up</Link>
                  </FieldDescription>
                )}
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <FieldDescription className="px-6 text-center">
        Authorized dormitory administrators only.
      </FieldDescription>
    </div>
  )
}
