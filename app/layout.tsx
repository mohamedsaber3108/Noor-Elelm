import type { Metadata } from "next";
import { THEME_BOOT } from "@/lib/theme";
import "./styles/motion-tokens.css";
import "./styles/tokens.css";
import "./globals.css";
import "./styles/a11y.css";
import "./styles/motion.css";
import "./styles/pattern.css";
import "./styles/home-intro.css";
import "./styles/admin-palette.css";
import "./styles/actions.css";
import "./styles/focus.css";
import "./styles/tilawa.css";
import "./styles/dialog.css";
export const metadata: Metadata = {
  title: {default:"نور العلم | تعلّم الإسلام بثقة",template:"%s | نور العلم"},
  description:"مسارات تعليمية بصرية لفهم الإسلام، مع مصادر واضحة ومراجعة علمية للمحتوى قبل نشره.",
  icons:{icon:"/favicon.svg"},
};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="ar" dir="rtl" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:THEME_BOOT}}/></head><body>{children}</body></html>}
