import { FlowErrorBoundary } from "@/components/flow/FlowErrorBoundary";
import { MealFlow } from "@/components/flow/MealFlow";

/**
 * The analysis flow: the start page (/) and its steps (/analyse/...). The flow is
 * rendered here, so moving between steps changes the URL without loading a page (see
 * lib/flow-store.ts); each step's page only gives its URL and its title for a first
 * load (MealFlow keeps the title up to date after that).
 */
export default function FlowLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <FlowErrorBoundary>
        <MealFlow />
      </FlowErrorBoundary>
      {children}
    </>
  );
}
