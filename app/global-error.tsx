"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { geistSans } from "@/lib/fonts";
import "./globals.css";

/**
 * Stands in for the whole page when a bug stops it from being shown. There's no app/error.tsx on purpose: with
 * one, Next 15.5 redraws pages on slow loads (React error 418, seen in borrowd). Try again after the Next 16 upgrade.
 */
export default function GlobalError({ error }: { error: Error }) {
  useEffect(() => console.error(error), [error]);
  return (
    <html lang="en" className="dark">
      <body className={`${geistSans.variable} min-h-dvh font-sans antialiased`}>
        <title>rankd</title>
        <main role="alert" className="mx-auto max-w-md px-4 py-16 text-center">
          <h1 className="text-2xl font-semibold">This page didn&apos;t load</h1>
          <p className="mt-2 text-muted-foreground">
            Your lists are safe. If it keeps happening, rankd needs a look on the Mac it runs on.
          </p>
          {/* Real page loads, not a retry in place: they also pick up a new build. */}
          <div className="mt-6 flex justify-center gap-2">
            <Button size="lg" onClick={() => window.location.reload()}>
              Try again
            </Button>
            <Button variant="outline" size="lg" onClick={() => window.location.assign("/")}>
              All lists
            </Button>
          </div>
        </main>
      </body>
    </html>
  );
}
