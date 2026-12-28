import { LogoMark } from "@/components/common/Logo";
import { AUTHOR_LINKS } from "./authorLinks";

export function Footer() {
  return (
    <footer className="mt-auto bg-section border-t">
      <div className="type-caption text-xs px-4 sm:px-6 lg:px-8 pt-4 pb-2 sm:py-4 flex flex-col sm:flex-row sm:items-center gap-x-6 gap-y-1">
        <span className="inline-flex items-center gap-2">
          <LogoMark className="size-3 text-foreground" />
          Synapse 2026
        </span>
        <a href="/silhouettes/credits.html" className="min-w-11 sm:pointer-fine:min-w-0 inline-flex items-center h-11 sm:pointer-fine:h-auto text-soft hover:underline underline-offset-4">
          Credits
        </a>
        <span className="sm:ml-auto">Built by Syed Muhammad Hashir Ali</span>
        <div className="flex gap-6">
          {AUTHOR_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={link.ariaLabel}
              className="min-w-11 sm:pointer-fine:min-w-0 inline-flex items-center h-11 sm:pointer-fine:h-auto text-soft hover:text-foreground hover:underline underline-offset-4"
            >
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}

export default Footer;
