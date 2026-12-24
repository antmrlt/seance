// src/main/syncCore.ts
/** Duration of one analysis frame, in seconds. */
var FRAME = .02;
/** Common framerate mismatches between subtitle source and video. */
var SCALE_CANDIDATES = [
	1,
	25 / 23.976,
	.95904,
	24 / 23.976,
	.999,
	25 / 24,
	.96,
	30 / 29.97,
	.999
];
/**
* Speech likelihood per frame from per-frame log energies (band-passed audio).
* Uses a sliding local noise floor so loud/quiet scenes are handled.
*/
function speechSignal(logEnergy) {
	const n = logEnergy.length;
	const out = new Float32Array(n);
	if (n === 0) return out;
	const [p10, p90] = quantile(logEnergy, [.1, .9]);
	const spread = Math.max(.001, p90 - p10);
	const smooth = movingAverage(logEnergy, Math.round(.3 / FRAME));
	const block = Math.round(1 / FRAME);
	const nb = Math.ceil(n / block);
	const blockMin = new Float32Array(nb);
	for (let b = 0; b < nb; b++) {
		let m = 1e400;
		for (let i = b * block; i < Math.min(n, (b + 1) * block); i++) m = Math.min(m, smooth[i]);
		blockMin[b] = m;
	}
	const reach = 4;
	for (let b = 0; b < nb; b++) {
		let floor = 1e400;
		for (let k = Math.max(0, b - reach); k <= Math.min(nb - 1, b + reach); k++) floor = Math.min(floor, blockMin[k]);
		for (let i = b * block; i < Math.min(n, (b + 1) * block); i++) {
			const v = (logEnergy[i] - floor) / spread;
			out[i] = v <= .25 ? 0 : v >= .75 ? 1 : (v - .25) * 2;
		}
	}
	return out;
}
/**
* Values at the given ranks (q in 0..1, element floor(n·q) of the sorted array), the same
* as sorting a copy, without sorting it all: quickselect is ~3x faster on a 2 h film.
*/
function quantile(x, qs) {
	const n = x.length;
	if (n === 0) return qs.map(() => NaN);
	const a = Float32Array.from(x);
	const ranks = qs.map((q, i) => ({
		i,
		k: Math.min(n - 1, Math.max(0, Math.floor(n * q)))
	})).sort((p, q) => p.k - q.k);
	const out = new Array(qs.length);
	let lo = 0;
	for (const { i, k } of ranks) {
		select(a, k, lo, n - 1);
		out[i] = a[k];
		lo = k;
	}
	return out;
}
/** Moves the k-th smallest of a[lo..hi] to a[k] (smaller before, larger after). */
function select(a, k, lo, hi) {
	while (lo < hi) {
		const mid = lo + hi >> 1;
		const x = a[lo], y = a[mid], z = a[hi];
		const pivot = x < y ? y < z ? y : x < z ? z : x : x < z ? x : y < z ? z : y;
		let i = lo;
		let j = hi;
		while (i <= j) {
			while (a[i] < pivot) i++;
			while (a[j] > pivot) j--;
			if (i <= j) {
				const t = a[i];
				a[i++] = a[j];
				a[j--] = t;
			}
		}
		if (k <= j) hi = j;
		else if (k >= i) lo = i;
		else return;
	}
}
function movingAverage(x, w) {
	const n = x.length;
	const out = new Float32Array(n);
	const half = Math.max(1, w >> 1);
	let sum = 0;
	let lo = 0;
	let hi = 0;
	for (let i = 0; i < n; i++) {
		while (hi < n && hi <= i + half) sum += x[hi++];
		while (lo < i - half) sum -= x[lo++];
		out[i] = sum / (hi - lo);
	}
	return out;
}
/** 1 while a cue (with `scale` applied, no offset) is on screen, 0 otherwise. */
function subtitleSignal(cues, scale, frames) {
	const s = new Float32Array(frames);
	for (const c of cues) {
		const a = Math.max(0, Math.floor(c.start * scale / FRAME));
		const b = Math.min(frames, Math.ceil(c.end * scale / FRAME));
		for (let i = a; i < b; i++) s[i] = 1;
	}
	return s;
}
var plans = /* @__PURE__ */ new Map();
/**
* Bit-reversal permutation and twiddle factors of size n, computed once per size. The
* twiddles of the stage with butterflies of half-size h are stored contiguously at
* [h, 2h), so every pass reads them in order.
*/
function fftPlan(n) {
	let p = plans.get(n);
	if (p) return p;
	const rev = new Uint32Array(n);
	for (let i = 1; i < n; i++) rev[i] = rev[i >> 1] >> 1 | (i & 1 ? n >> 1 : 0);
	const wr = new Float64Array(n);
	const wi = new Float64Array(n);
	for (let h = 1; h < n; h <<= 1) for (let k = 0; k < h; k++) {
		wr[h + k] = Math.cos(Math.PI * k / h);
		wi[h + k] = -Math.sin(Math.PI * k / h);
	}
	if (plans.size >= 4) plans.clear();
	p = {
		rev,
		wr,
		wi
	};
	plans.set(n, p);
	return p;
}
/** Forward DFT, in place. The inverse is fft(im, re) then a division by n (swapping re/im conjugates). */
function fft(re, im) {
	const n = re.length;
	const { rev, wr, wi } = fftPlan(n);
	for (let i = 1; i < n; i++) {
		const j = rev[i];
		if (i < j) {
			let t = re[i];
			re[i] = re[j];
			re[j] = t;
			t = im[i];
			im[i] = im[j];
			im[j] = t;
		}
	}
	let q = 1;
	for (; 2 * q < n; q <<= 2) for (let i = 0; i < n; i += 4 * q) for (let k = 0; k < q; k++) {
		const a0 = i + k, a1 = a0 + q, a2 = a1 + q, a3 = a2 + q;
		let cr = wr[q + k], ci = wi[q + k];
		let xr = re[a1] * cr - im[a1] * ci;
		let xi = re[a1] * ci + im[a1] * cr;
		const b0r = re[a0] + xr, b0i = im[a0] + xi;
		const b1r = re[a0] - xr, b1i = im[a0] - xi;
		xr = re[a3] * cr - im[a3] * ci;
		xi = re[a3] * ci + im[a3] * cr;
		const b2r = re[a2] + xr, b2i = im[a2] + xi;
		const b3r = re[a2] - xr, b3i = im[a2] - xi;
		cr = wr[2 * q + k];
		ci = wi[2 * q + k];
		xr = b2r * cr - b2i * ci;
		xi = b2r * ci + b2i * cr;
		re[a0] = b0r + xr;
		im[a0] = b0i + xi;
		re[a2] = b0r - xr;
		im[a2] = b0i - xi;
		cr = wr[3 * q + k];
		ci = wi[3 * q + k];
		xr = b3r * cr - b3i * ci;
		xi = b3r * ci + b3i * cr;
		re[a1] = b1r + xr;
		im[a1] = b1i + xi;
		re[a3] = b1r - xr;
		im[a3] = b1i - xi;
	}
	if (q < n) for (let k = 0; k < q; k++) {
		const b = k + q;
		const cr = wr[q + k], ci = wi[q + k];
		const xr = re[b] * cr - im[b] * ci;
		const xi = re[b] * ci + im[b] * cr;
		re[b] = re[k] - xr;
		im[b] = im[k] - xi;
		re[k] += xr;
		im[k] += xi;
	}
}
var nextPow2 = (x) => 1 << Math.ceil(Math.log2(Math.max(2, x)));
/** Writes x minus its mean into out (zero-padded) and returns the energy of the centered signal. */
function center(x, out) {
	let mean = 0;
	for (let i = 0; i < x.length; i++) mean += x[i];
	mean /= x.length || 1;
	let energy = 0;
	for (let i = 0; i < x.length; i++) {
		const v = x[i] - mean;
		out[i] = v;
		energy += v * v;
	}
	return energy;
}
/**
* Spectrum of the speech signal, kept for the next call: the online search aligns dozens
* of subtitle files against the same audio, and nearly all of them need the same size.
*/
var speechSpectrum = null;
function spectrumOf(speech, n) {
	if (speechSpectrum?.speech === speech && speechSpectrum.n === n) return speechSpectrum.spectrum;
	const re = new Float64Array(n);
	const energy = center(speech, re);
	const im = new Float64Array(n);
	fft(re, im);
	speechSpectrum = {
		speech,
		n,
		spectrum: {
			re,
			im,
			energy
		}
	};
	return speechSpectrum.spectrum;
}
/**
* Cross-correlations c[k] = Σ a[i + k]·s[i] of the speech with one or two subtitle signals,
* returned for lags -maxLag..+maxLag (index maxLag ↔ lag 0). Positive lag ⇒ subtitles must
* be delayed.
*
* Both signals are real, so they share one complex FFT (s1 + i·s2) and their two products
* share one inverse FFT (each result is real): 2 FFTs for 2 signals instead of 4.
*/
function crossCorrelate(A, signals, n, maxLag) {
	const zr = new Float64Array(n);
	const zi = new Float64Array(n);
	const e1 = center(signals[0], zr);
	const e2 = signals[1] ? center(signals[1], zi) : 0;
	fft(zr, zi);
	const yr = new Float64Array(n);
	const yi = new Float64Array(n);
	const { re: ar, im: ai } = A;
	for (let k = 0; k < n; k++) {
		const m = n - k & n - 1;
		const s1r = .5 * (zr[k] + zr[m]);
		const s1i = .5 * (zi[k] - zi[m]);
		const s2r = .5 * (zi[k] + zi[m]);
		const s2i = .5 * (zr[m] - zr[k]);
		const p1r = ar[k] * s1r + ai[k] * s1i;
		const p1i = ai[k] * s1r - ar[k] * s1i;
		const p2r = ar[k] * s2r + ai[k] * s2i;
		const p2i = ai[k] * s2r - ar[k] * s2i;
		yr[k] = p1r - p2i;
		yi[k] = p1i + p2r;
	}
	fft(yi, yr);
	return [[yr, e1], [yi, e2]].slice(0, signals.length).map(([y, e]) => {
		const out = y;
		const corr = new Float64Array(2 * maxLag + 1);
		for (let k = -maxLag; k <= maxLag; k++) corr[k + maxLag] = out[(k + n) % n] / n;
		return {
			corr,
			norm: Math.sqrt(A.energy * e) || 1
		};
	});
}
/** False for sound descriptions such as "[musique douce]", "(rires)" or "♪ ... ♪": they have no voice. */
function isDialogue(c) {
	const t = c.text.replace(/<[^>]+>|\{[^}]*\}/g, "").trim();
	if (!t) return false;
	return t.replace(/\[[^\]]*\]|\([^)]*\)|[♪♫#*-]/g, "").trim().length > 0;
}
/** Local check parameters (seconds / unitless). */
var LOCAL_RANGE = 3;
var LOCAL_TOLERANCE = .35;
/** A uniform delay up to this is imperceptible (and partly a bias of the voice detector). */
var ACCEPTED_DELAY = .3;
var LOCAL_MIN_Z = 2;
var GROUP = 20;
var prefixCache = /* @__PURE__ */ new WeakMap();
function prefixSums(x) {
	let p = prefixCache.get(x);
	if (p) return p;
	p = new Float64Array(x.length + 1);
	for (let i = 0; i < x.length; i++) p[i + 1] = p[i] + x[i];
	prefixCache.set(x, p);
	return p;
}
/** Local offset (seconds) of each group of consecutive cues, or null when the voice is unclear there. */
function localOffsets(speech, cues, timing) {
	const n = speech.length;
	const R = Math.round(LOCAL_RANGE / FRAME);
	const placed = cues.map((c) => ({
		a: Math.round((c.start * timing.scale + timing.offset) / FRAME),
		b: Math.round((c.end * timing.scale + timing.offset) / FRAME)
	})).filter((c) => c.b > c.a && c.a - R >= 0 && c.b + R < n);
	const size = Math.max(4, Math.min(GROUP, Math.floor(placed.length / 3)));
	const out = [];
	const corr = /* @__PURE__ */ new Float64Array(301);
	const sum = prefixSums(speech);
	for (let g = 0; g < placed.length; g += size) {
		const group = placed.slice(g, g + size);
		if (group.length < size / 2) break;
		const lo = group[0].a - R;
		const hi = group[group.length - 1].b + R;
		const mu = (sum[hi] - sum[lo]) / (hi - lo);
		let frames = 0;
		for (const c of group) frames += c.b - c.a;
		for (let L = -150; L <= R; L++) {
			let v = 0;
			for (const c of group) v += sum[c.b + L] - sum[c.a + L];
			corr[L + R] = v - mu * frames;
		}
		let best = 0;
		let mean = 0;
		for (let k = 0; k < corr.length; k++) {
			mean += corr[k];
			if (corr[k] > corr[best]) best = k;
		}
		mean /= corr.length;
		let v2 = 0;
		for (let k = 0; k < corr.length; k++) v2 += (corr[k] - mean) ** 2;
		const z = (corr[best] - mean) / (Math.sqrt(v2 / corr.length) || 1);
		const atEdge = Math.abs(best - R) >= 145;
		out.push({
			offset: z >= LOCAL_MIN_Z && !atEdge ? (best - R) * FRAME : null,
			size: group.length
		});
	}
	return out;
}
/**
* Share (0..1) of the dialogue lines that land on the voice with this timing.
*
* Lines are checked in groups of ~20 consecutive cues: for each group the voice
* is searched locally (±3 s). A uniform delay up to 0.3 s is accepted; a group
* counts as synced when it is within 0.35 s of that common delay. Groups with no
* clear voice (music, silence) are left out, unless that is most of the film.
*/
function syncQuality(speech, cues, timing) {
	const dialogue = cues.filter(isDialogue);
	const groups = localOffsets(speech, dialogue, timing);
	if (groups.length < 3) return null;
	const total = groups.reduce((a, g) => a + g.size, 0);
	const locked = groups.filter((g) => g.offset !== null);
	const lockedLines = locked.reduce((a, g) => a + g.size, 0);
	if (locked.length < 3) return null;
	const sorted = locked.map((g) => g.offset).sort((a, b) => a - b);
	const median = sorted[Math.floor(sorted.length / 2)];
	const center = Math.max(-.3, Math.min(ACCEPTED_DELAY, median));
	const ok = locked.filter((g) => Math.abs(g.offset - center) <= LOCAL_TOLERANCE).reduce((a, g) => a + g.size, 0);
	const duration = speech.length * FRAME;
	const inside = dialogue.filter((c) => c.start * timing.scale + timing.offset >= 0 && c.end * timing.scale + timing.offset <= duration).length;
	const coverage = dialogue.length ? inside / dialogue.length : 0;
	return ok / lockedLines * Math.min(1, lockedLines / (.5 * total)) * Math.min(1, coverage / .9);
}
/**
* Quality as downloaded vs. after auto-sync, both 0..1 (share of lines on the voice),
* and the timing to use: auto-sync never makes a file worse than it already is.
*/
function beforeAfter(speech, cues, best) {
	const found = {
		offset: best.offset,
		scale: best.scale
	};
	const b = syncQuality(speech, cues, {
		offset: 0,
		scale: 1
	});
	const a = syncQuality(speech, cues, best);
	const after = a ?? best.confidence;
	const before = b ?? (Math.abs(best.offset) < .15 && best.scale === 1 ? after : 0);
	if (a !== null && b !== null && b >= a) return {
		before,
		after: before,
		timing: {
			offset: 0,
			scale: 1
		}
	};
	return {
		before,
		after,
		timing: found
	};
}
/**
* Finds the timing (offset + framerate scale) that best aligns `cues` with
* the speech signal. `maxShift` bounds the searched offset, in seconds.
*/
function findAlignment(speech, cues, opts = {}) {
	const frames = speech.length;
	const scales = opts.scales ?? SCALE_CANDIDATES;
	if (frames < 10 || cues.length === 0) return {
		offset: 0,
		scale: 1,
		confidence: 0,
		score: 0
	};
	const lastCue = cues[cues.length - 1].end * Math.max(...scales);
	const subFrames = Math.ceil(lastCue / FRAME) + 1;
	const maxLag = Math.round(Math.min(opts.maxShift ?? 900, Math.max(frames, subFrames) * FRAME) / FRAME);
	const n = nextPow2(Math.max(frames, subFrames) + maxLag + 1);
	const A = spectrumOf(speech, n);
	let best = {
		lag: 0,
		scale: 1,
		value: -1e400,
		corr: /* @__PURE__ */ new Float64Array(0),
		norm: 1
	};
	for (let idx = 0; idx < scales.length; idx += 2) {
		const pair = scales.slice(idx, idx + 2);
		const results = crossCorrelate(A, pair.map((scale) => subtitleSignal(cues, scale, subFrames)), n, maxLag);
		pair.forEach((scale, j) => {
			const { corr, norm } = results[j];
			const bias = scale === 1 ? 1.02 : 1;
			for (let i = 0; i < corr.length; i++) {
				const v = corr[i] / norm * bias;
				if (v > best.value) best = {
					lag: i - maxLag,
					scale,
					value: v,
					corr,
					norm
				};
			}
			opts.onProgress?.((idx + j + 1) / scales.length);
		});
	}
	const { corr, norm } = best;
	const i0 = best.lag + maxLag;
	let frac = 0;
	if (i0 > 0 && i0 < corr.length - 1) {
		const y0 = corr[i0 - 1], y1 = corr[i0], y2 = corr[i0 + 1];
		const d = y0 - 2 * y1 + y2;
		if (d < 0) frac = Math.max(-.5, Math.min(.5, .5 * (y0 - y2) / d));
	}
	const peak = corr[i0] / norm;
	let mean = 0;
	for (let i = 0; i < corr.length; i++) mean += corr[i];
	mean /= corr.length;
	let varSum = 0;
	for (let i = 0; i < corr.length; i++) varSum += (corr[i] - mean) ** 2;
	const std = Math.sqrt(varSum / corr.length) || 1;
	const guard = Math.round(3 / FRAME);
	let second = -1e400;
	for (let i = 0; i < corr.length; i++) if (Math.abs(i - i0) > guard && corr[i] > second) second = corr[i];
	const z = (corr[i0] - mean) / std;
	const separation = z - (second - mean) / std;
	const confidence = Math.max(0, Math.min(1, separation / 6)) * Math.max(0, Math.min(1, (z - 3) / 5));
	return {
		offset: (best.lag + frac) * FRAME,
		scale: best.scale,
		confidence,
		score: peak
	};
}
Object.defineProperty(exports, "FRAME", {
	enumerable: true,
	get: function() {
		return FRAME;
	}
});
Object.defineProperty(exports, "beforeAfter", {
	enumerable: true,
	get: function() {
		return beforeAfter;
	}
});
Object.defineProperty(exports, "findAlignment", {
	enumerable: true,
	get: function() {
		return findAlignment;
	}
});
Object.defineProperty(exports, "speechSignal", {
	enumerable: true,
	get: function() {
		return speechSignal;
	}
});
