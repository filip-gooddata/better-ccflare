import { expect, test } from "bun:test";
import { buildCalendar } from "../calendar";
import { bandRows } from "../rows";
import { paceLog, SlowdownEvidence } from "../slowdown";

const target = (week: number) => ({
	week,
	endWeek: week,
	start: week,
	end: week + 1,
});

test("learns the fraction of a predicted drop that materializes in demand units", () => {
	const near = new SlowdownEvidence();
	const far = new SlowdownEvidence();
	for (const week of [1, 2, 3]) {
		near.add(target(week), 100, 75, Math.log(0.5), 1);
		near.add(target(week), 100, 200, Math.log(2), 1);
		far.add(target(week), 100, 110, Math.log(0.5), 1);
	}
	expect(near.weight()).toBe(0.5);
	expect(Math.exp(paceLog(Math.log(0.5), near.weight()))).toBeCloseTo(0.75, 12);
	expect(paceLog(Math.log(2), far.weight())).toBe(Math.log(2));
	expect(paceLog(Math.log(0.5), far.weight())).toBe(0);
});

test("one week cannot validate itself and future weeks cannot affect earlier scores", () => {
	const e = new SlowdownEvidence();
	for (let i = 0; i < 100; i++) e.add(target(1), 100, 50, Math.log(0.5), 1);
	e.add(target(2), 0, 10, Math.log(0.5), 1);
	expect(e.weight()).toBe(0);
	e.add(target(2), 100, 50, Math.log(0.5), 1);
	expect(e.weight()).toBe(1);
	expect(e.weight(2)).toBe(0);
});

test("rejects a reduction that loses to baseline on held-out weeks", () => {
	const e = new SlowdownEvidence();
	e.add(target(1), 100, 50, Math.log(0.5), 1);
	e.add(target(2), 100, 110, Math.log(0.5), 1);
	expect(e.weight()).toBe(0);
});

test("one missing bucket across Sunday and Monday cannot corroborate itself", () => {
	const boundary = 7 * 288;
	const cal = buildCalendar(Date.UTC(2026, 9, 5), boundary + 288, "UTC");
	const band = bandRows(cal, cal.n)[0];
	if (!band) throw new Error("Missing first band");
	for (const missing of [boundary - 6, boundary]) {
		const evidence = new SlowdownEvidence();

		for (const origin of [boundary - 12, boundary - 6, boundary]) {
			const q = band.o.indexOf(origin);
			const start = band.a[q] as number;
			const end = band.b[q] as number;
			const week = band.week[q] as number;
			const endWeek = (
				cal.days[cal.dayIdx[end - 1] as number] as { week: number }
			).week;
			if (missing < start || missing >= end) continue;
			const actual = 11;
			evidence.add(
				{ week, endWeek, start, end },
				12,
				actual,
				Math.log(11 / 12),
				1,
			);
			expect(Math.exp(paceLog(Math.log(11 / 12), evidence.weight()))).toBe(1);
		}
	}
});

test("other weeks cannot turn duplicate credit for a Monday shortfall into a gain", () => {
	const e = new SlowdownEvidence();
	const add = (
		week: number,
		start: number,
		drop: number,
		actualDrop: number,
		kernel = 1,
	) => {
		e.add(
			{
				week,
				endWeek: Math.floor((start + 11) / 2016),
				start,
				end: start + 12,
			},
			12,
			12 - actualDrop,
			Math.log1p(-drop / 12),
			kernel,
		);
	};
	add(0, 288, 1.9, 0.48 * 1.9);
	add(1, 8 * 288, 1.5, 0);
	const monday = 21 * 288;
	add(3, monday, 1, 1);
	expect(e.weight()).toBe(0);
	add(2, monday - 6, 1, 1, 5 / 6);
	expect(e.weight()).toBe(0);
});
