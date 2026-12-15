import { expect, test } from "bun:test";
import { paceLog, SlowdownEvidence } from "../slowdown";

test("learns the fraction of a predicted drop that materializes in demand units", () => {
	const near = new SlowdownEvidence();
	const far = new SlowdownEvidence();
	for (const week of [1, 2, 3]) {
		near.add(week, 100, 75, Math.log(0.5), 1);
		near.add(week, 100, 200, Math.log(2), 1);
		far.add(week, 100, 110, Math.log(0.5), 1);
	}
	expect(near.weight()).toBe(0.5);
	expect(Math.exp(paceLog(Math.log(0.5), near.weight()))).toBeCloseTo(0.75, 12);
	expect(paceLog(Math.log(2), far.weight())).toBe(Math.log(2));
	expect(paceLog(Math.log(0.5), far.weight())).toBe(0);
});

test("one week cannot validate itself and future weeks cannot affect earlier scores", () => {
	const e = new SlowdownEvidence();
	for (let i = 0; i < 100; i++) e.add(1, 100, 50, Math.log(0.5), 1);
	e.add(2, 0, 10, Math.log(0.5), 1);
	expect(e.weight()).toBe(0);
	e.add(2, 100, 50, Math.log(0.5), 1);
	expect(e.weight()).toBe(1);
	expect(e.weight(2)).toBe(0);
});

test("rejects a reduction that loses to baseline on held-out weeks", () => {
	const e = new SlowdownEvidence();
	e.add(1, 100, 50, Math.log(0.5), 1);
	e.add(2, 100, 110, Math.log(0.5), 1);
	expect(e.weight()).toBe(0);
});
