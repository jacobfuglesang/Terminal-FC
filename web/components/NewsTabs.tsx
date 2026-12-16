import Link from "next/link";

const TABS = [
  { key: "viktigst", label: "Viktigst", href: "/nyheter" },
  { key: "verden", label: "Verden", href: "/nyheter?vis=verden" },
  { key: "finans", label: "Finans og makro", href: "/nyheter?vis=finans" },
  { key: "norge", label: "Norge", href: "/nyheter?vis=norge" },
  { key: "shipping", label: "Shipping og selskaper", href: "/nyheter/shipping" },
];

export default function NewsTabs({ active, shipping = false }: { active: string; shipping?: boolean }) {
  return (
    <nav aria-label="Nyhetsfaner" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {TABS.filter((t) => t.key !== "shipping" || shipping || active === "shipping").map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          style={{
            minHeight: 34, display: "inline-flex", alignItems: "center", padding: "0 14px", borderRadius: 999, fontSize: 12,
            border: `1px solid ${t.key === active ? "#3a3f48" : "var(--line)"}`,
            background: t.key === active ? "#1c1f25" : "transparent",
            color: t.key === active ? "var(--text)" : "var(--muted)",
          }}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
