export type DatasetLabel = 'none' | 'palm' | 'pinch' | 'fist' | 'index_point';

export type Landmark = { x: number; y: number; z: number };

export type DatasetSample = {
    landmarks: number[];
    label: DatasetLabel;
    sessionId: string;
    capturedAt: string;
};

export type DatasetExport = {
    formatVersion: 1;
    project: 'GestureControl Pro';
    createdAt: string;
    coordinateFormat: 'wrist-centered-palm-scaled-xyz-v1';
    featureCount: 63;
    labels: DatasetLabel[];
    sampleCount: number;
    samples: DatasetSample[];
};

export const DATASET_LABELS: DatasetLabel[] = ['none', 'palm', 'pinch', 'fist', 'index_point'];

/**
 * Uses the same deterministic transform for every sample:
 * subtract wrist (landmark 0), then divide x/y/z by distance wrist-to-middle-MCP (landmark 9).
 * The resulting feature vector is 21 landmarks × (x,y,z) = 63 numbers.
 */
export function normalizeLandmarks(landmarks: Landmark[]): number[] | null {
    if (landmarks.length !== 21) return null;
    if (landmarks.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z))) return null;

    const wrist = landmarks[0];
    const reference = landmarks[9];
    const scale = Math.hypot(reference.x - wrist.x, reference.y - wrist.y, reference.z - wrist.z);
    if (!Number.isFinite(scale) || scale < 1e-6) return null;

    const features: number[] = [];
    for (const point of landmarks) {
        features.push(
            (point.x - wrist.x) / scale,
            (point.y - wrist.y) / scale,
            (point.z - wrist.z) / scale,
        );
    }
    return features;
}

export class DatasetRecorder {
    private samples: DatasetSample[] = [];
    private activeLabel: DatasetLabel | null = null;
    private sessionId: string | null = null;
    private lastCaptureMs = 0;
    private readonly captureIntervalMs: number;

    constructor(captureIntervalMs = 150) {
        this.captureIntervalMs = captureIntervalMs;
    }

    get isRecording(): boolean {
        return this.activeLabel !== null;
    }

    get label(): DatasetLabel | null {
        return this.activeLabel;
    }

    get totalCount(): number {
        return this.samples.length;
    }

    get counts(): Record<DatasetLabel, number> {
        const counts: Record<DatasetLabel, number> = {
            none: 0, palm: 0, pinch: 0, fist: 0, index_point: 0,
        };
        for (const sample of this.samples) counts[sample.label] += 1;
        return counts;
    }

    start(label: DatasetLabel): string {
        this.activeLabel = label;
        this.sessionId = `session_${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}_${Math.random().toString(36).slice(2, 7)}`;
        this.lastCaptureMs = 0;
        return this.sessionId;
    }

    stop(): void {
        this.activeLabel = null;
        this.sessionId = null;
        this.lastCaptureMs = 0;
    }

    capture(landmarks: Landmark[], now = performance.now()): boolean {
        if (!this.activeLabel || !this.sessionId || now - this.lastCaptureMs < this.captureIntervalMs) return false;
        const features = normalizeLandmarks(landmarks);
        if (!features) return false;

        this.samples.push({
            landmarks: features,
            label: this.activeLabel,
            sessionId: this.sessionId,
            capturedAt: new Date().toISOString(),
        });
        this.lastCaptureMs = now;
        return true;
    }

    export(): DatasetExport {
        return {
            formatVersion: 1,
            project: 'GestureControl Pro',
            createdAt: new Date().toISOString(),
            coordinateFormat: 'wrist-centered-palm-scaled-xyz-v1',
            featureCount: 63,
            labels: [...DATASET_LABELS],
            sampleCount: this.samples.length,
            samples: this.samples.map(sample => ({ ...sample, landmarks: [...sample.landmarks] })),
        };
    }

    clear(): void {
        this.stop();
        this.samples = [];
    }
}
