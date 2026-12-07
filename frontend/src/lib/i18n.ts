export type SupportedLocale =
  | "hi"
  | "pa"
  | "en"
  | "mr"
  | "bn"
  | "ta"
  | "te"
  | "gu"
  | "kn"
  | "ml"
  | "or"
  | "ur";

export interface LanguageOption {
  code: SupportedLocale;
  nativeName: string;
  englishName: string;
  speechLang: string;
  rtl?: boolean;
  aliases: string[];
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "hi", nativeName: "हिन्दी", englishName: "Hindi", speechLang: "hi-IN", aliases: ["hindi", "हिन्दी", "हिंदी", "hi"] },
  { code: "pa", nativeName: "ਪੰਜਾਬੀ", englishName: "Punjabi", speechLang: "pa-IN", aliases: ["punjabi", "ਪੰਜਾਬੀ", "पंजाबी", "pa"] },
  { code: "en", nativeName: "English", englishName: "English", speechLang: "en-IN", aliases: ["english", "angrezi", "अंग्रेजी", "अंग्रेज़ी", "en"] },
  { code: "mr", nativeName: "मराठी", englishName: "Marathi", speechLang: "mr-IN", aliases: ["marathi", "मराठी", "mr"] },
  { code: "bn", nativeName: "বাংলা", englishName: "Bengali", speechLang: "bn-IN", aliases: ["bengali", "bangla", "বাংলা", "बंगाली", "bn"] },
  { code: "ta", nativeName: "தமிழ்", englishName: "Tamil", speechLang: "ta-IN", aliases: ["tamil", "தமிழ்", "तमिल", "ta"] },
  { code: "te", nativeName: "తెలుగు", englishName: "Telugu", speechLang: "te-IN", aliases: ["telugu", "తెలుగు", "तेलुगु", "te"] },
  { code: "gu", nativeName: "ગુજરાતી", englishName: "Gujarati", speechLang: "gu-IN", aliases: ["gujarati", "ગુજરાતી", "गुजराती", "gu"] },
  { code: "kn", nativeName: "ಕನ್ನಡ", englishName: "Kannada", speechLang: "kn-IN", aliases: ["kannada", "ಕನ್ನಡ", "कन्नड़", "kn"] },
  { code: "ml", nativeName: "മലയാളം", englishName: "Malayalam", speechLang: "ml-IN", aliases: ["malayalam", "മലയാളം", "मलयालम", "ml"] },
  { code: "or", nativeName: "ଓଡ଼ିଆ", englishName: "Odia", speechLang: "or-IN", aliases: ["odia", "oriya", "ଓଡ଼ିଆ", "उड़िया", "or"] },
  { code: "ur", nativeName: "اردو", englishName: "Urdu", speechLang: "ur-IN", rtl: true, aliases: ["urdu", "اردو", "उर्दू", "ur"] },
];

export function getLanguageMeta(locale: SupportedLocale): LanguageOption {
  return SUPPORTED_LANGUAGES.find((l) => l.code === locale) || SUPPORTED_LANGUAGES[0];
}

export function matchSpokenLanguage(transcript: string): LanguageOption | null {
  const clean = transcript.trim().toLowerCase();
  if (!clean) return null;
  for (const lang of SUPPORTED_LANGUAGES) {
    if (
      clean.includes(lang.englishName.toLowerCase()) ||
      clean.includes(lang.nativeName.toLowerCase()) ||
      lang.aliases.some((a) => clean.includes(a.toLowerCase()))
    ) {
      return lang;
    }
  }
  return null;
}

export interface CitizenUIText {
  brandName: string;
  brandSubtitle: string;
  navHome: string;
  navMap: string;
  navAlerts: string;
  navReport: string;
  navGuides: string;
  navGaon: string;
  navMitra: string;
  navMe: string;
  languageLabel: string;
  loginBtn: string;
  signOutBtn: string;
  sosCta: string;
  call112: string;
  chooseLanguageTitle: string;
  chooseLanguageSubtitle: string;
  speakLanguageBtn: string;
  listeningPrompt: string;
  languageFootnote: string;
  continueBtn: string;
  greetingPrefix: string;
  safetyTagline: string;
  tileReport: string;
  tileSafeRoute: string;
  tileShelters: string;
  tileAiMitra: string;
  tileHelpline: string;
}

const EN_TEXT: CitizenUIText = {
  brandName: "Apat-Rakshak",
  brandSubtitle: "All-Hazard Citizen Safety Portal",
  navHome: "Home",
  navMap: "Safe Map",
  navAlerts: "Alerts",
  navReport: "Get Help",
  navGuides: "Guides",
  navGaon: "Gaon Suvidha",
  navMitra: "AI Mitra",
  navMe: "Me",
  languageLabel: "Language",
  loginBtn: "Sign In",
  signOutBtn: "Sign Out",
  sosCta: "Call Help (SOS)",
  call112: "Dial 112",
  chooseLanguageTitle: "Choose Your Language",
  chooseLanguageSubtitle: "अपनी भाषा चुनें · ਆਪਣੀ ਭਾਸ਼ਾ ਚੁਣੋ",
  speakLanguageBtn: "Speak to Choose Language",
  listeningPrompt: "Listening... say Hindi, Punjabi, English, Tamil...",
  languageFootnote: "12 Indian regional languages supported. Switch anytime.",
  continueBtn: "Continue",
  greetingPrefix: "Namaste, Citizen",
  safetyTagline: "Protection & early guidance across all disasters",
  tileReport: "Report Problem",
  tileSafeRoute: "Safe Route",
  tileShelters: "Relief Shelters",
  tileAiMitra: "Ask AI Mitra",
  tileHelpline: "Helpline 112",
};

const HI_TEXT: CitizenUIText = {
  brandName: "आपदा-रक्षक",
  brandSubtitle: "सभी आपदाओं से आपकी सुरक्षा",
  navHome: "होम",
  navMap: "नक्शा",
  navAlerts: "चेतावनी",
  navReport: "रिपोर्ट",
  navGuides: "सहायता",
  navGaon: "गाँव सुविधा",
  navMitra: "AI मित्र",
  navMe: "मैं",
  languageLabel: "भाषा",
  loginBtn: "लॉग इन",
  signOutBtn: "लॉग आउट",
  sosCta: "मदद बुलाएँ (SOS)",
  call112: "112 कॉल करें",
  chooseLanguageTitle: "अपनी भाषा चुनें",
  chooseLanguageSubtitle: "Choose your language · ਆਪਣੀ ਭਾਸ਼ਾ ਚੁਣੋ",
  speakLanguageBtn: "बोलकर भाषा चुनें",
  listeningPrompt: "सुन रहे हैं... हिन्दी, पंजाबी, मराठी या English बोलें",
  languageFootnote: "12 भारतीय भाषाएँ उपलब्ध हैं। कभी भी बदल सकते हैं।",
  continueBtn: "आगे बढ़ें",
  greetingPrefix: "नमस्ते, नागरिक",
  safetyTagline: "सभी आपदाओं से आपकी सुरक्षा",
  tileReport: "समस्या बताएँ",
  tileSafeRoute: "सुरक्षित रास्ता",
  tileShelters: "राहत शिविर",
  tileAiMitra: "AI मित्र से पूछें",
  tileHelpline: "हेल्पलाइन 112",
};

const PA_TEXT: CitizenUIText = {
  brandName: "ਆਪਦਾ-ਰੱਖਿਅਕ",
  brandSubtitle: "ਸਾਰੀਆਂ ਆਫ਼ਤਾਂ ਤੋਂ ਤੁਹਾਡੀ ਸੁਰੱਖਿਆ",
  navHome: "ਹੋਮ",
  navMap: "ਨਕਸ਼ਾ",
  navAlerts: "ਚੇਤਾਵਨੀ",
  navReport: "ਰਿਪੋਰਟ",
  navGuides: "ਮਦਦ",
  navGaon: "ਪਿੰਡ ਸਹੂਲਤ",
  navMitra: "AI ਮਿੱਤਰ",
  navMe: "ਮੈਂ",
  languageLabel: "ਭਾਸ਼ਾ",
  loginBtn: "ਲੌਗ ਇਨ",
  signOutBtn: "ਲੌਗ ਆਉਟ",
  sosCta: "ਮਦਦ ਬੁਲਾਓ (SOS)",
  call112: "112 ਕਾਲ ਕਰੋ",
  chooseLanguageTitle: "ਆਪਣੀ ਭਾਸ਼ਾ ਚੁਣੋ",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "ਬੋਲ ਕੇ ਭਾਸ਼ਾ ਚੁਣੋ",
  listeningPrompt: "ਸੁਣ ਰਹੇ ਹਾਂ... ਪੰਜਾਬੀ, ਹਿੰਦੀ ਜਾਂ English ਬੋਲੋ",
  languageFootnote: "12 ਭਾਰਤੀ ਭਾਸ਼ਾਵਾਂ ਉਪਲਬਧ ਹਨ। ਕਦੇ ਵੀ ਬਦਲੋ।",
  continueBtn: "ਅੱਗੇ ਵਧੋ",
  greetingPrefix: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਨਾਗਰਿਕ",
  safetyTagline: "ਸਾਰੀਆਂ ਆਫ਼ਤਾਂ ਤੋਂ ਤੁਹਾਡੀ ਸੁਰੱਖਿਆ",
  tileReport: "ਸਮੱਸਿਆ ਦੱਸੋ",
  tileSafeRoute: "ਸੁਰੱਖਿਅਤ ਰਸਤਾ",
  tileShelters: "ਰਾਹਤ ਕੈਂਪ",
  tileAiMitra: "AI ਮਿੱਤਰ ਨੂੰ ਪੁੱਛੋ",
  tileHelpline: "ਹੈਲਪਲਾਈਨ 112",
};

const MR_TEXT: CitizenUIText = {
  brandName: "आपदा-रक्षक",
  brandSubtitle: "सर्व आपत्तींपासून तुमचे संरक्षण",
  navHome: "मुख्यपृष्ठ",
  navMap: "नकाशा",
  navAlerts: "इशारे",
  navReport: "तक्रार",
  navGuides: "मदत",
  navGaon: "गाव सुविधा",
  navMitra: "AI मित्र",
  navMe: "मी",
  languageLabel: "भाषा",
  loginBtn: "लॉग इन",
  signOutBtn: "बाहेर पडा",
  sosCta: "मदत बोलवा (SOS)",
  call112: "112 वर कॉल करा",
  chooseLanguageTitle: "तुमची भाषा निवडा",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "बोलून भाषा निवडा",
  listeningPrompt: "ऐकत आहे... मराठी, हिंदी किंवा English बोला",
  languageFootnote: "12 भारतीय भाषा उपलब्ध आहेत. कधीही बदलू शकता.",
  continueBtn: "पुढे जा",
  greetingPrefix: "नमस्कार, नागरिक",
  safetyTagline: "सर्व आपत्तींपासून तुमचे संरक्षण",
  tileReport: "समस्या कळवा",
  tileSafeRoute: "सुरक्षित मार्ग",
  tileShelters: "मदत शिबिर",
  tileAiMitra: "AI मित्राला विचारा",
  tileHelpline: "हेल्पलाइन 112",
};

const BN_TEXT: CitizenUIText = {
  brandName: "আপদা-রক্ষক",
  brandSubtitle: "সব ধরনের দুর্যোগ থেকে আপনার সুরক্ষা",
  navHome: "হোম",
  navMap: "মানচিত্র",
  navAlerts: "সতর্কতা",
  navReport: "রিপোর্ট",
  navGuides: "সহায়তা",
  navGaon: "গ্রাম সুবিধা",
  navMitra: "AI মিত্র",
  navMe: "আমি",
  languageLabel: "ভাষা",
  loginBtn: "লগ ইন",
  signOutBtn: "লগ আউট",
  sosCta: "সাহায্য ডাকুন (SOS)",
  call112: "112 কল করুন",
  chooseLanguageTitle: "আপনার ভাষা বেছে নিন",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "বলে ভাষা নির্বাচন করুন",
  listeningPrompt: "শুনছি... বাংলা, হিন্দি বা ইংরেজি বলুন",
  languageFootnote: "১২টি ভারতীয় ভাষা উপলব্ধ। যেকোনো সময় পরিবর্তন করুন।",
  continueBtn: "এগিয়ে যান",
  greetingPrefix: "নমস্কার, নাগরিক",
  safetyTagline: "সব ধরনের দুর্যোগ থেকে আপনার সুরক্ষা",
  tileReport: "সমস্যা জানান",
  tileSafeRoute: "নিরাপদ পথ",
  tileShelters: "ত্রাণ শিবির",
  tileAiMitra: "AI মিত্রকে জিজ্ঞাসা করুন",
  tileHelpline: "হেল্পলাইন 112",
};

const TA_TEXT: CitizenUIText = {
  brandName: "ஆபத்-ரக்ஷக்",
  brandSubtitle: "அனைத்து பேரிடர்களிலிருந்தும் உங்கள் பாதுகாப்பு",
  navHome: "முகப்பு",
  navMap: "வரைபடம்",
  navAlerts: "எச்சரிக்கை",
  navReport: "புகார்",
  navGuides: "உதவி",
  navGaon: "கிராம வசதி",
  navMitra: "AI மித்ரா",
  navMe: "நான்",
  languageLabel: "மொழி",
  loginBtn: "உள்நுழைக",
  signOutBtn: "வெளியேறு",
  sosCta: "உதவி அழை (SOS)",
  call112: "112 அழைக்கவும்",
  chooseLanguageTitle: "உங்கள் மொழியைத் தேர்வு செய்க",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "பேசி மொழியைத் தேர்ந்தெடுக்கவும்",
  listeningPrompt: "கேட்கிறது... தமிழ், ஹிந்தி அல்லது English கூறவும்",
  languageFootnote: "12 இந்திய மொழிகள் உள்ளன. எப்போது வேண்டுமானாலும் மாற்றலாம்.",
  continueBtn: "தொடர்க",
  greetingPrefix: "வணக்கம், குடிமகன்",
  safetyTagline: "அனைத்து பேரிடர்களிலிருந்தும் உங்கள் பாதுகாப்பு",
  tileReport: "சிக்கலைப் பதிவிடு",
  tileSafeRoute: "பாதுகாப்பான வழி",
  tileShelters: "நிவாரண முகாம்",
  tileAiMitra: "AI மித்ராவிடம் கேள்",
  tileHelpline: "உதவி எண் 112",
};

const TE_TEXT: CitizenUIText = {
  brandName: "ఆపద్-రక్షక్",
  brandSubtitle: "అన్ని విపత్తుల నుండి మీ రక్షణ పోర్టల్",
  navHome: "హోమ్",
  navMap: "సేఫ్ మ్యాప్",
  navAlerts: "హెచ్చరికలు",
  navReport: "సహాయం",
  navGuides: "గైడ్‌లు",
  navGaon: "గ్రామ వసతి",
  navMitra: "AI మిత్ర",
  navMe: "నేను",
  languageLabel: "భాష",
  loginBtn: "సైన్ ఇన్",
  signOutBtn: "సైన్ అవుట్",
  sosCta: "సహాయం పిలవండి (SOS)",
  call112: "112 కు కాల్ చేయండి",
  chooseLanguageTitle: "మీ భాషను ఎంచుకోండి",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "మాట్లాడి భాషను ఎంచుకోండి",
  listeningPrompt: "వింటోంది... తెలుగు, హిందీ లేదా English చెప్పండి",
  languageFootnote: "12 భారతీయ భాషలు అందుబాటులో ఉన్నాయి. ఎప్పుడైనా మార్చుకోవచ్చు.",
  continueBtn: "కొనసాగండి",
  greetingPrefix: "నమస్కారం, పౌరులారా",
  safetyTagline: "అన్ని విపత్తుల నుండి ముందస్తు రక్షణ మరియు మార్గదర్శకం",
  tileReport: "సమస్యను నివేదించండి",
  tileSafeRoute: "సురక్షిత మార్గం",
  tileShelters: "సహాయక శిబిరాలు",
  tileAiMitra: "AI మిత్రను అడగండి",
  tileHelpline: "హెల్ప్‌లైన్ 112",
};

const GU_TEXT: CitizenUIText = {
  brandName: "આપદા-રક્ષક",
  brandSubtitle: "તમામ આપત્તિઓ સામે નાગરિક સુરક્ષા પોર્ટલ",
  navHome: "હોમ",
  navMap: "સુરક્ષિત નકશો",
  navAlerts: "ચેતવણી",
  navReport: "મદદ / SOS",
  navGuides: "માર્ગદર્શિકા",
  navGaon: "ગામ સુવિધા",
  navMitra: "AI મિત્ર",
  navMe: "હું",
  languageLabel: "ભાષા",
  loginBtn: "લૉગ ઇન",
  signOutBtn: "લૉગ આઉટ",
  sosCta: "તાત્કાલિક મદદ (SOS)",
  call112: "112 પર કૉલ કરો",
  chooseLanguageTitle: "તમારી ભાષા પસંદ કરો",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "બોલીને ભાષા પસંદ કરો",
  listeningPrompt: "સાંભળી રહ્યા છીએ... ગુજરાતી, હિન્દી અથવા English બોલો",
  languageFootnote: "12 ભારતીય ભાષાઓ ઉપલબ્ધ છે. ગમે ત્યારે બદલી શકો છો.",
  continueBtn: "આગળ વધો",
  greetingPrefix: "નમસ્તે, નાગરિક",
  safetyTagline: "દરેક આપત્તિમાં સમયસર રક્ષણ અને માર્ગદર્શન",
  tileReport: "સમસ્યા જણાવો",
  tileSafeRoute: "સુરક્ષિત માર્ગ",
  tileShelters: "રાહત શિબિર",
  tileAiMitra: "AI મિત્રને પૂછો",
  tileHelpline: "હેલ્પલાઇન 112",
};

const KN_TEXT: CitizenUIText = {
  brandName: "ಆಪದ್-ರಕ್ಷಕ್",
  brandSubtitle: "ಎಲ್ಲಾ ವಿಪತ್ತುಗಳಿಂದ ನಾಗರಿಕರ ಸುರಕ್ಷತಾ ಪೋರ್ಟಲ್",
  navHome: "ಮುಖಪುಟ",
  navMap: "ಸುರಕ್ಷಿತ ನಕ್ಷೆ",
  navAlerts: "ಎಚ್ಚರಿಕೆ",
  navReport: "ಸಹಾಯ",
  navGuides: "ಮಾರ್ಗದರ್ಶಿ",
  navGaon: "ಗ್ರಾಮ ಸೌಲಭ್ಯ",
  navMitra: "AI ಮಿತ್ರ",
  navMe: "ನಾನು",
  languageLabel: "ಭಾಷೆ",
  loginBtn: "ಲಾಗಿನ್",
  signOutBtn: "ಲಾಗ್ ಔಟ್",
  sosCta: "ಸಹಾಯ ಕರೆ (SOS)",
  call112: "112 ಕ್ಕೆ ಕರೆ ಮಾಡಿ",
  chooseLanguageTitle: "ನಿಮ್ಮ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "ಮಾತನಾಡಿ ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ",
  listeningPrompt: "ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದೆ... ಕನ್ನಡ, ಹಿಂದಿ ಅಥವಾ English ಹೇಳಿ",
  languageFootnote: "12 ಭಾರತೀಯ ಭಾಷೆಗಳು ಲಭ್ಯವಿವೆ. ಯಾವಾಗ ಬೇಕಾದರೂ ಬದಲಾಯಿಸಿ.",
  continueBtn: "ಮುಂದುವರಿಸಿ",
  greetingPrefix: "ನಮಸ್ಕಾರ, ನಾಗರಿಕ",
  safetyTagline: "ಎಲ್ಲಾ ವಿಪತ್ತುಗಳಲ್ಲಿ ರಕ್ಷಣೆ ಮತ್ತು ಮುನ್ನೆಚ್ಚರಿಕೆ ಮಾರ್ಗದರ್ಶನ",
  tileReport: "ಸಮಸ್ಯೆ ತಿಳಿಸಿ",
  tileSafeRoute: "ಸುರಕ್ಷಿತ ಮಾರ್ಗ",
  tileShelters: "ಪರಿಹಾರ ಶಿಬಿರ",
  tileAiMitra: "AI ಮಿತ್ರನನ್ನು ಕೇಳಿ",
  tileHelpline: "ಸಹಾಯವಾಣಿ 112",
};

const ML_TEXT: CitizenUIText = {
  brandName: "ആപത്-രക്ഷക്",
  brandSubtitle: "എല്ലാ ദുരന്തങ്ങളിൽ നിന്നും പൗര സുരക്ഷാ പോർട്ടൽ",
  navHome: "ഹോം",
  navMap: "സുരക്ഷാ മാപ്പ്",
  navAlerts: "മുന്നറിയിപ്പ്",
  navReport: "സഹായം",
  navGuides: "നിർദ്ദേശങ്ങൾ",
  navGaon: "ഗ്രാമ സൗകര്യം",
  navMitra: "AI മിത്ര",
  navMe: "ഞാൻ",
  languageLabel: "ഭാഷ",
  loginBtn: "സൈൻ ഇൻ",
  signOutBtn: "സൈൻ ഔട്ട്",
  sosCta: "അടിയന്തര സഹായം (SOS)",
  call112: "112 വിളിക്കുക",
  chooseLanguageTitle: "നിങ്ങളുടെ ഭാഷ തിരഞ്ഞെടുക്കുക",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "സംസാരിച്ച് ഭാഷ തിരഞ്ഞെടുക്കുക",
  listeningPrompt: "കേൾക്കുന്നു... മലയാളം, ഹിന്ദി അല്ലെങ്കിൽ English പറയുക",
  languageFootnote: "12 ഇന്ത്യൻ ഭാഷകൾ ലഭ്യമാണ്. എപ്പോൾ വേണമെങ്കിലും മാറ്റാം.",
  continueBtn: "തുടരുക",
  greetingPrefix: "നമസ്കാരം, പൗരൻ",
  safetyTagline: "എല്ലാ ദുരന്തങ്ങളിലും സംരക്ഷണവും മുൻകരുതൽ നിർദ്ദേശങ്ങളും",
  tileReport: "പ്രശ്നം അറിയിക്കുക",
  tileSafeRoute: "സുരക്ഷിത വഴി",
  tileShelters: "ദുരിതാശ്വാസ ക്യാമ്പ്",
  tileAiMitra: "AI മിത്രയോട് ചോദിക്കുക",
  tileHelpline: "ഹെൽപ്പ്‌ലൈൻ 112",
};

const OR_TEXT: CitizenUIText = {
  brandName: "ଆପଦ-ରକ୍ଷକ",
  brandSubtitle: "ସମସ୍ତ ବିପର୍ଯ୍ୟୟରୁ ନାଗରିକ ସୁରକ୍ଷା ପୋର୍ଟାଲ୍",
  navHome: "ହୋମ୍",
  navMap: "ସୁରକ୍ଷିତ ମାନଚିତ୍ର",
  navAlerts: "ସତର୍କତା",
  navReport: "ସହାୟତା",
  navGuides: "ନିର୍ଦ୍ଦେଶାବଳୀ",
  navGaon: "ଗାଁ ସୁବିଧା",
  navMitra: "AI ମିତ୍ର",
  navMe: "ମୁଁ",
  languageLabel: "ଭାଷା",
  loginBtn: "ସାଇନ୍ ଇନ୍",
  signOutBtn: "ସାଇନ୍ ଆଉଟ୍",
  sosCta: "ସହାୟତା ଡାକନ୍ତୁ (SOS)",
  call112: "112 କଲ୍ କରନ୍ତୁ",
  chooseLanguageTitle: "ଆପଣଙ୍କ ଭାଷା ବାଛନ୍ତୁ",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "କହି ଭାଷା ବାଛନ୍ତୁ",
  listeningPrompt: "ଶୁଣୁଛୁ... ଓଡ଼ିଆ, ହିନ୍ଦୀ କିମ୍ବା English କୁହନ୍ତୁ",
  languageFootnote: "୧୨ଟି ଭାରତୀୟ ଭାଷା ଉପଲବ୍ଧ। ଯେକୌଣସି ସମୟରେ ବଦଳାନ୍ତୁ।",
  continueBtn: "ଆଗକୁ ବଢ଼ନ୍ତୁ",
  greetingPrefix: "ନମସ୍କାର, ନାଗରିକ",
  safetyTagline: "ସମସ୍ତ ବିପର୍ଯ୍ୟୟରେ ସୁରକ୍ଷା ଏବଂ ଆଗୁଆ ମାର୍ଗଦର୍ଶନ",
  tileReport: "ସମସ୍ୟା ଜଣାନ୍ତୁ",
  tileSafeRoute: "ସୁରକ୍ଷିତ ପଥ",
  tileShelters: "ଆଶ୍ରୟସ୍ଥଳୀ",
  tileAiMitra: "AI ମିତ୍ରଙ୍କୁ ପଚାରନ୍ତୁ",
  tileHelpline: "ହେଲ୍ପଲାଇନ୍ 112",
};

const UR_TEXT: CitizenUIText = {
  brandName: "آپت رکشک",
  brandSubtitle: "تمام آفات سے شہری تحفظ کا پورٹل",
  navHome: "ہوم",
  navMap: "محفوظ نقشہ",
  navAlerts: "الرٹس",
  navReport: "مدد / SOS",
  navGuides: "ہدایات",
  navGaon: "گاؤں سہولت",
  navMitra: "AI متر",
  navMe: "میں",
  languageLabel: "زبان",
  loginBtn: "سائن ان",
  signOutBtn: "سائن آؤٹ",
  sosCta: "مدد بلائیں (SOS)",
  call112: "112 پر کال کریں",
  chooseLanguageTitle: "اپنی زبان منتخب کریں",
  chooseLanguageSubtitle: "Choose your language · अपनी भाषा चुनें",
  speakLanguageBtn: "بول کر زبان منتخب کریں",
  listeningPrompt: "سن رہے ہیں... اردو، ہندی یا English بولیں",
  languageFootnote: "12 ہندوستانی زبانیں دستیاب ہیں۔ کسی بھی وقت تبدیل کریں۔",
  continueBtn: "جاری رکھیں",
  greetingPrefix: "آداب، شہری",
  safetyTagline: "تمام آفات میں تحفظ اور بروقت رہنمائی",
  tileReport: "مسئلہ درج کریں",
  tileSafeRoute: "محفوظ راستہ",
  tileShelters: "راحت کیمپ",
  tileAiMitra: "AI متر سے پوچھیں",
  tileHelpline: "ہیلپ لائن 112",
};

const TRANSLATIONS: Record<SupportedLocale, CitizenUIText> = {
  en: EN_TEXT,
  hi: HI_TEXT,
  pa: PA_TEXT,
  mr: MR_TEXT,
  bn: BN_TEXT,
  ta: TA_TEXT,
  te: TE_TEXT,
  gu: GU_TEXT,
  kn: KN_TEXT,
  ml: ML_TEXT,
  or: OR_TEXT,
  ur: UR_TEXT,
};

export function getCitizenText(locale: SupportedLocale): CitizenUIText {
  return TRANSLATIONS[locale] || EN_TEXT;
}

export interface StateLanguageInfo {
  code: string;
  name: string;
  defaultLocale: SupportedLocale;
}

export const INDIAN_STATE_LANGUAGES: StateLanguageInfo[] = [
  { code: "MH", name: "Maharashtra", defaultLocale: "mr" },
  { code: "PB", name: "Punjab", defaultLocale: "pa" },
  { code: "DL", name: "Delhi NCR", defaultLocale: "hi" },
  { code: "UP", name: "Uttar Pradesh", defaultLocale: "hi" },
  { code: "BR", name: "Bihar", defaultLocale: "hi" },
  { code: "MP", name: "Madhya Pradesh", defaultLocale: "hi" },
  { code: "RJ", name: "Rajasthan", defaultLocale: "hi" },
  { code: "HR", name: "Haryana", defaultLocale: "hi" },
  { code: "GJ", name: "Gujarat", defaultLocale: "gu" },
  { code: "WB", name: "West Bengal", defaultLocale: "bn" },
  { code: "TN", name: "Tamil Nadu", defaultLocale: "ta" },
  { code: "TS", name: "Telangana / Andhra Pradesh", defaultLocale: "te" },
  { code: "KA", name: "Karnataka", defaultLocale: "kn" },
  { code: "KL", name: "Kerala", defaultLocale: "ml" },
  { code: "OR", name: "Odisha", defaultLocale: "or" },
  { code: "JK", name: "Jammu & Kashmir", defaultLocale: "ur" },
];

export function getStateLanguageByCode(
  code?: string | null,
  stateName?: string | null
): StateLanguageInfo | null {
  const normCode = (code || "").trim().toUpperCase();
  if (normCode) {
    const byCode = INDIAN_STATE_LANGUAGES.find((s) => s.code === normCode);
    if (byCode) return byCode;
  }
  const normName = (stateName || "").trim().toLowerCase();
  if (normName) {
    const byName = INDIAN_STATE_LANGUAGES.find(
      (s) => s.name.toLowerCase().includes(normName) || normName.includes(s.name.toLowerCase())
    );
    if (byName) return byName;
  }
  return null;
}

/**
 * Coarse geographic bounding-box inference across India so live GPS coordinates
 * can recommend the local state language even outside the seeded Maharashtra districts.
 */
export function inferIndianStateFromCoords(lat: number, lon: number): StateLanguageInfo | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < 6 || lat > 37.5 || lon < 68 || lon > 97.5) return null;

  if (lat >= 28.35 && lat <= 28.95 && lon >= 76.8 && lon <= 77.45) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "DL") || null;
  }
  if (lat >= 32.5 && lat <= 35.5 && lon >= 73.4 && lon <= 78.5) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "JK") || null;
  }
  if (lat >= 29.5 && lat <= 32.6 && lon >= 73.8 && lon <= 76.95) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "PB") || null;
  }
  if (lat >= 8.15 && lat <= 12.8 && lon >= 74.8 && lon <= 77.45) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "KL") || null;
  }
  if (lat >= 8.05 && lat <= 13.5 && lon >= 76.7 && lon <= 80.35) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "TN") || null;
  }
  if (lat >= 11.6 && lat <= 18.4 && lon >= 74.0 && lon <= 77.6) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "KA") || null;
  }
  if (lat >= 12.6 && lat <= 19.9 && lon >= 77.2 && lon <= 84.8) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "TS") || null;
  }
  if (lat >= 15.6 && lat <= 22.1 && lon >= 72.6 && lon <= 80.9) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "MH") || null;
  }
  if (lat >= 20.1 && lat <= 24.7 && lon >= 68.1 && lon <= 74.5) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "GJ") || null;
  }
  if (lat >= 17.8 && lat <= 22.6 && lon >= 81.3 && lon <= 87.5) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "OR") || null;
  }
  if (lat >= 21.5 && lat <= 27.3 && lon >= 85.8 && lon <= 89.9) {
    return INDIAN_STATE_LANGUAGES.find((s) => s.code === "WB") || null;
  }
  return INDIAN_STATE_LANGUAGES.find((s) => s.code === "UP") || null;
}

export { getPageText, type PageUIText } from "./i18nPages";
