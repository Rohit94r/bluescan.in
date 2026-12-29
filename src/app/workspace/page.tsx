import type { Metadata } from "next";
import { WorkspaceView } from "@/components/WorkspaceView";

export const metadata: Metadata = {
  title: "Work Space",
  description: "Your saved reports and vendors.",
  // The page only shows data stored in the visitor's own browser.
  robots: { index: false },
};

export default function WorkspacePage() {
  return <WorkspaceView />;
}
