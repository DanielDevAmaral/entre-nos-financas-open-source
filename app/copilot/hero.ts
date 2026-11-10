// Modelo puro do topo do Copiloto: o número "Livre até" e o "Como chegamos
// nesse valor". Sem React; recebe o fio de GET family/copilot.
import type { CopilotWire } from "../../src/server/copilot.ts";
import type { RowProps } from "../ds/row.tsx";
import type { Tone } from "../ds/shared.ts";
import { ddmm } from "../month/format.ts";
import type { Money } from "./money.ts";

export type HeroView = {
  eyebrow: string;
  value: string;
  title: boolean;
  caption: string;
  chip: { tone: Tone; label: string };
  expandable: boolean;
};

export function heroView(c: CopilotWire, money: Money): HeroView {
  const until = ddmm(c.until);
  const base = { eyebrow: `Livre até ${until}`, title: false, expandable: true };
  if (c.state === "INDETERMINADO")
    return {
      eyebrow: "Seu mês até o salário",
      value: "Faltam dados",
      title: true,
      caption: "Ainda não dá para dizer quanto você pode gastar. Falta uma informação.",
      chip: { tone: "neutral", label: "Indeterminado" },
      expandable: false,
    };
  const margin = BigInt(c.margin);
  const s = c.status;
  if (s.kind === "free")
    return {
      ...base,
      value: money(BigInt(s.livre)),
      caption: "Já descontando contas, dia a dia estimado e margem.",
      chip:
        c.state === "CONFIRMADO"
          ? { tone: "ok", label: "Confiável" }
          : { tone: "accent", label: "Com ressalva" },
    };
  if (s.kind === "zero")
    return {
      ...base,
      value: money(0n),
      caption: "As contas estão cobertas, mas não sobra nada além da margem.",
      chip: { tone: "warn", label: "Sem folga" },
    };
  if (s.kind === "margin")
    return {
      ...base,
      value: money(0n),
      caption: `As contas estão cobertas, usando ${money(BigInt(s.used))} da margem de ${money(margin)}.`,
      chip: { tone: "warn", label: "Usando a margem" },
    };
  return {
    ...base,
    value: `Faltam ${money(BigInt(s.missing))}`,
    caption: `Para contas e dia a dia até ${until}, mesmo usando a margem.`,
    chip: { tone: "danger", label: "Sem folga" },
  };
}

const minus = (money: Money, v: bigint) => "−" + money(v);

// Linhas do "Como chegamos nesse valor". Só mostra parcela diferente de zero;
// a última linha é o livre e a soma sempre fecha com ela.
export function breakdownRows(c: CopilotWire, money: Money): RowProps[] {
  const b = c.breakdown;
  const n = (v: string) => BigInt(v);
  const low = ddmm(b.lowDay);
  const rows: (RowProps | null)[] = [
    { sw: "var(--family-cat-4)", title: "Na conta hoje", trail: money(n(b.start)) },
    n(b.income)
      ? { sw: "var(--family-cat-2)", title: `Entradas até ${low}`, trail: "+" + money(n(b.income)) }
      : null,
    n(b.bills)
      ? { sw: "var(--family-cat-6)", title: `Contas até ${low}`, sub: "contas, faturas e recorrentes", trail: minus(money, n(b.bills)) }
      : null,
    n(b.everyday)
      ? { sw: "var(--family-warn)", title: `Dia a dia até ${low}`, sub: "estimado pelas últimas semanas", trail: minus(money, n(b.everyday)) }
      : null,
    n(b.reserve)
      ? { sw: "var(--family-accent)", title: "Reserva do mês", sub: "o que ainda vai sair da conta para a reserva", trail: minus(money, n(b.reserve)) }
      : null,
    n(b.adjust)
      ? {
          sw: "var(--family-cat-none)",
          title: "Ajuste do saldo",
          sub: "gastos desde a última atualização do saldo",
          trail: n(b.adjust) < 0n ? minus(money, -n(b.adjust)) : "+" + money(n(b.adjust)),
        }
      : null,
    n(b.margin)
      ? { sw: "var(--family-cat-none)", title: "Margem e reserva na conta", sub: "fica separado para não contar como livre", trail: minus(money, n(b.margin)) }
      : null,
  ];
  const livre = n(b.livre);
  return [
    ...rows.filter((r): r is RowProps => r !== null).map((r) => ({ ...r, bordered: false })),
    { title: "Livre", trail: livre < 0n ? minus(money, -livre) : money(livre), bordered: true },
  ];
}
