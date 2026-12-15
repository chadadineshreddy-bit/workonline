"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, FileText, FileEdit, Presentation, LayoutDashboard } from "lucide-react";

export function MobileBottomNav() {
  const pathname = usePathname();

  const tabs = [
    { name: "Home", href: "/", icon: Home },
    { name: "PDF Tools", href: "/tools?category=pdf", icon: FileText },
    { name: "Word", href: "/documents/editor", icon: FileEdit },
    { name: "Slides", href: "/documents/presentation", icon: Presentation },
    { name: "Workspace", href: "/workspace", icon: LayoutDashboard },
  ];

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0A0608]/98 border-t border-white/10 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_rgba(0,0,0,0.45)] print:hidden"
    >
      <div className="grid grid-cols-5 h-16 max-w-md mx-auto px-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive =
            tab.href === "/"
              ? pathname === "/"
              : tab.href === "/tools?category=pdf"
              ? pathname.startsWith("/tools")
              : pathname === tab.href || pathname.startsWith(tab.href + "/");

          return (
            <Link
              key={tab.name}
              href={tab.href}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl mx-0.5 my-1 transition-all active:scale-95 ${
                isActive
                  ? "text-[#FB7185] bg-red-500/10"
                  : "text-[#9E8E93] hover:text-white"
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? "text-[#FB7185]" : ""}`} />
              <span className="text-[10px] font-bold tracking-tight leading-none">
                {tab.name}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
