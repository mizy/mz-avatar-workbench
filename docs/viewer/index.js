import { a as CAD_QUALITY_PRESETS, c as detectFormat, i as readStl, l as primaryFiles, n as readSurfaceData, o as readCadSurface, r as readVtp, s as ACCEPTED_EXTENSIONS, t as probePressure, u as configureCadAssets } from "./pressure-D2xyNUVf.js";
import * as THREE from "three/webgpu";
import { DirectionalLight, Group, HemisphereLight, LoadingManager } from "three/webgpu";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { ThreeMFLoader } from "three/addons/loaders/3MFLoader.js";
import { strFromU8, unzipSync } from "three/addons/libs/fflate.module.js";
import { attribute, color, float, instanceIndex, materialColor, max, min, mix, mrt, output, pass, positionView, reference, renderOutput, uint, uniform, uv, vec2, vec3, vec4, vertexIndex } from "three/tsl";
import { LineSegments2 } from "three/addons/lines/webgpu/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ArcballControls } from "three/addons/controls/ArcballControls.js";
import { TrackballControls } from "three/addons/controls/TrackballControls.js";
//#region src/renderer/frames/createRenderer.ts
var ViewerRenderer = class extends THREE.Renderer {
	pickDevice;
	library = new THREE.StandardNodeLibrary();
	isWebGPURenderer = true;
	inManualFrame = false;
	get clock() {
		return this._animation;
	}
	constructor(canvas, pickDevice) {
		const options = {
			canvas,
			antialias: true,
			alpha: false
		};
		super(new THREE.WebGPUBackend({
			...options,
			device: pickDevice
		}), options);
		this.pickDevice = pickDevice;
	}
	async init() {
		const first = !this.initialized;
		await super.init();
		if (first && !this.getAnimationLoop()) this.clock.stop();
		return this;
	}
	manualFrame(draw) {
		if (!this.initialized || this.inManualFrame || this.getAnimationLoop() || this.xr.isPresenting) return draw();
		this.inManualFrame = true;
		try {
			this.clock.start();
			return draw();
		} finally {
			this.inManualFrame = false;
			if (!this.getAnimationLoop()) this.clock.stop();
		}
	}
	render(scene, camera) {
		this.manualFrame(() => super.render(scene, camera));
	}
	compute(...args) {
		return this.manualFrame(() => super.compute(...args));
	}
	async setAnimationLoop(callback) {
		if (!this.initialized) await this.init();
		if (callback && !this.getAnimationLoop() && !this.inManualFrame && !this.xr.isPresenting) this.clock.start();
		const result = super.setAnimationLoop(callback);
		if (!callback && !this.inManualFrame && !this.xr.isPresenting) this.clock.stop();
		return result;
	}
	async dispose() {
		await super.dispose();
		this.pickDevice?.destroy();
	}
};
async function nativePickDevice() {
	const adapter = await navigator.gpu.requestAdapter();
	if (!adapter?.features.has("primitive-index")) return void 0;
	const features = Array.from(adapter.features).filter((name) => !name.startsWith("chromium-"));
	return adapter.requestDevice({ requiredFeatures: features });
}
var WebGPUUnavailableError = class extends Error {
	constructor(cause) {
		super("WebGPU is unavailable. Use a WebGPU-capable browser with graphics acceleration enabled.", { cause });
		this.name = "WebGPUUnavailableError";
	}
};
/** @entry Create a viewer renderer using the WebGPU backend. */
async function createRenderer(canvas) {
	if (globalThis.navigator?.gpu === void 0) throw new WebGPUUnavailableError();
	const device = await nativePickDevice().catch(() => void 0);
	const renderer = new ViewerRenderer(canvas, device);
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.15;
	try {
		await renderer.init();
		return renderer;
	} catch (error) {
		device?.destroy();
		throw new WebGPUUnavailableError(error);
	}
}
//#endregion
//#region src/loaders/mesh/companions.ts
function createFileBundle(files) {
	return {
		files,
		byName: new Map(files.map((file) => [file.name.toLowerCase(), file]))
	};
}
/** @entry OBJ and glTF share local companion resolution and its temporary URL lifetime. */
async function loadWithFiles(bundle, warnings, load) {
	const urls = /* @__PURE__ */ new Map();
	const manager = new LoadingManager();
	const complete = new Promise((resolve) => {
		manager.onLoad = resolve;
	});
	manager.itemStart("local-model");
	manager.setURLModifier((url) => {
		if (/^(data:|blob:)/i.test(url)) return url;
		const name = decodeURIComponent(url.split("/").pop() ?? url).toLowerCase();
		const file = bundle.byName.get(name);
		if (!file) return url;
		let local = urls.get(file);
		if (!local) {
			local = URL.createObjectURL(file);
			urls.set(file, local);
		}
		return local;
	});
	manager.onError = (url) => {
		const file = [...urls].find(([, local]) => local === url)?.[0];
		warnings.push(`伴随文件加载失败：${file?.name ?? decodeURIComponent(url.split("/").pop() ?? url)}`);
	};
	try {
		return await load(manager);
	} finally {
		manager.itemEnd("local-model");
		await complete;
		for (const url of urls.values()) URL.revokeObjectURL(url);
	}
}
//#endregion
//#region src/renderer/geometry/materials.ts
/**
* Shared surface material for formats that carry no material data (STL, OBJ without
* .mtl, OpenCascade meshes without color).
*/
function createDefaultModelMaterial() {
	return new THREE.MeshStandardMaterial({
		color: 12174290,
		metalness: .08,
		roughness: .55,
		side: THREE.DoubleSide
	});
}
function createCadFaceMaterial(color) {
	const material = createDefaultModelMaterial();
	material.color.setRGB(...color);
	material.roughness = .76;
	material.metalness = 0;
	return material;
}
//#endregion
//#region src/loaders/mesh/obj.ts
/**
* OBJ carries no material data by itself: the .mtl file and the textures it references
* are separate files. We resolve every referenced path through a LoadingManager URL
* modifier that maps basenames onto object URLs of the files the user dropped.
* Sibling files that were not dropped show up as a warning instead of a silent blank surface.
*/
async function loadObj(objFile, bundle, createDefaultModelMaterial) {
	const warnings = [];
	return loadWithFiles(bundle, warnings, async (manager) => {
		const objText = await objFile.text();
		const objBaseName = stripExtension(objFile.name);
		const mtlFile = bundle.byName.get(`${objBaseName}.mtl`.toLowerCase()) ?? (bundle.files.length === 2 ? bundle.files.find((f) => f.name.toLowerCase().endsWith(".mtl")) : void 0);
		let materials = null;
		if (mtlFile !== void 0) materials = new MTLLoader(manager).parse(await mtlFile.text(), "");
		else warnings.push("没有找到同名 .mtl，已用默认材质显示（贴图请和 .obj / .mtl 一起拖入）");
		const objLoader = new OBJLoader(manager);
		if (materials !== null) objLoader.setMaterials(materials);
		const root = objLoader.parse(objText);
		let meshCount = 0;
		root.traverse((child) => {
			if (child.isMesh !== true) return;
			const mesh = child;
			meshCount += 1;
			const geometry = mesh.geometry;
			if (geometry.getAttribute("normal") === void 0) geometry.computeVertexNormals();
			geometry.computeBoundingBox();
			if (mesh.material === void 0 || mesh.material === null) mesh.material = createDefaultModelMaterial();
		});
		if (meshCount === 0) throw new Error(`${objFile.name} 里没有可显示的网格（需要面数据 f ...）`);
		return {
			format: "obj",
			root,
			sourceUnit: {
				label: "未知（OBJ 未声明单位）",
				mmPerUnit: null
			},
			warnings
		};
	});
}
function stripExtension(name) {
	const dot = name.lastIndexOf(".");
	return dot <= 0 ? name : name.slice(0, dot);
}
//#endregion
//#region src/loaders/mesh/gltf.ts
async function loadGltf(buffer, fileName, renderer, bundle) {
	const warnings = [];
	const dracoLoader = new DRACOLoader();
	const ktx2Loader = new KTX2Loader();
	try {
		ktx2Loader.detectSupport(renderer);
	} catch (error) {
		warnings.push(`KTX2 检测失败，压缩贴图可能不显示：${describeError(error)}`);
	}
	return loadWithFiles(bundle, warnings, async (manager) => {
		const loader = new GLTFLoader(manager);
		loader.setDRACOLoader(dracoLoader);
		loader.setKTX2Loader(ktx2Loader);
		loader.setMeshoptDecoder(MeshoptDecoder);
		try {
			const gltf = await loader.parseAsync(buffer, "");
			let meshCount = 0;
			gltf.scene.traverse((child) => {
				if (child.isMesh === true) {
					meshCount += 1;
					child.geometry.computeBoundingBox();
				}
			});
			if (meshCount === 0) warnings.push(`${fileName} 里没有网格（可能只有相机/灯光/动画）`);
			gltf.scene.scale.multiplyScalar(1e3);
			return {
				format: "gltf",
				root: gltf.scene,
				sourceUnit: {
					label: "米 m（glTF 规范）",
					mmPerUnit: 1e3
				},
				warnings
			};
		} finally {
			dracoLoader.dispose();
			ktx2Loader.dispose();
		}
	});
}
function describeError(error) {
	if (error instanceof Error) return error.message;
	return String(error);
}
//#endregion
//#region src/loaders/mesh/three-mf.ts
/**
* 3MF declares its own unit on `<model unit="…">`, but three's loader only stores that attribute:
* the geometry arrives in file units. The stage reads every length as millimetres, so the declared
* unit has to be applied here or an inch file would report a 25.4× larger part.
*/
var UNIT_TO_MM = {
	micron: .001,
	millimeter: 1,
	centimeter: 10,
	inch: 25.4,
	foot: 304.8,
	meter: 1e3
};
var MODEL_PART = "3D/3dmodel.model";
async function loadThreeMf(buffer, fileName) {
	const warnings = [];
	const source = declaredUnit(buffer);
	const scale = source === null ? void 0 : UNIT_TO_MM[source.name];
	if (scale === void 0) warnings.push(`${fileName} 的源单位无法确认，尺寸按文件坐标显示`);
	else if (scale !== 1) warnings.push(`${fileName} 声明单位 ${source?.name}，尺寸已折算为毫米（×${scale}）`);
	const root = new ThreeMFLoader().parse(buffer);
	let meshes = 0;
	root.traverse((child) => {
		if (child.isMesh === true) meshes += 1;
	});
	if (meshes === 0) warnings.push(`${fileName} 里没有网格（3MF 可能只包含组建或晶格）`);
	if (scale !== void 0 && scale !== 1) {
		root.scale.setScalar(scale);
		root.updateMatrixWorld(true);
	}
	return {
		format: "3mf",
		root,
		sourceUnit: {
			label: scale === void 0 ? "未知（无法读取 3MF 单位）" : `${source?.name}（3MF ${source?.declared ? "声明" : "默认"}）`,
			mmPerUnit: scale ?? null
		},
		warnings
	};
}
/**
* Reads the declared unit straight out of the package. fflate's filter keeps the work on the
* central directory plus the one XML part instead of inflating every mesh in the archive.
*/
function declaredUnit(buffer) {
	try {
		const part = unzipSync(new Uint8Array(buffer), { filter: (entry) => entry.name === MODEL_PART })[MODEL_PART];
		if (part === void 0) return null;
		const head = strFromU8(part.subarray(0, 2048));
		const modelTag = /<model\b[^>]*>/.exec(head)?.[0] ?? /<model\b[^>]*>/.exec(strFromU8(part))?.[0];
		if (modelTag === void 0) return null;
		const name = parseUnit(modelTag);
		return {
			name: name ?? "millimeter",
			declared: name !== null
		};
	} catch {
		return null;
	}
}
function parseUnit(xml) {
	return /<model\b[^>]*\bunit\s*=\s*["']([^"']+)["']/.exec(xml)?.[1] ?? null;
}
//#endregion
//#region src/postprocessing/presentation/pressureScale.ts
var PRESSURE_COLORS = [
	"#2854a7",
	"#f4f3e8",
	"#bc302d"
];
//#endregion
//#region src/renderer/fields/pressureMesh.ts
/** @entry Interpolate the scalar first, then apply the legend's transfer function per fragment. */
function createPressureMesh(part, display) {
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.BufferAttribute(display.positions, 3));
	geometry.setAttribute("normal", new THREE.BufferAttribute(display.normals, 3));
	geometry.setAttribute("pressureFraction", new THREE.BufferAttribute(display.fractions, 1));
	if (display.indices) geometry.setIndex(new THREE.BufferAttribute(display.indices, 1));
	const t = attribute("pressureFraction", "float");
	const [low, mid, high] = PRESSURE_COLORS.map((stop) => color(new THREE.Color(stop)));
	const material = new THREE.MeshBasicNodeMaterial({
		side: THREE.DoubleSide,
		toneMapped: false
	});
	material.colorNode = mix(mix(low, mid, t.mul(2).clamp()), high, t.mul(2).sub(1).clamp());
	const mesh = new THREE.Mesh(geometry, material);
	mesh.name = part.name;
	return mesh;
}
//#endregion
//#region src/renderer/frames/dispose.ts
/** @entry Release resources owned by an imported root, including shared textures only once. */
function disposeObject(root) {
	const geometries = /* @__PURE__ */ new Set();
	const materials = /* @__PURE__ */ new Set();
	const textures = /* @__PURE__ */ new Set();
	const bitmaps = /* @__PURE__ */ new Set();
	root.traverse((child) => {
		const mesh = child;
		if (mesh.isMesh || child.isLineSegments || child.isPoints) {
			geometries.add(mesh.geometry);
			for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
		}
	});
	for (const material of materials) {
		for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
		material.dispose();
	}
	for (const texture of textures) {
		const images = Array.isArray(texture.image) ? texture.image : [texture.image];
		for (const image of images) if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) bitmaps.add(image);
		texture.dispose();
	}
	for (const bitmap of bitmaps) bitmap.close();
	for (const geometry of geometries) geometry.dispose();
}
//#endregion
//#region src/renderer/fields/pressureSurface.ts
/** Bind the worker-prepared field presentation; original values stay in the dataset. */
function renderPressureSurface({ data, display }, signal) {
	signal.throwIfAborted();
	const root = new Group();
	try {
		for (const [index, part] of data.parts.entries()) root.add(createPressureMesh(part, display[index]));
		return {
			format: data.format,
			sourceUnit: data.sourceUnit,
			warnings: data.warnings,
			root,
			data
		};
	} catch (error) {
		disposeObject(root);
		throw error;
	}
}
//#endregion
//#region src/data/arrays/cadFaces.ts
var byPart = /* @__PURE__ */ new WeakMap();
/** @entry Decode compact CAD face metadata once per CPU part, shared by render and analysis consumers. */
function faceSpans(part) {
	const cached = byPart.get(part);
	if (cached) return cached;
	const faces = part.faceRanges;
	const triangles = (part.index?.length ?? part.position.length / 3) / 3;
	const spans = [];
	let previous = -1;
	for (let offset = 0; offset + 1 < faces.length; offset += 2) {
		const first = faces[offset];
		const last = faces[offset + 1];
		if (first <= previous || last < first || last >= triangles) continue;
		spans.push({
			start: first * 3,
			count: (last - first + 1) * 3
		});
		previous = last;
	}
	byPart.set(part, spans);
	return spans;
}
function findFace(faces, triangle) {
	if (!Number.isInteger(triangle) || triangle < 0) return null;
	const offset = triangle * 3;
	let low = 0;
	let high = faces.length - 1;
	while (low <= high) {
		const middle = low + high >>> 1;
		const span = faces[middle];
		if (offset < span.start) high = middle - 1;
		else if (offset >= span.start + span.count) low = middle + 1;
		else return span;
	}
	return null;
}
//#endregion
//#region src/renderer/geometry/cadFaces.ts
var cpuPart = /* @__PURE__ */ new WeakMap();
var closedOutward = /* @__PURE__ */ new WeakSet();
function noteClosedCadSurface(geometry) {
	closedOutward.add(geometry);
}
function isClosedCadSurface(geometry) {
	return closedOutward.has(geometry);
}
function bindCadPart(geometry, part) {
	cpuPart.set(geometry, part);
}
function cadFaceSpans(geometry) {
	const part = cpuPart.get(geometry);
	const spans = part && faceSpans(part);
	return spans?.length ? spans : null;
}
function cadFaceAt(geometry, triangle) {
	const spans = cadFaceSpans(geometry);
	return spans && triangle !== null ? findFace(spans, triangle) : null;
}
//#endregion
//#region src/renderer/geometry/cadBatches.ts
var batchesByRoot = /* @__PURE__ */ new WeakMap();
function registerCadBatches(root, batches) {
	if (batches.length > 0) batchesByRoot.set(root, batches);
}
/** The stage takes the packed indices once it owns the model. */
function takeCadBatches(root) {
	const batches = batchesByRoot.get(root);
	batchesByRoot.delete(root);
	return batches ?? [];
}
//#endregion
//#region src/renderer/geometry/surfaceAdapter.ts
function adapt(data, root) {
	return {
		format: data.format,
		sourceUnit: data.sourceUnit,
		warnings: data.warnings,
		root,
		data
	};
}
/** @entry Materialize decoded chunks and keep their mesh identities through the final frame. */
function createCadSceneAdapter(onParts, shareMaterials) {
	const partial = new THREE.Group();
	const materials = /* @__PURE__ */ new Map();
	function append(source, chunk, batches) {
		const added = [];
		for (const part of chunk) {
			const mesh = buildMesh(part, materials);
			if (mesh) {
				partial.add(mesh);
				added.push(mesh);
			}
		}
		if (added.length) {
			registerCadBatches(partial, batches);
			onParts?.(adapt(source, partial), added);
		}
	}
	return {
		onParts: onParts && append,
		async finish(data, batches, signal) {
			signal.throwIfAborted();
			if (partial.children.length) return adapt(data, partial);
			return renderSurface(data, signal, shareMaterials, batches);
		}
	};
}
/** @entry Materialize CPU-owned geometry without copying CAD vertex buffers. */
async function renderSurface(data, signal, forViewer, batches = []) {
	const root = await buildGroup(data.parts, signal, forViewer);
	registerCadBatches(root, batches);
	return adapt(data, root);
}
async function buildGroup(meshes, signal, forViewer) {
	const group = new THREE.Group();
	const materials = forViewer ? /* @__PURE__ */ new Map() : null;
	let sliceStarted = performance.now();
	try {
		for (const [index, payload] of meshes.entries()) {
			signal.throwIfAborted();
			if (index % 32 === 0 && performance.now() - sliceStarted > 6) {
				await new Promise((resolve) => window.setTimeout(resolve, 0));
				signal.throwIfAborted();
				sliceStarted = performance.now();
			}
			const mesh = buildMesh(payload, materials);
			if (mesh !== null) group.add(mesh);
		}
		if (group.children.length === 0) throw new Error("OpenCascade 没有产出任何网格（文件可能不是实体/曲面模型）");
		return group;
	} catch (error) {
		disposeObject(group);
		throw error;
	}
}
/** @entry Bind STL data to the original single-mesh SDK representation, sharing the worker's arrays. */
function renderStlSurface(data) {
	const part = data.parts[0];
	const geometry = surfaceGeometry(part);
	if (part.groups) {
		geometry.userData["groupNames"] = part.groups.map((group) => group.name);
		part.groups.forEach(({ start, count }, i) => geometry.addGroup(start, count, i));
	}
	if (part.colors) {
		geometry.setAttribute("color", new THREE.BufferAttribute(part.colors, 3));
		Object.assign(geometry, {
			hasColors: true,
			alpha: part.alpha
		});
	}
	const mesh = new THREE.Mesh(geometry, createDefaultModelMaterial());
	mesh.name = part.name;
	return adapt(data, mesh);
}
function surfaceGeometry({ position, normal, index, bounds }) {
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
	if (index !== null) geometry.setIndex(new THREE.BufferAttribute(index, 1));
	if (normal !== null && normal.length === position.length) geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
	else geometry.computeVertexNormals();
	const [x0, y0, z0, x1, y1, z1] = bounds;
	geometry.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
	geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
	return geometry;
}
function buildMesh(payload, materials) {
	const { position, color, name } = payload;
	if (position.length === 0) return null;
	const geometry = surfaceGeometry(payload);
	bindCadPart(geometry, payload);
	if (payload.colors) geometry.setAttribute("color", new THREE.BufferAttribute(payload.colors, 3));
	const materialKey = payload.colors ? "vertex" : color.join(",");
	let material = materials?.get(materialKey);
	if (material === void 0) {
		material = createCadFaceMaterial(payload.colors ? [
			1,
			1,
			1
		] : color);
		material.vertexColors = Boolean(payload.colors);
		materials?.set(materialKey, material);
	}
	const mesh = new THREE.Mesh(geometry, material);
	mesh.name = name;
	mesh.userData["cadFace"] = true;
	return mesh;
}
//#endregion
//#region src/renderer/geometry/explode.ts
function boxBounds(box) {
	return [
		box.min.x,
		box.min.y,
		box.min.z,
		box.max.x,
		box.max.y,
		box.max.z
	];
}
function partMeshes(root) {
	const meshes = [];
	const visit = (node) => {
		if (node.isMesh) meshes.push(node);
		else node.children.forEach(visit);
	};
	visit(root);
	return meshes;
}
/** @entry Find independent mesh roots and compute parent-local separation vectors. */
function collectParts$1(root, bounds) {
	root.updateWorldMatrix(true, true);
	const meshes = partMeshes(root);
	const center = bounds.getCenter(new THREE.Vector3());
	const distance = Math.max(bounds.getSize(new THREE.Vector3()).length() * .65, .001);
	return meshes.map((mesh, index) => {
		const box = new THREE.Box3().setFromObject(mesh);
		const partCenter = box.getCenter(new THREE.Vector3());
		const direction = partCenter.clone().sub(center);
		if (direction.lengthSq() < distance * distance * 1e-8) {
			const angle = index * Math.PI * (3 - Math.sqrt(5));
			direction.set(Math.cos(angle), index % 3 - 1, Math.sin(angle));
		}
		direction.multiplyScalar(1.8).addScaledVector(direction.clone().normalize(), distance * .35);
		const parentInverse = new THREE.Matrix4().copy(mesh.parent?.matrixWorld ?? new THREE.Matrix4()).invert();
		const offset = partCenter.clone().add(direction).applyMatrix4(parentInverse).sub(partCenter.applyMatrix4(parentInverse));
		return {
			mesh,
			matrix: mesh.matrix.clone(),
			autoUpdate: mesh.matrixAutoUpdate,
			offset,
			bounds: boxBounds(box)
		};
	});
}
/** Convert world translations using the parent linear transform, preserving source matrices. */
function setExplodeOffsets(parts, offsets) {
	const inverse = new THREE.Matrix4();
	const linear = new THREE.Matrix3();
	for (const [index, part] of parts.entries()) {
		const parent = part.mesh.parent;
		if (parent) inverse.copy(parent.matrixWorld).invert();
		else inverse.identity();
		part.offset.fromArray(offsets[index]).applyMatrix3(linear.setFromMatrix4(inverse));
	}
}
/** Restore the exact local matrix at zero, including imported scale, rotation and shear. */
function explodeParts(parts, ratio) {
	for (const part of parts) {
		part.mesh.matrix.copy(part.matrix);
		part.mesh.matrixAutoUpdate = ratio === 0 ? part.autoUpdate : false;
		part.mesh.matrix.elements[12] += part.offset.x * ratio;
		part.mesh.matrix.elements[13] += part.offset.y * ratio;
		part.mesh.matrix.elements[14] += part.offset.z * ratio;
		part.mesh.matrixWorldNeedsUpdate = true;
	}
}
//#endregion
//#region src/renderer/geometry/importedSurfaces.ts
function xyz(attribute) {
	if (attribute instanceof THREE.BufferAttribute && attribute.itemSize === 3 && !attribute.normalized && attribute.array instanceof Float32Array) return attribute.array;
	const array = new Float32Array(attribute.count * 3);
	for (let i = 0; i < attribute.count; i++) {
		array[i * 3] = attribute.getX(i);
		array[i * 3 + 1] = attribute.getY(i);
		array[i * 3 + 2] = attribute.getZ(i);
	}
	return array;
}
function scenePath(mesh, root) {
	const parents = [];
	for (let node = mesh.parent; mesh !== root && node; node = node.parent) {
		if (node.name || node !== root && node.children.length > 1) parents.push({
			id: node.id,
			name: node.name
		});
		if (node === root) break;
	}
	if (!parents.length) return void 0;
	parents.reverse();
	parents.push({
		id: mesh.id,
		name: mesh.name
	});
	return parents;
}
/** Import adapter for Three codecs. Keep render hierarchy and materials alongside a local-space CPU surface catalog. */
function importedSurfaceData(model) {
	const shared = /* @__PURE__ */ new Map();
	model.root.updateWorldMatrix(true, true);
	const parts = partMeshes(model.root).map((mesh) => {
		const geometry = mesh.geometry;
		let buffers = shared.get(geometry);
		if (!buffers) {
			if (!geometry.boundingBox) geometry.computeBoundingBox();
			const { min, max } = geometry.boundingBox;
			const index = geometry.index?.array;
			const normal = geometry.getAttribute("normal");
			buffers = {
				position: xyz(geometry.getAttribute("position")),
				normal: normal ? xyz(normal) : null,
				index: !index ? null : index instanceof Uint32Array || index instanceof Uint16Array ? index : Uint32Array.from(index),
				bounds: [
					min.x,
					min.y,
					min.z,
					max.x,
					max.y,
					max.z
				]
			};
			shared.set(geometry, buffers);
		}
		const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
		const tint = material && "color" in material && material.color instanceof THREE.Color ? material.color : null;
		return {
			...buffers,
			name: mesh.name,
			assemblyPath: scenePath(mesh, model.root),
			localToModel: mesh.matrixWorld.toArray(),
			instanceMatrices: mesh instanceof THREE.InstancedMesh && mesh.instanceMatrix.array instanceof Float32Array ? mesh.instanceMatrix.array.subarray(0, mesh.count * 16) : void 0,
			faceRanges: /* @__PURE__ */ new Uint32Array(0),
			color: tint ? [
				tint.r,
				tint.g,
				tint.b
			] : [
				1,
				1,
				1
			]
		};
	});
	return {
		format: model.format,
		parts,
		warnings: model.warnings,
		sourceUnit: model.sourceUnit
	};
}
//#endregion
//#region src/viewer/parseOne.ts
async function parseOne(file, allFiles, context) {
	const format = detectFormat(file.name);
	if (format === null) throw new Error(`不支持的文件类型：${file.name}`);
	context.signal.throwIfAborted();
	const model = await decode(file, allFiles, context, format);
	model.data ??= importedSurfaceData(model);
	return model;
}
async function decode(file, allFiles, context, format) {
	switch (format) {
		case "vtp": return renderPressureSurface(await readVtp(file, context.signal, true), context.signal);
		case "stl": return renderStlSurface(await readStl(file, context.signal));
		case "obj": return loadObj(file, createFileBundle(allFiles), createDefaultModelMaterial);
		case "gltf": return loadGltf(await file.arrayBuffer(), file.name, context.renderer, createFileBundle(allFiles));
		case "3mf": return loadThreeMf(await file.arrayBuffer(), file.name);
		case "step":
		case "iges":
		case "brep": {
			const forViewer = context.optimizeCadForViewer === true;
			const adapter = createCadSceneAdapter(context.onCadParts, forViewer);
			const { data, batches } = await readCadSurface({
				file,
				format,
				quality: context.quality,
				report: context.report,
				signal: context.signal,
				forViewer,
				onParts: adapter.onParts
			});
			return adapter.finish(data, batches, context.signal);
		}
	}
}
//#endregion
//#region src/lib/parse.ts
/**
* Stand-in for a renderer when parsing headlessly. glTF only asks it whether compressed KTX2
* textures are supported; answering "no" keeps the load going and surfaces a warning instead.
*/
var NO_COMPRESSED_TEXTURES = {
	isWebGPURenderer: true,
	hasFeature: () => false
};
/** @entry Parse one model file into a three.js object tree, in millimetres where known. */
async function parseModel(file, options = {}) {
	const { companions = [], quality = "standard", onProgress, renderer, signal } = options;
	return parseOne(file, [file, ...companions], {
		renderer: renderer ?? NO_COMPRESSED_TEXTURES,
		quality,
		signal: signal ?? new AbortController().signal,
		report: (progress) => onProgress?.({
			...progress,
			file
		})
	});
}
/** @entry Parse every recognised model in a dropped set, sharing the companions between them. */
async function parseFiles(files, options = {}) {
	const primaries = primaryFiles([...files]);
	if (primaries.length === 0) throw new Error(`没识别到模型文件，支持：${ACCEPTED_EXTENSIONS.join(" ")}`);
	const models = [];
	for (const file of primaries) models.push(await parseModel(file, {
		...options,
		companions: files
	}));
	return models;
}
//#endregion
//#region src/data/arrays/cadLayers.ts
var AXES = [
	0,
	1,
	2
];
/** Allow the rounding of two separately tessellated Float32 surfaces in model coordinates. */
function samePlane(a, b) {
	return Math.abs(a - b) <= Math.max(1e-7, Math.max(Math.abs(a), Math.abs(b)) * 2 ** -22);
}
function coversSamePanel(a, b, normal) {
	let differentSize = false;
	const thickness = a[normal + 3] - a[normal];
	for (const axis of AXES) {
		if (axis === normal) continue;
		const sizeA = a[axis + 3] - a[axis], sizeB = b[axis + 3] - b[axis];
		const span = Math.max(sizeA, sizeB);
		if (Math.min(a[axis + 3], b[axis + 3]) - Math.max(a[axis], b[axis]) < span * .75 || thickness > span * .2) return false;
		differentSize ||= Math.abs(sizeA - sizeB) > span * .02;
	}
	return differentSize;
}
function planarBoundary(part, axis, coordinate) {
	const { position, normal, index } = part;
	if (!normal || !index) return false;
	for (let i = 0; i < index.length; i += 3) {
		const a = index[i] * 3 + axis, b = index[i + 1] * 3 + axis, c = index[i + 2] * 3 + axis;
		if (Math.abs(normal[a]) > .9999 && Math.abs(normal[b]) > .9999 && Math.abs(normal[c]) > .9999 && samePlane(position[a], coordinate) && samePlane(position[b], coordinate) && samePlane(position[c], coordinate)) return true;
	}
	return false;
}
/** @entry Identify overlapping, axis-aligned CAD layers with coincident depth spans.
* Sort by depth per axis to avoid scanning every pair in ordinary assemblies. Check actual
* tessellated planar boundaries before assigning priority between substantial overlaps.
*/
function cadLayerRanks(parts) {
	const behind = /* @__PURE__ */ new Map();
	for (const axis of AXES) {
		const surfaces = parts.map((part, id) => ({
			part,
			id
		})).filter(({ part }) => part.faceRanges.length && !samePlane(part.bounds[axis], part.bounds[axis + 3])).sort((a, b) => a.part.bounds[axis] - b.part.bounds[axis]);
		const caps = /* @__PURE__ */ new Map();
		const capMask = ({ part, id }) => {
			const cached = caps.get(id);
			if (cached !== void 0) return cached;
			const result = Number(planarBoundary(part, axis, part.bounds[axis])) | Number(planarBoundary(part, axis, part.bounds[axis + 3])) << 1;
			caps.set(id, result);
			return result;
		};
		for (const [i, a] of surfaces.entries()) for (let j = i + 1; j < surfaces.length; j++) {
			const b = surfaces[j];
			if (!samePlane(a.part.bounds[axis], b.part.bounds[axis])) break;
			if (!samePlane(a.part.bounds[axis + 3], b.part.bounds[axis + 3]) || !coversSamePanel(a.part.bounds, b.part.bounds, axis)) continue;
			if ((a.part.assemblyPath?.at(-1)?.name ?? a.part.name) === (b.part.assemblyPath?.at(-1)?.name ?? b.part.name)) continue;
			if (!a.part.colors && !b.part.colors && a.part.color.every((value, channel) => value === b.part.color[channel])) continue;
			if (!(capMask(a) & capMask(b))) continue;
			const lower = Math.min(a.id, b.id), higher = Math.max(a.id, b.id);
			if (!behind.has(lower)) behind.set(lower, /* @__PURE__ */ new Set());
			behind.get(lower).add(higher);
		}
	}
	const ranks = /* @__PURE__ */ new Map();
	for (const id of [...behind.keys()].sort((a, b) => b - a)) {
		let rank = 0;
		for (const next of behind.get(id)) rank = Math.max(rank, 1 + (ranks.get(next) ?? 0));
		ranks.set(id, rank);
	}
	return ranks;
}
//#endregion
//#region src/renderer/geometry/cadLayerDepth.ts
var depthUnits = /* @__PURE__ */ new WeakMap();
/** @entry Resolve depth ties in source order, without moving geometry or changing measurement data. */
function bindCadLayerDepth(parts, meshes) {
	const ranks = cadLayerRanks(parts);
	for (const [index, rank] of ranks) {
		const mesh = meshes[index]?.mesh;
		if (mesh) depthUnits.set(mesh, Math.min(rank, 8) * 64);
	}
	return ranks.size > 0;
}
function cadLayerDepth(mesh) {
	return depthUnits.get(mesh) ?? 0;
}
/** Cache draw variants per owner so a shared source material keeps its original depth state. */
var CadDepthMaterials = class {
	materials = /* @__PURE__ */ new Map();
	get(source, units) {
		if (!units) return source;
		let variants = this.materials.get(source);
		if (!variants) {
			variants = /* @__PURE__ */ new Map();
			this.materials.set(source, variants);
		}
		const existing = variants.get(units);
		if (existing) return existing;
		const material = source.clone();
		material.polygonOffset = true;
		material.polygonOffsetUnits += units;
		variants.set(units, material);
		return material;
	}
	dispose() {
		for (const variants of this.materials.values()) for (const material of variants.values()) material.dispose();
		this.materials.clear();
	}
};
//#endregion
//#region src/renderer/geometry/cadRay.ts
var indicesPerBlock = 96;
var cachedBlocks = /* @__PURE__ */ new WeakMap();
function triangleBlocks(geometry, position, index) {
	const cached = cachedBlocks.get(geometry);
	const vertices = position.array;
	const indices = index.array;
	if (cached?.vertices === vertices && cached.indices === indices && cached.positionVersion === position.version && cached.indexVersion === index.version) return cached.bounds;
	const bounds = new Float32Array(Math.ceil(indices.length / indicesPerBlock) * 6);
	for (let start = 0, block = 0; start < indices.length; start += indicesPerBlock, block += 6) {
		const end = Math.min(start + indicesPerBlock, indices.length);
		let minX = Infinity, minY = Infinity, minZ = Infinity;
		let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
		for (let i = start; i < end; i++) {
			const offset = indices[i] * 3;
			const x = vertices[offset], y = vertices[offset + 1], z = vertices[offset + 2];
			minX = Math.min(minX, x);
			minY = Math.min(minY, y);
			minZ = Math.min(minZ, z);
			maxX = Math.max(maxX, x);
			maxY = Math.max(maxY, y);
			maxZ = Math.max(maxZ, z);
		}
		bounds[block] = minX;
		bounds[block + 1] = minY;
		bounds[block + 2] = minZ;
		bounds[block + 3] = maxX;
		bounds[block + 4] = maxY;
		bounds[block + 5] = maxZ;
	}
	cachedBlocks.set(geometry, {
		vertices,
		indices,
		positionVersion: position.version,
		indexVersion: index.version,
		bounds
	});
	return bounds;
}
function cadPositions(attribute) {
	return attribute instanceof THREE.BufferAttribute && attribute.array instanceof Float32Array && attribute.itemSize === 3 && !attribute.normalized;
}
function cadIndices(attribute) {
	return attribute !== null && (attribute.array instanceof Uint16Array || attribute.array instanceof Uint32Array) && attribute.itemSize === 1 && !attribute.normalized && attribute.count === attribute.array.length;
}
/** Intersect original CAD triangles. Each block bounds a contiguous range of source indices. */
var CadRay = class {
	ray;
	visiblePoint;
	local = new THREE.Ray();
	inverse = new THREE.Matrix4();
	box = new THREE.Box3();
	a = new THREE.Vector3();
	b = new THREE.Vector3();
	c = new THREE.Vector3();
	point = new THREE.Vector3();
	constructor(ray, visiblePoint) {
		this.ray = ray;
		this.visiblePoint = visiblePoint;
	}
	/** Infinity means a miss. Null delegates unsupported source geometry to its normal raycast. */
	nearest(mesh) {
		const { geometry, material } = mesh;
		const { index, drawRange } = geometry;
		const position = geometry.getAttribute("position");
		const start = Math.max(0, drawRange.start);
		const end = Math.min(index?.count ?? 0, drawRange.start + drawRange.count);
		if (mesh.raycast !== THREE.Mesh.prototype.raycast || mesh.getVertexPosition !== THREE.Mesh.prototype.getVertexPosition || Array.isArray(material) || !material || geometry.morphAttributes.position?.length || !cadPositions(position) || !cadIndices(index) || start % 3 || end % 3 || index.count < 384) return null;
		if (end <= start) return Infinity;
		this.local.copy(this.ray).applyMatrix4(this.inverse.copy(mesh.matrixWorld).invert());
		if (geometry.boundingBox && !this.local.intersectsBox(geometry.boundingBox)) return Infinity;
		const bounds = triangleBlocks(geometry, position, index);
		const positions = position.array, indices = index.array;
		const back = material.side === THREE.BackSide;
		const cull = back || material.side === THREE.FrontSide;
		const margin = 32 * Number.EPSILON * Math.max(1, this.local.origin.length(), geometry.boundingSphere?.radius ?? 0);
		let nearest = Infinity;
		for (let block = Math.floor(start / indicesPerBlock); block * indicesPerBlock < end; block++) {
			const offset = block * 6;
			this.box.min.fromArray(bounds, offset);
			this.box.max.fromArray(bounds, offset + 3);
			this.box.expandByScalar(margin);
			if (!this.local.intersectsBox(this.box)) continue;
			const blockEnd = Math.min(end, (block + 1) * indicesPerBlock);
			for (let i = Math.max(start, block * indicesPerBlock); i < blockEnd; i += 3) {
				this.a.fromArray(positions, indices[i + (back ? 2 : 0)] * 3);
				this.b.fromArray(positions, indices[i + 1] * 3);
				this.c.fromArray(positions, indices[i + (back ? 0 : 2)] * 3);
				if (!this.local.intersectTriangle(this.a, this.b, this.c, cull, this.point)) continue;
				this.point.applyMatrix4(mesh.matrixWorld);
				const distance = this.ray.origin.distanceTo(this.point);
				if (distance < nearest && this.visiblePoint(this.point)) nearest = distance;
			}
		}
		return nearest;
	}
};
//#endregion
//#region src/renderer/geometry/partQueries.ts
var cadBounds = /* @__PURE__ */ new WeakMap();
function isVisible(mesh) {
	for (let node = mesh; node; node = node.parent) if (!node.visible) return false;
	return true;
}
/** Immutable CAD geometry can share its world-space bounds across rectangle and ray queries. */
function partBounds(mesh, fallback) {
	const geometry = mesh.geometry;
	if (mesh.userData["cadFace"] !== true || !geometry.boundingBox) return fallback.setFromObject(mesh);
	let cached = cadBounds.get(mesh);
	if (!cached || cached.geometry !== geometry) {
		cached = {
			geometry,
			world: mesh.matrixWorld.clone(),
			box: geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)
		};
		cadBounds.set(mesh, cached);
	} else if (!cached.world.equals(mesh.matrixWorld)) {
		cached.world.copy(mesh.matrixWorld);
		cached.box.copy(geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
	}
	return cached.box;
}
/** @entry Return one surface intersection per part, ordered from the pointer's front hit inward. */
function partsAlongRay(parts, view, x, y) {
	const { camera, viewport, planes } = view;
	if (viewport.width < 1 || viewport.height < 1) return [];
	camera.updateWorldMatrix(true, false);
	const pointer = new THREE.Vector2((x - viewport.left) / viewport.width * 2 - 1, 1 - (y - viewport.top) / viewport.height * 2);
	const raycaster = new THREE.Raycaster();
	raycaster.setFromCamera(pointer, camera);
	const viewPoint = new THREE.Vector3();
	const visiblePoint = (point) => {
		viewPoint.copy(point).project(camera);
		return viewPoint.z >= 0 && viewPoint.z <= 1 && !planes.some((plane) => plane.distanceToPoint(point) < -1e-7);
	};
	const cadRay = new CadRay(raycaster.ray, visiblePoint);
	const bounds = new THREE.Box3();
	const hits = [];
	const results = [];
	for (const [index, { mesh }] of parts.entries()) {
		if (!isVisible(mesh)) continue;
		mesh.updateWorldMatrix(true, false);
		const isCad = mesh.userData["cadFace"] === true;
		if (isCad && !raycaster.ray.intersectsBox(partBounds(mesh, bounds))) continue;
		let distance = isCad ? cadRay.nearest(mesh) : null;
		if (distance === null) {
			hits.length = 0;
			mesh.raycast(raycaster, hits);
			distance = Infinity;
			for (const hit of hits) if (visiblePoint(hit.point)) distance = Math.min(distance, hit.distance);
		}
		if (Number.isFinite(distance)) results.push({
			index,
			distance,
			layer: cadLayerDepth(mesh)
		});
	}
	results.sort((a, b) => {
		const delta = a.distance - b.distance;
		return Math.abs(delta) < Math.max(1e-7, Math.max(a.distance, b.distance) * 2e-7) ? a.layer - b.layer || delta || b.index - a.index : delta;
	});
	return results;
}
//#endregion
//#region src/renderer/geometry/regionPick.ts
var vertices$1 = () => Array.from({ length: 12 }, () => new THREE.Vector3());
function sidePlane(p, row, boundary, sign) {
	return new THREE.Plane(new THREE.Vector3(sign * (p[row] - boundary * p[3]), sign * (p[4 + row] - boundary * p[7]), sign * (p[8 + row] - boundary * p[11])), sign * (p[12 + row] - boundary * p[15])).normalize();
}
/** Classify a conservative AABB before inspecting the triangles that cross the selection boundary. */
function relation(box, planes) {
	if (box.isEmpty()) return "out";
	const { min, max } = box;
	let inside = true;
	for (const { normal: { x, y, z }, constant } of planes) {
		if (x * (x >= 0 ? max.x : min.x) + y * (y >= 0 ? max.y : min.y) + z * (z >= 0 ? max.z : min.z) + constant < -1e-7) return "out";
		const near = x * (x >= 0 ? min.x : max.x) + y * (y >= 0 ? min.y : max.y) + z * (z >= 0 ? min.z : max.z) + constant;
		inside &&= near >= -1e-7;
	}
	return inside ? "in" : "cut";
}
function clip(input, count, out, plane) {
	let size = 0, a = input[count - 1], da = plane.distanceToPoint(a);
	for (let i = 0; i < count; i++) {
		const b = input[i], db = plane.distanceToPoint(b);
		if (da < 0 && db > 0 || da > 0 && db < 0) out[size++].lerpVectors(a, b, da / (da - db));
		if (db >= 0) out[size++].copy(b);
		a = b;
		da = db;
	}
	return size;
}
/** @entry Intersect clipped part triangles with a screen rectangle. Fully contained boxes take the fast path. */
function partsInRegion(parts, view, area) {
	const { camera, viewport } = view;
	const left = (Math.min(area.x0, area.x1) - viewport.left) / viewport.width * 2 - 1;
	const right = (Math.max(area.x0, area.x1) - viewport.left) / viewport.width * 2 - 1;
	const top = 1 - (Math.min(area.y0, area.y1) - viewport.top) / viewport.height * 2;
	const bottom = 1 - (Math.max(area.y0, area.y1) - viewport.top) / viewport.height * 2;
	camera.updateWorldMatrix(true, false);
	const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
	const common = [...new THREE.Frustum().setFromProjectionMatrix(projection, camera.coordinateSystem).planes.slice(4), ...view.planes];
	const p = projection.elements;
	const rectangle = [
		sidePlane(p, 0, left, 1),
		sidePlane(p, 0, right, -1),
		sidePlane(p, 1, bottom, 1),
		sidePlane(p, 1, top, -1)
	];
	const contain = area.x1 >= area.x0;
	const picker = new RegionTriangles(contain ? common : [...common, ...rectangle], rectangle, contain);
	const fallback = new THREE.Box3();
	const selected = [];
	for (const [index, { mesh, range }] of parts.entries()) {
		if (!isVisible(mesh) || mesh.geometry.drawRange.count === 0 || mesh instanceof THREE.InstancedMesh && !mesh.count) continue;
		mesh.updateWorldMatrix(true, false);
		const box = partBounds(mesh, fallback);
		const depth = relation(box, common), window = relation(box, rectangle);
		if (depth === "out" || window === "out") continue;
		if (depth === "in" && window === "in" || picker.test(mesh, range)) selected.push(index);
	}
	return selected;
}
var RegionTriangles = class {
	clips;
	rectangle;
	contain;
	first = vertices$1();
	second = vertices$1();
	local = new THREE.Matrix4();
	world = new THREE.Matrix4();
	constructor(clips, rectangle, contain) {
		this.clips = clips;
		this.rectangle = rectangle;
		this.contain = contain;
	}
	test(mesh, range = mesh.geometry.drawRange) {
		const geometry = mesh.geometry;
		const positions = geometry.getAttribute("position");
		if (!positions) return false;
		const indices = geometry.index;
		const limit = Math.min(indices?.count ?? positions.count, range.start + range.count);
		const instances = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
		let inside = false;
		for (let instance = 0; instance < instances; instance++) {
			this.world.copy(mesh.matrixWorld);
			if (mesh instanceof THREE.InstancedMesh) {
				mesh.getMatrixAt(instance, this.local);
				this.world.multiply(this.local);
			}
			for (let start = range.start; start + 2 < limit; start += 3) {
				const result = this.triangle(mesh, indices, start);
				if (result === null) continue;
				if (!this.contain || !result) return result;
				inside = true;
			}
		}
		return inside;
	}
	triangle(mesh, indices, start) {
		let input = this.first, output = this.second, count = 3;
		for (let i = 0; i < 3; i++) mesh.getVertexPosition(indices?.getX(start + i) ?? start + i, input[i]).applyMatrix4(this.world);
		for (const plane of this.clips) {
			count = clip(input, count, output, plane);
			if (count === 0) return null;
			[input, output] = [output, input];
		}
		if (!this.contain) return true;
		for (const plane of this.rectangle) for (let i = 0; i < count; i++) if (plane.distanceToPoint(input[i]) < -1e-7) return false;
		return true;
	}
};
//#endregion
//#region src/renderer/geometry/buildEdges.ts
/** Dark enough to read on the grey default material, light enough not to vanish on dark presets. */
var EDGE_COLOR = 2831940;
function copyGeometry(geometry) {
	const attribute = geometry.getAttribute("position");
	const positions = new Float32Array(attribute.count * 3);
	if (attribute instanceof THREE.BufferAttribute && attribute.itemSize === 3 && !attribute.normalized) positions.set(attribute.array);
	else for (let i = 0; i < attribute.count; i++) {
		positions[i * 3] = attribute.getX(i);
		positions[i * 3 + 1] = attribute.getY(i);
		positions[i * 3 + 2] = attribute.getZ(i);
	}
	const index = geometry.index?.array;
	return {
		positions,
		indices: index === void 0 ? null : index instanceof Uint16Array ? new Uint16Array(index) : new Uint32Array(index),
		faces: cadFaceSpans(geometry) ?? []
	};
}
function requestEdges(worker, input, signal) {
	return new Promise((resolve, reject) => {
		const abort = () => {
			worker.terminate();
			reject(signal.reason);
		};
		const finish = () => signal.removeEventListener("abort", abort);
		signal.addEventListener("abort", abort, { once: true });
		worker.onerror = (event) => {
			finish();
			reject(new Error(event.message));
		};
		worker.onmessageerror = () => {
			finish();
			reject(/* @__PURE__ */ new Error("无法读取边线计算结果"));
		};
		worker.onmessage = ({ data }) => {
			finish();
			if (data.ok) resolve(data);
			else reject(new Error(data.message));
		};
		try {
			const transfer = [input.positions.buffer];
			if (input.indices !== null) transfer.push(input.indices.buffer);
			worker.postMessage(input, transfer);
		} catch (error) {
			finish();
			reject(error);
		}
	});
}
/**
* Fat lines instead of `LineBasicMaterial`.
*
* `LineBasicMaterial` is stuck at one device pixel — the GPU ignores `linewidth` — and its
* fragments land exactly on the facet plane, which is where the z-fighting came from. The
* screen-space quads of `Line2NodeMaterial` give a real width with analytic anti-aliasing, and
* because they are triangles the pipeline can carry a negative polygon offset, pulling the line
* towards the camera so it wins the depth test against the surface it belongs to.
*/
function createEdgeMaterial(width, color = EDGE_COLOR) {
	const material = new THREE.Line2NodeMaterial({
		color,
		linewidth: width,
		worldUnits: false,
		alphaToCoverage: true
	});
	material.polygonOffset = true;
	material.polygonOffsetUnits = -2;
	return material;
}
var edgeGroups = /* @__PURE__ */ new WeakMap();
var sourceMeshes = /* @__PURE__ */ new WeakMap();
function edgeSourceMesh(line) {
	return sourceMeshes.get(line);
}
function edgeAt(line, segment) {
	if (segment < 0 || segment >= line.geometry.instanceCount) return null;
	const groups = edgeGroups.get(line.geometry);
	if (groups === void 0) return {
		line,
		start: segment,
		count: 1
	};
	const group = groups.groupBySegment[segment];
	return {
		line,
		start: groups.starts[group],
		count: groups.starts[group + 1] - groups.starts[group]
	};
}
function sameEdge(first, second) {
	return first?.line === second?.line && first?.start === second?.start;
}
/** @entry Compute each shared geometry once and keep a live transform per mesh instance. */
async function createEdges(root, options) {
	const { width, signal } = options;
	signal.throwIfAborted();
	const meshes = [];
	root.traverse((node) => {
		if (node instanceof THREE.Mesh && cadFaceSpans(node.geometry)?.length) meshes.push(node);
	});
	const group = new THREE.Group();
	group.matrixAutoUpdate = false;
	if (meshes.length === 0) return {
		group,
		packed: null
	};
	const material = createEdgeMaterial(width);
	const depthMaterials = new CadDepthMaterials();
	const buffers = /* @__PURE__ */ new Map();
	try {
		const results = await computeEdges(meshes, options);
		let packed = null;
		const regular = meshes.filter((mesh) => !cadLayerDepth(mesh));
		if (regular.length >= 64 && meshes.length === results.size && regular.every((mesh) => mesh.parent === root)) {
			const geometries = regular.map((mesh) => mesh.geometry);
			let length = 0;
			for (const geometry of geometries) length += results.get(geometry).positions.length;
			if (length) {
				const positions = new Float32Array(length);
				packed = {
					positions,
					members: []
				};
				let offset = 0;
				for (const geometry of geometries) {
					const result = results.get(geometry);
					const end = offset + result.positions.length;
					positions.set(result.positions, offset);
					results.set(geometry, {
						...result,
						positions: positions.subarray(offset, end)
					});
					offset = end;
				}
			}
		}
		for (const mesh of meshes) {
			signal.throwIfAborted();
			let buffer = buffers.get(mesh.geometry);
			if (buffer === void 0) {
				const { positions, groups, closedOutward } = results.get(mesh.geometry);
				if (closedOutward) noteClosedCadSurface(mesh.geometry);
				if (positions.length === 0) buffer = null;
				else {
					buffer = new LineSegmentsGeometry();
					buffer.setPositions(positions);
					if (groups !== null) edgeGroups.set(buffer, groups);
				}
				buffers.set(mesh.geometry, buffer);
			}
			if (buffer !== null) {
				const units = cadLayerDepth(mesh);
				const lines = new LineSegments2(buffer, depthMaterials.get(material, units));
				if (!units) packed?.members.push(lines);
				lines.renderOrder = 1;
				sourceMeshes.set(lines, mesh);
				lines.matrixAutoUpdate = false;
				lines.matrixWorldAutoUpdate = false;
				lines.matrix = mesh.matrixWorld;
				lines.matrixWorld = mesh.matrixWorld;
				group.add(lines);
			}
		}
		return {
			group,
			packed
		};
	} catch (error) {
		disposeObject(group);
		throw error;
	} finally {
		if (!group.children.some((line) => line instanceof LineSegments2 && line.material === material)) material.dispose();
	}
}
async function computeEdges(meshes, { signal, onProgress }) {
	const counts = /* @__PURE__ */ new Map();
	for (const { geometry } of meshes) counts.set(geometry, (counts.get(geometry) ?? 0) + 1);
	const sharedQueue = counts.entries();
	const poolSize = Math.min(3, Math.ceil(counts.size / 32), Math.max(1, Math.floor(navigator.hardwareConcurrency / 3)));
	const workers = [];
	const results = /* @__PURE__ */ new Map();
	const controller = new AbortController();
	const workSignal = controller.signal;
	const cancel = () => controller.abort(signal.reason);
	signal.addEventListener("abort", cancel, { once: true });
	let done = 0;
	try {
		for (let i = 0; i < poolSize; i++) workers.push(new Worker(new URL(
			/* @vite-ignore */
			new URL("assets/edges.worker-BdiP0NWH.js", import.meta.url).href,
			"" + import.meta.url
		), { type: "module" }));
		await Promise.all(workers.map(async (worker) => {
			for (const [geometry, instances] of sharedQueue) {
				workSignal.throwIfAborted();
				results.set(geometry, await requestEdges(worker, copyGeometry(geometry), workSignal));
				done += instances;
				onProgress?.(done, meshes.length);
			}
		}));
		return results;
	} finally {
		signal.removeEventListener("abort", cancel);
		controller.abort();
		for (const worker of workers) worker.terminate();
	}
}
//#endregion
//#region src/renderer/geometry/meshSnapshot.ts
/** Copy source arrays before giving a background worker ownership of their buffers. */
function copyMeshArrays(mesh) {
	const geometry = mesh.geometry, attribute = geometry.getAttribute("position");
	let positions;
	if (attribute instanceof THREE.BufferAttribute && attribute.array instanceof Float32Array && attribute.itemSize === 3) positions = attribute.array.slice();
	else {
		positions = new Float32Array(attribute.count * 3);
		const point = new THREE.Vector3();
		for (let i = 0; i < attribute.count; i++) mesh.getVertexPosition(i, point).toArray(positions, i * 3);
	}
	const index = geometry.index?.array;
	const indices = index instanceof Uint16Array || index instanceof Uint32Array ? index.slice() : index ? Uint32Array.from(index) : null;
	return {
		positions,
		indices
	};
}
//#endregion
//#region src/renderer/geometry/sectionDisplay.ts
var PLANE_SETTLE_MS = 32;
var MESH_CACHE_BYTES = 100663296;
/** @entry Own section worker data and the two derived scene draws. Source meshes remain available to ordinary picking. */
var SectionDisplay = class {
	invalidate;
	root = new THREE.Group();
	cap = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 6524296 }));
	curve = new LineSegments2(new LineSegmentsGeometry(), createEdgeMaterial(1.5, 10282201));
	registration = /* @__PURE__ */ new WeakMap();
	registered = /* @__PURE__ */ new Map();
	ray = new THREE.Raycaster();
	ndc = new THREE.Vector2();
	owners = /* @__PURE__ */ new Map();
	ids = /* @__PURE__ */ new Uint32Array();
	ends = /* @__PURE__ */ new Uint32Array();
	worker = null;
	timer = null;
	input = null;
	serial = 0;
	shownRevision = -1;
	queriedAt = 0;
	nextMeshId = 1;
	status = "idle";
	elapsedMs = 0;
	prepMs = 0;
	residentBytes = 0;
	measurements = null;
	constructor(invalidate) {
		this.invalidate = invalidate;
		this.root.name = "Section display";
		this.root.visible = false;
		this.curve.renderOrder = 2;
		this.root.add(this.cap, this.curve);
	}
	sync(input) {
		this.curve.material.linewidth = Math.max(input.width, 1.5);
		if (this.input?.revision === input.revision && this.input.mode === input.mode) return;
		const id = ++this.serial;
		this.input = input;
		this.root.visible = false;
		this.measurements = null;
		this.cancelTimer();
		if (input.mode === "clip" || !input.planes.length || input.models.length === 0) {
			if (this.worker || this.status !== "idle") this.release();
			this.status = "idle";
			return;
		}
		this.worker?.postMessage({ cancel: id });
		this.status = "pending";
		this.timer = window.setTimeout(() => {
			this.timer = null;
			try {
				this.request(id, input);
			} catch {
				this.fail();
			}
		}, PLANE_SETTLE_MS);
	}
	reset() {
		this.serial++;
		this.input = null;
		this.cancelTimer();
		this.release();
	}
	dispose() {
		this.reset();
		this.curve.geometry.dispose();
		this.cap.geometry.dispose();
		this.curve.material.dispose();
		this.cap.material.dispose();
	}
	pick(x, y, camera, viewport, revision) {
		if (!this.root.visible || !this.cap.visible || this.shownRevision !== revision || !viewport.width || !viewport.height) return null;
		this.ndc.set((x - viewport.left) / viewport.width * 2 - 1, 1 - (y - viewport.top) / viewport.height * 2);
		if (Math.abs(this.ndc.x) > 1 || Math.abs(this.ndc.y) > 1) return null;
		camera.updateWorldMatrix(true, false);
		this.ray.setFromCamera(this.ndc, camera);
		for (const hit of this.ray.intersectObject(this.cap, false)) {
			if (hit.faceIndex == null) continue;
			const planes = this.input?.planes ?? [];
			planes.reduce((nearest, next) => !nearest || Math.abs(next.distanceToPoint(hit.point)) < Math.abs(nearest.distanceToPoint(hit.point)) ? next : nearest, void 0)?.projectPoint(hit.point, hit.point);
			for (const other of planes) {
				const offset = other.distanceToPoint(hit.point);
				if (offset < 0) hit.point.addScaledVector(other.normal, -offset);
			}
			const depth = -hit.point.clone().applyMatrix4(camera.matrixWorldInverse).z;
			const view = camera;
			if (depth < view.near || depth > view.far) continue;
			const owner = this.owners.get(this.ids[rangeIndex(this.ends, hit.faceIndex)]);
			if (!owner) continue;
			return {
				hit: {
					...owner,
					localPoint: owner.mesh.worldToLocal(hit.point),
					face: null,
					edge: null,
					triangleIndex: null
				},
				depth,
				distance: hit.distance
			};
		}
		return null;
	}
	crossingParts(modelId, view, region, revision) {
		if (!this.root.visible || !this.cap.visible || this.shownRevision !== revision) return [];
		const ranges = [];
		for (const [i, end] of this.ends.entries()) {
			const owner = this.owners.get(this.ids[i]);
			if (owner?.modelId !== modelId) continue;
			const start = i ? this.ends[i - 1] : 0;
			ranges.push({
				mesh: this.cap,
				range: {
					start: start * 3,
					count: (end - start) * 3
				},
				partIndex: owner.partIndex
			});
		}
		return partsInRegion(ranges, {
			...view,
			planes: []
		}, region).map((i) => ranges[i].partIndex);
	}
	cancelTimer() {
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.timer = null;
	}
	release() {
		this.worker?.terminate();
		this.worker = null;
		this.registered.clear();
		this.replaceGeometry(new THREE.BufferGeometry(), new LineSegmentsGeometry());
		this.ids = /* @__PURE__ */ new Uint32Array();
		this.ends = /* @__PURE__ */ new Uint32Array();
		this.owners.clear();
		this.shownRevision = -1;
		this.status = "idle";
		this.root.visible = false;
		this.elapsedMs = 0;
		this.prepMs = 0;
		this.residentBytes = 0;
		this.measurements = null;
	}
	fail() {
		this.release();
		this.status = "failed";
		this.invalidate();
	}
	request(id, input) {
		if (id !== this.serial) return;
		if (!this.worker) {
			const worker = new Worker(new URL(
				/* @vite-ignore */
				new URL("assets/section.worker-DnJ-S_9f.js", import.meta.url).href,
				"" + import.meta.url
			), { type: "module" });
			this.worker = worker;
			worker.onmessage = (event) => this.receive(event.data);
			worker.onerror = () => {
				if (this.worker === worker) this.fail();
			};
		}
		const began = performance.now();
		const { transfers, owners, ...data } = collectParts(id, input, (mesh) => this.assetId(mesh), this.registered);
		for (const mesh of data.meshes) {
			const bytes = mesh.positions.byteLength + (mesh.indices?.byteLength ?? 0);
			this.registered.set(mesh.id, bytes);
			this.residentBytes += bytes;
		}
		for (const [asset, bytes] of this.registered) {
			if (this.residentBytes <= MESH_CACHE_BYTES) break;
			if (owners.has(asset)) continue;
			data.discard.push(asset);
			this.registered.delete(asset);
			this.residentBytes -= bytes;
		}
		this.queriedAt = performance.now();
		this.worker.postMessage(data, transfers);
		this.prepMs = performance.now() - began;
		this.owners = owners;
	}
	assetId(mesh) {
		let id = this.registration.get(mesh);
		if (id === void 0) {
			id = this.nextMeshId++;
			this.registration.set(mesh, id);
		}
		return id;
	}
	receive(result) {
		if (result.id !== this.serial || this.input === null) return;
		if (!result.ok) {
			this.fail();
			return;
		}
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute("position", new THREE.BufferAttribute(result.fill, 3));
		const lines = new LineSegmentsGeometry().setPositions(result.lines);
		this.replaceGeometry(geometry, lines);
		this.cap.visible = result.fill.length > 0;
		this.curve.visible = result.lines.length > 0;
		this.ids = result.ids;
		this.ends = result.ends;
		this.root.visible = this.cap.visible || this.curve.visible;
		this.shownRevision = this.input.revision;
		this.status = "ready";
		this.measurements = result.measurements;
		this.elapsedMs = performance.now() - this.queriedAt;
		this.invalidate();
	}
	replaceGeometry(geometry, lines) {
		this.cap.geometry.dispose();
		this.curve.geometry.dispose();
		this.cap.geometry = geometry;
		this.curve.geometry = lines;
	}
};
function rangeIndex(ends, triangle) {
	let left = 0, right = ends.length;
	while (left < right) {
		const mid = left + right >>> 1;
		if (triangle < ends[mid]) right = mid;
		else left = mid + 1;
	}
	return left;
}
function collectParts(id, input, assetId, registered) {
	const result = {
		id,
		planes: input.planes.map((plane) => [...plane.normal.toArray(), plane.constant]),
		meshes: [],
		parts: [],
		discard: [],
		owners: /* @__PURE__ */ new Map(),
		transfers: []
	};
	const scratch = new THREE.Box3(), box = new THREE.Box3(), local = new THREE.Matrix4(), world = new THREE.Matrix4();
	for (const model of input.models) {
		if (!model.root.visible) continue;
		for (const [partIndex, { mesh }] of model.parts.entries()) {
			if (!isVisible(mesh) || !mesh.geometry.hasAttribute("position")) continue;
			mesh.updateWorldMatrix(true, false);
			const broad = partBounds(mesh, scratch);
			if (!input.planes.some((plane) => straddles(broad, plane))) continue;
			const meshId = assetId(mesh);
			let accepted = false;
			const count = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
			for (let i = 0; i < count; i++) {
				world.copy(mesh.matrixWorld);
				if (mesh instanceof THREE.InstancedMesh) {
					mesh.getMatrixAt(i, local);
					world.multiply(local);
					if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
					box.copy(mesh.geometry.boundingBox).applyMatrix4(world);
				} else box.copy(broad);
				const planes = input.planes.flatMap((plane, index) => straddles(box, plane) ? [index] : []);
				if (!planes.length) continue;
				accepted = true;
				const tolerance = Math.max(1e-7, Math.abs(box.min.x), Math.abs(box.min.y), Math.abs(box.min.z), Math.abs(box.max.x), Math.abs(box.max.y), Math.abs(box.max.z)) * 2e-7;
				result.parts.push({
					id: meshId,
					matrix: world.toArray(),
					planes,
					tolerance: Math.max(1e-7, tolerance),
					measure: model.id === input.activeId,
					fill: input.mode === "fill" && !model.appearance.ghosted.has(mesh)
				});
			}
			if (!accepted) continue;
			result.owners.set(meshId, {
				modelId: model.id,
				partIndex,
				mesh
			});
			if (!registered.has(meshId)) {
				const source = copyMesh(meshId, mesh);
				result.meshes.push(source);
				result.transfers.push(source.positions.buffer);
				if (source.indices) result.transfers.push(source.indices.buffer);
			}
		}
	}
	return result;
}
function straddles({ min, max }, plane) {
	const { x, y, z } = plane.normal;
	const high = x * (x >= 0 ? max.x : min.x) + y * (y >= 0 ? max.y : min.y) + z * (z >= 0 ? max.z : min.z) + plane.constant;
	return x * (x >= 0 ? min.x : max.x) + y * (y >= 0 ? min.y : max.y) + z * (z >= 0 ? min.z : max.z) + plane.constant < -1e-7 && high > 1e-7;
}
function copyMesh(id, mesh) {
	return {
		id,
		...copyMeshArrays(mesh),
		closed: isClosedCadSurface(mesh.geometry) ? true : void 0
	};
}
//#endregion
//#region src/renderer/geometry/sectionPlane.ts
/** @entry Anchor a section on the picked CAD triangle in the part's coordinate frame. */
function faceSectionFromHit(hit) {
	const { mesh, localPoint, triangleIndex, partIndex } = hit;
	if (!localPoint || triangleIndex === null || !cadFaceSpans(mesh.geometry)) return null;
	const index = mesh.geometry.index;
	const first = triangleIndex * 3;
	const corners = [
		0,
		1,
		2
	].map((offset) => mesh.getVertexPosition(index ? index.getX(first + offset) : first + offset, new THREE.Vector3()));
	const triangle = new THREE.Triangle(corners[0], corners[1], corners[2]);
	const normal = triangle.getNormal(new THREE.Vector3());
	if (normal.lengthSq() === 0) return null;
	const point = triangle.getPlane(new THREE.Plane()).projectPoint(localPoint, new THREE.Vector3());
	return {
		part: partIndex,
		normal: normal.toArray(),
		point: point.toArray(),
		offset: 0,
		reversed: false,
		enabled: true
	};
}
/** @entry Move the section with its part and use the model depth along that normal as the slider span. */
function orientedSectionPlane(section, mesh, bounds) {
	mesh.updateWorldMatrix(true, false);
	const point = new THREE.Vector3(...section.point);
	const normal = new THREE.Vector3(...section.normal).normalize().negate();
	const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(mesh.matrixWorld);
	plane.constant += sectionDepth(plane, bounds) * section.offset;
	return section.reversed ? plane.negate() : plane;
}
function sectionDepth(plane, bounds) {
	const span = bounds.getSize(new THREE.Vector3());
	return Math.abs(plane.normal.x) * span.x + Math.abs(plane.normal.y) * span.y + Math.abs(plane.normal.z) * span.z;
}
//#endregion
//#region src/data/catalog/assembly.ts
function inAssembly(part, path) {
	return path.every((id, depth) => part?.assemblyPath?.[depth]?.id === id);
}
//#endregion
//#region src/data/catalog/units.ts
var UNIT_SCALE = {
	mm: 1,
	cm: .1,
	m: .001,
	in: 1 / 25.4
};
function millimetersPerUnit(unit) {
	return 1 / UNIT_SCALE[unit];
}
//#endregion
//#region src/interaction/picking/selection.ts
/** Interaction state uses model/part IDs. The renderer supplies edge equality and redraws affected models. */
var SceneSelection = class {
	sameEdge;
	changed;
	models = /* @__PURE__ */ new Map();
	mode = "face";
	hovered = null;
	constructor(sameEdge, changed) {
		this.sameEdge = sameEdge;
		this.changed = changed;
	}
	register(id) {
		const state = {
			current: null,
			parts: /* @__PURE__ */ new Set()
		};
		this.models.set(id, state);
		return state;
	}
	remove(id) {
		if (this.hovered?.modelId === id) this.hover(null);
		this.models.delete(id);
	}
	normalize(target) {
		return this.mode === "body" ? {
			...target,
			face: null,
			edge: null
		} : target;
	}
	equal(a, b) {
		return a?.partIndex === b?.partIndex && a?.face?.start === b?.face?.start && a?.face?.count === b?.face?.count && this.sameEdge(a?.edge ?? null, b?.edge ?? null);
	}
	select(id, target) {
		const state = this.models.get(id);
		if (!state) return;
		const next = target ? this.normalize(target) : null;
		if (this.equal(state.current, next) && state.parts.size === (next ? 1 : 0)) return;
		state.current = next;
		state.parts = new Set(next ? [next.partIndex] : []);
		this.changed(id);
	}
	setParts(id, indices, mode = "replace") {
		const state = this.models.get(id);
		if (!state) return;
		const next = new Set(mode !== "replace" ? state.parts : []);
		const remove = mode === "toggle" && indices.every((index) => next.has(index));
		for (const index of indices) if (remove || mode === "invert" && next.has(index)) next.delete(index);
		else {
			next.delete(index);
			next.add(index);
		}
		const last = [...next].at(-1);
		state.current = last === void 0 ? null : {
			partIndex: last,
			face: null,
			edge: null
		};
		state.parts = next;
		this.changed(id);
	}
	hover(target) {
		const next = target && this.models.has(target.modelId) ? this.normalize(target) : null;
		const prev = this.hovered;
		if (prev?.modelId === next?.modelId && this.equal(prev, next)) return;
		this.hovered = next;
		if (prev && prev.modelId !== next?.modelId) this.changed(prev.modelId);
		if (next) this.changed(next.modelId);
	}
	setMode(mode) {
		if (this.mode === mode) return;
		this.mode = mode;
		this.hover(null);
		for (const id of this.models.keys()) this.select(id, null);
	}
};
//#endregion
//#region src/interaction/navigation/animatedDepthBounds.ts
var isMesh = (object) => object.isMesh === true;
var isSkinned = (object) => object.isSkinnedMesh === true;
/** @entry Enable fresh camera bounds for articulated GLBs and embedded skinned scenes. */
function hasPoseMeshes(root) {
	let result = false;
	root.traverse((object) => {
		if (isSkinned(object) || isMesh(object) && object.morphTargetInfluences?.length) result = true;
	});
	return result;
}
function collectInfluence(mesh) {
	const position = mesh.geometry.getAttribute("position");
	const weights = mesh.geometry.getAttribute("skinWeight");
	const indices = mesh.geometry.getAttribute("skinIndex");
	if (!position || !weights || !indices) return void 0;
	const influence = mesh.skeleton.bones.map(() => new THREE.Box3());
	const point = new THREE.Vector3();
	for (let i = 0; i < position.count; i++) {
		point.set(position.getX(i), position.getY(i), position.getZ(i));
		let sum = 0;
		for (let j = 0; j < 4; j++) {
			const weight = weights.getComponent(i, j);
			if (weight === 0) continue;
			const box = influence[indices.getComponent(i, j)];
			if (!(weight > 0) || !box) return void 0;
			box.expandByPoint(point);
			sum += weight;
		}
		if (Math.abs(sum - 1) > 1e-5) return void 0;
	}
	return {
		mesh,
		influence,
		deltas: collectMorphDeltas(mesh.geometry)
	};
}
function collectMorphDeltas(geometry) {
	const base = geometry.getAttribute("position");
	const delta = new THREE.Vector3();
	const original = new THREE.Vector3();
	return (geometry.morphAttributes.position ?? []).map((morph) => {
		const box = new THREE.Box3();
		for (let i = 0; i < morph.count; i++) {
			delta.set(morph.getX(i), morph.getY(i), morph.getZ(i));
			if (!geometry.morphTargetsRelative) delta.sub(original.set(base.getX(i), base.getY(i), base.getZ(i)));
			box.expandByPoint(delta);
		}
		return box;
	});
}
/** Pose-aware near/far, without rescanning vertices every frame for standard skinning. */
var AnimatedDepthBounds = class {
	world = new THREE.Box3();
	sources = /* @__PURE__ */ new WeakMap();
	savedCulling = /* @__PURE__ */ new Map();
	part = new THREE.Box3();
	prefix = new THREE.Matrix4();
	transform = new THREE.Matrix4();
	point = new THREE.Vector3();
	deltaMin = new THREE.Vector3();
	deltaMax = new THREE.Vector3();
	update(root) {
		this.world.makeEmpty();
		root.updateMatrixWorld(true);
		root.traverseVisible((object) => {
			if (!isMesh(object)) return;
			let source = this.sources.get(object);
			if (!source) {
				source = {
					mesh: object,
					skin: isSkinned(object) ? collectInfluence(object) : void 0
				};
				this.sources.set(object, source);
				if (isSkinned(object) || object.morphTargetInfluences?.length) {
					this.savedCulling.set(object, object.frustumCulled);
					object.frustumCulled = false;
				}
			}
			this.include(source);
		});
		return this.world;
	}
	include({ mesh, skin }) {
		const morphing = mesh.morphTargetInfluences?.some((weight) => weight !== 0);
		if (skin) {
			this.deltaMin.set(0, 0, 0);
			this.deltaMax.set(0, 0, 0);
			for (const [i, delta] of skin.deltas.entries()) {
				const weight = mesh.morphTargetInfluences?.[i] ?? 0;
				if (!weight || delta.isEmpty()) continue;
				this.deltaMin.addScaledVector(weight < 0 ? delta.max : delta.min, weight);
				this.deltaMax.addScaledVector(weight < 0 ? delta.min : delta.max, weight);
			}
			const { bindMatrix, bindMatrixInverse, skeleton } = skin.mesh;
			this.prefix.multiplyMatrices(mesh.matrixWorld, bindMatrixInverse);
			for (const [i, box] of skin.influence.entries()) {
				if (box.isEmpty()) continue;
				this.transform.copy(this.prefix).multiply(skeleton.bones[i].matrixWorld).multiply(skeleton.boneInverses[i]).multiply(bindMatrix);
				this.part.copy(box);
				this.part.min.add(this.deltaMin);
				this.part.max.add(this.deltaMax);
				this.world.union(this.part.applyMatrix4(this.transform));
			}
			return;
		}
		if (isSkinned(mesh) || morphing) {
			const count = mesh.geometry.getAttribute("position")?.count ?? 0;
			for (let i = 0; i < count; i++) {
				mesh.getVertexPosition(i, this.point);
				this.world.expandByPoint(this.point.applyMatrix4(mesh.matrixWorld));
			}
			return;
		}
		if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
		if (mesh.geometry.boundingBox) this.world.union(this.part.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld));
	}
	dispose() {
		for (const [mesh, value] of this.savedCulling) mesh.frustumCulled = value;
		this.savedCulling.clear();
	}
};
//#endregion
//#region src/interaction/navigation/navigationInput.ts
/** @entry Convert screen gestures into navigation intents. The host owns the camera and render scheduling. */
function bindNavigationInput(canvas, input, signal) {
	const doc = canvas.ownerDocument;
	const options = {
		passive: true,
		signal
	};
	let drag = null;
	canvas.addEventListener("pointerdown", (event) => {
		input.interrupt();
		if (event.button !== 0 || !event.isPrimary || event.pointerType === "touch" || event.ctrlKey || event.metaKey || event.shiftKey) return;
		drag?.abort.abort();
		const next = {
			pointerId: event.pointerId,
			abort: new AbortController(),
			events: []
		};
		drag = next;
		input.pivot(event.clientX, event.clientY, next.abort.signal).catch((error) => {
			if (!next.abort.signal.aborted) console.warn("Could not pick the rotation centre", error);
		}).finally(() => resume(next));
	}, options);
	canvas.addEventListener("pointermove", (event) => {
		if (event.buttons !== 0 || event.pointerType === "touch") input.requestFrame();
	}, options);
	doc.addEventListener("pointermove", (event) => {
		const events = drag?.events;
		if (!events || drag?.pointerId !== event.pointerId) return;
		event.stopImmediatePropagation();
		if (events.at(-1)?.type === "pointermove") events.pop();
		events.push(event);
	}, options);
	canvas.addEventListener("wheel", (event) => {
		input.interrupt();
		if (drag === null) return;
		if (drag.events !== null) drag.events.push(event);
		else if (!input.wheelWhileDragging(event)) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	}, {
		capture: true,
		signal
	});
	function replay(ready, includeMoves) {
		const events = ready.events;
		if (events === null) return;
		ready.events = null;
		for (const event of events) if (event.type === "wheel") canvas.dispatchEvent(event);
		else if (includeMoves) doc.dispatchEvent(event);
	}
	function resume(ready) {
		if (signal.aborted || drag !== ready) return;
		replay(ready, true);
		input.requestFrame();
	}
	function end(event) {
		if (drag?.pointerId !== event.pointerId) return;
		drag.abort.abort();
		if (event.type === "pointerup") replay(drag, false);
		drag = null;
		input.releasePivot();
		input.requestFrame();
	}
	doc.addEventListener("pointerup", end, {
		capture: true,
		...options
	});
	doc.addEventListener("pointercancel", end, {
		capture: true,
		...options
	});
	canvas.addEventListener("lostpointercapture", end, options);
	signal.addEventListener("abort", () => drag?.abort.abort(), { once: true });
}
//#endregion
//#region src/data/catalog/modelStore.ts
/** CPU lifetime and IDs. Render resources are owned separately by the scene adapter. */
var ModelStore = class {
	datasets = /* @__PURE__ */ new Map();
	next = 1;
	activeId = null;
	add(data) {
		const id = `model-${this.next++}`;
		this.datasets.set(id, data);
		return id;
	}
	get active() {
		return this.activeId === null ? void 0 : this.datasets.get(this.activeId);
	}
	activate(id) {
		if (!this.datasets.has(id)) return false;
		this.activeId = id;
		return true;
	}
	remove(id) {
		if (this.activeId === id) {
			const ids = [...this.datasets.keys()];
			this.activeId = ids[ids.indexOf(id) - 1] ?? ids[1] ?? null;
		}
		this.datasets.delete(id);
	}
};
//#endregion
//#region src/data/catalog/dataset.ts
/** Count source vertices and triangles independently of indexed or expanded GPU display buffers. */
function surfaceCounts(dataset) {
	let vertices = 0;
	let triangles = 0;
	for (const part of dataset.parts) {
		const points = part.position.length / 3;
		vertices += points;
		triangles += (part.index?.length ?? points) / 3;
	}
	return {
		vertices,
		triangles
	};
}
//#endregion
//#region src/interaction/navigation/viewDepthBounds.ts
var BOX_FACES = [
	[
		0,
		2,
		6,
		4
	],
	[
		1,
		5,
		7,
		3
	],
	[
		0,
		4,
		5,
		1
	],
	[
		2,
		3,
		7,
		6
	],
	[
		0,
		1,
		3,
		2
	],
	[
		4,
		6,
		7,
		5
	]
];
var SIDE_LIMIT = 1.04;
var vertices = (count) => Array.from({ length: count }, () => new THREE.Vector3());
/** @entry Measure the part of each model bound that can project into the viewport. */
var ViewDepthBounds = class {
	near = Infinity;
	far = 0;
	corners = vertices(8);
	first = vertices(8);
	second = vertices(8);
	sides = Array.from({ length: 4 }, () => new THREE.Plane());
	eye = new THREE.Vector3();
	boxNear = Infinity;
	boxFar = 0;
	update(camera, bounds) {
		this.near = Infinity;
		this.far = 0;
		if (!bounds.length) return;
		camera.updateWorldMatrix(true, false);
		this.eye.setFromMatrixPosition(camera.matrixWorld);
		this.setSides(camera.projectionMatrix);
		for (const box of bounds) this.includeBox(box, camera);
	}
	/** Fit depth planes without changing camera pose or magnification. */
	apply(camera, bounds) {
		this.update(camera, bounds);
		const { near: visibleNear, far: visibleFar } = this;
		if (visibleFar <= 0) return;
		const margin = Math.max((visibleFar - Math.max(0, visibleNear)) * .01, visibleFar * 1e-5, 1e-7);
		const far = visibleFar + margin;
		const orthographic = "isOrthographicCamera" in camera && camera.isOrthographicCamera;
		const floor = orthographic ? 0 : Math.min(.001, far * 1e-6);
		const front = Math.max(0, visibleNear);
		const frontPadding = orthographic ? margin : Math.min(Math.max(margin, front * .025), front * .05);
		const near = Math.max(floor, front - frontPadding);
		if (camera.near === near && camera.far === far) return;
		camera.near = near;
		camera.far = far;
		camera.updateProjectionMatrix();
	}
	setSides(projection) {
		const p = projection.elements;
		for (const [i, plane] of this.sides.entries()) {
			const row = i >> 1;
			const sign = i % 2 === 0 ? 1 : -1;
			plane.normal.set(p[3] * SIDE_LIMIT + sign * p[row], p[7] * SIDE_LIMIT + sign * p[4 + row], p[11] * SIDE_LIMIT + sign * p[8 + row]);
			plane.constant = p[15] * SIDE_LIMIT + sign * p[12 + row];
		}
	}
	includeBox(box, camera) {
		if (box.isEmpty()) return;
		const { min, max } = box;
		for (const [i, corner] of this.corners.entries()) corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(camera.matrixWorldInverse);
		if (this.corners.every((corner) => corner.z >= 0)) return;
		let entirelyInside = true;
		for (const plane of this.sides) {
			let inside = 0;
			for (const corner of this.corners) if (plane.distanceToPoint(corner) >= 0) inside++;
			if (inside === 0) return;
			if (inside !== this.corners.length) entirelyInside = false;
		}
		this.boxNear = Infinity;
		this.boxFar = 0;
		if (entirelyInside) this.includeDepth(this.corners, this.corners.length);
		else for (const face of BOX_FACES) this.includeFace(face);
		if (this.boxFar <= 0) return;
		if ("isPerspectiveCamera" in camera && camera.isPerspectiveCamera && box.containsPoint(this.eye)) this.boxNear = 0;
		this.near = Math.min(this.near, this.boxNear);
		this.far = Math.max(this.far, this.boxFar);
	}
	includeFace(face) {
		let input = this.first, output = this.second;
		let size = face.length;
		for (const [i, corner] of face.entries()) input[i].copy(this.corners[corner]);
		for (const plane of this.sides) {
			size = clipPolygon(input, size, output, plane);
			if (size === 0) return;
			[input, output] = [output, input];
		}
		this.includeDepth(input, size);
	}
	includeDepth(points, count) {
		for (let i = 0; i < count; i++) {
			const depth = -points[i].z;
			this.boxNear = Math.min(this.boxNear, depth);
			this.boxFar = Math.max(this.boxFar, depth);
		}
	}
};
/** Clip one ordered convex polygon against a plane, including its boundary. */
function clipPolygon(input, count, output, plane) {
	let size = 0;
	let from = input[count - 1];
	let start = plane.distanceToPoint(from);
	for (let i = 0; i < count; i++) {
		const to = input[i];
		const end = plane.distanceToPoint(to);
		if (start < 0 && end > 0 || start > 0 && end < 0) output[size++].lerpVectors(from, to, start / (start - end));
		if (end >= 0) output[size++].copy(to);
		from = to;
		start = end;
	}
	return size;
}
//#endregion
//#region src/interaction/navigation/controller.ts
var _offset = new THREE.Vector3();
var _axis = new THREE.Vector3();
var _wheelRay = new THREE.Vector3();
var _wheelAnchor = new THREE.Vector3();
/** Keep the cursor ray fixed without advancing the controller's rotation or damping. */
function dollyAtCursor(camera, controls, event, scale) {
	const rect = controls.domElement?.getBoundingClientRect();
	if (!rect?.width || !rect.height || scale === 1 || !Number.isFinite(scale) || scale <= 0) return false;
	const x = 2 * (event.clientX - rect.left) / rect.width - 1;
	const y = 1 - 2 * (event.clientY - rect.top) / rect.height;
	camera.updateWorldMatrix(true, false);
	if (camera instanceof THREE.PerspectiveCamera) {
		const distance = camera.position.distanceTo(controls.target);
		const next = THREE.MathUtils.clamp(distance * scale, controls.minDistance, controls.maxDistance);
		_wheelRay.set(x, y, .5).unproject(camera).sub(camera.position).normalize();
		camera.position.addScaledVector(_wheelRay, distance - next);
		controls.target.copy(_wheelRay.set(0, 0, -next).applyQuaternion(camera.quaternion).add(camera.position));
	} else if (camera instanceof THREE.OrthographicCamera) {
		_wheelAnchor.set(x, y, 0).unproject(camera);
		camera.zoom = THREE.MathUtils.clamp(camera.zoom / scale, controls.minZoom, controls.maxZoom);
		camera.updateProjectionMatrix();
		_wheelRay.set(x, y, 0).unproject(camera);
		_wheelAnchor.sub(_wheelRay);
		camera.position.add(_wheelAnchor);
		controls.target.add(_wheelAnchor);
	}
	camera.updateWorldMatrix(true, false);
	return true;
}
/**
* Orbits the camera without a controller: azimuth around the camera's own up axis, then pitch
* around its right axis. Unlike a Y-up spherical conversion this still behaves for the top and
* bottom standard views, where camera.up is ±Z rather than +Y.
*/
function orbitCamera(camera, target, horizontal, vertical) {
	_offset.copy(camera.position).sub(target);
	if (_offset.lengthSq() < 1e-12) return;
	_axis.copy(camera.up).normalize();
	_offset.applyAxisAngle(_axis, -horizontal);
	_axis.crossVectors(_offset, camera.up);
	if (_axis.lengthSq() > 1e-12) _offset.applyAxisAngle(_axis.normalize(), vertical);
	camera.position.copy(target).add(_offset);
	camera.lookAt(target);
}
function arcballInternals(controls) {
	return controls;
}
var OrbitAdapter = class {
	kind = "orbit";
	controls;
	constructor(camera, canvas) {
		this.controls = new OrbitControls(camera, canvas);
		this.controls.enableDamping = true;
		this.controls.dampingFactor = .12;
		this.controls.screenSpacePanning = true;
		this.controls.zoomToCursor = true;
	}
	get target() {
		return this.controls.target;
	}
	update() {
		this.controls.update();
	}
	wheelWhileDragging(event) {
		if (!this.controls.enabled || !this.controls.enableZoom) return;
		const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
		const scale = Math.pow(.95, -event.deltaY * units * this.controls.zoomSpeed * .01);
		if (dollyAtCursor(this.controls.object, this.controls, event, scale)) this.notifyChange();
	}
	shiftAnchor() {}
	rotateView(horizontal, vertical) {
		this.controls.rotateLeft(horizontal);
		this.controls.rotateUp(vertical);
		this.controls.update();
	}
	/** OrbitControls re-derives its spherical coordinates from the live camera on every update. */
	syncCamera() {}
	settle() {
		const damping = this.controls.enableDamping;
		this.controls.enableDamping = false;
		this.controls.update();
		this.controls.enableDamping = damping;
	}
	handleResize() {}
	notifyChange() {
		this.controls.dispatchEvent({ type: "change" });
	}
	addEventListener(type, listener) {
		this.controls.addEventListener(type, listener);
	}
	dispose() {
		this.controls.dispose();
	}
};
var ArcballAdapter = class {
	kind = "arcball";
	controls;
	internals;
	camera;
	constructor(camera, canvas, scene) {
		this.camera = camera;
		this.controls = new ArcballControls(camera, canvas, scene);
		this.internals = arcballInternals(this.controls);
		this.controls.cursorZoom = true;
		this.controls.setGizmosVisible(false);
		this.controls.enableFocus = false;
		this.controls.adjustNearFar = false;
	}
	get target() {
		return this.internals.target;
	}
	get viewTarget() {
		return this.internals._gizmos?.position ?? this.target;
	}
	update() {
		this.controls.update();
	}
	/**
	* Arcball rotates around its gizmo anchor and compares `target` with a cached copy every
	* update() — a target that moved without its anchor would rebuild the gizmo geometry. Carry
	* all three along with the host's shift instead.
	*/
	shiftAnchor(delta) {
		const gizmos = this.internals._gizmos;
		if (gizmos !== void 0) {
			gizmos.position.add(delta);
			gizmos.updateMatrix();
		}
		this.internals._currentTarget?.add(delta);
	}
	rotateView(horizontal, vertical) {
		this.reanchor();
		orbitCamera(this.camera, this.internals.target, horizontal, vertical);
		this.syncCamera();
		this.notifyChange();
	}
	syncCamera() {
		this.camera.updateMatrix();
		this.internals.updateMatrixState();
	}
	settle() {
		const animations = this.controls.enableAnimations;
		this.controls.enableAnimations = false;
		this.controls.update();
		this.controls.enableAnimations = animations;
	}
	handleResize() {}
	notifyChange() {
		this.controls.dispatchEvent({ type: "change" });
	}
	addEventListener(type, listener) {
		this.controls.addEventListener(type, listener);
	}
	dispose() {
		this.controls.dispose();
	}
	/**
	* Arcball pans by moving its gizmo anchor while `target` stays put, and update() looks at the
	* anchor. Re-anchoring before a NavCube rotation keeps the pivot on the visible centre.
	*/
	reanchor() {
		const gizmos = this.internals._gizmos;
		if (gizmos !== void 0) this.internals.target.copy(gizmos.position);
	}
};
var TrackballAdapter = class {
	kind = "trackball";
	controls;
	camera;
	wheelCursor = new THREE.Vector2();
	wheelShift = new THREE.Vector3();
	gestures = new AbortController();
	constructor(camera, canvas) {
		this.camera = camera;
		this.controls = new TrackballControls(camera, canvas);
		this.controls.staticMoving = false;
		this.controls.dynamicDampingFactor = .14;
		this.controls.rotateSpeed = 1.1;
		const options = {
			passive: true,
			signal: this.gestures.signal
		};
		canvas.addEventListener("wheel", (event) => {
			const rect = canvas.getBoundingClientRect();
			if (rect.width && rect.height) this.wheelCursor.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
		}, options);
		canvas.addEventListener("pointerdown", () => this.wheelCursor.set(0, 0), options);
	}
	get target() {
		return this.controls.target;
	}
	update() {
		if (this.wheelCursor.lengthSq() === 0) {
			this.controls.update();
			return;
		}
		const before = this.focalHalfHeight();
		this.controls.update();
		const change = before - this.focalHalfHeight();
		if (change === 0) return;
		const projection = this.camera.projectionMatrix.elements;
		const aspect = projection[5] / projection[0];
		this.wheelShift.set(this.wheelCursor.x * aspect * change, this.wheelCursor.y * change, 0).applyQuaternion(this.camera.quaternion);
		this.camera.position.add(this.wheelShift);
		this.target.add(this.wheelShift);
		this.camera.updateMatrixWorld();
	}
	wheelWhileDragging(event) {
		const { controls } = this;
		if (!controls.enabled || controls.noZoom) return;
		const units = event.deltaMode === 1 ? .01 : event.deltaMode === 2 ? .025 : 25e-5;
		const scale = Math.exp(event.deltaY * units * controls.zoomSpeed / controls.dynamicDampingFactor);
		if (dollyAtCursor(this.camera, controls, event, scale)) this.notifyChange();
	}
	focalHalfHeight() {
		return (this.camera instanceof THREE.PerspectiveCamera ? this.camera.position.distanceTo(this.target) : 1) / this.camera.projectionMatrix.elements[5];
	}
	shiftAnchor() {}
	rotateView(horizontal, vertical) {
		orbitCamera(this.camera, this.controls.target, horizontal, vertical);
		this.controls.update();
	}
	/** TrackballControls rebuilds its eye vector from the live camera and re-syncs its own cache. */
	syncCamera() {}
	settle() {
		const staticMoving = this.controls.staticMoving;
		this.controls.staticMoving = true;
		this.update();
		this.controls.staticMoving = staticMoving;
	}
	handleResize() {
		this.controls.handleResize();
	}
	notifyChange() {
		this.controls.dispatchEvent({ type: "change" });
	}
	addEventListener(type, listener) {
		this.controls.addEventListener(type, listener);
	}
	dispose() {
		this.gestures.abort();
		this.controls.dispose();
	}
};
function createController(kind, camera, canvas, scene) {
	switch (kind) {
		case "arcball": return new ArcballAdapter(camera, canvas, scene);
		case "trackball": return new TrackballAdapter(camera, canvas);
		default: return new OrbitAdapter(camera, canvas);
	}
}
/**
* The object the stage holds. It stays alive across controller and camera switches so NavCube's
* single "change" subscription and `stage.controls.target` reads keep working, whichever model and
* whichever camera is active.
*/
var ControllerHost = class {
	camera;
	canvas;
	scene;
	current;
	listeners = /* @__PURE__ */ new Set();
	/**
	* Called with the pivot whenever a drag actually rotates about it, so the stage can show its
	* marker. Fires once per frame that rotated, not once per press.
	*/
	onPivotRotate = null;
	/** World point a drag rotates around; null means "the focal point", the classic behaviour. */
	pivot = null;
	/** Camera orientation at the last settled frame, to recover the rotation a controller applied. */
	pivotQuaternion = new THREE.Quaternion();
	appliedRotation = new THREE.Quaternion();
	pivotOffset = new THREE.Vector3();
	pivotShift = new THREE.Vector3();
	constructor(camera, canvas, scene, kind) {
		this.camera = camera;
		this.canvas = canvas;
		this.scene = scene;
		this.current = createController(kind, camera, canvas, scene);
		this.bridge();
	}
	get kind() {
		return this.current.kind;
	}
	get target() {
		return this.current.target;
	}
	get viewTarget() {
		return this.current.viewTarget ?? this.target;
	}
	/**
	* Swaps the navigation model in place. The camera pose and focal point are carried over, because
	* ArcballControls' constructor re-aims the camera at the origin via setCamera().
	*/
	setKind(kind) {
		if (kind === this.current.kind) return;
		this.rebuild(kind, this.camera);
	}
	/** Hand the same navigation model to another camera, e.g. when the projection changes. */
	setCamera(camera) {
		if (camera === this.camera) return;
		this.camera = camera;
		this.rebuild(this.current.kind, camera);
	}
	/** Rebuild from a saved pose, dropping gesture and damping state from the previous view. */
	restoreView(kind, target) {
		this.rebuild(kind, this.camera, target);
	}
	update() {
		this.current.update();
		this.settlePivot();
	}
	wheelWhileDragging(event) {
		this.settlePivot();
		if (!this.current.wheelWhileDragging) {
			this.camera.updateWorldMatrix(true, false);
			return false;
		}
		this.current.wheelWhileDragging(event);
		return true;
	}
	/**
	* @entry Orbit around `point` from now on, without moving the image.
	*
	* All three controllers rotate about their focal point, and that focal point is pinned to the
	* centre of the screen by their own `lookAt` — so pressing on a part cannot simply move it.
	* The host instead re-expresses whatever they rotated as a rotation about `point`: rotating
	* about the focal point T and then translating by (I − R)(P − T) is exactly a rotation about P,
	* and translating the focal point along keeps the controller's `lookAt` consistent.
	*/
	setPivot(point, rotationAtPress) {
		this.pivot = point.clone();
		this.pivotQuaternion.copy(rotationAtPress);
	}
	/** Forget the cursor pivot; the next rotation is about the focal point again. */
	clearPivot() {
		this.pivot = null;
	}
	shiftAnchor(delta) {
		this.current.shiftAnchor(delta);
	}
	/** See `setPivot`. Runs after every controller update, so it sees one drag step at a time. */
	settlePivot() {
		const pivot = this.pivot;
		if (pivot === null || this.pivotQuaternion.equals(this.camera.quaternion)) return;
		const dot = Math.min(1, Math.abs(this.pivotQuaternion.dot(this.camera.quaternion)));
		if (2 * Math.acos(dot) < 1e-4) {
			this.pivotQuaternion.copy(this.camera.quaternion);
			return;
		}
		const target = this.current.target;
		this.appliedRotation.copy(this.pivotQuaternion).invert().premultiply(this.camera.quaternion);
		this.onPivotRotate?.(pivot);
		this.pivotOffset.copy(pivot).sub(target);
		this.pivotShift.copy(this.pivotOffset).applyQuaternion(this.appliedRotation).negate().add(this.pivotOffset);
		this.pivotQuaternion.copy(this.camera.quaternion);
		if (this.pivotShift.length() > this.pivotOffset.length() * 4 + 1e-6) {
			this.pivot = null;
			return;
		}
		this.camera.position.add(this.pivotShift);
		target.add(this.pivotShift);
		this.current.shiftAnchor(this.pivotShift);
		this.current.syncCamera();
	}
	rotateView(horizontal, vertical) {
		this.current.rotateView(horizontal, vertical);
	}
	syncCamera() {
		this.current.syncCamera();
	}
	settle() {
		this.current.settle();
	}
	handleResize() {
		this.current.handleResize();
	}
	notifyChange() {
		for (const listener of this.listeners) listener();
	}
	addEventListener(_type, listener) {
		this.listeners.add(listener);
	}
	dispose() {
		this.current.dispose();
		this.listeners.clear();
	}
	bridge() {
		this.current.addEventListener("change", () => this.notifyChange());
	}
	/** A fresh controller for the given model and camera, carrying the pose and focal point over. */
	rebuild(kind, camera, target = this.current.target) {
		this.pivot = null;
		const focal = target.clone();
		const position = camera.position.clone();
		const quaternion = camera.quaternion.clone();
		const up = camera.up.clone();
		this.current.dispose();
		this.current = createController(kind, camera, this.canvas, this.scene);
		camera.position.copy(position);
		camera.quaternion.copy(quaternion);
		camera.up.copy(up);
		this.current.target.copy(focal);
		this.current.update();
		this.current.syncCamera();
		this.bridge();
		this.notifyChange();
	}
};
//#endregion
//#region src/interaction/navigation/cameraNavigation.ts
/** The viewer's vertical field of view; also converts between a perspective distance and an ortho zoom. */
var PERSPECTIVE_FOV = 45;
var VIEW_DIRECTIONS = {
	front: [
		0,
		0,
		1
	],
	back: [
		0,
		0,
		-1
	],
	left: [
		-1,
		0,
		0
	],
	right: [
		1,
		0,
		0
	],
	top: [
		0,
		1,
		0
	],
	bottom: [
		0,
		-1,
		0
	],
	iso: [
		1,
		.8,
		1
	]
};
/** Own both cameras, their controls, framing and pose transitions for one viewport. */
var CameraNavigation = class {
	canvas;
	host;
	camera;
	controls;
	perspectiveCamera;
	orthographicCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 5e3);
	projection = "perspective";
	viewDepth = new ViewDepthBounds();
	viewTransition = null;
	constructor(canvas, scene, host) {
		this.canvas = canvas;
		this.host = host;
		this.perspectiveCamera = new THREE.PerspectiveCamera(PERSPECTIVE_FOV, 1, .1, 5e3);
		this.perspectiveCamera.position.set(70, 55, 70);
		this.perspectiveCamera.lookAt(0, 0, 0);
		this.camera = this.perspectiveCamera;
		this.controls = new ControllerHost(this.camera, canvas, scene, "orbit");
		this.controls.addEventListener("change", () => host.invalidate());
	}
	interrupt() {
		this.viewTransition = null;
	}
	/** Move the cursor pivot, or clear it, and keep its marker in step. */
	clearPivot() {
		this.controls.clearPivot();
		this.host.onPivotCleared();
	}
	setPivot(point, rotationAtPress) {
		this.controls.setPivot(point, rotationAtPress);
		this.host.invalidate();
	}
	get controllerKind() {
		return this.controls.kind;
	}
	/** Swaps the camera navigation model, keeping the current pose and focal point. */
	setController(kind) {
		if (kind === this.controls.kind) return;
		this.viewTransition = null;
		this.clearPivot();
		this.controls.settle();
		this.controls.setKind(kind);
	}
	fitBounds(box, animate) {
		this.host.invalidate();
		this.viewTransition = null;
		this.clearPivot();
		const sphere = box.getBoundingSphere(new THREE.Sphere());
		const radius = Math.max(sphere.radius, .001);
		const distance = this.fitDistance(radius);
		const zoom = this.fitZoom(radius);
		const direction = this.camera.position.clone().sub(this.controls.target);
		if (direction.lengthSq() < 1e-9) direction.set(...VIEW_DIRECTIONS.iso);
		direction.normalize();
		const fromDistance = this.camera.position.distanceTo(this.controls.target);
		if (animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) this.viewTransition = {
			started: performance.now(),
			fromRotation: this.camera.quaternion.clone(),
			rotation: this.camera.quaternion.clone(),
			fromTarget: this.controls.target.clone(),
			target: sphere.center,
			fromDistance,
			distance,
			fromZoom: this.currentZoom(),
			zoom,
			up: this.camera.up.clone()
		};
		else {
			this.controls.target.copy(sphere.center);
			this.camera.position.copy(sphere.center).addScaledVector(direction, distance);
			this.applyZoom(zoom);
		}
		this.camera.updateProjectionMatrix();
		this.host.onFrameBounds(sphere.center.x, box.min.y, sphere.center.z);
		this.controls.update();
		this.controls.syncCamera();
	}
	setStandardView(view, animate = true) {
		this.setViewDirection(VIEW_DIRECTIONS[view], animate);
	}
	/** @entry Frame the active model from a face, edge or corner direction. */
	setViewDirection([x, y, z], animate = true) {
		this.host.invalidate();
		this.clearPivot();
		const bounds = this.host.bounds();
		const target = bounds === null || bounds.isEmpty() ? new THREE.Vector3(0, 0, 0) : bounds.getBoundingSphere(new THREE.Sphere()).center;
		const radius = bounds === null || bounds.isEmpty() ? 60 : Math.max(bounds.getBoundingSphere(new THREE.Sphere()).radius, .001);
		const distance = this.fitDistance(radius);
		const zoom = this.fitZoom(radius);
		const up = x === 0 && z === 0 ? new THREE.Vector3(0, 0, -Math.sign(y)) : new THREE.Vector3(0, 1, 0);
		const direction = new THREE.Vector3(x, y, z).normalize();
		const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(direction, new THREE.Vector3(), up));
		this.controls.settle();
		this.viewTransition = null;
		const fromDistance = this.camera.position.distanceTo(this.controls.target);
		if (animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) this.viewTransition = {
			started: performance.now(),
			fromRotation: this.camera.quaternion.clone(),
			rotation,
			fromTarget: this.controls.target.clone(),
			target,
			fromDistance,
			distance,
			fromZoom: this.currentZoom(),
			zoom,
			up
		};
		else {
			this.camera.up.copy(up);
			this.controls.target.copy(target);
			this.camera.position.copy(target).addScaledVector(direction, distance);
			this.applyZoom(zoom);
			this.controls.update();
		}
		this.camera.updateProjectionMatrix();
		this.controls.syncCamera();
	}
	get projectionKind() {
		return this.projection;
	}
	/** @entry Capture a detached camera bookmark for the current scene. */
	captureCameraView() {
		return {
			projection: this.projection,
			controller: this.controllerKind,
			position: this.camera.position.clone(),
			rotation: this.camera.quaternion.clone(),
			up: this.camera.up.clone(),
			target: this.controls.viewTarget.clone(),
			zoom: this.camera.zoom,
			near: this.camera.near,
			far: this.camera.far
		};
	}
	/** @entry Recall a viewpoint through the same camera and controls used by navigation. */
	restoreCameraView(view) {
		this.viewTransition = null;
		this.clearPivot();
		this.setProjection(view.projection);
		this.camera.position.copy(view.position);
		this.camera.quaternion.copy(view.rotation);
		this.camera.up.copy(view.up);
		this.camera.zoom = view.zoom;
		this.camera.near = view.near;
		this.camera.far = view.far;
		this.camera.updateProjectionMatrix();
		this.controls.restoreView(view.controller, view.target);
		this.host.invalidate();
	}
	/**
	* Switches between a perspective and an orthographic camera, carrying the pose and the *apparent
	* size* across so the model does not jump: a perspective camera's framing is a distance, an
	* orthographic one's is a zoom over a unit frustum, and the two convert through the field of view.
	*/
	setProjection(projection) {
		if (projection === this.projection) return;
		this.viewTransition = null;
		this.clearPivot();
		this.controls.settle();
		const height = this.visibleHeight();
		const next = projection === "orthographic" ? this.orthographicCamera : this.perspectiveCamera;
		next.position.copy(this.camera.position);
		next.quaternion.copy(this.camera.quaternion);
		next.up.copy(this.camera.up);
		if (isOrthographic(next)) {
			const aspect = this.viewportAspect;
			next.left = -aspect;
			next.right = aspect;
			next.top = 1;
			next.bottom = -1;
			next.zoom = 2 / height;
		} else {
			next.aspect = this.viewportAspect;
			const direction = this.camera.position.clone().sub(this.controls.target);
			if (direction.lengthSq() < 1e-9) direction.set(...VIEW_DIRECTIONS.iso);
			const distance = height / (2 * Math.tan(THREE.MathUtils.degToRad(PERSPECTIVE_FOV) / 2));
			next.position.copy(this.controls.target).addScaledVector(direction.normalize(), distance);
		}
		next.updateProjectionMatrix();
		this.projection = projection;
		this.host.invalidate();
		this.camera = next;
		this.controls.setCamera(next);
		this.controls.update();
	}
	/** @entry Fit depth to model bounds clipped to the current viewport. */
	updateDepthRange(bounds) {
		this.viewDepth.apply(this.camera, bounds);
	}
	/** A sphere containing everything worth framing; the fallback matches the empty scene's grid. */
	viewRadius() {
		const bounds = this.host.bounds();
		if (bounds !== null && !bounds.isEmpty()) return Math.max(bounds.min.distanceTo(bounds.max) / 2, .001);
		return 60;
	}
	/** Canvas aspect; framing needs it for either projection, and the entity panel resizes around it. */
	get viewportAspect() {
		return Math.max(this.canvas.clientWidth, 1) / Math.max(this.canvas.clientHeight, 1);
	}
	/** Perspective framing is a distance from the focal point; the limiting half-angle accounts for the viewport. */
	fitDistance(radius) {
		const verticalFov = THREE.MathUtils.degToRad(PERSPECTIVE_FOV);
		const fov = Math.min(verticalFov, 2 * Math.atan(Math.tan(verticalFov / 2) * this.viewportAspect));
		return radius / Math.sin(fov / 2) * 1.08;
	}
	/** The orthographic equivalent: a unit frustum scaled by zoom, so fit is a single number. */
	fitZoom(radius) {
		return Math.min(1, this.viewportAspect) / (radius * 1.08);
	}
	/** World height the camera shows across the focal plane, whichever projection is active. */
	visibleHeight() {
		if (isOrthographic(this.camera)) return 2 / this.camera.zoom;
		return 2 * Math.tan(THREE.MathUtils.degToRad(PERSPECTIVE_FOV) / 2) * this.camera.position.distanceTo(this.controls.target);
	}
	currentZoom() {
		return isOrthographic(this.camera) ? this.camera.zoom : 1;
	}
	applyZoom(zoom) {
		if (isOrthographic(this.camera)) this.camera.zoom = zoom;
	}
	/** Direct cube dragging interrupts a pending snap at its current pose. */
	rotateView(horizontal, vertical) {
		this.viewTransition = null;
		this.clearPivot();
		this.controls.rotateView(horizontal, vertical);
	}
	get orthographicUnitsPerPixel() {
		return this.projection === "orthographic" ? this.visibleHeight() / Math.max(this.canvas.clientHeight, 1) : null;
	}
	resize(width, height) {
		if (isOrthographic(this.camera)) {
			this.camera.left = -(width / height);
			this.camera.right = width / height;
		} else this.camera.aspect = width / height;
		this.camera.updateProjectionMatrix();
		this.controls.handleResize();
	}
	update(now) {
		const transition = this.viewTransition;
		if (transition) {
			this.host.invalidate();
			const t = Math.min((now - transition.started) / 400, 1);
			const eased = t * t * (3 - 2 * t);
			this.controls.target.lerpVectors(transition.fromTarget, transition.target, eased);
			this.camera.quaternion.slerpQuaternions(transition.fromRotation, transition.rotation, eased);
			this.camera.position.set(0, 0, THREE.MathUtils.lerp(transition.fromDistance, transition.distance, eased)).applyQuaternion(this.camera.quaternion).add(this.controls.target);
			this.camera.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
			if (isOrthographic(this.camera)) {
				this.camera.zoom = THREE.MathUtils.lerp(transition.fromZoom, transition.zoom, eased);
				this.camera.updateProjectionMatrix();
			}
			if (t === 1) {
				this.camera.up.copy(transition.up);
				this.viewTransition = null;
				this.controls.update();
				this.controls.syncCamera();
			} else this.controls.syncCamera();
			this.controls.notifyChange();
		} else this.controls.update();
	}
	dispose() {
		this.controls.dispose();
	}
};
/**
* three marks cameras with runtime flags, but its typings declare them as plain booleans, so they
* cannot narrow a union on their own.
*/
function isOrthographic(camera) {
	return camera.isOrthographicCamera === true;
}
//#endregion
//#region src/renderer/geometry/environment.ts
/**
* A few small, very bright box lights over a near-black ambient, which is how a real studio HDR is
* built. A box rather than a blob because a crisp edge is what reads as a reflection: this is the
* light that puts the streak along a car's shoulder line.
*/
var LIGHTS = [
	{
		u: .7,
		v: .2,
		halfU: .1,
		halfV: .06,
		feather: .03,
		strength: 18
	},
	{
		u: .22,
		v: .32,
		halfU: .08,
		halfV: .05,
		feather: .03,
		strength: 7
	},
	{
		u: .45,
		v: .5,
		halfU: .34,
		halfV: .015,
		feather: .02,
		strength: 5
	}
];
/**
* A studio environment, generated in memory as a half-float HDR map.
*
* Glass and painted metal only read as such through their reflections: a dielectric has ~4% Fresnel
* reflectance, so with nothing to reflect a window stays invisible while its transmission quietly
* shows the cabin behind it, and paint looks like flat plastic. Shipping an HDR would break the
* offline-first promise, so the map is painted here instead.
*
* The values matter as much as the shapes: an 8-bit map clamps at 1.0, which leaves lit surfaces a
* uniform wash — the reflections need to be far brighter than the ambient to punch. Half float keeps
* them linear and unbounded while staying filterable everywhere, and because the ambient stays dark
* the scene keeps its dark studio look instead of washing out.
*/
function createStudioEnvironment() {
	const width = 256;
	const height = 128;
	const data = new Uint16Array(width * height * 4);
	for (let y = 0; y < height; y += 1) {
		const v = (y + .5) / height;
		const sky = Math.max(0, 1 - v * 2);
		const floor = Math.max(0, v * 2 - 1);
		for (let x = 0; x < width; x += 1) {
			const u = (x + .5) / width;
			let r = .02 + sky * .16 + floor * .03;
			let g = .025 + sky * .18 + floor * .03;
			let b = .035 + sky * .22 + floor * .03;
			for (const light of LIGHTS) {
				const raw = Math.abs(u - light.u);
				const du = Math.max(0, Math.min(raw, 1 - raw) - light.halfU) / light.feather;
				const dv = Math.max(0, Math.abs(v - light.v) - light.halfV) / light.feather;
				const distance = Math.sqrt(du * du + dv * dv);
				if (distance >= 1) continue;
				const falloff = (1 - distance) ** 2 * light.strength;
				r += falloff;
				g += falloff * .98;
				b += falloff * .94;
			}
			const index = (y * width + x) * 4;
			data[index] = THREE.DataUtils.toHalfFloat(r);
			data[index + 1] = THREE.DataUtils.toHalfFloat(g);
			data[index + 2] = THREE.DataUtils.toHalfFloat(b);
			data[index + 3] = THREE.DataUtils.toHalfFloat(1);
		}
	}
	const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
	texture.mapping = THREE.EquirectangularReflectionMapping;
	texture.minFilter = THREE.LinearFilter;
	texture.magFilter = THREE.LinearFilter;
	texture.generateMipmaps = false;
	texture.needsUpdate = true;
	return texture;
}
var axes = [
	0,
	1,
	2
];
var zero = [
	0,
	0,
	0
];
function shiftedOverlap(part, other, offset, ratio, gap) {
	return axes.every((axis) => {
		const motion = (offset[axis] - other.offset[axis]) * ratio;
		return part.box[axis] + motion < other.box[axis + 3] + gap && part.box[axis + 3] + motion > other.box[axis] - gap;
	});
}
function crossesDuringTravel(part, other, offset, tolerance) {
	let enter = 0;
	let leave = 2;
	for (const axis of axes) {
		const velocity = offset[axis] - other.offset[axis];
		const low = other.box[axis] + tolerance - part.box[axis + 3];
		const high = other.box[axis + 3] - tolerance - part.box[axis];
		if (low >= high) return false;
		if (Math.abs(velocity) <= tolerance) {
			if (low >= 0 || high <= 0) return false;
			continue;
		}
		const a = low / velocity, b = high / velocity;
		enter = Math.max(enter, Math.min(a, b));
		leave = Math.min(leave, Math.max(a, b));
		if (enter >= leave) return false;
	}
	return enter > 0 || !shiftedOverlap(part, other, zero, 0, -tolerance);
}
function fits(part, neighbors, offset, gap) {
	for (const other of neighbors) {
		if (other === part) continue;
		if (shiftedOverlap(part, other, offset, 1, gap) || shiftedOverlap(part, other, offset, 2, gap) || crossesDuringTravel(part, other, offset, gap * .001)) return false;
	}
	return true;
}
function requiredTravel(part, neighbors, { axis, sign }, gap) {
	let required = gap;
	for (const other of neighbors) {
		if (other === part || !shiftedOverlap(part, other, zero, 0, 0)) continue;
		if (axes.some((k) => k !== axis && (part.box[k] >= other.box[k + 3] + other.offset[k] + gap || part.box[k + 3] <= other.box[k] + other.offset[k] - gap))) continue;
		const distance = sign > 0 ? other.box[axis + 3] - part.box[axis] : part.box[axis + 3] - other.box[axis];
		required = Math.max(required, distance + sign * other.offset[axis] + gap * 2);
	}
	return required;
}
function directions(part, anchor) {
	const options = axes.flatMap((axis) => [{
		axis,
		sign: 1
	}, {
		axis,
		sign: -1
	}]);
	const distance = ({ axis, sign }) => sign > 0 ? anchor.box[axis + 3] - part.box[axis] : part.box[axis + 3] - anchor.box[axis];
	return options.sort((a, b) => {
		const side = (choice) => choice.sign * (part.center[choice.axis] - anchor.center[choice.axis]) < 0 ? 1 : 0;
		return side(a) - side(b) || distance(a) - distance(b) || b.axis - a.axis;
	});
}
function chooseOffset(part, anchor, neighbors, span, gap, limit) {
	const nominal = Math.min(limit, Math.max(span * .09, Math.hypot(...part.size) * .28));
	let short = zero;
	for (const dir of directions(part, anchor)) {
		const minimum = requiredTravel(part, neighbors, dir, gap);
		if (minimum > limit) continue;
		const vector = (distance) => {
			const result = [
				0,
				0,
				0
			];
			result[dir.axis] = dir.sign * distance;
			return result;
		};
		const full = vector(Math.max(minimum, nominal));
		if (fits(part, neighbors, full, gap)) return full;
		if (short === zero && minimum < nominal) for (const distance of [
			(minimum + nominal) / 2,
			Math.max(minimum, nominal / 4),
			minimum
		]) {
			const candidate = vector(distance);
			if (fits(part, neighbors, candidate, gap)) {
				short = candidate;
				break;
			}
		}
	}
	return short;
}
function isArray(parts, anchor, assembly, gap) {
	if (parts.length < 4 || parts.some((part) => axes.some((axis) => Math.abs(part.size[axis] - anchor.size[axis]) > Math.max(gap, anchor.size[axis] * .02)))) return false;
	const axis = axes.reduce((best, next) => assembly[next + 3] - assembly[next] > assembly[best + 3] - assembly[best] ? next : best);
	const ordered = parts.slice().sort((a, b) => a.box[axis] - b.box[axis]);
	for (let i = 0; i < ordered.length; i++) for (let j = i + 1; j < ordered.length && ordered[j].box[axis] < ordered[i].box[axis + 3]; j++) if (shiftedOverlap(ordered[i], ordered[j], zero, 0, -gap * .001)) return false;
	return true;
}
/** @entry Plan stable world-axis offsets from the assembled bounds. Source parts remain untouched. */
function planExplodeLayout(bounds, assembly) {
	if (bounds.length < 2) return {
		offsets: bounds.map(() => zero),
		anchor: null,
		stalled: 0
	};
	const parts = bounds.map((box) => ({
		box,
		center: [
			(box[0] + box[3]) / 2,
			(box[1] + box[4]) / 2,
			(box[2] + box[5]) / 2
		],
		size: [
			box[3] - box[0],
			box[4] - box[1],
			box[5] - box[2]
		],
		offset: zero
	}));
	const span = Math.hypot(assembly[3] - assembly[0], assembly[4] - assembly[1], assembly[5] - assembly[2]);
	const gap = Math.max(span * 5e-4, 1e-9);
	const center = [
		(assembly[0] + assembly[3]) / 2,
		(assembly[1] + assembly[4]) / 2,
		(assembly[2] + assembly[5]) / 2
	];
	const radius = (part, origin) => Math.hypot(part.center[0] - origin[0], part.center[1] - origin[1], part.center[2] - origin[2]);
	const limit = Math.max(gap, parts.reduce((max, part) => Math.max(max, radius(part, center)), 0) * 1.8 + span * .2275);
	const volume = ({ size: [x, y, z] }) => Math.max(x, gap) * Math.max(y, gap) * Math.max(z, gap);
	const anchor = parts.reduce((largest, part) => volume(part) > volume(largest) ? part : largest);
	if (isArray(parts, anchor, assembly, gap)) return {
		anchor: null,
		stalled: 0,
		offsets: parts.map(({ center: [x, y, z] }) => [
			(x - center[0]) * .8,
			(y - center[1]) * .8,
			(z - center[2]) * .8
		])
	};
	const sorted = parts.filter((part) => part !== anchor).sort((a, b) => radius(b, anchor.center) - radius(a, anchor.center));
	const weights = axes.map((axis) => Math.min(4, Math.sqrt(span / Math.max(gap, assembly[axis + 3] - assembly[axis]))));
	let largestTravel = gap;
	for (const part of sorted) {
		const [x, y, z] = part.center;
		part.offset = [
			(x - anchor.center[0]) * weights[0],
			(y - anchor.center[1]) * weights[1],
			(z - anchor.center[2]) * weights[2]
		];
		largestTravel = Math.max(largestTravel, Math.hypot(...part.offset));
	}
	const stretch = Math.min(2.2, limit / largestTravel);
	for (const part of sorted) part.offset = [
		part.offset[0] * stretch,
		part.offset[1] * stretch,
		part.offset[2] * stretch
	];
	let pending = sorted;
	for (let pass = 0; pending.length && pass < 2; pass++) pending = pending.filter((part) => {
		const choice = chooseOffset(part, anchor, parts, span, gap, limit);
		if (choice === zero) return true;
		part.offset = choice;
		return false;
	});
	return {
		offsets: parts.map((part) => part.offset),
		anchor: parts.indexOf(anchor),
		stalled: sorted.filter(({ offset }) => offset.every((value) => value === 0)).length
	};
}
//#endregion
//#region src/renderer/geometry/edgeHighlight.ts
/** @entry Own the small overlay for one picked edge. It borrows the source line's transform. */
var EdgeHighlight = class {
	root;
	width;
	hit = null;
	line = null;
	material;
	constructor(root, color, width) {
		this.root = root;
		this.width = width;
		this.material = createEdgeMaterial(width, color);
		this.material.userData.inspectionEdge = true;
		this.material.polygonOffsetUnits = -4;
	}
	set(hit, visible, edgeWidth) {
		if (!sameEdge(this.hit, hit)) {
			this.clear();
			this.hit = hit;
			if (hit !== null) {
				const source = edgeSourceMesh(hit.line);
				const offset = (source ? cadLayerDepth(source) : 0) - 4;
				if (this.material.polygonOffsetUnits !== offset) {
					this.material.polygonOffsetUnits = offset;
					this.material.needsUpdate = true;
				}
				const start = hit.line.geometry.getAttribute("instanceStart");
				const end = hit.line.geometry.getAttribute("instanceEnd");
				const positions = new Float32Array(hit.count * 6);
				for (let i = 0; i < hit.count; i++) {
					const segment = hit.start + i;
					positions.set([
						start.getX(segment),
						start.getY(segment),
						start.getZ(segment),
						end.getX(segment),
						end.getY(segment),
						end.getZ(segment)
					], i * 6);
				}
				const geometry = new LineSegmentsGeometry().setPositions(positions);
				const line = new LineSegments2(geometry, this.material);
				line.matrixAutoUpdate = false;
				line.matrixWorldAutoUpdate = false;
				line.matrixWorld = hit.line.matrixWorld;
				line.renderOrder = 2;
				this.root.add(line);
				this.line = line;
			}
		}
		if (this.line !== null) {
			this.line.visible = visible;
			this.material.linewidth = Math.max(this.width, edgeWidth + 1);
		}
	}
	clear() {
		this.hit = null;
		if (this.line === null) return;
		this.root.remove(this.line);
		this.line.geometry.dispose();
		this.line = null;
	}
	dispose() {
		this.clear();
		this.material.dispose();
	}
};
//#endregion
//#region src/renderer/geometry/appearance.ts
var MATERIAL_PRESETS = {
	gray: {
		color: 6908265,
		roughness: .76,
		metalness: 0
	},
	blue: {
		color: 3304613,
		roughness: .82,
		metalness: 0
	},
	aluminum: {
		color: 10003629,
		roughness: .34,
		metalness: .75
	}
};
var nodeMaterials = new THREE.StandardNodeLibrary();
var masks = {
	selected: mrt({ inspection: vec4(0, 1, 0, 1) }),
	hovered: mrt({ inspection: vec4(1, 0, 0, 1) }),
	both: mrt({ inspection: vec4(1, 1, 0, 1) })
};
var SELECTED_EDGE_COLOR = 4040959;
/** Capture imported materials so temporary inspection styles never replace their source. */
function createAppearance(root, surfaceColor, preset = "gray") {
	const surfaces = [];
	root.traverse((node) => {
		if (node.isMesh) {
			const mesh = node;
			surfaces.push({
				mesh,
				material: mesh.material
			});
		}
	});
	const appearance = {
		surfaces,
		byMesh: new Map(surfaces.map((surface) => [surface.mesh, surface])),
		xray: /* @__PURE__ */ new Map(),
		ghosted: /* @__PURE__ */ new Set(),
		ghostMaterials: /* @__PURE__ */ new Map(),
		depthMaterials: new CadDepthMaterials(),
		preset: "original",
		override: null,
		maskMaterials: {
			selected: /* @__PURE__ */ new Map(),
			hovered: /* @__PURE__ */ new Map(),
			both: /* @__PURE__ */ new Map()
		},
		outlines: /* @__PURE__ */ new Map(),
		applied: null
	};
	setMaterialPreset(appearance, preset, surfaceColor);
	return appearance;
}
/** @entry Apply a uniform material to one model while retaining its imported surfaces. */
function setMaterialPreset(appearance, preset, surfaceColor) {
	if (appearance.preset !== preset) {
		disposeMaskMaterials(appearance);
		disposeGhostMaterials(appearance);
		appearance.depthMaterials.dispose();
	}
	appearance.preset = preset;
	if (preset === "original") {
		disposeMaterialOverride(appearance);
		return;
	}
	if (appearance.override === null) {
		const solid = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
		solid.colorNode = surfaceColor;
		const xray = solid.clone();
		xray.transparent = true;
		xray.opacity = .3;
		xray.depthWrite = false;
		appearance.override = {
			solid,
			xray
		};
	}
	const settings = MATERIAL_PRESETS[preset];
	for (const material of [appearance.override.solid, appearance.override.xray]) {
		material.color.set(settings.color);
		material.roughness = settings.roughness;
		material.metalness = settings.metalness;
	}
}
function disposeMaterialOverride(appearance) {
	appearance.override?.solid.dispose();
	appearance.override?.xray.dispose();
	appearance.override = null;
}
/** @entry Apply display materials and record the visible surface ranges to outline on the next frame. */
function applyAppearance(appearance, style, selected, hovered) {
	const previous = appearance.applied;
	const all = previous === null || previous.style !== style || previous.preset !== appearance.preset;
	appearance.applied = {
		style,
		preset: appearance.preset
	};
	if (all) {
		if (previous !== null && previous.style !== style) disposeMaskMaterials(appearance);
		if (appearance.override !== null) appearance.override.solid.wireframe = style === "wireframe";
		for (const surface of appearance.surfaces) {
			const material = surfaceMaterial(appearance, surface.material, style);
			const depth = style === "edges" || style === "solid" ? cadLayerDepth(surface.mesh) : 0;
			const base = Array.isArray(material) ? material : appearance.depthMaterials.get(material, depth);
			const ghosted = appearance.ghosted.has(surface.mesh) && style !== "xray";
			const closed = ghosted && isClosedCadSurface(surface.mesh.geometry);
			surface.mesh.material = !ghosted ? base : Array.isArray(base) ? base.map((source) => ghostMaterial(appearance, source, style, closed)) : ghostMaterial(appearance, base, style, closed);
		}
	}
	appearance.outlines.clear();
	function mark(mesh, face, selected) {
		if (!(mesh instanceof THREE.Mesh)) return;
		let outline = appearance.outlines.get(mesh);
		if (!outline) {
			outline = {
				appearance,
				body: null,
				marks: []
			};
			appearance.outlines.set(mesh, outline);
		}
		if (face === null) {
			outline.body ??= selected ? "selected" : "hovered";
			return;
		}
		if (outline.marks.some((mark) => mark.face.start === face.start && mark.face.count === face.count)) return;
		outline.marks.push({
			face,
			selected
		});
		outline.marks.sort((a, b) => a.face.start - b.face.start);
	}
	function outline(target, persistent) {
		if (target.face) mark(target.mesh, target.face, persistent);
		else target.mesh.traverse((mesh) => mark(mesh, null, persistent));
	}
	for (const target of selected) outline(target, true);
	if (hovered) outline(hovered, false);
}
function ghostMaterial(appearance, source, style, closed) {
	let variants = appearance.ghostMaterials.get(source);
	if (!variants) {
		variants = {};
		appearance.ghostMaterials.set(source, variants);
	}
	const side = closed ? "solid" : "shell";
	let material = variants[side];
	if (!material) {
		material = source.clone();
		material.transparent = true;
		material.opacity *= .35;
		material.depthWrite = false;
		if (closed) material.side = THREE.FrontSide;
		variants[side] = material;
	}
	if ("wireframe" in material) material.wireframe = style === "wireframe";
	return material;
}
function disposeGhostMaterials(appearance) {
	for (const { shell, solid } of appearance.ghostMaterials.values()) {
		shell?.dispose();
		solid?.dispose();
	}
	appearance.ghostMaterials.clear();
}
/** Keep the source shader and alpha; only tag its visible fragments in the second attachment. */
function maskMaterial(appearance, source, selected, hovered) {
	if (!selected && !hovered) return source;
	const kind = selected && hovered ? "both" : selected ? "selected" : "hovered";
	const cache = appearance.maskMaterials[kind];
	const cached = cache.get(source);
	if (cached !== void 0) return cached;
	const variant = nodeMaterials.fromMaterial(source.clone());
	if (variant === null) return source;
	variant.mrtNode = masks[kind];
	cache.set(source, variant);
	return variant;
}
function disposeMaskMaterials(appearance) {
	for (const cache of Object.values(appearance.maskMaterials)) {
		for (const material of cache.values()) material.dispose();
		cache.clear();
	}
}
function surfaceMaterial(appearance, source, style) {
	const override = appearance.override;
	if (override !== null) return style === "xray" ? override.xray : override.solid;
	for (const material of Array.isArray(source) ? source : [source]) if ("wireframe" in material) material.wireframe = style === "wireframe";
	if (style !== "xray") return source;
	return Array.isArray(source) ? source.map((material) => xrayMaterial(appearance, material)) : xrayMaterial(appearance, source);
}
function xrayMaterial(appearance, original) {
	const cached = appearance.xray.get(original);
	if (cached !== void 0) return cached;
	const transparent = original.clone();
	transparent.transparent = true;
	transparent.opacity *= .3;
	transparent.depthWrite = false;
	transparent.side = THREE.DoubleSide;
	appearance.xray.set(original, transparent);
	return transparent;
}
function disposeAppearance(appearance) {
	appearance.outlines.clear();
	for (const surface of appearance.surfaces) surface.mesh.material = surface.material;
	disposeGhostMaterials(appearance);
	disposeMaterialOverride(appearance);
	appearance.depthMaterials.dispose();
	for (const material of appearance.xray.values()) material.dispose();
	disposeMaskMaterials(appearance);
}
//#endregion
//#region src/renderer/frames/pivotGizmo.ts
var SIZE_PX = 26;
var LINGER_MS = 400;
/** @entry Draw a fixed-size crosshair at the world point the camera rotates around. */
var PivotGizmo = class {
	scene;
	invalidate;
	marker = null;
	anchor = new THREE.Vector3();
	view = new THREE.Vector3();
	shown = false;
	size = new THREE.Vector2();
	hideTimer = 0;
	dragging = false;
	constructor(scene, invalidate) {
		this.scene = scene;
		this.invalidate = invalidate;
	}
	beginGesture() {
		this.dragging = true;
		this.hide();
	}
	endGesture() {
		this.dragging = false;
		if (this.shown) this.hideTimer = window.setTimeout(() => this.hide(), LINGER_MS);
	}
	showAt(point) {
		if (!this.dragging) return;
		if (this.marker === null) {
			this.marker = createMarker();
			this.scene.add(this.marker);
		}
		this.anchor.copy(point);
		this.shown = true;
	}
	/** Draw a camera-facing mesh at the anchor's screen position, inside the active depth range. */
	sync(camera, renderer) {
		const marker = this.marker;
		if (!marker || !this.shown) return;
		camera.updateWorldMatrix(true, false);
		this.view.copy(this.anchor).applyMatrix4(camera.matrixWorldInverse);
		const depth = -this.view.z;
		marker.visible = depth > 0;
		if (!marker.visible) return;
		const padding = (camera.far - camera.near) * .2;
		const d = THREE.MathUtils.clamp(depth, camera.near + padding, camera.far - padding);
		const perspective = "isPerspectiveCamera" in camera && camera.isPerspectiveCamera;
		if (perspective) this.view.multiplyScalar(d / depth);
		this.view.z = -d;
		marker.position.copy(this.view).applyMatrix4(camera.matrixWorld);
		marker.quaternion.copy(camera.quaternion);
		renderer.getSize(this.size);
		const projection = camera.projectionMatrix.elements;
		const scale = perspective ? d : 1;
		marker.scale.set(52 * scale / (this.size.x * projection[0]), 52 * scale / (this.size.y * projection[5]), 1);
	}
	hide() {
		window.clearTimeout(this.hideTimer);
		this.hideTimer = 0;
		if (!this.shown) return;
		this.shown = false;
		if (this.marker) this.marker.visible = false;
		this.invalidate();
	}
	dispose() {
		window.clearTimeout(this.hideTimer);
		if (this.marker === null) return;
		this.scene.remove(this.marker);
		this.marker.material.map?.dispose();
		this.marker.material.dispose();
		this.marker.geometry.dispose();
		this.marker = null;
	}
};
function createMarker() {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 104;
	const ctx = canvas.getContext("2d");
	ctx.scale(4, 4);
	const center = SIZE_PX / 2;
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(20, center);
	ctx.arc(center, center, 7, 0, 2 * Math.PI);
	for (let i = 0; i < 4; i++) {
		const angle = i * Math.PI / 2;
		const x = Math.cos(angle), y = Math.sin(angle);
		ctx.moveTo(center + x * 10, center + y * 10);
		ctx.lineTo(center + x * 11.5, center + y * 11.5);
	}
	ctx.strokeStyle = "#05090c";
	ctx.lineWidth = 3;
	ctx.stroke();
	ctx.strokeStyle = ctx.fillStyle = "#b7fbd8";
	ctx.lineWidth = 1.5;
	ctx.stroke();
	ctx.beginPath();
	ctx.arc(center, center, 1.5, 0, 2 * Math.PI);
	ctx.fill();
	const map = new THREE.CanvasTexture(canvas);
	map.colorSpace = THREE.SRGBColorSpace;
	const material = new THREE.MeshBasicMaterial({
		map,
		transparent: true,
		depthTest: false,
		depthWrite: false,
		toneMapped: false
	});
	const marker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
	marker.visible = false;
	marker.frustumCulled = false;
	marker.renderOrder = 1e3;
	return marker;
}
//#endregion
//#region src/renderer/geometry/pickScene.ts
var PrimitiveIndexNode = class extends THREE.Node {
	constructor() {
		super("uint");
	}
	generate(builder) {
		const wgsl = builder;
		wgsl.enableDirective("primitive_index");
		return wgsl.getBuiltin("primitive_index", "pickPrimitive", "u32");
	}
};
/** Keep the shader identical across parts. The ID is a per-object uniform. */
function createPickMaterial(triangles, native = false) {
	const material = new THREE.NodeMaterial();
	material.side = THREE.DoubleSide;
	material.blending = THREE.NoBlending;
	material.toneMapped = false;
	const triangle = native ? uint(new PrimitiveIndexNode()).add(reference("userData.firstTriangle", "uint", null)) : vertexIndex.div(uint(3));
	material.outputNode = vec4(reference("userData.pickId", "float", null), float(instanceIndex), positionView.z, triangles ? float(triangle.add(uint(1))) : float(0));
	return material;
}
var PICK_EDGE_WIDTH = 8;
/** Draw a slightly wider ID line, depth-tested against the same clipped surfaces. */
function createPickEdgeMaterial() {
	const material = createEdgeMaterial(PICK_EDGE_WIDTH);
	material.alphaToCoverage = false;
	material.toneMapped = false;
	material.outputNode = vec4(reference("userData.pickId", "float", null), float(0), positionView.z, float(instanceIndex.add(uint(1))).negate());
	return material;
}
/** @entry Own pick proxies, sharing source geometry except where a triangle ID is needed. */
var PickScene = class {
	nativeTriangles;
	scene = new THREE.Scene();
	detailScene = new THREE.Scene();
	clipping = new THREE.ClippingGroup();
	detailClipping = new THREE.ClippingGroup();
	entries = /* @__PURE__ */ new Map();
	edgeProxies = /* @__PURE__ */ new Map();
	edgesById = /* @__PURE__ */ new Map();
	edgeClipping = new THREE.ClippingGroup();
	edgeMaterial = createPickEdgeMaterial();
	triangleGeometry = /* @__PURE__ */ new Map();
	detailGeometry = /* @__PURE__ */ new Map();
	depthMaterials = new CadDepthMaterials();
	meshMaterial = createPickMaterial(false);
	triangleMaterial;
	models = [];
	dirty = false;
	constructor(nativeTriangles) {
		this.nativeTriangles = nativeTriangles;
		this.triangleMaterial = createPickMaterial(true, nativeTriangles);
		this.scene.add(this.clipping, this.edgeClipping);
		this.detailScene.add(this.detailClipping);
	}
	setModels(models) {
		this.models = models;
		this.dirty = true;
		this.pruneEdges();
		const liveMeshes = new Set(models.flatMap((model) => model.parts.map((part) => part.mesh)));
		const liveGeometry = new Set([...liveMeshes].map((mesh) => mesh.geometry));
		for (const [id, { proxy, entity }] of this.entries) {
			if (liveMeshes.has(entity.mesh)) continue;
			this.clipping.remove(proxy);
			this.entries.delete(id);
		}
		for (const cache of [this.triangleGeometry, this.detailGeometry]) for (const [source, geometry] of cache) {
			if (liveGeometry.has(source)) continue;
			geometry.dispose();
			cache.delete(source);
		}
	}
	/** Reconcile on the first pick after a model change, outside the first visible frame. */
	registerMeshes() {
		if (!this.dirty) return;
		this.dirty = false;
		const existing = new Map([...this.entries.values()].map((entry) => [entry.entity.mesh, entry]));
		let id = 0;
		this.entries.clear();
		for (const model of this.models) for (const [partIndex, { mesh }] of model.parts.entries()) {
			id++;
			const { geometry } = mesh;
			const withTriangles = this.nativeTriangles || geometry.index === null || model.parts.length < 64 && geometry.index.count < 2e5 && cadFaceSpans(geometry) !== null;
			const old = existing.get(mesh);
			const material = old?.material ?? (withTriangles ? this.triangleMaterial : this.meshMaterial);
			const proxy = old?.proxy ?? this.createProxy(mesh, withTriangles && !this.nativeTriangles ? this.triangles(geometry) : geometry, material);
			proxy.userData["pickId"] = id;
			if (proxy.parent === null) this.clipping.add(proxy);
			this.entries.set(id, {
				proxy,
				material,
				entity: {
					modelId: model.id,
					mesh,
					partIndex
				}
			});
		}
	}
	sync(clippingPlanes, includeEdges, lineScale) {
		this.registerMeshes();
		this.clipping.clippingPlanes = clippingPlanes;
		for (const { proxy, material, entity: { mesh } } of this.entries.values()) {
			mesh.updateWorldMatrix(true, false);
			proxy.visible = isVisible(mesh);
			proxy.material = this.depthMaterials.get(material, cadLayerDepth(mesh));
			if (this.nativeTriangles) proxy.userData["firstTriangle"] = Math.floor(mesh.geometry.drawRange.start / 3);
			this.syncProxy(proxy, mesh);
		}
		this.edgeClipping.visible = includeEdges;
		if (includeEdges) {
			this.edgeMaterial.linewidth = PICK_EDGE_WIDTH * lineScale;
			this.syncEdges(clippingPlanes);
		}
	}
	pruneEdges() {
		const live = new Set(this.models.flatMap((model) => model.edges?.children ?? []));
		for (const [line, proxy] of this.edgeProxies) {
			if (live.has(line)) continue;
			this.edgeClipping.remove(proxy);
			this.edgeProxies.delete(line);
		}
		this.edgesById.clear();
	}
	syncEdges(planes) {
		this.edgeClipping.clippingPlanes = planes;
		const ids = new Map([...this.entries].map(([id, { entity }]) => [entity.mesh, id]));
		this.edgesById.clear();
		for (const { edges } of this.models) {
			if (!edges) continue;
			for (const line of edges.children) {
				if (!(line instanceof LineSegments2)) continue;
				const mesh = edgeSourceMesh(line);
				if (mesh === void 0) continue;
				const id = ids.get(mesh);
				if (id === void 0) continue;
				const proxy = this.edgeProxies.get(line) ?? this.createEdgeProxy(line);
				proxy.visible = edges.visible && line.visible && isVisible(mesh);
				proxy.material = this.depthMaterials.get(this.edgeMaterial, cadLayerDepth(mesh));
				proxy.material.linewidth = this.edgeMaterial.linewidth;
				proxy.userData["pickId"] = id;
				this.edgesById.set(id, line);
			}
		}
	}
	createEdgeProxy(line) {
		const proxy = new LineSegments2(line.geometry, this.edgeMaterial);
		proxy.matrixAutoUpdate = false;
		proxy.matrixWorldAutoUpdate = false;
		proxy.matrixWorld = line.matrixWorld;
		proxy.renderOrder = 1;
		this.edgeClipping.add(proxy);
		this.edgeProxies.set(line, proxy);
		return proxy;
	}
	edgeLine(id) {
		return this.edgesById.get(id);
	}
	entity(id) {
		return this.entries.get(id)?.entity;
	}
	/** Indexed non-CAD surfaces only expand for a snap request on that mesh. */
	prepareDetail(id) {
		const entry = this.entries.get(id);
		if (entry === void 0 || !entry.proxy.visible) return false;
		const { entity: { mesh } } = entry;
		const detail = this.createProxy(mesh, this.detailTriangles(mesh.geometry), this.triangleMaterial);
		detail.userData["pickId"] = id;
		this.syncProxy(detail, mesh);
		this.detailClipping.clippingPlanes = this.clipping.clippingPlanes;
		this.detailClipping.add(detail);
		return true;
	}
	clearDetail() {
		this.detailClipping.clear();
	}
	dispose() {
		this.clearDetail();
		this.setModels([]);
		this.meshMaterial.dispose();
		this.triangleMaterial.dispose();
		this.edgeMaterial.dispose();
		this.depthMaterials.dispose();
	}
	triangles(source, cache = this.triangleGeometry) {
		if (source.index === null) return source;
		const cached = cache.get(source);
		if (cached !== void 0) return cached;
		const indexed = new THREE.BufferGeometry();
		indexed.setIndex(source.index);
		for (const name of [
			"position",
			"skinIndex",
			"skinWeight"
		]) {
			const attribute = source.getAttribute(name);
			if (attribute !== void 0) indexed.setAttribute(name, attribute);
		}
		if (source.morphAttributes.position !== void 0) indexed.morphAttributes.position = source.morphAttributes.position;
		indexed.morphTargetsRelative = source.morphTargetsRelative;
		const geometry = indexed.toNonIndexed();
		geometry.setDrawRange(source.drawRange.start, source.drawRange.count);
		geometry.boundingBox = source.boundingBox;
		geometry.boundingSphere = source.boundingSphere;
		cache.set(source, geometry);
		return geometry;
	}
	detailTriangles(source) {
		if (source.index === null) return source;
		const existing = this.triangleGeometry.get(source);
		if (existing !== void 0) return existing;
		const geometry = this.triangles(source, this.detailGeometry);
		this.detailGeometry.delete(source);
		this.detailGeometry.set(source, geometry);
		const limit = 33554432;
		let bytes = 0;
		for (const buffer of this.detailGeometry.values()) bytes += buffer.getAttribute("position").count * 12;
		for (const [previous, buffer] of this.detailGeometry) {
			if (bytes <= limit || previous === source) break;
			bytes -= buffer.getAttribute("position").count * 12;
			buffer.dispose();
			this.detailGeometry.delete(previous);
		}
		return geometry;
	}
	createProxy(mesh, geometry, material) {
		const proxy = mesh instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(geometry, material, 0) : mesh.clone(false);
		proxy.geometry = geometry;
		proxy.material = material;
		proxy.castShadow = false;
		proxy.receiveShadow = false;
		proxy.matrixAutoUpdate = false;
		proxy.matrixWorldAutoUpdate = false;
		return proxy;
	}
	syncProxy(proxy, mesh) {
		proxy.matrixWorld.copy(mesh.matrixWorld);
		proxy.morphTargetInfluences = mesh.morphTargetInfluences;
		if (proxy instanceof THREE.InstancedMesh && mesh instanceof THREE.InstancedMesh) {
			proxy.count = mesh.count;
			proxy.instanceMatrix = mesh.instanceMatrix;
			proxy.boundingSphere = mesh.boundingSphere;
			proxy.morphTexture = mesh.morphTexture;
		}
		if (proxy instanceof THREE.SkinnedMesh && mesh instanceof THREE.SkinnedMesh) proxy.bindMatrixInverse.copy(mesh.bindMatrixInverse);
	}
};
//#endregion
//#region src/renderer/geometry/pickPass.ts
/** @entry Sample a cached WebGPU ID buffer. The same pixel carries view depth. */
var PickPass = class {
	renderer;
	pickScene;
	target = null;
	detailTarget = null;
	rendered = null;
	clearColor = new THREE.Color();
	size = new THREE.Vector2();
	constructor(renderer, pickScene) {
		this.renderer = renderer;
		this.pickScene = pickScene;
	}
	async pick(request) {
		this.renderer.getSize(this.size);
		const width = Math.floor(this.size.x * request.pixelRatio);
		const height = Math.floor(this.size.y * request.pixelRatio);
		if (width < 1 || height < 1) return null;
		request.camera.updateWorldMatrix(true, false);
		const target = this.ensureTarget(width, height);
		let rendered = this.rendered;
		if (!rendered || rendered.version !== request.version || rendered.edges !== request.edges || !matchesCamera(rendered, request.camera)) {
			request.prepare(request.edges, request.pixelRatio / this.renderer.getPixelRatio());
			this.draw(this.pickScene.scene, request.camera, target);
			rendered = this.rendered = {
				version: request.version,
				edges: request.edges,
				worldMatrix: request.camera.matrixWorld.clone(),
				projectionMatrix: request.camera.projectionMatrix.clone()
			};
		}
		const x = clampPixel((request.ndcX + 1) * width / 2, width);
		const y = clampPixel((1 - request.ndcY) * height / 2, height);
		const [id, instanceIndex, viewZ, triangle] = await this.read(target, x, y);
		if (id === 0 || !this.isCurrent(rendered, request, target)) return null;
		const pixelX = (x + .5) * 2 / width - 1;
		const pixelY = 1 - (y + .5) * 2 / height;
		const edgeIndex = triangle < 0 ? -triangle - 1 : null;
		let triangleIndex = triangle > 0 ? triangle - 1 : null;
		if ((request.snap === true || request.triangle === true) && triangleIndex === null && edgeIndex === null) {
			triangleIndex = await this.pickTriangle(request.camera, {
				id,
				instanceIndex,
				pixelX,
				pixelY,
				width,
				height
			});
			if (!this.isCurrent(rendered, request, target)) return null;
		}
		return {
			id,
			instanceIndex,
			triangleIndex,
			edgeIndex,
			ndcX: pixelX,
			ndcY: pixelY,
			viewZ
		};
	}
	dispose() {
		this.target?.dispose();
		this.detailTarget?.dispose();
		this.target = null;
		this.detailTarget = null;
		this.rendered = null;
	}
	ensureTarget(width, height) {
		const current = this.target;
		if (current !== null && current.width === width && current.height === height) return current;
		current?.dispose();
		this.target = createTarget(width, height);
		this.rendered = null;
		return this.target;
	}
	isCurrent(rendered, request, target) {
		if (this.target !== target || this.rendered?.version !== rendered.version) return false;
		if (request.keepPressPose) return true;
		request.camera.updateWorldMatrix(true, false);
		return matchesCamera(rendered, request.camera);
	}
	async pickTriangle(camera, pixel) {
		const { id, instanceIndex, pixelX, pixelY, width, height } = pixel;
		if (!this.pickScene.prepareDetail(id)) return null;
		const target = this.detailTarget ??= createTarget(1, 1);
		try {
			const cropped = camera.clone();
			cropped.projectionMatrix.premultiply(new THREE.Matrix4().set(width, 0, 0, -pixelX * width, 0, height, 0, -pixelY * height, 0, 0, 1, 0, 0, 0, 0, 1));
			cropped.projectionMatrixInverse.copy(cropped.projectionMatrix).invert();
			this.draw(this.pickScene.detailScene, cropped, target);
		} finally {
			this.pickScene.clearDetail();
		}
		const [hitId, hitInstance, , triangle] = await this.read(target, 0, 0);
		return hitId === id && hitInstance === instanceIndex && triangle !== 0 ? triangle - 1 : null;
	}
	async read(target, x, y) {
		const bytes = await this.renderer.readRenderTargetPixelsAsync(target, x, y, 1, 1);
		return new Float32Array(bytes.buffer, bytes.byteOffset, 4);
	}
	draw(scene, camera, target) {
		const renderer = this.renderer;
		const previousTarget = renderer.getRenderTarget();
		const previousAlpha = renderer.getClearAlpha();
		const previousAutoClear = renderer.autoClear;
		renderer.getClearColor(this.clearColor);
		try {
			renderer.setRenderTarget(target);
			renderer.setClearColor(0, 0);
			renderer.autoClear = true;
			renderer.render(scene, camera);
		} finally {
			renderer.setClearColor(this.clearColor, previousAlpha);
			renderer.autoClear = previousAutoClear;
			renderer.setRenderTarget(previousTarget);
		}
	}
};
function matchesCamera(rendered, camera) {
	return rendered.worldMatrix.equals(camera.matrixWorld) && rendered.projectionMatrix.equals(camera.projectionMatrix);
}
function createTarget(width, height) {
	return new THREE.RenderTarget(width, height, {
		type: THREE.FloatType,
		minFilter: THREE.NearestFilter,
		magFilter: THREE.NearestFilter,
		depthBuffer: true,
		stencilBuffer: false,
		samples: 0
	});
}
function clampPixel(value, size) {
	return Math.min(size - 1, Math.max(0, Math.floor(value)));
}
//#endregion
//#region src/renderer/geometry/surfaceHit.ts
/** @entry Resolve the GPU hit and optionally snap to one of its triangle's three vertices. */
function resolveSurfaceHit(entity, sample, options) {
	let localPoint = null;
	if (options.exact) {
		const snapped = options.snap && sample.triangleIndex !== null ? snapVertex(entity.mesh, sample, sample.triangleIndex, options) : null;
		localPoint = entity.mesh.worldToLocal(snapped ?? unprojectDepth(sample, options.camera));
	}
	const triangle = sample.triangleIndex;
	const face = cadFaceAt(entity.mesh.geometry, triangle) ?? (options.faceMode && triangle !== null ? {
		start: triangle * 3,
		count: 3
	} : null);
	return {
		...entity,
		triangleIndex: sample.triangleIndex,
		face,
		edge: options.edge,
		localPoint
	};
}
function snapVertex(mesh, sample, triangle, { camera, viewport, planes }) {
	const index = mesh.geometry.getIndex();
	const world = mesh.matrixWorld.clone();
	if (mesh instanceof THREE.InstancedMesh) {
		const instance = new THREE.Matrix4();
		mesh.getMatrixAt(sample.instanceIndex, instance);
		world.multiply(instance);
	}
	const candidate = new THREE.Vector3();
	const projected = new THREE.Vector3();
	let best = null;
	let distance = 144;
	for (let offset = triangle * 3; offset < triangle * 3 + 3; offset++) {
		mesh.getVertexPosition(index === null ? offset : index.getX(offset), candidate).applyMatrix4(world);
		projected.copy(candidate).project(camera);
		if (projected.z < 0 || projected.z > 1 || planes.some((plane) => plane.distanceToPoint(candidate) < -1e-7)) continue;
		const pixels = ((projected.x - sample.ndcX) * viewport.width / 2) ** 2 + ((projected.y - sample.ndcY) * viewport.height / 2) ** 2;
		if (pixels >= distance) continue;
		best = candidate.clone();
		distance = pixels;
	}
	return best;
}
/** Intersect the pixel's view-space line with the sampled view Z for either camera projection. */
function unprojectDepth({ ndcX, ndcY, viewZ }, camera) {
	const near = new THREE.Vector3(ndcX, ndcY, 0).applyMatrix4(camera.projectionMatrixInverse);
	const inside = new THREE.Vector3(ndcX, ndcY, .5).applyMatrix4(camera.projectionMatrixInverse);
	const fraction = (viewZ - near.z) / (inside.z - near.z);
	return near.lerp(inside, fraction).applyMatrix4(camera.matrixWorld);
}
//#endregion
//#region src/renderer/geometry/surfacePicker.ts
/** WebGPU adapter for screen-space pick requests. Input tools consume hits through Stage.pick. */
var SurfacePicker = class {
	canvas;
	view;
	scene;
	pickPass;
	version = 0;
	constructor(renderer, canvas, view) {
		this.canvas = canvas;
		this.view = view;
		this.scene = new PickScene(renderer.hasFeature("primitive-index"));
		this.pickPass = new PickPass(renderer, this.scene);
	}
	invalidate() {
		this.version++;
	}
	setModels(models) {
		this.scene.setModels(models);
		if (!models.length) this.pickPass.dispose();
		this.invalidate();
	}
	dispose() {
		this.pickPass.dispose();
		this.scene.dispose();
	}
	async pick(clientX, clientY, options) {
		const viewport = this.canvas.getBoundingClientRect();
		if (viewport.width < 1 || viewport.height < 1) return null;
		const ndcX = (clientX - viewport.left) / viewport.width * 2 - 1;
		const ndcY = 1 - (clientY - viewport.top) / viewport.height * 2;
		if (Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1) return null;
		const camera = this.view.camera();
		const version = this.version;
		const faceMode = options.inspect === true && this.view.pickMode() === "face";
		const edges = (faceMode || options.includeEdges === true) && this.view.showEdges();
		const triangle = options.triangle === true || faceMode && options.exact !== true;
		const allowPressPose = !options.snap && !triangle && !faceMode && !edges;
		const keepPoint = options.pointAtPress === true && options.exact === true && allowPressPose;
		if (keepPoint) camera.updateWorldMatrix(true, false);
		const hitCamera = keepPoint ? camera.clone() : camera;
		const sample = await this.pickPass.pick({
			camera,
			ndcX,
			ndcY,
			version,
			snap: options.snap,
			triangle,
			pixelRatio: this.view.pixelRatio(),
			edges,
			keepPressPose: keepPoint || options.partAtClick === true && !options.exact && allowPressPose,
			prepare: (edges, lineScale) => this.scene.sync(this.view.planes(), edges, lineScale)
		});
		if (sample === null || version !== this.version || camera !== this.view.camera()) return null;
		const entity = this.scene.entity(sample.id);
		if (entity === void 0) return null;
		const line = sample.edgeIndex === null ? void 0 : this.scene.edgeLine(sample.id);
		const edge = line === void 0 || sample.edgeIndex === null ? null : edgeAt(line, sample.edgeIndex);
		return resolveSurfaceHit(entity, sample, {
			camera: hitCamera,
			viewport,
			planes: this.view.planes(),
			faceMode,
			edge,
			exact: options.exact === true,
			snap: options.snap === true
		});
	}
};
//#endregion
//#region src/renderer/frames/frameScheduler.ts
/** @entry Coalesce viewport changes. Keep pending work while the canvas is outside the visible page. */
function createFrameScheduler(canvas, render) {
	const doc = canvas.ownerDocument;
	const view = doc.defaultView ?? window;
	let inViewport = false;
	let requested = false;
	let capture = false;
	let frame = null;
	let timer = null;
	let disposed = false;
	function cancelPending() {
		if (frame !== null) view.cancelAnimationFrame(frame);
		if (timer !== null) view.clearTimeout(timer);
		frame = timer = null;
	}
	function run() {
		frame = timer = null;
		if (disposed || !capture && (doc.hidden || !inViewport)) return;
		requested = capture = false;
		render();
	}
	function schedule() {
		if (disposed || !requested) return;
		if (doc.hidden) {
			if (frame !== null) view.cancelAnimationFrame(frame);
			frame = null;
			if (capture && timer === null) timer = view.setTimeout(run, 0);
		} else if (inViewport || capture) {
			if (timer !== null) view.clearTimeout(timer);
			timer = null;
			if (frame === null) frame = view.requestAnimationFrame(run);
		} else cancelPending();
	}
	const observer = new IntersectionObserver((entries) => {
		const entry = entries[entries.length - 1];
		inViewport = entry.isIntersecting && entry.intersectionRect.width > 0 && entry.intersectionRect.height > 0;
		schedule();
	});
	observer.observe(canvas);
	doc.addEventListener("visibilitychange", schedule);
	return {
		request(forCapture = false) {
			requested = true;
			capture ||= forCapture;
			schedule();
		},
		dispose() {
			disposed = true;
			cancelPending();
			observer.disconnect();
			doc.removeEventListener("visibilitychange", schedule);
		}
	};
}
//#endregion
//#region src/renderer/frames/navigationQuality.ts
var SETTLE_MS = 180;
var SLOW_FRAME_MS = 28;
/** @entry Choose one quality level per motion burst, then invalidate once it settles. */
var NavigationQuality = class {
	invalidate;
	mode = "auto";
	reduced = false;
	lastMotion = -Infinity;
	slowFrames = 0;
	restoreTimer = null;
	constructor(invalidate) {
		this.invalidate = invalidate;
	}
	update(now, moved, load) {
		const elapsed = now - this.lastMotion;
		if (elapsed >= SETTLE_MS) this.reset();
		if (!moved || this.mode === "quality") return;
		this.lastMotion = now;
		this.slowFrames = elapsed >= SLOW_FRAME_MS && elapsed < SETTLE_MS ? this.slowFrames + 1 : 0;
		this.reduced ||= this.mode === "performance" || load.drawCalls >= 250 || load.triangles >= 75e4 || this.slowFrames >= 3;
		if (this.reduced && this.restoreTimer === null) this.scheduleRestore(SETTLE_MS);
	}
	reset() {
		if (this.restoreTimer !== null) window.clearTimeout(this.restoreTimer);
		this.restoreTimer = null;
		this.lastMotion = -Infinity;
		this.slowFrames = 0;
		this.reduced = false;
	}
	scheduleRestore(delay) {
		this.restoreTimer = window.setTimeout(() => {
			this.restoreTimer = null;
			const remaining = SETTLE_MS - (performance.now() - this.lastMotion);
			if (remaining > 0) this.scheduleRestore(remaining);
			else this.invalidate();
		}, delay);
	}
};
/** Cap the moving backing buffer even on a high-DPI display. */
function navigationPixelRatio(full) {
	return Math.min(1, full * .75);
}
//#endregion
//#region src/renderer/frames/frameLoop.ts
/** @entry Own frame invalidation, motion quality, resolution and full-quality capture for one canvas. */
var FrameLoop = class {
	renderer;
	host;
	captures = [];
	needsRender = true;
	frames;
	disposed = false;
	navigationQuality = new NavigationQuality(() => this.invalidate());
	fullPixelRatio = 1;
	movingPixelRatio = .75;
	lastGraphicsFrame = null;
	fullDrawLoad = {
		drawCalls: 0,
		triangles: 0
	};
	lastCamera = null;
	lastPosition = new THREE.Vector3();
	lastRotation = new THREE.Quaternion();
	lastZoom = 1;
	constructor(renderer, host) {
		this.renderer = renderer;
		this.host = host;
		this.frames = createFrameScheduler(renderer.domElement, () => this.renderFrame());
	}
	request() {
		this.frames.request();
	}
	resetMotion() {
		this.lastCamera = null;
	}
	get graphicsMode() {
		return this.navigationQuality.mode;
	}
	get isNavigationReduced() {
		return this.navigationQuality.reduced;
	}
	get graphicsFrame() {
		return this.lastGraphicsFrame;
	}
	/** @entry Set viewport graphics quality for subsequent frames. */
	setGraphicsMode(mode) {
		if (mode === this.graphicsMode) return;
		this.navigationQuality.reset();
		this.navigationQuality.mode = mode;
		this.invalidate();
	}
	invalidate() {
		this.needsRender = true;
		this.frames.request();
	}
	resize(width, height) {
		this.invalidate();
		const minimumRatio = 1 / Math.min(width, height);
		const deviceRatio = Math.min(window.devicePixelRatio, window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2);
		this.fullPixelRatio = Math.max(minimumRatio, deviceRatio);
		this.movingPixelRatio = Math.max(minimumRatio, navigationPixelRatio(deviceRatio));
		const ratio = this.isNavigationReduced ? this.movingPixelRatio : this.fullPixelRatio;
		this.renderer.setDrawingBufferSize(width, height, ratio);
	}
	/** Captures the very next rendered frame. Reading the canvas after the frame is what makes this reliable on WebGPU. */
	captureNextFrame() {
		if (this.disposed) return Promise.reject(/* @__PURE__ */ new Error("Viewer disposed"));
		return new Promise((resolve, reject) => {
			this.captures.push({
				resolve,
				reject
			});
			this.frames.request(true);
		});
	}
	renderFrame() {
		const now = performance.now();
		this.host.update(now);
		if (!this.needsRender && !this.captures.length) return;
		this.needsRender = false;
		const moved = this.trackCameraMotion();
		if (this.host.hasVisibleGeometry()) this.navigationQuality.update(now, moved, this.fullDrawLoad);
		else this.navigationQuality.reset();
		const requests = this.captures.length ? this.captures.splice(0) : null;
		const reduced = this.isNavigationReduced && !requests;
		const ratio = reduced ? this.movingPixelRatio : this.fullPixelRatio;
		try {
			this.lastGraphicsFrame = this.host.draw(reduced, ratio);
			if (!reduced) this.fullDrawLoad = this.lastGraphicsFrame;
			this.host.afterDraw();
			if (requests) {
				const dataUrl = this.renderer.domElement.toDataURL("image/png");
				for (const request of requests) request.resolve(dataUrl);
				if (this.isNavigationReduced) this.invalidate();
			}
		} catch (error) {
			if (!requests) throw error;
			for (const request of requests) request.reject(error);
		}
	}
	trackCameraMotion() {
		const camera = this.host.camera();
		const { position, quaternion, zoom } = camera;
		const translationEpsilon = Math.max(1e-6, position.distanceTo(this.host.target()) * 1e-5);
		const moved = camera === this.lastCamera && (position.distanceToSquared(this.lastPosition) > translationEpsilon ** 2 || Math.abs(quaternion.dot(this.lastRotation)) < 1 - 1e-10 || Math.abs(zoom - this.lastZoom) > zoom * 1e-5);
		this.lastCamera = camera;
		this.lastPosition.copy(position);
		this.lastRotation.copy(quaternion);
		this.lastZoom = zoom;
		return moved;
	}
	dispose() {
		this.disposed = true;
		this.navigationQuality.reset();
		this.frames.dispose();
		for (const request of this.captures.splice(0)) request.reject(/* @__PURE__ */ new Error("Viewer disposed"));
	}
};
//#endregion
//#region src/renderer/geometry/inspectionLighting.ts
/** @entry Side lighting and a depth cue in the existing surface shader pass. */
function createInspectionLighting() {
	const key = new DirectionalLight(16777215, 3);
	key.position.set(-3, 7, 6);
	const fill = new DirectionalLight(16777215, .36);
	fill.position.set(5, 1, -3);
	const ambient = new HemisphereLight(16777215, 5987163, .48);
	const focalDepth = uniform(0);
	const inverseDepthSpan = uniform(1);
	const depth = positionView.z.negate().sub(focalDepth).mul(inverseDepthSpan).add(.5).clamp(0, 1);
	const surfaceColor = materialColor.rgb.mul(mix(1.24, .62, depth));
	return {
		lights: [
			ambient,
			key,
			fill
		],
		surfaceColor,
		setDepthRange(focusDistance, radius) {
			focalDepth.value = focusDistance;
			inverseDepthSpan.value = 1 / (2 * radius);
		}
	};
}
//#endregion
//#region src/renderer/frames/inspectionOutline.ts
/** The color and the two visibility masks share one scene draw, depth test and clipping setup. */
function createInspectionOutline(renderer, scene, camera) {
	const scenePass = pass(scene, camera);
	const edge = uniform(new THREE.Vector2()).onObjectUpdate(({ material }, node) => {
		const picked = material?.userData.inspectionEdge === true;
		node.value.set(picked ? 1 : 0, material instanceof THREE.Line2NodeMaterial && !picked ? 0 : 1);
	});
	scenePass.setMRT(mrt({
		output,
		inspection: vec4(0, 0, edge.x, output.a.mul(edge.y))
	}).setBlendMode("inspection", new THREE.BlendMode(THREE.NormalBlending)).setClearColor("inspection", 0, 0));
	const mask = scenePass.getTextureNode("inspection");
	mask.value.type = THREE.UnsignedByteType;
	const texel = uniform(new THREE.Vector2());
	const center = mask.rg;
	function stroke(channel, radius) {
		const step = texel.mul(radius);
		let low = center[channel], high = low;
		for (const [x, y] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1],
			[.707, .707],
			[-.707, .707],
			[.707, -.707],
			[-.707, -.707]
		]) {
			const neighbor = mask.sample(uv().add(step.mul(vec2(x, y))))[channel];
			low = min(low, neighbor);
			high = max(high, neighbor);
		}
		return {
			inside: center[channel].sub(low),
			outside: high.sub(center[channel])
		};
	}
	const hover = stroke("r", 1.75);
	const selected = stroke("g", 3);
	const surface = renderOutput(scenePass);
	const keyline = vec3(.1, .13, .17);
	const contrast = mix(surface.rgb, keyline, max(hover.outside, selected.outside).mul(.72));
	const preview = mix(contrast, vec3(1, .72, .2), hover.inside);
	const result = mix(preview, vec3(.24, .66, 1), selected.inside);
	const pipeline = new THREE.RenderPipeline(renderer, vec4(mix(result, surface.rgb, mask.b), surface.a));
	pipeline.outputColorTransform = false;
	const size = new THREE.Vector2();
	return {
		draw(camera, outlines) {
			scenePass.camera = camera;
			renderer.getSize(size);
			texel.value.set(1 / size.x, 1 / size.y);
			const previous = renderer.getRenderObjectFunction();
			const render = previous ?? renderer.renderObject.bind(renderer);
			renderer.setRenderObjectFunction((obj, currentScene, cam, geo, material, group, lights, clip, passId) => {
				const outline = currentScene === scene ? outlines.get(obj) : void 0;
				if (!outline) {
					render(obj, currentScene, cam, geo, material, group, lights, clip, passId);
					return;
				}
				const end = group ? group.start + group.count : geo.index?.count ?? geo.attributes.position.count;
				let cursor = group?.start ?? 0;
				const drawRange = (start, stop, mat) => {
					if (start < stop) render(obj, currentScene, cam, geo, mat, {
						start,
						count: stop - start,
						materialIndex: group?.materialIndex ?? 0
					}, lights, clip, passId);
				};
				const selectedBody = outline.body === "selected";
				const hoveredBody = outline.body === "hovered";
				const base = maskMaterial(outline.appearance, material, selectedBody, hoveredBody);
				for (const { face, selected } of outline.marks) {
					const start = Math.max(cursor, face.start);
					const stop = Math.min(end, face.start + face.count);
					if (start >= stop) continue;
					drawRange(cursor, start, base);
					drawRange(start, stop, maskMaterial(outline.appearance, material, selectedBody || selected, hoveredBody || !selected));
					cursor = stop;
				}
				drawRange(cursor, end, base);
			});
			try {
				pipeline.render();
			} finally {
				renderer.setRenderObjectFunction(previous);
			}
		},
		dispose() {
			pipeline.dispose();
			scenePass.dispose();
		}
	};
}
//#endregion
//#region src/renderer/geometry/cadSurfaceBatches.ts
/** Set one indexed draw for the visible members. Only batches with a changed mask need work. */
function setMembers({ packed, offsets }, draw, mask) {
	if (mask === draw.mask) return;
	draw.mask = mask;
	const first = 31 - Math.clz32(mask & -mask);
	const last = 31 - Math.clz32(mask);
	const span = last - first + 1;
	if (mask >>> first === 4294967295 >>> 32 - span) {
		if (draw.index.array !== packed) {
			draw.index.array = packed;
			draw.index.clearUpdateRanges();
			draw.index.needsUpdate = true;
		}
		draw.surface.geometry.setDrawRange(offsets[first], offsets[last + 1] - offsets[first]);
		return;
	}
	draw.scratch ??= new Uint16Array(packed.length);
	draw.index.array = draw.scratch;
	let count = 0;
	for (let slot = first; slot <= last; slot++) {
		if ((mask & 1 << slot) === 0) continue;
		const start = offsets[slot], end = offsets[slot + 1];
		draw.scratch.set(packed.subarray(start, end), count);
		count += end - start;
	}
	draw.index.clearUpdateRanges();
	draw.index.addUpdateRange(0, count);
	draw.index.needsUpdate = true;
	draw.surface.geometry.setDrawRange(0, count);
}
/** @entry Draw unchanged CAD surfaces together and keep exact per-part materials for inspection. */
var CadSurfaceBatches = class {
	root;
	group = new THREE.Group();
	vertexMaterial = createCadFaceMaterial([
		1,
		1,
		1
	]);
	batches = [];
	coveredParts = [];
	constructor(root, source, buffers) {
		this.root = root;
		this.vertexMaterial.vertexColors = true;
		this.group.visible = false;
		this.group.matrixWorldAutoUpdate = false;
		this.group.matrixWorld = root.matrixWorld;
		this.append(source, buffers);
	}
	append(source, buffers) {
		for (const { position, normal, index, bounds, members } of buffers) {
			const geometry = new THREE.BufferGeometry();
			geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
			geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
			const attribute = new THREE.BufferAttribute(index, 1);
			geometry.setIndex(attribute);
			const [x0, y0, z0, x1, y1, z1] = bounds;
			geometry.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
			geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
			const parts = members.map((i) => source[i]);
			const offsets = [0];
			for (const part of parts) offsets.push(offsets[offsets.length - 1] + part.geometry.index.count);
			const sourceMaterials = parts.map((part) => part.material);
			let original = sourceMaterials[0];
			if (sourceMaterials.some((mat) => mat !== original || mat.vertexColors)) {
				const colors = new Float32Array(position.length);
				let offset = 0;
				for (const [slot, part] of parts.entries()) {
					const count = part.geometry.attributes.position.count;
					const source = part.geometry.getAttribute("color");
					if (source) colors.set(source.array, offset);
					else {
						const tint = sourceMaterials[slot].color;
						for (let i = offset; i < offset + count * 3; i += 3) tint.toArray(colors, i);
					}
					offset += count * 3;
				}
				geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
				original = this.vertexMaterial;
			}
			const surface = new THREE.Mesh(geometry, original);
			surface.matrixAutoUpdate = false;
			this.group.add(surface);
			this.batches.push({
				surface,
				parts,
				offsets,
				original,
				sourceMaterials,
				packed: index,
				index: attribute,
				mask: 0
			});
		}
	}
	begin(material, outlined, batchOutlines) {
		if (!this.root.visible) return;
		for (const batch of this.batches) {
			let ordinary = 0, selected = 0;
			let marks;
			for (let slot = 0; slot < batch.parts.length; slot++) {
				const part = batch.parts[slot];
				if (!part.visible || part.material !== (material ?? batch.sourceMaterials[slot])) continue;
				const outline = outlined?.get(part);
				if (outline) {
					if (!batchOutlines || outline.body !== "selected" || outline.marks.length) continue;
					selected |= 1 << slot;
					marks = outline;
				} else ordinary |= 1 << slot;
				this.coveredParts.push(part);
				part.visible = false;
			}
			const base = material ?? batch.original;
			batch.surface.visible = (ordinary | selected) !== 0;
			if (batch.selected) batch.selected.surface.visible = false;
			if (!batch.surface.visible) continue;
			batch.surface.material = base;
			setMembers(batch, batch, (ordinary || selected) >>> 0);
			if (!marks || !batchOutlines) continue;
			if (!ordinary) batchOutlines.set(batch.surface, marks);
			else {
				const draw = batch.selected ??= this.createSelectedDraw(batch, base);
				draw.surface.material = base;
				draw.surface.visible = true;
				setMembers(batch, draw, selected >>> 0);
				batchOutlines.set(draw.surface, marks);
			}
		}
		this.group.visible = this.coveredParts.length > 0;
	}
	createSelectedDraw(batch, material) {
		const source = batch.surface.geometry;
		const geometry = new THREE.BufferGeometry();
		for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
		geometry.boundingBox = source.boundingBox;
		geometry.boundingSphere = source.boundingSphere;
		const index = new THREE.BufferAttribute(batch.packed, 1);
		geometry.setIndex(index);
		const surface = new THREE.Mesh(geometry, material);
		surface.matrixAutoUpdate = false;
		this.group.add(surface);
		return {
			surface,
			index,
			mask: 0
		};
	}
	end() {
		this.group.visible = false;
		for (const part of this.coveredParts) part.visible = true;
		this.coveredParts.length = 0;
	}
	dispose() {
		for (const { surface, selected } of this.batches) {
			surface.geometry.dispose();
			selected?.surface.geometry.dispose();
		}
		this.vertexMaterial.dispose();
		this.group.removeFromParent();
	}
};
//#endregion
//#region src/renderer/geometry/cadEdgeBatch.ts
/** Keep one CAD boundary draw when only some members are visible. Source lines still own exact picks. */
var CadEdgeBatch = class {
	root;
	parts;
	line;
	full;
	offsets = [0];
	visible = [];
	previous = [];
	subset;
	positions;
	members;
	constructor(root, parts, packed) {
		this.root = root;
		this.parts = parts;
		const { positions, members } = packed;
		this.positions = positions;
		this.members = members;
		this.full = new LineSegmentsGeometry().setPositions(positions);
		const first = members[0];
		this.line = new LineSegments2(this.full, first.material);
		this.line.renderOrder = first.renderOrder;
		this.line.matrixWorldAutoUpdate = this.line.matrixAutoUpdate = false;
		this.line.matrixWorld = root.matrixWorld;
		this.line.visible = false;
		for (const member of members) this.offsets.push(this.offsets[this.offsets.length - 1] + member.geometry.instanceCount * 6);
	}
	begin() {
		if (!this.parts.visible || !this.root.visible) return;
		this.visible.length = 0;
		for (let index = 0; index < this.members.length; index++) {
			const member = this.members[index];
			if (!member.visible) continue;
			if (!member.matrixWorld.equals(this.line.matrixWorld)) return;
			this.visible.push(index);
		}
		if (this.visible.length < 2) return;
		this.line.geometry = this.visible.length === this.members.length ? this.full : this.visibleGeometry();
		for (const index of this.visible) this.members[index].visible = false;
		this.line.visible = true;
	}
	end() {
		if (!this.line.visible) return;
		this.line.visible = false;
		for (const index of this.visible) this.members[index].visible = true;
	}
	dispose() {
		this.line.removeFromParent();
		this.full.dispose();
		this.subset?.geometry.dispose();
	}
	visibleGeometry() {
		let subset = this.subset;
		if (subset && this.previous.length === this.visible.length && this.visible.every((member, i) => member === this.previous[i])) return subset.geometry;
		let length = 0;
		for (const index of this.visible) length += this.offsets[index + 1] - this.offsets[index];
		const capacity = subset?.buffer.array.length ?? 0;
		if (!subset || capacity < length) {
			const grown = Math.min(this.positions.length, Math.ceil(capacity / 6 * 1.5) * 6);
			subset?.geometry.dispose();
			subset = this.createSubset(Math.max(length, grown));
			this.subset = subset;
		}
		const array = subset.buffer.array;
		let offset = 0;
		for (const index of this.visible) {
			const slice = this.positions.subarray(this.offsets[index], this.offsets[index + 1]);
			array.set(slice, offset);
			offset += slice.length;
		}
		this.previous = this.visible.slice();
		subset.buffer.clearUpdateRanges();
		subset.buffer.addUpdateRange(0, length);
		subset.buffer.needsUpdate = true;
		subset.geometry.instanceCount = length / 6;
		return subset.geometry;
	}
	createSubset(capacity) {
		const geometry = new LineSegmentsGeometry();
		const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity), 6, 1);
		buffer.setUsage(THREE.DynamicDrawUsage);
		geometry.setAttribute("instanceStart", new THREE.InterleavedBufferAttribute(buffer, 3, 0));
		geometry.setAttribute("instanceEnd", new THREE.InterleavedBufferAttribute(buffer, 3, 3));
		geometry.boundingBox = this.full.boundingBox;
		geometry.boundingSphere = this.full.boundingSphere;
		return {
			geometry,
			buffer
		};
	}
};
//#endregion
//#region src/renderer/frames/viewportRenderer.ts
/** Draw adapter. Its inputs are the current view and model presentation, independent of the input device or tool. */
var ViewportRenderer = class {
	gpu;
	container;
	targets = /* @__PURE__ */ new Map();
	outline;
	edgeBatches = /* @__PURE__ */ new Map();
	batches = /* @__PURE__ */ new Map();
	constructor(gpu, container) {
		this.gpu = gpu;
		this.container = container;
	}
	attach(model, meshes, buffers) {
		const existing = this.batches.get(model);
		if (existing) {
			existing.append(meshes, buffers);
			return;
		}
		const batch = new CadSurfaceBatches(model.root, meshes, buffers);
		this.batches.set(model, batch);
		this.container.add(batch.group);
	}
	attachEdgeBatch(model, parts, packed) {
		if (!packed.members.length) return;
		const batch = new CadEdgeBatch(model.root, parts, packed);
		this.container.add(batch.line);
		this.edgeBatches.set(model, batch);
	}
	remove(model) {
		this.edgeBatches.get(model)?.dispose();
		this.edgeBatches.delete(model);
		this.batches.get(model)?.dispose();
		this.batches.delete(model);
	}
	dispose() {
		this.outline?.dispose();
		this.outline = void 0;
	}
	/** @entry Draw and return this frame's work, excluding offscreen pick passes. */
	draw({ scene, camera, models, style, pixelRatio, reduced }) {
		if (this.gpu.getPixelRatio() !== pixelRatio) this.gpu.setPixelRatio(pixelRatio);
		const info = this.gpu.info.render;
		const frameBefore = this.gpu.info.frame;
		const { drawCalls, triangles } = info;
		const toneMapping = this.gpu.toneMapping;
		try {
			if (models.some((model) => model.format === "vtp" && model.root.visible && model.appearance.preset === "original")) this.gpu.toneMapping = THREE.NoToneMapping;
			if (!models.length && this.outline) this.dispose();
			for (const model of models) {
				if (!model.root.visible) continue;
				for (const [mesh, marks] of model.appearance.outlines) if (mesh.visible) this.targets.set(mesh, marks);
			}
			if (style === "edges" || style === "solid") for (const [model, batch] of this.batches) {
				const material = model.appearance.override?.solid;
				if (model.explode === 0) batch.begin(material ?? null, this.targets, model.appearance.outlines.size > 1 ? this.targets : void 0);
			}
			if (style === "edges") {
				for (const [model, batch] of this.edgeBatches) if (model.explode === 0) batch.begin();
			}
			if (this.targets.size) {
				this.outline ??= createInspectionOutline(this.gpu, scene, camera);
				this.outline.draw(camera, this.targets);
			} else this.gpu.render(scene, camera);
		} finally {
			for (const batch of this.edgeBatches.values()) batch.end();
			this.targets.clear();
			this.gpu.toneMapping = toneMapping;
			for (const batch of this.batches.values()) batch.end();
		}
		const reset = this.gpu.info.autoReset && this.gpu.info.frame !== frameBefore;
		return {
			width: this.gpu.domElement.width,
			height: this.gpu.domElement.height,
			reduced,
			drawCalls: info.drawCalls - (reset ? 0 : drawCalls),
			triangles: info.triangles - (reset ? 0 : triangles)
		};
	}
};
var Stage = class {
	renderer;
	scene = new THREE.Scene();
	navigation;
	get camera() {
		return this.navigation.camera;
	}
	set camera(camera) {
		this.navigation.camera = camera;
	}
	get controls() {
		return this.navigation.controls;
	}
	canvas;
	grid;
	depthBounds = [];
	animatedDepth = /* @__PURE__ */ new Map();
	gridBounds = new THREE.Box3();
	/** Reflections: without these, glass and bare metal have nothing to mirror. */
	environment = createStudioEnvironment();
	lighting = createInspectionLighting();
	environmentOn = true;
	/** ClippingGroup is the WebGPU-build way to clip: the planes live in the scene graph. */
	clippingGroup = new THREE.ClippingGroup();
	modelEdges = new THREE.Group();
	sectionDisplay = new SectionDisplay(() => this.invalidate());
	sectionRevision = 0;
	sectionPresentation = "clip";
	viewport;
	importVisibility = /* @__PURE__ */ new WeakMap();
	explodeLayouts = /* @__PURE__ */ new WeakSet();
	explodeJobs = /* @__PURE__ */ new WeakMap();
	autoFaceGroup = null;
	models = [];
	store = new ModelStore();
	selection = new SceneSelection(sameEdge, (id) => {
		const model = this.find(id);
		if (model) this.updateAppearance(model);
	});
	get hoveredSurface() {
		const hover = this.selection.hovered;
		const mesh = hover && this.find(hover.modelId)?.parts[hover.partIndex]?.mesh;
		return hover && mesh ? {
			...hover,
			mesh
		} : null;
	}
	hoveredEdge = new EdgeHighlight(this.clippingGroup, 16758579, 2.5);
	selectedEdges = /* @__PURE__ */ new Map();
	displayStyle = "edges";
	sectionCuts = [];
	faceSections = /* @__PURE__ */ new WeakMap();
	/** Crosshair on the point the next drag orbits around. */
	pivotGizmo = new PivotGizmo(this.scene, () => this.invalidate());
	pivotRequest = 0;
	pendingPivot = null;
	/** Proxy scene and cached id buffer behind every hover and click. */
	picker;
	/** The UI projects measurements and scale after camera and model matrices settle. */
	onRender = null;
	frameLoop;
	gestures = new AbortController();
	constructor(renderer, canvas) {
		this.renderer = renderer;
		this.canvas = canvas;
		this.viewport = new ViewportRenderer(renderer, this.clippingGroup);
		this.frameLoop = new FrameLoop(renderer, {
			camera: () => this.camera,
			target: () => this.controls.viewTarget,
			hasVisibleGeometry: () => this.models.some((model) => model.root.visible),
			update: (now) => this.updateAnimation(now),
			draw: (reduced, ratio) => this.drawFrame(reduced, ratio),
			afterDraw: () => this.onRender?.()
		});
		this.picker = new SurfacePicker(renderer, canvas, {
			camera: () => this.camera,
			pixelRatio: () => this.frameLoop.fullPixelRatio,
			planes: () => this.clippingGroup.clippingPlanes,
			pickMode: () => this.pickMode,
			showEdges: () => this.displayStyle === "edges"
		});
		this.scene.background = new THREE.Color(593170);
		this.scene.environment = this.environment;
		this.scene.environmentIntensity = .5;
		this.scene.add(...this.lighting.lights);
		this.grid = new THREE.GridHelper(400, 40, 2638140, 1648426);
		this.grid.geometry.computeBoundingBox();
		this.scene.add(this.grid);
		this.scene.add(this.clippingGroup, this.sectionDisplay.root);
		this.clippingGroup.add(this.modelEdges);
		this.navigation = new CameraNavigation(canvas, this.scene, {
			bounds: () => this.active?.box ?? null,
			invalidate: () => this.invalidate(),
			onFrameBounds: (x, y, z) => this.grid.position.set(x, y, z),
			onPivotCleared: () => {
				this.pivotRequest++;
				this.pivotGizmo.hide();
			}
		});
		this.controls.onPivotRotate = (point) => this.pivotGizmo.showAt(point);
		bindNavigationInput(canvas, {
			interrupt: () => {
				this.navigation.interrupt();
				this.frameLoop.request();
			},
			requestFrame: () => this.frameLoop.request(),
			pivot: (x, y, signal) => this.pivotFromPointer(x, y, signal),
			wheelWhileDragging: (event) => this.controls.wheelWhileDragging(event),
			releasePivot: () => this.pivotGizmo.endGesture()
		}, this.gestures.signal);
		this.invalidate();
	}
	get modelList() {
		return this.models;
	}
	get activeData() {
		return this.store.active;
	}
	get active() {
		return this.models.find((model) => model.id === this.store.activeId) ?? null;
	}
	addModel(parsed, fileName, loading = false) {
		const data = parsed.data ?? importedSurfaceData(parsed);
		const id = this.store.add(data);
		const selected = this.selection.register(id);
		const sourceAppearance = [
			"step",
			"iges",
			"brep",
			"vtp"
		].includes(parsed.format);
		const handle = {
			data,
			loading,
			id,
			name: fileName,
			format: parsed.format,
			sourceUnit: parsed.sourceUnit,
			root: parsed.root,
			bytes: 0,
			box: new THREE.Box3(),
			stats: {
				vertices: 0,
				triangles: 0,
				bytes: 0,
				size: new THREE.Vector3()
			},
			edges: null,
			edgeAngleUsed: null,
			hasCadEdges: false,
			edgeBuild: null,
			parts: [],
			appearance: createAppearance(parsed.root, this.lighting.surfaceColor, sourceAppearance ? "original" : "gray"),
			get selectedPart() {
				return selected.current?.partIndex ?? null;
			},
			get selectedParts() {
				return selected.parts;
			},
			get selectedFace() {
				return selected.current?.face ?? null;
			},
			get selectedEdge() {
				return selected.current?.edge ?? null;
			},
			explode: 0,
			explodeTarget: null,
			explodeTransition: null
		};
		this.clippingGroup.add(handle.root);
		if (parsed.format === "gltf" || hasPoseMeshes(parsed.root)) this.animatedDepth.set(id, new AnimatedDepthBounds());
		this.recomputeBounds(handle);
		handle.parts = collectParts$1(handle.root, handle.box);
		handle.hasCadEdges = handle.parts.some(({ mesh }) => cadFaceSpans(mesh.geometry) !== null);
		this.attachCadBatches(handle);
		if (!loading && handle.hasCadEdges) bindCadLayerDepth(handle.data.parts, handle.parts);
		this.models.push(handle);
		this.setActive(handle.id);
		this.updateAppearance(handle);
		this.updatePickModels();
		return handle;
	}
	/** Register appended parts on the same model, preserving every previous pick and anchor. */
	appendCadParts(handle, meshes) {
		const rules = this.importVisibility.get(handle);
		for (const [offset, mesh] of meshes.entries()) {
			if (rules) {
				let key = "";
				mesh.visible = rules.get(key) ?? true;
				for (const entry of handle.data.parts[handle.parts.length + offset]?.assemblyPath ?? []) {
					key += "/" + entry.id;
					mesh.visible = rules.get(key) ?? mesh.visible;
				}
			}
			const surface = {
				mesh,
				material: mesh.material
			};
			handle.appearance.surfaces.push(surface);
			handle.appearance.byMesh.set(mesh, surface);
		}
		handle.hasCadEdges ||= meshes.some((mesh) => cadFaceSpans(mesh.geometry) !== null);
		handle.appearance.applied = null;
		this.recomputeBounds(handle);
		handle.parts = collectParts$1(handle.root, handle.box);
		this.attachCadBatches(handle, meshes);
		this.updateAppearance(handle);
		this.updatePickModels();
		this.applySection();
	}
	finishCadImport(handle) {
		handle.loading = false;
		this.importVisibility.delete(handle);
		if (handle.hasCadEdges && bindCadLayerDepth(handle.data.parts, handle.parts)) {
			handle.appearance.applied = null;
			this.updateAppearance(handle);
			this.invalidatePick();
		}
		if (handle.appearance.ghosted.size) this.prepareGhostTopology(handle);
		this.invalidate();
	}
	attachCadBatches(handle, added) {
		const buffers = takeCadBatches(handle.root);
		if (!buffers.length) return;
		this.viewport.attach(handle, added ?? handle.parts.map(({ mesh }) => mesh), buffers);
	}
	setBytes(handleId, bytes) {
		const handle = this.find(handleId);
		if (handle === null) return;
		handle.bytes = bytes;
		handle.stats.bytes = bytes;
	}
	/** @entry Assign a missing file unit and update both scene scale and assembled dimensions. */
	setSourceUnit(handleId, unit) {
		const handle = this.find(handleId);
		if (handle === null || handle.sourceUnit.mmPerUnit !== null && !handle.sourceUnit.manualUnit) return;
		const mmPerUnit = millimetersPerUnit(unit);
		const previous = handle.sourceUnit.mmPerUnit ?? 1;
		const explode = handle.explodeTarget;
		this.cancelExplodeLayout(handle);
		explodeParts(handle.parts, 0);
		handle.root.scale.multiplyScalar(mmPerUnit / previous);
		handle.root.updateMatrixWorld(true);
		handle.sourceUnit = {
			label: `${unit}（手动指定）`,
			mmPerUnit,
			manualUnit: unit
		};
		handle.data.sourceUnit = handle.sourceUnit;
		this.recomputeBounds(handle);
		handle.parts = collectParts$1(handle.root, handle.box);
		handle.explode = 0;
		handle.explodeTransition = null;
		this.requestExplode(handle, explode, {
			animate: false,
			fit: true
		});
		this.updatePickModels();
	}
	removeModel(handleId) {
		this.navigation.interrupt();
		const index = this.models.findIndex((model) => model.id === handleId);
		if (index < 0) return;
		const handle = this.models[index];
		this.navigation.clearPivot();
		if (this.autoFaceGroup?.modelId === handleId) this.autoFaceGroup = null;
		if (this.sectionPresentation !== "clip") this.sectionDisplay.reset();
		if (this.hoveredSurface?.modelId === handleId) this.setHoveredSurface(null);
		this.selectedEdges.get(handleId)?.dispose();
		this.selectedEdges.delete(handleId);
		handle.edgeBuild?.abort.abort();
		this.cancelExplodeLayout(handle);
		this.viewport.remove(handle);
		this.animatedDepth.get(handleId)?.dispose();
		this.animatedDepth.delete(handleId);
		this.clippingGroup.remove(handle.root);
		disposeAppearance(handle.appearance);
		disposeObject(handle.root);
		if (handle.edges !== null) {
			this.modelEdges.remove(handle.edges);
			disposeObject(handle.edges);
		}
		this.models.splice(index, 1);
		this.updatePickModels();
		this.selection.remove(handleId);
		this.store.remove(handleId);
		this.applySection();
	}
	setActive(handleId) {
		if (this.store.activate(handleId)) {
			this.navigation.interrupt();
			this.applySection();
		}
	}
	setVisible(handleId, visible) {
		const handle = this.find(handleId);
		if (handle === null) return;
		handle.root.visible = visible;
		if (!visible && this.hoveredSurface?.modelId === handleId) this.setHoveredSurface(null);
		this.invalidate();
		this.invalidatePick();
		if (handle.edges !== null) handle.edges.visible = visible && this.displayStyle === "edges";
		this.syncSelectedEdge(handle);
	}
	isVisible(handleId) {
		const handle = this.find(handleId);
		return handle !== null && handle.root.visible;
	}
	updatePickModels() {
		this.picker.setModels(this.models);
	}
	/** A change the cached id buffer cannot survive: visibility, section planes, part transforms. */
	invalidatePick() {
		this.sectionRevision++;
		this.picker.invalidate();
	}
	find(handleId) {
		return this.models.find((model) => model.id === handleId) ?? null;
	}
	/** Initial assembled bounds and physical statistics, independent of explode offsets. */
	recomputeBounds(handle) {
		const box = new THREE.Box3().setFromObject(handle.root);
		if (box.isEmpty()) {
			handle.box = new THREE.Box3();
			return;
		}
		handle.box = box;
		let vertices = 0;
		let triangles = 0;
		if ([
			"step",
			"iges",
			"brep",
			"vtp"
		].includes(handle.format)) ({vertices, triangles} = surfaceCounts(handle.data));
		else handle.root.traverse((child) => {
			const mesh = child;
			if (mesh.isMesh !== true) return;
			const position = mesh.geometry.getAttribute("position");
			const index = mesh.geometry.getIndex();
			vertices += position.count;
			triangles += index === null ? Math.floor(position.count / 3) : Math.floor(index.count / 3);
		});
		handle.stats.vertices = vertices;
		handle.stats.triangles = triangles;
		handle.stats.size = box.getSize(new THREE.Vector3());
	}
	get pickMode() {
		return this.selection.mode;
	}
	setPickMode(mode) {
		if (this.selection.mode === mode) return;
		this.selection.setMode(mode);
		this.invalidatePick();
	}
	selectPart(index, extend = false) {
		const handle = this.active;
		if (!handle || index !== null && !handle.parts[index]) return;
		if (extend) {
			if (index !== null) this.togglePartSelection([index]);
		} else this.selection.select(handle.id, index === null ? null : {
			partIndex: index,
			face: null,
			edge: null
		});
	}
	/** @entry Apply the current inspection mode to a GPU hit. */
	selectHit(hit, extend = false) {
		if (hit === null) {
			this.selectPart(null, extend);
			return;
		}
		const model = this.find(hit.modelId);
		if (model === null || !model.parts[hit.partIndex]) return;
		if (this.store.activeId !== hit.modelId) this.setActive(hit.modelId);
		if (extend) this.togglePartSelection([hit.partIndex]);
		else this.selection.select(model.id, {
			partIndex: hit.partIndex,
			face: hit.face,
			edge: hit.edge
		});
	}
	togglePartSelection(indices) {
		const handle = this.active;
		if (!handle) return;
		const valid = indices.filter((index) => handle.parts[index]);
		if (valid.length) this.selection.setParts(handle.id, valid, "toggle");
	}
	/** @entry Apply left-to-right window or right-to-left crossing selection on the active model. */
	selectRegion(region) {
		const handle = this.active;
		if (!handle?.root.visible) return [];
		this.syncDepthRange();
		this.setHoveredSurface(null);
		const view = this.pickView();
		const parts = partsInRegion(handle.parts, view, region);
		if (region.x1 < region.x0) {
			const seen = new Set(parts);
			for (const part of this.sectionDisplay.crossingParts(handle.id, view, region, this.sectionRevision)) if (!seen.has(part)) {
				parts.push(part);
				seen.add(part);
			}
		}
		this.selection.setParts(handle.id, parts, region.mode);
		return parts;
	}
	/** @entry Find the visible scene's part surfaces under a pointer from front to back. */
	partsAt(clientX, clientY) {
		const sources = this.models.flatMap((model) => model.root.visible ? model.parts.map(({ mesh }, index) => ({
			mesh,
			index,
			modelId: model.id
		})) : []);
		this.syncDepthRange();
		const view = this.pickView();
		const parts = partsAlongRay(sources, view, clientX, clientY).map((hit) => ({
			...sources[hit.index],
			distance: hit.distance
		}));
		const section = this.sectionDisplay.pick(clientX, clientY, view.camera, view.viewport, this.sectionRevision);
		if (!section) return parts;
		const index = parts.findIndex((part) => part.mesh === section.hit.mesh);
		if (index >= 0 && parts[index].distance <= section.distance) return parts;
		if (index >= 0) parts.splice(index, 1);
		parts.push({
			modelId: section.hit.modelId,
			mesh: section.hit.mesh,
			index: section.hit.partIndex,
			distance: section.distance
		});
		return parts.sort((a, b) => a.distance - b.distance);
	}
	pickView() {
		return {
			camera: this.camera,
			viewport: this.canvas.getBoundingClientRect(),
			planes: this.clippingGroup.clippingPlanes
		};
	}
	setHoveredSurface(hit) {
		this.selection.hover(hit && {
			modelId: hit.modelId,
			partIndex: hit.partIndex,
			edge: hit.edge,
			face: hit.face
		});
	}
	syncHoveredEdge() {
		const hovered = this.hoveredSurface;
		const edge = hovered?.edge ?? null;
		const selected = hovered === null ? null : this.find(hovered.modelId)?.selectedEdge ?? null;
		this.hoveredEdge.set(sameEdge(edge, selected) ? null : edge, this.displayStyle === "edges", this.edgeWidth);
	}
	syncSelectedEdge(handle) {
		const edge = handle.selectedEdge;
		let overlay = this.selectedEdges.get(handle.id);
		if (edge !== null && overlay === void 0) {
			overlay = new EdgeHighlight(this.clippingGroup, SELECTED_EDGE_COLOR, 4);
			this.selectedEdges.set(handle.id, overlay);
		}
		overlay?.set(edge, this.displayStyle === "edges" && handle.root.visible && edge?.line.visible === true, this.edgeWidth);
	}
	/** @entry Change the active model's material without changing its display mode. */
	setActiveMaterial(preset) {
		const handle = this.active;
		if (handle === null) return;
		setMaterialPreset(handle.appearance, preset, this.lighting.surfaceColor);
		this.updateAppearance(handle);
	}
	updateAppearance(handle) {
		this.invalidate();
		const selected = [];
		if (this.autoFaceGroup?.modelId === handle.id) selected.push(...this.autoFaceGroup.highlights);
		else if (handle.selectedEdge === null) for (const index of handle.selectedParts) {
			const mesh = handle.parts[index]?.mesh;
			if (mesh) selected.push({
				mesh,
				face: index === handle.selectedPart ? handle.selectedFace : null
			});
		}
		const hover = this.hoveredSurface?.modelId === handle.id ? this.hoveredSurface : null;
		const hovered = hover?.edge === null ? hover : null;
		applyAppearance(handle.appearance, this.displayStyle, selected, hovered);
		this.syncSelectedEdge(handle);
		this.syncHoveredEdge();
	}
	/** @entry Preview automatic source face groups without replacing the selection. */
	showAutoFaceGroup(partIndex, indices) {
		const previous = this.autoFaceGroup;
		const handle = this.active;
		const mesh = handle?.parts[partIndex]?.mesh;
		this.autoFaceGroup = null;
		const spans = mesh && cadFaceSpans(mesh.geometry);
		if (handle && mesh && spans && indices.length) {
			const merged = [];
			for (const i of indices) {
				const span = spans[i];
				if (!span) continue;
				const last = merged.at(-1);
				if (last && last.start + last.count === span.start) last.count += span.count;
				else merged.push({ ...span });
			}
			this.autoFaceGroup = {
				modelId: handle.id,
				highlights: merged.map((face) => ({
					mesh,
					face
				}))
			};
		}
		const oldModel = previous && this.find(previous.modelId);
		if (oldModel && oldModel !== handle) this.updateAppearance(oldModel);
		if (handle && (previous || this.autoFaceGroup)) this.updateAppearance(handle);
	}
	/** @entry Resolve part, CAD face and optional surface point from the WebGPU pick buffer. */
	async pick(clientX, clientY, options = {}) {
		if (this.models.length === 0) return null;
		this.syncDepthRange();
		if (this.sectionPresentation !== "fill" || !this.sectionDisplay.root.visible) return this.picker.pick(clientX, clientY, options);
		const view = this.pickView();
		const revision = this.sectionRevision;
		const section = this.sectionDisplay.pick(clientX, clientY, view.camera, view.viewport, revision);
		if (!section) return this.picker.pick(clientX, clientY, options);
		const pose = view.camera.matrixWorld.clone(), projection = view.camera.projectionMatrix.clone();
		const actual = await this.picker.pick(clientX, clientY, {
			...options,
			exact: true
		});
		if (revision !== this.sectionRevision || view.camera !== this.camera) return null;
		if (!options.pointAtPress && (!pose.equals(this.camera.matrixWorld) || !projection.equals(this.camera.projectionMatrix))) return null;
		const depth = actual?.localPoint ? -actual.mesh.localToWorld(actual.localPoint.clone()).applyMatrix4(pose.invert()).z : Infinity;
		const hit = section.depth < depth - 1e-6 ? section.hit : actual;
		return hit && (options.exact ? hit : {
			...hit,
			localPoint: null
		});
	}
	/** @entry Make the surface point under a left press the point the next drag orbits around. */
	async pivotFromPointer(clientX, clientY, signal) {
		this.navigation.clearPivot();
		if (!this.models.length) return;
		const request = this.pivotRequest;
		const rotation = this.camera.quaternion.clone();
		this.pivotGizmo.beginGesture();
		this.pendingPivot = signal;
		try {
			const hit = await this.pick(clientX, clientY, {
				exact: true,
				pointAtPress: true
			});
			if (signal.aborted || request !== this.pivotRequest || !hit?.localPoint) return;
			this.navigation.setPivot(hit.mesh.localToWorld(hit.localPoint.clone()), rotation);
		} finally {
			if (this.pendingPivot === signal) this.pendingPivot = null;
		}
	}
	/** Project an interaction anchor through the current part pose and clipping planes. */
	locateAnchor(anchor) {
		const mesh = this.find(anchor.modelId)?.parts[anchor.partIndex]?.mesh;
		if (!mesh) return null;
		const world = mesh.localToWorld(new THREE.Vector3(...anchor.localPoint));
		for (let node = mesh; node; node = node.parent) if (!node.visible) return {
			world: world.toArray(),
			ndc: null
		};
		return {
			world: world.toArray(),
			ndc: this.projectVisiblePoint(world)?.toArray() ?? null
		};
	}
	projectVisiblePoint(world) {
		if (this.clippingGroup.clippingPlanes.some((plane) => plane.distanceToPoint(world) < -1e-7)) return null;
		const point = world.clone().project(this.camera);
		return point.z >= -1 && point.z <= 1 ? point : null;
	}
	setPartVisible(index, visible) {
		const handle = this.active;
		if (!handle?.parts[index]) return;
		this.changePartVisibility(handle, [index], visible);
	}
	/** @entry Toggle one source occurrence and its descendants, including parts still streaming. */
	setAssemblyVisible(path, visible) {
		const handle = this.active;
		if (!handle || !path.length) return;
		const indices = [];
		for (const [i, part] of handle.data.parts.entries()) if (inAssembly(part, path)) indices.push(i);
		if (!indices.length) return;
		this.changePartVisibility(handle, indices, visible);
		if (handle.loading) {
			const key = "/" + path.join("/");
			const rules = this.importVisibility.get(handle) ?? /* @__PURE__ */ new Map();
			for (const child of rules.keys()) if (child.startsWith(key + "/")) rules.delete(child);
			rules.set(key, visible);
			this.importVisibility.set(handle, rules);
		}
	}
	changePartVisibility(handle, indices, visible) {
		if (visible && !handle.root.visible) {
			for (const part of handle.parts) part.mesh.visible = false;
			if (handle.loading) this.importVisibility.set(handle, /* @__PURE__ */ new Map([["", false]]));
			this.setVisible(handle.id, true);
		}
		for (const index of indices) handle.parts[index].mesh.visible = visible;
		if (!visible) this.setHoveredSurface(null);
		this.invalidate();
		this.invalidatePick();
		this.syncEdgeVisibility(handle);
	}
	isolatePart(index) {
		const handle = this.active;
		if (!handle?.parts[index]) return;
		this.isolateParts(handle, /* @__PURE__ */ new Set([index]));
		this.selectPart(index);
	}
	/** @entry Apply bulk display actions to the active model's selection. */
	hideSelectedParts() {
		const handle = this.active;
		if (handle?.selectedParts.size) this.changePartVisibility(handle, [...handle.selectedParts], false);
	}
	isolateSelectedParts() {
		const handle = this.active;
		if (handle?.selectedParts.size) this.isolateParts(handle, handle.selectedParts);
	}
	toggleSelectedGhost() {
		const handle = this.active;
		if (!handle?.selectedParts.size) return;
		const meshes = [...handle.selectedParts].map((index) => handle.parts[index].mesh);
		const allGhosted = meshes.every((mesh) => handle.appearance.ghosted.has(mesh));
		for (const mesh of meshes) if (allGhosted) handle.appearance.ghosted.delete(mesh);
		else handle.appearance.ghosted.add(mesh);
		handle.appearance.applied = null;
		this.updateAppearance(handle);
		this.syncEdgeVisibility(handle);
		this.invalidatePick();
		if (handle.appearance.ghosted.size) this.prepareGhostTopology(handle);
	}
	isolateParts(handle, indices) {
		if (handle.loading) this.importVisibility.set(handle, /* @__PURE__ */ new Map([["", false]]));
		this.setHoveredSurface(null);
		this.setVisible(handle.id, true);
		handle.parts.forEach((part, partIndex) => {
			part.mesh.visible = indices.has(partIndex);
		});
		this.invalidate();
		this.invalidatePick();
		this.syncEdgeVisibility(handle);
	}
	showAllParts() {
		const handle = this.active;
		if (!handle) return;
		this.showModelParts(handle);
	}
	/** @entry Restore every model and part in the scene. */
	showAllModels() {
		for (const handle of this.models) this.showModelParts(handle);
	}
	showModelParts(handle) {
		this.importVisibility.delete(handle);
		this.setVisible(handle.id, true);
		for (const part of handle.parts) part.mesh.visible = true;
		this.invalidate();
		this.invalidatePick();
		this.syncEdgeVisibility(handle);
	}
	syncEdgeVisibility(handle) {
		if (!handle.edges) return;
		const visibleMatrices = new Set(handle.appearance.surfaces.filter(({ mesh }) => {
			for (let node = mesh; node && node !== handle.root; node = node.parent) if (!node.visible) return false;
			return mesh.visible && !handle.appearance.ghosted.has(mesh);
		}).map(({ mesh }) => mesh.matrixWorld));
		for (const line of handle.edges.children) line.visible = visibleMatrices.has(line.matrix);
		this.syncSelectedEdge(handle);
	}
	get hasCadEdges() {
		return this.models.some((model) => model.hasCadEdges);
	}
	get style() {
		return this.displayStyle === "edges" && !this.hasCadEdges ? "solid" : this.displayStyle;
	}
	/** Build CAD face boundaries lazily when their overlay is requested. */
	async setDisplayStyle(style, onEdgeProgress) {
		if (this.displayStyle !== style) {
			this.displayStyle = style;
			this.setHoveredSurface(null);
			this.invalidatePick();
		}
		this.invalidate();
		for (const handle of this.models) {
			this.updateAppearance(handle);
			if (style !== "edges") {
				handle.edgeBuild?.abort.abort();
				if (handle.edges !== null) handle.edges.visible = false;
			}
		}
		if (style !== "edges") return;
		for (const handle of [...this.models]) {
			if (this.displayStyle !== "edges") break;
			if (!this.models.includes(handle)) continue;
			await this.ensureEdges(handle, onEdgeProgress);
			if (handle.edges !== null) {
				handle.edges.visible = handle.root.visible && this.displayStyle === "edges";
				this.invalidatePick();
				this.invalidate();
			}
		}
	}
	/** @deprecated CAD face boundaries are independent of mesh crease angle. */
	setEdgeAngle(angleDeg) {
		this.currentEdgeAngle = angleDeg;
	}
	currentEdgeAngle = 30;
	/** Edge width in CSS pixels; the slider in the sidebar owns this. */
	edgeWidth = 1;
	edgeAngle() {
		return this.currentEdgeAngle;
	}
	/** @entry Change the line width on every existing edge set without rebuilding geometry. */
	setEdgeWidth(width) {
		const next = THREE.MathUtils.clamp(width, 1, 4);
		if (next === this.edgeWidth) return;
		this.edgeWidth = next;
		this.syncHoveredEdge();
		for (const handle of this.models) {
			for (const line of handle.edges?.children ?? []) {
				const material = line.material;
				if (material instanceof THREE.Line2NodeMaterial) material.linewidth = next;
			}
			this.syncSelectedEdge(handle);
		}
		this.invalidate();
	}
	async ensureEdges(handle, onProgress) {
		if (handle.loading || !handle.hasCadEdges || handle.edges !== null) return;
		if (handle.edgeBuild && !handle.edgeBuild.abort.signal.aborted) return handle.edgeBuild.promise;
		const abort = new AbortController();
		const promise = createEdges(handle.root, {
			width: this.edgeWidth,
			signal: abort.signal,
			onProgress
		}).then(({ group, packed }) => {
			if (abort.signal.aborted || !this.models.includes(handle)) {
				disposeObject(group);
				return;
			}
			if (!group.children.length) {
				handle.hasCadEdges = false;
				return;
			}
			group.name = `${handle.name}-edges`;
			group.visible = handle.root.visible && this.displayStyle === "edges";
			handle.edges = group;
			this.modelEdges.add(group);
			if (packed) this.viewport.attachEdgeBatch(handle, group, packed);
			this.syncEdgeVisibility(handle);
			this.invalidatePick();
			if (handle.appearance.ghosted.size) {
				handle.appearance.applied = null;
				this.updateAppearance(handle);
			}
			this.invalidate();
		}).catch((error) => {
			if (!abort.signal.aborted) throw error;
		}).finally(() => {
			if (handle.edgeBuild?.abort === abort) handle.edgeBuild = null;
		});
		handle.edgeBuild = {
			abort,
			promise
		};
		return promise;
	}
	prepareGhostTopology(handle) {
		this.ensureEdges(handle).catch(() => {});
	}
	/** @entry Explode only the active model; physical dimensions remain assembled dimensions. */
	setExplode(ratio, animate = true) {
		const handle = this.active;
		if (handle === null || handle.loading || handle.parts.length < 2 || !Number.isFinite(ratio)) return;
		this.requestExplode(handle, THREE.MathUtils.clamp(ratio, 0, 2), {
			animate,
			fit: true
		});
	}
	get explodePlanning() {
		const handle = this.active;
		return handle !== null && this.explodeJobs.has(handle);
	}
	requestExplode(handle, target, options) {
		handle.explodeTarget = target;
		if (!target) {
			this.cancelExplodeLayout(handle);
			this.moveExplode(handle, 0, options);
			return;
		}
		if (![
			"step",
			"iges",
			"brep"
		].includes(handle.format) || this.explodeLayouts.has(handle.parts)) {
			this.moveExplode(handle, target, options);
			return;
		}
		const pending = this.explodeJobs.get(handle);
		if (pending) {
			pending.options = options;
			return;
		}
		this.buildExplodeLayout(handle, options);
	}
	buildExplodeLayout(handle, options) {
		const parts = handle.parts;
		const input = {
			parts: parts.map((part) => part.bounds),
			assembly: boxBounds(handle.box)
		};
		if (input.parts.some((bounds) => !bounds.every(Number.isFinite))) {
			this.explodeLayouts.add(parts);
			this.moveExplode(handle, handle.explodeTarget ?? 0, options);
			return;
		}
		if (parts.length < 64) {
			setExplodeOffsets(parts, planExplodeLayout(input.parts, input.assembly).offsets);
			this.explodeLayouts.add(parts);
			this.moveExplode(handle, handle.explodeTarget ?? 0, options);
			return;
		}
		let worker;
		try {
			worker = new Worker(new URL(
				/* @vite-ignore */
				new URL("assets/explode.worker-DL5n4MuP.js", import.meta.url).href,
				"" + import.meta.url
			), { type: "module" });
		} catch {
			this.moveExplode(handle, handle.explodeTarget ?? 0, options);
			return;
		}
		const job = {
			worker,
			options
		};
		this.explodeJobs.set(handle, job);
		this.invalidate();
		const finish = (response) => {
			if (this.explodeJobs.get(handle) !== job) return;
			this.cancelExplodeLayout(handle);
			if (response?.ok) setExplodeOffsets(parts, response.layout.offsets);
			this.explodeLayouts.add(parts);
			this.moveExplode(handle, handle.explodeTarget ?? 0, job.options);
		};
		worker.onmessage = ({ data }) => finish(data);
		worker.onerror = () => finish();
		worker.onmessageerror = () => finish();
		try {
			worker.postMessage(input);
		} catch {
			finish();
		}
	}
	cancelExplodeLayout(handle) {
		this.explodeJobs.get(handle)?.worker.terminate();
		this.explodeJobs.delete(handle);
	}
	moveExplode(handle, target, { animate, fit }) {
		const from = handle.explode;
		const animated = animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		handle.explodeTransition = animated ? {
			from,
			started: performance.now()
		} : null;
		this.applyExplode(handle, target);
		if (fit && this.active === handle) this.fitToActive(animated);
		if (animated) this.applyExplode(handle, from);
	}
	applyExplode(handle, ratio) {
		this.invalidate();
		this.invalidatePick();
		handle.explode = ratio;
		explodeParts(handle.parts, handle.explode);
		handle.box.setFromObject(handle.root);
		if (handle === this.active) this.applySection();
	}
	setGridVisible(visible) {
		this.grid.visible = visible;
		this.invalidate();
	}
	get controllerKind() {
		return this.controls.kind;
	}
	/** Reflections on or off; off is the flat, purely analytic lighting the viewer started with. */
	get environmentEnabled() {
		return this.environmentOn;
	}
	setEnvironment(enabled) {
		this.environmentOn = enabled;
		this.scene.environment = enabled ? this.environment : null;
		this.invalidate();
	}
	setController(kind) {
		this.navigation.setController(kind);
	}
	setSections(cuts) {
		this.setHoveredSurface(null);
		this.sectionCuts = cuts;
		this.applySection();
	}
	get sections() {
		return this.sectionCuts;
	}
	get sectionMode() {
		return this.sectionPresentation;
	}
	get sectionStatus() {
		return this.sectionDisplay.status;
	}
	get sectionMeasurements() {
		return this.sectionDisplay.measurements;
	}
	sectionTravel(axis) {
		const box = this.active?.box;
		if (!box || box.isEmpty()) return 0;
		if (axis !== "face") return box.max[axis] - box.min[axis];
		const plane = this.clippingGroup.clippingPlanes[0];
		return this.faceSection?.enabled && plane ? sectionDepth(plane, box) : 0;
	}
	/** @entry Change the presentation of the active clipping planes. */
	setSectionMode(mode) {
		if (this.sectionPresentation === mode) return;
		this.sectionPresentation = mode;
		this.invalidatePick();
		this.invalidate();
	}
	get faceSection() {
		return this.active ? this.faceSections.get(this.active) ?? null : null;
	}
	setFaceSection(section) {
		const handle = this.active;
		if (!handle) return;
		if (section && handle.parts[section.part]) this.faceSections.set(handle, section);
		else this.faceSections.delete(handle);
		this.setHoveredSurface(null);
		this.applySection();
	}
	/** @entry Place a section on a CAD face and activate its owning model. */
	placeFaceSection(hit) {
		if (!hit) return false;
		const model = this.find(hit.modelId);
		if (!model || model.loading || model.parts[hit.partIndex]?.mesh !== hit.mesh) return false;
		const section = faceSectionFromHit(hit);
		if (!section) return false;
		this.setActive(model.id);
		this.setFaceSection(section);
		return true;
	}
	applySection() {
		this.invalidate();
		this.invalidatePick();
		const handle = this.active;
		if (handle === null || handle.box.isEmpty()) {
			this.clippingGroup.clippingPlanes = [];
			return;
		}
		const face = this.faceSection;
		const mesh = face && handle.parts[face.part]?.mesh;
		if (face?.enabled && mesh) {
			this.clippingGroup.clippingPlanes = [orientedSectionPlane(face, mesh, handle.box)];
			return;
		}
		this.clippingGroup.clippingPlanes = this.sectionCuts.map(({ axis, ratio, reversed }) => {
			const offset = THREE.MathUtils.lerp(handle.box.min[axis], handle.box.max[axis], ratio);
			const normal = new THREE.Vector3();
			normal[axis] = reversed ? 1 : -1;
			return new THREE.Plane(normal, -normal[axis] * offset);
		});
	}
	/** @entry Capture the active model's display and selection by stable part index. */
	captureInspectionDisplay() {
		const handle = this.active;
		if (!handle || handle.loading) return null;
		const hidden = [], ghosted = [];
		for (const [index, { mesh }] of handle.parts.entries()) {
			if (!mesh.visible) hidden.push(index);
			if (handle.appearance.ghosted.has(mesh)) ghosted.push(index);
		}
		return {
			visible: handle.root.visible,
			hidden,
			ghosted,
			selected: [...handle.selectedParts],
			explode: handle.explodeTarget === null ? null : handle.explode,
			cuts: [...this.sectionCuts],
			faceSection: this.faceSection,
			sectionMode: this.sectionPresentation
		};
	}
	restoreInspectionSelection(indices) {
		const handle = this.active;
		if (handle && !handle.loading) this.selection.setParts(handle.id, indices.filter((index) => handle.parts[index]));
	}
	restoreInspectionDisplay(display) {
		const handle = this.active;
		if (!handle || handle.loading) return;
		if (handle.explodeTarget !== display.explode || handle.explode !== (display.explode ?? 0) || handle.explodeTransition) this.requestExplode(handle, display.explode, {
			animate: false,
			fit: false
		});
		const hidden = new Set(display.hidden), ghosted = new Set(display.ghosted);
		handle.appearance.ghosted.clear();
		for (const [index, { mesh }] of handle.parts.entries()) {
			mesh.visible = !hidden.has(index);
			if (ghosted.has(index)) handle.appearance.ghosted.add(mesh);
		}
		handle.appearance.applied = null;
		this.setVisible(handle.id, display.visible);
		this.setSectionMode(display.sectionMode ?? "clip");
		this.setSections(display.cuts);
		this.setFaceSection(display.faceSection);
		this.restoreInspectionSelection(display.selected);
		this.syncEdgeVisibility(handle);
		if (ghosted.size) this.prepareGhostTopology(handle);
	}
	fitToActive(animate = false) {
		const handle = this.active;
		if (handle && !handle.box.isEmpty()) this.navigation.fitBounds(handle.box, animate);
	}
	/** @entry Frame all visible geometry, without changing the active model. */
	fitToScene() {
		const bounds = new THREE.Box3();
		const box = new THREE.Box3();
		for (const model of this.models) {
			model.root.updateWorldMatrix(true, true);
			model.root.traverseVisible((object) => {
				if (object.isMesh) bounds.union(box.setFromObject(object));
			});
		}
		if (!bounds.isEmpty()) this.navigation.fitBounds(bounds, true);
	}
	setLightBackground(light) {
		this.scene.background.setHex(light ? 12897232 : 593170);
		this.invalidate();
	}
	get orthographicUnitsPerPixel() {
		return this.navigation.orthographicUnitsPerPixel;
	}
	fitToPart(index) {
		const part = this.active?.parts[index];
		if (!part) return;
		this.setVisible(this.active.id, true);
		this.setPartVisible(index, true);
		this.navigation.fitBounds(new THREE.Box3().setFromObject(part.mesh), true);
	}
	setStandardView(view, animate = true) {
		this.navigation.setStandardView(view, animate);
	}
	setViewDirection(direction, animate = true) {
		this.navigation.setViewDirection(direction, animate);
	}
	get projectionKind() {
		return this.navigation.projectionKind;
	}
	captureCameraView() {
		return this.navigation.captureCameraView();
	}
	restoreCameraView(view) {
		this.navigation.restoreCameraView(view);
		this.frameLoop.resetMotion();
	}
	setProjection(projection) {
		this.navigation.setProjection(projection);
	}
	get viewportAspect() {
		return this.navigation.viewportAspect;
	}
	rotateView(horizontal, vertical) {
		this.navigation.rotateView(horizontal, vertical);
	}
	get graphicsMode() {
		return this.frameLoop.graphicsMode;
	}
	get isNavigationReduced() {
		return this.frameLoop.isNavigationReduced;
	}
	get graphicsFrame() {
		return this.frameLoop.graphicsFrame;
	}
	setGraphicsMode(mode) {
		this.frameLoop.setGraphicsMode(mode);
	}
	invalidate() {
		this.frameLoop.invalidate();
	}
	/** @entry Render after an external animation mixer, pose, or transform has changed a model. */
	requestRender() {
		this.invalidate();
	}
	captureNextFrame() {
		return this.frameLoop.captureNextFrame();
	}
	resize() {
		const width = Math.max(this.canvas.clientWidth, 1);
		const height = Math.max(this.canvas.clientHeight, 1);
		this.frameLoop.resize(width, height);
		this.navigation.resize(width, height);
	}
	syncDepthRange() {
		this.depthBounds.length = 0;
		for (const model of this.models) {
			if (!model.root.visible) continue;
			const pose = this.animatedDepth.get(model.id);
			this.depthBounds.push(pose ? pose.update(model.root) : model.box);
		}
		if (this.grid.visible && this.grid.geometry.boundingBox) this.depthBounds.push(this.gridBounds.copy(this.grid.geometry.boundingBox).translate(this.grid.position));
		this.navigation.updateDepthRange(this.depthBounds);
	}
	drawFrame(reduced, ratio) {
		this.syncDepthRange();
		this.pivotGizmo.sync(this.camera, this.renderer);
		this.sectionDisplay.sync({
			revision: this.sectionRevision,
			mode: this.sectionPresentation,
			width: this.edgeWidth,
			planes: this.clippingGroup.clippingPlanes,
			models: this.models,
			activeId: this.active?.id ?? null
		});
		this.lighting.setDepthRange(this.camera.position.distanceTo(this.controls.target), this.navigation.viewRadius());
		return this.viewport.draw({
			scene: this.scene,
			camera: this.camera,
			models: this.models,
			style: this.displayStyle,
			pixelRatio: ratio,
			reduced
		});
	}
	updateAnimation(now) {
		for (const handle of this.models) {
			const explosion = handle.explodeTransition;
			if (!explosion) continue;
			const t = Math.min((now - explosion.started) / 400, 1);
			this.applyExplode(handle, THREE.MathUtils.lerp(explosion.from, handle.explodeTarget, t * t * (3 - 2 * t)));
			if (t === 1) handle.explodeTransition = null;
		}
		if (!this.pendingPivot || this.pendingPivot.aborted) this.navigation.update(now);
	}
	dispose() {
		this.gestures.abort();
		this.frameLoop.dispose();
		for (const bounds of this.animatedDepth.values()) bounds.dispose();
		this.animatedDepth.clear();
		this.viewport.dispose();
		this.sectionDisplay.dispose();
		this.onRender = null;
		this.environment.dispose();
		for (const handle of [...this.models]) this.removeModel(handle.id);
		this.hoveredEdge.dispose();
		this.picker.dispose();
		this.pivotGizmo.dispose();
		disposeObject(this.grid);
		this.navigation.dispose();
		this.renderer.dispose();
	}
};
//#endregion
//#region src/lib/viewer.ts
/**
* @entry A canvas, a renderer and the viewer stage, with import and framing wired up.
*
* This is the smallest useful embedding of the project: parse STEP/3MF/STL/…, show it with the
* CAD display modes, section planes, picking and cursor-anchored rotation with a pivot marker.
*/
async function createModelViewer(canvas, options = {}) {
	const renderer = await createRenderer(canvas);
	const stage = new Stage(renderer, canvas);
	if (options.graphicsMode !== void 0) stage.setGraphicsMode(options.graphicsMode);
	if (options.background !== void 0) stage.scene.background = new THREE.Color(options.background);
	stage.resize();
	if (options.edges === false) await stage.setDisplayStyle("solid");
	const observer = new ResizeObserver(() => stage.resize());
	observer.observe(canvas);
	async function load(input, parseOptions = {}) {
		const signal = parseOptions.signal;
		signal?.throwIfAborted();
		const files = Array.isArray(input) ? [...input] : [input];
		const primaries = primaryFiles(files);
		if (primaries.length === 0) throw new Error(`没识别到模型文件，支持：${ACCEPTED_EXTENSIONS.join(" ")}`);
		const parsed = [];
		for (const file of primaries) {
			const model = await parseModel(file, {
				...parseOptions,
				companions: files,
				quality: parseOptions.quality ?? options.quality,
				renderer: parseOptions.renderer ?? renderer
			});
			if (signal?.aborted) {
				disposeObject(model.root);
				signal.throwIfAborted();
			}
			const handle = stage.addModel(model, file.name);
			stage.setBytes(handle.id, file.size);
			stage.fitToActive();
			parsed.push(model);
		}
		if (stage.style === "edges") await stage.setDisplayStyle("edges");
		signal?.throwIfAborted();
		return parsed;
	}
	function clear() {
		for (const handle of [...stage.modelList]) stage.removeModel(handle.id);
	}
	return {
		stage,
		backend: "webgpu",
		load,
		clear,
		resize: () => stage.resize(),
		dispose: () => {
			observer.disconnect();
			stage.dispose();
		}
	};
}
//#endregion
//#region src/viewer/printability/geometry.ts
function triangleCountOf(mesh) {
	const index = mesh.index;
	if (index !== void 0 && index !== null) return Math.floor(index.length / 3);
	return Math.floor(mesh.positions.length / 9);
}
function vertexOffset$2(mesh, triangle, corner) {
	const index = mesh.index;
	const slot = triangle * 3 + corner;
	return (index !== void 0 && index !== null ? index[slot] : slot) * 3;
}
function emptyBounds() {
	const zero = {
		x: 0,
		y: 0,
		z: 0
	};
	return {
		min: zero,
		max: zero,
		size: zero,
		center: zero
	};
}
/** @entry Compute bounds, face normals/areas, surface area and the divergence-theorem volume. */
function computeTriangleGeometry(mesh) {
	const p = mesh.positions;
	const triangleCount = triangleCountOf(mesh);
	const normals = new Float32Array(triangleCount * 3);
	const areas = new Float32Array(triangleCount);
	let minX = Infinity;
	let minY = Infinity;
	let minZ = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	let maxZ = -Infinity;
	let surfaceArea = 0;
	let signedVolume = 0;
	let degenerateTriangles = 0;
	for (let t = 0; t < triangleCount; t++) {
		const a = vertexOffset$2(mesh, t, 0);
		const b = vertexOffset$2(mesh, t, 1);
		const c = vertexOffset$2(mesh, t, 2);
		const ax = p[a];
		const ay = p[a + 1];
		const az = p[a + 2];
		const bx = p[b];
		const by = p[b + 1];
		const bz = p[b + 2];
		const cx = p[c];
		const cy = p[c + 1];
		const cz = p[c + 2];
		minX = Math.min(minX, ax, bx, cx);
		minY = Math.min(minY, ay, by, cy);
		minZ = Math.min(minZ, az, bz, cz);
		maxX = Math.max(maxX, ax, bx, cx);
		maxY = Math.max(maxY, ay, by, cy);
		maxZ = Math.max(maxZ, az, bz, cz);
		const abx = bx - ax;
		const aby = by - ay;
		const abz = bz - az;
		const acx = cx - ax;
		const acy = cy - ay;
		const acz = cz - az;
		const nx = aby * acz - abz * acy;
		const ny = abz * acx - abx * acz;
		const nz = abx * acy - aby * acx;
		const length = Math.hypot(nx, ny, nz);
		areas[t] = length / 2;
		surfaceArea += areas[t];
		if (length < 1e-12) degenerateTriangles++;
		else {
			normals[t * 3] = nx / length;
			normals[t * 3 + 1] = ny / length;
			normals[t * 3 + 2] = nz / length;
		}
		signedVolume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
	}
	if (triangleCount === 0) return {
		triangleCount,
		normals,
		areas,
		bounds: emptyBounds(),
		signedVolume: 0,
		surfaceArea: 0,
		degenerateTriangles: 0
	};
	return {
		triangleCount,
		normals,
		areas,
		bounds: {
			min: {
				x: minX,
				y: minY,
				z: minZ
			},
			max: {
				x: maxX,
				y: maxY,
				z: maxZ
			},
			size: {
				x: maxX - minX,
				y: maxY - minY,
				z: maxZ - minZ
			},
			center: {
				x: (minX + maxX) / 2,
				y: (minY + maxY) / 2,
				z: (minZ + maxZ) / 2
			}
		},
		signedVolume,
		surfaceArea,
		degenerateTriangles
	};
}
/**
* Welds vertices by 1e-4 quantization and counts edge usage.
* One use means a boundary edge; more than two means non-manifold.
*/
function checkMeshHealth(mesh, degenerateTriangles) {
	const p = mesh.positions;
	const triangleCount = triangleCountOf(mesh);
	const vertices = /* @__PURE__ */ new Map();
	const edges = /* @__PURE__ */ new Map();
	let nextVertexId = 0;
	const idAt = (offset) => {
		const key = `${Math.round(p[offset] / 1e-4)},${Math.round(p[offset + 1] / 1e-4)},${Math.round(p[offset + 2] / 1e-4)}`;
		const known = vertices.get(key);
		if (known !== void 0) return known;
		const id = nextVertexId++;
		vertices.set(key, id);
		return id;
	};
	for (let t = 0; t < triangleCount; t++) {
		const ids = [
			idAt(vertexOffset$2(mesh, t, 0)),
			idAt(vertexOffset$2(mesh, t, 1)),
			idAt(vertexOffset$2(mesh, t, 2))
		];
		for (let corner = 0; corner < 3; corner++) {
			const u = ids[corner];
			const v = ids[(corner + 1) % 3];
			if (u === v) continue;
			const key = Math.min(u, v) * 10000019 + Math.max(u, v);
			edges.set(key, (edges.get(key) ?? 0) + 1);
		}
	}
	let boundaryEdges = 0;
	let nonManifoldEdges = 0;
	for (const count of edges.values()) if (count === 1) boundaryEdges++;
	else if (count > 2) nonManifoldEdges++;
	return {
		weldedVertices: nextVertexId,
		boundaryEdges,
		nonManifoldEdges,
		degenerateTriangles,
		isClosed: boundaryEdges === 0 && nonManifoldEdges === 0,
		isManifold: nonManifoldEdges === 0
	};
}
//#endregion
//#region src/viewer/printability/params.ts
var PRINTABILITY_VERSION = "1.0.0";
var DEFAULT_PRINTABILITY_PARAMS = {
	nozzleMm: .4,
	layerHeightMm: .2,
	material: "PLA",
	infill: .15,
	voxelSizeMm: 1,
	overhangAngleDeg: 45
};
var PRINTABILITY_MATERIALS = {
	PLA: {
		id: "PLA",
		label: "PLA",
		densityGPerCm3: 1.24
	},
	PETG: {
		id: "PETG",
		label: "PETG",
		densityGPerCm3: 1.27
	},
	ABS: {
		id: "ABS",
		label: "ABS",
		densityGPerCm3: 1.04
	}
};
/** Bambu Lab P1S, the printer the original preflight tool targeted. */
var DEFAULT_PRINTER = {
	name: "Bambu Lab P1S",
	buildVolumeMm: {
		x: 256,
		y: 256,
		z: 256
	}
};
function clampNumber(value, min, max, fallback) {
	if (value === void 0 || !Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
}
function isPrintabilityMaterial(value) {
	return value === "PLA" || value === "PETG" || value === "ABS";
}
/** @entry Validate user-entered parameters; every field is clamped into a printable range. */
function normalizePrintabilityParams(input = {}) {
	return {
		nozzleMm: clampNumber(input.nozzleMm, .1, 2, DEFAULT_PRINTABILITY_PARAMS.nozzleMm),
		layerHeightMm: clampNumber(input.layerHeightMm, .05, 1.2, DEFAULT_PRINTABILITY_PARAMS.layerHeightMm),
		material: isPrintabilityMaterial(input.material) ? input.material : DEFAULT_PRINTABILITY_PARAMS.material,
		infill: clampNumber(input.infill, 0, 1, DEFAULT_PRINTABILITY_PARAMS.infill),
		voxelSizeMm: clampNumber(input.voxelSizeMm, .2, 5, DEFAULT_PRINTABILITY_PARAMS.voxelSizeMm),
		overhangAngleDeg: clampNumber(input.overhangAngleDeg, 1, 89, DEFAULT_PRINTABILITY_PARAMS.overhangAngleDeg)
	};
}
//#endregion
//#region src/viewer/printability/voxel.ts
var MAX_CELLS = 45e5;
var MAX_DIM = 180;
var INF = 0x56bc75e2d63100000;
function cellIndexAt(x, y, z, grid) {
	const i = Math.floor((x - grid.origin.x) / grid.voxel);
	const j = Math.floor((y - grid.origin.y) / grid.voxel);
	const k = Math.floor((z - grid.origin.z) / grid.voxel);
	if (i < 0 || j < 0 || k < 0 || i >= grid.nx || j >= grid.ny || k >= grid.nz) return -1;
	return k * grid.nx * grid.ny + j * grid.nx + i;
}
function vertexOffset$1(mesh, triangle, corner) {
	const slot = triangle * 3 + corner;
	const index = mesh.index;
	return (index !== void 0 && index !== null ? index[slot] : slot) * 3;
}
function clampIndex(value, size) {
	return Math.min(size - 1, Math.max(0, value));
}
function resolveGrid(bounds, requested) {
	let voxel = requested;
	let nx = 1;
	let ny = 1;
	let nz = 1;
	for (let guard = 0; guard < 24; guard++) {
		nx = Math.max(1, Math.ceil((bounds.size.x + voxel * 3) / voxel));
		ny = Math.max(1, Math.ceil((bounds.size.y + voxel * 3) / voxel));
		nz = Math.max(1, Math.ceil((bounds.size.z + voxel * 3) / voxel));
		if (nx <= MAX_DIM && ny <= MAX_DIM && nz <= MAX_DIM && nx * ny * nz <= MAX_CELLS) break;
		voxel *= 1.12;
	}
	const origin = {
		x: bounds.center.x - nx * voxel / 2,
		y: bounds.center.y - ny * voxel / 2,
		z: bounds.center.z - nz * voxel / 2
	};
	return {
		nx,
		ny,
		nz,
		voxel,
		origin
	};
}
function resultForEmptyGrid(requested, grid, resolutionLimited, note) {
	return {
		requestedVoxelSizeMm: requested,
		effectiveVoxelSizeMm: grid.voxel,
		grid: [
			grid.nx,
			grid.ny,
			grid.nz
		],
		solidCells: 0,
		minThicknessMm: null,
		position: null,
		resolutionLimited,
		atResolutionFloor: false,
		note
	};
}
/**
* @entry Estimate minimum wall thickness from a surface voxelization, ray-parity solid fill,
* an exact 3D Euclidean distance field and inward normal rays. Returns model-unit millimetres.
*
* The voxel grid is coarsened automatically when the requested size would exceed the cell cap.
* Cancellation belongs to the caller: a web worker is terminated, the pure API is not interruptible.
*/
function estimatePrintabilityThickness(mesh, bounds, requestedVoxelSizeMm, onPhase) {
	const requested = Math.min(Math.max(requestedVoxelSizeMm, .2), 5);
	const grid = resolveGrid(bounds, requested);
	const resolutionLimited = grid.voxel > requested * 1.001;
	const cellCount = grid.nx * grid.ny * grid.nz;
	const occupied = new Uint8Array(cellCount);
	if (triangleCountOf(mesh) === 0) return resultForEmptyGrid(requested, grid, resolutionLimited, "空网格，无法估计壁厚");
	onPhase?.({
		phase: "voxelize",
		ratio: 0,
		label: "体素化表面…"
	});
	rasterizeSurface(mesh, grid, occupied);
	onPhase?.({
		phase: "voxelize",
		ratio: .6,
		label: "填充实体内部…"
	});
	const parityCovered = fillByParity(mesh, grid, occupied);
	onPhase?.({
		phase: "voxelize",
		ratio: 1,
		label: "体素化完成"
	});
	let solidCells = 0;
	for (let cell = 0; cell < cellCount; cell++) if (occupied[cell] !== 0) solidCells++;
	if (solidCells === 0) return resultForEmptyGrid(requested, grid, resolutionLimited, "模型在体素分辨率下没有占用单元，可能过薄或网格未闭合");
	onPhase?.({
		phase: "distance",
		ratio: null,
		label: "计算欧氏距离场…"
	});
	const field = new Float64Array(cellCount);
	for (let cell = 0; cell < cellCount; cell++) field[cell] = occupied[cell] !== 0 ? INF : 0;
	edt3d(field, grid.nx, grid.ny, grid.nz);
	onPhase?.({
		phase: "thickness",
		ratio: null,
		label: "沿法线采样壁厚…"
	});
	const sampled = sampleThicknessRays(mesh, bounds, grid, field, occupied);
	if (sampled === null) return resultForEmptyGrid(requested, grid, resolutionLimited, "未找到可用的法线射线采样，网格可能过薄、朝向不一致或拓扑开放");
	const atResolutionFloor = sampled.minThicknessMm <= grid.voxel * 1.2 + 1e-6;
	const notes = [`体素 ${grid.voxel.toFixed(2)}mm + 欧氏距离场 + 面法线射线局部厚度；量化误差约 ±${grid.voxel.toFixed(2)}mm`, "封闭内腔按空腔处理；仅适合闭合网格，开放壳体的壁厚仅供参考"];
	if (resolutionLimited) notes.push(`为控制耗时，体素已从 ${requested.toFixed(2)}mm 自动放大到 ${grid.voxel.toFixed(2)}mm`);
	if (!parityCovered) notes.push("射线填充跳过（投影单元过多），壁厚基于表面体素估计，精度下降");
	if (atResolutionFloor) notes.push("最薄处已达体素分辨率下限，真实厚度可能更薄");
	return {
		requestedVoxelSizeMm: requested,
		effectiveVoxelSizeMm: grid.voxel,
		grid: [
			grid.nx,
			grid.ny,
			grid.nz
		],
		solidCells,
		minThicknessMm: sampled.minThicknessMm,
		position: sampled.position,
		resolutionLimited,
		atResolutionFloor,
		note: notes.join("；")
	};
}
/** Marks only the solid side of the surface; air-side cells must stay empty. */
function rasterizeSurface(mesh, grid, occupied) {
	const { nx, ny, nz, voxel, origin } = grid;
	const p = mesh.positions;
	const threshold = voxel * .87;
	const insideTolerance = voxel * .05;
	for (let t = 0; t < triangleCountOf(mesh); t++) {
		const a = vertexOffset$1(mesh, t, 0);
		const b = vertexOffset$1(mesh, t, 1);
		const c = vertexOffset$1(mesh, t, 2);
		const ax = p[a];
		const ay = p[a + 1];
		const az = p[a + 2];
		const bx = p[b];
		const by = p[b + 1];
		const bz = p[b + 2];
		const cx = p[c];
		const cy = p[c + 1];
		const cz = p[c + 2];
		const abx = bx - ax;
		const aby = by - ay;
		const abz = bz - az;
		const acx = cx - ax;
		const acy = cy - ay;
		const acz = cz - az;
		let nx3 = aby * acz - abz * acy;
		let ny3 = abz * acx - abx * acz;
		let nz3 = abx * acy - aby * acx;
		const length = Math.hypot(nx3, ny3, nz3);
		if (length < 1e-12) continue;
		nx3 /= length;
		ny3 /= length;
		nz3 /= length;
		const i0 = clampIndex(Math.floor((Math.min(ax, bx, cx) - threshold - origin.x) / voxel), nx);
		const i1 = clampIndex(Math.ceil((Math.max(ax, bx, cx) + threshold - origin.x) / voxel), nx);
		const j0 = clampIndex(Math.floor((Math.min(ay, by, cy) - threshold - origin.y) / voxel), ny);
		const j1 = clampIndex(Math.ceil((Math.max(ay, by, cy) + threshold - origin.y) / voxel), ny);
		const k0 = clampIndex(Math.floor((Math.min(az, bz, cz) - threshold - origin.z) / voxel), nz);
		const k1 = clampIndex(Math.ceil((Math.max(az, bz, cz) + threshold - origin.z) / voxel), nz);
		for (let k = k0; k <= k1; k++) {
			const pz = origin.z + (k + .5) * voxel;
			for (let j = j0; j <= j1; j++) {
				const py = origin.y + (j + .5) * voxel;
				let index = k * nx * ny + j * nx + i0;
				for (let i = i0; i <= i1; i++, index++) {
					const px = origin.x + (i + .5) * voxel;
					if ((px - ax) * nx3 + (py - ay) * ny3 + (pz - az) * nz3 > insideTolerance) continue;
					if (pointDistanceSq(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) <= threshold * threshold) occupied[index] = 1;
				}
			}
		}
	}
}
/** Fills the solid interior with ray parity along +X, row by row. */
function fillByParity(mesh, grid, occupied) {
	const { ny, nz, voxel, origin } = grid;
	const p = mesh.positions;
	const rows = new Array(ny * nz);
	const projectedLimit = 12e6;
	let projectedCells = 0;
	for (let t = 0; t < triangleCountOf(mesh); t++) {
		const a = vertexOffset$1(mesh, t, 0);
		const b = vertexOffset$1(mesh, t, 1);
		const c = vertexOffset$1(mesh, t, 2);
		const j0 = clampIndex(Math.floor((Math.min(p[a + 1], p[b + 1], p[c + 1]) - origin.y) / voxel), ny);
		const j1 = clampIndex(Math.ceil((Math.max(p[a + 1], p[b + 1], p[c + 1]) - origin.y) / voxel), ny);
		const k0 = clampIndex(Math.floor((Math.min(p[a + 2], p[b + 2], p[c + 2]) - origin.z) / voxel), nz);
		const k1 = clampIndex(Math.ceil((Math.max(p[a + 2], p[b + 2], p[c + 2]) - origin.z) / voxel), nz);
		projectedCells += (j1 - j0 + 1) * (k1 - k0 + 1);
		if (projectedCells > projectedLimit) return false;
		for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) {
			const rowIndex = k * ny + j;
			const row = rows[rowIndex] ?? [];
			row.push(t);
			rows[rowIndex] = row;
		}
	}
	const crossings = [];
	for (let k = 0; k < nz; k++) {
		const z = origin.z + (k + .5) * voxel;
		for (let j = 0; j < ny; j++) {
			const row = rows[k * ny + j];
			if (row === void 0) continue;
			const y = origin.y + (j + .5) * voxel;
			crossings.length = 0;
			collectRowCrossings(mesh, row, y, z, crossings);
			fillRowSpan(grid, occupied, k, j, crossings);
		}
	}
	return true;
}
function collectRowCrossings(mesh, row, y, z, out) {
	const p = mesh.positions;
	for (const t of row) {
		const a = vertexOffset$1(mesh, t, 0);
		const b = vertexOffset$1(mesh, t, 1);
		const c = vertexOffset$1(mesh, t, 2);
		const x1 = p[a];
		const y1 = p[a + 1];
		const z1 = p[a + 2];
		const x2 = p[b];
		const y2 = p[b + 1];
		const z2 = p[b + 2];
		const x3 = p[c];
		const y3 = p[c + 1];
		const z3 = p[c + 2];
		const denom = (z2 - z3) * (y1 - y3) + (y3 - y2) * (z1 - z3);
		if (Math.abs(denom) < 1e-12) continue;
		const wa = ((z2 - z3) * (y - y3) + (y3 - y2) * (z - z3)) / denom;
		const wb = ((z3 - z1) * (y - y3) + (y1 - y3) * (z - z3)) / denom;
		const wc = 1 - wa - wb;
		if (wa < -1e-9 || wb < -1e-9 || wc < -1e-9) continue;
		out.push(wa * x1 + wb * x2 + wc * x3);
	}
	out.sort((m, n) => m - n);
	let write = 0;
	for (let read = 0; read < out.length; read++) if (write === 0 || Math.abs(out[read] - out[write - 1]) > 1e-7) out[write++] = out[read];
	out.length = write;
}
function fillRowSpan(grid, occupied, k, j, crossings) {
	const strideZ = grid.nx * grid.ny;
	for (let pair = 0; pair + 1 < crossings.length; pair += 2) {
		const i0 = Math.max(0, Math.floor((crossings[pair] - grid.origin.x) / grid.voxel) + 1);
		const i1 = Math.min(grid.nx - 1, Math.ceil((crossings[pair + 1] - grid.origin.x) / grid.voxel) - 1);
		if (i1 < i0) continue;
		let index = k * strideZ + j * grid.nx + i0;
		for (let i = i0; i <= i1; i++, index++) occupied[index] = 1;
	}
}
/** Samples inward face normals with the distance field as a thin-region guard. */
function sampleThicknessRays(mesh, bounds, grid, field, occupied) {
	const triangleCount = triangleCountOf(mesh);
	const maxExtent = Math.max(bounds.size.x, bounds.size.y, bounds.size.z, grid.voxel);
	const step = grid.voxel * .5;
	const maxSteps = Math.min(700, Math.ceil(maxExtent * 1.5 / step) + 4);
	const sampleStride = Math.max(1, Math.ceil(triangleCount / 5e4));
	let minThicknessMm = Infinity;
	let position = null;
	for (let t = 0; t < triangleCount; t += sampleStride) {
		const ray = inwardRay(mesh, t);
		if (ray === null) continue;
		const start = findSolidStart(ray, grid, occupied);
		if (start === null) continue;
		const exit = marchToExit(ray, start.offset, start.index, grid, occupied, field, step, maxSteps);
		if (exit === null) continue;
		const thickness = thicknessFromRay(start.offset, exit.distance, exit.maxDistanceSquared, grid.voxel);
		if (thickness < minThicknessMm) {
			minThicknessMm = thickness;
			position = {
				x: ray.x + ray.dx * (thickness / 2),
				y: ray.y + ray.dy * (thickness / 2),
				z: ray.z + ray.dz * (thickness / 2)
			};
		}
	}
	return Number.isFinite(minThicknessMm) && position !== null ? {
		minThicknessMm,
		position
	} : null;
}
function inwardRay(mesh, triangle) {
	const p = mesh.positions;
	const a = vertexOffset$1(mesh, triangle, 0);
	const b = vertexOffset$1(mesh, triangle, 1);
	const c = vertexOffset$1(mesh, triangle, 2);
	const abx = p[b] - p[a];
	const aby = p[b + 1] - p[a + 1];
	const abz = p[b + 2] - p[a + 2];
	const acx = p[c] - p[a];
	const acy = p[c + 1] - p[a + 1];
	const acz = p[c + 2] - p[a + 2];
	let nx = aby * acz - abz * acy;
	let ny = abz * acx - abx * acz;
	let nz = abx * acy - aby * acx;
	const length = Math.hypot(nx, ny, nz);
	if (length < 1e-12) return null;
	nx /= length;
	ny /= length;
	nz /= length;
	return {
		x: (p[a] + p[b] + p[c]) / 3,
		y: (p[a + 1] + p[b + 1] + p[c + 1]) / 3,
		z: (p[a + 2] + p[b + 2] + p[c + 2]) / 3,
		dx: -nx,
		dy: -ny,
		dz: -nz
	};
}
function findSolidStart(ray, grid, occupied) {
	for (const offset of [
		.5 * grid.voxel,
		grid.voxel,
		1.5 * grid.voxel,
		2 * grid.voxel
	]) {
		const index = cellIndexAt(ray.x + ray.dx * offset, ray.y + ray.dy * offset, ray.z + ray.dz * offset, grid);
		if (index >= 0 && occupied[index] !== 0) return {
			offset,
			index
		};
	}
	return null;
}
function marchToExit(ray, startOffset, startIndex, grid, occupied, field, step, maxSteps) {
	let traveled = 0;
	let maxDistanceSquared = field[startIndex];
	for (let s = 0; s < maxSteps; s++) {
		traveled += step;
		const offset = startOffset + traveled;
		const index = cellIndexAt(ray.x + ray.dx * offset, ray.y + ray.dy * offset, ray.z + ray.dz * offset, grid);
		if (index < 0 || occupied[index] === 0) return {
			distance: traveled,
			maxDistanceSquared
		};
		maxDistanceSquared = Math.max(maxDistanceSquared, field[index]);
	}
	return null;
}
function thicknessFromRay(startOffset, traveled, maxDistanceSquared, voxel) {
	const rayThickness = Math.max(voxel * .5, startOffset + traveled - voxel * .25);
	const fieldThickness = Math.max(voxel * .5, 2 * Math.sqrt(maxDistanceSquared) * voxel);
	return rayThickness <= voxel * 3 ? Math.min(rayThickness, fieldThickness) : rayThickness;
}
function edt3d(field, nx, ny, nz) {
	const maxN = Math.max(nx, ny, nz);
	const source = new Float64Array(maxN);
	const result = new Float64Array(maxN);
	const parabola = new Int32Array(maxN);
	const boundary = new Float64Array(maxN + 1);
	const strideZ = nx * ny;
	for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
		const base = z * strideZ + y * nx;
		for (let x = 0; x < nx; x++) source[x] = field[base + x];
		edt1d(source, nx, result, parabola, boundary);
		for (let x = 0; x < nx; x++) field[base + x] = result[x];
	}
	for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
		const base = z * strideZ + x;
		for (let y = 0; y < ny; y++) source[y] = field[base + y * nx];
		edt1d(source, ny, result, parabola, boundary);
		for (let y = 0; y < ny; y++) field[base + y * nx] = result[y];
	}
	for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
		const base = y * nx + x;
		for (let z = 0; z < nz; z++) source[z] = field[base + z * strideZ];
		edt1d(source, nz, result, parabola, boundary);
		for (let z = 0; z < nz; z++) field[base + z * strideZ] = result[z];
	}
}
/** Felzenszwalb & Huttenlocher 1D squared distance transform. */
function edt1d(f, n, d, v, z) {
	if (n <= 0) return;
	let k = 0;
	v[0] = 0;
	z[0] = -0x56bc75e2d63100000;
	z[1] = INF;
	for (let q = 1; q < n; q++) {
		let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
		while (s <= z[k]) {
			k--;
			s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
		}
		k++;
		v[k] = q;
		z[k] = s;
		z[k + 1] = INF;
	}
	k = 0;
	for (let q = 0; q < n; q++) {
		while (z[k + 1] < q) k++;
		const delta = q - v[k];
		d[q] = delta * delta + f[v[k]];
	}
}
function pointDistanceSq(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
	const abx = bx - ax;
	const aby = by - ay;
	const abz = bz - az;
	const acx = cx - ax;
	const acy = cy - ay;
	const acz = cz - az;
	const apx = px - ax;
	const apy = py - ay;
	const apz = pz - az;
	const d1 = abx * apx + aby * apy + abz * apz;
	const d2 = acx * apx + acy * apy + acz * apz;
	if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;
	const bpx = px - bx;
	const bpy = py - by;
	const bpz = pz - bz;
	const d3 = abx * bpx + aby * bpy + abz * bpz;
	const d4 = acx * bpx + acy * bpy + acz * bpz;
	if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;
	const vc = d1 * d4 - d3 * d2;
	if (vc <= 0 && d1 >= 0 && d3 <= 0) {
		const w = d1 / (d1 - d3);
		return (px - (ax + w * abx)) ** 2 + (py - (ay + w * aby)) ** 2 + (pz - (az + w * abz)) ** 2;
	}
	const cpx = px - cx;
	const cpy = py - cy;
	const cpz = pz - cz;
	const d5 = abx * cpx + aby * cpy + abz * cpz;
	const d6 = acx * cpx + acy * cpy + acz * cpz;
	if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;
	const vb = d5 * d2 - d1 * d6;
	if (vb <= 0 && d2 >= 0 && d6 <= 0) {
		const w = d2 / (d2 - d6);
		return (px - (ax + w * acx)) ** 2 + (py - (ay + w * acy)) ** 2 + (pz - (az + w * acz)) ** 2;
	}
	const va = d3 * d6 - d5 * d4;
	if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
		const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
		return (px - (bx + w * (cx - bx))) ** 2 + (py - (by + w * (cy - by))) ** 2 + (pz - (bz + w * (cz - bz))) ** 2;
	}
	const denom = 1 / (va + vb + vc);
	const w1 = vb * denom;
	const w2 = vc * denom;
	return (px - (ax + abx * w1 + acx * w2)) ** 2 + (py - (ay + aby * w1 + acy * w2)) ** 2 + (pz - (az + abz * w1 + acz * w2)) ** 2;
}
//#endregion
//#region src/viewer/printability/orientation.ts
var ORIENTATION_DIRECTIONS = [
	{
		id: "up",
		label: "+Z（默认）",
		up: {
			x: 0,
			y: 0,
			z: 1
		},
		axis: "z"
	},
	{
		id: "down",
		label: "−Z（翻转）",
		up: {
			x: 0,
			y: 0,
			z: -1
		},
		axis: "z"
	},
	{
		id: "x+",
		label: "+X",
		up: {
			x: 1,
			y: 0,
			z: 0
		},
		axis: "x"
	},
	{
		id: "x-",
		label: "−X",
		up: {
			x: -1,
			y: 0,
			z: 0
		},
		axis: "x"
	},
	{
		id: "y+",
		label: "+Y",
		up: {
			x: 0,
			y: 1,
			z: 0
		},
		axis: "y"
	},
	{
		id: "y-",
		label: "−Y",
		up: {
			x: 0,
			y: -1,
			z: 0
		},
		axis: "y"
	}
];
function vertexOffset(mesh, triangle, corner) {
	const slot = triangle * 3 + corner;
	const index = mesh.index;
	return (index !== void 0 && index !== null ? index[slot] : slot) * 3;
}
function projectedMinimum(up, bounds) {
	const xs = [bounds.min.x, bounds.max.x];
	const ys = [bounds.min.y, bounds.max.y];
	const zs = [bounds.min.z, bounds.max.z];
	let minimum = Infinity;
	for (const x of xs) for (const y of ys) for (const z of zs) minimum = Math.min(minimum, x * up.x + y * up.y + z * up.z);
	return minimum;
}
/** @entry Area below the overhang threshold for one print direction, split into bed contact. */
function overhangForDirection(mesh, geometry, up, thresholdDeg) {
	const positions = mesh.positions;
	const threshold = Math.cos(thresholdDeg * Math.PI / 180);
	const floor = projectedMinimum(up, geometry.bounds) + .05;
	let overhangAreaMm2 = 0;
	let bedContactAreaMm2 = 0;
	for (let t = 0; t < geometry.triangleCount; t++) {
		if (geometry.normals[t * 3] * up.x + geometry.normals[t * 3 + 1] * up.y + geometry.normals[t * 3 + 2] * up.z >= -threshold) continue;
		const a = vertexOffset(mesh, t, 0);
		const b = vertexOffset(mesh, t, 1);
		const c = vertexOffset(mesh, t, 2);
		const h0 = positions[a] * up.x + positions[a + 1] * up.y + positions[a + 2] * up.z;
		const h1 = positions[b] * up.x + positions[b + 1] * up.y + positions[b + 2] * up.z;
		const h2 = positions[c] * up.x + positions[c + 1] * up.y + positions[c + 2] * up.z;
		if (Math.min(h0, h1, h2) <= floor) bedContactAreaMm2 += geometry.areas[t];
		else overhangAreaMm2 += geometry.areas[t];
	}
	return {
		overhangAreaMm2,
		bedContactAreaMm2
	};
}
function footprint(size, axis) {
	if (axis === "x") return [size.y, size.z];
	if (axis === "y") return [size.x, size.z];
	return [size.x, size.y];
}
function fitsPrinter(footprintMm, heightMm) {
	const build = DEFAULT_PRINTER.buildVolumeMm;
	return heightMm <= build.z + 1e-6 && footprintMm[0] <= build.x + 1e-6 && footprintMm[1] <= build.y + 1e-6;
}
/** @entry Score all six axis-aligned print directions. Lower score means less support. */
function analyzeOrientations(mesh, geometry, params) {
	const size = geometry.bounds.size;
	const maxDimension = Math.max(size.x, size.y, size.z, 1e-9);
	const options = ORIENTATION_DIRECTIONS.map((direction) => {
		const overhang = overhangForDirection(mesh, geometry, direction.up, params.overhangAngleDeg);
		const overhangRatio = geometry.surfaceArea > 0 ? overhang.overhangAreaMm2 / geometry.surfaceArea : 0;
		const heightMm = size[direction.axis];
		const footprintMm = footprint(size, direction.axis);
		return {
			id: direction.id,
			label: direction.label,
			up: direction.up,
			overhangAreaMm2: overhang.overhangAreaMm2,
			overhangRatio,
			heightMm,
			footprintMm,
			fitsBuildVolume: fitsPrinter(footprintMm, heightMm),
			score: overhangRatio * 85 + heightMm / maxDimension * 15,
			recommended: false
		};
	});
	let bestIndex = 0;
	for (let i = 1; i < options.length; i++) if (options[i].score < options[bestIndex].score - 1e-9) bestIndex = i;
	const ranked = options.map((option, index) => index === bestIndex ? {
		...option,
		recommended: true
	} : option);
	const best = ranked[bestIndex];
	return {
		recommended: best.id,
		recommendationLabel: best.label,
		options: ranked,
		caveat: "仅比较 6 个轴对齐摆放；未模拟支撑接触、桥接和实际切片路径。评分 = 悬垂占比×85 + 相对高度×15，越低越好。"
	};
}
//#endregion
//#region src/viewer/printability/estimates.ts
var ESTIMATE_CAVEAT = "打印时间为粗估：材料体积 ÷ 有效流量 + 层数开销，未计支撑、加减速、回抽与路径优化，仅供量级参考。";
/** @entry Estimate filament weight and print time from volume, shell area and layer count. */
function estimatePrint(surfaceAreaMm2, volumeMm3, heightMm, params) {
	const material = PRINTABILITY_MATERIALS[params.material];
	const shellThicknessMm = Math.min(2, Math.max(params.nozzleMm * 2.5, params.layerHeightMm * 4, .8));
	const shellVolumeMm3 = Math.min(volumeMm3, surfaceAreaMm2 * shellThicknessMm);
	const materialVolumeMm3 = shellVolumeMm3 + Math.max(0, volumeMm3 - shellVolumeMm3) * params.infill;
	const layerCount = Math.max(1, Math.ceil(heightMm / params.layerHeightMm));
	const effectiveFlowMm3PerS = 11 * (params.layerHeightMm / .2) * (params.nozzleMm / .4);
	const printTimeMinutes = materialVolumeMm3 / effectiveFlowMm3PerS / 60 + layerCount * .03 + 1;
	return {
		material: params.material,
		densityGPerCm3: material.densityGPerCm3,
		infill: params.infill,
		shellThicknessMm,
		materialVolumeMm3,
		weightGrams: materialVolumeMm3 / 1e3 * material.densityGPerCm3,
		printTimeMinutes,
		layerCount,
		effectiveFlowMm3PerS,
		note: ESTIMATE_CAVEAT
	};
}
//#endregion
//#region src/viewer/printability/issues.ts
function formatVec(value) {
	return value === null ? "—" : `${value.x.toFixed(1)}, ${value.y.toFixed(1)}, ${value.z.toFixed(1)}`;
}
function overhangIssue(ratioPercent) {
	if (ratioPercent > 20) return {
		code: "overhang",
		severity: "red",
		title: "悬垂面积过大",
		detail: `当前 +Z 朝向中 ${ratioPercent.toFixed(1)}% 的表面积需要支撑。可旋转到推荐方向或调整支撑。`,
		value: ratioPercent,
		threshold: 20,
		unit: "%"
	};
	if (ratioPercent > 8) return {
		code: "overhang",
		severity: "yellow",
		title: "存在明显悬垂",
		detail: `当前 +Z 朝向中 ${ratioPercent.toFixed(1)}% 的表面积需要支撑，建议检查推荐摆放方向。`,
		value: ratioPercent,
		threshold: 8,
		unit: "%"
	};
	return null;
}
function wallIssue(thickness, params) {
	const value = thickness.minThicknessMm;
	if (value === null) return null;
	const redThreshold = params.nozzleMm * 4;
	const yellowThreshold = params.nozzleMm * 6;
	if (value < redThreshold - 1e-9) return {
		code: "wall-thickness",
		severity: "red",
		title: "最小壁厚低于 4 倍喷嘴直径",
		detail: `最薄处约 ${value.toFixed(2)}mm（< ${redThreshold.toFixed(2)}mm），位置 (${formatVec(thickness.position)})；少于 4 条挤出线，强度与成形稳定性都偏弱。`,
		value,
		threshold: redThreshold,
		unit: "mm"
	};
	if (value < yellowThreshold - 1e-9) return {
		code: "wall-thickness",
		severity: "yellow",
		title: "薄壁警告",
		detail: `最薄处约 ${value.toFixed(2)}mm（< ${yellowThreshold.toFixed(2)}mm），位置 (${formatVec(thickness.position)})。建议增加壁厚或缩小喷嘴。`,
		value,
		threshold: yellowThreshold,
		unit: "mm"
	};
	return null;
}
/** @entry Turn measured values into graded, user-facing printability issues. */
function buildIssues(input) {
	if (input.mesh.positions.length === 0 || input.volumeMm3 <= 1e-9) return [{
		code: "empty",
		severity: "red",
		title: "模型为空或体积为零",
		detail: "没有可分析的三角面，或网格朝向不一致导致体积相互抵消。"
	}];
	const issues = [];
	const { health, thickness, surfaceAreaMm2, params } = input;
	if (health.boundaryEdges > 0 || health.nonManifoldEdges > 0) issues.push({
		code: "mesh-topology",
		severity: "red",
		title: "网格非封闭 / 非流形",
		detail: `边界边 ${health.boundaryEdges} 条，非流形边 ${health.nonManifoldEdges} 条。切片器可能修复，但体积、壁厚和悬垂结果会失真。`,
		value: health.boundaryEdges + health.nonManifoldEdges,
		threshold: 0,
		unit: "edges"
	});
	const overhang = overhangIssue(input.overhangAreaMm2 / Math.max(1e-9, surfaceAreaMm2) * 100);
	if (overhang !== null) issues.push(overhang);
	const wall = wallIssue(thickness, params);
	if (wall !== null) issues.push(wall);
	const featureThreshold = Math.max(1.2, params.nozzleMm * 3);
	if (input.minFeatureMm < featureThreshold - 1e-9) issues.push({
		code: "thin-feature",
		severity: "yellow",
		title: "整体尺寸接近最小特征",
		detail: `包围盒最薄维度仅 ${input.minFeatureMm.toFixed(2)}mm，细杆/尖角在切片后可能消失。`,
		value: input.minFeatureMm,
		threshold: featureThreshold,
		unit: "mm"
	});
	if (!input.options.some((option) => option.fitsBuildVolume)) issues.push({
		code: "build-volume",
		severity: "red",
		title: "超出打印机构建体积",
		detail: `所有 6 个轴对齐方向都超过 ${DEFAULT_PRINTER.name} 的 ${DEFAULT_PRINTER.buildVolumeMm.x}×${DEFAULT_PRINTER.buildVolumeMm.y}×${DEFAULT_PRINTER.buildVolumeMm.z}mm。`
	});
	else if (!input.recommended.fitsBuildVolume) issues.push({
		code: "build-volume",
		severity: "yellow",
		title: "推荐方向放不下",
		detail: "推荐方向超出构建体积，但存在其它可放下的方向，请参考摆放对比表。"
	});
	return issues;
}
function gradeOf(issues) {
	if (issues.some((issue) => issue.severity === "red")) return "red";
	if (issues.some((issue) => issue.severity === "yellow")) return "yellow";
	return "green";
}
//#endregion
//#region src/viewer/printability/analyze.ts
var DEFAULT_SOURCE = {
	name: "model",
	format: "unknown",
	objectCount: 1,
	mmPerUnit: null
};
/** Validate the mesh at the public boundary; analysis code can then trust the arrays. */
function validateMesh(input) {
	if (!(input.positions instanceof Float32Array) || input.positions.length % 3 !== 0) throw new TypeError("printability mesh positions must be an XYZ Float32Array");
	const index = input.index ?? null;
	if (index === null) return {
		positions: input.positions,
		index: null
	};
	if (!(index instanceof Uint32Array) || index.length % 3 !== 0) throw new TypeError("printability mesh index must be a triangle Uint32Array");
	const vertexCount = input.positions.length / 3;
	for (let i = 0; i < index.length; i++) if (index[i] >= vertexCount) throw new RangeError(`printability mesh index ${index[i]} is out of range`);
	return {
		positions: input.positions,
		index
	};
}
function minFeatureThreshold(nozzleMm) {
	return Math.max(1.2, nozzleMm * 3);
}
function sortedMinimum(size) {
	return [
		size.x,
		size.y,
		size.z
	].sort((a, b) => a - b)[0] ?? 0;
}
function buildSuggestions(report, recommended, defaultOption, issues) {
	const suggestions = [];
	if (recommended.id !== "up" && recommended.score + 1e-9 < defaultOption.score) suggestions.push(`按推荐方向 ${recommended.label} 摆放：悬垂占比 ${(recommended.overhangRatio * 100).toFixed(1)}%，高度 ${recommended.heightMm.toFixed(1)}mm，综合评分 ${recommended.score.toFixed(1)}（默认 +Z 为 ${defaultOption.score.toFixed(1)}）。`);
	if (report.thickness.atResolutionFloor) {
		const finer = Math.max(.2, report.thickness.effectiveVoxelSizeMm / 2);
		suggestions.push(`当前体素已接近最薄壁厚，建议把体素调到 ≤${finer.toFixed(2)}mm 复测。`);
	}
	if (report.source.format === "3mf" && report.source.objectCount > 1) suggestions.push(`3MF 含 ${report.source.objectCount} 个对象，当前按合并后的整体网格分析；多对象单独摆放/支撑判断未拆分。`);
	if (issues.some((issue) => issue.code === "mesh-topology")) suggestions.push("先在切片器里做一次网格修复，再复测壁厚与悬垂，开放边会让这两项偏乐观。");
	if (report.units.mmPerUnit === null) suggestions.push("源文件没有声明单位，本报告把文件坐标按毫米处理；若实际不是毫米，请先在场景设置里指定源单位。");
	return suggestions;
}
/**
* @entry Analyze a merged mesh for FDM printability. Pure and synchronous: the web app runs it
* in a worker and cancels by terminating that worker; library callers own the call and buffers.
*/
function analyzePrintability(input, options = {}) {
	const mesh = validateMesh(input.mesh);
	const triangleCount = triangleCountOf(mesh);
	if (triangleCount === 0) throw new RangeError("printability mesh has no triangles");
	const params = normalizePrintabilityParams(input.params);
	const source = {
		name: input.source?.name ?? DEFAULT_SOURCE.name,
		format: input.source?.format ?? DEFAULT_SOURCE.format,
		objectCount: Math.max(1, Math.floor(input.source?.objectCount ?? DEFAULT_SOURCE.objectCount)),
		mmPerUnit: input.source?.mmPerUnit ?? null
	};
	options.onProgress?.({
		phase: "geometry",
		ratio: null,
		label: "计算体积、表面积与悬垂…"
	});
	const geometry = computeTriangleGeometry(mesh);
	const health = checkMeshHealth(mesh, geometry.degenerateTriangles);
	const currentOverhang = overhangForDirection(mesh, geometry, ORIENTATION_DIRECTIONS[0].up, params.overhangAngleDeg);
	const orientation = analyzeOrientations(mesh, geometry, params);
	const thickness = estimatePrintabilityThickness(mesh, geometry.bounds, params.voxelSizeMm, (phase) => options.onProgress?.({
		phase: phase.phase,
		ratio: phase.ratio,
		label: phase.label
	}));
	const volumeMm3 = Math.abs(geometry.signedVolume);
	const surfaceAreaMm2 = geometry.surfaceArea;
	const minFeatureMm = sortedMinimum(geometry.bounds.size);
	const estimate = estimatePrint(surfaceAreaMm2, volumeMm3, geometry.bounds.size.z, params);
	const recommended = orientation.options.find((option) => option.recommended) ?? orientation.options[0];
	const issues = buildIssues({
		mesh,
		health,
		thickness,
		overhangAreaMm2: currentOverhang.overhangAreaMm2,
		surfaceAreaMm2,
		volumeMm3,
		minFeatureMm,
		options: orientation.options,
		recommended,
		params
	});
	const base = {
		tool: "mz-3d-viewer-printability",
		version: PRINTABILITY_VERSION,
		generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		source: {
			...source,
			triangleCount
		},
		params,
		printer: DEFAULT_PRINTER,
		bounds: geometry.bounds,
		volumeMm3,
		surfaceAreaMm2,
		overhang: {
			thresholdDeg: params.overhangAngleDeg,
			overhangAreaMm2: currentOverhang.overhangAreaMm2,
			overhangRatio: surfaceAreaMm2 > 0 ? currentOverhang.overhangAreaMm2 / surfaceAreaMm2 : 0,
			bedContactAreaMm2: currentOverhang.bedContactAreaMm2
		},
		thickness,
		minFeature: {
			minDimensionMm: minFeatureMm,
			thresholdMm: minFeatureThreshold(params.nozzleMm),
			tooThin: minFeatureMm < minFeatureThreshold(params.nozzleMm) - 1e-9
		},
		meshHealth: health,
		estimate,
		orientation,
		units: {
			mmPerUnit: source.mmPerUnit,
			note: source.mmPerUnit === null ? "源文件未声明单位，按毫米分析" : "几何已换算为毫米"
		}
	};
	return {
		...base,
		issues,
		suggestions: buildSuggestions(base, recommended, orientation.options[0], issues),
		grade: gradeOf(issues)
	};
}
//#endregion
export { ACCEPTED_EXTENSIONS, AnimatedDepthBounds, CAD_QUALITY_PRESETS, DEFAULT_PRINTABILITY_PARAMS, PRINTABILITY_MATERIALS, DEFAULT_PRINTER as PRINTABILITY_PRINTER, ViewDepthBounds, WebGPUUnavailableError, analyzePrintability, configureCadAssets, createModelViewer, detectFormat, parseFiles, parseModel, probePressure, readSurfaceData };

//# sourceMappingURL=index.js.map