import PolicyPage from "@/components/PolicyPage";

export default function TermsPage() {
  return (
    <PolicyPage
      title={["Terms of Use & Disclaimer", "उपयोग की शर्तें एवं अस्वीकरण"]}
      sections={[
        {
          h: ["Emergencies First", "आपातकाल में प्राथमिकता"],
          p: [
            [
              "Online reporting and indicative hazard projections do not replace emergency dispatch. In immediate danger, call 112 first.",
              "ऑनलाइन रिपोर्ट और अनुमानित जोखिम आपातकालीन कॉल का विकल्प नहीं हैं। खतरे में सबसे पहले 112 पर कॉल करें।",
            ],
          ],
        },
        {
          h: ["Official Bulletins vs. Indicative Estimates", "आधिकारिक चेतावनी बनाम अनुमान"],
          p: [
            [
              "Only alerts flagged Official are issued by competent authorities. Automated ML risk scores and safe-route estimates are indicative decision-support aids.",
              "केवल 'आधिकारिक' चिह्नित चेतावनियाँ सक्षम प्राधिकारी द्वारा जारी होती हैं। स्वचालित जोखिम स्कोर व मार्ग अनुमान निर्णय-सहायता हेतु हैं।",
            ],
          ],
        },
      ]}
    />
  );
}
