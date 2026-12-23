import Link from "next/link";

/** 一排页签样式的链接。 */
export function TabLinks({
  label,
  links,
}: {
  label: string;
  links: readonly { href: string; label: string; current: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-6 border-b border-line">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={link.current ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent py-2 text-text-2 aria-[current=page]:border-text aria-[current=page]:text-text"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
