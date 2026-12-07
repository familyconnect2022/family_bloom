type Request = (body: Record<string, unknown>, signal: AbortSignal) => Promise<any>;
type StageInput = { base64: string; kind: string; format: string; bytes: number };
type Staged = { uri: string; mime: string; bytes: number; digest: string; dispose: () => Promise<void> };
type Ticket = { cloudName: string; apiKey: string; signature: string; params: Record<string, string | number> };
export function transferNativeArticleImage(
  body: Record<string, unknown>, request: Request, stage: (input: StageInput) => Promise<Staged>,
  upload: (file: Staged, ticket: Ticket, signal: AbortSignal) => Promise<void>, signal: AbortSignal,
): Promise<{ ok: true; assetId: string }>;
