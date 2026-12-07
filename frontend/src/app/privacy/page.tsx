import PolicyPage from "@/components/PolicyPage";

export default function PrivacyPage() {
  return (
    <PolicyPage
      title={["Privacy Policy", "गोपनीयता नीति"]}
      sections={[
        {
          h: ["What we collect", "हम क्या एकत्र करते हैं"],
          p: [
            [
              "Only essential field incident data: hazard category, description, optional photo/document, and coordinates shared via GPS or manual selection. Citizen reports are reviewed by authorized officers before map publication.",
              "केवल आवश्यक घटना विवरण: आपदा प्रकार, विवरण, वैकल्पिक फोटो और स्थान (GPS या मैन्युअल)। प्रकाशन से पहले अधिकारी समीक्षा करते हैं।",
            ],
            [
              "Language preferences, accessibility display settings, and local family readiness plans remain in your browser localStorage.",
              "भाषा, प्रदर्शन सेटिंग और परिवार सुरक्षा योजना आपके ब्राउज़र में ही सहेजी जाती हैं।",
            ],
          ],
        },
        {
          h: ["Location & Third Parties", "स्थान एवं तृतीय-पक्ष"],
          p: [
            [
              "GPS coordinates are requested strictly when explicitly triggered. Map tiles are retrieved from OpenStreetMap contributors under ODbL without advertising trackers.",
              "GPS केवल आपके अनुरोध पर ही लिया जाता है। मानचित्र टाइल OpenStreetMap से बिना किसी विज्ञापन ट्रैकर के लोड होती हैं।",
            ],
          ],
        },
      ]}
    />
  );
}
