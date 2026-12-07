"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Ban,
  BookOpen,
  Building2,
  CheckCircle2,
  Flame,
  PhoneCall,
  ShieldCheck,
  Volume2,
  VolumeX,
  Waves,
  Wind,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";
import { AwarenessItem } from "@/types";
import { getCitizenText, getLanguageMeta, getPageText } from "@/lib/i18n";

const HAZARD_GUIDES = [
  {
    id: "flood",
    en: "Floods & Rain",
    hi: "बाढ़ सुरक्षा",
    headerBg: "from-[#0A3D91] to-[#1565C0]",
    Icon: Waves,
    heroSteps: {
      during: [
        { en: "Move High: Climb to upper floor or safe shelter mound.", hi: "ऊँची जगह: छत या सुरक्षित राहत शिविर की ओर जाएँ।" },
        { en: "Shut Mains: Turn off main electricity & LPG regulator.", hi: "बिजली बंद: मेन स्विच व गैस सिलेंडर तुरंत बंद करें।" },
        { en: "Don't Wade: 6 inches of moving water can sweep you off feet.", hi: "बहते पानी में न उतरें: तेज़ बहाव में पैदल या वाहन न चलाएँ।" },
      ],
      before: [
        { en: "Pack Go-Bag: Keep medicines, torch, Aadhaar & dry food ready.", hi: "इमरजेंसी बैग: दवाइयाँ, टॉर्च, दस्तावेज़ व सूखा राशन तैयार रखें।" },
        { en: "Know Route: Check nearest elevated shelter on Safe Map.", hi: "रास्ता जानें: सुरक्षित नक्शे पर नज़दीकी शिविर पहले देख लें।" },
        { en: "Save 112: Keep phone charged & powerbank ready.", hi: "112 सेव रखें: मोबाइल व पावरबैंक पूरी तरह चार्ज रखें।" },
      ],
      after: [
        { en: "Boil Water: Drink only boiled or chlorinated water.", hi: "उबला पानी पिएँ: बाढ़ के बाद संक्रमण से बचने को पानी उबालें।" },
        { en: "Watch Wires: Stay away from wet switches & fallen poles.", hi: "करंट से बचें: भीगे स्विच व टूटे खंभों के पास न जाएँ।" },
        { en: "Check Stagnant Mud: Beware snakes & sharp debris.", hi: "सावधानी रखें: कीचड़ व गंदे पानी में साँप व काँच से बचें।" },
      ],
    },
    donts: [
      { en: "Do not walk or drive across flooded culverts or fast streams.", hi: "डूबे पुल या तेज़ बहते नाले को पार करने की कोशिश न करें।" },
      { en: "Do not touch wet electrical appliances or drowned transformers.", hi: "गीले बिजली उपकरणों या पानी में डूबे ट्रांसफार्मर को न छुएँ।" },
    ],
    aftermath: [
      { en: "Clean and disinfect wounds immediately; check elderly & livestock.", hi: "चोट साफ़ करें और बुज़ुर्गों व पशुओं के स्वास्थ्य की जाँच करें।" },
    ],
  },
  {
    id: "earthquake",
    en: "Earthquake",
    hi: "भूकंप सुरक्षा",
    headerBg: "from-[#E07B00] to-[#B45309]",
    Icon: Activity,
    heroSteps: {
      during: [
        { en: "DROP: Drop onto your hands and knees immediately.", hi: "झुकें (Drop): तुरंत घुटनों और हाथों के बल नीचे झुकें।" },
        { en: "COVER: Take shelter under a sturdy table; protect head & neck.", hi: "ढकें (Cover): मजबूत मेज के नीचे सिर व गर्दन ढककर छिपें।" },
        { en: "HOLD ON: Hold your shelter firmly until shaking stops completely.", hi: "पकड़ें (Hold On): झटके रुकने तक मेज या सहारे को मजबूती से पकड़े रहें।" },
      ],
      before: [
        { en: "Anchor Heavy Shelves: Fasten cupboards, TV & gas cylinders.", hi: "भारी सामान बाँधें: अलमारी, टीवी व सिलेंडर दीवार से सुरक्षित करें।" },
        { en: "Pick Safe Spot: Identify sturdy tables & open ground outside.", hi: "सुरक्षित जगह तय करें: मजबूत टेबल व बाहर खुला मैदान पहचानें।" },
        { en: "Keep Whistle Ready: Place torch, whistle & shoes near bed.", hi: "सीटी व टॉर्च रखें: बिस्तर के पास टॉर्च, सीटी और जूते रखें।" },
      ],
      after: [
        { en: "Exit Calmly: Use stairs after shaking stops; expect aftershocks.", hi: "शांत रहें: झटके थमने पर सीढ़ियों से बाहर खुले स्थान में जाएँ।" },
        { en: "Shut Gas Valve: Leave outdoors if you smell gas or see cracks.", hi: "गैस बंद करें: दरार या गैस की गंध आने पर तुरंत बाहर निकलें।" },
        { en: "Text, Don't Jam Calls: Use SMS or I-Am-Safe button for family.", hi: "कॉल जाम न करें: परिवार को सूचना देने हेतु SMS या चेक-इन उपयोग करें।" },
      ],
    },
    donts: [
      { en: "NEVER use elevators/lifts during or right after an earthquake.", hi: "भूकंप के समय या तुरंत बाद लिफ़्ट का उपयोग बिल्कुल न करें।" },
      { en: "Do NOT stand near glass windows, balconies, or exterior brick walls.", hi: "काँच की खिड़कियों, बालकनी या कमजोर दीवारों के पास खड़े न हों।" },
    ],
    aftermath: [
      { en: "Wait in open ground away from buildings and prepare for aftershocks.", hi: "इमारतों से दूर खुले मैदान में रहें और छोटे झटकों (Aftershocks) से सावधान रहें।" },
    ],
  },
  {
    id: "cyclone",
    en: "Cyclone & Storm",
    hi: "चक्रवात व तूफ़ान",
    headerBg: "from-[#00838F] to-[#0E7490]",
    Icon: Wind,
    heroSteps: {
      during: [
        { en: "Stay Inside: Shelter in a windowless interior hallway/room.", hi: "अंदर रहें: खिड़कियों से दूर घर के सबसे अंदरूनी कमरे में रहें।" },
        { en: "Avoid Calm Eye Trap: Winds roar back even stronger after sudden calm.", hi: "अचानक शांति से धोखा न खाएँ: आँधी दोबारा तेज़ी से लौट सकती है।" },
        { en: "Keep Radio/Alerts On: Listen to official shelter advisories.", hi: "अलर्ट सुनते रहें: मौसम विभाग व प्रशासन की घोषणा का पालन करें।" },
      ],
      before: [
        { en: "Reinforce Windows: Clear loose tin sheets, pots & branches outside.", hi: "मजबूती करें: छत से टीन शेड, गमले व ढीली चीज़ें हटा दें।" },
        { en: "Evacuate Coastal Lowlands: Reach cyclone shelter before winds peak.", hi: "समय पर निकलें: हवा तेज़ होने से पहले तटीय या कच्चे घर छोड़ दें।" },
        { en: "Store Water: Fill clean drinking water for 72 hours.", hi: "पानी स्टोर करें: कम से कम 3 दिन का साफ पीने का पानी भर लें।" },
      ],
      after: [
        { en: "Wait for All-Clear: Do not step out until authorities declare safe.", hi: "घोषणा का इंतज़ार करें: प्रशासन द्वारा सुरक्षित घोषित होने पर ही निकलें।" },
        { en: "Avoid Loose Wires: Stay 10m clear of snapped trees and cables.", hi: "तारों से दूर रहें: गिरे पेड़ों व बिजली के तारों से 10 मीटर दूरी रखें।" },
        { en: "Ventilate Generators: Never run fuel generators indoors.", hi: "धुएँ से बचें: बंद कमरे में जनरेटर या अँगीठी कभी न चलाएँ।" },
      ],
    },
    donts: [
      { en: "Do not open doors during the eye of the storm; winds reverse violently.", hi: "तूफ़ान के बीच अचानक हवा रुकने पर बाहर न निकलें।" },
      { en: "Do not tie livestock inside unsafe tin-roof sheds during peak gale.", hi: "तेज़ आँधी के समय टीन शेड के नीचे पशुओं को न बाँधें।" },
    ],
    aftermath: [
      { en: "Check roof structural damage before re-entering and report downed powerlines.", hi: "घर में लौटने से पहले छत व दीवार जाँचें और टूटे तार की रिपोर्ट करें।" },
    ],
  },
  {
    id: "fire",
    en: "Fire Safety",
    hi: "आग सुरक्षा",
    headerBg: "from-[#C81E2E] to-[#9E1622]",
    Icon: Flame,
    heroSteps: {
      during: [
        { en: "Stay Low: Crawl underneath thick smoke where air is clearer.", hi: "नीचे झुककर चलें: धुएँ से बचने को ज़मीन के पास रेंगकर बाहर निकलें।" },
        { en: "Stop-Drop-Roll: If clothes catch fire, roll on the floor.", hi: "रुकें-लेटें-लुढ़कें: कपड़ों में आग लगे तो भागें नहीं, ज़मीन पर लुढ़कें।" },
        { en: "Touch Door First: Check knob with back of hand before opening.", hi: "दरवाज़ा जाँचें: खोलने से पहले हाथ के पिछले हिस्से से गर्मी परखें।" },
      ],
      before: [
        { en: "Clear Exits: Never lock emergency stairs or block corridors.", hi: "रास्ता खुला रखें: सीढ़ियों और निकास द्वार पर कोई सामान न रखें।" },
        { en: "Check LPG Hose: Inspect cylinder regulator & wiring regularly.", hi: "गैस व तार जाँचें: गैस पाइप व बिजली के शॉर्ट-सर्किट की नियमित जाँच करें।" },
        { en: "Practice Exit Plan: Teach every child two exit routes.", hi: "बच्चों को सिखाएँ: घर के सभी सदस्यों को बाहर निकलने का रास्ता बताएँ।" },
      ],
      after: [
        { en: "Stay Out: Never re-enter a burned structure for belongings.", hi: "वापस न जाएँ: सामान लेने के लिए जली हुई इमारत में दोबारा न घुसें।" },
        { en: "Cool Minor Burns: Run cool (not icy) water for 10+ minutes.", hi: "ठंडा पानी डालें: जलने पर बर्फ़ नहीं, 10 मिनट सामान्य ठंडा पानी डालें।" },
        { en: "Wait for Fire Squad: Let firefighters check hotspots first.", hi: "दमकल की सुनें: फायर ब्रिगेड की जाँच के बाद ही अंदर प्रवेश करें।" },
      ],
    },
    donts: [
      { en: "Never throw water on grease, oil, or live electrical fires.", hi: "तेल, घी या बिजली से लगी आग पर पानी कभी न डालें।" },
      { en: "Never use lifts or hide inside bathrooms/closets during a fire.", hi: "आग लगने पर लिफ़्ट का उपयोग न करें और न ही बाथरूम में छिपें।" },
    ],
    aftermath: [
      { en: "Seek medical care immediately if anyone inhaled thick black smoke.", hi: "काला धुआँ साँस में गया हो तो तुरंत डॉक्टर या एम्बुलेंस (108/112) को दिखाएँ।" },
    ],
  },
];

export default function AwarenessPage() {
  const { locale, language, selectedDistrict } = useApp();
  const isEn = locale === "en";
  const ct = getCitizenText(locale);
  const pt = getPageText(locale);

  const hazardNames: Record<string, string> = {
    flood: pt.floodChip,
    earthquake: pt.quakeChip,
    cyclone: pt.cycloneChip,
    fire: pt.fireChip,
  };

  const [selectedHazard, setSelectedHazard] = useState<string>("earthquake");
  const [selectedStage, setSelectedStage] = useState<"before" | "during" | "after">("during");
  const [apiContent, setApiContent] = useState<AwarenessItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [markedSafeAt, setMarkedSafeAt] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hz = new URLSearchParams(window.location.search).get("hazard");
    if (hz && HAZARD_GUIDES.some((g) => g.id === hz.toLowerCase())) {
      setSelectedHazard(hz.toLowerCase());
    }
    const sc = localStorage.getItem("cap_safety_checkin");
    if (sc) setMarkedSafeAt(sc);
  }, []);

  useEffect(() => {
    async function loadAwareness() {
      setLoading(true);
      try {
        const items = await api.getAwareness(selectedHazard, selectedStage, language);
        setApiContent(Array.isArray(items) ? items : []);
      } catch {
        setApiContent([]);
      } finally {
        setLoading(false);
      }
    }
    loadAwareness();
  }, [selectedHazard, selectedStage, language]);

  const activeGuide = HAZARD_GUIDES.find((g) => g.id === selectedHazard) || HAZARD_GUIDES[0];
  const HeaderIcon = activeGuide.Icon;
  const heroSteps = activeGuide.heroSteps[selectedStage];

  const handleSpeakGuide = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const lines = [
      ...heroSteps.map((s) => (isEn ? s.en : s.hi)),
      ...activeGuide.donts.map((d) => (isEn ? d.en : d.hi)),
    ].join(". ");
    const utt = new SpeechSynthesisUtterance(lines);
    utt.lang = getLanguageMeta(locale).speechLang;
    utt.rate = 0.95;
    utt.onend = () => setSpeaking(false);
    utt.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utt);
  };

  const handleMarkSafe = () => {
    const ts = new Date().toISOString();
    setMarkedSafeAt(ts);
    try {
      localStorage.setItem("cap_safety_checkin", ts);
      localStorage.setItem("cap_safety_checkin_district", selectedDistrict?.name || "District");
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F6FC] text-[#0F1F3D] pb-24 lg:pb-10">
      <div className="max-w-4xl mx-auto px-3 sm:px-6 pt-3 sm:pt-6 space-y-4">
        {/* Screen 11 Colored Header Card + Listen CTA */}
        <div
          className={`rounded-[24px] bg-gradient-to-br ${activeGuide.headerBg} text-white p-5 sm:p-6 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
        >
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-extrabold uppercase">
              <BookOpen className="w-3.5 h-3.5" />
              NDMA Action Guide
            </span>
            <h1 className="text-xl sm:text-2xl font-black flex items-center gap-2">
              <HeaderIcon className="w-6 h-6 shrink-0" />
              <span>{pt.guidesPageTitle} — {hazardNames[activeGuide.id] || activeGuide.en}</span>
            </h1>
            <p className="text-xs sm:text-sm text-white/90">
              {pt.dosTitle} · {pt.neverDoTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSpeakGuide}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-white text-[#0F1F3D] font-extrabold text-xs sm:text-sm shadow-md hover:bg-[#F4F7FC]"
          >
            {speaking ? <VolumeX className="w-4 h-4 text-[#C81E2E]" /> : <Volume2 className="w-4 h-4 text-[#0A3D91]" />}
            <span>{speaking ? pt.stopAudioBtn : pt.listenGuideBtn}</span>
          </button>
        </div>

        {/* Hazard Selector Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {HAZARD_GUIDES.map((g) => {
            const Icon = g.Icon;
            const active = g.id === selectedHazard;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedHazard(g.id)}
                className={`p-3 rounded-2xl border flex items-center gap-2.5 text-left transition-all ${
                  active
                    ? "bg-[#0A3D91] text-white border-[#0A3D91] shadow-sm"
                    : "bg-white text-[#0F1F3D] border-[#D9E2EF] hover:bg-[#EBF2FB]"
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="text-xs font-extrabold">{hazardNames[g.id] || g.en}</span>
              </button>
            );
          })}
        </div>

        {/* Chronological Stage Selector: Before / During / After */}
        <div className="civic-card p-1.5 grid grid-cols-3 gap-1.5">
          {(
            [
              { id: "before", label: `1. ${pt.stageBefore}`, activeCls: "bg-[#0A3D91] text-white" },
              { id: "during", label: `2. ${pt.stageDuring}`, activeCls: "bg-[#C81E2E] text-white" },
              { id: "after", label: `3. ${pt.stageAfter}`, activeCls: "bg-[#17703D] text-white" },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setSelectedStage(st.id)}
              className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-extrabold transition-colors ${
                selectedStage === st.id ? st.activeCls : "text-[#3B4C66] hover:bg-[#F4F7FC]"
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {/* Action-First 1-2-3 Hero Step Cards (Screen 11) */}
        <div className="civic-card p-4 sm:p-5 space-y-3">
          <h2 className="text-sm sm:text-base font-black text-[#0F1F3D] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#17703D]" />
            <span>{pt.dosTitle}</span>
          </h2>

          <div className="space-y-2.5">
            {heroSteps.map((step, i) => (
              <div
                key={i}
                className="rounded-2xl bg-[#F4F7FC] border border-[#D9E2EF] p-3.5 flex items-start gap-3"
              >
                <span className="w-8 h-8 rounded-full bg-[#0A3D91] text-white font-black text-sm flex items-center justify-center shrink-0">
                  {i + 1}
                </span>
                <p className="text-sm sm:text-base font-bold text-[#0F1F3D] leading-snug pt-0.5">
                  {isEn ? step.en : step.hi}
                </p>
              </div>
            ))}
          </div>

          {/* Official NDMA database instructions if populated */}
          {!loading && apiContent.length > 0 && (
            <div className="pt-3 border-t border-[#E6EEF9] space-y-2">
              <p className="text-xs font-extrabold text-[#5A6B86] uppercase tracking-wider">
                {isEn ? "Detailed NDMA Protocol Checklist" : "विस्तृत NDMA सुरक्षा सूची"}
              </p>
              {apiContent.map((item) => (
                <div key={item.id} className="space-y-1.5">
                  <h3 className="text-xs font-black text-[#0A3D91]">{item.title}</h3>
                  <ul className="space-y-1.5">
                    {item.instructions.map((ins, idx) => (
                      <li
                        key={idx}
                        className="text-xs sm:text-sm text-[#3B4C66] bg-white border border-[#D9E2EF] rounded-xl px-3 py-2 flex items-start gap-2"
                      >
                        <span className="font-black text-[#0A3D91]">{idx + 1}.</span>
                        <span>{ins}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Red DO NOT Card (#FDECEE) + Green Aftermath Card (#E8F6EE) matching Screen 11 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          <div className="rounded-[20px] bg-[#FDECEE] border border-[#F5C2C7] p-4 space-y-2.5">
            <h3 className="text-sm font-black text-[#9E1622] flex items-center gap-2">
              <Ban className="w-5 h-5 text-[#C81E2E]" />
              <span>{pt.neverDoTitle}</span>
            </h3>
            <ul className="space-y-2">
              {activeGuide.donts.map((d, idx) => (
                <li key={idx} className="text-xs sm:text-sm font-semibold text-[#7A101B] flex items-start gap-2">
                  <span className="font-black text-[#C81E2E]">✕</span>
                  <span>{isEn ? d.en : d.hi}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[20px] bg-[#E8F6EE] border border-[#BBE4CB] p-4 space-y-2.5">
            <h3 className="text-sm font-black text-[#145C32] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#17703D]" />
              <span>{isEn ? "Aftermath & Recovery" : "झटके/आफ़त के बाद"}</span>
            </h3>
            <ul className="space-y-2">
              {activeGuide.aftermath.map((a, idx) => (
                <li key={idx} className="text-xs sm:text-sm font-semibold text-[#184E2F] flex items-start gap-2">
                  <span className="font-black text-[#17703D]">✓</span>
                  <span>{isEn ? a.en : a.hi}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Screen 11 50/50 Bottom Family Check-In Actions */}
        <div className="civic-card p-4 space-y-3">
          {markedSafeAt && (
            <div className="rounded-xl bg-[#E8F6EE] border border-[#17703D]/40 px-3.5 py-2 text-xs font-extrabold text-[#17703D] flex items-center justify-between">
              <span>
                ✓{" "}
                {isEn
                  ? "Marked Safe on your device Safe Pass"
                  : "आपके सेफ़ पास पर 'सुरक्षित' दर्ज हो गया"}
              </span>
              <span>{new Date(markedSafeAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleMarkSafe}
              className="civic-safe-btn py-3.5 px-3 text-xs sm:text-sm flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{pt.iAmSafeBtn}</span>
            </button>
            <Link
              href="/report"
              className="civic-sos py-3.5 px-3 text-xs sm:text-sm flex items-center justify-center gap-1.5"
            >
              <PhoneCall className="w-4 h-4 shrink-0" />
              <span>{ct.sosCta}</span>
            </Link>
          </div>

          <div className="pt-2 border-t border-[#E6EEF9] flex items-center justify-between text-[11px] text-[#5A6B86]">
            <span className="flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5" />
              NDMA / District Disaster Guidelines
            </span>
            <Link href="/gaon-suvidha" className="text-[#0A3D91] font-extrabold hover:underline">
              {isEn ? "Open Family Safe Pass →" : "परिवार सेफ़ पास देखें →"}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
