"use client";

import { ChevronDown, Info, TriangleAlert } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/*
 * Editor design system.
 *
 *  - A panel is a flat stack of sections separated by hairlines. No cards inside cards.
 *  - Type: section titles 13px semibold, labels 13px medium, values and hints 12px.
 *  - Controls are 32px tall; spacing follows a 4px grid (sections 20px, rows 16px).
 *  - Labels stay short. Anything longer than a phrase goes in an (i) tooltip.
 */

const FIELD =
  "h-8 rounded-md border border-input bg-background px-2.5 text-[0.8125rem] tabular-nums outline-none transition-[border-color,box-shadow] hover:border-[#c4c4ca] focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/15";

/** Wrapper every panel renders: sections separated by hairlines. */
export function PanelBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("divide-y divide-border pb-6 [&>:not(section)]:mx-5 [&>:not(section)]:my-4", className)}>{children}</div>;
}

/** A bordered group, for settings shown on a page rather than inside an editor panel. */
export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("space-y-4 rounded-xl border bg-card p-4", className)}>{children}</div>;
}

/** A small (i) that explains a setting on hover or focus. */
export function InfoTip({ text, className }: { text: string; className?: string }) {
  return (
    <Tooltip content={text}>
      <button
        type="button"
        aria-label={text}
        className={cn(
          "inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[#a1a1a8] outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand",
          className,
        )}
      >
        <Info className="size-3.5" strokeWidth={2} aria-hidden />
      </button>
    </Tooltip>
  );
}

/** A titled group of settings. `info` adds an explanation tooltip; `note` shows a short line under the title. */
export function PanelSection({
  title,
  info,
  note,
  description,
  action,
  children,
  className,
}: {
  title: string;
  info?: string;
  note?: React.ReactNode;
  /** Deprecated alias for `info`. */
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Ignored: sections are flat now. Kept so older call sites still compile. */
  card?: boolean;
  className?: string;
}) {
  const tip = info ?? description;
  return (
    <section className={cn("space-y-4 px-5 py-5", className)}>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-[0.8125rem] font-semibold tracking-[-0.005em]">
            {title}
            {tip && <InfoTip text={tip} />}
          </h3>
          {note && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Rarely used settings, folded away until asked for. */
export function Disclosure({
  title,
  description,
  children,
  defaultOpen = false,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted"
      >
        <span className="min-w-0">
          <span className="block text-[0.8125rem] font-semibold">{title}</span>
          {description && <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>}
        </span>
        <ChevronDown
          className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")}
          aria-hidden
        />
      </button>
      {open && (
        <div id={id} className="space-y-4 px-5 pt-1 pb-5">
          {children}
        </div>
      )}
    </section>
  );
}

/** A one-line note for context that changes how a panel should be read. */
export function Notice({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: "info" | "warning";
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <div
      className={cn(
        "flex gap-2.5 rounded-md px-3 py-2.5 text-xs leading-relaxed",
        tone === "warning" ? "bg-warning-soft text-[#6b4a00]" : "bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon className={cn("mt-px size-3.5 shrink-0", tone === "warning" ? "text-warning" : "text-[#8b8b94]")} aria-hidden />
      <p>
        {title && <span className="font-medium text-foreground">{title}. </span>}
        {children}
      </p>
    </div>
  );
}

/** A control's label with an optional (i) explanation. */
export function FieldLabel({ htmlFor, label, hint }: { htmlFor?: string; label: string; hint?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Label htmlFor={htmlFor} className="truncate text-[0.8125rem] font-medium text-[#3a3a40]">
        {label}
      </Label>
      {hint && <InfoTip text={hint} />}
    </div>
  );
}

/** On/off setting. `description` is a tooltip; `note` is a visible line under the label. */
export function ToggleRow({
  label,
  description,
  note,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  note?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-8 items-center justify-between gap-4">
      <div className="min-w-0">
        <FieldLabel htmlFor={id} label={label} hint={description} />
        {note && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{note}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

/** How a slider's number is shown and typed. */
export type SliderDisplay = "decimal" | "percent" | "degrees" | "integer";

interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  display?: SliderDisplay;
  /** Custom display text. Typed values are read back as plain numbers. */
  format?: (value: number) => string;
  hint?: string;
  disabled?: boolean;
}

function showValue(value: number, display: SliderDisplay): string {
  switch (display) {
    case "percent":
      return `${Math.round(value * 100)}%`;
    case "degrees":
      return `${Math.round(value)}°`;
    case "integer":
      return String(Math.round(value));
    default:
      return value.toFixed(2);
  }
}

/** Slider with an editable number beside the label: drag for feel, type for precision. */
export function SliderField({ label, value, min, max, step, onChange, display = "decimal", format, hint, disabled }: SliderFieldProps) {
  const id = useId();
  const shown = format ? format(value) : showValue(value, display);
  const fill = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft === null) return;
    const parsed = Number.parseFloat(draft.replace(/[^0-9.\-]/g, ""));
    if (Number.isFinite(parsed)) {
      const raw = !format && display === "percent" ? parsed / 100 : parsed;
      onChange(Math.min(max, Math.max(min, raw)));
    }
    setDraft(null);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <FieldLabel htmlFor={id} label={label} hint={hint} />
        <input
          aria-label={`${label} value`}
          value={draft ?? shown}
          disabled={disabled}
          inputMode="decimal"
          onFocus={(event) => {
            setDraft(shown.replace(/[^0-9.\-]/g, ""));
            requestAnimationFrame(() => event.target.select());
          }}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              setDraft(null);
              requestAnimationFrame(() => event.currentTarget?.blur());
            }
          }}
          className="h-7 w-16 shrink-0 rounded-md border border-transparent bg-muted px-2 text-right text-xs font-medium tabular-nums outline-none transition-colors hover:border-input focus:border-brand focus:bg-background focus:ring-3 focus:ring-brand/15 disabled:opacity-50"
        />
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="editor-range"
        style={{ "--fill": `${fill}%` } as CSSProperties}
      />
    </div>
  );
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Colour swatch + hex value. Only valid hex values reach `onChange`. */
export function ColorField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  // Free typing needs its own draft; it is committed only once it is a valid colour.
  const [draft, setDraft] = useState<{ source: string; text: string } | null>(null);
  const text = draft && draft.source === value ? draft.text : value;

  return (
    <div className="flex items-center justify-between gap-4">
      <FieldLabel htmlFor={id} label={label} hint={hint} />
      <div className="flex h-8 shrink-0 items-center overflow-hidden rounded-md border border-input bg-background transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-3 focus-within:ring-brand/15 hover:border-[#c4c4ca]">
        <span className="relative ml-1 size-6 shrink-0 overflow-hidden rounded-[5px]">
          <span className="absolute inset-0 rounded-[5px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.14)]" style={{ background: value }} aria-hidden />
          <input
            id={id}
            type="color"
            value={value}
            onChange={(event) => onChange(event.target.value.toLowerCase())}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            aria-label={`${label} colour picker`}
          />
        </span>
        <input
          value={text.toUpperCase()}
          onChange={(event) => {
            const next = event.target.value.trim();
            setDraft({ source: value, text: next });
            if (HEX.test(next)) onChange(next.toLowerCase());
          }}
          onBlur={() => setDraft(null)}
          aria-label={`${label} hex value`}
          spellCheck={false}
          maxLength={7}
          className="h-full w-[5.25rem] bg-transparent px-2 text-[0.8125rem] tabular-nums outline-none"
        />
      </div>
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  hint?: string;
  /** Show the label inside the field as a prefix (used for X / Y / Z). */
  inlineLabel?: boolean;
}

/** Numeric input. Typing is free-form; only finite numbers in range are committed. */
export function NumberField({ label, value, onChange, step = 0.01, min, max, unit, hint, inlineLabel }: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<{ source: number; text: string } | null>(null);
  const shown = Number.isFinite(value) ? Number(value.toFixed(4)) : 0;
  const text = draft && draft.source === value ? draft.text : String(shown);

  const input = (
    <input
      id={id}
      inputMode="decimal"
      value={text}
      step={step}
      aria-label={inlineLabel ? label : undefined}
      onChange={(event) => {
        const next = event.target.value;
        setDraft({ source: value, text: next });
        const parsed = Number(next);
        if (next.trim() !== "" && Number.isFinite(parsed) && (min === undefined || parsed >= min) && (max === undefined || parsed <= max)) {
          onChange(parsed);
        }
      }}
      onBlur={() => setDraft(null)}
      className={cn(FIELD, "w-full min-w-0", inlineLabel && "pl-6")}
    />
  );

  if (inlineLabel) {
    return (
      <div className="relative min-w-0">
        <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[0.6875rem] font-semibold text-[#a1a1a8]" aria-hidden>
          {label}
        </span>
        {input}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-1.5">
      <FieldLabel htmlFor={id} label={unit ? `${label} (${unit})` : label} hint={hint} />
      {input}
    </div>
  );
}

/** Three numbers (X, Y, Z) in one compact row. */
export function Vec3Field({
  label,
  hint,
  value,
  onChange,
  unit,
  step,
}: {
  label: string;
  hint?: string;
  value: readonly [number, number, number];
  onChange: (value: [number, number, number]) => void;
  unit?: string;
  step?: number;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 flex items-center gap-1.5 text-[0.8125rem] font-medium text-[#3a3a40]">
        {label}
        {unit ? <span className="font-normal text-muted-foreground">{unit}</span> : null}
        {hint && <InfoTip text={hint} />}
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {(["X", "Y", "Z"] as const).map((axis, index) => (
          <NumberField
            key={axis}
            label={axis}
            inlineLabel
            value={value[index]}
            step={step}
            onChange={(next) => {
              const copy: [number, number, number] = [value[0], value[1], value[2]];
              copy[index] = next;
              onChange(copy);
            }}
          />
        ))}
      </div>
    </fieldset>
  );
}

/** Segmented single-choice control. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex gap-0.5 rounded-md bg-secondary p-0.5", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-7 flex-1 rounded-[5px] px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand",
            value === option.value
              ? "bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08),0_0_0_1px_rgba(0,0,0,0.04)]"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
