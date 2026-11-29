import React from "react";
import Link from "next/link";
import { ArrowRight, Eye, Lock, MapPin, ShieldCheck } from "lucide-react";
import { NayoraLogo } from "@/components/NayoraLogo";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--ny-border)] pb-8">
        <NayoraLogo size="md" showTagline />
        <h1 className="mt-6 font-display text-3xl font-bold text-[var(--ny-text)] sm:text-4xl">
          Every Potential Deserves an Opportunity.
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--ny-text-secondary)] sm:text-base">
          NAYORA is built for{" "}
          <strong>
            PS06 — PathBridge: Opportunity Access for Every Student
          </strong>
          . Across India, talented students in Tier 2 and Tier 3 cities,
          district towns, rural areas, ITI programs, polytechnics, and regional
          universities miss transformative scholarships, internships, and
          schemes simply because rules are buried across scattered notices.
        </p>
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        {[
          {
            icon: MapPin,
            title: "India-First Inclusivity",
            body: "Designed around Indian academic realities — supporting School (Class 9–12), ITI, Diploma/Polytechnic, Undergraduate, Postgraduate, and Skill Development pathways, alongside State, Pan-India, and Remote filters and INR (₹) criteria.",
          },
          {
            icon: ShieldCheck,
            title: "Data Honesty & Zero Fake Endorsements",
            body: "NAYORA never invents government schemes, live deadlines, or institutional endorsements. All demonstration listings in this build are transparently labeled as Demonstration Records with illustrative .example portal URLs.",
          },
          {
            icon: Lock,
            title: "Minimal, Respectful Data Collection",
            body: "Sensitive details like annual household income or first-generation status are strictly optional. Students only provide them if they want to verify income- or equity-gated scholarships, and all personal records and Vault documents remain strictly isolated per account.",
          },
          {
            icon: Eye,
            title: "Accessible Across Themes & Devices",
            body: "Switch effortlessly across Dark Premium, Clean Light, and Cream Yellow themes without losing legibility on ordinary laptops or mobile networks.",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.title} className="nayora-panel rounded-2xl p-6">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--ny-border-strong)] bg-[var(--ny-surface-alt)] text-[var(--ny-accent-text)]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-lg font-bold text-[var(--ny-text)]">
                {card.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ny-text-secondary)]">
                {card.body}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-10 nayora-panel rounded-2xl p-8">
        <h2 className="font-display text-xl font-bold text-[var(--ny-text)]">
          Start Exploring or Testing NAYORA
        </h2>
        <p className="mt-2 text-sm text-[var(--ny-text-secondary)]">
          Browse the demonstration opportunity catalog immediately, or create a
          student account to check your eligibility and track document
          checklists.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/opportunities"
            className="nayora-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
          >
            <span>Explore Opportunities</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/how-it-works"
            className="nayora-btn-secondary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <span>How It Works</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
