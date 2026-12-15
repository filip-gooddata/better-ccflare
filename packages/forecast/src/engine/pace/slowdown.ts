/** Blend in demand units, then return to the log scale used between band centres. */
export function paceLog(raw: number, weight = 1): number {
	if (raw >= 0 || weight === 1) return raw;
	return weight === 0 ? 0 : Math.log1p(weight * Math.expm1(raw));
}

interface Target {
	week: number;
	endWeek: number;
	start: number;
	end: number;
}

interface Observation extends Target {
	share: number;
	weight: number;
}

/** For baseline B and predicted drop D, the absolute error at share w is
 * D * |(B - actual) / D - w|. Its minimizer is a weighted median.
 * Clipping the ratio to [0,1] changes every feasible loss by the same
 * constant, so it preserves both the minimizer and the gain over baseline.
 */
export class SlowdownEvidence {
	private samples: Observation[] = [];

	add(
		target: Target,
		baseline: number,
		actual: number,
		raw: number,
		kernel: number,
	) {
		if (raw >= 0 || baseline <= 0) return;
		const drop = -baseline * Math.expm1(raw);
		this.samples.push({
			...target,
			share: Math.min(1, Math.max(0, (baseline - actual) / drop)),
			weight: kernel * drop,
		});
	}

	weight(before = Number.POSITIVE_INFINITY): number {
		// Every target in a band has the same length. Take the earliest
		// finishing disjoint windows, without consulting outcomes, so a
		// single demand bucket cannot earn validation credit twice.
		const rows: Observation[] = [];
		for (const sample of this.samples
			.filter((s) => s.endWeek < before)
			.sort((a, b) => a.end - b.end)) {
			if (sample.start >= (rows.at(-1)?.end ?? -Infinity)) rows.push(sample);
		}
		rows.sort((a, b) => a.share - b.share);
		const weeks = new Set(rows.map((s) => s.week));
		if (weeks.size < 2) return 0;
		function median(training: Observation[]) {
			let half = 0;
			for (const s of training) half += s.weight / 2;
			for (const s of training) {
				half -= s.weight;
				if (half <= 0) return s.share;
			}
			return 0;
		}
		// Hold out the entire origin week, including its targets beyond Sunday.
		// Purge adjacent origins whose targets overlap that interval.
		let gain = 0;
		for (const week of weeks) {
			let start = Infinity;
			let end = -Infinity;
			for (const s of rows) {
				if (s.week !== week) continue;
				start = Math.min(start, s.start);
				end = Math.max(end, s.end);
			}
			const w = median(rows.filter((s) => s.end <= start || s.start >= end));
			for (const s of rows)
				if (s.week === week)
					gain += s.weight * (s.share - Math.abs(s.share - w));
		}
		return gain > 0 ? median(rows) : 0;
	}
}
