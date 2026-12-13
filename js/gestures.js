import { startMotion } from './motion.js';
import { delivery } from './delivery.js';
import { particleSystem } from './particle.js';
import { CONFIG, STATE } from './config.js';
import { aimPhoto, clearAim } from './selection.js';
import { setStatus, setDebug } from './ui.js';

const WASM_PATH = new URL('../vendor/vision/wasm', import.meta.url).href;
const MODEL_PATH = new URL('../vendor/vision/hand_landmarker.task', import.meta.url).href;
const MODE_LABEL = { TREE: '握拳 · 聚成树', SCATTER: '张开 · 星云', FOCUS: '捏合 · 看照片' };

let generation = 0;
let stopMotion;
let model;
let stream;
let video;
let lastVideoTime = -1;
let lastInference = -Infinity;
let lastSeen = -Infinity;
let pendingMode = '';
let pendingSince = 0;
let pendingFrames = 0;
let allowSwitchAt = 0;
let lastSwitch = -Infinity;
let trackedBefore = false;
let swipe;
let swipeLock = 0;
function inFrame(point) {
    return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}

function cancelCandidate() {
    pendingMode = '';
    pendingFrames = 0;
}

function pauseTracking(message) {
    swipe = null;
    clearAim();
    cancelCandidate();
    STATE.hand.detected = false;
    STATE.hand.paused = trackedBefore;
    setStatus(message);
    setDebug('—');
}
let consecutiveErrors = 0;

export async function initGestures(onEnded) {
    const current = ++generation;
    video = document.getElementById('webcam');
    if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('请用系统浏览器打开礼物，或通过 HTTPS 访问网页。');
        return false;
    }

    try {
        setStatus('请在浏览器中允许摄像头');
        delivery?.prepareHands(true);
        const acquired = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
            audio: false,
        });
        if (current !== generation) {
            acquired.getTracks().forEach((track) => track.stop());
            return null;
        }

        stream = acquired;
        stream.getVideoTracks()[0].addEventListener('ended', () => {
            if (current !== generation) return;
            stopGestures();
            onEnded();
            setStatus('摄像头已断开，可以重新开启');
        }, { once: true });
        video.srcObject = stream;
        await video.play();
        if (current !== generation) return null;

        document.getElementById('webcam-wrapper').hidden = false;
        if(delivery){
            stopMotion=startMotion(video,
                ()=>current===generation && !document.hidden && !STATE.story && STATE.mode!=='FOCUS' &&
                    !STATE.userControllingCamera && !document.querySelector('dialog[open]'),
                delta=>{STATE.rotation.y+=delta*CONFIG.gestures.rotationGain;});
            video.dataset.motion='ready';
        }
        setStatus('正在加载本地手势模型');
        const detector = await createAsyncDetector(percent=>{
            if(current===generation)setStatus('左右挥手旋转 · '+(percent===100?'正在启用捏合':'手势加载 '+percent+'%'));
        });
        if (current !== generation) {
            detector.close();
            return null;
        }
        stopMotion?.();
        stopMotion=null;
        delete video.dataset.motion;
        model = detector;
        setStatus('摄像头已开启，伸手试试');
        requestAnimationFrame(() => predictWebcam(current));
        return true;
    } catch (error) {
        if (current !== generation) return null;
        const message = stream ? '手势未能启动。请用新版 Chrome 或 Edge 重新打开礼物。' :
            error.name==='NotAllowedError' ? '请在浏览器的网站权限中允许使用摄像头，然后重试。' :
            error.name==='NotFoundError' ? '没有找到摄像头，请连接设备后重试。' :
            error.name==='NotReadableError' ? '摄像头可能正被占用，请关闭其他使用摄像头的应用。' :
            '无法使用摄像头，请检查浏览器权限和设备。';
        console.warn('[tree] 摄像头或手势模型不可用', error);
        stopGestures();
        setStatus(message);
        return false;
    }
}

async function createDetector() {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
    const options = { runningMode: 'VIDEO', numHands: 2 };
    try {
        return await HandLandmarker.createFromOptions(vision, {
            ...options, baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
        });
    } catch {
        return HandLandmarker.createFromOptions(vision, {
            ...options, baseOptions: { modelAssetPath: MODEL_PATH },
        });
    }
}

// One frame in flight. The render loop never waits for the hand detector.
async function createAsyncDetector(progress) {
    const urls = [];
    let worker;
    function makeURL(data, type) {
        const url = URL.createObjectURL(new Blob([data], {type}));
        urls.push(url);
        return url;
    }
    function release() {
        worker?.terminate();
        urls.forEach(url => URL.revokeObjectURL(url));
    }
    try {
        const embedded = document.getElementById('vision-module');
        let assets = {}, library = '';
        if (delivery && globalThis.DecompressionStream && globalThis.crypto?.subtle) {
            const ready = await delivery.hands(progress);
            assets = ready.assets;
            library = ready.script;
        } else if (embedded) {
            const { FilesetResolver } = await import('@mediapipe/tasks-vision');
            const variant = await FilesetResolver.isSimdSupported() ? 'simd' : 'scalar';
            assets.loader = await getEmbeddedBytes(variant + '-loader');
            assets.binary = await getEmbeddedBytes(variant + '-wasm');
            assets.baseOptions = {modelAssetBuffer: await getEmbeddedBytes('hand-model')};
        } else {
            assets.library = new URL('./vendor/vision/vision_bundle.mjs', location.href).href;
            assets.wasm = new URL('./vendor/vision/wasm', location.href).href;
            assets.baseOptions = {modelAssetPath: new URL('./vendor/vision/hand_landmarker.task', location.href).href};
        }
        const script = new Blob([embedded ? await getEmbeddedBytes('vision-module') : library, '\n;(', handWorker.toString(), ')()']);
        worker = new Worker(makeURL(script, 'text/javascript'));
        let rejectPending;
        function request(data, transfer = []) {
            return new Promise((resolve, reject) => {
                rejectPending = reject;
                worker.onmessage = ({data}) => data.error ? reject(new Error(data.error)) : resolve(data);
                worker.onerror = reject;
                worker.postMessage(data, transfer);
            });
        }
        await request(assets);
        return {
            async detectForVideo(video, time) {
                const frame = await createImageBitmap(video);
                return request({frame, time}, [frame]);
            },
            close() {
                rejectPending?.(new Error('Camera stopped'));
                release();
            },
        };
    } catch (error) {
        release();
        console.warn('手势识别切换至兼容模式', error);
        return createDetector();
    }
}

function handWorker() {
    let detector;
    self.onmessage = async ({data}) => {
        try {
            if (data.frame) {
                const {landmarks} = detector.detectForVideo(data.frame, data.time);
                self.postMessage({landmarks});
            } else {
                const {FilesetResolver, HandLandmarker} = self.TreeVision || await import(data.library);
                const vision = data.loader ? {
                    wasmLoaderPath: URL.createObjectURL(new Blob([data.loader], {type:'text/javascript'})),
                    wasmBinaryPath: URL.createObjectURL(new Blob([data.binary], {type:'application/wasm'})),
                } : await FilesetResolver.forVisionTasks(data.wasm);
                detector = await HandLandmarker.createFromOptions(vision, {
                    runningMode: 'VIDEO', numHands: 2, baseOptions: data.baseOptions,
                });
                self.postMessage({ready:true});
            }
        } catch (error) {
            self.postMessage({error:String(error)});
        } finally {
            data.frame?.close();
        }
    };
}

export function stopGestures() {
    clearAim();
    generation++;
    stopMotion?.();
    stopMotion=null;
    if(video)delete video.dataset.motion;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    if (video) video.srcObject = null;
    document.getElementById('webcam-wrapper').hidden = true;
    model?.close();
    model = null;
    STATE.hand.detected = false;
    STATE.hand.paused = false;
    trackedBefore = false;
    lastSwitch = -Infinity;
    swipe=null;swipeLock=0;
    lastVideoTime = -1;
    lastSeen = -Infinity;
    cancelCandidate();
    consecutiveErrors = 0;
    setStatus('');
}

async function predictWebcam(current) {
    if (current !== generation) return;
    const now = performance.now();
    if (document.hidden || document.getElementById('experience-preview').open || now - lastInference < 26 || video.readyState < 2 || video.currentTime === lastVideoTime) {
        requestAnimationFrame(() => predictWebcam(current));
        return;
    }
    lastInference = now;
    lastVideoTime = video.currentTime;
    try {
        const result = await model.detectForVideo(video, now);
        if (current !== generation) return;
        if (STATE.calibrate && document.getElementById('sensitivity').open) {
            STATE.calibrate(result.landmarks?.[0]);
        }
        if (STATE.story || STATE.intro < 6 || document.querySelector('dialog[open]')) {
            pauseTracking('');
        } else processGestures(result);
        const progress = pendingMode === 'FOCUS' ? Math.min(100,100*(performance.now()-pendingSince)/CONFIG.gestures.pinchDelay) : 0;
        document.getElementById('aim').style.setProperty('--progress',progress+'%');
        consecutiveErrors = 0;
    } catch (error) {
        if (current !== generation) return;
        pauseTracking('正在重新识别手势');
        if (++consecutiveErrors === 30) {
            console.warn('[tree] 手势识别连续出错', error);
            STATE.hand.detected = false;
            setStatus('手势识别异常，可以关闭再开启');
        }
    }
    if (current === generation) requestAnimationFrame(() => predictWebcam(current));
}

function processGestures(result) {
    const now = performance.now();
    const lm = result.landmarks?.[0];
    const second = result.landmarks?.[1];
    // Avoid switching targets when a second hand crosses the frame.
    if (lm?.[9] && second?.[9] && inFrame(lm[9]) && inFrame(second[9])) {
        trackedBefore = true;
        return pauseTracking('请用单手继续操控');
    }
    if (lm?.length !== 21 || lm.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
        return pauseTracking(trackedBefore ? '手势暂停 · 请将手移回画面' : '未检测到手');
    }
    const wrist = lm[0];
    const middleMCP = lm[9];   // 中指指根

    // 以「手腕→中指指根」为基准长度，抵消远近带来的尺度差异。
    // 这道门槛必须在写 STATE.hand 之前：手太小说明人离得很远或识别不稳，
    // 此时的坐标抖得厉害，一旦写进去就会直接甩动 SCATTER 模式下的视角。
    const handSize = Math.hypot(middleMCP.x - wrist.x, middleMCP.y - wrist.y);
    const palm = [lm[5], lm[9], lm[13], lm[17]];
    const visibleRoots = palm.filter(inFrame).length;
    if (handSize < CONFIG.gestures.minHandSize || visibleRoots < 2) {
        return pauseTracking('请把掌心移回画面');
    }
    // Keep all four estimates in the centroid to avoid jumps when one root crosses the edge.
    const x = 1 - palm.reduce((sum, point) => sum + point.x, 0) / 2;
    const y = palm.reduce((sum, point) => sum + point.y, 0) / 2 - 1;
    const delta = Math.hypot(x - STATE.hand.x, y - STATE.hand.y);
    // A tracking gap or large jump may occur without a single empty landmark frame.
    if (!STATE.hand.detected || now - lastSeen > 240 || delta > 0.55) {
        cancelCandidate();
        STATE.hand.session++;
        STATE.hand.paused = false;
        STATE.hand.detected = false;
        allowSwitchAt = now + (trackedBefore ? 320 * CONFIG.gestures.guard : 0);
        trackedBefore = true;
    }
    const smoothing = 12 + 65 * Math.exp(-delta * 42);
    const blend = STATE.hand.detected ? -Math.expm1(-(now - lastSeen) / smoothing) : 1;
    lastSeen = now;
    STATE.hand.detected = true;

    // 取负号做镜像：预览画面用 CSS scaleX(-1) 翻转过（照镜子的直觉），
    // 而 MediaPipe 给的是未翻转的原始坐标。不翻的话，用户看着预览里手往右移，
    // 树却往反方向转 —— 画面和操作对不上。
    STATE.hand.x += (x - STATE.hand.x) * blend;
    STATE.hand.y += (y - STATE.hand.y) * blend;

    const g = CONFIG.gestures;
    const pinchVisible = inFrame(lm[4]) && inFrame(lm[8]);
    const pinchRatio = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / handSize;
    // A curled middle, ring or little finger should not veto an index-thumb pinch.
    const indexReach = Math.hypot(lm[8].x - wrist.x, lm[8].y - wrist.y) / handSize;
    const viewing = STATE.mode === 'FOCUS';
    const holding = pendingMode === 'FOCUS' || viewing;
    // A clear gap between extended fingertips is enough to let go. Keep the
    // wider acquisition tolerance while a pinch is still being confirmed.
    const releaseGap = Math.max(.42, g.pinchRatio + .075);
    const released = viewing && pinchVisible && indexReach > 1.18 && pinchRatio >= releaseGap;
    const pinch = !released && pinchVisible && indexReach > (holding ? 1.02 : 1.14) &&
        pinchRatio < (holding ? g.pinchRelease : g.pinchRatio);
    const cooldown = viewing ? 0 : pinch && STATE.mode === 'SCATTER' ? 100 : 380;
    if (now < allowSwitchAt || now - lastSwitch < cooldown) {
        clearAim();
        cancelCandidate();
        setStatus(now < allowSwitchAt ? '已跟随 · 保持手势以切换' : MODE_LABEL[STATE.mode]);
        return;
    }

    if (STATE.mode === 'FOCUS') {
        if (swipe?.session !== STATE.hand.session) swipe = {session:STATE.hand.session,samples:[]};
        const samples = swipe.samples;
        while (samples.length && now - samples[0].time > 260) samples.shift();
        samples.push({x,y,time:now});
        const origin = samples.find(p => now-p.time >= 45 && Math.abs(x-p.x) > .32 && Math.abs(y-p.y) < .19);
        if (now >= swipeLock && origin) {
            const dx = x - origin.x;
            const photos = particleSystem.filter(p => p.type === 'PHOTO');
            const current = photos.findIndex(p => p.mesh === STATE.focusTarget);
            if (photos.length > 1) {
                STATE.focusTarget = photos[(current+photos.length+(dx<0 ? 1 : -1))%photos.length].mesh;
                swipeLock = now + 620;
                swipe = null;
            }
        }
        // Suppress repeat swipes for 620 ms, but allow a deliberate release after 260 ms.
        if (now < swipeLock && (!released || swipeLock-now>360)) return cancelCandidate();
    } else swipe = null;
    const tips = [lm[8], lm[12], lm[16], lm[20]].filter(inFrame);
    const nearEdge = Math.max(Math.abs(x), Math.abs(y)) > 0.9;
    const canReadPalm = visibleRoots >= 3 && !nearEdge && inFrame(wrist) && tips.length >= 3;
    if (!canReadPalm && !pinch && !released) {
        clearAim();
        cancelCandidate();
        setStatus(STATE.mode === 'SCATTER' ? '跟随掌心旋转' : '保持当前形态');
        return;
    }
    const avgTipDist =
        tips.reduce((sum, t) => sum + Math.hypot(t.x - wrist.x, t.y - wrist.y), 0) / Math.max(1,tips.length);

    const extensionRatio = avgTipDist / handSize;

    setDebug(
        `size ${handSize.toFixed(3)} · ext ${extensionRatio.toFixed(2)} · pinch ${pinchRatio.toFixed(2)}`
    );

    let target = null;
    if (STATE.mode !== 'FOCUS' && pinchVisible && (pinch || indexReach > 1.14)) {
        const x = 1 - (lm[4].x + lm[8].x) / 2;
        const y = (lm[4].y + lm[8].y) / 2;
        target = aimPhoto(x, y, pinch);
        const aimThreshold = g.pinchRatio + (STATE.hand.aiming ? 0.17 : 0.08);
        STATE.hand.aiming = !!target && (pinch || pinchRatio < aimThreshold);
    } else clearAim();

    let mode = '';
    if (released) mode = 'SCATTER';
    else if (pinch) mode = 'FOCUS';
    else if (extensionRatio < g.fistExtensionRatio && (!viewing || indexReach < 1.18)) mode = 'TREE';
    else if (!viewing && extensionRatio > g.openExtensionRatio && pinchRatio > 0.48) mode = 'SCATTER';
    if (!mode || mode === STATE.mode) {
        cancelCandidate();
    } else if (mode !== pendingMode) {
        pendingMode = mode;
        pendingSince = now;
        pendingFrames = 1;
    } else {
        pendingFrames++;
    }
    const confirmed = mode === 'FOCUS'
        ? pendingFrames >= 2 && now - pendingSince >= g.pinchDelay
        : released
            ? pendingFrames >= 2 && now - pendingSince >= Math.max(52, 72 * g.guard)
            : pendingFrames >= 3 && now - pendingSince >= 160 * g.guard;
    if (confirmed) {
        if (mode === 'FOCUS' && !target) {
            setStatus('当前视野中没有照片，请转动场景');
            return;
        }
        if (viewing || mode==='FOCUS') {swipe=null;swipeLock=0;}
        STATE.mode = mode;
        lastSwitch = now;
        cancelCandidate();
        STATE.focusTarget = mode === 'FOCUS' ? target : null;
        clearAim();
    }
    setStatus(MODE_LABEL[STATE.mode]);
}
