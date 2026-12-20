import type { Metadata } from "next";
import RunningProjectsPage from "@/routes/professional/running-projects";

export const metadata: Metadata = {
  title: "Active Projects",
};

export default function RunningProjectsRoute() {
  return <RunningProjectsPage />;
}
