import type { Metadata } from "next";
import { DeleteAccountAction } from "./DeleteAccountAction";

// Public page that explains how to delete an account. Google Play and the App Store
// both ask for a web address that works without signing in.

export const metadata: Metadata = {
  title: "Delete your Albiz account",
  description: "How to delete your Albiz account, what is deleted, what is kept, and when.",
  alternates: { canonical: "/delete-account" },
};

const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: "What we delete",
    items: [
      "Your profile and sign-in details",
      "Your posts, articles, shorts and stories",
      "Your comments, likes, saves and follows",
      "Files you uploaded and your connected accounts",
    ],
  },
  {
    title: "What we keep",
    items: [
      "Messages you sent stay in other people’s chats, shown as “Albiz user”",
      "Security logs and payment records, when the law needs them",
      "Totals that do not identify you",
    ],
  },
  {
    title: "When",
    items: ["Your account is hidden at once", "Your data is deleted after 30 days", "Sign in before then to cancel"],
  },
];

export default function DeleteAccountPage() {
  return (
    <main className="px-4 py-6 md:py-10 space-y-5 max-w-2xl mx-auto w-full">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Delete your Albiz account</h1>
        <p className="mt-2 text-sm text-muted">
          You can ask us to delete your account and the data in it. This works for the website and the Albiz app.
        </p>
      </div>

      {SECTIONS.map((section) => (
        <section key={section.title} className="rounded-xl border border-border overflow-hidden">
          <h2 className="px-4 py-3 border-b border-border text-sm font-semibold text-foreground">{section.title}</h2>
          <ul className="px-4 py-3 space-y-1.5 text-sm text-muted list-disc list-inside">
            {section.items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      ))}

      <DeleteAccountAction />

      <p className="text-xs text-muted text-center">
        Cannot sign in? Use &ldquo;Forgot password?&rdquo; or write to{" "}
        <a href="mailto:support@tecnots.com" className="underline">support@tecnots.com</a>
      </p>
    </main>
  );
}
