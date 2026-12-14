import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/lib/auth-context";
import { SiteHeader } from "@/components/site-header";
import { API_URL } from "@/lib/api";

let cachedBrand = { value: null, expiresAt: 0 };

async function getSiteBrand() {
  const now = Date.now();
  if (now < cachedBrand.expiresAt) return cachedBrand.value;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 900);
  const serverApiUrl = process.env.INTERNAL_API_URL || API_URL;
  try {
    const response = await fetch(`${serverApiUrl}/api/site`, { cache: "no-store", signal: controller.signal });
    if (!response.ok) return cachedBrand.value;
    const data = await response.json();
    cachedBrand = { value: data, expiresAt: now + 30_000 };
    return data;
  } catch {
    return cachedBrand.value;
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateMetadata() {
  const brand = await getSiteBrand();
  const title = brand?.browserTabTitle || brand?.siteName || "Ultra Live";
  const faviconUrl = brand?.faviconUrl || undefined;

  return {
    title,
    description: "پلتفرم کلاس آنلاین زنده Ultra Live",
    icons: { icon: faviconUrl || "/window.svg" },
  };
}

export default function RootLayout({ children }) {
  return (
    <html lang="fa" dir="rtl" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <TooltipProvider>
          <AuthProvider>
            <SiteHeader />
            <main className="flex-1 flex flex-col">{children}</main>
          </AuthProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
