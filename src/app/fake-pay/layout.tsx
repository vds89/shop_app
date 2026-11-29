import "../globals.css";

export const dynamic = "force-dynamic";

export default function FakePayLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
