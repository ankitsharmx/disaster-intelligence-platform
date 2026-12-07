import PolicyPage from "@/components/PolicyPage";

export default function AccessibilityPage() {
  return (
    <PolicyPage
      title={["Accessibility Statement", "सुगम्यता वक्तव्य"]}
      sections={[
        {
          h: ["Our commitment", "हमारी प्रतिबद्धता"],
          p: [
            [
              "This portal is built toward WCAG 2.1 Level AA and GIGW 3.0 guidelines so citizens and authorized officers, including persons with disabilities, can access life-safety workflows reliably.",
              "यह पोर्टल WCAG 2.1 स्तर AA और GIGW 3.0 दिशानिर्देशों के अनुरूप बनाया गया है ताकि हर नागरिक और अधिकृत अधिकारी जीवन-रक्षक जानकारी तक पहुँच सके।",
            ],
          ],
        },
        {
          h: ["Features", "सुविधाएँ"],
          p: [
            [
              "Skip-to-content link, visible keyboard focus, adjustable text size (up to 125%), high-contrast display toggle, multi-language interface, and reduced-motion support.",
              "मुख्य सामग्री पर जाने का लिंक, दिखाई देने वाला कीबोर्ड फोकस, अक्षर आकार (125% तक), उच्च कंट्रास्ट मोड, बहु-भाषी इंटरफ़ेस और कम गति विकल्प।",
            ],
            [
              "Screen readers: structured semantic headings, ARIA labels on form controls, and accessible scrollable tables.",
              "स्क्रीन रीडर: सुव्यवस्थित हेडिंग, फ़ॉर्म लेबल (ARIA) और सुलभ स्क्रॉल तालिकाएँ।",
            ],
          ],
        },
      ]}
    />
  );
}
