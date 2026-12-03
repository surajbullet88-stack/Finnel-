import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

const App = lazy(() => import("@/legacy-app/App"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MastiBase - Cloud Media Storage & Delivery" },
      { name: "description", content: "MastiBase is a high-performance cloud media storage and management platform for videos and images with lightning-fast REST API delivery." },
      { property: "og:title", content: "MastiBase - Cloud Media Storage & Delivery" },
      { property: "og:description", content: "High-performance cloud media storage for videos and images with fast REST API delivery." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <div id="root">
      <ClientOnly fallback={null}>
        <Suspense fallback={null}>
          <App />
        </Suspense>
      </ClientOnly>
    </div>
  );
}
