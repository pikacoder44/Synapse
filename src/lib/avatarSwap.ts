const BUCKET_PATH = "/storage/v1/object/public/avatars/";

/** Upload, save, then delete the old picture. The old one stays until the profile no longer points at it. */
export async function swapAvatar(opts: {
  file: File | null;
  url: string | null;
  previous: string | null | undefined;
  upload: (file: File) => Promise<string | null>;
  save: (url: string | null) => Promise<boolean>;
  remove: (url: string) => Promise<unknown>;
}): Promise<{ status: "saved" | "upload-failed" | "save-failed"; url: string | null }> {
  let { url } = opts;
  if (opts.file) {
    const uploaded = await opts.upload(opts.file);
    if (!uploaded) return { status: "upload-failed", url };
    url = uploaded;
  }
  // A failed save keeps the new file: the server may have stored it. The caller retries with this url.
  if (!(await opts.save(url))) return { status: "save-failed", url };
  if (opts.previous && opts.previous !== url && opts.previous.includes(BUCKET_PATH)) await opts.remove(opts.previous);
  return { status: "saved", url };
}
