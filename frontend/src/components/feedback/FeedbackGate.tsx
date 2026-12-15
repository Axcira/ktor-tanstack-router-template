import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { customFetch } from "@/api/client";
import type { FeedbackStatusResponse } from "@/api/generated/schemas/feedbackStatusResponse";

const FeedbackWidget = lazy(() => import("./FeedbackWidget"));

async function feedbackEnabled(): Promise<boolean> {
  const response = await customFetch<{ data: FeedbackStatusResponse }>(
    "/api/v1/feedback/status",
    { method: "GET" },
  );
  return response.data?.enabled === true;
}

/** Renders nothing until the server says feedback is configured. */
export function FeedbackGate() {
  const query = useQuery({
    queryKey: ["feedback-status"],
    queryFn: feedbackEnabled,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });
  if (query.data !== true) return null;
  return (
    <Suspense fallback={null}>
      <FeedbackWidget />
    </Suspense>
  );
}
