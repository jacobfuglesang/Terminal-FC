import NewsList from "@/components/NewsList";
import NewsTabs from "@/components/NewsTabs";
import { getBlockedCount, getNews } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Nyheter() {
  const [news, blocked] = await Promise.all([getNews(300), getBlockedCount()]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    <NewsTabs active="shipping" shipping />
    <section className="panel" aria-labelledby="h-nyheter">
      <div className="ph">
        <h2 id="h-nyheter">Shippingnyheter</h2>
        <span className="src">
          Siste 7 dager, nyeste først · eldre saker slettes automatisk · {blocked} saker med anbefalinger eller kursmål filtrert bort siste 30 dager
        </span>
      </div>
      <NewsList items={news} />
    </section>
    </div>
  );
}
