
const video = document.getElementById("camera");
const startButton = document.getElementById("startCamera");
const stopButton = document.getElementById("stopCamera");
const cameraStatus = document.getElementById("cameraStatus");

const peopleCount = document.getElementById("peopleCount");
const occupancyRate = document.getElementById("occupancyRate");

const homeScreen = document.getElementById("homeScreen");
const recordScreen = document.getElementById("recordScreen");
const viewScreen = document.getElementById("viewScreen");

const CLASSROOM_CAPACITY = 40;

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

// AIライブラリを必要なときに読み込む
function loadScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;

        script.onload = resolve;
        script.onerror = reject;

        document.head.appendChild(script);
    });
}

async function loadAIModel() {
    if (model) return model;

    await loadScript(
        "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs"
    );

    await loadScript(
        "https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd"
    );

    model = await cocoSsd.load();

    return model;
}

// カメラ開始
startButton.addEventListener("click", async () => {
    if (isDetecting) return;

    try {
        cameraStatus.textContent = "AIモデルを読み込み中...";

        await loadAIModel();

        cameraStatus.textContent = "カメラを起動中...";

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
            audio: false
        });

        video.srcObject = cameraStream;
        await video.play();

        isDetecting = true;
        cameraStatus.textContent = "人数を測定中";

        detectPeople();

    } catch (error) {
        console.error(error);
        cameraStatus.textContent = "起動できませんでした";
    }
});

// 人物検出
async function detectPeople() {
    if (!isDetecting || !model) return;

    try {
        const predictions = await model.detect(video);

        const people = predictions.filter(person =>
            person.class === "person" &&
            person.score >= 0.5
        );

        const count = people.length;

        peopleCount.textContent = count;

        const rate = Math.round(
            (count / CLASSROOM_CAPACITY) * 100
        );

        occupancyRate.textContent = rate;

    } catch (error) {
        console.error("Detection Error:", error);
    }

    if (isDetecting) {
        requestAnimationFrame(detectPeople);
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
