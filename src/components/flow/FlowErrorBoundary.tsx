"use client";

import { Component, type ReactNode } from "react";
import { resetStore } from "@/lib/flow-store";
import { Button } from "@/components/Button";
import { ErrorBanner } from "@/components/ui";
import { GuestHeader } from "@/components/shell/GuestHeader";
import { scrollToVisibleSection } from "@/lib/sections";
import { SiteFooter } from "@/components/shell/SiteFooter";

/**
 * If the flow breaks while rendering (say, a saved flow from an older version of the
 * app), forget the saved flow so a reload starts clean, instead of crashing on every
 * reload of the tab.
 */
export class FlowErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    resetStore();
    console.error("The analysis flow failed and was cleared:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const again = () => location.reload();
    return (
      <>
        {/* A fresh load, wherever a header link goes: the flow broke on this page. */}
        <GuestHeader
          onFlowLink={(href) => {
            // A section on this page (the footer's disclaimer): just scroll to it.
            const section = href.split("#")[1];
            if (section && scrollToVisibleSection(section)) return;
            const to = new URL(href, location.href);
            // A query string on arrival (a campaign link, say) stays on this page.
            if (to.pathname === location.pathname && !to.search) to.search = location.search;
            if (to.pathname !== location.pathname || to.search !== location.search) {
              return location.assign(to);
            }
            // The same page (only the hash may differ): going there wouldn't load it
            // again, so set the address and reload.
            history.replaceState(history.state, "", to);
            location.reload();
          }}
        />
        <main className="mx-auto flex w-full flex-1 flex-col gap-6 px-4 pt-8 pb-16 sm:max-w-flow sm:px-0 sm:pt-12">
          <ErrorBanner message="Something went wrong with this meal, so we cleared it." />
          <Button onClick={again} className="w-full">
            Start again
          </Button>
        </main>
        <SiteFooter />
      </>
    );
  }
}
