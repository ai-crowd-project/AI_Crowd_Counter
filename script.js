
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
    getFirestore,
    collection,
    addDoc,
    getDocs,
    query,
    orderBy,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import {
    getAuth,
    onAuthStateChanged,
    GoogleAuthProvider,
    signInWithRedirect,
    getRedirectResult
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";


// =====================================
// Firebase設定
// =====================================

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
const googleProvider = new GoogleAuthProvider();


// =====================================
// HTML要素
// =====================================

const video = document.getElementById("camera");

const startButton = document.getElementById("startCamera");
const stopButton = document.getElementById("stopCamera");

const cameraStatus = document.getElementById("cameraStatus");
const loginStatus = document.getElementById("loginStatus");
const googleLoginButton = document.getElementById("googleLoginButton");

const peopleCount = document.getElementById("peopleCount");
const occupancyRate = document.getElementById("occupancyRate");

const classroomName = document.getElementById("classroomName");
const recordList = document.getElementById("recordList");

const homeScreen = document.getElementById("homeScreen");
const recordScreen = document.getElementById("recordScreen");
const viewScreen = document.getElementById("viewScreen");


// =====================================
// 基本設定
// =====================================

const CLASSROOM_CAPACITY = 40;
const INPUT_SIZE = 640;

const CONFIDENCE_THRESHOLD = 0.4;
const NMS_THRESHOLD = 0.45;

// 保存間隔
// テスト中は 10 * 1000 に変更
// 通常運用では 5 * 60 * 1000 に戻す
const SAVE_INTERVAL = 5 * 60 * 1000;

// 記録の表示期間
const RECORD_LIMIT = 30 * 60 * 1000;


// =====================================
// 状態管理
// =====================================

let currentUser = null;
let cameraStream = null;
let model = null;

let isDetecting = false;
let saveTimer = null;


// =====================================
// Googleログイン
// =====================================

onAuthStateChanged(auth, (user) => {

    currentUser = user;

    if (user) {

        loginStatus.textContent =
            "ログイン中：" + (user.email || "Googleアカウント");

        googleLoginButton.textContent =
            "ログイン済み";

        cameraStatus.textContent =
            "認証ID: " + user.uid;

    } else {

        loginStatus.textContent =
            "ログインしていません";

        googleLoginButton.textContent =
            "Googleでログイン";
    }
});


// Googleログインボタン
googleLoginButton.addEventListener("click", async () => {

    try {

        googleLoginButton.disabled = true;

        loginStatus.textContent =
            "Googleログイン画面へ移動します...";

        await signInWithRedirect(auth, googleProvider);

    } catch (error) {

        console.error("Googleログインエラー:", error);

        loginStatus.textContent =
            "ログインエラー: " + error.message;

        googleLoginButton.disabled = false;
    }
});


// リダイレクト後のログイン結果
getRedirectResult(auth).catch((error) => {

    console.error("ログイン結果エラー:", error);

    loginStatus.textContent =
        "ログインに失敗しました: " + error.message;

    googleLoginButton.disabled = false;
});


// =====================================
// 画面切り替え
// =====================================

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
    loadRecords();
});

document.getElementById("backHome1").addEventListener("click", () => {
    showScreen(homeScreen);
});

document.getElementById("backHome2").addEventListener("click", () => {
    showScreen(homeScreen);
});


// =====================================
// Firestoreに記録を保存
// =====================================

async function saveRecord() {

    if (!currentUser) {
        cameraStatus.textContent =
            "Googleログインしてください";
        return;
    }

    const name = classroomName.value.trim();

    if (!name) {
        cameraStatus.textContent =
            "教室名を入力してください";
        return;
    }

    const count = Number(peopleCount.textContent);

    const rate = Math.round(
        (count / CLASSROOM_CAPACITY) * 100
    );

    try {

        await addDoc(collection(db, "records"), {

            classroomName: name,
            peopleCount: count,
            occupancyRate: rate,
            timestamp: serverTimestamp()

        });

        cameraStatus.textContent =
            "記録を保存しました";

    } catch (error) {

        console.error("保存エラー:", error);

        cameraStatus.textContent =
            "保存エラー: " + error.code +
            " / " + error.message;
    }
}


// =====================================
// 記録を読み込む
// =====================================

async function loadRecords() {

    recordList.textContent =
        "記録を読み込み中...";

    try {

        const recordsQuery = query(
            collection(db, "records"),
            orderBy("timestamp", "desc")
        );

        const snapshot = await getDocs(recordsQuery);

        recordList.textContent = "";

        const now = Date.now();

        let found = false;

        snapshot.forEach((doc) => {

            const data = doc.data();

            if (!data.timestamp) return;

            const recordTime = data.timestamp.toDate();

            if (
                now - recordTime.getTime() >
                RECORD_LIMIT
            ) {
                return;
            }

            found = true;

            const item = document.createElement("div");

            item.className = "record-item";

            const dateText =
                recordTime.toLocaleString("ja-JP");

            item.textContent =
                "教室：" + data.classroomName +
                " / 人数：" + data.peopleCount + "人" +
                " / 混雑率：" + data.occupancyRate + "%" +
                " / 時刻：" + dateText;

            recordList.appendChild(item);
        });

        if (!found) {

            recordList.textContent =
                "直近30分の記録はありません。";
        }

    } catch (error) {

        console.error("読み込みエラー:", error);

        recordList.textContent =
            "読み込みエラー: " + error.message;
    }
}


// =====================================
// YOLOモデル読み込み
// =====================================

async function loadAIModel() {

    if (model) return model;

    cameraStatus.textContent =
        "YOLOモデルを読み込み中...";

    ort.env.wasm.wasmPaths =
        "https://cdn.jsdelivr.net/npm/onnxruntime-web/dist/";

    model = await ort.InferenceSession.create(
        "yolov8n.onnx",
        {
            executionProviders: ["wasm"]
        }
    );

    return model;
}


// =====================================
// 画像をYOLO用に変換
// =====================================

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

    ctx.fillRect(
        0,
        0,
        INPUT_SIZE,
        INPUT_SIZE
    );

    ctx.drawImage(
        video,
        padX,
        padY,
        newWidth,
        newHeight
    );

    const imageData = ctx.getImageData(
        0,
        0,
        INPUT_SIZE,
        INPUT_SIZE
    ).data;

    const input = new Float32Array(
        3 * INPUT_SIZE * INPUT_SIZE
    );

    const area = INPUT_SIZE * INPUT_SIZE;

    for (let i = 0; i < area; i++) {

        input[i] =
            imageData[i * 4] / 255;

        input[area + i] =
            imageData[i * 4 + 1] / 255;

        input[area * 2 + i] =
            imageData[i * 4 + 2] / 255;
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


// =====================================
// 検出範囲の重なりを計算
// =====================================

function calculateIoU(a, b) {

    const x1 = Math.max(a.x1, b.x1);
    const y1 = Math.max(a.y1, b.y1);

    const x2 = Math.min(a.x2, b.x2);
    const y2 = Math.min(a.y2, b.y2);

    const intersection =
        Math.max(0, x2 - x1) *
        Math.max(0, y2 - y1);

    const areaA =
        (a.x2 - a.x1) *
        (a.y2 - a.y1);

    const areaB =
        (b.x2 - b.x1) *
        (b.y2 - b.y1);

    return intersection /
        (areaA + areaB - intersection);
}


// =====================================
// 重複した検出結果を整理
// =====================================

function applyNMS(boxes) {

    boxes.sort((a, b) => b.score - a.score);

    const result = [];

    for (const box of boxes) {

        const overlaps = result.some(
            selected =>
                calculateIoU(box, selected) >
                NMS_THRESHOLD
        );

        if (!overlaps) {
            result.push(box);
        }
    }

    return result;
}


// =====================================
// YOLOの結果から人数を数える
// =====================================

function countPeople(output, imageInfo) {

    const dims = output.dims;
    const data = output.data;

    const channelsFirst = dims[1] < dims[2];

    const attributes =
        channelsFirst ? dims[1] : dims[2];

    const boxCount =
        channelsFirst ? dims[2] : dims[1];

    function value(attribute, index) {

        return channelsFirst
            ? data[attribute * boxCount + index]
            : data[index * attributes + attribute];
    }

    const boxes = [];

    // COCOモデルの人物クラスは0番
    for (let i = 0; i < boxCount; i++) {

        const score = value(4, i);

        if (score < CONFIDENCE_THRESHOLD) {
            continue;
        }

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

            boxes.push({
                x1,
                y1,
                x2,
                y2,
                score
            });
        }
    }

    return applyNMS(boxes).length;
}


// =====================================
// カメラ開始
// =====================================

startButton.addEventListener("click", async () => {

    if (isDetecting) return;

    try {

        if (!currentUser) {

            cameraStatus.textContent =
                "先にGoogleログインしてください";

            return;
        }

        if (!classroomName.value.trim()) {

            cameraStatus.textContent =
                "教室名を入力してください";

            return;
        }

        await loadAIModel();

        cameraStatus.textContent =
            "カメラを起動中...";

        cameraStream =
            await navigator.mediaDevices.getUserMedia({

                video: {
                    facingMode: "environment"
                },

                audio: false
            });

        video.srcObject = cameraStream;

        await video.play();

        isDetecting = true;

        cameraStatus.textContent =
            "YOLOで人数を測定中";

        // 指定した間隔で記録
        saveTimer = setInterval(
            saveRecord,
            SAVE_INTERVAL
        );

        detectPeople();

    } catch (error) {

        console.error(error);

        cameraStatus.textContent =
            "起動エラー: " + error.message;

        isDetecting = false;

        if (saveTimer) {
            clearInterval(saveTimer);
            saveTimer = null;
        }

        if (cameraStream) {

            cameraStream.getTracks().forEach(
                track => track.stop()
            );

            cameraStream = null;
        }

        video.srcObject = null;
    }
});


// =====================================
// 人物検出
// =====================================

async function detectPeople() {

    if (!isDetecting || !model) return;

    try {

        if (
            video.videoWidth > 0 &&
            video.videoHeight > 0
        ) {

            const imageInfo = prepareImage();

            const feeds = {

                [model.inputNames[0]]:
                    imageInfo.tensor
            };

            const results = await model.run(feeds);

            const output =
                results[model.outputNames[0]];

            const count =
                countPeople(output, imageInfo);

            peopleCount.textContent = count;

            const rate = Math.round(
                (count / CLASSROOM_CAPACITY) * 100
            );

            occupancyRate.textContent = rate;
        }

    } catch (error) {

        console.error("YOLO検出エラー:", error);

        cameraStatus.textContent =
            "検出エラー: " + error.message;

        isDetecting = false;

        if (saveTimer) {
            clearInterval(saveTimer);
            saveTimer = null;
        }

        return;
    }

    if (isDetecting) {
        setTimeout(detectPeople, 120);
    }
}


// =====================================
// カメラ停止
// =====================================

stopButton.addEventListener("click", () => {

    isDetecting = false;

    if (saveTimer) {

        clearInterval(saveTimer);

        saveTimer = null;
    }

    if (cameraStream) {

        cameraStream.getTracks().forEach(
            track => track.stop()
        );

        cameraStream = null;
    }

    video.srcObject = null;

    peopleCount.textContent = "0";
    occupancyRate.textContent = "0";

    cameraStatus.textContent =
        "カメラは停止中です";
});
