import Link from "next/link";

export default function NotFound() {
  return (
    <div className="max-w-xl space-y-5 py-10">
      <p className="num text-6xl text-trail">404</p>
      <h1 className="text-3xl">This page isn&apos;t here</h1>
      <p className="text-muted">
        The link may be old, or the order belongs to another account. Your points and orders are safe.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/" className="btn-primary">
          Back to the shop
        </Link>
        <Link href="/orders" className="btn-ghost">
          Your orders
        </Link>
      </div>
    </div>
  );
}
