/**
 * What to tell the player when a save fails. Chosen by status alone, so nothing the server or Storage
 * said is shown. The picture messages apply only when the request was changing the picture.
 */
export function saveFailureMessage(status: number | undefined, changedPicture: boolean): string {
  if (changedPicture && (status === 400 || status === 413)) return "That picture can't be used. Try another.";
  if (changedPicture && status === 409) return "Your avatar changed or no longer exists. Reload the page and try again.";
  if (changedPicture && status === 503) return "Avatar storage is temporarily unavailable. Try again later.";
  if (changedPicture && status === 504) return "Upload timed out. Try again.";
  if (status === 409) return "Your profile changed elsewhere. Reload the page and try again.";
  return "Could not update your profile. Try again.";
}

/** What a save returns: the picture now stored, and whether removing the old one failed. */
export interface SavedAvatar {
  url: string | null;
  cleanupFailed: boolean;
}

/**
 * Prepare the file as a `data:` URL, then save; the server stores it and removes the old picture once the profile no longer points at it.
 * An unchanged picture is not sent, so an out-of-date page cannot put an old one back.
 */
export async function swapAvatar(opts: {
  file: File | null;
  url: string | null;
  previous: string | null | undefined;
  upload: (file: File) => Promise<string | null>;
  /** `undefined` leaves the stored picture alone. */
  save: (url: string | null | undefined) => Promise<SavedAvatar | null>;
}): Promise<{ status: "saved" | "upload-failed" | "save-failed"; url: string | null; cleanupFailed: boolean }> {
  let { url } = opts;
  if (opts.file) {
    const uploaded = await opts.upload(opts.file);
    if (!uploaded) return { status: "upload-failed", url, cleanupFailed: false };
    url = uploaded;
  }
  // A failed save keeps the new picture: the caller retries with this url.
  const saved = await opts.save(url === (opts.previous ?? null) ? undefined : url);
  if (!saved) return { status: "save-failed", url, cleanupFailed: false };
  return { status: "saved", url: saved.url, cleanupFailed: saved.cleanupFailed };
}
