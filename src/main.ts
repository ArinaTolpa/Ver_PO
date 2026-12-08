import { Hands, HAND_CONNECTIONS } from '@mediapipe/hands';
import { Camera } from '@mediapipe/camera_utils';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { DatasetRecorder, type DatasetLabel } from './recorder';
import { MLGestureClassifier } from './ml-classifier';
import { SwipeDetector } from './swipe-detector';
import { mapIndexFingerToContainer, smoothCursor, toScreenCoordinates, findClickableFromStack } from './cursor';
import { firstHand, processHandFrame } from './mediapipe-pipeline';
import { classifyCameraError, cameraFailureMessage, stopMediaResources } from './camera-lifecycle';
import { dispatchGestureAction } from './gesture-actions';
import { ClickCooldown } from './click-cooldown';

type Point3D = {
    x: number;
    y: number;
    z: number;
};

type GestureName =
    | 'none'
    | 'fist'
    | 'open_palm'
    | 'pinch'
    | 'index_point'
    | 'swipe_left'
    | 'swipe_right';

type Nullable<T> = T | null;

type CursorPoint = {
    x: number;
    y: number;
};

type AppElements = {
    video: HTMLVideoElement;
    canvas: HTMLCanvasElement;
    videoWrap: HTMLDivElement;
    cursor: HTMLDivElement;
    statusText: HTMLDivElement;
    gestureHistory: HTMLDivElement;
    zoomValue: HTMLDivElement;
    zoomContent: HTMLDivElement;
    fpsValue: HTMLDivElement;
    gestureCount: HTMLDivElement;
    accuracyValue: HTMLDivElement;
    debugInfo: HTMLDivElement;
    btnStart: HTMLButtonElement;
    btnStop: HTMLButtonElement;
    confirmBtn: HTMLButtonElement;
    settingsBtn: HTMLButtonElement;
    infoBtn: HTMLButtonElement;
    tutorialBtn: HTMLButtonElement;
    closeTutorialBtn: HTMLButtonElement;
    tutorial: HTMLDivElement;
    slideIndicators: HTMLDivElement;
    datasetClass: HTMLSelectElement;
    datasetRecordBtn: HTMLButtonElement;
    datasetExportBtn: HTMLButtonElement;
    datasetClearBtn: HTMLButtonElement;
    datasetStatus: HTMLDivElement;
    datasetCounts: HTMLDivElement;
};

const CONFIG = {
    camera: {
        width: 640,
        height: 480,
    },

    mediapipe: {
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.65,
        minTrackingConfidence: 0.65,
    },

    gestures: {
        stableWindow: 4,

        clickCooldownMs: 700,
        palmToggleCooldownMs: 1200,
        pinchUpdateCooldownMs: 140,

        swipeThreshold: 0.09,
        swipeWindowMs: 650,
        swipeCooldownMs: 900,
        swipeMinSpeed: 0.00028,
        swipeMaxVerticalShift: 0.18,

        pinchHoldMs: 180,
        // Сколько удерживать последнюю кнопку после ухода курсора.
        hoverGraceMs: 900,
    },

    ui: {
        cursorSmoothing: 0.35,
        maxHistoryItems: 5,
        historyItemTtlMs: 3000,
        statusResetDelayMs: 1800,
    },
} as const;

const GESTURE_LABELS: Record<GestureName, string> = {
    none: 'Нет жеста',
    fist: '✊ Кулак',
    open_palm: '🖐️ Ладонь',
    pinch: '🤏 Щипок',
    index_point: '👉 Указатель',
    swipe_left: '⬅️ Свайп влево',
    swipe_right: '➡️ Свайп вправо',
};

function requiredElement<T extends HTMLElement>(id: keyof AppElements | string): T {
    const element = document.getElementById(String(id));

    if (!element) {
        throw new Error(`Не найден обязательный DOM-элемент: #${String(id)}`);
    }

    return element as T;
}

const el: AppElements = {
    video: requiredElement<HTMLVideoElement>('webcam'),
    canvas: requiredElement<HTMLCanvasElement>('debug-canvas'),
    videoWrap: requiredElement<HTMLDivElement>('videoWrap'),
    cursor: requiredElement<HTMLDivElement>('gestureCursor'),
    statusText: requiredElement<HTMLDivElement>('statusText'),
    gestureHistory: requiredElement<HTMLDivElement>('gestureHistory'),
    zoomValue: requiredElement<HTMLDivElement>('zoomValue'),
    zoomContent: requiredElement<HTMLDivElement>('zoomContent'),
    fpsValue: requiredElement<HTMLDivElement>('fpsValue'),
    gestureCount: requiredElement<HTMLDivElement>('gestureCount'),
    accuracyValue: requiredElement<HTMLDivElement>('accuracyValue'),
    debugInfo: requiredElement<HTMLDivElement>('debugInfo'),
    btnStart: requiredElement<HTMLButtonElement>('btnStart'),
    btnStop: requiredElement<HTMLButtonElement>('btnStop'),
    confirmBtn: requiredElement<HTMLButtonElement>('confirmBtn'),
    settingsBtn: requiredElement<HTMLButtonElement>('settingsBtn'),
    infoBtn: requiredElement<HTMLButtonElement>('infoBtn'),
    tutorialBtn: requiredElement<HTMLButtonElement>('tutorialBtn'),
    closeTutorialBtn: requiredElement<HTMLButtonElement>('closeTutorialBtn'),
    tutorial: requiredElement<HTMLDivElement>('tutorial'),
    slideIndicators: requiredElement<HTMLDivElement>('slideIndicators'),
    datasetClass: requiredElement<HTMLSelectElement>('datasetClass'),
    datasetRecordBtn: requiredElement<HTMLButtonElement>('datasetRecordBtn'),
    datasetExportBtn: requiredElement<HTMLButtonElement>('datasetExportBtn'),
    datasetClearBtn: requiredElement<HTMLButtonElement>('datasetClearBtn'),
    datasetStatus: requiredElement<HTMLDivElement>('datasetStatus'),
    datasetCounts: requiredElement<HTMLDivElement>('datasetCounts'),
};

const canvasContext = el.canvas.getContext('2d');

if (!canvasContext) {
    throw new Error('Canvas 2D context недоступен');
}

const ctx: CanvasRenderingContext2D = canvasContext;

let isRunning = false;
let isPaused = false;
let currentSlide = 0;
let zoomLevel = 1;

const clickCooldown = new ClickCooldown(CONFIG.gestures.clickCooldownMs);
let lastPalmToggleTime = 0;
let lastPinchUpdateTime = 0;

let gestureCounter = 0;
let frameCount = 0;
let lastFpsUpdate = performance.now();
let detectedGestureEvents = 0;
let lastCountedGesture: Nullable<GestureName> = null;

let cursorPosition: Nullable<CursorPoint> = null;
let hoveredElement: Nullable<HTMLElement> = null;
let hoverExpiresAt = 0;
let gestureWindow: GestureName[] = [];

let pinchStartTime = 0;

let hands: Hands | null = null;
let camera: Camera | null = null;
const datasetRecorder = new DatasetRecorder(150); // не более ~6-7 примеров в секунду
const gestureClassifier = new MLGestureClassifier();
const swipeDetector = new SwipeDetector();

function setStatus(text: string, autoReset = false): void {
    el.statusText.textContent = text;

    if (autoReset) {
        window.setTimeout(() => {
            if (!isRunning) return;

            el.statusText.textContent = isPaused ? '⏸ Пауза' : '✅ Активно';
        }, CONFIG.ui.statusResetDelayMs);
    }
}

function resizeCanvasToDisplay(): void {
    const rect = el.videoWrap.getBoundingClientRect();

    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));

    if (el.canvas.width !== width || el.canvas.height !== height) {
        el.canvas.width = width;
        el.canvas.height = height;
    }
}

const resizeObserver = new ResizeObserver(resizeCanvasToDisplay);
resizeObserver.observe(el.videoWrap);

window.addEventListener('resize', resizeCanvasToDisplay);
resizeCanvasToDisplay();

function distance(p1: Point3D, p2: Point3D): number {
    return Math.hypot(p1.x - p2.x, p1.y - p2.y, p1.z - p2.z);
}


function stabilizeGesture(gesture: GestureName): Nullable<GestureName> {
    gestureWindow.push(gesture);

    if (gestureWindow.length > CONFIG.gestures.stableWindow) {
        gestureWindow.shift();
    }

    const isStable =
        gestureWindow.length === CONFIG.gestures.stableWindow &&
        gestureWindow.every(item => item === gesture) &&
        gesture !== 'none';

    return isStable ? gesture : null;
}

function resetGestureWindow(): void {
    gestureWindow = [];
}

function checkSwipe(wrist: Point3D): Nullable<GestureName> {
    const swipe = swipeDetector.update(wrist, performance.now(), isPaused);
    if (swipe) resetGestureWindow();
    return swipe;
}

function isStablePinch(): boolean {
    const now = performance.now();

    if (pinchStartTime === 0) {
        pinchStartTime = now;
        return false;
    }

    return now - pinchStartTime >= CONFIG.gestures.pinchHoldMs;
}

function addToGestureHistory(gesture: GestureName): void {
    const badge = document.createElement('span');

    badge.className = 'gesture-badge';
    badge.textContent = GESTURE_LABELS[gesture];

    el.gestureHistory.insertBefore(badge, el.gestureHistory.firstChild);

    while (el.gestureHistory.children.length > CONFIG.ui.maxHistoryItems) {
        el.gestureHistory.removeChild(el.gestureHistory.lastElementChild as Node);
    }

    window.setTimeout(() => {
        badge.remove();
    }, CONFIG.ui.historyItemTtlMs);
}

function registerGestureEvent(gesture: GestureName): void {
    detectedGestureEvents += 1;
    gestureCounter += 1;

    el.gestureCount.textContent = String(gestureCounter);
    el.accuracyValue.textContent = gestureCounter > 0 ? 'стаб.' : '--';

    addToGestureHistory(gesture);
}

function updateFPS(): void {
    frameCount += 1;

    const now = performance.now();

    if (now - lastFpsUpdate >= 1000) {
        el.fpsValue.textContent = String(frameCount);
        frameCount = 0;
        lastFpsUpdate = now;
    }
}

function drawGestureLabel(gesture: GestureName): void {
    if (gesture === 'none') {
        return;
    }

    const rect = el.videoWrap.getBoundingClientRect();

    ctx.font = '700 22px Segoe UI, Arial';
    ctx.fillStyle =
        gesture === 'fist'
            ? '#ff3366'
            : gesture === 'pinch'
              ? '#00aa66'
              : '#0066cc';

    ctx.fillText(GESTURE_LABELS[gesture], 18, Math.min(42, rect.height - 16));
}

function clearHover(): void {
    document
        .querySelectorAll('.action-btn, .ctrl-btn, .slide, .indicator, .close-tutorial')
        .forEach(item => {
            item.classList.remove('hovered');
        });

    hoveredElement = null;
    hoverExpiresAt = 0;
}

function getSlides(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.slide'));
}

function getIndicators(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.indicator'));
}

function switchToSlide(index: number): void {
    const slides = getSlides();
    const indicators = getIndicators();

    if (!slides.length) {
        return;
    }

    currentSlide = Math.max(0, Math.min(index, slides.length - 1));

    slides.forEach((slide, slideIndex) => {
        slide.classList.toggle('active', slideIndex === currentSlide);
    });

    indicators.forEach((indicator, indicatorIndex) => {
        indicator.classList.toggle('active', indicatorIndex === currentSlide);
    });
}

function createSlideIndicators(): void {
    const slides = getSlides();

    el.slideIndicators.innerHTML = '';

    slides.forEach((_, index) => {
        const indicator = document.createElement('button');

        indicator.className = `indicator${index === currentSlide ? ' active' : ''}`;
        indicator.type = 'button';
        indicator.setAttribute('aria-label', `Перейти к слайду ${index + 1}`);

        indicator.addEventListener('click', () => {
            switchToSlide(index);
        });

        el.slideIndicators.appendChild(indicator);
    });
}

function updateCursor(landmarks: Point3D[]): Nullable<HTMLElement> {
    const wrapRect = el.videoWrap.getBoundingClientRect();
    const videoRect = el.video.getBoundingClientRect();

    // Учитываем положение и реальные размеры видео внутри контейнера.
    // MediaPipe возвращает нормализованные координаты от 0 до 1.
    const mapped = mapIndexFingerToContainer(landmarks[8], videoRect, wrapRect);
    cursorPosition = smoothCursor(cursorPosition, mapped, CONFIG.ui.cursorSmoothing);

    el.cursor.style.left = `${cursorPosition.x}px`;
    el.cursor.style.top = `${cursorPosition.y}px`;
    el.cursor.style.display = 'block';

    // Координаты elementFromPoint должны быть координатами окна браузера.
    const screen = toScreenCoordinates(cursorPosition, wrapRect);
    const screenX = screen.x;
    const screenY = screen.y;

    el.debugInfo.textContent =
        `Координаты: ${Math.round(screenX)}, ${Math.round(screenY)}`;

    // Проверяем все элементы под курсором: декоративные слои не должны
    // мешать обнаружению кнопки, даже если CSS pointer-events задан неверно.
    const elementsUnderCursor = document.elementsFromPoint(screenX, screenY) as HTMLElement[];
    const clickable = findClickableFromStack(elementsUnderCursor);

    const now = performance.now();

    if (clickable) {
        // Пока палец находится над элементом, продлеваем время его удержания.
        if (hoveredElement && hoveredElement !== clickable) {
            hoveredElement.classList.remove('hovered');
        }

        hoveredElement = clickable;
        hoverExpiresAt = now + CONFIG.gestures.hoverGraceMs;
        hoveredElement.classList.add('hovered');
        return hoveredElement;
    }

    // Если курсор немного сдвинулся при смене жеста на кулак,
    // сохраняем последнюю кнопку ещё на короткое время.
    if (hoveredElement && now < hoverExpiresAt) {
        hoveredElement.classList.add('hovered');
        return hoveredElement;
    }

    clearHover();
    return null;
}

function processClick(clickable: Nullable<HTMLElement>): void {
    const now = performance.now();

    if (!clickable || !clickCooldown.tryAcquire(now)) {
        return;
    }

    el.cursor.classList.add('clicking');

    window.setTimeout(() => {
        el.cursor.classList.remove('clicking');
    }, 180);

    if (clickable.classList.contains('indicator')) {
        const indicators = getIndicators();

        switchToSlide(indicators.indexOf(clickable));
        setStatus(`📄 Слайд ${currentSlide + 1}`, true);
    } else if (clickable.classList.contains('slide')) {
        switchToSlide((currentSlide + 1) % getSlides().length);
        setStatus(`📄 Слайд ${currentSlide + 1}`, true);
    } else {
        clickable.click();
        setStatus(`✅ ${clickable.textContent?.trim() || 'Команда выполнена'}`, true);
    }

    clearHover();
    resetGestureWindow();
}

function processPinch(landmarks: Point3D[]): void {
    const now = performance.now();

    if (now - lastPinchUpdateTime < CONFIG.gestures.pinchUpdateCooldownMs) {
        return;
    }

    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    const wrist = landmarks[0];
    const middleMcp = landmarks[9];

    const palmSize = distance(wrist, middleMcp);
    const pinchDistance = distance(thumbTip, indexTip);
    const normalizedPinch = pinchDistance / palmSize;

    // Чем сильнее разведены большой и указательный пальцы,
    // тем больше масштаб. При сведении пальцев масштаб уменьшается.
    const nextZoom = Math.max(
        0.6,
        Math.min(2.5, 0.6 + normalizedPinch * 1.8),
    );

    if (Math.abs(nextZoom - zoomLevel) < 0.015) {
        return;
    }

    zoomLevel = nextZoom;

    el.zoomContent.style.transform = `scale(${zoomLevel})`;
    el.zoomValue.textContent = `${Math.round(zoomLevel * 100)}%`;

    setStatus(`🔍 Масштаб ${Math.round(zoomLevel * 100)}%`);

    lastPinchUpdateTime = now;
}

function processStableGesture(
    gesture: Nullable<GestureName>,
    rawGesture: GestureName,
    landmarks: Point3D[],
    clickable: Nullable<HTMLElement>,
): string {
    const now = performance.now();

    const swipe = checkSwipe(landmarks[0]);

    if (swipe === 'swipe_right') {
        switchToSlide(currentSlide + 1);
        setStatus(`➡️ Слайд ${currentSlide + 1}`, true);
        registerGestureEvent(swipe);
        return '#8a2be2';
    }

    if (swipe === 'swipe_left') {
        switchToSlide(currentSlide - 1);
        setStatus(`⬅️ Слайд ${currentSlide + 1}`, true);
        registerGestureEvent(swipe);
        return '#8a2be2';
    }

    if (
        gesture === 'open_palm' &&
        now - lastPalmToggleTime >= CONFIG.gestures.palmToggleCooldownMs
    ) {
        isPaused = !isPaused;
        lastPalmToggleTime = now;

        setStatus(isPaused ? '⏸ Пауза' : '▶ Активно');
        resetGestureWindow();

        return '#ffaa00';
    }

    if (isPaused) {
        return '#ffaa00';
    }

    if (rawGesture === 'index_point') {
        setStatus(
            clickable
                ? `👉 Наведение: ${clickable.textContent?.trim() || 'элемент'}`
                : '👉 Наведение',
        );

        return '#0066cc';
    }

    if (gesture === 'fist') {
        dispatchGestureAction('fist', { fist: () => processClick(clickable) });
        return '#ff3366';
    }

    if (rawGesture === 'pinch' && isStablePinch()) {
        processPinch(landmarks);
        return '#00aa66';
    }

    return '#0066cc';
}

function updateDatasetUi(message?: string): void {
    const counts = datasetRecorder.counts;
    el.datasetCounts.textContent = `none: ${counts.none} · palm: ${counts.palm} · pinch: ${counts.pinch} · fist: ${counts.fist} · index_point: ${counts.index_point} · всего: ${datasetRecorder.totalCount}`;
    el.datasetRecordBtn.textContent = datasetRecorder.isRecording ? '■ Остановить запись' : '● Начать запись';
    el.datasetClass.disabled = datasetRecorder.isRecording;
    el.datasetRecordBtn.disabled = !isRunning && !datasetRecorder.isRecording;
    if (message) el.datasetStatus.textContent = message;
    else if (datasetRecorder.isRecording) el.datasetStatus.textContent = `Идёт запись класса «${datasetRecorder.label}». Держите жест в кадре; запись можно остановить в любой момент.`;
    else el.datasetStatus.textContent = isRunning ? 'Камера активна. Выберите класс и начните запись.' : 'Запустите камеру, чтобы начать сбор.';
}

function downloadDataset(): void {
    const data = datasetRecorder.export();
    if (!data.sampleCount) {
        updateDatasetUi('Пока нет примеров для экспорта. Запишите хотя бы одну серию.');
        return;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gesturecontrol-dataset-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    updateDatasetUi(`Экспортировано ${data.sampleCount} примеров. Сохрани JSON-файл в отдельную папку с датасетом.`);
}

function onResults(results: any): void {
    resizeCanvasToDisplay();

    const rect = el.videoWrap.getBoundingClientRect();

    ctx.save();
    ctx.clearRect(0, 0, rect.width, rect.height);

    if (results.image) {
        ctx.drawImage(results.image, 0, 0, rect.width, rect.height);
    }

    updateFPS();

    let borderColor = '#0066cc';

    const landmarks: Nullable<Point3D[]> = firstHand(results);

    if (!landmarks) {
        el.cursor.style.display = 'none';
        cursorPosition = null;

        clearHover();
        resetGestureWindow();
        lastCountedGesture = null;
        swipeDetector.reset();

        pinchStartTime = 0;

        if (!isPaused && isRunning) {
            setStatus('🔍 Рука не найдена');
        }

        el.videoWrap.style.borderColor = borderColor;
        el.videoWrap.style.boxShadow = `0 0 18px ${borderColor}40`;

        ctx.restore();
        return;
    }

    if (el.statusText.textContent === '🔍 Рука не найдена') {
        setStatus('✋ Рука найдена');
    }

    drawConnectors(ctx, landmarks, HAND_CONNECTIONS, {
        color: '#0066cc',
        lineWidth: 2,
    });

    drawLandmarks(ctx, landmarks, {
        color: '#ff3366',
        lineWidth: 1,
        radius: 3,
    });

    // В режиме записи не выполняем действия интерфейса: сохраняем только размеченные координаты.
    if (datasetRecorder.isRecording) {
        const captured = datasetRecorder.capture(landmarks);
        if (captured) updateDatasetUi();
        ctx.restore();
        return;
    }

    const clickable = isPaused ? null : updateCursor(landmarks);

    if (isPaused) {
        el.cursor.style.display = 'none';
        clearHover();
    }

    const frame = processHandFrame(
        results,
        points => gestureClassifier.predict(points),
        gesture => stabilizeGesture(gesture),
    );
    const rawGesture: GestureName = frame.rawGesture;

    // Таймер удержания щипка действует только пока классификатор
    // продолжает распознавать класс pinch.
    if (rawGesture !== 'pinch') {
        pinchStartTime = 0;
    }

    const stableGesture = frame.stableGesture;

    // Считаем каждое устойчивое статическое распознавание один раз,
    // независимо от того, удалось ли выполнить действие (например, клик).
    if (stableGesture && stableGesture !== lastCountedGesture) {
        registerGestureEvent(stableGesture);
        lastCountedGesture = stableGesture;
    }

    // Сбрасываем блокировку повтора, когда жест отсутствует несколько кадров подряд.
    if (
        rawGesture === 'none' &&
        gestureWindow.length === CONFIG.gestures.stableWindow &&
        gestureWindow.every(item => item === 'none')
    ) {
        lastCountedGesture = null;
    }

    drawGestureLabel(rawGesture);

    borderColor = processStableGesture(stableGesture, rawGesture, landmarks, clickable);

    el.videoWrap.style.borderColor = borderColor;
    el.videoWrap.style.boxShadow = `0 0 18px ${borderColor}40`;

    ctx.restore();
}

function initMediaPipe(): void {
    hands = new Hands({
        locateFile: (file: string) => {
            return `/mediapipe/hands/${file}`;
        },
    });

    hands.setOptions(CONFIG.mediapipe);
    hands.onResults(onResults);
}

async function startCamera(): Promise<void> {
    if (isRunning) {
        return;
    }

    try {
        await gestureClassifier.load();
        initMediaPipe();

        camera = new Camera(el.video, {
            onFrame: async () => {
                if (hands && isRunning) {
                    await hands.send({
                        image: el.video,
                    });
                }
            },

            width: CONFIG.camera.width,
            height: CONFIG.camera.height,
        });

        await camera.start();

        isRunning = true;
        isPaused = false;

        el.btnStart.disabled = true;
        el.btnStop.disabled = false;
        updateDatasetUi('Камера активна. Выберите класс и начните запись.');

        setStatus('✅ Система активна. Покажите руку');
        createSlideIndicators();

        if (!localStorage.getItem('tutorialShown')) {
            window.setTimeout(() => {
                el.tutorial.classList.add('show');
                localStorage.setItem('tutorialShown', 'true');
            }, 700);
        }
    } catch (error) {
        console.error(error);

        const failureMessage = cameraFailureMessage(classifyCameraError(error));
        stopCamera();
        setStatus(`❌ ${failureMessage}`);
    }
}

function stopCamera(): void {
    if (datasetRecorder.isRecording) datasetRecorder.stop();
    stopMediaResources([
        camera ? () => camera?.stop?.() : null,
        hands ? () => hands?.close?.() : null,
    ]);

    camera = null;
    hands = null;

    isRunning = false;
    isPaused = false;

    cursorPosition = null;
    swipeDetector.reset();
    clearHover();

    pinchStartTime = 0;

    resetGestureWindow();
    lastCountedGesture = null;
    clearHover();

    el.btnStart.disabled = false;
    el.btnStop.disabled = true;
    el.cursor.style.display = 'none';

    setStatus('⏹ Система остановлена');
    updateDatasetUi('Камера остановлена. Собранные примеры остаются в памяти до перезагрузки страницы; экспортируйте JSON.');
}

function bindUiEvents(): void {
    el.confirmBtn.addEventListener('click', () => {
        setStatus('✅ Подтверждено', true);
    });

    el.settingsBtn.addEventListener('click', () => {
        alert(
            'GestureControl Pro\n\n' +
                '✊ Кулак — клик\n' +
                '🖐️ Ладонь — пауза/возобновление\n' +
                '👉 Указательный палец — наведение\n' +
                '🤏 Щипок — масштаб\n' +
                '↔️ Свайп — переключение слайдов',
        );
    });

    el.infoBtn.addEventListener('click', () => {
        alert(
            `GestureControl Pro v2.0\n\n` +
                `Стабильных событий: ${detectedGestureEvents}\n` +
                `FPS отображается в панели статистики.`,
        );
    });

    el.tutorialBtn.addEventListener('click', () => {
        el.tutorial.classList.add('show');
    });

    el.closeTutorialBtn.addEventListener('click', () => {
        el.tutorial.classList.remove('show');
    });

    el.btnStart.addEventListener('click', startCamera);
    el.btnStop.addEventListener('click', stopCamera);

    el.datasetRecordBtn.addEventListener('click', () => {
        if (datasetRecorder.isRecording) {
            const oldLabel = datasetRecorder.label;
            datasetRecorder.stop();
            updateDatasetUi(`Запись класса «${oldLabel}» остановлена.`);
            return;
        }
        if (!isRunning) {
            updateDatasetUi('Сначала запустите камеру.');
            return;
        }
        const label = el.datasetClass.value as DatasetLabel;
        const sessionId = datasetRecorder.start(label);
        updateDatasetUi(`Начата новая сессия ${sessionId}. Примеры будут записываться примерно 6–7 раз в секунду.`);
    });

    el.datasetExportBtn.addEventListener('click', downloadDataset);
    el.datasetClearBtn.addEventListener('click', () => {
        if (!window.confirm('Удалить все собранные примеры из текущей сессии приложения? Сначала экспортируйте нужные данные.')) return;
        datasetRecorder.clear();
        updateDatasetUi('Датасет очищен.');
    });
}

function init(): void {
    bindUiEvents();
    createSlideIndicators();
    switchToSlide(0);

    el.cursor.style.display = 'none';

    // Canvas и визуальный курсор не должны перекрывать интерактивные элементы.
    el.canvas.style.pointerEvents = 'none';
    el.cursor.style.pointerEvents = 'none';

    setStatus('Статус: нажмите «Запустить камеру»');
    updateDatasetUi();

    console.info('GestureControl Pro готов к запуску');
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}