/** The YouTube video on the home page: its addresses and the states of the player that stands in for it. */
export const INTRO_VIDEO_ID = "ZsGHz9LF5Go";

/** The cookie-free host. Nothing is asked of it before the visitor hovers, focuses or presses play. */
export const PLAYER_ORIGIN = "https://www.youtube-nocookie.com";

/** `autoplay` is safe here: the frame only exists after a press on play. */
export const PLAYER_URL = `${PLAYER_ORIGIN}/embed/${INTRO_VIDEO_ID}?autoplay=1&playsinline=1&rel=0`;
export const WATCH_URL = `https://youtu.be/${INTRO_VIDEO_ID}`;

/** Sharpest first. YouTube has `maxresdefault` only for high resolution uploads; `hqdefault` always exists. */
export const THUMBNAIL_URLS = ["maxresdefault", "hqdefault"].map((name) => `https://i.ytimg.com/vi/${INTRO_VIDEO_ID}/${name}.jpg`);

/** A missing thumbnail answers with a grey 120px picture, which a browser draws without reporting an error. */
export const isMissingThumbnail = (width: number) => width <= 120;

/** How long the player frame may take before YouTube itself is offered instead. */
export const LOAD_TIMEOUT_MS = 10_000;

/** `ready` means the frame's document loaded. It says nothing about playback, which YouTube owns. */
export type PlayerState = "idle" | "loading" | "ready" | "failed";
export type PlayerEvent = "play" | "offline" | "loaded" | "timeout";

export function playerState(state: PlayerState, event: PlayerEvent): PlayerState {
  switch (event) {
    case "play":
      return state === "idle" || state === "failed" ? "loading" : state;
    case "offline":
      return state === "ready" ? state : "failed";
    case "loaded":
      // A frame that arrives after the timeout is still worth showing
      return state === "idle" ? state : "ready";
    case "timeout":
      return state === "loading" ? "failed" : state;
  }
}
