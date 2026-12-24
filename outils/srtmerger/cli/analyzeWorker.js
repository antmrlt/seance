let node_worker_threads = require("node:worker_threads");
const require_syncCore = require("./syncCore-D_vQPWh_.js");
// src/main/analyzeWorker.ts
var speech = require_syncCore.speechSignal(node_worker_threads.workerData.energy);
node_worker_threads.parentPort.on("message", (m) => {
	try {
		const best = require_syncCore.findAlignment(speech, m.cues);
		const { before, after, timing } = require_syncCore.beforeAfter(speech, m.cues, best);
		node_worker_threads.parentPort.postMessage({
			id: m.id,
			ok: true,
			timing,
			before,
			after
		});
	} catch (e) {
		node_worker_threads.parentPort.postMessage({
			id: m.id,
			ok: false,
			error: String(e)
		});
	}
});
