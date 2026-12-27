/** A catalogue silhouette painted in the current text colour, standing on the bottom of its box. */
export function Shape({ id, className = "" }: { id: string; className?: string }) {
  const url = `url("/silhouettes/${id.replace(/-/g, "_")}.svg") center bottom / contain no-repeat`;
  return <span aria-hidden="true" className={`block bg-current ${className}`} style={{ mask: url, WebkitMask: url }} />;
}
