import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import type { GameApi } from "@/game/useGame";

export function CameraControls({ game }: { game: GameApi }) {
  const ready = !!game.state;
  const controls = [
    { label: "Zoom in", Icon: ZoomIn, onClick: game.zoomIn, enabled: ready && game.canZoomIn },
    { label: "Zoom out", Icon: ZoomOut, onClick: game.zoomOut, enabled: ready && game.canZoomOut },
    { label: "Fit both", Icon: Maximize2, onClick: game.fitBoth, enabled: ready },
  ];
  return (
    <div className="flex flex-col" role="group" aria-label="Camera controls">
      {controls.map(({ label, Icon, onClick, enabled }) => (
        <button
          key={label}
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={onClick}
          disabled={!enabled}
          aria-label={label}
          title={label}
        >
          <Icon />
        </button>
      ))}
    </div>
  );
}
