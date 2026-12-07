import PolicyPage from "@/components/PolicyPage";
import { SITE } from "@/lib/siteConfig";

export default function HelpPage() {
  return (
    <PolicyPage
      title={["Help & Official Contact", "सहायता एवं आधिकारिक संपर्क"]}
      sections={[
        {
          h: ["Emergency Dispatch", "आपातकालीन सेवा"],
          p: [
            [
              `Dial ${SITE.helpline} for police, fire, flood rescue, and emergency ambulance dispatch.`,
              `पुलिस, अग्निशमन, बाढ़ बचाव व एम्बुलेंस सहायता के लिए ${SITE.helpline} डायल करें।`,
            ],
          ],
        },
        {
          h: ["Portal Support & Feedback", "पोर्टल सहायता एवं प्रतिक्रिया"],
          p: [
            [
              `Contact ${SITE.contactEmail} for accessibility assistance, district onboarding, or technical issues. (${SITE.hosting})`,
              `सुगम्यता सहायता या तकनीकी समस्या के लिए ${SITE.contactEmail} पर संपर्क करें।`,
            ],
          ],
        },
      ]}
    />
  );
}
