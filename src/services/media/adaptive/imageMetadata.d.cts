type ImageSource = { type: string; arrayBuffer(): Promise<ArrayBuffer> };
export function privateImage<T extends ImageSource>(source: T): Promise<{
  blob: T | { type: string; bytes: Uint8Array };
  animated: boolean;
}>;
