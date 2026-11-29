import type { Metadata } from "next";
import { AsciiLab } from "./ascii-lab";

export const metadata: Metadata = {
  title: "Laboratório ASCII",
  robots: { index: false, follow: false },
};

/** Bancada do motor ASCII vetorial: não entra no sitemap nem na navegação. */
export default function AsciiLabPage() {
  return <AsciiLab />;
}
