"use client";
// "Categorias de custo fixo": um interruptor por categoria. Fixa = todo gasto
// dela entra em "Custos fixos" e fica fora do dia a dia de sempre.
import { useState } from "react";
import { CategoryIcon } from "./family-categories.tsx";
import { saveCategoryFixed } from "./lib/category-fixed.ts";

type Category = { id: string; name: string; fixed?: boolean };

export function CategoryFixedList({
  categories,
  onChanged,
}: {
  categories: Category[];
  onChanged?: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  // Valor marcado agora, antes de a lista recarregar.
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const toggle = async (c: Category, next: boolean) => {
    setBusy(c.id);
    setError("");
    try {
      await saveCategoryFixed(c.id, next);
      setLocal((prev) => ({ ...prev, [c.id]: next }));
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <ul className="category-fixed-list">
        {categories.map((c) => {
          const fixed = local[c.id] ?? !!c.fixed;
          return (
            <li key={c.id}>
              <span>
                <CategoryIcon name={c.name} />
                {c.name}
              </span>
              <label className="category-fixed-switch">
                <input
                  type="checkbox"
                  checked={fixed}
                  disabled={busy === c.id}
                  onChange={(e) => void toggle(c, e.target.checked)}
                />
                <span>{fixed ? "Fixa" : "Variável"}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {error && (
        <p className="cop-err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
