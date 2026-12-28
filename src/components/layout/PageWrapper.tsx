import type { ReactNode } from "react";

/** One page. It moves only while arriving: a transform that stayed would become the containing block of fixed children. */
export function PageWrapper({ enter, children }: { enter?: "forward" | "back"; children: ReactNode }) {
  return <div className={`w-full flex-1 flex flex-col ${enter ? `page-enter page-${enter}` : ""}`}>{children}</div>;
}

export default PageWrapper;
