"use client";
// "É fixa" da categoria escolhida no seletor. Salva na hora (não vai junto do
// formulário: o input não tem name) e mostra o resultado no próprio lugar.
import { useState } from "react";
import { saveCategoryFixed } from "./lib/category-fixed.ts";

export function CategoryFixedToggle({
  category,
  onChanged,
}: {
  category: { id: string; name: string; fixed?: boolean };
  onChanged?: () => void;
}) {
  const [fixed, setFixed] = useState(!!category.fixed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toggle = async (next: boolean) => {
    setBusy(true);
    setError("");
    try {
      await saveCategoryFixed(category.id, next);
      setFixed(next);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="category-fixed-inline">
      <label className="category-fixed-switch">
        <input
          type="checkbox"
          checked={fixed}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
        <span>É fixa</span>
      </label>
      <small>
        {fixed
          ? `Todo gasto de ${category.name} entra em custos fixos.`
          : `${category.name} conta como gasto do dia a dia.`}
      </small>
      {error && (
        <p className="cop-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
