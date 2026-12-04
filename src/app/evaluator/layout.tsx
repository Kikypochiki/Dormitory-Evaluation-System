import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Evaluator — Dormitory Evaluation System",
  description: "Conduct subjective dormitory evaluations",
};

export default function EvaluatorLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <>{children}</>;
}
