"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ShieldAlert,
  MapPin,
  Compass,
  Menu,
  X,
  Globe2,
  User,
  LogOut,
  MessageSquareHeart,
  Tractor,
  PhoneCall,
  ChevronDown,
  ClipboardList,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api, PORTAL_MODE } from "@/lib/api";
import { getCitizenText, getLanguageMeta, getPageText } from "@/lib/i18n";
import { BrandMark } from "@/components/icons";

export default function Navbar() {
  const pathname = usePathname();
  const isAdminPortal = PORTAL_MODE === "admin";
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [citizenUser, setCitizenUser] = useState<{ email: string; role: string } | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const {
    states,
    districts,
    selectedStateId,
    selectedDistrict,
    language,
    locale,
    isLocating,
    setSelectedStateId,
    setSelectedDistrict,
    setLanguage,
    setLanguageModalOpen,
    detectLocation,
    userLocation,
    isLiveGps,
  } = useApp();

  const t = getCitizenText(locale);
  const pt = getPageText(locale);
  const langMeta = getLanguageMeta(locale);

  useEffect(() => {
    if (isAdminPortal) return;
    const token = api.getToken();
    if (!token) return;
    api
      .getMe()
      .then((me) => {
        if (me?.email) setCitizenUser({ email: me.email, role: me.role });
      })
      .catch(() => {
        api.setToken(null);
      });
  }, [isAdminPortal]);

  const handleCitizenAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      if (authMode === "register") {
        await api.register({ email: authEmail, full_name: authName || "Citizen User", password: authPassword });
      }
      const res = await api.login(authEmail, authPassword);
      setCitizenUser({ email: res.email, role: res.role });
      setAuthModalOpen(false);
      setAuthPassword("");
      window.location.reload();
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCitizenLogout = async () => {
    await api.logout();
    setCitizenUser(null);
    window.location.reload();
  };

  const filteredDistricts = selectedStateId
    ? districts.filter((d) => d.state_id === selectedStateId)
    : districts;

  // =========================================================================
  // ADMIN / GOVERNMENT PORTAL HEADER (Port 3001) - Preserved Dark Command Theme
  // =========================================================================
  if (isAdminPortal) {
    return (
      <header className="sticky top-0 z-50 bg-[#0b0d11]/95 backdrop-blur border-b border-[#2a3039] text-[#e9ebef] shadow-md">
        <div className="bg-indigo-950/90 border-b border-indigo-800/70 text-indigo-100 text-[11px] font-semibold">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 truncate">
              <ShieldAlert className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
              <span className="truncate">
                RESTRICTED GOVERNMENT PORTAL — Authorized Emergency Officers &amp; Administrators Only
              </span>
            </div>
            <span className="shrink-0 text-[10px] bg-indigo-900/90 border border-indigo-700 px-2 py-0.5 rounded font-mono tracking-wider text-indigo-100">
              GOVT COMMAND :3001
            </span>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4 h-16">
            <Link href="/officer" className="flex items-center gap-3 whitespace-nowrap shrink-0">
              <BrandMark size={32} />
              <div>
                <span className="font-semibold text-[15px] tracking-[0.08em] block leading-tight text-white">
                  APAT-RAKSHAK
                </span>
                <span className="text-[11px] text-[#8590a0] font-medium block leading-tight">
                  Government Command &amp; Operations
                </span>
              </div>
            </Link>

            <div className="flex items-center gap-2.5">
              <div className="hidden lg:flex items-center gap-2 bg-[#12151a] px-2.5 h-9 rounded-lg border border-[#2a3039]">
                <select
                  aria-label="Select State"
                  value={selectedStateId || ""}
                  onChange={(e) => {
                    const sId = parseInt(e.target.value);
                    setSelectedStateId(sId);
                    const matching = districts.filter((d) => d.state_id === sId);
                    if (matching.length > 0) setSelectedDistrict(matching[0]);
                  }}
                  className="bg-[#0b0d11] h-7 text-xs text-slate-200 border border-[#2a3039] rounded px-2 focus:outline-none focus:border-orange-500"
                >
                  {states.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <select
                  aria-label="Select District"
                  value={selectedDistrict?.id || ""}
                  onChange={(e) => {
                    const d = districts.find((dist) => dist.id === parseInt(e.target.value));
                    if (d) setSelectedDistrict(d);
                  }}
                  className="bg-[#0b0d11] h-7 text-xs font-semibold text-white border border-[#2a3039] rounded px-2 focus:outline-none focus:border-orange-500"
                >
                  {filteredDistricts.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setLanguage(language === "en" ? "hi" : "en")}
                className="h-9 text-xs font-semibold px-3 rounded-lg bg-[#12151a] hover:bg-[#1a1e25] border border-[#2a3039] text-indigo-300 transition whitespace-nowrap"
              >
                {language === "en" ? "हिन्दी" : "English"}
              </button>
              <Link
                href="/officer"
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold bg-indigo-950/90 hover:bg-indigo-900/80 text-indigo-200 border border-indigo-700/80 whitespace-nowrap transition"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Command Center</span>
              </Link>
            </div>
          </div>
        </div>
      </header>
    );
  }

  // =========================================================================
  // CITIZEN PORTAL HEADER (Port 3000 & Mobile) - Clean High-Contrast Civic UI
  // =========================================================================
  const primaryNavLinks = [
    { href: "/", label: t.navHome },
    { href: "/map", label: t.navMap },
    { href: "/alerts", label: t.navAlerts },
    { href: "/report", label: t.navReport },
  ];

  const resourceLinks = [
    { href: "/awareness", label: t.navGuides, Icon: Compass },
    { href: "/gaon-suvidha", label: t.navGaon, Icon: Tractor },
    { href: "/mitra", label: t.navMitra, Icon: MessageSquareHeart },
    { href: "/reports/my", label: pt.navMyRequests, Icon: ClipboardList },
  ];

  const isResourceActive = resourceLinks.some((r) => pathname.startsWith(r.href));

  return (
    <header className="sticky top-0 z-50 bg-[#0A3D91] text-white shadow-md">
      {/* Desktop Web Header */}
      <div className="hidden lg:block">
        <div className="max-w-[1240px] mx-auto px-4 xl:px-6 py-2.5 flex items-center gap-2.5 xl:gap-4 min-w-0">
          <Link href="/" className="flex items-center gap-2.5 shrink-0 min-w-0">
            <div className="bg-white/15 p-2 rounded-xl text-white">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight block leading-none text-white">
                {t.brandName}
              </span>
              <span className="text-[11px] text-blue-100/85 block mt-0.5 hidden xl:block">
                {t.brandSubtitle}
              </span>
            </div>
          </Link>

          <nav aria-label="Primary navigation" className="flex items-center gap-1 flex-1 min-w-0 ml-1 xl:ml-3">
            {primaryNavLinks.map((link) => {
              const isActive = pathname === link.href || (link.href !== "/" && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`px-3 xl:px-3.5 py-2 rounded-full text-xs xl:text-sm font-semibold transition whitespace-nowrap ${
                    isActive
                      ? "bg-white text-[#0A3D91] shadow-sm"
                      : "text-white/90 hover:bg-white/15 hover:text-white"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}

            <div
              className="relative"
              onMouseLeave={() => setResourcesOpen(false)}
            >
              <button
                type="button"
                aria-expanded={resourcesOpen}
                onClick={() => setResourcesOpen((prev) => !prev)}
                className={`px-3 xl:px-3.5 py-2 rounded-full text-xs xl:text-sm font-semibold transition whitespace-nowrap inline-flex items-center gap-1 ${
                  isResourceActive
                    ? "bg-white text-[#0A3D91] shadow-sm"
                    : "text-white/90 hover:bg-white/15 hover:text-white"
                }`}
              >
                <span>{pt.navResources}</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {resourcesOpen && (
                <div className="absolute left-0 top-full pt-1.5 w-56 z-[60]">
                  <div className="bg-white text-[#0F1F3D] rounded-2xl border border-[#DCE4F0] shadow-xl py-1.5 overflow-hidden">
                    {resourceLinks.map(({ href, label, Icon }) => {
                      const active = pathname.startsWith(href);
                      return (
                        <Link
                          key={href}
                          href={href}
                          onClick={() => setResourcesOpen(false)}
                          className={`flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold transition ${
                            active
                              ? "bg-[#E6F0FF] text-[#0A3D91]"
                              : "hover:bg-[#F2F6FC] text-[#0F1F3D]"
                          }`}
                        >
                          <Icon className="w-4 h-4 text-[#0A3D91] shrink-0" />
                          <span className="truncate">{label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* State, District & GPS selector pill */}
          <div className="flex items-center gap-1 bg-white/15 rounded-full px-2.5 py-1 min-h-[42px] shrink-0">
            <MapPin className="w-4 h-4 text-blue-100 shrink-0" />
            <select
              aria-label={pt.selectStateLabel}
              value={selectedStateId || ""}
              onChange={(e) => {
                const sId = parseInt(e.target.value);
                setSelectedStateId(sId);
                const matching = districts.filter((d) => d.state_id === sId);
                if (matching.length > 0) setSelectedDistrict(matching[0]);
              }}
              className="hidden xl:block bg-transparent text-xs font-semibold text-blue-100 border-0 focus:ring-0 cursor-pointer max-w-[95px] truncate"
            >
              {states.map((s) => (
                <option key={s.id} value={s.id} className="text-[#0F1F3D] bg-white">
                  {s.name}
                </option>
              ))}
            </select>
            <span className="hidden xl:inline text-white/40 text-xs">/</span>
            <select
              aria-label={pt.selectDistrictLabel}
              value={selectedDistrict?.id || ""}
              onChange={(e) => {
                const d = districts.find((dist) => dist.id === parseInt(e.target.value));
                if (d) setSelectedDistrict(d);
              }}
              className="bg-transparent text-xs font-bold text-white border-0 focus:ring-0 cursor-pointer pr-2 max-w-[110px] truncate"
            >
              {filteredDistricts.map((d) => (
                <option key={d.id} value={d.id} className="text-[#0F1F3D] bg-white">
                  {d.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={detectLocation}
              disabled={isLocating}
              aria-label={pt.allowGpsBtn}
              title={
                userLocation
                  ? `${pt.coordsLabel}: ${userLocation.lat.toFixed(4)}, ${userLocation.lon.toFixed(4)}`
                  : pt.allowGpsBtn
              }
              className="p-1.5 rounded-full hover:bg-white/20 text-white transition"
            >
              <Compass className={`w-4 h-4 ${isLocating ? "animate-spin" : isLiveGps ? "text-[#86EFAC]" : ""}`} />
            </button>
          </div>

          {/* 12-Language Selector Trigger */}
          <button
            type="button"
            onClick={() => setLanguageModalOpen(true)}
            className="bg-white/20 hover:bg-white/30 text-white rounded-full px-3 py-2 min-h-[42px] text-xs xl:text-sm font-semibold flex items-center gap-1.5 transition shrink-0"
          >
            <Globe2 className="w-4 h-4" />
            <span>{langMeta.nativeName} ▾</span>
          </button>

          {/* Citizen Sign In / Out White Pill Button */}
          {citizenUser ? (
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/reports/my"
                className="bg-white/15 hover:bg-white/25 text-white rounded-full px-3 py-2 min-h-[44px] text-xs font-bold flex items-center gap-1.5"
              >
                <User className="w-4 h-4" aria-hidden="true" />
                <span className="hidden xl:inline">{t.navMe}</span>
                <span className="sr-only xl:hidden">{t.navMe}</span>
              </Link>
              <button
                type="button"
                onClick={handleCitizenLogout}
                title={citizenUser.email}
                className="bg-white hover:bg-blue-50 text-[#0A3D91] rounded-full px-3.5 py-2 min-h-[44px] text-xs xl:text-sm font-bold flex items-center gap-1.5 transition shadow-sm"
              >
                <LogOut className="w-4 h-4" />
                <span>{t.signOutBtn}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="bg-white hover:bg-blue-50 text-[#0A3D91] rounded-full px-3.5 xl:px-5 py-2 min-h-[44px] text-xs xl:text-sm font-bold transition shadow-sm shrink-0 whitespace-nowrap"
            >
              {t.loginBtn}
            </button>
          )}
        </div>
      </div>

      {/* Mobile Header (matching 01_Home.html top row: Language Pill + Location Selector + Menu) */}
      <div className="lg:hidden px-3 py-2.5 flex items-center justify-between gap-2 min-w-0">
        <button
          type="button"
          onClick={() => setLanguageModalOpen(true)}
          className="bg-white/20 hover:bg-white/30 text-white rounded-full px-3 py-2 min-h-[44px] text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          <Globe2 className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-[84px]">{langMeta.nativeName}</span>
        </button>

        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={detectLocation}
            disabled={isLocating}
            aria-label="Detect GPS location"
            title={userLocation ? `GPS: ${userLocation.lat.toFixed(4)}, ${userLocation.lon.toFixed(4)}` : "Detect GPS"}
            className="p-2 rounded-full bg-white/15 text-white min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
          >
            <Compass className={`w-4 h-4 ${isLocating ? "animate-spin" : isLiveGps ? "text-[#86EFAC]" : ""}`} />
          </button>

          <select
            aria-label="Select District"
            value={selectedDistrict?.id || ""}
            onChange={(e) => {
              const d = districts.find((dist) => dist.id === parseInt(e.target.value));
              if (d) setSelectedDistrict(d);
            }}
            className="bg-transparent text-xs font-bold text-white border-0 focus:ring-0 max-w-[96px] truncate cursor-pointer"
          >
            {filteredDistricts.map((d) => (
              <option key={d.id} value={d.id} className="text-[#0F1F3D] bg-white">
                {d.name} ▾
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle Menu"
            className="min-w-[44px] min-h-[44px] rounded-full bg-white/15 flex items-center justify-center text-white shrink-0"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Secondary Slide-Down Drawer (AI Mitra, Gaon Suvidha, Guides, SOS 112, Login) */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white text-[#0F1F3D] border-b border-[#DCE4F0] px-4 py-4 space-y-3 shadow-xl">
          <div className="flex items-center justify-between gap-2 bg-[#F2F6FC] p-3 rounded-2xl border border-[#DCE4F0]">
            <span className="text-xs font-bold text-[#51607A]">State:</span>
            <select
              aria-label="Select State"
              value={selectedStateId || ""}
              onChange={(e) => {
                const sId = parseInt(e.target.value);
                setSelectedStateId(sId);
                const matching = districts.filter((d) => d.state_id === sId);
                if (matching.length > 0) setSelectedDistrict(matching[0]);
              }}
              className="flex-1 bg-white text-sm font-semibold text-[#0F1F3D] border border-[#DCE4F0] rounded-xl px-3 py-2"
            >
              {states.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/mitra"
              onClick={() => setMobileMenuOpen(false)}
              className="bg-[#E6F0FF] text-[#0A3D91] rounded-2xl p-3 font-bold text-sm flex items-center gap-2 min-h-[48px]"
            >
              <MessageSquareHeart className="w-4 h-4" />
              <span>{t.navMitra}</span>
            </Link>
            <Link
              href="/gaon-suvidha"
              onClick={() => setMobileMenuOpen(false)}
              className="bg-[#F2F6FC] border border-[#DCE4F0] text-[#0F1F3D] rounded-2xl p-3 font-bold text-sm flex items-center gap-2 min-h-[48px]"
            >
              <Tractor className="w-4 h-4 text-[#E07B00]" />
              <span>{t.navGaon}</span>
            </Link>
            <Link
              href="/awareness"
              onClick={() => setMobileMenuOpen(false)}
              className="bg-[#F2F6FC] border border-[#DCE4F0] text-[#0F1F3D] rounded-2xl p-3 font-bold text-sm flex items-center gap-2 min-h-[48px]"
            >
              <Compass className="w-4 h-4 text-[#17703D]" />
              <span>{t.navGuides}</span>
            </Link>
            <a
              href="tel:112"
              className="bg-[#FDECEE] border border-[#C81E2E]/30 text-[#C81E2E] rounded-2xl p-3 font-bold text-sm flex items-center gap-2 min-h-[48px]"
            >
              <PhoneCall className="w-4 h-4" />
              <span>{t.call112}</span>
            </a>
          </div>

          {citizenUser ? (
            <button
              type="button"
              onClick={handleCitizenLogout}
              className="w-full min-h-[48px] rounded-2xl bg-[#F2F6FC] border border-[#DCE4F0] text-[#0F1F3D] font-bold text-sm flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4 text-[#C81E2E]" />
              <span>{t.signOutBtn} ({citizenUser.email})</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setAuthModalOpen(true);
              }}
              className="w-full min-h-[48px] rounded-2xl bg-[#0A3D91] text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <User className="w-4 h-4" />
              <span>{t.loginBtn}</span>
            </button>
          )}
        </div>
      )}

      {/* Citizen Login / Registration Modal (Light Civic Design) */}
      {authModalOpen && (
        <div className="fixed inset-0 z-[100] bg-[#0F1F3D]/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-[#0F1F3D] border border-[#DCE4F0] rounded-[22px] max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#DCE4F0] pb-3">
              <h3 className="text-lg font-bold text-[#0F1F3D] flex items-center gap-2">
                <User className="w-5 h-5 text-[#0A3D91]" />
                <span>{authMode === "login" ? pt.signInTitle : pt.createAccountTitle}</span>
              </h3>
              <button
                type="button"
                aria-label={pt.closeBtn}
                onClick={() => setAuthModalOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-full hover:bg-[#F2F6FC] text-[#51607A] font-bold"
              >
                ✕
              </button>
            </div>
            {authError && (
              <div className="bg-[#FDECEE] border border-[#C81E2E]/40 p-3 rounded-xl text-xs font-semibold text-[#C81E2E]">
                {authError}
              </div>
            )}
            <form onSubmit={handleCitizenAuth} className="space-y-3">
              {authMode === "register" && (
                <input
                  type="text"
                  required
                  placeholder={pt.fullNamePlaceholder}
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  className="w-full bg-[#F2F6FC] border border-[#DCE4F0] rounded-xl px-3.5 py-2.5 text-sm text-[#0F1F3D]"
                />
              )}
              <input
                type="email"
                required
                placeholder={pt.emailPlaceholder}
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="w-full bg-[#F2F6FC] border border-[#DCE4F0] rounded-xl px-3.5 py-2.5 text-sm text-[#0F1F3D]"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder={pt.passwordPlaceholder}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full bg-[#F2F6FC] border border-[#DCE4F0] rounded-xl px-3.5 py-2.5 text-sm text-[#0F1F3D]"
              />
              <button
                type="submit"
                disabled={authLoading}
                className="w-full min-h-[48px] bg-[#0A3D91] hover:bg-[#083075] disabled:opacity-50 text-white font-bold rounded-xl text-sm transition"
              >
                {authLoading ? "..." : authMode === "login" ? t.loginBtn : pt.createAccountTitle}
              </button>
            </form>
            <div className="text-center text-xs text-[#51607A] pt-1">
              {authMode === "login" ? (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("register");
                    setAuthError(null);
                  }}
                  className="text-[#0A3D91] font-bold hover:underline"
                >
                  {pt.switchToRegister}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError(null);
                  }}
                  className="text-[#0A3D91] font-bold hover:underline"
                >
                  {pt.switchToLogin}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
