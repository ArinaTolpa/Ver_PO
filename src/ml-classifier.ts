
import * as tf from '@tensorflow/tfjs';
import { normalizeLandmarks, type Landmark } from './recorder';

export type MLGesture = 'palm' | 'pinch' | 'fist' | 'index_point';

export interface GesturePrediction {
    gesture: MLGesture | null;
    confidence: number;
}

const CLASS_NAMES: MLGesture[] = ['palm', 'pinch', 'fist', 'index_point'];
const CONFIDENCE_THRESHOLD = 0.80;

export class MLGestureClassifier {
    private model: tf.LayersModel | null = null;
    private loading = false;

    async load(): Promise<void> {
        if (this.model || this.loading) return;

        this.loading = true;

        try {
            await tf.ready();
            this.model = await tf.loadLayersModel('/model/model.json');

            // Проверяем ожидаемую размерность входа и выхода.
            const inputShape = this.model.inputs[0].shape;
            const outputShape = this.model.outputs[0].shape;

            if (inputShape[inputShape.length - 1] !== 63) {
                throw new Error('Модель должна принимать 63 признака');
            }

            if (outputShape[outputShape.length - 1] !== CLASS_NAMES.length) {
                throw new Error('Модель должна возвращать 4 класса');
            }

            console.info('MLP-модель успешно загружена');
        } catch (error) {
            this.model = null;
            console.error('Не удалось загрузить MLP-модель:', error);
            throw error;
        } finally {
            this.loading = false;
        }
    }

    
    predict(landmarks: Landmark[]): GesturePrediction {
        if (!this.model) {
            return { gesture: null, confidence: 0 };
        }

        const features = normalizeLandmarks(landmarks);

        if (!features) {
            return { gesture: null, confidence: 0 };
        }

        const input = tf.tensor2d([features], [1, 63]);
        let output: tf.Tensor | null = null;

        try {
            output = this.model.predict(input) as tf.Tensor;
            const probabilities = Array.from(output.dataSync());

            let maxIndex = 0;

            for (let i = 1; i < probabilities.length; i++) {
                if (probabilities[i] > probabilities[maxIndex]) {
                    maxIndex = i;
                }
            }

            const confidence = probabilities[maxIndex];

            return {
                gesture:
                    confidence >= CONFIDENCE_THRESHOLD
                        ? CLASS_NAMES[maxIndex]
                        : null,
                confidence,
            };
        } finally {
            input.dispose();
            output?.dispose();
        }
    }

}