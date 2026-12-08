// Вспомогательные типы
export type Point = { x: number; y: number; z: number };

// Расчет расстояния между двумя точками
export function distance(p1: Point, p2: Point): number {
    return Math.sqrt(
        Math.pow(p1.x - p2.x, 2) +
        Math.pow(p1.y - p2.y, 2) +
        Math.pow(p1.z - p2.z, 2)
    );
}

// Проверка: "Кулак"
// Пальцы согнуты, если кончик пальца ближе к запястью, чем сустав MCP
export function detectFist(landmarks: Point[]): boolean {
    const wrist = landmarks[0];
    // Индексы кончиков пальцев и их суставов MCP
    const tips = [8, 12, 16, 20]; // Указательный, Средний, Безымянный, Мизинец
    const mcps = [5, 9, 13, 17];

    // Все пальцы должны быть согнуты
    const isClosed = tips.every((tipIdx, i) => {
        const tip = landmarks[tipIdx];
        const mcp = landmarks[mcps[i]];
        return distance(tip, wrist) < distance(mcp, wrist);
    });

    return isClosed;
}

// Проверка: "Открытая ладонь"
// Пальцы выпрямлены (кончик дальше от запястья, чем сустав)
export function detectOpenPalm(landmarks: Point[]): boolean {
    const wrist = landmarks[0];
    const tips = [4, 8, 12, 16, 20];
    const mcps = [2, 5, 9, 13, 17];

    const isOpen = tips.every((tipIdx, i) => {
        const tip = landmarks[tipIdx];
        const mcp = landmarks[mcps[i]];
        return distance(tip, wrist) > distance(mcp, wrist) * 1.2; // Запас 20%
    });

    return isOpen;
}

// Проверка: "Щипок"
// Расстояние между большим и указательным пальцем < порога
export function detectPinch(landmarks: Point[], threshold = 0.05): boolean {
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    return distance(thumbTip, indexTip) < threshold;
}