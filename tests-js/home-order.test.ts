import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeHomeOrder,
  homeCards,
  defaultPreferences,
} from "../src/domain/preferences.ts";

const oldOrder = [
  "categories",
  "summary",
  "receipts",
  "alerts",
  "cards",
  "income",
  "fixed",
  "variable",
  "saving",
];
const newIds = ["upcoming", "pending", "path", "composition"];

test("normalizeHomeOrder appends the 4 new month-block ids at the end of a legacy 9-id order, preserving its relative order", () => {
  const { card_order } = normalizeHomeOrder(oldOrder, []);
  assert.equal(card_order.length, homeCards.length);
  assert.deepEqual(card_order.slice(0, 9), oldOrder);
  assert.deepEqual(card_order.slice(9), newIds);
});

test("normalizeHomeOrder keeps a custom legacy order (e.g. alerts first) and still appends new ids at the end", () => {
  const custom = ["alerts", "categories", "summary", "receipts", "cards", "income", "fixed", "variable", "saving"];
  const { card_order } = normalizeHomeOrder(custom, []);
  assert.deepEqual(card_order.slice(0, 9), custom);
  assert.deepEqual(card_order.slice(9), newIds);
});

test("normalizeHomeOrder discards unknown ids", () => {
  const { card_order } = normalizeHomeOrder(["categories", "ghost-block", ...oldOrder.slice(1)], []);
  assert.ok(!card_order.includes("ghost-block" as never));
  assert.equal(card_order.length, homeCards.length);
});

test("normalizeHomeOrder removes duplicates, keeping the first occurrence", () => {
  const { card_order } = normalizeHomeOrder(["categories", "categories", ...oldOrder.slice(1)], []);
  assert.equal(card_order.filter((id) => id === "categories").length, 1);
  assert.equal(card_order.length, homeCards.length);
});

test("normalizeHomeOrder filters hidden_cards to known ids, without duplicates", () => {
  const { hidden_cards } = normalizeHomeOrder(oldOrder, [
    "cards",
    "cards",
    "ghost-block",
    "fixed",
  ]);
  assert.deepEqual(hidden_cards, ["cards", "fixed"]);
});

test("normalizeHomeOrder is idempotent", () => {
  const first = normalizeHomeOrder(oldOrder, ["cards", "ghost"]);
  const second = normalizeHomeOrder(first.card_order, first.hidden_cards);
  assert.deepEqual(second.card_order, first.card_order);
  assert.deepEqual(second.hidden_cards, first.hidden_cards);
  // Applying it to the already-complete default order/hidden set is also a no-op.
  const onDefault = normalizeHomeOrder(
    defaultPreferences.card_order,
    defaultPreferences.hidden_cards,
  );
  assert.deepEqual(onDefault.card_order, defaultPreferences.card_order);
  assert.deepEqual(onDefault.hidden_cards, defaultPreferences.hidden_cards);
});
