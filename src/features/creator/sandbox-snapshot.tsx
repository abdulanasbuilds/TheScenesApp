import { ArrowRight, BarChart3, BookOpen, MessageSquareText, ShoppingBag } from "lucide-react";
import { Badge, Card, Stat, buttonClass } from "@/components/ui";
import { assessmentSummary } from "@/features/assessments/domain";
import { useAssessments } from "@/features/assessments/store";
import { summariseSales, formatMinor, buildCustomers } from "@/features/commerce/domain";
import { useCommerce } from "@/features/commerce/store";
import { discussionSummary } from "@/features/discussions/domain";
import { useDiscussions } from "@/features/discussions/store";

/**
 * Fixture-mode creator overview. It pulls the real numbers the creator has generated across the
 * sandbox slices so "everything in one place" is true in the preview, while the notice keeps the
 * sandbox boundary explicit: these are browser-local figures, not a live account.
 */
export function SandboxWorkspaceSnapshot() {
  const commerce = useCommerce();
  const assessments = useAssessments();
  const discussions = useDiscussions();

  const sales = summariseSales(commerce.state.orders, commerce.state.refunds);
  const assessmentStats = assessmentSummary(assessments.state);
  const discussionStats = discussionSummary(discussions.state);
  const liveProducts = commerce.state.products.filter(
    (product) => product.status === "published",
  ).length;
  const activeMembers = commerce.state.subscriptions.filter(
    (subscription) => subscription.status === "active",
  ).length;
  const customerCount = buildCustomers(
    commerce.state.orders,
    commerce.state.subscriptions,
    commerce.state.customers,
  ).length;

  const cards = [
    {
      href: "/dashboard/analytics",
      icon: BarChart3,
      title: "Sales and customers",
      detail: `${formatMinor(sales.grossMinor)} gross · ${sales.orderCount} orders · ${customerCount} customers`,
    },
    {
      href: "/dashboard/commerce",
      icon: ShoppingBag,
      title: "Products and memberships",
      detail: `${liveProducts} live products · ${activeMembers} active members`,
    },
    {
      href: "/dashboard/assessments",
      icon: BookOpen,
      title: "Learning and certificates",
      detail: `${assessmentStats.publishedCount} published quizzes · ${assessmentStats.attemptCount} attempts · ${assessmentStats.certificateCount} certificates`,
    },
    {
      href: "/dashboard/discussions",
      icon: MessageSquareText,
      title: "Course discussions",
      detail: `${discussionStats.postCount} posts · ${discussionStats.replyCount} replies`,
    },
  ];

  return (
    <section className="mt-6" aria-labelledby="sandbox-snapshot-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="sandbox-snapshot-heading"
            className="font-display text-lg font-extrabold text-slate-900"
          >
            Sandbox business snapshot
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            The numbers below come from what you have created in this browser. Nothing here is a
            live account.
          </p>
        </div>
        <Badge tone="amber">Local sandbox</Badge>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Gross sales" value={formatMinor(sales.grossMinor)} hint="Before refunds" />
        <Stat
          label="Net earnings"
          value={formatMinor(sales.netMinor)}
          hint="After fees and refunds"
        />
        <Stat
          label="Learners assessed"
          value={assessmentStats.attemptCount}
          hint="Sandbox quiz attempts"
        />
        <Stat
          label="Discussion replies"
          value={discussionStats.replyCount}
          hint="Across course boards"
        />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.href} className="flex items-start gap-3 p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900">{card.title}</p>
                <p className="mt-0.5 text-xs leading-5 text-slate-500">{card.detail}</p>
              </div>
              <a href={card.href} className={buttonClass("ghost", "sm")}>
                Open <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
