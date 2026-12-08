import { Dashboard } from "@/components/dashboard";

// The browser must restore connection settings before rendering this page.
export const instant = false;

export default function Home() {
  return <Dashboard />;
}
