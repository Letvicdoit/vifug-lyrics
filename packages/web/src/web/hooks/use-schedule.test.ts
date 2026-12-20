import { expect, test } from "bun:test";
import { isoDay, nextPlannedDay, planForDay } from "./use-schedule";

const plan = (id: string, serviceDate: string | null, createdAt = "2026-01-01") => ({ id, name: id, serviceDate, createdAt });

test("a day in local time", () => {
  expect(isoDay(new Date(2026, 11, 20, 23, 30))).toBe("2026-12-20");
});

test("opens on the next day that has a plan, else today", () => {
  const plans = [plan("a", "2026-12-13"), plan("b", "2026-12-27"), plan("c", "2026-12-21")];
  expect(nextPlannedDay(plans, "2026-12-20")).toBe("2026-12-21");
  expect(nextPlannedDay([plan("a", "2026-12-13")], "2026-12-20")).toBe("2026-12-20");
});

test("the newest plan of a day wins", () => {
  const plans = [plan("old", "2026-12-21", "2026-12-01"), plan("new", "2026-12-21", "2026-12-10")];
  expect(planForDay(plans, "2026-12-21")?.id).toBe("new");
  expect(planForDay(plans, "2026-12-22")).toBeNull();
});
