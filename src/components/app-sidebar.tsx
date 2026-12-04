"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Home, Users, FileText, BarChart } from "lucide-react"

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar"

import { NavUser } from "@/components/nav-user"
import useUser from "@/hooks/useUser"
import { ClipboardCheck } from "lucide-react"
import { User } from "@supabase/supabase-js"

// Menu items.
const items = [
  { title: "Dashboard", url: "/dashboard", icon: Home },
  { title: "Dormers", url: "/dormers", icon: Users },
  { title: "Evaluation", url: "/evaluation", icon: FileText },
  { title: "Results", url: "/results", icon: BarChart },
]

export function AppSidebar() {
  const user = useUser()
  const pathname = usePathname()

  const navUser = {
    name:
      (user as User)?.user_metadata?.full_name ?? user?.email?.split("@")[0] ?? "Guest",
    email: user?.email ?? "",
    avatar: (user as User)?.user_metadata?.avatar_url ?? "",
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarContent>
        <SidebarHeader className="py-3">
          <div className="flex items-center gap-2.5 px-1">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <ClipboardCheck className="h-4 w-4" />
            </div>
            <span className="min-w-0 text-xs font-semibold leading-snug text-sidebar-foreground group-data-[collapsible=icon]:hidden">
              Dormitory Evaluation System
            </span>
          </div>
        </SidebarHeader>

        <SidebarGroup>
          <SidebarGroupLabel>Application</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => {
                const isActive = pathname === item.url || pathname.startsWith(`${item.url}/`)
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild tooltip={item.title} isActive={isActive}>
                      <Link href={item.url}>
                        <item.icon className="text-primary" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <div className="flex-1" />

        <SidebarFooter>
          <NavUser user={navUser} />
        </SidebarFooter>
      </SidebarContent>
    </Sidebar>
  )
}