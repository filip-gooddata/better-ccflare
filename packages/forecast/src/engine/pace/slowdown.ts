/** Blend in demand units, then return to the log scale used between band centres. */
export function paceLog(raw: number, weight = 1): number {
	if (raw >= 0 || weight === 1) return raw;
	return weight === 0 ? 0 : Math.log1p(weight * Math.expm1(raw));
}

interface Observation {
	week: number;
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
		week: number,
		baseline: number,
		actual: number,
		raw: number,
		kernel: number,
	) {
		if (raw >= 0 || baseline <= 0) return;
		const drop = -baseline * Math.expm1(raw);
		this.samples.push({
			week,
			share: Math.min(1, Math.max(0, (baseline - actual) / drop)),
			weight: kernel * drop,
		});
	}

	weight(before = Number.POSITIVE_INFINITY): number {
		const rows = this.samples
			.filter((s) => s.week < before)
			.sort((a, b) => a.share - b.share);
		const weeks = new Set(rows.map((s) => s.week));
		if (weeks.size < 2) return 0;
		function median(skip?: number) {
			let half = 0;
			for (const s of rows) if (s.week !== skip) half += s.weight / 2;
			for (const s of rows) {
				if (s.week === skip) continue;
				half -= s.weight;
				if (half <= 0) return s.share;
			}
			return 0;
		}
		// Each week's loss uses a share learned without its own observations.
		let gain = 0;
		for (const week of weeks) {
			const w = median(week);
			for (const s of rows)
				if (s.week === week)
					gain += s.weight * (s.share - Math.abs(s.share - w));
		}
		return gain > 0 ? median() : 0;
	}
}
