import type { Metadata } from "next";
import "./globals.css";
import { themeCss } from "./theme-css";

const themeBoot = `(function(){try{var mode=localStorage.getItem("cangxu-appearance");var root=document.documentElement;root.dataset.mode=mode==="dark"||mode==="bloom"||mode==="light"?mode:"light";}catch(e){}})();`;

export const metadata: Metadata = {
  title: "藏序",
  description: "把当前已授权账号的收藏排成能读的顺序。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" data-mode="light" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
        <style dangerouslySetInnerHTML={{ __html: themeCss }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
