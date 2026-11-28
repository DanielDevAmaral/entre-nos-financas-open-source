"use client";
import { useMemo, useState } from "react";
import { Button, type ButtonState } from "../ds/button";
import { Select } from "../ds/select";
import { Field } from "../field";
import { FamilyDialog } from "../dialogs/family-dialog";
import { TagPicker } from "./tag-picker";

export type CategorizeTarget = {
  id: string;
  bankId: string;
  eventId?: string;
  title: string;
  description: string;
  amountFormatted: string;
  isIncome: boolean;
  dateLabel: string;
  accountLabel: string;
  category: string;
  suggestedKey: string;
  tagId: string | null;
  tagName: string | null;
  canMakeFixed: boolean;
};

export type CategorizeCategory = {
  id: string;
  name: string;
  tags: { id: string; name: string; uses: number }[];
};

export type CategorizeSubmitPayload = {
  category: string;
  tagId: string | null;
  tagName: string | null;
  learnKey: string;
};

function isIncomeCatName(name: string): boolean {
  const t = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (/\bdespesa/.test(t)) return false;
  return /\b(receita|receitas|rendimento|rendimentos|salario|salarios|remuneracao|provento|proventos|dividendo|dividendos|entrada|entradas|cashback|reembolso|reembolsos)\b/.test(
    t,
  );
}

/**
 * Sugestão limpa para regra automática a partir da descrição bancária quando o
 * lançamento confirmado ainda não tem `suggestedKey` do servidor.
 */
function cleanRuleKey(description: string): string {
  let t = description
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  t = t.replace(
    /^(COMPRA DEBITO|COMPRA CREDITO|PIX ENVIADO|PIX AGENDADO|PIX RECEBIDO|PAGAMENTO DE PIX QR CODE|PAGAMENTO DE BOLETO|PAGAMENTO DE IMPOSTO|DEBITO AUTOMATICO DA|DEBITO AUTOMATICO|ENTRADA|SAIDA)\s+/,
    "",
  );
  t = t.replace(
    /^(IFD\*|MP \*|MERCADOLIVRE\*|MERCADO\*|SHOPEE \*|ZP \*+\s*|STB\*|HNA\*|DL\s*\*|EBN\*|STAFE BANK\*|WPS\*|CAPPTA \*|JIM\.COM\*|TAGITAU\s*\*?|ANTHROPIC\*)\s*/,
    "",
  );
  t = t.replace(/\s*\d{2}\/\d{2}\s*$/, "");
  t = t.replace(
    /(SAO PAULO|CAMPINAS|PAULINIA|SAN FRANCISCO|SEATTLE|BARUERI|OSASCO|GUARULHOS|BELO HORIZON\w*|RIO DE JANEIR\w*|PORTO ALEGRE|LONDRINA|CAJAMAR|MONTE MOR|VALINHOS|AMERICANA)\s*(BRA?|USA)?\s*$/,
    "",
  );
  t = t.replace(/\s*(BRA|USA|BR)\s*$/, "");
  t = t.replace(/^\d[\d\s.\-/]{4,}\s*/, "");
  t = t.replace(/-\d{3,}$/, "");
  return t.replace(/\s+/g, " ").trim().slice(0, 40).trim();
}

function CategorizeForm({
  target,
  categories,
  busy,
  saveState,
  onClose,
  onMakeFixed,
  onCreateTag,
  onSubmit,
}: {
  target: CategorizeTarget;
  categories: CategorizeCategory[];
  busy: boolean;
  saveState?: ButtonState;
  onClose: () => void;
  onMakeFixed?: () => void;
  onCreateTag: (
    categoryId: string,
    name: string,
  ) => Promise<{ id: string; name: string }>;
  onSubmit: (payload: CategorizeSubmitPayload) => void;
}) {
  const isEvent = !!target.eventId;
  const fallbackKey = useMemo(
    () => target.suggestedKey.trim() || cleanRuleKey(target.description),
    [target.suggestedKey, target.description],
  );
  const [category, setCategory] = useState(target.category);
  const [tagId, setTagId] = useState<string | null>(target.tagId);
  const [tagName, setTagName] = useState<string | null>(target.tagName);
  const [applyRule, setApplyRule] = useState(!isEvent);
  const [key, setKey] = useState(fallbackKey);

  const { primaryGroup, secondaryGroup } = useMemo(() => {
    const names = [
      ...new Set([category, ...categories.map((c) => c.name)].filter(Boolean)),
    ];
    const incomeNames = names.filter(isIncomeCatName);
    const otherNames = names.filter((n) => !isIncomeCatName(n));
    return target.isIncome
      ? { primaryGroup: incomeNames, secondaryGroup: otherNames }
      : { primaryGroup: otherNames, secondaryGroup: incomeNames };
  }, [categories, category, target.isIncome]);

  const selectedCategory = categories.find((c) => c.name === category);
  const showDescription = target.title.trim() !== target.description.trim();

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const learnKey = applyRule ? key.trim() : "";
        onSubmit({
          category,
          tagId,
          tagName,
          learnKey,
        });
      }}
    >
      <div className="rounded-xl border border-border bg-surface-2/60 px-3.5 py-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <strong className="min-w-0 truncate text-sm font-semibold text-ink">
            {target.title}
          </strong>
          <span
            className={
              target.isIncome
                ? "shrink-0 font-numeric text-sm font-semibold tabular-nums text-ok"
                : "shrink-0 font-numeric text-sm font-semibold tabular-nums text-ink"
            }
          >
            {target.amountFormatted}
          </span>
        </div>
        <p className="m-0 mt-0.5 text-xs text-muted">
          {target.accountLabel} · {target.dateLabel}
        </p>
        {showDescription && (
          <p className="m-0 mt-1 truncate text-xs text-subtle">
            {target.description}
          </p>
        )}
      </div>

      <Field label="Categoria">
        <Select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setTagId(null);
            setTagName(null);
          }}
        >
          {primaryGroup.length > 0 && (
            <optgroup label={target.isIncome ? "Entradas" : "Despesas"}>
              {primaryGroup.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
          {secondaryGroup.length > 0 && (
            <optgroup label={target.isIncome ? "Outras categorias" : "Entradas"}>
              {secondaryGroup.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
      </Field>

      {selectedCategory && (
        <TagPicker
          category={selectedCategory}
          chosen={tagId && tagName ? { id: tagId, name: tagName } : null}
          busy={busy}
          onChange={(tag) => {
            setTagId(tag?.id ?? null);
            setTagName(tag?.name ?? null);
          }}
          createTag={onCreateTag}
        />
      )}

      {isEvent ? (
        <div className="flex flex-col gap-2.5">
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={applyRule}
              onChange={(e) => {
                const checked = e.target.checked;
                setApplyRule(checked);
                if (checked && !key.trim()) setKey(fallbackKey);
              }}
            />
            <span>Aplicar também aos próximos movimentos parecidos</span>
          </label>
          {applyRule && (
            <Field
              label="Texto para reconhecer"
              hint="Toda transação futura com este texto vai para essa categoria."
            >
              <input
                className="w-full"
                value={key}
                minLength={3}
                maxLength={120}
                required
                onChange={(e) => setKey(e.target.value)}
              />
            </Field>
          )}
        </div>
      ) : (
        <Field
          label="Texto para reconhecer no banco"
          hint="Movimentos lidos direto do banco usam este texto para aplicar a categoria aqui e nos próximos."
        >
          <input
            className="w-full"
            value={key}
            minLength={3}
            maxLength={120}
            required
            onChange={(e) => setKey(e.target.value)}
          />
        </Field>
      )}

      <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
        {target.canMakeFixed && onMakeFixed ? (
          <Button
            type="button"
            variant="quiet"
            icon="↻"
            className="w-full sm:w-auto"
            disabled={busy}
            onClick={onMakeFixed}
          >
            Tornar conta fixa
          </Button>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="quiet"
            disabled={busy}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            state={saveState}
            busyLabel="Salvando…"
            successLabel="Salvo ✓"
          >
            Salvar categoria
          </Button>
        </div>
      </div>
    </form>
  );
}

/**
 * Diálogo focado em categorizar e organizar um movimento (categoria, etiqueta,
 * regra automática opcional e atalho para conta fixa).
 */
export function CategorizeDialog({
  open,
  target,
  categories,
  busy,
  error,
  saveState,
  onClose,
  onMakeFixed,
  onCreateTag,
  onSubmit,
}: {
  open: boolean;
  target: CategorizeTarget | null;
  categories: CategorizeCategory[];
  busy: boolean;
  error: string;
  saveState?: ButtonState;
  onClose: () => void;
  onMakeFixed?: () => void;
  onCreateTag: (
    categoryId: string,
    name: string,
  ) => Promise<{ id: string; name: string }>;
  onSubmit: (payload: CategorizeSubmitPayload) => void;
}) {
  return (
    <FamilyDialog
      open={open}
      title="Categorizar movimento"
      busy={busy}
      error={error}
      onClose={onClose}
    >
      {target && (
        <CategorizeForm
          key={target.id}
          target={target}
          categories={categories}
          busy={busy}
          saveState={saveState}
          onClose={onClose}
          onMakeFixed={onMakeFixed}
          onCreateTag={onCreateTag}
          onSubmit={onSubmit}
        />
      )}
    </FamilyDialog>
  );
}
