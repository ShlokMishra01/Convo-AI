"use client"

import * as React from "react"
import { PHONE_COUNTRIES, PHONE_DIAL_TO_COUNTRY } from "@/components/ui/phone-countries"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ChevronsUpDown, Check } from "lucide-react"

/**
 * PhoneInput: Combines a searchable country dial-code dropdown with a phone number field.
 * Props:
 * - value: string phone number without dial code
 * - onChange: (next) => void
 * - dialCode: string like "+91"
 * - onDialCodeChange: (next) => void
 * - className
 */
export const PhoneInput = React.forwardRef(function PhoneInput(
  { value, onChange, dialCode, onDialCodeChange, className, placeholder = "Phone number" },
  ref
) {
  const [open, setOpen] = React.useState(false)
    const [search, setSearch] = React.useState("")
    const searchRef = React.useRef(null)
  // Auto-select country when user types or pastes a dial code at the start
  const handlePhoneChange = (e) => {
    const raw = e.target.value
    // Detect leading +digits sequence
    const match = raw.match(/^\s*(\+\d{1,4})\s*(.*)$/)
    if (match) {
      const maybeDial = match[1]
      // Find exact or longest matching dial in dataset
      let selected = PHONE_DIAL_TO_COUNTRY.get(maybeDial)
      if (!selected) {
        // try to find longest dial that is a prefix of maybeDial
        const candidates = PHONE_COUNTRIES
          .map((c) => c.dial)
          .filter((d) => maybeDial.startsWith(d))
          .sort((a, b) => b.length - a.length)
        if (candidates.length > 0) {
          selected = PHONE_DIAL_TO_COUNTRY.get(candidates[0])
        }
      }
      if (selected) {
        onDialCodeChange?.(selected.dial)
        onChange?.(match[2].replace(/\s+/g, ""))
        return
      }
    }
    onChange?.(raw)
  }

  const current = React.useMemo(() => {
    return PHONE_DIAL_TO_COUNTRY.get(dialCode) || PHONE_COUNTRIES.find((c) => c.dial === dialCode) || PHONE_COUNTRIES[0]
  }, [dialCode])

  return (
    <div className={cn("flex w-full gap-2", className)}>
      <Popover open={open} onOpenChange={setOpen} modal={true}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" role="combobox" aria-expanded={open} className="min-w-[110px] justify-between">
            <span className="flex items-center gap-2">
              <span className="text-lg leading-none">{current?.flag}</span>
              <span className="text-sm">{dialCode || current?.dial}</span>
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[320px] z-[999] p-0" align="start" side="bottom" alignOffset={-20}>
          <Command>
            {/* <CommandInput ref={searchRef} placeholder="Search country by name..." /> */}
            <CommandEmpty>No country found.</CommandEmpty>
            <CommandList>
              <CommandGroup>
                {PHONE_COUNTRIES.map((c) => {
                  const selected = c.dial === dialCode
                  return (
                    <CommandItem
                      key={c.iso2}
                      value={`${c.name} ${c.dial}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        onDialCodeChange?.(c.dial)
                        setOpen(false)
                      }}
                      onSelect={() => {
                        onDialCodeChange?.(c.dial)
                        setOpen(false)
                      }}
                      className="cursor-pointer"
                    >
                      <Check className={cn("mr-2 h-4 w-4", selected ? "opacity-100" : "opacity-0")} />
                      <span className="mr-2 text-lg leading-none">{c.flag}</span>
                      <span className="flex-1 truncate">{c.name}</span>
                      <span className="text-muted-foreground">{c.dial}</span>
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <Input
        ref={ref}
        value={value ?? ""}
        onChange={handlePhoneChange}
        placeholder={placeholder}
        inputMode="tel"
      />
    </div>
  )
})


