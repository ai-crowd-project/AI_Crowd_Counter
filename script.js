
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyCcmnDD-NC407qN80CqYAeFKf2Lmexk3is",
    authDomain: "ai-crowd-counter.firebaseapp.com",
    projectId: "ai-crowd-counter",
    storageBucket: "ai-crowd-counter.firebasestorage.app",
    messagingSenderId: "792422142836",
    appId: "1:792422142836:web:21e5ea8f5ac122d0dad221"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

signInAnonymously(auth).catch(error => {
    console.error("匿名認証エラー:", error);
});
const video = document.getElementById("camera");
const startButton = document.getElementById("startCamera");
const stopButton = document.getElementById("stopCamera");
const cameraStatus = document.getElementById("cameraStatus");
auth.onAuthStateChanged(user => {
    if (user) {
        cameraStatus.textContent = "認証ID：" + user.uid;
    }
});

const peopleCount = document.getElementById("peopleCount");
const occupancyRate = document.getElementById("occupancyRate");

const homeScreen = document.getElementById("homeScreen");
const recordScreen = document.getElementById("recordScreen");
const viewScreen = document.getElementById("viewScreen");

const CLASSROOM_CAPACITY = 40;
const INPUT_SIZE = 640;
const CONFIDENCE_THRESHOLD = 0.4;
const NMS_THRESHOLD = 0.45;

let cameraStream = null;
let model = null;
let isDetecting = false;

// 画面切り替え
function showScreen(screen) {
    homeScreen.hidden = true;
    recordScreen.hidden = true;
    viewScreen.hidden = true;
    screen.hidden = false;
    window.scrollTo(0, 0);
}

document.getElementById("goRecord").addEventListener("click", () => {
    showScreen(recordScreen);
});

document.getElementById("goView").addEventListener("click", () => {
    showScreen(viewScreen);
});

document.getElementById("backHome1").addEventListener("click", () => {
    showScreen(homeScreen);
});

document.getElementById("backHome2").addEventListener("click", () => {
    showScreen(homeScreen);
});

// YOLOモデル読み込み
async function loadAIModel() {
    if (model) return model;

    cameraStatus.textContent = "YOLOモデルを読み込み中...";

    ort.env.wasm.wasmPaths =
        "https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/";

    model = await ort.InferenceSession.create(
        "yolov8n.onnx",
        { executionProviders: ["wasm"] }
    );

    return model;
}

// 画像をYOLO用の形式に変換
function prepareImage() {
    const canvas = document.createElement("canvas");
    canvas.width = INPUT_SIZE;
    canvas.height = INPUT_SIZE;

    const ctx = canvas.getContext("2d");

    const width = video.videoWidth;
    const height = video.videoHeight;

    const scale = Math.min(
        INPUT_SIZE / width,
        INPUT_SIZE / height
    );

    const newWidth = Math.round(width * scale);
    const newHeight = Math.round(height * scale);

    const padX = (INPUT_SIZE - newWidth) / 2;
    const padY = (INPUT_SIZE - newHeight) / 2;

    ctx.fillStyle = "rgb(114, 114, 114)";
    ctx.fillRect(0, 0, INPUT_SIZE, INPUT_SIZE);

    ctx.drawImage(
        video,
        padX,
        padY,
        newWidth,
        newHeight
    );

    const imageData = ctx.getImageData(
        0, 0, INPUT_SIZE, INPUT_SIZE
    ).data;

    const input = new Float32Array(
        3 * INPUT_SIZE * INPUT_SIZE
    );

    const area = INPUT_SIZE * INPUT_SIZE;

    for (let i = 0; i < area; i++) {
        input[i] = imageData[i * 4] / 255;
        input[area + i] = imageData[i * 4 + 1] / 255;
        input[area * 2 + i] = imageData[i * 4 + 2] / 255;
    }

    return {
        tensor: new ort.Tensor(
            "float32",
            input,
            [1, 3, INPUT_SIZE, INPUT_SIZE]
        ),
        scale,
        padX,
        padY,
        width,
        height
    };
}

// 重なった検出結果を整理
function calculateIoU(a, b) {
    const x1 = Math.max(a.x1, b.x1);
    const y1 = Math.max(a.y1, b.y1);
    const x2 = Math.min(a.x2, b.x2);
    const y2 = Math.min(a.y2, b.y2);

    const intersection =
        Math.max(0, x2 - x1) * Math.max(0, y2 - y1);

    const areaA =
        (a.x2 - a.x1) * (a.y2 - a.y1);

    const areaB =
        (b.x2 - b.x1) * (b.y2 - b.y1);

    return intersection / (areaA + areaB - intersection);
}

function applyNMS(boxes) {
    boxes.sort((a, b) => b.score - a.score);

    const result = [];

    for (const box of boxes) {
        const overlaps = result.some(
            selected =>
                calculateIoU(box, selected) > NMS_THRESHOLD
        );

        if (!overlaps) {
            result.push(box);
        }
    }

    return result;
}

// YOLOの結果から人物を数える
function countPeople(output, imageInfo) {
    const dims = output.dims;
    const data = output.data;

    const channelsFirst = dims[1] < dims[2];

    const attributes = channelsFirst ? dims[1] : dims[2];
    const boxCount = channelsFirst ? dims[2] : dims[1];

    function value(attribute, index) {
        return channelsFirst
            ? data[attribute * boxCount + index]
            : data[index * attributes + attribute];
    }

    const boxes = [];

    // YOLOv8 COCOモデルの人物クラスは0番
    for (let i = 0; i < boxCount; i++) {
        const score = value(4, i);

        if (score < CONFIDENCE_THRESHOLD) continue;

        const centerX = value(0, i);
        const centerY = value(1, i);
        const boxWidth = value(2, i);
        const boxHeight = value(3, i);

        const x1 = Math.max(
            0,
            (centerX - boxWidth / 2 - imageInfo.padX)
                / imageInfo.scale
        );

        const y1 = Math.max(
            0,
            (centerY - boxHeight / 2 - imageInfo.padY)
                / imageInfo.scale
        );

        const x2 = Math.min(
            imageInfo.width,
            (centerX + boxWidth / 2 - imageInfo.padX)
                / imageInfo.scale
        );

        const y2 = Math.min(
            imageInfo.height,
            (centerY + boxHeight / 2 - imageInfo.padY)
                / imageInfo.scale
        );

        if (x2 > x1 && y2 > y1) {
            boxes.push({ x1, y1, x2, y2, score });
        }
    }

    return applyNMS(boxes).length;
}

// カメラ開始
startButton.addEventListener("click", async () => {
    if (isDetecting) return;

    try {
        await loadAIModel();

        cameraStatus.textContent = "カメラを起動中...";

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
            audio: false
        });

        video.srcObject = cameraStream;
        await video.play();

        isDetecting = true;
        cameraStatus.textContent = "YOLOで人数を測定中";

        detectPeople();

    } catch (error) {
        console.error(error);
        cameraStatus.textContent =
            "起動できませんでした：" + error.message;
    }
});

// 人物検出
async function detectPeople() {
    if (!isDetecting || !model) return;

    try {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
            const imageInfo = prepareImage();

            const feeds = {
                [model.inputNames[0]]: imageInfo.tensor
            };

            const results = await model.run(feeds);
            const output = results[model.outputNames[0]];

            const count = countPeople(output, imageInfo);

            peopleCount.textContent = count;

            const rate = Math.round(
                (count / CLASSROOM_CAPACITY) * 100
            );

            occupancyRate.textContent = rate;
        }

    } catch (error) {
        console.error("YOLO Detection Error:", error);
        cameraStatus.textContent = "検出エラーが発生しました";
        isDetecting = false;
        return;
    }

    if (isDetecting) {
        setTimeout(detectPeople, 120);
    }
}

// カメラ停止
stopButton.addEventListener("click", () => {
    isDetecting = false;

    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    video.srcObject = null;
    peopleCount.textContent = "0";
    occupancyRate.textContent = "0";
    cameraStatus.textContent = "カメラは停止中です";
});
