# Neobound UI Design System & Page Template Guide

> **Purpose**: This document defines every design pattern, component convention, and CSS class used across the modernized Neobound dashboard. Use it as the single source of truth when building or refactoring any page.

---

## Table of Contents

1. [Core Principles](#1-core-principles)
2. [Required Imports & Setup](#2-required-imports--setup)
3. [Color System](#3-color-system)
4. [Page Layout](#4-page-layout)
5. [Page Header](#5-page-header)
6. [Skeleton Loading States](#6-skeleton-loading-states)
7. [Section Cards](#7-section-cards)
8. [Stat Cards](#8-stat-cards)
9. [Tables](#9-tables)
10. [Filter Tabs](#10-filter-tabs)
11. [Buttons & Actions](#11-buttons--actions)
12. [Empty States](#12-empty-states)
13. [Forms](#13-forms)
14. [Dialogs & Modals](#14-dialogs--modals)
15. [Badges](#15-badges)
16. [Animations](#16-animations)
17. [Provider / Grid Cards](#17-provider--grid-cards)
18. [Toggle Rows](#18-toggle-rows)
19. [Info Panels](#19-info-panels)
20. [Do NOT Use (Banned Patterns)](#20-do-not-use-banned-patterns)
21. [Full Page Template](#21-full-page-template)

---

## 1. Core Principles

| Principle | Rule |
|---|---|
| **No hardcoded colors** | Never use `gray-*`, `slate-*`, `zinc-*`, `stone-*`. Always use semantic tokens. |
| **No ShadCN `<Card>`** | Replace with plain `<div>` using `rounded-xl border border-border bg-card`. |
| **Compact density** | Prefer `text-sm`, `text-xs`, `text-[11px]`, `text-[10px]`. Avoid `text-lg` or `text-xl` except for the **page title**. |
| **Primary color via branding** | Always read from `useBranding()` context. Apply via inline `style`, never hardcode a hex. |
| **Animate on mount** | Every visible section gets `animate-fadeInUp` with staggered `animationDelay`. |

---

## 2. Required Imports & Setup

Every page must include these imports and setup lines at the top:

```jsx
"use client"

import { useBranding } from "@/contexts/BrandingContext"
import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
// ... other imports as needed

export default function MyPage() {
  const { branding } = useBranding()
  const primary = branding?.primaryColor || "#2e98a4"
  // ...
}
```

---

## 3. Color System

### Semantic Tokens (use these instead of raw colors)

| Purpose | ✅ Use | ❌ Never Use |
|---|---|---|
| Primary text | `text-foreground` | `text-gray-900`, `text-slate-900`, `text-black` |
| Secondary text | `text-muted-foreground` | `text-gray-500`, `text-slate-500`, `text-gray-400` |
| Card background | `bg-card` | `bg-white`, `bg-gray-50` |
| Muted background | `bg-muted/30` or `bg-muted/50` | `bg-gray-100`, `bg-slate-50` |
| Borders | `border-border` or `border-border/50` | `border-gray-200`, `border-slate-200` |
| Destructive | `text-destructive` | `text-red-600` |

### Dynamic Primary Color

The branding primary color is read from context and applied via **inline styles**:

```jsx
// Tinted background for icons (15% opacity)
style={{ backgroundColor: `${primary}15` }}

// Icon color
style={{ color: primary }}

// Hover background (very subtle, ~5% opacity)
onMouseEnter={e => e.currentTarget.style.backgroundColor = `${primary}0d`}
onMouseLeave={e => e.currentTarget.style.backgroundColor = "transparent"}
```

---

## 4. Page Layout

Every page uses:

```jsx
<div className="p-6 space-y-5 max-w-7xl mx-auto">
  {/* Header */}
  {/* Content sections */}
</div>
```

| Property | Value |
|---|---|
| Padding | `p-6` |
| Vertical spacing | `space-y-5` (or `space-y-6` on dashboard-type pages) |
| Max width | `max-w-7xl mx-auto` (use `max-w-5xl` for settings pages, `max-w-4xl` for branding) |

---

## 5. Page Header

Every page has a consistent header with a **tinted icon box** + **title/subtitle** + optional **action buttons**:

```jsx
{/* Header */}
<div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
  <div className="flex items-center gap-3">
    {/* Tinted icon box */}
    <div
      className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0"
      style={{ backgroundColor: `${primary}15` }}
    >
      <Settings className="h-4 w-4" style={{ color: primary }} />
    </div>
    {/* Title + subtitle */}
    <div>
      <h1 className="text-xl font-bold tracking-tight text-foreground">Page Title</h1>
      <p className="text-sm text-muted-foreground">Short description · 5 total items</p>
    </div>
  </div>
  {/* Action buttons (optional) */}
  <div className="flex items-center gap-2 shrink-0">
    <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
      <RefreshCw className="h-3.5 w-3.5" /> Reset
    </Button>
    <Button size="sm" className="gap-1.5">
      <Plus className="h-3.5 w-3.5" /> Create Item
    </Button>
  </div>
</div>
```

### Header Rules
- Title: `text-xl font-bold tracking-tight text-foreground`
- Subtitle: `text-sm text-muted-foreground`
- Icon box: `h-9 w-9 rounded-lg` with `${primary}15` background
- Icon: `h-4 w-4` with `color: primary`
- Buttons: always `size="sm"` with `gap-1.5` and icon at `h-3.5 w-3.5`
- On simple pages without a tinted icon, use just `<div className="space-y-0.5">` for title + subtitle

---

## 6. Skeleton Loading States

Every page must have a dedicated skeleton component:

```jsx
function MySkeleton() {
  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">
      <div className="flex justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-9 w-32" />
      </div>
      <Skeleton className="h-10 w-64 rounded-lg" />
      <Skeleton className="h-80 rounded-xl" />
    </div>
  )
}

// Usage
if (isLoading) return <MySkeleton />
```

Or a simple centered spinner for secondary loads:

```jsx
<div className="p-6 flex items-center justify-center min-h-64">
  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
</div>
```

---

## 7. Section Cards

**Never use `<Card>`, `<CardHeader>`, `<CardContent>` from ShadCN.** Instead, use this pattern:

```jsx
<div
  className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp"
  style={{ animationDelay: "100ms" }}
>
  {/* Section header */}
  <div className="px-5 py-4 border-b border-border/50">
    <div className="flex items-center gap-2">
      <Phone className="h-4 w-4" style={{ color: primary }} />
      <p className="text-sm font-semibold text-foreground">Section Title</p>
    </div>
    <p className="text-xs text-muted-foreground mt-0.5">Section description here.</p>
  </div>
  {/* Section body */}
  <div className="p-5">
    {/* content */}
  </div>
</div>
```

### Section Card Rules
- Container: `rounded-xl border border-border bg-card overflow-hidden`
- Header: `px-5 py-4 border-b border-border/50`
- Header title: `text-sm font-semibold text-foreground`
- Header subtitle: `text-xs text-muted-foreground mt-0.5`
- Body: `p-5` (or `px-5` if rows have their own vertical padding)
- Animate: `animate-fadeInUp` with staggered `animationDelay`

### Section Card with Header Actions

```jsx
<div className="px-5 py-4 border-b border-border/50 flex items-center justify-between">
  <div>
    <p className="text-sm font-semibold text-foreground">Section Title</p>
    <p className="text-xs text-muted-foreground mt-0.5">Description</p>
  </div>
  <Button variant="outline" size="sm" className="gap-1.5">
    <Upload className="h-3.5 w-3.5" /> Import
  </Button>
</div>
```

---

## 8. Stat Cards

Used on dashboard pages for key metrics:

```jsx
<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
  {stats.map((s, i) => (
    <div
      key={s.label}
      className="rounded-xl border border-border bg-card p-5 animate-fadeInUp"
      style={{ animationDelay: `${i * 50}ms` }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            {s.label}
          </p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-foreground">{s.value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{s.sub}</p>
        </div>
        <div
          className="shrink-0 h-9 w-9 rounded-lg flex items-center justify-center"
          style={{ backgroundColor: `${primary}15` }}
        >
          <s.icon className="h-4 w-4" style={{ color: primary }} />
        </div>
      </div>
    </div>
  ))}
</div>
```

---

## 9. Tables

Tables sit **inside section cards** (no separate Card wrapper):

```jsx
<div className="rounded-xl border border-border bg-card overflow-hidden">
  {/* Section header */}
  <div className="px-5 py-3 border-b border-border/50 flex items-center justify-between">
    <p className="text-sm font-semibold text-foreground">Items List</p>
    <span className="text-xs text-muted-foreground">12 items</span>
  </div>

  <Table>
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        <TableHead className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
          Name
        </TableHead>
        {/* ... more heads */}
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow className="hover:bg-muted/30 transition-colors border-b border-border/30">
        <TableCell className="text-sm font-medium text-foreground">Item Name</TableCell>
        <TableCell className="text-sm text-muted-foreground">Detail</TableCell>
        <TableCell className="text-xs font-mono text-muted-foreground">ID123</TableCell>
        <TableCell className="text-right">
          <div className="flex justify-end gap-0.5">
            <Button variant="ghost" size="icon" className="h-7 w-7">
              <Edit className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          </div>
        </TableCell>
      </TableRow>
    </TableBody>
  </Table>
</div>
```

### Table Rules
- Table header row: `hover:bg-transparent`
- Table head: `text-[11px] font-semibold text-muted-foreground uppercase tracking-wider`
- Table data rows: `hover:bg-muted/30 transition-colors border-b border-border/30`
- Table cell text: `text-sm font-medium text-foreground` or `text-sm text-muted-foreground`
- Mono text (IDs, codes): `text-xs font-mono text-muted-foreground`
- Action buttons: `variant="ghost" size="icon" className="h-7 w-7"` with icon at `h-3.5 w-3.5`

---

## 10. Filter Tabs

For page-level category/type filtering:

```jsx
<div
  className="flex items-center gap-1 bg-muted/50 rounded-lg p-1 w-fit animate-fadeInUp"
  style={{ animationDelay: "50ms" }}
>
  {filters.map(f => (
    <button
      key={f.value}
      onClick={() => setActive(f.value)}
      className={cn(
        "px-3.5 py-1.5 text-xs font-medium rounded-md transition-all",
        active === f.value
          ? "bg-card text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground"
      )}
    >
      {f.label}
    </button>
  ))}
</div>
```

---

## 11. Buttons & Actions

| Type | Pattern |
|---|---|
| **Primary** | `<Button size="sm" className="gap-1.5"><Plus className="h-3.5 w-3.5" /> Label</Button>` |
| **Secondary** | `<Button variant="outline" size="sm" className="gap-1.5">Label</Button>` |
| **Ghost/Reset** | `<Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">Reset</Button>` |
| **Destructive** | `<Button variant="outline" size="sm" className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">Delete</Button>` |
| **Table action icon** | `<Button variant="ghost" size="icon" className="h-7 w-7"><Edit className="h-3.5 w-3.5 text-muted-foreground" /></Button>` |

### Standard Icon Sizes
- In buttons: `h-3.5 w-3.5`
- In header icon box: `h-4 w-4`
- In empty states: `h-8 w-8`
- In section headers (inline): `h-4 w-4`

---

## 12. Empty States

When a section/table has no data:

```jsx
<div className="text-center py-14">
  <FolderOpen className="h-8 w-8 mx-auto mb-2 text-muted-foreground/30" />
  <p className="text-sm font-medium text-foreground mb-1">No items found</p>
  <p className="text-xs text-muted-foreground mb-3">Create your first item to get started.</p>
  <Button size="sm" className="gap-1.5">
    <Plus className="h-3.5 w-3.5" /> Create Item
  </Button>
</div>
```

---

## 13. Forms

### Form Field Layout

```jsx
<div className="space-y-1.5">
  <Label className="text-xs font-medium text-foreground">Field Label</Label>
  <Input className="h-9" placeholder="Enter value..." />
</div>
```

### Two-Column Form Grid

```jsx
<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
  {/* field 1 */}
  {/* field 2 */}
</div>
```

### Toggle / Switch Rows

```jsx
<div className="flex items-center justify-between rounded-lg border border-border/50 p-3.5 hover:bg-muted/20 transition-colors">
  <div>
    <p className="text-sm font-medium text-foreground">Toggle Name</p>
    <p className="text-[11px] text-muted-foreground">Description of this toggle</p>
  </div>
  <Switch checked={value} onCheckedChange={onChange} />
</div>
```

### Yes/No Button Group

```jsx
<div className="flex items-center gap-2 pt-1">
  <Button type="button" size="sm" variant={val === "false" ? "destructive" : "outline"} className="h-8 px-4">No</Button>
  <Button type="button" size="sm" variant={val === "true" ? "default" : "outline"} className="h-8 px-4">Yes</Button>
</div>
```

---

## 14. Dialogs & Modals

Always include `<DialogTitle>` (or `<AlertDialogTitle>`) for accessibility:

```jsx
<Dialog open={open} onOpenChange={setOpen}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Dialog Title</DialogTitle>
      <DialogDescription>Short explanation of what this dialog does.</DialogDescription>
    </DialogHeader>
    <div className="space-y-3 py-2">
      {/* form fields */}
    </div>
    <DialogFooter>
      <Button variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
      <Button size="sm">Confirm</Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

### Info Box Inside Dialog

```jsx
<div className="rounded-lg bg-muted/30 border border-border/50 p-3 space-y-1">
  <p className="text-xs text-muted-foreground">
    Label: <strong className="text-foreground">Value</strong>
  </p>
</div>
```

---

## 15. Badges

| Variant | Usage |
|---|---|
| `<Badge variant="success">Active</Badge>` | Active/connected/enabled status |
| `<Badge variant="destructive">DND</Badge>` | Error/blocked/destructive status |
| `<Badge variant="outline">Role Name</Badge>` | Neutral metadata (roles, types) |
| `<Badge variant="outline" className="border-blue-200 text-blue-600 bg-blue-50">Inbound</Badge>` | Type tags with color |
| Custom primary badge | `<Badge variant="outline" style={{ borderColor: \`${primary}40\`, color: primary }}>Available</Badge>` |

---

## 16. Animations

All visible sections use `animate-fadeInUp` with staggered delays:

```jsx
// Header: no delay
<div className="animate-fadeInUp">

// Search / tabs: 50ms
<div className="animate-fadeInUp" style={{ animationDelay: "50ms" }}>

// First section: 100ms
<div className="... animate-fadeInUp" style={{ animationDelay: "100ms" }}>

// Second section: 150ms
<div className="... animate-fadeInUp" style={{ animationDelay: "150ms" }}>

// Third section: 200ms
// etc.
```

For stat card grids, stagger per card: `${i * 50}ms`

---

## 17. Provider / Grid Cards

For integration cards, lead source cards, etc:

```jsx
<div className={cn(
  "rounded-xl border border-border bg-card p-4 flex flex-col transition-all duration-200",
  available ? "cursor-pointer hover:shadow-sm hover:border-border/80" : "opacity-60 cursor-default"
)}>
  {/* Top: icon + status badge */}
  <div className="flex items-start justify-between mb-3">
    <ProviderIcon />
    <Badge variant="outline" className="text-[10px]" style={{ borderColor: `${primary}40`, color: primary }}>
      Available
    </Badge>
  </div>
  {/* Title */}
  <h3 className="text-sm font-semibold text-foreground mb-0.5">{name}</h3>
  {/* Description */}
  <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2 mb-3 min-h-[2rem]">{desc}</p>
  {/* Bottom action button */}
  <div className="mt-auto">
    <button className="w-full h-8 text-xs font-medium rounded-lg border-2 transition-colors"
      style={{ borderColor: primary, color: primary }}>
      Connect
    </button>
  </div>
</div>
```

---

## 18. Toggle Rows

For metric visibility toggles:

```jsx
<button
  onClick={() => toggle(key)}
  className="flex items-center justify-between w-full py-2 px-1 rounded-md hover:bg-muted/30 transition-colors"
>
  <span className="text-sm text-foreground">{label}</span>
  {isOn ? (
    <>
      <span className="text-[11px] font-medium mr-1.5" style={{ color: primary }}>Visible</span>
      <CheckCircle2 className="h-4 w-4" style={{ color: primary }} />
    </>
  ) : (
    <>
      <span className="text-[11px] font-medium text-muted-foreground mr-1.5">Hidden</span>
      <XCircle className="h-4 w-4 text-muted-foreground/40" />
    </>
  )}
</button>
```

---

## 19. Info Panels

Informational blocks (like retry cycle info):

```jsx
<div className="rounded-lg bg-muted/30 p-3.5 border border-border/40">
  <p className="text-xs font-semibold text-foreground mb-1.5">Info Title:</p>
  <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-muted-foreground">
    <span>• Item one</span>
    <span>• Item two</span>
  </div>
</div>
```

---

## 20. Do NOT Use (Banned Patterns)

| ❌ Banned | ✅ Replace With |
|---|---|
| `text-gray-*`, `text-slate-*`, `bg-gray-*`, `bg-slate-*` | Semantic tokens (`text-foreground`, `bg-card`, `bg-muted/30`, etc.) |
| `border-gray-*`, `border-slate-*` | `border-border` or `border-border/50` |
| `dark:text-*`, `dark:bg-*` | Not needed — semantic tokens handle dark mode automatically |
| `<Card>`, `<CardHeader>`, `<CardContent>`, `<CardTitle>`, `<CardDescription>` | Plain `<div>` with `rounded-xl border border-border bg-card` |
| `text-2xl` for page titles | `text-xl font-bold tracking-tight` |
| `border-2` (thick borders) | `border` (1px default) |
| `shadow-soft`, `shadow-md` on sections | No shadow on section cards (shadow only on stat cards / hover states) |
| Hardcoded hex colors (`#2e98a4`, `bg-blue-500`) | `style={{ color: primary }}` or semantic tokens |
| `animate-fadeIn` | `animate-fadeInUp` |

---

## 21. Full Page Template

Copy this as a starting point for any new page:

```jsx
"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"
import { Settings, Plus } from "lucide-react"
import { useBranding } from "@/contexts/BrandingContext"
import { cn } from "@/lib/utils"

function PageSkeleton() {
  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">
      <div className="flex justify-between">
        <div className="space-y-2"><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-80" /></div>
        <Skeleton className="h-9 w-32" />
      </div>
      <Skeleton className="h-64 rounded-xl" />
    </div>
  )
}

export default function MyPage() {
  const { branding } = useBranding()
  const primary = branding?.primaryColor || "#2e98a4"
  const [isLoading] = useState(false)

  if (isLoading) return <PageSkeleton />

  return (
    <div className="p-6 space-y-5 max-w-7xl mx-auto">

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeInUp">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${primary}15` }}>
            <Settings className="h-4 w-4" style={{ color: primary }} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Page Title</h1>
            <p className="text-sm text-muted-foreground">Page description goes here.</p>
          </div>
        </div>
        <Button size="sm" className="gap-1.5">
          <Plus className="h-3.5 w-3.5" /> Action
        </Button>
      </div>

      {/* Section 1 */}
      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp"
        style={{ animationDelay: "50ms" }}>
        <div className="px-5 py-4 border-b border-border/50">
          <p className="text-sm font-semibold text-foreground">Section Title</p>
          <p className="text-xs text-muted-foreground mt-0.5">Section description.</p>
        </div>
        <div className="p-5">
          {/* Section content here */}
        </div>
      </div>

      {/* Section 2 */}
      <div className="rounded-xl border border-border bg-card overflow-hidden animate-fadeInUp"
        style={{ animationDelay: "100ms" }}>
        <div className="px-5 py-4 border-b border-border/50">
          <p className="text-sm font-semibold text-foreground">Another Section</p>
        </div>
        <div className="p-5">
          {/* More content */}
        </div>
      </div>

    </div>
  )
}
```

---

## Reference Pages (already modernized)

These pages are already built using this design system and can be used as reference implementations:

| Page | Path | Patterns Demonstrated |
|---|---|---|
| Super Admin Dashboard | `src/app/super-admin/dashboard/page.jsx` | Stat cards, list rows, quick actions, system overview |
| Agencies | `src/app/super-admin/agencies/page.jsx` | Search, table, dialogs, badges |
| Default Schemas | `src/app/super-admin/default-schemas/page.jsx` | Custom tab buttons, tabbed content |
| Platform Branding | `src/app/super-admin/platform-branding/page.jsx` | Color pickers, palette grid, live preview, form fields |
| Configurations | `src/app/dashboard/configurations/page.jsx` | Forms, select dropdowns, toggles, DND table, time pickers |
| Dashboard Settings | `src/app/dashboard/settings/page.jsx` | Toggle rows, custom labels, category picker |
| Users | `src/app/dashboard/users/page.jsx` | Table with actions, allocate credits dialog |
| Voice Agents | `src/app/dashboard/voice-agents/page.jsx` | Checkbox selection, sort, edit/config dialogs |
| Lead Sources | `src/app/dashboard/lead-sources/page.jsx` | Provider grid cards, filter tabs, status badges |
| Integrations | `src/app/dashboard/integrations/page.jsx` | Provider cards, templates list, stats, detail view |
