"use client";
import { useState } from "react";
import type { InsightsWire } from "../../src/server/insights.ts";
import { CalendarHeat } from "../ds/calendar-heat.tsx";
import { Panel } from "../ds/panel.tsx";
import { SplitMeter, type SplitMeterSegment } from "../ds/split-meter.tsx";
import { Stat, Stats } from "../ds/stat.tsx";
import { monthLabel, toReais } from "../month/format.ts";
import { CategoryTrendChart } from "./category-trend-chart.tsx";
import { ChoiceChips } from "./choice-chips.tsx";
import { buildWeekdayProfile } from "./habits-model.ts";
import { type Money, type MonthRange } from "./model.ts";

const RANGES = [
  ["tri", "Trimestre"],
  ["sem", "6 meses"],
  ["ano", "Ano"],
] as const;

const CALENDAR_MODES = [
  ["everyday", "Dia a dia"],
  ["all", "Com fixas"],
] as const;
type CalendarMode = (typeof CALENDAR_MODES)[number][0];

const WEEKDAY_NAMES = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;

export function RhythmView({
  data,
  hidden,
  money,
  colorByName,
}: {
  data: InsightsWire;
  hidden: boolean;
  money: Money;
  colorByName: Map<string, number | null>;
}) {
  const month = data.today.slice(0, 7);
  const profile = buildWeekdayProfile(data);
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [calendarMode, setCalendarMode] = useState<CalendarMode>("everyday");
  const [range, setRange] = useState<MonthRange>("sem");

  const activeDaysArray =
    calendarMode === "everyday"
      ? (data.everydayDays ?? data.days)
      : data.days;
  const hasSeparateEveryday = data.everydayDays !== undefined;

  const fallbackDay =
    (calendarMode === "everyday"
      ? profile.peakDay?.dayNumber
      : profile.totalPeakDay?.dayNumber) ??
    (profile.elapsedDays > 0 ? profile.elapsedDays : null);
  const selectedDay =
    pickedDay !== null && activeDaysArray[pickedDay - 1] !== null
      ? pickedDay
      : fallbackDay;

  const selectedEverydayRaw =
    selectedDay !== null
      ? ((data.everydayDays ?? data.days)[selectedDay - 1] ?? null)
      : null;
  const selectedTotalRaw =
    selectedDay !== null ? (data.days[selectedDay - 1] ?? null) : null;
  const selectedActiveRaw =
    selectedDay !== null ? (activeDaysArray[selectedDay - 1] ?? null) : null;

  const selectedCents =
    selectedActiveRaw !== null ? BigInt(selectedActiveRaw) : null;
  const selectedEverydayCents =
    selectedEverydayRaw !== null ? BigInt(selectedEverydayRaw) : null;
  const selectedTotalCents =
    selectedTotalRaw !== null ? BigInt(selectedTotalRaw) : null;
  const fixedDiffOnDay =
    selectedTotalCents !== null && selectedEverydayCents !== null
      ? selectedTotalCents - selectedEverydayCents
      : 0n;

  const selectedDate =
    selectedDay !== null
      ? `${month}-${String(selectedDay).padStart(2, "0")}`
      : null;
  const selectedWeekday = selectedDate
    ? WEEKDAY_NAMES[new Date(`${selectedDate}T12:00:00Z`).getUTCDay()]
    : null;

  const weekendRatio =
    profile.weekdayTypicalCents > 0n
      ? (
          Number(profile.weekendTypicalCents) /
          Number(profile.weekdayTypicalCents)
        ).toFixed(1)
      : null;

  const totalWeekSplit = profile.weekdayTotalCents + profile.weekendTotalCents;
  const weekdayPct =
    totalWeekSplit > 0n
      ? Number((profile.weekdayTotalCents * 100n) / totalWeekSplit)
      : 0;
  const weekendPct = totalWeekSplit > 0n ? 100 - weekdayPct : 0;

  const weekSegments: SplitMeterSegment[] = [
    {
      key: "weekday",
      label: "Dias úteis (Seg–Sex)",
      percent: weekdayPct,
      color: "var(--family-cat-2)",
      value: money(profile.weekdayTotalCents),
      hint: `dia típico ${money(profile.weekdayTypicalCents)}/dia`,
    },
    {
      key: "weekend",
      label: "Fim de semana (Sáb–Dom)",
      percent: weekendPct,
      color: "var(--family-cat-6)",
      value: money(profile.weekendTotalCents),
      hint: `dia típico ${money(profile.weekendTypicalCents)}/dia`,
    },
  ];

  const maxTypical = profile.weekdays.reduce(
    (m, b) => (b.typicalCents > m ? b.typicalCents : m),
    1n,
  );
  const days = activeDaysArray.map((v) =>
    v === null ? null : hidden ? 0 : toReais(v),
  );

  return (
    <div className="flex flex-col gap-5">
      <Stats label="Ritmo diário do mês" columns={3}>
        <Stat
          icon="calendar"
          title="Média por dia"
          value={hidden ? "••••" : money(profile.dailyAvgCents)}
          caption={`${profile.elapsedDays} ${profile.elapsedDays === 1 ? "dia contado" : "dias contados"} · dia a dia`}
        />
        <Stat
          icon="check"
          tone="ok"
          title="Dias sem gastar"
          value={`${profile.zeroSpendDays} de ${profile.elapsedDays}`}
          caption={
            profile.zeroSpendDays > 0
              ? "dias sem saída no dia a dia"
              : "houve gasto no dia a dia todo dia"
          }
        />
        <Stat
          icon="up"
          tone={profile.heaviestWeekday ? "danger" : undefined}
          title="Dia que mais pesa"
          value={
            hidden
              ? "••••"
              : profile.heaviestWeekday
                ? profile.heaviestWeekday.shortLabel
                : "Equilibrado"
          }
          caption={
            hidden
              ? "Valores ocultos"
              : profile.heaviestWeekday
                ? `${money(profile.heaviestWeekday.typicalCents)} em dia típico`
                : "Sem dia fora da curva"
          }
        />
      </Stats>

      {!hidden && totalWeekSplit > 0n && (
        <SplitMeter
          eyebrow={`últimos ${profile.windowDays} dias · sem contas fixas`}
          title="Dias úteis vs. fim de semana"
          headline={money(totalWeekSplit)}
          segments={weekSegments}
          ariaLabel="Comparação de gastos entre dias úteis e fim de semana"
          footer={
            weekendRatio && Number(weekendRatio) >= 1.35
              ? `Descartando picos pontuais, fins de semana custam ${weekendRatio}x mais por dia do que dias úteis.`
              : "Descartando contas fixas e picos pontuais, o dia a dia está equilibrado entre semana e fim de semana."
          }
        />
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <Panel
          title="Calendário do mês"
          meta={monthLabel(month).toLowerCase()}
        >
          {hasSeparateEveryday && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted">
                {calendarMode === "everyday"
                  ? "Sem contas fixas e parcelas"
                  : "Todas as saídas do dia"}
              </span>
              <ChoiceChips
                label="Tipo de gasto no calendário"
                options={CALENDAR_MODES}
                value={calendarMode}
                onChange={setCalendarMode}
              />
            </div>
          )}

          <CalendarHeat
            month={month}
            days={days}
            fmt={
              hidden
                ? undefined
                : (v) => money(BigInt(Math.round(v * 100)))
            }
            selectedDay={selectedDay}
            onSelectDay={setPickedDay}
            aria="Gasto de cada dia do mês"
          />

          {selectedDay !== null && selectedCents !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-2/50 px-3.5 py-2.5 text-xs">
              <div className="min-w-0">
                <span className="block font-semibold text-ink">
                  Dia {selectedDay} · {selectedWeekday}
                </span>
                <span className="block text-muted">
                  {hidden
                    ? "Valores ocultos"
                    : selectedCents <= 0n
                      ? calendarMode === "everyday"
                        ? "Dia sem gastos no dia a dia"
                        : "Dia sem saídas registradas"
                      : calendarMode === "everyday" && profile.dailyAvgCents > 0n
                        ? `${(
                            Number(selectedCents) /
                            Number(profile.dailyAvgCents)
                          ).toFixed(1)}x sua média diária`
                        : "Total saído no dia"}
                </span>
                {!hidden && fixedDiffOnDay !== 0n && (
                  <span className="block text-[0.6875rem] text-muted">
                    {calendarMode === "all"
                      ? `Inclui ${money(fixedDiffOnDay)} de contas fixas/parcelas`
                      : `Mais ${money(fixedDiffOnDay)} em contas fixas/parcelas`}
                  </span>
                )}
              </div>
              <span className="font-numeric text-sm font-semibold tabular-nums text-ink">
                {hidden ? "••••" : money(selectedCents)}
              </span>
            </div>
          )}
        </Panel>

        <Panel
          title="Dia típico por dia da semana"
          meta={`últimos ${profile.windowDays} dias · sem fixas`}
        >
          {hidden ? (
            <p className="m-0 text-sm text-muted">
              Valores ocultos — mostre os valores no topo para comparar os dias.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {profile.weekdays.map((bucket) => {
                const isTop =
                  profile.heaviestWeekday?.index === bucket.index;
                const widthPct =
                  bucket.typicalCents > 0n && maxTypical > 0n
                    ? Math.max(
                        6,
                        Number((bucket.typicalCents * 100n) / maxTypical),
                      )
                    : 0;
                return (
                  <div
                    key={bucket.index}
                    className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 text-xs"
                  >
                    <span
                      className={`font-medium ${
                        isTop ? "font-semibold text-ink" : "text-muted"
                      }`}
                    >
                      {bucket.shortLabel}
                    </span>
                    <span className="block h-2.5 overflow-hidden rounded-full bg-surface-2">
                      <span
                        className={`block h-full rounded-full transition-[width] duration-300 ${
                          isTop ? "bg-accent" : "bg-accent/45"
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </span>
                    <span
                      className={`font-numeric tabular-nums ${
                        isTop ? "font-semibold text-ink" : "text-ink-2"
                      }`}
                    >
                      {bucket.count >= 2 ? money(bucket.typicalCents) : "—"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {!hidden && (
            <p className="m-0 text-xs leading-relaxed text-muted">
              {profile.heaviestWeekday
                ? `Mesmo removendo o maior pico isolado de cada dia, ${profile.heaviestWeekday.label.toLowerCase()} lidera com ${money(profile.heaviestWeekday.typicalCents)}/dia.`
                : "Nenhum dia da semana destoa quando excluímos contas fixas e picos pontuais."}
            </p>
          )}
        </Panel>
      </div>

      <Panel title="Como seus gastos mudaram nos últimos meses">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted">
            Toque em um mês para abrir a divisão das categorias
          </span>
          <ChoiceChips
            label="Período"
            options={RANGES}
            value={range}
            onChange={setRange}
          />
        </div>
        {hidden ? (
          <p className="m-0 text-sm text-muted">Valores ocultos.</p>
        ) : (
          <CategoryTrendChart
            key={range}
            data={data}
            money={money}
            range={range}
            colorByName={colorByName}
          />
        )}
      </Panel>
    </div>
  );
}
