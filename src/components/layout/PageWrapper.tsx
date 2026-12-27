import type { ReactNode } from "react";
import { motion } from "motion/react";
import { prefersReducedMotion } from "@/motion/reducedMotion";

/** Opacity only: a transform here would become the containing block of fixed children. */
export function PageWrapper({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={prefersReducedMotion() ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      className="w-full flex-1 flex flex-col"
    >
      {children}
    </motion.div>
  );
}

export default PageWrapper;
