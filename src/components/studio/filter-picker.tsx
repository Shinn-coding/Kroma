"use client";

import { Check } from "lucide-react";
import { FILTERS, type FilterId } from "@/lib/filters";

interface FilterPickerProps {
  value: FilterId;
  onChange: (filter: FilterId) => void;
  disabled?: boolean;
}

export function FilterPicker({ value, onChange, disabled = false }: FilterPickerProps) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-neutral-900">Filter instan</p>
        <span className="text-xs text-neutral-500">Hanya mengenai foto di slot, bukan bingkai</span>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-7" role="group" aria-label="Pilih filter foto">
        {FILTERS.map((filter) => {
          const active = filter.id === value;
          return (
            <button
              key={filter.id}
              type="button"
              onClick={() => onChange(filter.id)}
              disabled={disabled}
              aria-pressed={active}
              title={filter.hint}
              className={`group flex flex-col items-center gap-1.5 rounded-base border px-1.5 py-2 text-center transition disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400"
              }`}
            >
              <span
                className="relative grid size-8 place-items-center overflow-hidden rounded-full border border-black/10"
                style={{
                  background:
                    filter.id === "mono"
                      ? "linear-gradient(135deg,#f5f5f5 0 50%,#6b6b70 50% 100%)"
                      : filter.id === "sinematik"
                        ? "linear-gradient(135deg,#e9a56b 0 50%,#2d5f66 50% 100%)"
                        : filter.swatch,
                }}
              >
                {active && <Check size={14} aria-hidden="true" />}
              </span>
              <span className="text-[11px] font-medium leading-tight">{filter.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
