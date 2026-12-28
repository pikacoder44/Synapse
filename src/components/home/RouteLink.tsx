import type { AnchorHTMLAttributes, MouseEvent } from "react";
import type { AppRoute } from "@/App";
import type { ScaleCategoryId } from "@/data/scaleCategories";
import { pathFor } from "@/lib/routes";

export type Navigate = (route: AppRoute, param?: string | number, category?: ScaleCategoryId) => void;

interface RouteLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  to: AppRoute;
  category?: ScaleCategoryId;
  /** Account id or username, for `publicProfile`. */
  player?: string | number;
  onNavigate: Navigate;
}

/** A real link that moves inside the app; a modified click still opens a new tab. */
export function RouteLink({ to, category, player, onNavigate, ...props }: RouteLinkProps) {
  const follow = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onNavigate(to, player, category);
  };
  return <a {...props} href={pathFor(to, category, player)} onClick={follow} />;
}
