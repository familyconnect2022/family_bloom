export function analyzeImage(image: ImageData, profile: string): { alpha: boolean; detail: number; protectText: boolean };
export function imageQuality(reference: ImageData, candidate: ImageData, protectText: boolean): { ssim: number; edgeDeviation: number; colorDeviation: number; alphaDeviation: number; accepted: boolean };
