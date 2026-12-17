import type { SupabaseClient } from "@supabase/supabase-js";

import { AppError } from "@/lib/errors";
import { env } from "@/lib/env";
import { toAppError } from "@/lib/supabase/errors";
import type { Bucket } from "@/lib/storage/paths";

/** Signed URLs are short-lived; React Query refetches long before they expire. */
const SIGNED_URL_TTL_SECONDS = 60 * 60;

export interface UploadOptions {
  contentType: string;
  /** Replace an existing object at the same path (thumbnails). */
  upsert?: boolean;
  onProgress?: (fraction: number) => void;
}

export interface StorageClient {
  upload(bucket: Bucket, path: string, blob: Blob, options: UploadOptions): Promise<void>;
  remove(bucket: Bucket, paths: readonly string[]): Promise<void>;
  copy(bucket: Bucket, from: string, to: string): Promise<void>;
  /** Copies an object into a different bucket (e.g. a private AR file into the public bucket). */
  copyAcross(from: { bucket: Bucket; path: string }, to: { bucket: Bucket; path: string }): Promise<void>;
  /** Permanent public address of an object in a PUBLIC bucket. No signing, no expiry. */
  publicUrl(bucket: Bucket, path: string): string;
  signedUrl(bucket: Bucket, path: string): Promise<string>;
  /** Signed URLs keyed by path; paths that fail to sign are simply absent. */
  signedUrls(bucket: Bucket, paths: readonly string[]): Promise<Map<string, string>>;
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

function uploadErrorMessage(status: number, body: string): AppError {
  if (status === 413) return new AppError("storage", "That file is too large to upload.");
  if (status === 401 || status === 403) {
    return new AppError("unauthorized", "You don't have permission to upload here. Try signing in again.");
  }
  if (status === 409) return new AppError("conflict", "A file already exists at that location.");
  if (status === 415 || /mime/i.test(body)) {
    return new AppError("storage", "That file type isn't allowed.");
  }
  return new AppError("storage", "The upload failed. Please try again.");
}

/**
 * Storage access for the Supabase backend.
 *
 * Models can be tens of megabytes, and `supabase-js` exposes no upload
 * progress, so uploads go through XMLHttpRequest against the Storage REST
 * endpoint with the user's own access token. RLS on `storage.objects` still
 * decides what is allowed.
 */
export function createSupabaseStorageClient(supabase: SupabaseClient): StorageClient {
  async function accessToken(): Promise<string> {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw toAppError(error);
    if (!data.session) throw new AppError("unauthorized", "Please sign in to continue.");
    return data.session.access_token;
  }

  return {
    async upload(bucket, path, blob, { contentType, upsert = false, onProgress }) {
      const token = await accessToken();
      const url = `${env.supabaseUrl}/storage/v1/object/${bucket}/${encodePath(path)}`;

      // Same multipart shape supabase-js uses: a cacheControl field and the file.
      const body = new FormData();
      body.append("cacheControl", "3600");
      body.append("", new Blob([blob], { type: contentType }));

      await new Promise<void>((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("POST", url);
        request.setRequestHeader("Authorization", `Bearer ${token}`);
        request.setRequestHeader("apikey", env.supabaseAnonKey ?? "");
        request.setRequestHeader("x-upsert", String(upsert));

        request.upload.onprogress = (event) => {
          if (event.lengthComputable) onProgress?.(event.loaded / event.total);
        };
        request.onload = () => {
          if (request.status >= 200 && request.status < 300) {
            onProgress?.(1);
            resolve();
          } else {
            reject(uploadErrorMessage(request.status, request.responseText));
          }
        };
        request.onerror = () =>
          reject(new AppError("network", "Can't reach the server. Check your connection and try again."));
        request.onabort = () => reject(new AppError("storage", "The upload was cancelled."));
        request.send(body);
      });
    },

    async remove(bucket, paths) {
      if (paths.length === 0) return;
      const { error } = await supabase.storage.from(bucket).remove([...paths]);
      if (error) throw toAppError(error);
    },

    async copy(bucket, from, to) {
      const { error } = await supabase.storage.from(bucket).copy(from, to);
      if (error) throw toAppError(error);
    },

    async copyAcross(from, to) {
      const { error } = await supabase.storage.from(from.bucket).copy(from.path, to.path, { destinationBucket: to.bucket });
      if (error) throw toAppError(error);
    },

    publicUrl(bucket, path) {
      return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    },

    async signedUrl(bucket, path) {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
      if (error || !data) throw toAppError(error);
      return data.signedUrl;
    },

    async signedUrls(bucket, paths) {
      const urls = new Map<string, string>();
      const unique = [...new Set(paths)];
      if (unique.length === 0) return urls;

      const { data, error } = await supabase.storage.from(bucket).createSignedUrls(unique, SIGNED_URL_TTL_SECONDS);
      if (error) throw toAppError(error);
      for (const entry of data ?? []) {
        if (entry.path && entry.signedUrl && !entry.error) urls.set(entry.path, entry.signedUrl);
      }
      return urls;
    },
  };
}
