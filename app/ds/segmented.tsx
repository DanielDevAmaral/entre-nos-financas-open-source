"use client";
import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { cx } from "./shared";

/**
 * Seletor segmentado (radiogroup): uma opção marcada por vez, setas, Home e End
 * navegam. A pílula desliza até a opção. Não guarda estado: o valor vem de fora.
 */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  size = "md",
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const idx = options.findIndex((o) => o.value === value);
  const count = options.length;

  const go = (n: number) => {
    onChange(options[n].value);
    ref.current?.querySelectorAll<HTMLButtonElement>("button")[n]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (count === 0) return;
    const from = idx < 0 ? 0 : idx;
    let n: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (from + 1) % count;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (from - 1 + count) % count;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = count - 1;
    if (n === null) return;
    e.preventDefault();
    go(n);
  };

  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={label}
      className={cx("tabs tabs-box w-fit", size === "sm" && "tabs-sm")}
      onKeyDown={onKeyDown}
    >
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          type="button"
          className={cx("tab", i === idx && "tab-active")}
          role="radio"
          aria-checked={i === idx}
          tabIndex={i === idx || (idx < 0 && i === 0) ? 0 : -1}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
