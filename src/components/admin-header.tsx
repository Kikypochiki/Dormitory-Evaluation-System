"use client";

import { SidebarTrigger } from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/theme-toggle";

export function AdminHeader() {
  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center justify-between border-b bg-background/85 px-4 backdrop-blur-md">
      <SidebarTrigger className="-ml-1" />
      <ThemeToggle />
    </header>
  );
}
