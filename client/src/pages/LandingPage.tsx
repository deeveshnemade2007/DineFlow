import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import {
  ArrowRight,
  BrainCircuit,
  ChefHat,
  CreditCard,
  Grid2X2,
  Layers,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { ThreeHeroScene } from '../components/ThreeHeroScene';
import { useAuth } from '../context/AuthContext';

gsap.registerPlugin(ScrollTrigger);

export function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();

  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    });

    lenis.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      gsap.from('.hero-stagger', {
        y: 28,
        opacity: 0,
        duration: 0.85,
        stagger: 0.1,
        ease: 'power3.out',
      });

      gsap.from('.bento-reveal', {
        scrollTrigger: {
          trigger: '.bento-grid-section',
          start: 'top 80%',
        },
        y: 36,
        opacity: 0,
        duration: 0.75,
        stagger: 0.08,
        ease: 'power2.out',
      });

      gsap.from('.workflow-step', {
        scrollTrigger: {
          trigger: '.workflow-section',
          start: 'top 82%',
        },
        x: -24,
        opacity: 0,
        duration: 0.65,
        stagger: 0.1,
        ease: 'power2.out',
      });
    }, rootRef);

    return () => {
      ctx.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);

  const primaryAction = user
    ? user.roleName === 'CHEF'
      ? '/kitchen'
      : user.roleName === 'WAITER'
      ? '/waiter'
      : user.roleName === 'SUPER_ADMIN'
      ? '/admin'
      : '/dashboard'
    : '/auth';

  return (
    <div ref={rootRef} className="min-h-screen grid-backdrop">
      {/* Hero Section */}
      <section className="relative mx-auto max-w-7xl px-4 pt-12 pb-16 sm:px-6 lg:pt-16">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="hero-stagger inline-flex items-center gap-2 rounded-full border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-3.5 py-1.5 text-xs font-medium text-[#22D3EE]">
              <Sparkles className="h-3.5 w-3.5" />
              AI-Powered Restaurant Operating System
            </div>

            <h1 className="hero-stagger font-display text-4xl font-extrabold leading-[1.05] sm:text-6xl">
              <span className="neon-text-gradient">One Platform.</span>
              <br />
              Every Table.
              <br />
              <span className="text-[#A78BFA]">Complete Control.</span>
            </h1>

            <p className="hero-stagger max-w-xl text-base leading-relaxed text-[#94A3B8] sm:text-lg">
              DineFlow synchronizes table-specific QR ordering, square-grid &amp; 3D live floor maps,
              multi-station Kitchen Display Systems, waiter service desks, split billing, recipe
              inventory, and real-time AI business intelligence in one unified platform.
            </p>

            <div className="hero-stagger flex flex-wrap gap-3">
              <Link
                to={primaryAction}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#22D3EE] px-6 py-3.5 text-sm font-semibold text-white shadow-xl shadow-[#7C3AED]/30 hover:scale-[1.02] transition"
              >
                {user ? 'Open Active Workspace' : 'Setup Your Restaurant'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/scan"
                className="inline-flex items-center gap-2 rounded-2xl border border-[#A78BFA]/30 bg-[#131C2E]/80 px-6 py-3.5 text-sm font-semibold text-[#EDE9FE] hover:border-[#22D3EE] transition"
              >
                <QrCode className="h-4 w-4 text-[#22D3EE]" />
                Open Table QR Menu
              </Link>
            </div>
          </div>

          <div className="hero-stagger lg:col-span-6">
            <div className="bento-card neon-glow relative overflow-hidden rounded-3xl p-3">
              <div className="flex items-center justify-between px-3 pt-2 pb-1 text-xs text-[#94A3B8]">
                <span className="font-subheading font-semibold text-[#EDE9FE]">
                  Interactive 3D Smart Floor Preview
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] text-[#22D3EE]">
                  <span className="h-2 w-2 rounded-full bg-[#22D3EE] pulse-ring" />
                  WebGL • Three.js
                </span>
              </div>
              <ThreeHeroScene />
            </div>
          </div>
        </div>
      </section>

      {/* Bento UI Architecture Grid */}
      <section className="bento-grid-section mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="mb-10 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="text-xs font-mono-num uppercase tracking-[0.22em] text-[#22D3EE]">
              Ecosystem Modules
            </span>
            <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
              Engineered as a Bento Command Grid
            </h2>
          </div>
          <p className="max-w-md text-sm text-[#94A3B8]">
            Zero hardcoded sample stats — every metric, floor state, KDS ticket, and AI insight is
            computed live from your database.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          <div className="bento-reveal bento-card rounded-3xl p-6 md:col-span-3">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#7C3AED]/20 text-[#A78BFA]">
              <Grid2X2 className="h-5 w-5" />
            </div>
            <h3 className="font-subheading text-xl font-bold text-white">
              Square-Grid &amp; 3D Interactive Floor Map
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
              Drag-and-drop table positioning, resize tables, manage multiple floors &amp; sections,
              assign waiters, and track independent Occupancy, Prep, Service, and Payment states in
              real time.
            </p>
          </div>

          <div className="bento-reveal bento-card rounded-3xl p-6 md:col-span-3">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#22D3EE]/15 text-[#22D3EE]">
              <QrCode className="h-5 w-5" />
            </div>
            <h3 className="font-subheading text-xl font-bold text-white">
              Cryptographically Signed Table QR Ordering
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
              Generate, download, and regenerate unique QR codes per table. Guests join shared table
              sessions without login, customize dishes, add more items, chat with staff, and split
              bills.
            </p>
          </div>

          <div className="bento-reveal bento-card rounded-3xl p-6 md:col-span-2">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F59E0B]/15 text-[#F59E0B]">
              <ChefHat className="h-5 w-5" />
            </div>
            <h3 className="font-subheading text-lg font-bold text-white">
              5-Station Kitchen Display
            </h3>
            <p className="mt-2 text-sm text-[#94A3B8]">
              Auto-routes dishes to Indian, Chinese, Continental, Beverage, and Dessert stations with
              live prep timers and ingredient unavailability alerts.
            </p>
          </div>

          <div className="bento-reveal bento-card rounded-3xl p-6 md:col-span-2">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#22C55E]/15 text-[#22C55E]">
              <CreditCard className="h-5 w-5" />
            </div>
            <h3 className="font-subheading text-lg font-bold text-white">
              Consolidated Split Billing
            </h3>
            <p className="mt-2 text-sm text-[#94A3B8]">
              Multi-order session bills with GST, service charge, coupons, UPI/Razorpay/Card/Cash,
              and equal, item-wise, or custom splitting.
            </p>
          </div>

          <div className="bento-reveal bento-card rounded-3xl p-6 md:col-span-2">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#A78BFA]/20 text-[#A78BFA]">
              <BrainCircuit className="h-5 w-5" />
            </div>
            <h3 className="font-subheading text-lg font-bold text-white">
              AI Forecast &amp; Q&amp;A Engine
            </h3>
            <p className="mt-2 text-sm text-[#94A3B8]">
              Demand forecasting, peak hour detection, smart recipe inventory reorder alerts, and
              natural-language reports grounded in verified DB records.
            </p>
          </div>

          <div className="bento-reveal bento-card rounded-3xl p-6 md:col-span-3">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#7C3AED]/20 text-[#22D3EE]">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="font-subheading text-lg font-bold text-white">
              Role-Based Waiter, Manager, Owner &amp; SaaS Portals
            </h3>
            <p className="mt-2 text-sm text-[#94A3B8]">
              Strict role isolation across Owner, Manager, Chef, Waiter, Customer, and Super Admin
              with restaurant-scoped multi-tenant data boundaries.
            </p>
          </div>

          <div className="bento-reveal bento-card rounded-3xl p-6 md:col-span-3">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#22D3EE]/15 text-[#A78BFA]">
              <Layers className="h-5 w-5" />
            </div>
            <h3 className="font-subheading text-lg font-bold text-white">
              Recipe-Linked Inventory &amp; P&amp;L Accounting
            </h3>
            <p className="mt-2 text-sm text-[#94A3B8]">
              Automatic single-deduction stock tracking per dish recipe, cancellation restoration,
              wastage tracking, and clear revenue vs. food cost vs. profit analytics.
            </p>
          </div>
        </div>
      </section>

      {/* End-to-End Synchronized Lifecycle */}
      <section className="workflow-section mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6">
        <div className="bento-card rounded-3xl p-8">
          <div className="mb-6 flex items-center gap-2 text-xs font-mono-num uppercase tracking-widest text-[#22D3EE]">
            <ShieldCheck className="h-4 w-4" />
            Real-Time Synchronized Dining Lifecycle
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { step: '01', title: 'Scan Table QR', desc: 'Backend verifies HMAC QR signature & opens isolated table session.' },
              { step: '02', title: 'Order & Route', desc: 'Items route to Indian, Chinese, Continental, Beverage & Dessert KDS.' },
              { step: '03', title: 'Serve & Assist', desc: 'Live prep status, waiter call alerts, and in-app table messaging.' },
              { step: '04', title: 'Pay & Clear', desc: 'Consolidated split bill, idempotent payment, and staff table clearance.' },
            ].map((item) => (
              <div
                key={item.step}
                className="workflow-step rounded-2xl border border-[#A78BFA]/15 bg-[#0B0F14]/70 p-5"
              >
                <span className="font-mono-num text-xs font-bold text-[#7C3AED]">{item.step}</span>
                <h4 className="mt-1 font-subheading text-base font-bold text-white">{item.title}</h4>
                <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
