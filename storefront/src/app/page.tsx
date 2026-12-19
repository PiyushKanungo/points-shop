import Link from "next/link";
import { AddToCartButton } from "@/components/AddToCartButton";
import { EarnPanel } from "@/components/EarnPanel";
import { HomeAction } from "@/components/HomeAction";
import { PointsRoute, shortName } from "@/components/PointsRoute";
import { RefCapture } from "@/components/RefCapture";
import type { FulfilmentType } from "@/lib/backend/types";
import { getCachedCatalog } from "@/lib/catalog";

const PORTFOLIO_URL = "https://piyush-kanungo-portfolio.vercel.app/";

const WHAT_YOU_SEND: Record<FulfilmentType, string> = {
  Question: "your question",
  Resume: "your resume as a PDF",
  Booking: "a time slot",
};

export default async function HomePage() {
  const { offerings, tasks } = await getCachedCatalog();
  const byPrice = [...offerings].sort((a, b) => a.pointsPrice - b.pointsPrice);
  const task = (key: string) => tasks.find((t) => t.key === key);

  const startPoints = task("signup")?.points ?? 50;
  const oneOffTotal = tasks.filter((t) => t.maxPerWallet === 1).reduce((sum, t) => sum + t.points, 0);
  const coveredByOneOffs = byPrice.filter((o) => o.pointsPrice <= oneOffTotal).at(-1);
  const referral = task("referral");
  const review = task("review");
  const feedback = task("feedback");
  const cheapest = byPrice[0];
  const firstOrderReachable = cheapest && feedback && startPoints + feedback.points >= cheapest.pointsPrice;
  const sends = [...new Set(byPrice.map((o) => WHAT_YOU_SEND[o.fulfilmentType]))];

  return (
    <div className="bleed">
      <RefCapture />

      {/* Opening: the offer, the next step, and the route from signing in to each thing you can buy. */}
      <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 sm:px-8 sm:pt-16 md:pb-24">
        <div className="grid gap-8 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:items-end">
          <h1 className="text-[clamp(2.6rem,7vw,5.75rem)] leading-[0.98]">Real SFCC help, paid for in points.</h1>
          <div className="space-y-6 md:pb-2">
            <p className="max-w-[42ch] text-lg leading-relaxed text-ink/85">
              I&apos;m Piyush, a Salesforce B2C Commerce developer. Earn points with small things like feedback or a
              hello on LinkedIn, then spend them on my time. I do every order myself.
            </p>
            <HomeAction startPoints={startPoints} />
          </div>
        </div>
        <div className="mt-12 md:mt-16">
          <PointsRoute offerings={offerings} startPoints={startPoints} />
        </div>
      </section>

      {/* What the points buy: one row per offering, priced on a shared column. */}
      <section id="buy" aria-labelledby="buy-heading" className="scroll-mt-6 bg-card py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <h2 id="buy-heading" className="text-[clamp(2rem,4vw,3.25rem)] leading-none">
            What your points buy
          </h2>
          <ul className="mt-10 sm:mt-14">
            {byPrice.map((o) => (
              <li
                key={o.slug}
                id={`offer-${o.slug}`}
                className="grid scroll-mt-6 gap-x-10 gap-y-4 border-t border-line py-8 sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:items-start"
              >
                <p className="num text-trail">
                  <span className="text-5xl leading-none">{o.pointsPrice}</span>
                  <span className="ml-1.5 text-base text-muted">points</span>
                </p>
                <div className="max-w-[60ch] space-y-2">
                  <h3 className="text-2xl leading-tight">
                    <Link href={`/services/${o.slug}`} className="hover:underline">
                      {o.name}
                    </Link>
                  </h3>
                  {o.description && <p className="text-muted">{o.description}</p>}
                  {o.deliveryPromise && <p className="text-sm font-medium">{o.deliveryPromise}</p>}
                </div>
                <div className="sm:justify-self-end">
                  <AddToCartButton slug={o.slug} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Ways to earn: the arithmetic on the left, the tasks on the right. */}
      <section id="earn" aria-labelledby="earn-heading" className="scroll-mt-6 py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:gap-16">
          <div className="space-y-5 md:sticky md:top-8 md:self-start">
            <h2 id="earn-heading" className="text-[clamp(2rem,4vw,3.25rem)] leading-none">
              Ways to earn
            </h2>
            <p className="text-lg text-ink/85">
              Do each one-off task once and you have <span className="num font-medium text-trail">{oneOffTotal}</span>{" "}
              points
              {coveredByOneOffs ? <>, enough for {shortName(coveredByOneOffs).toLowerCase()}.</> : "."}
            </p>
            {(referral || review) && (
              <p className="text-muted">
                {referral && (
                  <>
                    Each friend who signs up with your link adds {referral.points}, up to {referral.maxPerWallet}{" "}
                    friends.{" "}
                  </>
                )}
                {review && <>A review of a delivered order adds {review.points}.</>}
              </p>
            )}
          </div>
          <EarnPanel tasks={tasks} />
        </div>
      </section>

      {/* After checkout: the three order statuses, in the words of what happens. */}
      <section aria-labelledby="after-heading" className="bg-ink py-16 text-paper sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <h2 id="after-heading" className="max-w-[18ch] text-[clamp(2rem,4vw,3.25rem)] leading-none">
            After you check out
          </h2>
          <ol className="mt-12 grid gap-10 sm:grid-cols-3 sm:gap-8">
            <li className="space-y-2">
              <h3 className="text-xl">Awaiting details</h3>
              <p className="text-paper/75">
                The points come off your balance and the order opens. On its page you add{" "}
                {sends.length > 1 ? `${sends.slice(0, -1).join(", ")} or ${sends.at(-1)}` : sends[0]}.
              </p>
            </li>
            <li className="space-y-2">
              <h3 className="text-xl">In progress</h3>
              <p className="text-paper/75">I pick it up and do the work myself.</p>
            </li>
            <li className="space-y-2">
              <h3 className="text-xl">Delivered</h3>
              <p className="text-paper/75">
                You get an email when it&apos;s done.
                {review && <> Review it and you earn {review.points} points back.</>}
              </p>
            </li>
          </ol>
        </div>
      </section>

      {/* The rules, each one a fact from the catalogue. */}
      <section aria-labelledby="rules-heading" className="py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:gap-16">
          <h2 id="rules-heading" className="text-[clamp(2rem,4vw,3.25rem)] leading-none">
            The rules
          </h2>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            <div className="space-y-1">
              <dt className="text-lg font-medium">No money</dt>
              <dd className="text-muted">Everything here is paid for in points. There is nothing to pay.</dd>
            </div>
            <div className="space-y-1">
              <dt className="text-lg font-medium">Each task counts once</dt>
              <dd className="text-muted">
                {referral || review ? (
                  <>
                    Except {referral && <>referrals (up to {referral.maxPerWallet})</>}
                    {referral && review && " and "}
                    {review && <>reviews (up to {review.maxPerWallet})</>}.
                  </>
                ) : (
                  "Doing it again doesn't add more."
                )}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-lg font-medium">LinkedIn runs on trust</dt>
              <dd className="text-muted">I don&apos;t check whether you reacted or said hi. Please do.</dd>
            </div>
            <div className="space-y-1">
              <dt className="text-lg font-medium">Your data goes when you ask</dt>
              <dd className="text-muted">
                The shop keeps your email, your points history and what you send with an order. Email me and I delete
                it.
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Who does the work, and how the shop itself is built. */}
      <section aria-label="About the shop" className="border-t border-line py-16 sm:py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 md:grid-cols-2 md:gap-16">
          <div className="space-y-4">
            <h2 className="text-3xl">Who answers</h2>
            <p className="max-w-[48ch] text-ink/85">
              Me. I work on Salesforce B2C Commerce storefronts: SFRA, Business Manager, jobs and integrations.
              That&apos;s the ground the questions, reviews and interviews cover.
            </p>
            <a href={PORTFOLIO_URL} className="inline-block font-medium underline" rel="noopener" target="_blank">
              My portfolio
            </a>
          </div>
          <div className="space-y-4">
            <h2 className="text-3xl">How the shop is built</h2>
            <p className="max-w-[48ch] text-ink/85">
              This Next.js storefront talks to Salesforce over Apex REST, the same shape as a headless SFCC build. Every
              point is a ledger entry, and a double click counts once.
            </p>
            <Link href="/how-its-built" className="inline-block font-medium underline">
              See how it&apos;s built
            </Link>
          </div>
        </div>
      </section>

      {/* The next step, with the first thing it gets you. */}
      <section aria-labelledby="next-heading" className="bg-trail-soft py-16 sm:py-24">
        <div className="mx-auto flex max-w-6xl flex-col items-center space-y-10 px-5 text-center sm:px-8">
          {firstOrderReachable ? (
            <div className="flex flex-col items-center space-y-8">
              <h2 id="next-heading" className="text-[clamp(2rem,4vw,3.25rem)] leading-none">
                Your first question is two steps away
              </h2>
              <p className="flex flex-wrap items-start justify-center gap-x-5 gap-y-3">
                {[
                  [startPoints, "sign in"],
                  [feedback.points, "feedback"],
                  [cheapest.pointsPrice, shortName(cheapest).toLowerCase()],
                ].map(([value, label], i) => (
                  <span key={i} className="contents">
                    {i > 0 && (
                      <span aria-hidden className="num pt-1 text-[clamp(2rem,4vw,3rem)] leading-none text-muted">
                        {i === 1 ? "+" : "="}
                      </span>
                    )}
                    {i > 0 && <span className="sr-only">{i === 1 ? "plus" : "equals"}</span>}
                    <span className="flex flex-col items-center">
                      <span className="num text-[clamp(2.5rem,5vw,4rem)] leading-none text-trail">{value}</span>
                      <span className="mt-2 text-sm text-muted">{label}</span>
                    </span>
                  </span>
                ))}
              </p>
            </div>
          ) : (
            <h2 id="next-heading" className="text-[clamp(2rem,4vw,3.25rem)] leading-none">
              Start with {startPoints} points
            </h2>
          )}
          <HomeAction startPoints={startPoints} centered />
        </div>
      </section>
    </div>
  );
}
