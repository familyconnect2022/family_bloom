import {
  doc,
  getFirestore,
  getDocFromServer,
  setDoc,
  updateDoc,
  writeBatch,
} from "@react-native-firebase/firestore";
import { AppCategory } from "../../constants/appPaths";
import { FIRESTORE_PATHS } from "../firebase/firestorePaths";
import {
  MediaAsset,
  MediaFile,
  MediaPurpose,
  MediaUploadContext,
  UploadResult,
} from "../../types";
import { AppError } from "../../types/errors";
import { removeUndefinedDeep } from "../../utils/firestore";
import { cloudinaryService } from "./cloudinaryService";
import { momentMediaApi } from "./momentMediaApi";
import { sha256 } from '../../features/learning/familyDocument/nativePublishJournal.cjs';
import { discardPreparedMedia, prepareNativeImage, supportedImageFormats } from './adaptive/nativeMedia';

const now = () => new Date().toISOString();
const makeId = (ownerUid: string) =>
  `${ownerUid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export function momentContentId(file: MediaFile, context: Pick<MediaUploadContext, 'ownerUid' | 'familyId' | 'entityId'>) {
  const optimization = file.mediaOptimization;
  return optimization ? sha256(JSON.stringify([
    optimization.policyVersion, 'moment', context.ownerUid, context.familyId, context.entityId, optimization.optimizedSha256,
  ])) : null;
}

function uploadedResult(asset: MediaAsset): UploadResult | null {
  if ((asset.status !== 'uploaded' && asset.status !== 'attached') || !asset.secureUrl || !asset.publicId) return null;
  return {
    secureUrl: asset.secureUrl,
    publicId: asset.publicId,
    thumbnailUrl: asset.thumbnailUrl ?? (asset.type === 'video' ? asset.secureUrl.replace(/\.[^/.]+$/, '.jpg') : asset.secureUrl),
    resourceType: asset.type,
  };
}

async function readMomentAsset(id: string, context: MediaUploadContext, file: MediaFile): Promise<MediaAsset | null> {
  const reference = doc(getFirestore(), FIRESTORE_PATHS.mediaAsset(id));
  const snapshot = await getDocFromServer(reference).catch(error => {
    if (!String(error?.code).endsWith('permission-denied')) throw error;
    // Rules can deny a read of a missing record. Creation still verifies the owner's scope.
    return null;
  });
  if (!snapshot?.exists()) return null;
  const asset = snapshot.data() as MediaAsset;
  if (asset.ownerUid !== context.ownerUid || asset.familyId !== context.familyId ||
      asset.entityId !== context.entityId || asset.purpose !== 'moment' || asset.entityType !== 'moment' ||
      asset.id !== id || asset.type !== file.type || asset.mediaOptimization?.optimizedSha256 !== file.mediaOptimization?.optimizedSha256)
    throw new Error('MOMENT_MEDIA_IDENTITY_MISMATCH');
  return asset;
}

async function reconcileMomentUpload(assetId: string, type: MediaFile['type'], signal?: AbortSignal): Promise<UploadResult | null> {
  const confirmed = await momentMediaApi.confirmUpload(assetId, signal).catch(error => {
    // The production gateway uses HTTP 404 for an absent upload ticket or binary.
    // For any other result the next retry must continue to reconcile this ID.
    if (error?.message === 'MOMENT_MEDIA_API_HTTP_404') return null;
    throw error;
  });
  if (!confirmed) return null;
  if (confirmed.resourceType !== type) throw new Error('MOMENT_MEDIA_IDENTITY_MISMATCH');
  return {
    ...confirmed,
    thumbnailUrl: type === 'video' ? confirmed.secureUrl.replace(/\.[^/.]+$/, '.jpg') : confirmed.secureUrl,
  };
}

const uncertainMomentUpload = (error: unknown): boolean =>
  error instanceof Error && /^(?:CLOUDINARY_UPLOAD_NETWORK|MOMENT_MEDIA_API_NETWORK|MOMENT_MEDIA_API_HTTP_(?:408|429|5\d{2})|CLOUDINARY_UPLOAD_HTTP_(?:408|429|5\d{2}))$/.test(error.message);

const toContext = (
  file: MediaFile,
  category: AppCategory,
  familyId: string | null,
): MediaUploadContext => ({
  ownerUid: "",
  familyId,
  purpose:
    file.purpose ??
    (category === "events"
      ? "event"
      : category === "moments"
        ? "moment"
        : category === "albums"
          ? "album"
          : category === "documents"
            ? "document"
            : "avatar"),
  entityType: category === "events"
    ? "event"
    : category === "moments"
      ? "moment"
      : category === "albums"
        ? "album"
        : category === "documents"
          ? "document"
          : category === "persons"
            ? "person"
            : "user",
  entityId: file.id,
  category,
});

export const mediaService = {
  /**
   * Compatibility upload used by list-based media flows.
   * New durable flows should call uploadManaged() with a complete context.
   */
  upload(
    file: MediaFile,
    category: AppCategory,
    familyId: string,
    onProgress?: (value: number) => void,
  ): Promise<UploadResult> {
    const context = toContext(file, category, familyId);
    return cloudinaryService.upload(file, context, onProgress);
  },

  uploadImage(
    file: Omit<MediaFile, "type">,
    category: AppCategory,
    familyId: string | null,
    onProgress?: (value: number) => void,
    contextOverrides?: Partial<Omit<MediaUploadContext, "category">>,
  ): Promise<UploadResult> {
    const context = {
      ...toContext({ ...file, type: "image" }, category, familyId),
      ...contextOverrides,
      ownerUid: contextOverrides?.ownerUid ?? "",
      category,
    } as MediaUploadContext;
    return cloudinaryService.upload({ ...file, type: "image" }, context, onProgress);
  },

  uploadVideo(
    file: Omit<MediaFile, "type">,
    category: AppCategory,
    familyId: string | null,
    onProgress?: (value: number) => void,
    contextOverrides?: Partial<Omit<MediaUploadContext, "category">>,
  ): Promise<UploadResult> {
    const context = {
      ...toContext({ ...file, type: "video" }, category, familyId),
      ...contextOverrides,
      ownerUid: contextOverrides?.ownerUid ?? "",
      category,
    } as MediaUploadContext;
    return cloudinaryService.upload({ ...file, type: "video" }, context, onProgress);
  },

  async createUploadingAsset(
    ownerUid: string,
    familyId: string | null,
    purpose: MediaPurpose,
    entityType: MediaAsset["entityType"],
    entityId: string,
    file: MediaFile,
    id = makeId(ownerUid),
  ): Promise<MediaAsset> {
    const createdAt = now();
    const asset: MediaAsset = {
      id,
      ownerUid,
      familyId,
      purpose,
      entityType,
      entityId,
      provider: "cloudinary",
      type: file.type,
      secureUrl: null,
      publicId: null,
      thumbnailUrl: null,
      mimeType: file.mimeType,
      fileName: file.fileName,
      mediaOptimization: file.mediaOptimization,
      status: "uploading",
      createdAt,
      updatedAt: createdAt,
    };

    await setDoc(
      doc(getFirestore(), FIRESTORE_PATHS.mediaAsset(asset.id)),
      removeUndefinedDeep(asset),
    );
    return asset;
  },

  async setUploaded(assetId: string, result: UploadResult): Promise<void> {
    await updateDoc(
      doc(getFirestore(), FIRESTORE_PATHS.mediaAsset(assetId)),
      removeUndefinedDeep({
        secureUrl: result.secureUrl,
        publicId: result.publicId,
        thumbnailUrl: result.thumbnailUrl || null,
        status: "uploaded",
        updatedAt: now(),
      }),
    );
  },

  async markFailed(assetId: string): Promise<void> {
    await updateDoc(doc(getFirestore(), FIRESTORE_PATHS.mediaAsset(assetId)), {
      status: "failed",
      updatedAt: now(),
    });
  },

  async markDeleted(assetId: string): Promise<void> {
    await updateDoc(doc(getFirestore(), FIRESTORE_PATHS.mediaAsset(assetId)), {
      status: "deleted",
      updatedAt: now(),
    });
  },

  async markCleanupPending(assetId: string): Promise<void> {
    await updateDoc(doc(getFirestore(), FIRESTORE_PATHS.mediaAsset(assetId)), {
      status: "cleanup_pending",
      updatedAt: now(),
    });
  },

  /**
   * Durable upload flow. It records the lifecycle in media_assets and converts
   * a provider failure into a cleanup/failed state instead of losing context.
   */
  async uploadManaged(
    file: MediaFile,
    context: MediaUploadContext,
    onProgress?: (value: number) => void,
    options?: { signal?: AbortSignal; onAssetCreated?: (asset: MediaAsset) => void; onStage?: (stage: "preparing" | "uploading" | "confirming" | "saving") => void },
  ): Promise<{ asset: MediaAsset; result: UploadResult }> {
    if (!context.ownerUid) {
      throw new AppError("PROFILE_NOT_FOUND", "PROFILE");
    }

    options?.onStage?.("preparing");
    const avatar = context.purpose === 'avatar' && file.type === 'image' && !file.mediaOptimization
      ? await prepareNativeImage(file.uri, 'avatar', { signal: options?.signal }) : null;
    try {
      if (avatar) {
        const m = avatar.fingerprint;
        file = { ...file, uri: avatar.uri, mimeType: m.format, fileSize: m.bytes,
          fileName: 'avatar.' + supportedImageFormats[m.format], width: m.width, height: m.height, mediaOptimization: m };
      }
      return await this.uploadPreparedManaged(file, context, onProgress, options);
    } finally {
      if (avatar) await discardPreparedMedia(avatar.uri);
    }
  },

  async uploadPreparedManaged(
    file: MediaFile,
    context: MediaUploadContext,
    onProgress?: (value: number) => void,
    options?: { signal?: AbortSignal; onAssetCreated?: (asset: MediaAsset) => void; onStage?: (stage: "preparing" | "uploading" | "confirming" | "saving") => void },
  ): Promise<{ asset: MediaAsset; result: UploadResult }> {
    const baseId = context.purpose === 'moment' ? momentContentId(file, context) : null;
    const existing = baseId ? await readMomentAsset(baseId, context, file) : null;
    if (options?.signal?.aborted) throw new Error('ABORTED');
    if (existing) {
      const result = uploadedResult(existing);
      if (result) {
        onProgress?.(100);
        return { asset: existing, result };
      }
    }
    const asset = existing?.status === 'uploading' ? existing : await this.createUploadingAsset(
      context.ownerUid, context.familyId, context.purpose, context.entityType, context.entityId, file,
      existing && baseId ? baseId + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
        : baseId ?? undefined,
    );

    options?.onAssetCreated?.(asset);
    let result: UploadResult | null = null;
    try {
      options?.onStage?.("uploading");
      let alreadyVerified = false;
      if (existing?.status === 'uploading') {
        result = await reconcileMomentUpload(asset.id, file.type, options?.signal);
        alreadyVerified = result !== null;
      }
      if (!result) {
        result = await cloudinaryService.upload(file, context, onProgress, { signal: options?.signal, assetId: asset.id })
          .catch(async error => {
            if (context.purpose !== 'moment' || options?.signal?.aborted) throw error;
            const confirmed = await reconcileMomentUpload(asset.id, file.type, options?.signal);
            if (!confirmed) throw error;
            alreadyVerified = true;
            return confirmed;
          });
      }
      if (!alreadyVerified && (context.purpose === "moment" || (context.purpose === "avatar" && (context.entityType === "user" || context.entityType === "person")))) {
        try {
          options?.onStage?.("confirming");
          const checked = await momentMediaApi.confirmUpload(asset.id, options?.signal);
          if (checked.publicId !== result.publicId || checked.resourceType !== file.type ||
              checked.secureUrl !== result.secureUrl) throw new Error("MOMENT_MEDIA_IDENTITY_MISMATCH");
        } catch (confirmationError) {
          // Cloudinary already owns the upload. Never upload the bytes again
          // simply because Vercel verification/FireStore was temporarily offline.
          throw Object.assign(confirmationError instanceof Error ? confirmationError : new Error(String(confirmationError)), {
            managedUploadCheckpoint: { asset, result },
          });
        }
      }
      try {
        options?.onStage?.("saving");
        await this.setUploaded(asset.id, result);
      } catch (metadataError) {
        // Cloudinary already owns the binary. Preserve the provider result on the
        // thrown error so resumable publishers can checkpoint it instead of sending
        // the same large file again after Firestore/network recovers. The later
        // attach batch is allowed to move this owner-owned asset directly to attached.
        throw Object.assign(metadataError instanceof Error ? metadataError : new Error(String(metadataError)), {
          managedUploadCheckpoint: { asset, result },
        });
      }
      return { asset, result };
    } catch (error) {
      const checkpoint = (error as { managedUploadCheckpoint?: unknown } | null)?.managedUploadCheckpoint;
      if (checkpoint) throw error;
      try {
        if (options?.signal?.aborted) await this.markCleanupPending(asset.id);
        else if (context.purpose !== 'moment' || !uncertainMomentUpload(error)) await this.markFailed(asset.id);
      } catch {
        // Preserve the original provider/network error; lifecycle record can be inspected later.
      }
      throw error;
    }
  },

  /**
   * Atomically publishes one document and attaches every durable media asset to it.
   * Kept generic so Moments / Events / Albums can share the exact same lifecycle.
   */
  async attachAssetsToDocument(
    assetIds: string[],
    documentPath: string,
    documentData: Record<string, unknown>,
  ): Promise<void> {
    const db = getFirestore();
    const batch = writeBatch(db);
    batch.set(doc(db, documentPath), removeUndefinedDeep(documentData), { merge: true });
    assetIds.forEach((assetId) => {
      batch.update(doc(db, FIRESTORE_PATHS.mediaAsset(assetId)), {
        status: "attached",
        updatedAt: now(),
      });
    });
    await batch.commit();
  },

  /** Marks already-uploaded assets for later cleanup when a multi-file publish cannot finish. */
  async markCleanupPendingMany(assetIds: string[]): Promise<void> {
    if (!assetIds.length) return;
    const db = getFirestore();
    const batch = writeBatch(db);
    assetIds.forEach((assetId) => {
      batch.update(doc(db, FIRESTORE_PATHS.mediaAsset(assetId)), {
        status: "cleanup_pending",
        updatedAt: now(),
      });
    });
    await batch.commit();
  },

  /** Atomically attaches a durable asset to a document and marks it attached. */
  async attachToDocument(
    assetId: string,
    documentPath: string,
    documentData: Record<string, unknown>,
  ): Promise<void> {
    const db = getFirestore();
    const batch = writeBatch(db);
    batch.set(doc(db, documentPath), removeUndefinedDeep(documentData), { merge: true });
    batch.update(doc(db, FIRESTORE_PATHS.mediaAsset(assetId)), {
      status: "attached",
      updatedAt: now(),
    });
    await batch.commit();
  },
};
