//#region src/loaders/cad/cadAssets.ts
var cadBaseUrl = new URL("occt/", import.meta.url).href;
function configureCadAssets(options) {
	const base = options.baseUrl.endsWith("/") ? options.baseUrl : `${options.baseUrl}/`;
	const documentBase = typeof location === "undefined" ? import.meta.url : location.href;
	cadBaseUrl = new URL(base, documentBase).href;
}
function cadAssetUrl(fileName) {
	return new URL(fileName, cadBaseUrl).href;
}
//#endregion
//#region src/loaders/files/formats.ts
var EXTENSION_TO_FORMAT = {
	vtp: "vtp",
	stl: "stl",
	obj: "obj",
	gltf: "gltf",
	glb: "gltf",
	"3mf": "3mf",
	step: "step",
	stp: "step",
	iges: "iges",
	igs: "iges",
	brep: "brep"
};
var ACCEPTED_EXTENSIONS = Object.keys(EXTENSION_TO_FORMAT).map((ext) => `.${ext}`);
function detectFormat(fileName) {
	const dot = fileName.lastIndexOf(".");
	if (dot < 0) return null;
	return EXTENSION_TO_FORMAT[fileName.slice(dot + 1).toLowerCase()] ?? null;
}
/** Files the user drops that we know how to open. Companions (.mtl, textures, .bin) are not primaries. */
function primaryFiles(files) {
	return files.filter((file) => detectFormat(file.name) !== null);
}
//#endregion
//#region src/data/lifecycle/cadCache.ts
var SESSION_CACHE_LIMIT = 100663296;
var recentStep = null;
function cachedStep(key) {
	return recentStep?.key === key ? recentStep.buffers : void 0;
}
function cacheStep(key, buffers) {
	const arrays = /* @__PURE__ */ new Set();
	for (const { position, normal, index, faceRanges, colors } of buffers.meshes) {
		arrays.add(position.buffer);
		arrays.add(faceRanges.buffer);
		if (colors) arrays.add(colors.buffer);
		if (normal !== null) arrays.add(normal.buffer);
		if (index !== null) arrays.add(index.buffer);
	}
	for (const { index } of buffers.batches) arrays.add(index.buffer);
	let bytes = 0;
	for (const array of arrays) bytes += array.byteLength;
	recentStep = bytes <= SESSION_CACHE_LIMIT ? {
		key,
		buffers
	} : null;
}
//#endregion
//#region src/data/lifecycle/fileFingerprint.ts
var fingerprints = /* @__PURE__ */ new WeakMap();
/** Record the verified digest when an importer hashes the same immutable File in a worker. */
function rememberFileFingerprint(file, fingerprint) {
	fingerprints.set(file, fingerprint);
}
//#endregion
//#region src/loaders/cad/step.ts
/** OpenCascade tessellation quality. Coarser settings are what keeps big assemblies usable. */
var CAD_QUALITY_PRESETS = {
	fast: {
		label: "快速（大装配体）",
		linearDeflectionType: "absolute_value",
		linearDeflection: 1,
		angularDeflection: 1
	},
	standard: {
		label: "标准",
		linearDeflectionType: "absolute_value",
		linearDeflection: .2,
		angularDeflection: .5
	},
	fine: {
		label: "精细（小零件）",
		linearDeflectionType: "absolute_value",
		linearDeflection: .05,
		angularDeflection: .3
	}
};
/** @entry Decode to typed arrays. Consumers borrow immutable buffers; cancelling terminates the worker. */
async function readCadSurface(request) {
	const parts = [];
	const data = {
		format: request.format,
		parts,
		warnings: [],
		sourceUnit: request.format === "brep" ? {
			label: "未知（BREP 无可靠单位）",
			mmPerUnit: null
		} : {
			label: "毫米 mm（CAD 导入器输出）",
			mmPerUnit: 1
		}
	};
	const buffers = await readCadMeshes(request, parts, (chunk, batches) => {
		if (chunk.length) request.onParts?.(data, chunk, batches);
	});
	request.signal.throwIfAborted();
	if (!buffers.meshes.length) throw new Error("OpenCascade 没有产出任何网格（文件可能不是实体/曲面模型）");
	data.parts = buffers.meshes;
	data.warnings = collectEngineWarnings(buffers.logs);
	return {
		data,
		batches: buffers.batches
	};
}
function readCadMeshes({ file, format, quality, report, signal, forViewer, onParts }, streamed, append) {
	signal.throwIfAborted();
	return new Promise((resolve, reject) => {
		const worker = new Worker(cadAssetUrl("step-worker.js"));
		const logs = [];
		let ticker = null;
		let finished = false;
		let cacheKey = null;
		const packed = [];
		function stopTicker() {
			if (ticker !== null) window.clearInterval(ticker);
			ticker = null;
		}
		function finish(run) {
			if (finished) return;
			finished = true;
			stopTicker();
			signal.removeEventListener("abort", cancel);
			worker.terminate();
			run();
		}
		const cancel = () => finish(() => reject(signal.reason));
		signal.addEventListener("abort", cancel, { once: true });
		worker.onerror = (event) => finish(() => reject(/* @__PURE__ */ new Error(`CAD 解析线程失败：${event.message}`)));
		worker.onmessageerror = () => finish(() => reject(/* @__PURE__ */ new Error("无法读取 CAD 解析结果")));
		worker.onmessage = ({ data }) => {
			if (finished) return;
			if (data.type === "chunk") {
				const offset = streamed.length;
				for (const mesh of data.meshes) streamed.push(mesh);
				for (const batch of data.batches) packed.push({
					...batch,
					members: batch.members.map((i) => i + offset)
				});
				try {
					append(data.meshes, data.batches);
					stopTicker();
					report({
						ratio: null,
						label: `已生成 ${streamed.length} 个部件…`
					});
				} catch (error) {
					finish(() => reject(error));
				}
			} else if (data.type === "done") {
				const buffers = streamed.length ? {
					meshes: streamed,
					batches: packed,
					logs
				} : {
					meshes: data.meshes,
					batches: data.batches ?? [],
					logs
				};
				if (cacheKey !== null) cacheStep(cacheKey, buffers);
				finish(() => resolve(buffers));
			} else if (data.type === "error") finish(() => reject(new Error(data.error)));
			else if (data.type === "log") logs.push(data.text);
			else if (data.type === "fingerprint") {
				rememberFileFingerprint(file, data.fingerprint);
				cacheKey = `${quality}:${data.fingerprint}`;
				const buffers = cachedStep(cacheKey);
				if (buffers) {
					report({
						ratio: 1,
						label: "从本页缓存恢复网格"
					});
					finish(() => resolve(buffers));
				} else worker.postMessage({ type: "cache-miss" });
			} else if (data.type === "progress") {
				stopTicker();
				const { stage, ratio, label } = data;
				report({
					ratio,
					label: stage === "transfer" || stage === "tessellate" ? `${label}…` : label
				});
				if (stage !== "transfer" && stage !== "tessellate") return;
				const start = performance.now();
				ticker = window.setInterval(() => {
					const seconds = Math.max(1, Math.round((performance.now() - start) / 1e3));
					report({
						ratio: null,
						label: `${label}… 已用 ${seconds}s${stage === "tessellate" && seconds >= 12 && quality !== "fast" ? " · 可取消后改用「快速」精度" : ""}`
					});
				}, 1e3);
			}
		};
		try {
			const params = format === "brep" ? CAD_QUALITY_PRESETS[quality] : {
				...CAD_QUALITY_PRESETS[quality],
				linearUnit: "millimeter"
			};
			const streamParts = !!onParts && forViewer && format === "step" && file.size >= 67108864;
			worker.postMessage({
				file,
				format,
				params,
				forViewer,
				streamParts,
				cacheRevision: void 0
			});
		} catch (error) {
			finish(() => reject(error));
		}
	});
}
/** OCCT complains about recoverable import problems on stderr; surface the first few. */
function collectEngineWarnings(logs) {
	const unique = [...new Set(logs.map((line) => line.trim()).filter((line) => line.length > 0))];
	const warnings = unique.slice(0, 3).map((line) => `CAD 引擎提示：${line}`);
	if (unique.length > 3) warnings.push(`CAD 引擎另有 ${unique.length - 3} 条提示（已折叠）`);
	return warnings;
}
//#endregion
//#region src/loaders/mesh/stl.ts
/** @entry The worker owns the file read and decode. Cancellation terminates it; the caller owns transferred arrays. */
function readStl(file, signal) {
	signal.throwIfAborted();
	return new Promise((resolve, reject) => {
		const worker = new Worker(new URL(
			/* @vite-ignore */
			new URL("assets/stl.worker-DkDfuJeV.js", import.meta.url).href,
			"" + import.meta.url
		), { type: "module" });
		const close = () => {
			signal.removeEventListener("abort", abort);
			worker.terminate();
		};
		const abort = () => {
			close();
			reject(signal.reason);
		};
		signal.addEventListener("abort", abort, { once: true });
		worker.onmessage = ({ data }) => {
			close();
			if (data.ok) resolve(data.data);
			else reject(new Error(data.error));
		};
		worker.onerror = (event) => {
			close();
			reject(new Error(event.message));
		};
		worker.onmessageerror = () => {
			close();
			reject(/* @__PURE__ */ new Error("无法读取 STL 数据"));
		};
		try {
			worker.postMessage(file);
		} catch (error) {
			close();
			reject(error);
		}
	});
}
//#endregion
//#region src/loaders/results/vtp.ts
/** @entry The worker owns XML parsing. Abort terminates it; successful buffers transfer to the caller. */
function readVtp(file, signal, forDisplay = false) {
	signal.throwIfAborted();
	return new Promise((resolve, reject) => {
		const worker = new Worker(new URL(
			/* @vite-ignore */
			new URL("assets/vtp.worker-B8e7XX0W.js", import.meta.url).href,
			"" + import.meta.url
		), { type: "module" });
		const close = () => {
			signal.removeEventListener("abort", abort);
			worker.terminate();
		};
		const abort = () => {
			close();
			reject(signal.reason);
		};
		signal.addEventListener("abort", abort, { once: true });
		worker.onmessage = ({ data }) => {
			close();
			if (data.ok) resolve(data.surface);
			else reject(new Error(data.error));
		};
		worker.onerror = (event) => {
			close();
			reject(new Error(event.message));
		};
		worker.onmessageerror = () => {
			close();
			reject(/* @__PURE__ */ new Error("无法读取压力场"));
		};
		try {
			worker.postMessage({
				file,
				forDisplay
			});
		} catch (error) {
			close();
			reject(error);
		}
	});
}
//#endregion
//#region src/lib/readSurfaceData.ts
/** @entry Decode STL, CAD or pressure PolyData directly to CPU arrays using local workers. */
async function readSurfaceData(file, options = {}) {
	const format = detectFormat(file.name);
	const signal = options.signal ?? new AbortController().signal;
	if (format === "stl") return readStl(file, signal);
	if (format === "vtp") return (await readVtp(file, signal)).data;
	if (format !== "step" && format !== "iges" && format !== "brep") throw new Error("此数据入口支持 STL、STEP、IGES、BREP 和 VTP");
	return (await readCadSurface({
		file,
		format,
		quality: options.quality ?? "standard",
		signal,
		forViewer: false,
		report: () => {}
	})).data;
}
//#endregion
//#region src/postprocessing/fields/pressure.ts
/** @entry Sample a source triangle. Validate off-surface coordinates for external queries; GPU picks already supply a hit. */
function probePressure(part, triangle, point, requireOnSurface = false) {
	const field = part.pressure;
	const count = part.index?.length ?? part.position.length / 3;
	if (!field || !Number.isInteger(triangle) || triangle < 0 || triangle * 3 + 2 >= count) return null;
	if (!requireOnSurface && field.association === "cell") return field.values[triangle];
	const offset = triangle * 3;
	const a = part.index?.[offset] ?? offset;
	const b = part.index?.[offset + 1] ?? offset + 1;
	const c = part.index?.[offset + 2] ?? offset + 2;
	const positions = part.position;
	let uu = 0, uv = 0, vv = 0, wu = 0, wv = 0;
	for (let axis = 0; axis < 3; axis++) {
		const origin = positions[3 * a + axis];
		const u = positions[3 * b + axis] - origin;
		const v = positions[3 * c + axis] - origin;
		const w = point[axis] - origin;
		uu += u * u;
		uv += u * v;
		vv += v * v;
		wu += w * u;
		wv += w * v;
	}
	const area = uu * vv - uv * uv;
	if (!(area > Number.EPSILON * uu * vv)) return null;
	const bWeight = (wu * vv - wv * uv) / area;
	const cWeight = (wv * uu - wu * uv) / area;
	if (requireOnSurface) {
		const tolerance = 1e-6;
		if (Math.min(bWeight, cWeight, 1 - bWeight - cWeight) < -1e-6) return null;
		const maxDistance = tolerance * Math.sqrt(Math.max(uu, vv));
		for (let axis = 0; axis < 3; axis++) {
			const origin = positions[3 * a + axis];
			const projected = origin + bWeight * (positions[3 * b + axis] - origin) + cWeight * (positions[3 * c + axis] - origin);
			if (Math.abs(point[axis] - projected) > maxDistance) return null;
		}
		if (field.association === "cell") return field.values[triangle];
	}
	const wb = Math.max(0, bWeight);
	const wc = Math.max(0, cWeight);
	const wa = Math.max(0, 1 - wb - wc);
	return (wa * field.values[a] + wb * field.values[b] + wc * field.values[c]) / (wa + wb + wc);
}
//#endregion
export { CAD_QUALITY_PRESETS as a, detectFormat as c, readStl as i, primaryFiles as l, readSurfaceData as n, readCadSurface as o, readVtp as r, ACCEPTED_EXTENSIONS as s, probePressure as t, configureCadAssets as u };

//# sourceMappingURL=pressure-D2xyNUVf.js.map