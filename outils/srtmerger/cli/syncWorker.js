let node_worker_threads = require("node:worker_threads");
const require_syncCore = require("./syncCore-D_vQPWh_.js");
// src/main/syncWorker.ts
var { energy, cues } = node_worker_threads.workerData;
var speech = require_syncCore.speechSignal(energy);
var result = require_syncCore.findAlignment(speech, cues, { onProgress: (r) => node_worker_threads.parentPort.postMessage({
	type: "progress",
	ratio: r
}) });
var ba = require_syncCore.beforeAfter(speech, cues, result);
result.offset = ba.timing.offset;
result.scale = ba.timing.scale;
result.confidence = ba.after;
node_worker_threads.parentPort.postMessage({
	type: "done",
	result
});
